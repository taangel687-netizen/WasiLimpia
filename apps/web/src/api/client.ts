import {
  asignacionesDemo, camionesDemo, conductoresDemo, flotaDemo, historialDemo,
  incidenciasDemo, miembrosDemo, notificacionesDemo, panelIaDemo,
  paradasAuditoriaDemo, publicacionesDemo, resumenDemo, rutasDemo, zonasDemo,
} from '../data/demo';
import type {
  Asignacion, AuditoriaTurno, Camion, Conductor, EstadoIncidencia, Incidencia,
  Miembro, Notificacion, PanelIa, ParadaRuta, Publicacion, Punto, PuntoRuta,
  ResumenOperacion, Ruta, TurnoHistorial, Usuario, Vehiculo, Zona,
} from '../types';

/**
 * Cliente real del backend NestJS de WasiLimpia.
 * Base: VITE_API_URL o http://localhost:3000. Token JWT en localStorage,
 * enviado como Authorization: Bearer en cada llamada.
 *
 * Respaldo demo: SOLO si la API no responde (error de red / timeout) se
 * devuelven los datos de src/data/demo.ts y se marca el estado «demo»
 * para que la interfaz muestre el banner de sin conexión. Si la API
 * responde con error HTTP (401, 403, 404, 409…), el error se propaga y
 * la pantalla lo muestra: no se disfraza de demo.
 */
export const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '')
  || 'http://localhost:3000';

const CLAVE_TOKEN = 'wasilimpia.token';
const CLAVE_USUARIO = 'wasilimpia.usuario';

export class ApiError extends Error {
  status: number;
  constructor(status: number, mensaje: string) {
    super(mensaje);
    this.status = status;
  }
  /** status 0 = la API no respondió (red caída, backend apagado, timeout). */
  get sinConexion() { return this.status === 0; }
}

/* ---------- estado de conexión (para el banner demo) ---------- */
let enDemo = false;
const oyentes = new Set<(demo: boolean) => void>();
function marcarDemo(valor: boolean) {
  if (enDemo === valor) return;
  enDemo = valor;
  oyentes.forEach((fn) => fn(valor));
}
export function suscribirConexion(fn: (demo: boolean) => void): () => void {
  oyentes.add(fn);
  fn(enDemo);
  return () => { oyentes.delete(fn); };
}
export const estaEnDemo = () => enDemo;

/* ---------- token / sesión ---------- */
export const tokenGuardado = () => localStorage.getItem(CLAVE_TOKEN);
export function usuarioGuardado(): Usuario | null {
  try {
    const crudo = localStorage.getItem(CLAVE_USUARIO);
    return crudo ? (JSON.parse(crudo) as Usuario) : null;
  } catch { return null; }
}
function guardarSesion(token: string, usuario: Usuario) {
  localStorage.setItem(CLAVE_TOKEN, token);
  localStorage.setItem(CLAVE_USUARIO, JSON.stringify(usuario));
}
export function cerrarSesionLocal() {
  localStorage.removeItem(CLAVE_TOKEN);
  localStorage.removeItem(CLAVE_USUARIO);
}

/* ---------- petición base ---------- */
type Obj = Record<string, unknown>;
const esObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const txt = (v: unknown, defecto = ''): string =>
  typeof v === 'string' ? v : typeof v === 'number' ? String(v) : defecto;
const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v
    : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
const lista = (v: unknown): Obj[] => {
  if (Array.isArray(v)) return v.filter(esObj);
  if (esObj(v)) {
    for (const clave of ['datos', 'items', 'resultados', 'data']) {
      if (Array.isArray(v[clave])) return (v[clave] as unknown[]).filter(esObj);
    }
  }
  return [];
};
const anidado = (o: Obj, clave: string): Obj => (esObj(o[clave]) ? (o[clave] as Obj) : {});

async function pedir<T = unknown>(ruta: string, opciones: { metodo?: string; cuerpo?: unknown; conAuth?: boolean } = {}): Promise<T> {
  const controlador = new AbortController();
  const temporizador = window.setTimeout(() => controlador.abort(), 8000);
  let respuesta: Response;
  try {
    const token = tokenGuardado();
    respuesta = await fetch(`${API_URL}${ruta}`, {
      method: opciones.metodo ?? 'GET',
      signal: controlador.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(opciones.conAuth !== false && token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(opciones.cuerpo !== undefined ? { body: JSON.stringify(opciones.cuerpo) } : {}),
    });
  } catch {
    throw new ApiError(0, `Sin conexión con el servidor (${API_URL}).`);
  } finally {
    window.clearTimeout(temporizador);
  }
  marcarDemo(false);
  const texto = await respuesta.text();
  let datos: unknown = null;
  try { datos = texto ? JSON.parse(texto) : null; } catch { datos = texto; }
  if (!respuesta.ok) {
    const mensaje = esObj(datos)
      ? (Array.isArray(datos.message) ? datos.message.join(' · ') : txt(datos.message) || txt(datos.error))
      : '';
    throw new ApiError(respuesta.status, mensaje || `El servidor respondió ${respuesta.status}.`);
  }
  return datos as T;
}

/** Lectura con respaldo demo solo ante falta de conexión. */
async function conRespaldo<T>(fn: () => Promise<T>, demo: () => T): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ApiError && e.sinConexion) {
      marcarDemo(true);
      return structuredClone(demo());
    }
    throw e;
  }
}

/** Mutación: si no hay conexión se aplica solo en local (demo); un error
 *  HTTP real (p. ej. 409 conflicto) se propaga para mostrarlo. */
async function mutacion<T>(fn: () => Promise<T>, demo: () => T): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ApiError && e.sinConexion) {
      marcarDemo(true);
      return demo();
    }
    throw e;
  }
}

/* ---------- formato / proyección ---------- */
export function fechaHora(v: unknown): string {
  const s = txt(v);
  if (!s) return '—';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}
export function hora(v: unknown): string {
  const s = txt(v);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
}
function haceCuanto(v: unknown): string {
  const s = txt(v);
  if (!s) return 'sin señal registrada';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  const seg = Math.max(0, Math.round((Date.now() - d.getTime()) / 1000));
  if (seg < 60) return `hace ${seg} s`;
  if (seg < 3600) return `hace ${Math.round(seg / 60)} min`;
  return fechaHora(s);
}

/**
 * Proyección esquemática lat/lng → lienzo del mapa dibujado (840×540),
 * centrada en Huancayo / Zona Mercado. No es un mapa real: el paso a
 * Leaflet + OpenStreetMap mantiene esta misma interfaz de pantallas.
 */
