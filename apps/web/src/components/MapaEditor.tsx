import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { CENTRO_ZONA_MERCADO, ESTILO_CLARO, ESTILO_OSCURO, estiloOsmRaster } from './Mapa';
import type { ParadaRuta, PuntoRuta } from '../types';

/**
 * Mapa del editor de rutas: MapLibre GL + OpenFreeMap sobre Huancayo /
 * Zona Mercado (lat -12.065, lng -75.205). Cada clic entrega la coordenada
 * real a la página: en modo trazado agrega un punto del recorrido en orden
 * y la línea se dibuja en vivo sobre las calles; en modo parada (o con
 * Shift + clic) marca una parada. Marcadores numerados para ambos.
 */
export type ModoEditor = 'trazado' | 'parada';

interface PropsMapaEditor {
  puntos: PuntoRuta[];
  paradas: ParadaRuta[];
  modo: ModoEditor;
  onClic: (punto: PuntoRuta, conShift: boolean) => void;
  /** Cambia al cargar otra ruta en el editor: encuadra el mapa a su trazado. */
  claveEncuadre: string;
}

function elementoPunto(numero: number, esUltimo: boolean): HTMLDivElement {
  const el = document.createElement('div');
  el.className = `marcador-punto-trazado${esUltimo ? ' ultimo' : ''}`;
  el.textContent = String(numero);
  el.title = esUltimo ? `Punto ${numero} (último)` : `Punto ${numero} del trazado`;
  return el;
}

function elementoParadaEditor(p: ParadaRuta): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'marcador-parada-editor';
  el.title = `Parada ${p.orden}: ${p.nombre}`;
  const numero = document.createElement('span');
  numero.className = 'marcador-parada-editor-numero';
  numero.textContent = String(p.orden);
  const nombre = document.createElement('span');
  nombre.className = 'marcador-parada-editor-nombre';
  nombre.textContent = p.nombre;
  el.append(numero, nombre);
  return el;
}

