/** Roles reales del backend NestJS (seed local). */
export type Rol = 'admin' | 'planificacion' | 'conductor' | 'vecino';

export interface Usuario {
  id: string;
  nombre: string;
  correo: string;
  rol: Rol | string;
  organizacionId?: string;
  zonaId?: string;
}

export type EstadoCamion = 'en-ruta' | 'detenido' | 'sin-senal' | 'cerrado';
export type FuenteGps = 'telefono' | 'rastreador';
export type EstadoIncidencia = 'nueva' | 'en-atencion' | 'resuelta' | 'descartada';

export interface Punto { x: number; y: number }

/** Camión/turno tal como lo pinta la operación (mapeado desde /operacion/resumen o demo). */
export interface Camion {
  id: string; // turnoId
  unidad: string; placa: string; conductor: string; ruta: string; zona: string;
  estado: EstadoCamion; estadoTurno: string;
  velocidadKmh: number | null; etaMin: number | null; motorEta?: string;
  fuente: FuenteGps; franja: string;
  /** Confirmación del conductor, si el resumen la trae. */
  confirmacionConductor?: ConfirmacionConductor;
  ultimaSenal: string; lat: number | null; lng: number | null;
  /** Rumbo en grados (0 = norte) si el backend lo trae; orienta el camioncito. */
  rumbo: number | null;
  trazo: Punto[]; punto?: Punto;
  /** Trayecto GPS en coordenadas reales [lng, lat] para el mapa MapLibre. */
  trazoLatLng?: [number, number][];
  /** Ruta del turno, si el backend la identifica. */
  rutaId?: string;
  /** Recorrido planificado de la ruta [lng, lat]: el trazado guardado en
   *  el editor o, si el backend aún no lo devuelve, la línea entre paradas. */
  trazadoRuta?: [number, number][];
}

/** GET /operacion/resumen */
export interface ResumenOperacion {
  generadoEn: string;
  conteos: {
    turnosActivos: number; incidenciasAbiertas: number; avisosHoy: number;
    alertasActivas: number;
  };
  turnos: Camion[];
  /** Alertas activas y reconocidas del momento (panel de Operación). */
  alertasActivas: Alerta[];
}

/* ---------- Configuración de la organización y alertas ---------- */

/** Franja horaria configurable: las activas se ofrecen en Planificación
 *  y Rutas con valor = etiqueta (ej. «9:00-11:30»). */
export interface FranjaConfiguracion {
  id: string;
  nombre: string;
  horaInicio: string; // 'HH:MM'
  horaFin: string; // 'HH:MM'
  activa: boolean;
  etiqueta: string; // ej. '9:00-11:30'
}

/** GET /configuracion · PUT /configuracion (solo admin). */
export interface ConfiguracionOrganizacion {
  organizacionId: string;
  nombreOrganizacion: string;
  zonaHoraria: string; // IANA, ej. 'America/Lima'
  diasServicio: number[]; // 1 = lunes … 7 = domingo
  franjas: FranjaConfiguracion[];
  avisoCercaniaMinutos: number;
  avisoCercaniaRadioM: number;
  tiempoQuietoAlertaMin: number;
  desvioRutaAlertaM: number;
  sinSenalAlertaMin: number;
  velocidadMaximaKmh: number;
  /** Minutos antes de la franja en que se recuerda al conductor. */
  recordatorioConductorMin: number;
  actualizadaEn: string;
}

export type TipoAlerta = 'fuera_de_ruta' | 'sin_senal' | 'tiempo_quieto' | 'velocidad_excesiva';
export type EstadoAlerta = 'activa' | 'reconocida' | 'resuelta';

/** GET /alertas?estado= · también viaja en /operacion/resumen. */
export interface Alerta {
  id: string;
  turnoId: string;
  vehiculoCodigo: string;
  conductorNombre: string;
  zonaNombre: string;
  rutaNombre: string;
  franja: string;
  tipo: TipoAlerta;
  estado: EstadoAlerta;
  detalle: string;
  valorMedido: number | null;
  umbral: number | null;
  unidad: string;
  creadaEn: string;
  actualizadaEn: string;
}

/** Punto del trazado de una ruta, en coordenadas reales del clic en el mapa. */
export interface PuntoRuta { lat: number; lng: number }

/** Parada de una ruta. lat/lng reales si se marcó en el mapa (las rutas
 *  antiguas solo con nombre pueden no traerlos). */
export interface ParadaRuta { nombre: string; orden: number; lat?: number; lng?: number }

export interface Ruta {
  id: string; nombre: string; zona: string; zonaId?: string; version: string;
  estado: string;
  franja: string; distanciaKm: number | null; paradas: ParadaRuta[];
  /** Trazado guardado en el editor de rutas; vacío si el backend no lo devuelve. */
  trazado: PuntoRuta[];
  actualizada: string;
}

