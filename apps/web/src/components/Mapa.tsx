import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Camion, ParadaDetectada, ParadaRuta } from '../types';

/**
 * Mapa cartográfico real: MapLibre GL + teselas OpenFreeMap (sin clave),
 * estilo Positron en modo claro y Dark en modo oscuro; si OpenFreeMap no
 * carga, cae a teselas raster de OpenStreetMap, y sin internet muestra
 * aviso + lista de vehículos sin romper la pantalla.
 * Centro: Huancayo, Zona Mercado (lat -12.065, lng -75.205).
 * Cada vehículo es un camioncito SVG como marcador HTML, con su código
 * U-xx, color por estado, orientación por rumbo y clic para el detalle.
 * Trayectos como líneas GeoJSON; paradas y casa del vecino como marcadores.
 */
export const CENTRO_ZONA_MERCADO: [number, number] = [-75.205, -12.065]; // [lng, lat]
export const ESTILO_CLARO = 'https://tiles.openfreemap.org/styles/positron';
export const ESTILO_OSCURO = 'https://tiles.openfreemap.org/styles/fiord';

const colorEstado: Record<Camion['estado'], string> = {
  'en-ruta': '#3DDC97',   // activo: verde menta de marca
  detenido: '#F5B84C',    // pausado/detenido: ámbar
  'sin-senal': '#8FA69B', // sin señal: gris con punto rojo
  cerrado: '#B9C8C0',     // cerrado: gris claro
};

function anguloCamion(c: Camion): number {
  if (c.rumbo !== null && c.rumbo !== undefined) return c.rumbo - 90; // 0=norte, 90=este; el dibujo apunta al este
  const t = c.trazoLatLng ?? [];
  if (t.length > 1) {
    const [lng1, lat1] = t[t.length - 2];
    const [lng2, lat2] = t[t.length - 1];
    if (lng1 !== lng2 || lat1 !== lat2) return (Math.atan2(-(lat2 - lat1), lng2 - lng1) * 180) / Math.PI;
  }
  return 0;
}

function svgCamioncito(color: string, sinSenal: boolean): string {
  return `<svg width="58" height="40" viewBox="-32 -22 64 44" aria-hidden="true">
    <ellipse cx="0" cy="17" rx="30" ry="5" fill="rgba(13,27,46,.25)"/>
    <rect x="-28" y="-17" width="34" height="26" rx="4" fill="${color}" stroke="#0D1B2E" stroke-width="2"/>
    <path d="M-24 -17 V9 M-16 -17 V9 M-8 -17 V9" stroke="#0D1B2E" stroke-width="1.4" opacity="0.35"/>
    <path d="M6 -11 H16 L26 1 V9 H6 Z" fill="${color}" stroke="#0D1B2E" stroke-width="2" stroke-linejoin="round"/>
    <path d="M9 -8 H15 L21 0 H9 Z" fill="#EEF4F1" stroke="#0D1B2E" stroke-width="1.4" stroke-linejoin="round"/>
    <rect x="-28" y="9" width="54" height="3.5" fill="#0D1B2E"/>
    <circle cx="-17" cy="14" r="6" fill="#0D1B2E"/><circle cx="-17" cy="14" r="2.4" fill="#EEF4F1"/>
    <circle cx="15" cy="14" r="6" fill="#0D1B2E"/><circle cx="15" cy="14" r="2.4" fill="#EEF4F1"/>
    <circle cx="25" cy="5" r="1.8" fill="#FFF3C4"/>
    ${sinSenal ? '<circle cx="26" cy="-20" r="6" fill="#E5483A" stroke="#EEF4F1" stroke-width="2"/>' : ''}
  </svg>`;
}

