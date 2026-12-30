import type {
  Alerta, Asignacion, Camion, Conductor, ConfiguracionOrganizacion, Incidencia,
  Miembro, MiAsignacion, Notificacion, PanelIa, ParadaDetectada, Publicacion, ResumenOperacion,
  Ruta, TurnoHistorial, Vehiculo, Zona, ZonaEta,
} from '../types';

/**
 * Datos DEMO de RESPALDO (historia única: Zona Mercado, camión U-12,
 * hoy 9:00–11:30, llegada estimada IA 8 min). Ningún dato es real.
 * Solo se muestran si la API NestJS no responde (sin conexión), y la
 * interfaz lo avisa con un banner visible. Ver src/api/client.ts.
 */

export const camionesDemo: Camion[] = [
  { id: 'demo-turno-1', unidad: 'U-12', placa: 'WAS-412', conductor: 'Conductor asignado', ruta: 'Mercado', zona: 'Zona Mercado', estado: 'en-ruta', estadoTurno: 'en_curso', velocidadKmh: 12, etaMin: 8, motorEta: 'MindSpore (demo)', fuente: 'telefono', franja: '9:00–11:30', ultimaSenal: 'hace 8 s (demo)', lat: -12.0643, lng: -75.2030, rumbo: 45, punto: { x: 403, y: 260 },
    trazo: [{x:60,y:430},{x:180,y:380},{x:250,y:300},{x:390,y:270},{x:500,y:190},{x:640,y:150},{x:760,y:90}], trazoLatLng: [[-75.2090,-12.0690],[-75.2072,-12.0672],[-75.2055,-12.0658],[-75.2040,-12.0648],[-75.2020,-12.0638],[-75.2002,-12.0626]], rutaId: 'demo-ruta-1', trazadoRuta: [[-75.2090,-12.0690],[-75.2072,-12.0672],[-75.2055,-12.0658],[-75.2040,-12.0648],[-75.2020,-12.0638],[-75.2002,-12.0626]] },
  { id: 'demo-turno-2', unidad: 'U-07', placa: 'WAS-307', conductor: 'Conductora asignada', ruta: 'Centro-Este', zona: 'Centro-Este', estado: 'en-ruta', estadoTurno: 'en_curso', velocidadKmh: 18, etaMin: 14, motorEta: 'MindSpore (demo)', fuente: 'rastreador', franja: '7:00–9:30', ultimaSenal: 'hace 5 s (demo)', lat: -12.0605, lng: -75.1960, rumbo: 100, punto: { x: 318, y: 156 },
    trazo: [{x:80,y:120},{x:220,y:170},{x:360,y:150},{x:520,y:230},{x:680,y:300},{x:790,y:380}], trazoLatLng: [[-75.2040,-12.0630],[-75.2010,-12.0620],[-75.1985,-12.0612],[-75.1960,-12.0605],[-75.1935,-12.0598]] },
  { id: 'demo-turno-3', unidad: 'U-03', placa: 'WAS-103', conductor: 'Conductor asignado', ruta: 'Centro-Norte', zona: 'Centro-Norte', estado: 'detenido', estadoTurno: 'pausado', velocidadKmh: 0, etaMin: 21, motorEta: 'MindSpore (demo)', fuente: 'telefono', franja: '10:00–12:30', ultimaSenal: 'hace 6 min (demo)', lat: -12.0560, lng: -75.2035, rumbo: 0, punto: { x: 527, y: 362 },
    trazo: [{x:120,y:470},{x:260,y:420},{x:380,y:430},{x:520,y:360},{x:660,y:390},{x:780,y:320}], trazoLatLng: [[-75.2060,-12.0610],[-75.2050,-12.0590],[-75.2042,-12.0575],[-75.2035,-12.0560]] },
  { id: 'demo-turno-4', unidad: 'U-09', placa: 'WAS-209', conductor: 'Conductor asignado', ruta: 'Ronda Norte', zona: 'Ronda Norte', estado: 'sin-senal', estadoTurno: 'en_curso', velocidadKmh: 0, etaMin: 32, motorEta: 'MindSpore (demo)', fuente: 'telefono', franja: '6:30–9:00', ultimaSenal: 'hace 14 min (demo)', lat: -12.0585, lng: -75.2120, rumbo: 80, punto: { x: 222, y: 242 },
    trazo: [{x:90,y:260},{x:240,y:240},{x:400,y:290},{x:560,y:240},{x:720,y:280}], trazoLatLng: [[-75.2150,-12.0600],[-75.2135,-12.0592],[-75.2120,-12.0585],[-75.2105,-12.0578]] },
];