export function proyectar(lat: number, lng: number): Punto {
  const x = ((lng - -75.27) / (-75.14 - -75.27)) * 760 + 40;
  const y = ((-12.0 - lat) / (-12.0 - -12.12)) * 460 + 40;
  return { x: Math.min(810, Math.max(30, x)), y: Math.min(510, Math.max(30, y)) };
}

/** Distancia en km entre dos coordenadas (fórmula de haversine). */
export function distanciaKmEntre(a: PuntoRuta, b: PuntoRuta): number {
  const rad = (grados: number) => (grados * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Distancia estimada del trazado: suma de haversine entre puntos seguidos. */
export function distanciaTrazadoKm(puntos: PuntoRuta[]): number {
  let total = 0;
  for (let i = 1; i < puntos.length; i += 1) total += distanciaKmEntre(puntos[i - 1], puntos[i]);
  return total;
}

/** «1,24 km» o «380 m» según el tamaño, para mostrar junto al trazado. */
export function formatoDistancia(km: number): string {
  if (km <= 0) return '0 km';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(2).replace('.', ',')} km`;
}

/**
 * Lee un trazado venga como venga del backend: [{lat,lng}], [[lng,lat]]
 * o GeoJSON LineString ({type:'LineString', coordinates:[[lng,lat]]}).
 */
function leerTrazado(v: unknown): PuntoRuta[] {
  const crudos: unknown[] = Array.isArray(v)
    ? v
    : esObj(v) && Array.isArray(v.coordinates) ? (v.coordinates as unknown[]) : [];
  const puntos: PuntoRuta[] = [];
  crudos.forEach((c) => {
    if (esObj(c)) {
      const lat = num(c.lat ?? c.latitud);
      const lng = num(c.lng ?? c.longitud ?? c.lon);
      if (lat !== null && lng !== null) puntos.push({ lat, lng });
    } else if (Array.isArray(c) && c.length >= 2) {
      const lng = num(c[0]);
      const lat = num(c[1]);
      if (lat !== null && lng !== null) puntos.push({ lat, lng });
    }
  });
  return puntos;
}

/** Trazado de una ruta/turno: campo `trazado` directo o dentro de `ruta`. */
function trazadoDe(o: Obj): PuntoRuta[] {
  const directo = leerTrazado(o.trazado ?? o.trazadoRuta ?? o.recorridoPlanificado);
  if (directo.length > 1) return directo;
  const ruta = anidado(o, 'ruta');
  const deRuta = leerTrazado(ruta.trazado ?? ruta.trazadoRuta);
  if (deRuta.length > 1) return deRuta;
  const version = anidado(o, 'versionActual');
  return leerTrazado(version.trazado);
}

const aLngLat = (puntos: PuntoRuta[]): [number, number][] =>
  puntos.map((p) => [p.lng, p.lat] as [number, number]);

/** Línea del recorrido planificado: trazado guardado o unión de paradas. */
function lineaPlanificada(trazado: PuntoRuta[], paradas: ParadaRuta[]): [number, number][] {
  if (trazado.length > 1) return aLngLat(trazado);
  const conCoords = paradas
    .filter((p) => p.lat !== undefined && p.lng !== undefined)
    .map((p) => ({ lat: p.lat as number, lng: p.lng as number }));
  return conCoords.length > 1 ? aLngLat(conCoords) : [];
}

/* ---------- mapeadores tolerantes a la forma exacta del backend ---------- */
function mapearUsuario(crudo: unknown): Usuario {
  const o = esObj(crudo) ? (esObj(crudo.usuario) ? (crudo.usuario as Obj) : crudo) : {};
  return {
    id: txt(o.id ?? o.usuarioId),
    nombre: txt(o.nombre ?? o.name, txt(o.correo ?? o.email, 'Usuario')),
    correo: txt(o.correo ?? o.email),
    rol: txt(o.rol ?? o.role, 'vecino'),
    organizacionId: txt(o.organizacionId) || undefined,
    zonaId: txt(o.zonaId) || undefined,
  };
}

function estadoCamion(estadoTurno: string, velocidad: number | null, tienePosicion: boolean): Camion['estado'] {
  const e = estadoTurno.toLowerCase();
  if (e.includes('cerr') || e.includes('final') || e.includes('complet')) return 'cerrado';
  if (!tienePosicion) return 'sin-senal';
  if (e.includes('paus') || e.includes('deten') || velocidad === 0) return 'detenido';
  return 'en-ruta';
}

function mapearTurnoResumen(o: Obj): Camion {
  const pos = esObj(o.ultimaPosicion) ? (o.ultimaPosicion as Obj) : null;
  const lat = pos ? num(pos.lat ?? pos.latitud) : null;
  const lng = pos ? num(pos.lng ?? pos.longitud ?? pos.lon) : null;
  const velocidad = pos ? num(pos.velocidadKmh ?? pos.velocidad) : null;
  const estadoTurno = txt(o.estado, 'en_curso');
  const punto = lat !== null && lng !== null ? proyectar(lat, lng) : undefined;
  return {
    id: txt(o.turnoId ?? o.id),
    unidad: txt(o.vehiculoCodigo ?? o.codigoVehiculo ?? anidado(o, 'vehiculo').codigo, 'Unidad'),
    placa: txt(o.placa ?? anidado(o, 'vehiculo').placa),
    conductor: txt(o.conductorNombre ?? anidado(o, 'conductor').nombre, 'Sin conductor'),
    ruta: txt(o.rutaNombre ?? anidado(o, 'ruta').nombre, 'Ruta'),
    zona: txt(o.zonaNombre ?? anidado(o, 'zona').nombre, 'Zona'),
    estado: estadoCamion(estadoTurno, velocidad, !!pos),
    estadoTurno,
    velocidadKmh: velocidad,
    etaMin: num(o.etaMinutos ?? o.etaMin),
    motorEta: txt(o.motorEta) || undefined,
    fuente: txt(o.fuenteGps).toLowerCase().includes('rastreador') ? 'rastreador' : 'telefono',
    franja: txt(o.franja, '—'),
    ultimaSenal: pos ? haceCuanto(pos.registradaEn ?? pos.creadaEn) : 'sin posición aún',
    lat, lng,
    rumbo: pos ? num(pos.rumbo ?? pos.heading ?? pos.direccion) : null,
    trazo: punto ? [punto, punto] : [],
    trazoLatLng: lat !== null && lng !== null ? [[lng, lat]] : [],
    punto,
    rutaId: txt(o.rutaId ?? anidado(o, 'ruta').id) || undefined,
    trazadoRuta: lineaPlanificada(trazadoDe(o), leerParadas(anidado(o, 'ruta').paradas ?? o.paradasRuta)),
  };
}

/** Paradas tal como las guarda el backend: nombre, orden y lat/lng reales. */
function leerParadas(v: unknown): ParadaRuta[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((p, i): ParadaRuta | null => {
      if (esObj(p)) {
        const nombre = txt(p.nombre ?? p.name);
        if (!nombre) return null;
        const lat = num(p.lat ?? p.latitud);
        const lng = num(p.lng ?? p.longitud ?? p.lon);
        return {
          nombre,
          orden: num(p.orden) ?? i + 1,
          ...(lat !== null && lng !== null ? { lat, lng } : {}),
        };
      }
      const nombre = txt(p);
      return nombre ? { nombre, orden: i + 1 } : null;
    })
    .filter((p): p is ParadaRuta => p !== null)
    .sort((a, b) => a.orden - b.orden);
}

function mapearRuta(o: Obj, zonas: Zona[] = []): Ruta {
  const zonaId = txt(o.zonaId ?? anidado(o, 'zona').id) || undefined;
  const zonaCatalogo = zonas.find((z) => z.id === zonaId);
  const estado = txt(o.estado, 'publicada');
  const versionCruda = o.version;
  const paradas = leerParadas(o.paradas);
  const trazado = trazadoDe(o);
  // Si el backend no manda distancia, se estima del trazado o de las paradas.
  const puntosDistancia = trazado.length > 1
    ? trazado
    : paradas.filter((p) => p.lat !== undefined && p.lng !== undefined)
        .map((p) => ({ lat: p.lat as number, lng: p.lng as number }));
  const distanciaEstimada = puntosDistancia.length > 1 ? distanciaTrazadoKm(puntosDistancia) : null;
  return {
    id: txt(o.id),
    nombre: txt(o.nombre ?? o.name, 'Ruta'),
    zona: txt(o.zonaNombre ?? anidado(o, 'zona').nombre) || zonaCatalogo?.nombre || 'Zona',
    zonaId,
    version: typeof versionCruda === 'number'
      ? `v${versionCruda} ${estado}`
      : txt(versionCruda, estado),
    estado,
    // La ruta puede no traer franja: manda la de su zona.
    franja: txt(o.franja ?? o.horario) || zonaCatalogo?.franja || '—',
    distanciaKm: num(o.distanciaKm ?? o.distancia) ?? distanciaEstimada,
    paradas,
    trazado,
    actualizada: fechaHora(o.actualizadaEn ?? o.updatedAt ?? o.creadaEn),
  };
}

function mapearZona(o: Obj): Zona {
  return {
    id: txt(o.id),
    nombre: txt(o.nombre ?? o.name, 'Zona'),
    franja: txt(o.franja).replace('-', '–') || undefined,
  };
}

/** Zonas sin respaldo demo, para completar nombre/franja de las rutas.
 *  Si falla, las rutas se muestran igual con lo que traigan. */
async function zonasSilencioso(): Promise<Zona[]> {
  try { return lista(await pedir('/zonas')).map(mapearZona); }
  catch { return []; }
}

/** Catálogo de rutas con caché corta: Operación se refresca cada 15 s y
 *  no hace falta pedir las rutas en cada refresco. */
let catalogoCache: { rutas: Ruta[]; vence: number } | null = null;
async function catalogoRutasSilencioso(): Promise<Ruta[]> {
  if (catalogoCache && catalogoCache.vence > Date.now()) return catalogoCache.rutas;
  try {
    const [crudas, zonas] = await Promise.all([pedir('/rutas'), zonasSilencioso()]);
    const rutas = lista(crudas).map((o) => mapearRuta(o, zonas));
    catalogoCache = { rutas, vence: Date.now() + 60000 };
    return rutas;
  } catch { return catalogoCache?.rutas ?? []; }
}
function invalidarCatalogoRutas() { catalogoCache = null; }

function mapearAsignacion(o: Obj): Asignacion {
  return {
    id: txt(o.id),
    fecha: txt(o.fecha).slice(0, 10) || fechaHora(o.fecha),
    franja: txt(o.franja, '—'),
    rutaId: txt(o.rutaId ?? anidado(o, 'ruta').id),
    rutaNombre: txt(o.rutaNombre ?? anidado(o, 'ruta').nombre, 'Ruta'),
    zonaNombre: txt(o.zonaNombre ?? anidado(o, 'zona').nombre, ''),
    vehiculoId: txt(o.vehiculoId ?? anidado(o, 'vehiculo').id),
    vehiculoCodigo: txt(o.vehiculoCodigo ?? anidado(o, 'vehiculo').codigo, 'Unidad'),
    conductorId: txt(o.conductorId ?? anidado(o, 'conductor').id),
    conductorNombre: txt(o.conductorNombre ?? anidado(o, 'conductor').nombre, 'Conductor'),
    estado: txt(o.estado, 'borrador'),
  };
}

function mapearVehiculo(o: Obj): Vehiculo {
  const fuente = txt(o.fuenteGps ?? o.fuente).toLowerCase();
  return {
    id: txt(o.id),
    unidad: txt(o.codigo ?? o.unidad ?? o.nombre, 'Unidad'),
    placa: txt(o.placa, '—'),
    capacidadKg: num(o.capacidadKg ?? o.capacidad),
    fuente: fuente.includes('rastreador') ? 'rastreador' : 'telefono',
    rastreadorId: txt(o.rastreadorId),
    conductorId: txt(o.conductorId ?? anidado(o, 'conductor').id),
    conductorNombre: txt(o.conductorNombre ?? anidado(o, 'conductor').nombre),
    activo: o.activo !== false,
  };
}

function mapearConductor(o: Obj): Conductor {
  return {
    id: txt(o.id),
    nombre: txt(o.nombre ?? o.name ?? anidado(o, 'usuario').nombre, 'Conductor'),
    licencia: txt(o.licencia),
    activo: o.activo !== false,
    usuarioId: txt(o.usuarioId ?? anidado(o, 'usuario').id),
    correo: txt(o.correo ?? anidado(o, 'usuario').correo) || undefined,
  };
}

function normalizarEstadoIncidencia(v: unknown): EstadoIncidencia {
  const e = txt(v, 'nueva').toLowerCase().replace(/[\s_]+/g, '-');
  if (e.includes('atencion') || e.includes('revision') || e.includes('proceso') || e.includes('curso')) return 'en-atencion';
  if (e.includes('resuelt') || e.includes('cerrad') || e.includes('atendid')) return 'resuelta';
  if (e.includes('descart') || e.includes('rechaz')) return 'descartada';
  return 'nueva';
}

function mapearIncidencia(o: Obj): Incidencia {
  return {
    id: txt(o.id),
    titulo: txt(o.titulo ?? o.title, 'Incidencia'),
    tipo: txt(o.tipo ?? o.categoria, 'General'),
    zona: txt(o.zonaNombre ?? anidado(o, 'zona').nombre, 'Zona'),
    zonaId: txt(o.zonaId ?? anidado(o, 'zona').id) || undefined,
    origen: txt(o.origen ?? anidado(o, 'reportante').rol, 'vecino'),
    estado: normalizarEstadoIncidencia(o.estado),
    responsable: txt(o.responsableNombre ?? anidado(o, 'responsable').nombre, 'Sin asignar'),
    fecha: fechaHora(o.creadaEn ?? o.createdAt ?? o.fecha),
    descripcion: txt(o.descripcion ?? o.detalle, ''),
    ubicacion: txt(o.ubicacion ?? o.direccion ?? o.referencia, '—'),
  };
}

function mapearHistorial(o: Obj): TurnoHistorial {
  const duracionMin = num(o.duracionMin ?? o.duracionMinutos);
  return {
    id: txt(o.id ?? o.turnoId),
    fecha: fechaHora(o.fecha ?? o.iniciadoEn ?? o.creadoEn ?? o.cerradoEn),
    ruta: txt(o.rutaNombre ?? anidado(o, 'ruta').nombre, 'Ruta'),
    zona: txt(o.zonaNombre ?? anidado(o, 'zona').nombre, 'Zona'),
    conductor: txt(o.conductorNombre ?? anidado(o, 'conductor').nombre, 'Conductor'),
    unidad: txt(o.vehiculoCodigo ?? anidado(o, 'vehiculo').codigo, 'Unidad'),
    rutaId: txt(o.rutaId ?? anidado(o, 'ruta').id) || undefined,
    zonaId: txt(o.zonaId ?? anidado(o, 'zona').id) || undefined,
    vehiculoId: txt(o.vehiculoId ?? anidado(o, 'vehiculo').id) || undefined,
    conductorId: txt(o.conductorId ?? anidado(o, 'conductor').id) || undefined,
    estado: txt(o.estado, 'cerrado'),
    duracion: txt(o.duracion) || (duracionMin !== null
      ? `${Math.floor(duracionMin / 60)} h ${String(Math.round(duracionMin % 60)).padStart(2, '0')} min` : '—'),
    duracionMin,
    distanciaKm: num(o.distanciaKm ?? o.distancia),
    paradas: num(o.paradas ?? o.paradasDetectadas),
    tiempoQuietoMin: num(o.tiempoQuietoMin ?? o.minutosQuieto),
    incidencias: num(o.incidencias ?? o.totalIncidencias),
  };
}

function paresEtiquetaValor(o: Obj, excluir: string[] = []): { etiqueta: string; valor: string }[] {
  return Object.entries(o)
    .filter(([k, v]) => !excluir.includes(k) && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'))
    .slice(0, 12)
    .map(([k, v]) => ({
      etiqueta: k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()),
      valor: typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? fechaHora(v) : String(v),
    }));
}

/* ---------- API pública ---------- */
export interface NuevaAsignacion { fecha: string; franja: string; rutaId: string; vehiculoId: string; conductorId: string }
export interface NuevaIncidencia { titulo: string; descripcion: string; tipo?: string; zonaId?: string; ubicacion?: string }
export interface NuevaPublicacion { zonaId: string; titulo: string; mensaje: string }
export interface DatosVehiculo { codigo: string; placa: string; capacidadKg: number; fuenteGps: 'telefono' | 'rastreador'; rastreadorId?: string; conductorId?: string }
export interface DatosConductor { nombre: string; licencia: string; correo?: string; clave?: string }
export interface FiltrosHistorial { fecha?: string; zonaId?: string; rutaId?: string; vehiculoId?: string; conductorId?: string }
/** Lo que se guarda desde el editor de rutas sobre el mapa. */
export interface DatosRuta {
  nombre: string; zonaId: string; franja: string;
  paradas: ParadaRuta[]; trazado: PuntoRuta[];
}

/** Cómo quedó guardada la edición de una ruta existente. */
export type ViaGuardadoRuta = 'versiones' | 'patch' | 'nueva' | 'demo';
export interface ResultadoGuardadoRuta { ruta: Ruta; via: ViaGuardadoRuta }

/** Cuerpo exacto que se envía al backend al guardar una ruta del editor. */
function cuerpoRuta(dto: DatosRuta): Obj {
  return {
    nombre: dto.nombre,
    zonaId: dto.zonaId,
    franja: dto.franja,
    estado: 'publicada',
    distanciaKm: Math.round(distanciaTrazadoKm(dto.trazado) * 100) / 100,
    paradas: dto.paradas.map((p, i) => ({
      nombre: p.nombre,
      orden: i + 1,
      ...(p.lat !== undefined && p.lng !== undefined ? { lat: p.lat, lng: p.lng } : {}),
    })),
    trazado: dto.trazado.map((p) => ({ lat: p.lat, lng: p.lng })),
  };
}

/** Ruta local cuando no hay servidor (modo demostración). */
function rutaDemoDesde(dto: DatosRuta): Ruta {
  return {
    id: `demo-ruta-${Date.now()}`,
    nombre: dto.nombre,
    zona: zonasDemo.find((z) => z.id === dto.zonaId)?.nombre ?? 'Zona',
    zonaId: dto.zonaId,
    version: 'v1 publicada (demo)',
    estado: 'publicada',
    franja: dto.franja,
    distanciaKm: distanciaTrazadoKm(dto.trazado),
    paradas: dto.paradas.map((p, i) => ({ ...p, orden: i + 1 })),
    trazado: dto.trazado,
    actualizada: 'Ahora (demo)',
  };
}

export const api = {
  /* Auth */
  async salud(): Promise<boolean> {
    try { await pedir('/salud', { conAuth: false }); return true; }
    catch { return false; }
  },
  async login(correo: string, clave: string): Promise<Usuario> {
    const datos = await pedir<Obj>('/auth/login', { metodo: 'POST', cuerpo: { correo, clave }, conAuth: false });
    const token = txt(datos.token ?? datos.accessToken ?? datos.access_token);
    if (!token) throw new ApiError(500, 'El servidor no devolvió un token de sesión.');
    let usuario = mapearUsuario(datos);
    guardarSesion(token, usuario);
    if (!usuario.correo) { // login solo trajo token: completar con /auth/yo
      usuario = await api.yo();
      guardarSesion(token, usuario);
    }
    return usuario;
  },
  async yo(): Promise<Usuario> {
    const datos = await pedir('/auth/yo');
    const usuario = mapearUsuario(datos);
    const token = tokenGuardado();
    if (token) guardarSesion(token, usuario);
    return usuario;
  },
  logout() { cerrarSesionLocal(); },

  /* Operación */
  resumenOperacion(): Promise<ResumenOperacion> {
    return conRespaldo(async () => {
      const o = await pedir<Obj>('/operacion/resumen');
      const conteos = esObj(o.conteos) ? (o.conteos as Obj) : {};
      const turnos = lista(o.turnos).map(mapearTurnoResumen);
      // Recorrido planificado: si el turno no trae trazado, se cruza con el
      // catálogo de rutas (por id o por nombre) para dibujarlo bajo el camión.
      if (turnos.some((t) => !t.trazadoRuta || t.trazadoRuta.length < 2)) {
        const catalogo = await catalogoRutasSilencioso();
        turnos.forEach((t) => {
          if (t.trazadoRuta && t.trazadoRuta.length > 1) return;
          const ruta = catalogo.find((r) => (t.rutaId && r.id === t.rutaId)
            || r.nombre.toLowerCase() === t.ruta.toLowerCase());
          if (ruta) {
            t.rutaId = t.rutaId ?? ruta.id;
            t.trazadoRuta = lineaPlanificada(ruta.trazado, ruta.paradas);
          }
        });
      }
      return {
        generadoEn: txt(o.generadoEn, new Date().toISOString()),
        conteos: {
          turnosActivos: num(conteos.turnosActivos) ?? 0,
          incidenciasAbiertas: num(conteos.incidenciasAbiertas) ?? 0,
          avisosHoy: num(conteos.avisosHoy) ?? 0,
        },
        turnos,
      };
    }, () => resumenDemo);
  },
  pausarTurno(id: string) { return mutacion(() => pedir(`/turnos/${id}/pausar`, { metodo: 'POST' }), () => null); },
  reanudarTurno(id: string) { return mutacion(() => pedir(`/turnos/${id}/reanudar`, { metodo: 'POST' }), () => null); },
  cerrarTurno(id: string) { return mutacion(() => pedir(`/turnos/${id}/cerrar`, { metodo: 'POST' }), () => null); },

  /* Planificación: asignar ruta a conductor */
  asignaciones(): Promise<Asignacion[]> {
    return conRespaldo(async () => lista(await pedir('/planificacion/asignaciones')).map(mapearAsignacion),
      () => asignacionesDemo);
  },
  crearAsignacion(dto: NuevaAsignacion): Promise<Asignacion> {
    return mutacion(async () => mapearAsignacion(await pedir<Obj>('/planificacion/asignaciones', { metodo: 'POST', cuerpo: dto })),
      () => ({
        id: `demo-asig-${Date.now()}`, fecha: dto.fecha, franja: dto.franja,
        rutaId: dto.rutaId, rutaNombre: rutasDemo.find((r) => r.id === dto.rutaId)?.nombre ?? 'Ruta (demo)',
        zonaNombre: rutasDemo.find((r) => r.id === dto.rutaId)?.zona ?? '',
        vehiculoId: dto.vehiculoId, vehiculoCodigo: flotaDemo.find((v) => v.id === dto.vehiculoId)?.unidad ?? 'Unidad (demo)',
        conductorId: dto.conductorId, conductorNombre: conductoresDemo.find((c) => c.id === dto.conductorId)?.nombre ?? 'Conductor (demo)',
        estado: 'borrador',
      }));
  },
  publicarAsignacion(id: string) {
    return mutacion(() => pedir(`/planificacion/asignaciones/${id}/publicar`, { metodo: 'POST' }), () => null);
  },

  /* Catálogos */
  rutas(): Promise<Ruta[]> {
    return conRespaldo(async () => {
      const [crudas, zonas] = await Promise.all([pedir('/rutas'), zonasSilencioso()]);
      const rutas = lista(crudas).map((o) => mapearRuta(o, zonas));
      catalogoCache = { rutas, vence: Date.now() + 60000 };
      return rutas;
    }, () => rutasDemo);
  },
  /** Detalle de una ruta para cargarla en el editor (trazado y paradas). */
  rutaDetalle(id: string): Promise<Ruta> {
    return conRespaldo(async () => {
      const [cruda, zonas] = await Promise.all([
        pedir<Obj>(`/rutas/${id}`), zonasSilencioso(),
      ]);
      return mapearRuta(cruda, zonas);
    }, () => {
      const demo = rutasDemo.find((r) => r.id === id);
      if (!demo) throw new ApiError(404, 'Ruta no encontrada.');
      return demo;
    });
  },
  /**
   * Guarda una ruta trazada en el mapa: POST /rutas con nombre, zona,
   * franja, estado publicada, paradas con lat/lng reales y el trazado.
   * (El backend actual guarda las paradas con coordenadas; franja y
   * trazado viajan en el cuerpo para cuando los persista.)
   */
  crearRuta(dto: DatosRuta): Promise<Ruta> {
    return mutacion(async () => {
      const zonas = await zonasSilencioso();
      const creada = mapearRuta(
        await pedir<Obj>('/rutas', { metodo: 'POST', cuerpo: cuerpoRuta(dto) }), zonas);
      invalidarCatalogoRutas();
      // Lo que el servidor no devuelva (franja/trazado) se conserva de lo
      // trazado, para que la pantalla muestre la ruta tal como se dibujó.
      return {
        ...creada,
        franja: creada.franja === '—' ? dto.franja : creada.franja,
        trazado: creada.trazado.length > 1 ? creada.trazado : dto.trazado,
        distanciaKm: creada.distanciaKm ?? distanciaTrazadoKm(dto.trazado),
      };
    }, () => rutaDemoDesde(dto));
  },
  /**
   * Guarda la edición de una ruta existente, tolerante al backend:
   * 1) POST /rutas/:id/versiones (nueva versión), 2) si responde 404,
   * PATCH /rutas/:id, 3) si tampoco existe, POST /rutas como ruta nueva
   * publicada (via: 'nueva') para que el trabajo no se pierda. Cualquier
   * otro error del servidor se propaga y se muestra en pantalla.
   */
  guardarVersionRuta(id: string, dto: DatosRuta): Promise<ResultadoGuardadoRuta> {
    return mutacion(async () => {
      const cuerpo = cuerpoRuta(dto);
      const completar = (ruta: Ruta): Ruta => ({
        ...ruta,
        franja: ruta.franja === '—' ? dto.franja : ruta.franja,
        trazado: ruta.trazado.length > 1 ? ruta.trazado : dto.trazado,
        distanciaKm: ruta.distanciaKm ?? distanciaTrazadoKm(dto.trazado),
      });
      try {
        const zonas = await zonasSilencioso();
        const ruta = completar(mapearRuta(
          await pedir<Obj>(`/rutas/${id}/versiones`, { metodo: 'POST', cuerpo }), zonas));
        invalidarCatalogoRutas();
        return { ruta: ruta.id ? ruta : { ...ruta, id }, via: 'versiones' as ViaGuardadoRuta };
      } catch (e) {
        if (!(e instanceof ApiError) || e.status !== 404) throw e;
      }
      try {
        const zonas = await zonasSilencioso();
        const ruta = completar(mapearRuta(
          await pedir<Obj>(`/rutas/${id}`, { metodo: 'PATCH', cuerpo }), zonas));
        invalidarCatalogoRutas();
        return { ruta: ruta.id ? ruta : { ...ruta, id }, via: 'patch' as ViaGuardadoRuta };
      } catch (e) {
        if (!(e instanceof ApiError) || e.status !== 404) throw e;
      }
      const ruta = await api.crearRuta(dto);
      return { ruta, via: 'nueva' as ViaGuardadoRuta };
    }, () => ({ ruta: { ...rutaDemoDesde(dto), id }, via: 'demo' as ViaGuardadoRuta }));
  },
  zonas(): Promise<Zona[]> {
    return conRespaldo(async () => lista(await pedir('/zonas')).map(mapearZona), () => zonasDemo);
  },
  vehiculos(): Promise<Vehiculo[]> {
    return conRespaldo(async () => lista(await pedir('/flota/vehiculos')).map(mapearVehiculo), () => flotaDemo);
  },
  conductores(): Promise<Conductor[]> {
    return conRespaldo(async () => lista(await pedir('/flota/conductores')).map(mapearConductor),
      () => conductoresDemo);
  },
  crearVehiculo(dto: DatosVehiculo): Promise<Vehiculo> {
    return mutacion(async () => mapearVehiculo(await pedir<Obj>('/flota/vehiculos', { metodo: 'POST', cuerpo: dto })),
      () => ({
        id: `demo-veh-${Date.now()}`, unidad: dto.codigo, placa: dto.placa,
        capacidadKg: dto.capacidadKg, fuente: dto.fuenteGps,
        rastreadorId: dto.rastreadorId ?? '', conductorId: dto.conductorId ?? '',
        conductorNombre: conductoresDemo.find((c) => c.id === dto.conductorId)?.nombre ?? '',
        activo: true,
      }));
  },
  editarVehiculo(id: string, dto: Partial<DatosVehiculo>): Promise<Vehiculo> {
    return mutacion(async () => mapearVehiculo(await pedir<Obj>(`/flota/vehiculos/${id}`, { metodo: 'PATCH', cuerpo: dto })),
      () => {
        const base = flotaDemo.find((v) => v.id === id);
        return {
          id, unidad: dto.codigo ?? base?.unidad ?? 'Unidad', placa: dto.placa ?? base?.placa ?? '—',
          capacidadKg: dto.capacidadKg ?? base?.capacidadKg ?? null,
          fuente: dto.fuenteGps ?? base?.fuente ?? 'telefono',
          rastreadorId: dto.rastreadorId ?? base?.rastreadorId ?? '',
          conductorId: dto.conductorId ?? base?.conductorId ?? '',
          conductorNombre: conductoresDemo.find((c) => c.id === (dto.conductorId ?? base?.conductorId))?.nombre ?? base?.conductorNombre ?? '',
          activo: base?.activo ?? true,
        };
      });
  },
  activarVehiculo(id: string) {
    return mutacion(() => pedir(`/flota/vehiculos/${id}/activar`, { metodo: 'POST' }), () => null);
  },
  desactivarVehiculo(id: string) {
    return mutacion(() => pedir(`/flota/vehiculos/${id}/desactivar`, { metodo: 'POST' }), () => null);
  },
  crearConductor(dto: DatosConductor): Promise<Conductor> {
    return mutacion(async () => mapearConductor(await pedir<Obj>('/flota/conductores', { metodo: 'POST', cuerpo: dto })),
      () => ({ id: `demo-cond-${Date.now()}`, nombre: dto.nombre, licencia: dto.licencia, activo: true, usuarioId: '', correo: dto.correo }));
  },
  editarConductor(id: string, dto: Partial<DatosConductor>): Promise<Conductor> {
    return mutacion(async () => mapearConductor(await pedir<Obj>(`/flota/conductores/${id}`, { metodo: 'PATCH', cuerpo: dto })),
      () => {
        const base = conductoresDemo.find((c) => c.id === id);
        return {
          id, nombre: dto.nombre ?? base?.nombre ?? 'Conductor',
          licencia: dto.licencia ?? base?.licencia ?? '', activo: base?.activo ?? true,
          usuarioId: base?.usuarioId ?? '', correo: dto.correo ?? base?.correo,
        };
      });
  },
  activarConductor(id: string) {
    return mutacion(() => pedir(`/flota/conductores/${id}/activar`, { metodo: 'POST' }), () => null);
  },
  desactivarConductor(id: string) {
    return mutacion(() => pedir(`/flota/conductores/${id}/desactivar`, { metodo: 'POST' }), () => null);
  },
  usuarios(): Promise<Miembro[]> {
    return conRespaldo(async () => lista(await pedir('/usuarios')).map((o) => ({
      id: txt(o.id),
      nombre: txt(o.nombre ?? o.name, txt(o.correo, 'Usuario')),
      correo: txt(o.correo ?? o.email),
      rol: txt(o.rol ?? o.role, 'vecino'),
      estado: txt(o.estado, o.activo === false ? 'inactivo' : 'activo'),
      organizacion: txt(anidado(o, 'organizacion').nombre ?? o.organizacionNombre, '—'),
    })), () => miembrosDemo);
  },
  organizaciones(): Promise<{ id: string; nombre: string }[]> {
    return conRespaldo(async () => lista(await pedir('/organizaciones')).map((o) => ({
      id: txt(o.id), nombre: txt(o.nombre ?? o.name, 'Organización'),
    })), () => [{ id: 'demo-org', nombre: 'WasiLimpia (demo)' }]);
  },

  /* Incidencias */
  incidencias(): Promise<Incidencia[]> {
    return conRespaldo(async () => lista(await pedir('/incidencias')).map(mapearIncidencia),
      () => incidenciasDemo);
  },
  crearIncidencia(dto: NuevaIncidencia): Promise<Incidencia> {
    return mutacion(async () => mapearIncidencia(await pedir<Obj>('/incidencias', { metodo: 'POST', cuerpo: dto })),
      () => ({
        id: `demo-inc-${Date.now()}`, titulo: dto.titulo, tipo: dto.tipo ?? 'General',
        zona: zonasDemo.find((z) => z.id === dto.zonaId)?.nombre ?? 'Zona Mercado', zonaId: dto.zonaId,
        origen: 'vecino', estado: 'nueva' as EstadoIncidencia, responsable: 'Sin asignar',
        fecha: 'Ahora (demo)', descripcion: dto.descripcion, ubicacion: dto.ubicacion ?? '—',
      }));
  },
  cambiarEstadoIncidencia(id: string, estado: EstadoIncidencia) {
    return mutacion(() => pedir(`/incidencias/${id}/estado`, { metodo: 'PATCH', cuerpo: { estado: estado === 'en-atencion' ? 'en_revision' : estado === 'nueva' ? 'abierta' : estado === 'descartada' ? 'resuelta' : estado } }), () => null);
  },

  /* Historial y auditoría */
  historialTurnos(filtros: FiltrosHistorial = {}): Promise<TurnoHistorial[]> {
    const params = new URLSearchParams();
    if (filtros.fecha) params.set('fecha', filtros.fecha);
    if (filtros.zonaId) params.set('zonaId', filtros.zonaId);
    if (filtros.rutaId) params.set('rutaId', filtros.rutaId);
    if (filtros.vehiculoId) params.set('vehiculoId', filtros.vehiculoId);
    if (filtros.conductorId) params.set('conductorId', filtros.conductorId);
    const query = params.toString();
    return conRespaldo(async () => lista(await pedir(`/historial/turnos${query ? `?${query}` : ''}`)).map(mapearHistorial),
      () => historialDemo.filter((t) =>
        (!filtros.zonaId || t.zonaId === filtros.zonaId)
        && (!filtros.rutaId || t.rutaId === filtros.rutaId)
        && (!filtros.vehiculoId || t.vehiculoId === filtros.vehiculoId)
        && (!filtros.conductorId || t.conductorId === filtros.conductorId)));
  },
  auditoria(turnoId: string): Promise<AuditoriaTurno> {
    return conRespaldo(async () => {
      const [aud, posCrudas] = await Promise.all([
        pedir<Obj>(`/auditoria/turnos/${turnoId}`),
        pedir(`/turnos/${turnoId}/posiciones`).catch(() => []),
      ]);
      // Posiciones GPS: endpoint de posiciones o el trayecto de la auditoría.
      const posiciones = lista(posCrudas).length > 0
        ? lista(posCrudas)
        : lista(aud.trayecto ?? aud.recorrido);
      // Recorrido planificado: trazado si viene en la auditoría; si no, la
      // ruta del turno (turno.rutaId) desde el catálogo.
      const turnoAud = anidado(aud, 'turno');
      const rutaId = txt(aud.rutaId ?? turnoAud.rutaId ?? anidado(aud, 'ruta').id) || undefined;
      let trazadoRuta = lineaPlanificada(trazadoDe(aud), leerParadas(anidado(aud, 'ruta').paradas));
      let paradasRuta = leerParadas(anidado(aud, 'ruta').paradas);
      if ((trazadoRuta.length < 2 || paradasRuta.length === 0) && rutaId) {
        const ruta = (await catalogoRutasSilencioso()).find((r) => r.id === rutaId);
        if (ruta) {
          if (trazadoRuta.length < 2) trazadoRuta = lineaPlanificada(ruta.trazado, ruta.paradas);
          if (paradasRuta.length === 0) paradasRuta = ruta.paradas;
        }
      }
      const trazo = posiciones
        .map((p) => { const la = num(p.lat ?? p.latitud); const ln = num(p.lng ?? p.longitud ?? p.lon); return la !== null && ln !== null ? proyectar(la, ln) : null; })
        .filter((p): p is Punto => p !== null);
      const paradas = lista(aud.paradas ?? aud.paradasDetectadas).map((p) => {
        const la = num(p.lat ?? p.latitud); const ln = num(p.lng ?? p.longitud ?? p.lon);
        const punto = la !== null && ln !== null ? proyectar(la, ln) : { x: 420, y: 270 };
        return {
          hora: hora(p.hora ?? p.inicio ?? p.registradaEn),
          lugar: txt(p.lugar ?? p.nombre ?? p.direccion, 'Parada detectada'),
          minutos: num(p.minutos ?? p.duracionMin) ?? 0,
          x: punto.x, y: punto.y,
          ...(la !== null && ln !== null ? { lat: la, lng: ln } : {}),
        };
      });
      const eventos = lista(aud.eventos ?? aud.lineaTiempo).map((e) => ({
        hora: hora(e.hora ?? e.creadaEn ?? e.fecha),
        texto: txt(e.texto ?? e.descripcion ?? e.tipo, 'Evento'),
      }));
      return {
        turnoId,
        resumen: paresEtiquetaValor(esObj(aud.resumen) ? (aud.resumen as Obj) : aud, ['paradas', 'paradasDetectadas', 'eventos', 'lineaTiempo', 'incidencias']),
        paradas, eventos, trazo, posiciones: posiciones.length,
        trazoLatLng: posiciones
          .map((pos) => { const la = num(pos.lat ?? pos.latitud); const ln = num(pos.lng ?? pos.longitud ?? pos.lon); return la !== null && ln !== null ? [ln, la] as [number, number] : null; })
          .filter((c): c is [number, number] => c !== null),
        incidencias: lista(aud.incidencias).map((i) => ({
          titulo: txt(i.titulo ?? i.descripcion, 'Incidencia'),
          estado: txt(i.estado, 'nueva'),
          fecha: fechaHora(i.creadaEn ?? i.fecha),
        })),
        trazadoRuta, paradasRuta, rutaId,
      };
    }, () => ({
      turnoId,
      resumen: [
        { etiqueta: 'Turno', valor: 'U-12 · Zona Mercado (demo)' },
        { etiqueta: 'Duración', valor: historialDemo[0].duracion },
        { etiqueta: 'Distancia', valor: `${historialDemo[0].distanciaKm} km` },
        { etiqueta: 'Paradas detectadas', valor: String(historialDemo[0].paradas) },
        { etiqueta: 'Tiempo quieto', valor: `${historialDemo[0].tiempoQuietoMin} min` },
        { etiqueta: 'Fuente GPS', valor: 'Teléfono del conductor' },
      ],
      paradas: paradasAuditoriaDemo,
      eventos: [
        { hora: '9:00', texto: 'Inicio de turno · comparte ubicación (demo)' },
        { hora: '10:02', texto: 'Incidencia reportada por el conductor (demo)' },
        { hora: '11:18', texto: 'Cierre de turno · deja de compartir ubicación (demo)' },
      ],
      trazo: camionesDemo[0].trazo,
      trazoLatLng: camionesDemo[0].trazoLatLng ?? [],
      posiciones: 0,
      incidencias: [{ titulo: 'Calle bloqueada por obra (demo)', estado: 'resuelta', fecha: 'Hoy 10:02 (demo)' }],
      trazadoRuta: lineaPlanificada(rutasDemo[0].trazado, rutasDemo[0].paradas),
      paradasRuta: rutasDemo[0].paradas,
      rutaId: rutasDemo[0].id,
    }));
  },

  /* Panel IA */
  panelIa(): Promise<PanelIa> {
    return conRespaldo(async () => {
      const o = await pedir<Obj>('/panel-ia/resumen');
      const historialCrudo = o.historial;
      return {
        motor: txt(o.motor, 'MindSpore'),
        errorPromedioMin: num(o.errorPromedioMin),
        precisionZonaMercado: num(o.precisionZonaMercado),
        estimacionesHoy: num(o.estimacionesHoy),
        porZona: lista(o.porZona).map((z) => ({
          zona: txt(z.zona ?? z.zonaNombre, 'Zona'),
          unidad: txt(z.vehiculoCodigo ?? z.unidad, '—'),
          etaMin: num(z.etaMinutos ?? z.etaMin),
          precision: num(z.precision),
        })),
        historial: Array.isArray(historialCrudo)
          ? lista(historialCrudo).slice(0, 8).map((h) => ({
              etiqueta: txt(h.zona ?? h.zonaNombre ?? h.rutaNombre, fechaHora(h.creadaEn ?? h.fecha)),
              valor: num(h.etaMinutos ?? h.etaMin) !== null ? `${num(h.etaMinutos ?? h.etaMin)} min` : txt(h.resultado, '—'),
            }))
          : [],
        datosEntrenamiento: typeof o.datosEntrenamiento === 'string'
          ? o.datosEntrenamiento
          : esObj(o.datosEntrenamiento)
            ? paresEtiquetaValor(o.datosEntrenamiento as Obj).map((p) => `${p.etiqueta}: ${p.valor}`).join(' · ')
            : 'Sin detalle de datos de entrenamiento.',
      };
    }, () => panelIaDemo);
  },

  /* Ciudadanía */
  publicaciones(): Promise<Publicacion[]> {
    return conRespaldo(async () => lista(await pedir('/ciudadania/publicaciones')).map((o) => ({
      id: txt(o.id),
      zonaId: txt(o.zonaId) || undefined,
      zonaNombre: txt(o.zonaNombre ?? anidado(o, 'zona').nombre, 'Zona'),
      titulo: txt(o.titulo, 'Aviso'),
      mensaje: txt(o.mensaje ?? o.descripcion),
      creadaEn: fechaHora(o.creadaEn ?? o.createdAt),
      autor: txt(o.autor ?? anidado(o, 'autor').nombre, 'Organización'),
    })), () => publicacionesDemo);
  },
  crearPublicacion(dto: NuevaPublicacion): Promise<Publicacion> {
    return mutacion(async () => {
      const o = await pedir<Obj>('/ciudadania/publicaciones', { metodo: 'POST', cuerpo: dto });
      return {
        id: txt(o.id, `pub-${Date.now()}`), zonaId: dto.zonaId,
        zonaNombre: txt(o.zonaNombre, zonasDemo.find((z) => z.id === dto.zonaId)?.nombre ?? 'Zona'),
        titulo: txt(o.titulo, dto.titulo), mensaje: txt(o.mensaje, dto.mensaje),
        creadaEn: fechaHora(o.creadaEn ?? new Date().toISOString()),
        autor: txt(o.autor, 'Organización'),
      };
    }, () => ({
      id: `demo-pub-${Date.now()}`, zonaId: dto.zonaId,
      zonaNombre: zonasDemo.find((z) => z.id === dto.zonaId)?.nombre ?? 'Zona',
      titulo: dto.titulo, mensaje: dto.mensaje, creadaEn: 'Ahora (demo)', autor: 'Organización (demo)',
    }));
  },

  /* Notificaciones */
  notificaciones(): Promise<Notificacion[]> {
    return conRespaldo(async () => lista(await pedir('/notificaciones')).map((o) => ({
      id: txt(o.id),
      titulo: txt(o.titulo, 'Notificación'),
      mensaje: txt(o.mensaje ?? o.detalle),
      tipo: txt(o.tipo, 'info'),
      creadaEn: fechaHora(o.creadaEn ?? o.createdAt),
      leida: o.leida === true,
    })), () => notificacionesDemo);
  },
  marcarLeida(id: string) {
    return mutacion(() => pedir(`/notificaciones/${id}/leida`, { metodo: 'PATCH' }), () => null);
  },
  leerTodas() {
    return mutacion(() => pedir('/notificaciones/leer-todas', { metodo: 'POST' }), () => null);
  },
};

export const mensajeError = (e: unknown): string =>
  e instanceof ApiError ? e.message : 'Ocurrió un error inesperado.';