function elementoCamion(c: Camion, seleccionado: boolean, onSeleccionar?: (id: string) => void): HTMLDivElement {
  const el = document.createElement('div');
  el.className = `marcador-camion${seleccionado ? ' seleccionado' : ''}`;
  el.title = `${c.unidad} · ${c.ruta} · ${c.conductor}`;
  el.setAttribute('role', 'button');
  el.setAttribute('aria-label', `${c.unidad}, ${c.zona}, ${c.estado}`);
  el.innerHTML = `
    <div class="marcador-camion-dibujo" style="transform: rotate(${anguloCamion(c)}deg) scale(${seleccionado ? 1.18 : 1})">
      ${svgCamioncito(colorEstado[c.estado], c.estado === 'sin-senal')}
    </div>
    <span class="marcador-camion-codigo" style="border-color:${colorEstado[c.estado]}">${c.unidad}</span>`;
  if (onSeleccionar) el.addEventListener('click', () => onSeleccionar(c.id));
  return el;
}

function elementoCasa(): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'marcador-casa';
  el.title = 'Casa del vecino · Zona Mercado (referencia)';
  el.innerHTML = `
    <svg width="34" height="34" viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="12" fill="#0D1B2E"/>
      <path d="M8 22 L24 9 L40 22" fill="none" stroke="#3DDC97" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M14 20 V38 M34 20 V38" fill="none" stroke="#EEF4F1" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M24 24c-3.2 0-5.5 2.2-5.5 5 0 3.8 5.5 8 5.5 8s5.5-4.2 5.5-8c0-2.8-2.3-5-5.5-5z" fill="#3DDC97"/>
    </svg>
    <span class="marcador-casa-etiqueta">Casa · Zona Mercado</span>`;
  return el;
}

function elementoParada(p: ParadaDetectada): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'marcador-parada';
  el.title = `${p.hora} · ${p.lugar} · ${p.minutos} min`;
  el.textContent = `${p.minutos} min`;
  return el;
}

export function elementoParadaRuta(p: ParadaRuta): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'marcador-parada-ruta';
  el.title = `Parada ${p.orden}: ${p.nombre}`;
  const numero = document.createElement('span');
  numero.className = 'marcador-parada-ruta-numero';
  numero.textContent = String(p.orden);
  const nombre = document.createElement('span');
  nombre.className = 'marcador-parada-ruta-nombre';
  nombre.textContent = p.nombre;
  el.append(numero, nombre);
  return el;
}

export const estiloOsmRaster: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
};

interface PropsMapa {
  camiones?: Camion[];
  seleccionado?: string;
  onSeleccionar?: (id: string) => void;
  paradas?: ParadaDetectada[];
  trazoAuditoriaLatLng?: [number, number][];
  /** Recorrido planificado de la ruta auditada [lng, lat] (línea continua). */
  trazadoPlanificado?: [number, number][];
  /** Paradas planificadas de la ruta, numeradas sobre el mapa. */
  paradasRuta?: ParadaRuta[];
  mostrarCasa?: boolean;
}