/** Alertas demo, coherentes con las notificaciones demo (U-09 y U-03). */
export const alertasDemo: Alerta[] = [
  { id: 'demo-alerta-1', turnoId: 'demo-turno-4', vehiculoCodigo: 'U-09', conductorNombre: 'Conductor asignado', zonaNombre: 'Ronda Norte', rutaNombre: 'Ronda Norte', franja: '6:30-9:00', tipo: 'sin_senal', estado: 'activa', detalle: 'Sin posición GPS desde hace 14 minutos. (demo)', valorMedido: 14, umbral: 10, unidad: 'min', creadaEn: new Date(Date.now() - 14 * 60000).toISOString(), actualizadaEn: new Date(Date.now() - 14 * 60000).toISOString() },
  { id: 'demo-alerta-2', turnoId: 'demo-turno-3', vehiculoCodigo: 'U-03', conductorNombre: 'Conductor asignado', zonaNombre: 'Centro-Norte', rutaNombre: 'Centro-Norte', franja: '10:00-12:30', tipo: 'tiempo_quieto', estado: 'activa', detalle: 'Camión detenido 6 minutos en el mismo punto. (demo)', valorMedido: 6, umbral: 5, unidad: 'min', creadaEn: new Date(Date.now() - 6 * 60000).toISOString(), actualizadaEn: new Date(Date.now() - 6 * 60000).toISOString() },
];

export const resumenDemo: ResumenOperacion = {
  generadoEn: new Date().toISOString(),
  conteos: { turnosActivos: 3, incidenciasAbiertas: 2, avisosHoy: 1, alertasActivas: alertasDemo.length },
  turnos: camionesDemo,
  alertasActivas: alertasDemo,
};

/** Configuración demo: las mismas franjas que antes vivían fijas en el
 *  frontend, ahora como dato configurable de la organización. */
export const configuracionDemo: ConfiguracionOrganizacion = {
  organizacionId: 'demo-org',
  nombreOrganizacion: 'WasiLimpia (demo)',
  zonaHoraria: 'America/Lima',
  diasServicio: [1, 2, 3, 4, 5, 6],
  franjas: [
    { id: 'demo-franja-1', nombre: 'Primera salida', horaInicio: '06:30', horaFin: '09:00', activa: true, etiqueta: '6:30-9:00' },
    { id: 'demo-franja-2', nombre: 'Mañana', horaInicio: '07:00', horaFin: '09:30', activa: true, etiqueta: '7:00-9:30' },
    { id: 'demo-franja-3', nombre: 'Media mañana', horaInicio: '09:00', horaFin: '11:30', activa: true, etiqueta: '9:00-11:30' },
    { id: 'demo-franja-4', nombre: 'Mediodía', horaInicio: '10:00', horaFin: '12:30', activa: true, etiqueta: '10:00-12:30' },
    { id: 'demo-franja-5', nombre: 'Tarde', horaInicio: '14:00', horaFin: '16:30', activa: true, etiqueta: '14:00-16:30' },
    { id: 'demo-franja-6', nombre: 'Última salida', horaInicio: '16:00', horaFin: '18:30', activa: true, etiqueta: '16:00-18:30' },
  ],
  avisoCercaniaMinutos: 10,
  avisoCercaniaRadioM: 500,
  tiempoQuietoAlertaMin: 5,
  desvioRutaAlertaM: 150,
  sinSenalAlertaMin: 10,
  velocidadMaximaKmh: 40,
  recordatorioConductorMin: 60,
  actualizadaEn: new Date().toISOString(),
};

export const zonasDemo: Zona[] = [
  { id: 'demo-zona-mercado', nombre: 'Zona Mercado', franja: '9:00–11:30' },
  { id: 'demo-zona-centro-este', nombre: 'Centro-Este', franja: '7:00–9:30' },
  { id: 'demo-zona-centro-norte', nombre: 'Centro-Norte', franja: '10:00–12:30' },
  { id: 'demo-zona-ronda-norte', nombre: 'Ronda Norte', franja: '6:30–9:00' },
];

