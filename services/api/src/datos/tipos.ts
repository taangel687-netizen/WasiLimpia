export type Rol = 'admin' | 'planificacion' | 'conductor' | 'vecino';
export type FuentePosicion = 'telefono' | 'rastreador';
/** programado: turno creado al publicar una asignación de franja futura. */
export type EstadoTurno = 'programado' | 'activo' | 'pausado' | 'cerrado';
export type EstadoIncidencia = 'abierta' | 'en_revision' | 'resuelta' | 'reabierta';
export type EstadoAsignacion = 'borrador' | 'publicada';
export type FrecuenciaAsignacion = 'una_vez' | 'diaria' | 'semanal' | 'laborables';
export type ConfirmacionConductor = 'pendiente' | 'confirmada' | 'rechazada';
export type TipoNotificacion = 'incidencia' | 'aviso' | 'turno' | 'planificacion' | 'sistema' | 'alerta';
export type TipoAlerta = 'fuera_de_ruta' | 'sin_senal' | 'tiempo_quieto' | 'velocidad_excesiva';
export type EstadoAlerta = 'activa' | 'reconocida' | 'resuelta';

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
  /** Confirmación heredada de su asignación (la actualiza el conductor). */
  confirmacionConductor?: ConfirmacionConductor;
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
/**
 * Asignación de planificación: ruta publicada + conductor + vehículo en
 * fecha/franja, una vez o periódica. Sin frecuencia (datos viejos) = una_vez
 * en su fecha. fecha = fechaInicio (compatibilidad). Sin fechaFin, la
 * periódica genera turnos en un horizonte de 30 días.
 */
export interface Asignacion {
  id: string; organizacionId: string; fecha: string; franja: string;
  rutaId: string; vehiculoId: string; conductorId: string;
  estado: EstadoAsignacion; turnoId?: string; creadaEn: string; publicadaEn?: string;
  frecuencia?: FrecuenciaAsignacion;
  /** Solo semanal: 1=lunes .. 7=domingo. */
  diasSemana?: number[];
  fechaInicio?: string; fechaFin?: string;
  confirmacionConductor?: ConfirmacionConductor; confirmadaEn?: string;
  /** Última fecha (YYYY-MM-DD) en que se envió el recordatorio al conductor. */
  ultimoRecordatorioFecha?: string;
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

/** Franja horaria de servicio configurable; etiqueta calza con datos viejos ('9:00-11:30'). */
export interface FranjaConfig {
  id: string; nombre: string;
  /** 'HH:MM' 24 h con cero inicial (ej. '07:00'). */
  horaInicio: string; horaFin: string; activa: boolean;
  /** `${horaInicio}-${horaFin}` sin cero inicial en la hora (ej. '7:00-9:30'). */
  etiqueta: string;
}
/** Todo lo asignable de la organización: horarios, días y umbrales de alerta/aviso. */
export interface ConfiguracionOrganizacion {
  organizacionId: string; nombreOrganizacion: string;
  zonaHoraria: string;
  /** 1=lunes .. 7=domingo. */
  diasServicio: number[];
  franjas: FranjaConfig[];
  avisoCercaniaMinutos: number; avisoCercaniaRadioM: number;
  tiempoQuietoAlertaMin: number; desvioRutaAlertaM: number;
  sinSenalAlertaMin: number; velocidadMaximaKmh: number;
  /** Minutos antes de la franja en que se recuerda el turno al conductor. */
  recordatorioConductorMin: number;
  /** Radio (m) a la ruta/parada publicada dentro del cual una casa queda asignada a esa zona. */
  coberturaZonaRadioM: number;
  actualizadaEn: string;
}
/** Alerta operativa para admin/planificación (camión fuera de ruta, sin señal, etc.). */
export interface Alerta {
  id: string; organizacionId: string; turnoId: string; vehiculoId: string;
  vehiculoCodigo: string; conductorNombre: string; zonaNombre: string;
  rutaNombre: string; franja: string;
  tipo: TipoAlerta; estado: EstadoAlerta;
  /** Texto medible para el admin (qué pasó y contra qué umbral). */
  detalle: string; valorMedido: number; umbral: number; unidad: string;
  creadaEn: string; actualizadaEn: string;
  reconocidaEn?: string; resueltaEn?: string;
  resolucion?: 'automatica' | 'admin';
}

/** Todas las colecciones que el almacén carga/persiste como una unidad. */
export interface Colecciones {
  organizaciones: Organizacion[]; sedes: Sede[]; usuarios: Usuario[]; zonas: Zona[];
  rutas: Ruta[]; vehiculos: Vehiculo[]; conductores: Conductor[]; turnos: Turno[];
  posiciones: Posicion[]; incidencias: Incidencia[]; avisos: Aviso[]; estimaciones: Estimacion[];
  asignaciones: Asignacion[]; notificaciones: Notificacion[]; publicaciones: Publicacion[];
  configuraciones: ConfiguracionOrganizacion[]; alertas: Alerta[];
}