export function Mapa({ camiones = [], seleccionado, onSeleccionar, paradas = [], trazoAuditoriaLatLng, trazadoPlanificado, paradasRuta = [], mostrarCasa = true }: PropsMapa) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const marcadores = useRef<maplibregl.Marker[]>([]);
  const [sinMapa, setSinMapa] = useState(false);
  const [tema, setTema] = useState(() => document.documentElement.dataset.tema ?? 'claro');
  const propsRef = useRef<PropsMapa>({});
  propsRef.current = { camiones, seleccionado, onSeleccionar, paradas, trazoAuditoriaLatLng, trazadoPlanificado, paradasRuta, mostrarCasa };
  const encuadreHecho = useRef('');

  // Tema claro/oscuro: sigue al interruptor de la barra superior.
  useEffect(() => {
    const observador = new MutationObserver(() => {
      setTema(document.documentElement.dataset.tema ?? 'claro');
    });
    observador.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
    return () => observador.disconnect();
  }, []);

  const dibujarLineas = () => {
    const m = mapa.current;
    if (!m || !m.isStyleLoaded()) return;
    const p = propsRef.current;
    const rasgos: GeoJSON.Feature[] = [];
    (p.camiones ?? []).forEach((c) => {
      if (c.trazoLatLng && c.trazoLatLng.length > 1) {
        rasgos.push({
          type: 'Feature',
          properties: { color: colorEstado[c.estado] },
          geometry: { type: 'LineString', coordinates: c.trazoLatLng },
        });
      }
    });
    if (p.trazoAuditoriaLatLng && p.trazoAuditoriaLatLng.length > 1) {
      rasgos.push({
        type: 'Feature',
        properties: { color: '#10A069' },
        geometry: { type: 'LineString', coordinates: p.trazoAuditoriaLatLng },
      });
    }
    const datos: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: rasgos };
    const fuente = m.getSource('trayectos') as maplibregl.GeoJSONSource | undefined;
    if (fuente) {
      fuente.setData(datos);
    } else {
      m.addSource('trayectos', { type: 'geojson', data: datos });
      m.addLayer({
        id: 'trayectos-linea', type: 'line', source: 'trayectos',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-dasharray': [0.1, 1.8] },
      });
    }
    // Recorrido planificado de la ruta (trazado del editor o unión de
    // paradas): línea continua verde con borde blanco, debajo del GPS.
    const planificados: GeoJSON.Feature[] = [];
    (p.camiones ?? []).forEach((c) => {
      if (c.trazadoRuta && c.trazadoRuta.length > 1) {
        planificados.push({
          type: 'Feature', properties: {},
          geometry: { type: 'LineString', coordinates: c.trazadoRuta },
        });
      }
    });
    if (p.trazadoPlanificado && p.trazadoPlanificado.length > 1) {
      planificados.push({
        type: 'Feature', properties: {},
        geometry: { type: 'LineString', coordinates: p.trazadoPlanificado },
      });
    }
    const datosPlan: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: planificados };
    const fuentePlan = m.getSource('ruta-planificada') as maplibregl.GeoJSONSource | undefined;
    if (fuentePlan) {
      fuentePlan.setData(datosPlan);
    } else {
      m.addSource('ruta-planificada', { type: 'geojson', data: datosPlan });
      const antesDe = m.getLayer('trayectos-linea') ? 'trayectos-linea' : undefined;
      m.addLayer({
        id: 'ruta-planificada-borde', type: 'line', source: 'ruta-planificada',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#FFFFFF', 'line-width': 8, 'line-opacity': 0.85 },
      }, antesDe);
      m.addLayer({
        id: 'ruta-planificada-linea', type: 'line', source: 'ruta-planificada',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#0B7A55', 'line-width': 4.5 },
      }, antesDe);
    }
  };

  const dibujarMarcadores = () => {
    const m = mapa.current;
    if (!m) return;
    const p = propsRef.current;
    marcadores.current.forEach((mk) => mk.remove());
    marcadores.current = [];
    const puntos: [number, number][] = [];
    if (p.mostrarCasa !== false) {
      marcadores.current.push(new maplibregl.Marker({ element: elementoCasa(), anchor: 'bottom' })
        .setLngLat(CENTRO_ZONA_MERCADO).addTo(m));
      puntos.push(CENTRO_ZONA_MERCADO);
    }
    (p.paradas ?? []).forEach((parada) => {
      if (parada.lat !== undefined && parada.lng !== undefined) {
        marcadores.current.push(new maplibregl.Marker({ element: elementoParada(parada), anchor: 'center' })
          .setLngLat([parada.lng, parada.lat]).addTo(m));
        puntos.push([parada.lng, parada.lat]);
      }
    });
    (p.paradasRuta ?? []).forEach((parada) => {
      if (parada.lat !== undefined && parada.lng !== undefined) {
        marcadores.current.push(new maplibregl.Marker({ element: elementoParadaRuta(parada), anchor: 'bottom' })
          .setLngLat([parada.lng, parada.lat]).addTo(m));
        puntos.push([parada.lng, parada.lat]);
      }
    });
    (p.camiones ?? []).forEach((c) => {
      if (c.lat !== null && c.lng !== null) {
        marcadores.current.push(new maplibregl.Marker({
          element: elementoCamion(c, p.seleccionado === c.id, p.onSeleccionar), anchor: 'center',
        }).setLngLat([c.lng, c.lat]).addTo(m));
        puntos.push([c.lng, c.lat]);
      }
    });
    // Encuadra una vez por conjunto de vehículos (no en cada refresco).
    const clave = (p.camiones ?? []).map((c) => c.id).join('|') + (p.trazoAuditoriaLatLng?.length ?? 0);
    if (puntos.length > 1 && encuadreHecho.current !== clave) {
      encuadreHecho.current = clave;
      const limites = puntos.reduce(
        (b, punto) => b.extend(punto),
        new maplibregl.LngLatBounds(puntos[0], puntos[0]),
      );
      m.fitBounds(limites, { padding: 70, maxZoom: 15, duration: 600 });
    }
  };

  // Crear el mapa una vez.
  useEffect(() => {
    if (!contenedor.current || mapa.current) return;
    let intentoOsm = false;
    let cargado = false;
    const m = new maplibregl.Map({
      container: contenedor.current,
      style: document.documentElement.dataset.tema === 'oscuro' ? ESTILO_OSCURO : ESTILO_CLARO,
      center: CENTRO_ZONA_MERCADO,
      zoom: 14,
      attributionControl: { compact: false },
    });
    mapa.current = m;
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    m.on('load', () => { cargado = true; dibujarLineas(); dibujarMarcadores(); });
    m.on('styledata', () => { if (cargado) dibujarLineas(); });
    m.on('error', () => {
      if (cargado) return;
      if (!intentoOsm) {
        intentoOsm = true;
        try { m.setStyle(estiloOsmRaster); } catch { setSinMapa(true); }
      } else {
        setSinMapa(true);
      }
    });
    const limite = window.setTimeout(() => { if (!cargado) setSinMapa(true); }, 12000);
    return () => {
      window.clearTimeout(limite);
      marcadores.current.forEach((mk) => mk.remove());
      m.remove();
      mapa.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cambiar estilo al alternar tema, sin perder marcadores (son HTML).
  const primerTema = useRef(true);
  useEffect(() => {
    if (primerTema.current) { primerTema.current = false; return; }
    const m = mapa.current;
    if (!m || sinMapa) return;
    m.setStyle(tema === 'oscuro' ? ESTILO_OSCURO : ESTILO_CLARO);
    m.once('styledata', () => dibujarLineas());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tema]);

  // Datos nuevos (refresco de operación, selección, auditoría).
  useEffect(() => {
    if (!mapa.current || sinMapa) return;
    dibujarMarcadores();
    dibujarLineas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camiones, seleccionado, paradas, trazoAuditoriaLatLng, trazadoPlanificado, paradasRuta, sinMapa]);

  if (sinMapa) {
    return (
      <div className="mapa-sin-conexion" role="alert">
        <strong>Mapa no disponible sin conexión.</strong>
        <p>Las teselas de OpenFreeMap/OpenStreetMap necesitan internet. Los vehículos del turno siguen aquí:</p>
        {camiones.length === 0 ? <p className="nota">Sin vehículos en este momento.</p> : (
          <ul className="lista">
            {camiones.map((c) => (
              <li key={c.id}>
                <button className={`fila-btn ${seleccionado === c.id ? 'activa' : ''}`} onClick={() => onSeleccionar?.(c.id)}>
                  <span><strong>{c.unidad}</strong> · {c.zona}<br /><small>{c.conductor} · {c.franja} · {c.ultimaSenal}</small></span>
                  <span className="chip" style={{ borderColor: colorEstado[c.estado], color: 'inherit' }}>{c.estado}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="mapa-real-envoltura">
      <div ref={contenedor} className="mapa-real" role="application"
        aria-label="Mapa real de Huancayo, Zona Mercado, con los camiones en turno" />
      <span className="mapa-leyenda">Zona Mercado · Huancayo</span>
    </div>
  );
}