export const rutasDemo: Ruta[] = [
  { id: 'demo-ruta-1', nombre: 'Mercado', zona: 'Zona Mercado', zonaId: 'demo-zona-mercado', version: 'v4 publicada', estado: 'publicada', franja: '9:00–11:30', distanciaKm: 1.1, actualizada: '30 dic 2026 (demo)',
    paradas: [
      { nombre: 'Mercado Central', orden: 1, lat: -12.0690, lng: -75.2090 },
      { nombre: 'Jr. Cusco', orden: 2, lat: -12.0672, lng: -75.2072 },
      { nombre: 'Av. Ferrocarril', orden: 3, lat: -12.0658, lng: -75.2055 },
      { nombre: 'Parque Constitución', orden: 4, lat: -12.0648, lng: -75.2040 },
      { nombre: 'Jr. Puno', orden: 5, lat: -12.0638, lng: -75.2020 },
      { nombre: 'Terminal Terrestre', orden: 6, lat: -12.0626, lng: -75.2002 },
    ],
    trazado: [
      { lat: -12.0690, lng: -75.2090 }, { lat: -12.0672, lng: -75.2072 },
      { lat: -12.0658, lng: -75.2055 }, { lat: -12.0648, lng: -75.2040 },
      { lat: -12.0638, lng: -75.2020 }, { lat: -12.0626, lng: -75.2002 },
    ] },
  { id: 'demo-ruta-2', nombre: 'Centro-Este', zona: 'Centro-Este', zonaId: 'demo-zona-centro-este', version: 'v3 publicada', estado: 'publicada', franja: '7:00–9:30', distanciaKm: 1.0, actualizada: '28 dic 2026 (demo)',
    paradas: [
      { nombre: 'Plaza Huamanmarca', orden: 1, lat: -12.0630, lng: -75.2040 },
      { nombre: 'Calle Real', orden: 2, lat: -12.0620, lng: -75.2010 },
      { nombre: 'Jr. Ayacucho', orden: 3, lat: -12.0612, lng: -75.1985 },
      { nombre: 'Av. Huancavelica', orden: 4, lat: -12.0605, lng: -75.1960 },
    ],
    trazado: [
      { lat: -12.0630, lng: -75.2040 }, { lat: -12.0620, lng: -75.2010 },
      { lat: -12.0612, lng: -75.1985 }, { lat: -12.0605, lng: -75.1960 },
    ] },
  { id: 'demo-ruta-3', nombre: 'Centro-Norte', zona: 'Centro-Norte', zonaId: 'demo-zona-centro-norte', version: 'v5 borrador', estado: 'borrador', franja: '10:00–12:30', distanciaKm: 0.6, actualizada: '30 dic 2026 (demo)',
    paradas: [
      { nombre: 'Estadio Huancayo', orden: 1, lat: -12.0610, lng: -75.2060 },
      { nombre: 'Av. Ocopilla', orden: 2, lat: -12.0590, lng: -75.2050 },
      { nombre: 'Jr. Ica', orden: 3, lat: -12.0575, lng: -75.2042 },
      { nombre: 'Mercado Modelo', orden: 4, lat: -12.0560, lng: -75.2035 },
    ],
    trazado: [
      { lat: -12.0610, lng: -75.2060 }, { lat: -12.0590, lng: -75.2050 },
      { lat: -12.0575, lng: -75.2042 }, { lat: -12.0560, lng: -75.2035 },
    ] },
  { id: 'demo-ruta-4', nombre: 'Ronda Norte', zona: 'Ronda Norte', zonaId: 'demo-zona-ronda-norte', version: 'v2 publicada', estado: 'publicada', franja: '6:30–9:00', distanciaKm: 0.6, actualizada: '20 dic 2026 (demo)',
    paradas: [
      { nombre: 'Salida Norte', orden: 1, lat: -12.0600, lng: -75.2150 },
      { nombre: 'Av. Evitamiento', orden: 2, lat: -12.0592, lng: -75.2135 },
      { nombre: 'Barrio San Carlos', orden: 3, lat: -12.0585, lng: -75.2120 },
      { nombre: 'Los Andes', orden: 4, lat: -12.0578, lng: -75.2105 },
    ],
    trazado: [
      { lat: -12.0600, lng: -75.2150 }, { lat: -12.0592, lng: -75.2135 },
      { lat: -12.0585, lng: -75.2120 }, { lat: -12.0578, lng: -75.2105 },
    ] },
];