export function MapaEditor({ puntos, paradas, modo, onClic, claveEncuadre }: PropsMapaEditor) {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const marcadores = useRef<maplibregl.Marker[]>([]);
  const [sinMapa, setSinMapa] = useState(false);
  const [tema, setTema] = useState(() => document.documentElement.dataset.tema ?? 'claro');
  const propsRef = useRef<PropsMapaEditor>({ puntos, paradas, modo, onClic, claveEncuadre });
  propsRef.current = { puntos, paradas, modo, onClic, claveEncuadre };
  const encuadreHecho = useRef('');

  // Tema claro/oscuro: sigue al interruptor de la barra superior.
  useEffect(() => {
    const observador = new MutationObserver(() => {
      setTema(document.documentElement.dataset.tema ?? 'claro');
    });
    observador.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
    return () => observador.disconnect();
  }, []);

  const dibujarLinea = () => {
    const m = mapa.current;
    if (!m || !m.isStyleLoaded()) return;
    const coordenadas = propsRef.current.puntos.map((p) => [p.lng, p.lat] as [number, number]);
    const datos: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: coordenadas.length > 1 ? [{
        type: 'Feature', properties: {},
        geometry: { type: 'LineString', coordinates: coordenadas },
      }] : [],
    };
    const fuente = m.getSource('editor-trazado') as maplibregl.GeoJSONSource | undefined;
    if (fuente) {
      fuente.setData(datos);
    } else {
      m.addSource('editor-trazado', { type: 'geojson', data: datos });
      m.addLayer({
        id: 'editor-trazado-borde', type: 'line', source: 'editor-trazado',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#FFFFFF', 'line-width': 9, 'line-opacity': 0.9 },
      });
      m.addLayer({
        id: 'editor-trazado-linea', type: 'line', source: 'editor-trazado',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#0B7A55', 'line-width': 5 },
      });
    }
  };

  const dibujarMarcadores = () => {
    const m = mapa.current;
    if (!m) return;
    const p = propsRef.current;
    marcadores.current.forEach((mk) => mk.remove());
    marcadores.current = [];
    p.puntos.forEach((punto, i) => {
      marcadores.current.push(new maplibregl.Marker({
        element: elementoPunto(i + 1, i === p.puntos.length - 1), anchor: 'center',
      }).setLngLat([punto.lng, punto.lat]).addTo(m));
    });
    p.paradas.forEach((parada) => {
      if (parada.lat !== undefined && parada.lng !== undefined) {
        marcadores.current.push(new maplibregl.Marker({
          element: elementoParadaEditor(parada), anchor: 'bottom',
        }).setLngLat([parada.lng, parada.lat]).addTo(m));
      }
    });
  };

  // Crear el mapa una vez, centrado en Zona Mercado.
  useEffect(() => {
    if (!contenedor.current || mapa.current) return;
    let intentoOsm = false;
    let cargado = false;
    const m = new maplibregl.Map({
      container: contenedor.current,
      style: document.documentElement.dataset.tema === 'oscuro' ? ESTILO_OSCURO : ESTILO_CLARO,
      center: CENTRO_ZONA_MERCADO, // lng -75.205, lat -12.065
      zoom: 15,
      attributionControl: { compact: false },
    });
    mapa.current = m;
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    m.doubleClickZoom.disable(); // clics seguidos para trazar, sin zoom accidental
    m.getCanvas().style.cursor = 'crosshair';
    m.on('click', (e) => {
      propsRef.current.onClic(
        { lat: e.lngLat.lat, lng: e.lngLat.lng },
        e.originalEvent.shiftKey,
      );
    });
    m.on('load', () => { cargado = true; dibujarLinea(); dibujarMarcadores(); });
    m.on('styledata', () => { if (cargado) dibujarLinea(); });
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

  // Cambiar estilo al alternar tema, sin perder la línea ni los marcadores.
  const primerTema = useRef(true);
  useEffect(() => {
    if (primerTema.current) { primerTema.current = false; return; }
    const m = mapa.current;
    if (!m || sinMapa) return;
    m.setStyle(tema === 'oscuro' ? ESTILO_OSCURO : ESTILO_CLARO);
    m.once('styledata', () => dibujarLinea());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tema]);

  // Puntos o paradas nuevos: línea y marcadores al instante.
  useEffect(() => {
    if (!mapa.current || sinMapa) return;
    dibujarLinea();
    dibujarMarcadores();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puntos, paradas, sinMapa]);

  // Al cargar una ruta existente, encuadrar su trazado una sola vez.
  useEffect(() => {
    const m = mapa.current;
    if (!m || sinMapa || claveEncuadre === 'nueva' || encuadreHecho.current === claveEncuadre) return;
    const coords: [number, number][] = [
      ...puntos.map((p) => [p.lng, p.lat] as [number, number]),
      ...paradas
        .filter((p) => p.lat !== undefined && p.lng !== undefined)
        .map((p) => [p.lng as number, p.lat as number] as [number, number]),
    ];
    if (coords.length === 0) return;
    encuadreHecho.current = claveEncuadre;
    if (coords.length === 1) {
      m.flyTo({ center: coords[0], zoom: 15, duration: 600 });
      return;
    }
    const limites = coords.reduce(
      (b, c) => b.extend(c),
      new maplibregl.LngLatBounds(coords[0], coords[0]),
    );
    m.fitBounds(limites, { padding: 60, maxZoom: 16, duration: 600 });
  }, [claveEncuadre, puntos, paradas, sinMapa]);

  if (sinMapa) {
    return (
      <div className="mapa-sin-conexion" role="alert">
        <strong>Mapa no disponible sin conexión.</strong>
        <p>Las teselas de OpenFreeMap/OpenStreetMap necesitan internet para trazar sobre las calles.
          Revisa tu conexión y recarga la página; lo ya trazado sigue en la lista de al lado.</p>
      </div>
    );
  }

  return (
    <div className="mapa-real-envoltura">
      <div ref={contenedor} className="mapa-real mapa-editor" role="application"
        aria-label="Mapa real de Huancayo, Zona Mercado. Haz clic para agregar puntos del trazado o paradas de la ruta" />
      <span className="mapa-leyenda">
        {modo === 'trazado' ? 'Clic: punto del trazado · Shift + clic: parada' : 'Clic: marcar parada'}
      </span>
    </div>
  );
}
