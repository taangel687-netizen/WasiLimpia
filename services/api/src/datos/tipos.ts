export type Rol = 'admin' | 'planificacion' | 'conductor' | 'vecino';
export type FuentePosicion = 'telefono' | 'rastreador';
/** programado: turno creado al publicar una asignación de franja futura. */
export type EstadoTurno = 'programado' | 'activo' | 'pausado' | 'cerrado';
export type EstadoIncidencia = 'abierta' | 'en_revision' | 'resuelta' | 'reabierta';
export type EstadoAsignacion = 'borrador' | 'publicada';
export type TipoNotificacion = 'incidencia' | 'aviso' | 'turno' | 'planificacion' | 'sistema';

export interface Organizacion { id: string; nombre: string; ruc?: string; activa: boolean; }
export interface Sede { id: string; organizacionId: string; nombre: string; direccion?: string; }
export interface Usuario {
  id: string; organizacionId: string; sedeId?: string; nombre: string; correo: string;
  claveHash: string; rol: Rol; activo: boolean;
  casa?: { lat: number; lng: number; direccion: string; zonaId: string };
}
export interface Zona { id: string; organizacionId: string; nombre: string; slug: string; franja: string; }
export interface ParadaRuta { id: string; orden: number; nombre: string; lat: number; lng: number; }
export interface PuntoTrazado { lat: number; lng: number; }
export interface Ruta {
  id: string; organizacionId: string; zonaId: string; nombre: string;
  franja?: string;
  version: number; estado: 'borrador' | 'publicada' | 'archivada'; paradas: ParadaRuta[];
  /** Polilínea trazada sobre el mapa (editor de rutas); puede ir vacía en rutas viejas. */
  trazado: PuntoTrazado[];
  /** Distancia del trazado en km; si falta, el servidor la calcula (haversine). */
  distanciaKm?: number;
}
export interface Vehiculo {
  id: string; organizacionId: string; codigo: string; placa?: string;
  capacidadKg?: number; fuenteGps: FuentePosicion; rastreadorId?: string;
  /** Conductor habitual asignado al vehículo (la asignación diaria manda en planificación). */
  conductorId?: string; activo: boolean;
}
export interface Conductor { id: string; usuarioId: string | null; nombre: string; licencia?: string; activo: boolean; }
export interface Turno {
  id: string; organizacionId: string; rutaId: string; vehiculoId: string; conductorId: string;
  estado: EstadoTurno; inicio: string; fin?: string; fechaServicio: string;
  /** Franja de la asignación que lo creó (o de la zona); se usa en conflictos. */
  franja?: string;
  asignacionId?: string;
}
export interface Posicion {
  id: string; turnoId: string; lat: number; lng: number; velocidadKmh: number;
  rumbo?: number; precisionM?: number; fuente: FuentePosicion; registradaEn: string; recibidaEn: string;
}
export interface Incidencia {
  id: string; organizacionId: string; turnoId?: string; zonaId?: string; reportadaPor: string;
  tipo: string; descripcion: string; estado: EstadoIncidencia;
  evidencia?: { nombre: string; url: string; tipoMime?: string };
  creadaEn: string; resueltaEn?: string; resolucion?: string;
}
export interface Aviso {
  id: string; vecinoId: string; turnoId: string; tipo: 'cercania' | 'llegada' | 'servicio';
  mensaje: string; etaMinutos: number; creadoEn: string; leido: boolean;
}
export interface Estimacion {
  id: string; turnoId?: string; vecinoId?: string; zona: string; distanciaKm: number;
  velocidadKmh: number; minutos: number; motor: string; creadaEn: string;
  /** Error firmado (estimado - real) cuando ya se conoce la llegada; en el seed es simulado. */
  errorMin?: number;
}
export interface ParadaDetectada {
  inicio: string; fin: string; duracionS: number; lat: number; lng: number; muestras: number;
}
/** Asignación de planificación: ruta publicada + conductor + vehículo en fecha/franja. */
export interface Asignacion {
  id: string; organizacionId: string; fecha: string; franja: string;
  rutaId: string; vehiculoId: string; conductorId: string;
  estado: EstadoAsignacion; turnoId?: string; creadaEn: string; publicadaEn?: string;
}
export interface Notificacion {
  id: string; organizacionId: string;
  /** Destinatario concreto; si falta y audiencia='operacion', la ven admin/planificación. */
  usuarioId?: string; audiencia: 'operacion' | 'usuario';
  titulo: string; mensaje: string; tipo: TipoNotificacion; creadaEn: string; leida: boolean;
}
export interface Publicacion {
  id: string; organizacionId: string; zonaId: string; titulo: string; mensaje: string;
  creadaEn: string; autor: string; autorId: string;
}

/** Todas las colecciones que el almacén carga/persiste como una unidad. */
export interface Colecciones {
  organizaciones: Organizacion[]; sedes: Sede[]; usuarios: Usuario[]; zonas: Zona[];
  rutas: Ruta[]; vehiculos: Vehiculo[]; conductores: Conductor[]; turnos: Turno[];
  posiciones: Posicion[]; incidencias: Incidencia[]; avisos: Aviso[]; estimaciones: Estimacion[];
  asignaciones: Asignacion[]; notificaciones: Notificacion[]; publicaciones: Publicacion[];
}