export const asignacionesDemo: Asignacion[] = [
  { id: 'demo-asig-1', fecha: 'Hoy', franja: '9:00–11:30', rutaId: 'demo-ruta-1', rutaNombre: 'Mercado', zonaNombre: 'Zona Mercado', vehiculoId: 'demo-veh-1', vehiculoCodigo: 'U-12', conductorId: 'demo-cond-1', conductorNombre: 'Conductor asignado', estado: 'publicada', frecuencia: 'laborables', confirmacionConductor: 'confirmada' },
  { id: 'demo-asig-2', fecha: 'Hoy', franja: '7:00–9:30', rutaId: 'demo-ruta-2', rutaNombre: 'Centro-Este', zonaNombre: 'Centro-Este', vehiculoId: 'demo-veh-2', vehiculoCodigo: 'U-07', conductorId: 'demo-cond-2', conductorNombre: 'Conductora asignada', estado: 'publicada', frecuencia: 'una_vez', confirmacionConductor: 'pendiente' },
  { id: 'demo-asig-3', fecha: 'Mañana', franja: '9:00–11:30', rutaId: 'demo-ruta-1', rutaNombre: 'Mercado', zonaNombre: 'Zona Mercado', vehiculoId: 'demo-veh-1', vehiculoCodigo: 'U-12', conductorId: 'demo-cond-1', conductorNombre: 'Conductor asignado', estado: 'borrador', frecuencia: 'semanal', diasSemana: [1, 3, 5], confirmacionConductor: 'pendiente' },
];

export const flotaDemo: Vehiculo[] = [
  { id: 'demo-veh-1', unidad: 'U-12', placa: 'WAS-412', capacidadKg: 8000, fuente: 'telefono', rastreadorId: '', conductorId: 'demo-cond-1', conductorNombre: 'Conductor asignado', activo: true },
  { id: 'demo-veh-2', unidad: 'U-07', placa: 'WAS-307', capacidadKg: 7000, fuente: 'rastreador', rastreadorId: 'GNSS-07', conductorId: 'demo-cond-2', conductorNombre: 'Conductora asignada', activo: true },
  { id: 'demo-veh-3', unidad: 'U-03', placa: 'WAS-103', capacidadKg: 6000, fuente: 'telefono', rastreadorId: '', conductorId: '', conductorNombre: '', activo: true },
  { id: 'demo-veh-4', unidad: 'U-09', placa: 'WAS-209', capacidadKg: 8000, fuente: 'telefono', rastreadorId: '', conductorId: '', conductorNombre: '', activo: false },
];

export const conductoresDemo: Conductor[] = [
  { id: 'demo-cond-1', nombre: 'Conductor asignado', licencia: 'A-IIb (demo)', activo: true, usuarioId: '', correo: 'conductor@wasilimpia.local' },
  { id: 'demo-cond-2', nombre: 'Conductora asignada', licencia: 'A-IIb (demo)', activo: true, usuarioId: '' },
];

export const incidenciasDemo: Incidencia[] = [
  { id: 'demo-inc-1', titulo: 'Contenedor desbordado', tipo: 'Contenedor', zona: 'Zona Mercado', zonaId: 'demo-zona-mercado', origen: 'vecino', estado: 'nueva', responsable: 'Sin asignar', fecha: 'Hoy 9:41 (demo)', ubicacion: 'Jr. Cusco, cuadra 4', descripcion: 'El contenedor de la esquina está lleno y hay bolsas fuera. (demo)' },
  { id: 'demo-inc-2', titulo: 'Calle bloqueada por obra', tipo: 'Vía bloqueada', zona: 'Zona Mercado', zonaId: 'demo-zona-mercado', origen: 'conductor', estado: 'en-atencion', responsable: 'Operación', fecha: 'Hoy 10:02 (demo)', ubicacion: 'Av. Ferrocarril, cuadra 8', descripcion: 'El conductor U-12 reportó desvío por obra. Se reprogramó el paso por Jr. Puno. (demo)' },
  { id: 'demo-inc-3', titulo: 'No pasó el camión', tipo: 'Servicio', zona: 'Centro-Este', zonaId: 'demo-zona-centro-este', origen: 'vecino', estado: 'resuelta', responsable: 'Planificación', fecha: 'Ayer 18:20 (demo)', ubicacion: 'Calle Real, cuadra 12', descripcion: 'Se verificó en auditoría: el turno pasó 17:52. (demo)' },
];