export interface Zona { id: string; nombre: string; franja?: string }

/** GET/POST /planificacion/asignaciones */
export type FrecuenciaAsignacion = 'una_vez' | 'diaria' | 'semanal' | 'laborables';
export type ConfirmacionConductor = 'pendiente' | 'confirmada' | 'rechazada';

export interface Asignacion {
  id: string; fecha: string; franja: string;
  frecuencia?: FrecuenciaAsignacion;
  diasSemana?: number[]; // 1 = lunes … 7 = domingo (semanal)
  fechaInicio?: string;
  fechaFin?: string;
  confirmacionConductor?: ConfirmacionConductor;
  rutaId: string; rutaNombre: string; zonaNombre: string;
  vehiculoId: string; vehiculoCodigo: string;
  conductorId: string; conductorNombre: string;
  estado: string; // borrador | publicada | ...
}

/** GET /flota/vehiculos */
export interface Vehiculo {
  id: string; unidad: string; placa: string;
  capacidadKg: number | null;
  fuente: FuenteGps; rastreadorId: string;
  conductorId: string; conductorNombre: string;
  activo: boolean;
}

/** GET /flota/conductores */
export interface Conductor {
  id: string; nombre: string; licencia: string;
  activo: boolean; usuarioId: string; correo?: string;
}

export interface Incidencia {
  id: string; titulo: string; tipo: string; zona: string; zonaId?: string;
  origen: string; estado: EstadoIncidencia; responsable: string;
  fecha: string; descripcion: string; ubicacion: string;
}

export interface TurnoHistorial {
  id: string; fecha: string; ruta: string; zona: string; conductor: string; unidad: string;
  /** Franja horaria del turno, si el backend la devuelve. */
  franja?: string;
  rutaId?: string; zonaId?: string; vehiculoId?: string; conductorId?: string;
  estado: string; duracion: string; duracionMin: number | null; distanciaKm: number | null;
  paradas: number | null; tiempoQuietoMin: number | null; incidencias: number | null;
}

export interface ParadaDetectada { hora: string; lugar: string; minutos: number; x: number; y: number; lat?: number; lng?: number }

export interface AuditoriaTurno {
  turnoId: string;
  resumen: { etiqueta: string; valor: string }[];
  paradas: ParadaDetectada[];
  eventos: { hora: string; texto: string }[];
  incidencias: { titulo: string; estado: string; fecha: string }[];
  trazo: Punto[];
  trazoLatLng: [number, number][];
  posiciones: number;
  /** Recorrido planificado de la ruta del turno [lng, lat], para compararlo
   *  con el trayecto GPS real. Vacío si no se pudo obtener la ruta. */
  trazadoRuta: [number, number][];
  /** Paradas planificadas de la ruta, con coordenadas si las hay. */
  paradasRuta: ParadaRuta[];
  rutaId?: string;
}

/** GET/POST /ciudadania/publicaciones */
export interface Publicacion {
  id: string; zonaId?: string; zonaNombre: string; titulo: string;
  mensaje: string; creadaEn: string; autor: string;
}

/** GET /notificaciones */
export interface Notificacion {
  id: string; titulo: string; mensaje: string; tipo: string;
  creadaEn: string; leida: boolean;
}

export interface Miembro {
  id: string; nombre: string; correo: string; rol: string;
  estado: string; organizacion: string;
}

export interface ZonaEta { zona: string; unidad: string; etaMin: number | null; precision: number | null }

/** GET /panel-ia/resumen */
export interface PanelIa {
  motor: string;
  errorPromedioMin: number | null;
  precisionZonaMercado: number | null;
  estimacionesHoy: number | null;
  porZona: ZonaEta[];
  historial: { etiqueta: string; valor: string }[];
  datosEntrenamiento: string;
}

/** Conflicto al crear una asignación periódica, por fecha. */
export interface ConflictoAsignacion { fecha: string; detalle: string }

/** Resultado de crear una asignación (una o varias ocurrencias). */
export interface ResultadoAsignacion {
  asignaciones: Asignacion[];
  conflictos: ConflictoAsignacion[];
}

/** GET /conductor/mis-asignaciones: hoy y próximos del conductor. */
export interface MiAsignacion {
  asignacionId: string;
  fecha: string; // YYYY-MM-DD
  franja: string;
  rutaNombre: string;
  zonaNombre: string;
  vehiculoCodigo: string;
  paradas: { orden: number; nombre: string }[];
  confirmacionConductor: ConfirmacionConductor;
  turnoId: string | null;
  estadoTurno: string;
}