export const historialDemo: TurnoHistorial[] = [
  { id: 'demo-turno-1', fecha: 'Hoy', ruta: 'Mercado', zona: 'Zona Mercado', conductor: 'Conductor asignado', unidad: 'U-12', franja: '9:00–11:30', rutaId: 'demo-ruta-1', zonaId: 'demo-zona-mercado', vehiculoId: 'demo-veh-1', conductorId: 'demo-cond-1', estado: 'cerrado', duracion: '2 h 18 min', duracionMin: 138, distanciaKm: 14.6, paradas: 7, tiempoQuietoMin: 34, incidencias: 1 },
  { id: 'demo-hist-2', fecha: 'Ayer', ruta: 'Centro-Este', zona: 'Centro-Este', conductor: 'Conductora asignada', unidad: 'U-07', franja: '7:00–9:30', rutaId: 'demo-ruta-2', zonaId: 'demo-zona-centro-este', vehiculoId: 'demo-veh-2', conductorId: 'demo-cond-2', estado: 'cerrado', duracion: '2 h 05 min', duracionMin: 125, distanciaKm: 11.2, paradas: 5, tiempoQuietoMin: 21, incidencias: 0 },
  { id: 'demo-hist-3', fecha: 'Ayer', ruta: 'Ronda Norte', zona: 'Ronda Norte', conductor: 'Conductor asignado', unidad: 'U-09', franja: '6:30–9:00', rutaId: 'demo-ruta-4', zonaId: 'demo-zona-ronda-norte', vehiculoId: 'demo-veh-4', conductorId: 'demo-cond-1', estado: 'cerrado', duracion: '2 h 41 min', duracionMin: 161, distanciaKm: 17.4, paradas: 9, tiempoQuietoMin: 48, incidencias: 2 },
];

export const paradasAuditoriaDemo: ParadaDetectada[] = [
  { hora: '9:24', lugar: 'Mercado Central', minutos: 6, x: 250, y: 300, lat: -12.0658, lng: -75.2055 },
  { hora: '10:02', lugar: 'Av. Ferrocarril (incidencia)', minutos: 4, x: 390, y: 270, lat: -12.0648, lng: -75.204 },
  { hora: '10:41', lugar: 'Jr. Cusco', minutos: 11, x: 500, y: 190, lat: -12.0638, lng: -75.202 },
  { hora: '11:05', lugar: 'Parque Constitución', minutos: 8, x: 640, y: 150, lat: -12.0626, lng: -75.2002 },
];

export const publicacionesDemo: Publicacion[] = [
  { id: 'demo-pub-1', zonaId: 'demo-zona-mercado', zonaNombre: 'Zona Mercado', titulo: 'Horario de fin de año', mensaje: 'El 31 dic el camión pasa 8:00–10:30. Saca tu basura desde las 7:30. (demo)', creadaEn: 'Hoy 8:00 (demo)', autor: 'Planificación (demo)' },
  { id: 'demo-pub-2', zonaId: 'demo-zona-ronda-norte', zonaNombre: 'Ronda Norte', titulo: 'Desvío temporal', mensaje: 'Por obra en Av. Evitamiento, el paso se mueve 20 minutos esta semana. (demo)', creadaEn: 'Ayer 16:40 (demo)', autor: 'Operación (demo)' },
];

export const notificacionesDemo: Notificacion[] = [
  { id: 'demo-not-1', titulo: 'U-03 detenido 6 minutos', mensaje: 'Centro-Norte · supera el umbral de 5 min configurado. (demo)', tipo: 'aviso', creadaEn: '10:48 (demo)', leida: false },
  { id: 'demo-not-2', titulo: 'U-09 sin señal 14 minutos', mensaje: 'Ronda Norte · última posición guardada en el mapa. (demo)', tipo: 'alerta', creadaEn: '10:44 (demo)', leida: false },
  { id: 'demo-not-3', titulo: 'Incidencia nueva de vecino', mensaje: 'Contenedor desbordado en Jr. Cusco, Zona Mercado. (demo)', tipo: 'info', creadaEn: '9:41 (demo)', leida: false },
  { id: 'demo-not-4', titulo: 'Turno U-12 en curso', mensaje: 'Zona Mercado 9:00–11:30 · compartiendo ubicación. (demo)', tipo: 'info', creadaEn: '9:00 (demo)', leida: true },
];

export const miembrosDemo: Miembro[] = [
  { id: 'demo-usr-1', nombre: 'Administrador (demo)', correo: 'admin@wasilimpia.local', rol: 'admin', estado: 'activo', organizacion: 'WasiLimpia (demo)' },
  { id: 'demo-usr-2', nombre: 'Planificación (demo)', correo: 'planificacion@wasilimpia.local', rol: 'planificacion', estado: 'activo', organizacion: 'WasiLimpia (demo)' },
  { id: 'demo-usr-3', nombre: 'Conductor (demo)', correo: 'conductor@wasilimpia.local', rol: 'conductor', estado: 'activo', organizacion: 'WasiLimpia (demo)' },
  { id: 'demo-usr-4', nombre: 'Vecino (demo)', correo: 'vecino@wasilimpia.local', rol: 'vecino', estado: 'activo', organizacion: 'WasiLimpia (demo)' },
];

export const zonasEtaDemo: ZonaEta[] = [
  { zona: 'Zona Mercado', unidad: 'U-12', etaMin: 8, precision: 91 },
  { zona: 'Centro-Este', unidad: 'U-07', etaMin: 14, precision: 88 },
  { zona: 'Centro-Norte', unidad: 'U-03', etaMin: 21, precision: 84 },
  { zona: 'Ronda Norte', unidad: 'U-09', etaMin: 32, precision: 79 },
];

export const panelIaDemo: PanelIa = {
  motor: 'MindSpore (demo)',
  errorPromedioMin: 2.4,
  precisionZonaMercado: 91,
  estimacionesHoy: 312,
  porZona: zonasEtaDemo,
  historial: [
    { etiqueta: 'Zona Mercado · U-12', valor: '8 min (demo)' },
    { etiqueta: 'Centro-Este · U-07', valor: '14 min (demo)' },
  ],
  datosEntrenamiento: 'Datos iniciales de entrenamiento: simulados, marcados como tales. Se reentrena con datos reales del piloto. (demo)',
};

const isoEnDias = (dias: number): string => {
  const d = new Date(); d.setDate(d.getDate() + dias);
  return d.toLocaleDateString('en-CA');
};

/** Mis asignaciones demo del conductor (hoy + próximos). */
export const misAsignacionesDemo: MiAsignacion[] = [
  { asignacionId: 'demo-asig-1', fecha: isoEnDias(0), franja: '9:00-11:30', rutaNombre: 'Mercado', zonaNombre: 'Zona Mercado', vehiculoCodigo: 'U-12', confirmacionConductor: 'confirmada', turnoId: 'demo-turno-1', estadoTurno: 'en_curso',
    paradas: rutasDemo[0].paradas.map((p) => ({ orden: p.orden, nombre: p.nombre })) },
  { asignacionId: 'demo-asig-3', fecha: isoEnDias(1), franja: '9:00-11:30', rutaNombre: 'Mercado', zonaNombre: 'Zona Mercado', vehiculoCodigo: 'U-12', confirmacionConductor: 'pendiente', turnoId: 'demo-turno-manana', estadoTurno: 'programado',
    paradas: rutasDemo[0].paradas.map((p) => ({ orden: p.orden, nombre: p.nombre })) },
  { asignacionId: 'demo-asig-4', fecha: isoEnDias(3), franja: '7:00-9:30', rutaNombre: 'Centro-Este', zonaNombre: 'Centro-Este', vehiculoCodigo: 'U-07', confirmacionConductor: 'pendiente', turnoId: null, estadoTurno: 'sin_turno',
    paradas: rutasDemo[1].paradas.map((p) => ({ orden: p.orden, nombre: p.nombre })) },
];
