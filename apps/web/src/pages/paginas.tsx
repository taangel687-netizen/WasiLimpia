import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiError, api, distanciaTrazadoKm, estaEnDemo, etiquetaFranja, fechaHora,
  formatoDistancia, mensajeError,
} from '../api/client';
// Mapa real (MapLibre) en carga diferida: no pesa en el arranque.
const Mapa = lazy(() => import('../components/Mapa').then((m) => ({ default: m.Mapa })));
const MapaEditor = lazy(() => import('../components/MapaEditor').then((m) => ({ default: m.MapaEditor })));
import type { ModoEditor } from '../components/MapaEditor';
import { Barra, Cargando, Chip, ErrorCaja, InsigniaHuawei, Tarjeta, Titulo, Vacio } from '../components/ui';
import type {
  Alerta, Asignacion, AuditoriaTurno, Camion, Conductor,
  ConfiguracionOrganizacion, ConfirmacionConductor, ConflictoAsignacion,
  EstadoAlerta, EstadoIncidencia, FranjaConfiguracion, FrecuenciaAsignacion,
  Incidencia, MiAsignacion, Miembro, Notificacion, PanelIa,
  ParadaRuta, Publicacion, PuntoRuta, ResumenOperacion, Ruta, TipoAlerta,
  TurnoHistorial, Usuario, Vehiculo, Zona,
} from '../types';

export type Avisar = (mensaje: string) => void;

interface Carga<T> { datos: T | null; cargando: boolean; error: string; recargar: () => void }

/** Carga un recurso de la API con estados cargando/error y reintento. */
function useCarga<T>(fn: () => Promise<T>): Carga<T> {
  const [datos, setDatos] = useState<T | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const recargar = useCallback(() => {
    setCargando(true); setError('');
    fnRef.current()
      .then((d) => setDatos(d))
      .catch((e: unknown) => setError(mensajeError(e)))
      .finally(() => setCargando(false));
  }, []);
  useEffect(() => { recargar(); }, [recargar]);
  return { datos, cargando, error, recargar };
}

const esGestion = (u: Usuario) => u.rol === 'admin' || u.rol === 'planificacion';

/* ---------------- Operación ---------------- */
const etiquetaEstado: Record<Camion['estado'], { texto: string; tono: 'menta' | 'ambar' | 'rojo' | 'gris' }> = {
  'en-ruta': { texto: 'En ruta', tono: 'menta' },
  detenido: { texto: 'Detenido', tono: 'ambar' },
  'sin-senal': { texto: 'Sin señal', tono: 'rojo' },
  cerrado: { texto: 'Turno cerrado', tono: 'gris' },
};

/** Tipo de alerta en español y color por gravedad: rojo fuera de ruta y
 *  sin señal; ámbar tiempo quieto y velocidad excesiva. */
const etiquetaTipoAlerta: Record<TipoAlerta, { texto: string; tono: 'rojo' | 'ambar' }> = {
  fuera_de_ruta: { texto: 'Fuera de ruta', tono: 'rojo' },
  sin_senal: { texto: 'Sin señal', tono: 'rojo' },
  tiempo_quieto: { texto: 'Tiempo quieto', tono: 'ambar' },
  velocidad_excesiva: { texto: 'Velocidad excesiva', tono: 'ambar' },
};
const etiquetaEstadoAlerta: Record<EstadoAlerta, string> = {
  activa: 'Activa', reconocida: 'Reconocida', resuelta: 'Resuelta',
};
const formatoMedida = (valor: number): string =>
  (Number.isInteger(valor) ? String(valor) : valor.toFixed(1).replace('.', ','));

export function Operacion({ usuario, avisar }: { usuario: Usuario; avisar: Avisar }) {
  const [resumen, setResumen] = useState<ResumenOperacion | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [zona, setZona] = useState('Todas');
  const [estado, setEstado] = useState('Todos');
  const [sel, setSel] = useState('');
  const [actuando, setActuando] = useState(false);
  const [actuandoAlerta, setActuandoAlerta] = useState('');

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) { setCargando(true); setError(''); }
    try { setResumen(await api.resumenOperacion()); }
    catch (e) { if (!silencioso) setError(mensajeError(e)); }
    finally { if (!silencioso) setCargando(false); }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);
  // Refresco periódico: las asignaciones publicadas aparecen aquí solas.
  useEffect(() => {
    const id = window.setInterval(() => { void cargar(true); }, 15000);
    return () => window.clearInterval(id);
  }, [cargar]);

  if (cargando && !resumen) return <><Titulo titulo="Operación en vivo" sub="Turnos activos, posición y llegada estimada por IA" /><Cargando /></>;
  if (error && !resumen) return <><Titulo titulo="Operación en vivo" sub="Turnos activos, posición y llegada estimada por IA" /><ErrorCaja mensaje={error} reintentar={() => void cargar()} /></>;

  const camiones = resumen?.turnos ?? [];
  const alertas = (resumen?.alertasActivas ?? []).filter((a) => a.estado !== 'resuelta');
  const totalAlertas = resumen?.conteos.alertasActivas ?? alertas.length;
  const reconocidas = alertas.filter((a) => a.estado === 'reconocida').length;
  const zonas = [...new Set(camiones.map((c) => c.zona))];
  const visibles = camiones.filter((c) => (zona === 'Todas' || c.zona === zona) && (estado === 'Todos' || c.estado === estado));
  const actual = camiones.find((c) => c.id === sel) ?? visibles[0];

  const accionTurno = async (accion: 'pausar' | 'reanudar' | 'cerrar') => {
    if (!actual) return;
    setActuando(true);
    try {
      if (accion === 'pausar') await api.pausarTurno(actual.id);
      else if (accion === 'reanudar') await api.reanudarTurno(actual.id);
      else await api.cerrarTurno(actual.id);
      avisar(`Turno ${actual.unidad}: ${accion === 'pausar' ? 'pausado' : accion === 'reanudar' ? 'reanudado' : 'cerrado'}.`);
      await cargar(true);
    } catch (e) { avisar(mensajeError(e)); }
    finally { setActuando(false); }
  };

  const accionAlerta = async (alerta: Alerta, accion: 'reconocer' | 'resolver') => {
    setActuandoAlerta(alerta.id);
    try {
      if (accion === 'reconocer') await api.reconocerAlerta(alerta.id);
      else await api.resolverAlerta(alerta.id);
      avisar(accion === 'reconocer'
        ? `Alerta de ${alerta.vehiculoCodigo} reconocida: queda registrada que ya la viste.`
        : `Alerta de ${alerta.vehiculoCodigo} resuelta.`);
      if (estaEnDemo()) {
        // Sin servidor el resumen demo no cambia: se refleja en local.
        setResumen((prev) => (prev ? {
          ...prev,
          conteos: {
            ...prev.conteos,
            alertasActivas: Math.max(0, prev.conteos.alertasActivas - (accion === 'resolver' ? 1 : 0)),
          },
          alertasActivas: accion === 'resolver'
            ? prev.alertasActivas.filter((a) => a.id !== alerta.id)
            : prev.alertasActivas.map((a) => (a.id === alerta.id ? { ...a, estado: 'reconocida' as EstadoAlerta } : a)),
        } : prev));
      } else {
        await cargar(true);
      }
    } catch (e) { avisar(mensajeError(e)); }
    finally { setActuandoAlerta(''); }
  };

  return (
    <>
      <Titulo titulo="Operación en vivo"
        sub={`Turnos activos, posición y llegada estimada por IA · actualizado ${resumen ? fechaHora(resumen.generadoEn) : '—'} · se refresca cada 15 s`}
        accion={<span className="acciones"><Chip>● EN VIVO</Chip><button className="btn btn-suave" onClick={() => void cargar()}>Actualizar</button></span>} />
      <div className="rejilla-4">
        <Tarjeta><span className="metrica-titulo">Turnos activos</span><strong className="metrica-valor">{resumen?.conteos.turnosActivos ?? 0}</strong><small>en este momento</small></Tarjeta>
        <Tarjeta><span className="metrica-titulo">Incidencias abiertas</span><strong className="metrica-valor">{resumen?.conteos.incidenciasAbiertas ?? 0}</strong><small>por atender</small></Tarjeta>
        <Tarjeta><span className="metrica-titulo">Avisos de hoy</span><strong className="metrica-valor">{resumen?.conteos.avisosHoy ?? 0}</strong><small>publicados a vecinos</small></Tarjeta>
        <Tarjeta>
          <span className="metrica-titulo">Alertas activas</span>
          <strong className={`metrica-valor ${totalAlertas > 0 ? 'metrica-alerta' : ''}`}>{totalAlertas}</strong>
          <small>{totalAlertas === 0
            ? 'ningún camión fuera de ruta ni sin señal'
            : reconocidas > 0 ? `${reconocidas} ya reconocida${reconocidas === 1 ? '' : 's'} · revisa el panel de abajo` : 'revisa el panel de abajo'}</small>
        </Tarjeta>
      </div>
      <Tarjeta className={alertas.length > 0 ? 'alertas-panel con-alertas' : 'alertas-panel'}>
        <div className="fila-entre">
          <h2>Alertas de operación{alertas.length > 0 ? ` (${alertas.length})` : ''}</h2>
          {alertas.length > 0 && <Chip tono="rojo">Requieren atención</Chip>}
        </div>
        <p className="nota">Se generan solas con los umbrales de Configuración: camión fuera de ruta, sin señal, demasiado tiempo quieto o velocidad excesiva. Se refrescan cada 15 s con el resto de la operación.</p>
        {alertas.length === 0 ? (
          <Vacio titulo="Sin alertas activas"
            detalle="Ningún camión está fuera de ruta, sin señal, quieto de más ni sobre la velocidad permitida." />
        ) : (
          <ul className="lista alertas-lista">
            {alertas.map((a) => {
              const tipo = etiquetaTipoAlerta[a.tipo];
              return (
                <li key={a.id} className={`alerta-operativa alerta-${tipo.tono}`}>
                  <div className="alerta-operativa-datos">
                    <span className="acciones">
                      <Chip tono={tipo.tono}>{tipo.texto}</Chip>
                      <Chip tono={a.estado === 'reconocida' ? 'gris' : tipo.tono}>{etiquetaEstadoAlerta[a.estado]}</Chip>
                      <strong>{a.vehiculoCodigo}</strong>
                      <span>{a.conductorNombre} · {a.zonaNombre}{a.rutaNombre ? ` · ruta ${a.rutaNombre}` : ''} · franja {a.franja}</span>
                    </span>
                    <span>
                      {a.detalle}
                      {a.valorMedido !== null && (
                        <> Medido: <strong>{formatoMedida(a.valorMedido)}{a.unidad ? ` ${a.unidad}` : ''}</strong>
                          {a.umbral !== null && <> · umbral configurado: {formatoMedida(a.umbral)}{a.unidad ? ` ${a.unidad}` : ''}</>}
                        </>
                      )}
                    </span>
                    <small>Desde {fechaHora(a.creadaEn)}</small>
                  </div>
                  {esGestion(usuario) && (
                    <span className="acciones">
                      {a.estado === 'activa' && (
                        <button className="btn btn-suave" disabled={actuandoAlerta === a.id}
                          onClick={() => void accionAlerta(a, 'reconocer')}>
                          {actuandoAlerta === a.id ? 'Reconociendo…' : 'Reconocer'}
                        </button>
                      )}
                      <button className="btn btn-primario" disabled={actuandoAlerta === a.id}
                        onClick={() => void accionAlerta(a, 'resolver')}>
                        {actuandoAlerta === a.id ? 'Resolviendo…' : 'Resolver'}
                      </button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Tarjeta>
      <div className="filtros">
        <label>Zona<select value={zona} onChange={(e) => setZona(e.target.value)}><option>Todas</option>{zonas.map((z) => <option key={z}>{z}</option>)}</select></label>
        <label>Estado<select value={estado} onChange={(e) => setEstado(e.target.value)}>
          <option value="Todos">Todos</option><option value="en-ruta">En ruta</option><option value="detenido">Detenido</option><option value="sin-senal">Sin señal</option><option value="cerrado">Cerrado</option>
        </select></label>
        <span className="filtros-nota">{visibles.length} de {camiones.length} turnos</span>
      </div>
      {camiones.length === 0 ? (
        <Tarjeta><Vacio titulo="Sin turnos activos" detalle="Publica una asignación en Planificación y el turno aparecerá aquí." /></Tarjeta>
      ) : (
        <div className="rejilla-mapa">
          <Tarjeta className="sin-relleno"><Suspense fallback={<Cargando texto="Cargando mapa…" />}><Mapa camiones={visibles} seleccionado={actual?.id} onSeleccionar={setSel} /></Suspense></Tarjeta>
          <div className="columna">
            {actual ? (
              <Tarjeta>
                <div className="fila-entre"><h2>{actual.unidad} · {actual.ruta}</h2><Chip tono={etiquetaEstado[actual.estado].tono}>{etiquetaEstado[actual.estado].texto}</Chip></div>
                <dl className="datos">
                  <div><dt>Conductor</dt><dd>{actual.conductor}</dd></div>
                  <div><dt>Zona / franja</dt><dd>{actual.zona} · {actual.franja}</dd></div>
                  {actual.confirmacionConductor && (
                    <div><dt>Confirmación del conductor</dt><dd><ChipConfirmacion valor={actual.confirmacionConductor} /></dd></div>
                  )}
                  <div><dt>Velocidad</dt><dd>{actual.velocidadKmh !== null ? `${actual.velocidadKmh} km/h` : '—'}</dd></div>
                  <div><dt>Fuente GPS</dt><dd>{actual.fuente === 'telefono' ? 'Teléfono del conductor' : 'Rastreador vehicular'} · {actual.ultimaSenal}</dd></div>
                  <div><dt>Posición</dt><dd>{actual.lat !== null && actual.lng !== null ? `${actual.lat.toFixed(5)}, ${actual.lng.toFixed(5)}` : 'sin posición aún'}</dd></div>
                </dl>
                {actual.trazadoRuta && actual.trazadoRuta.length > 1 && (
                  <p className="nota">En el mapa: línea verde continua = recorrido planificado de «{actual.ruta}» (trazado o paradas de la ruta); línea punteada = trayecto GPS del camión.</p>
                )}
                <div className="eta-caja">
                  <span>LLEGADA ESTIMADA POR IA{actual.motorEta ? ` · ${actual.motorEta.toUpperCase()}` : ' · MINDSPORE'}</span>
                  <strong>{actual.etaMin !== null ? `${Math.round(actual.etaMin)} minutos` : 'Sin estimación'}</strong>
                  <small>Estimación del backend para la siguiente zona del recorrido.</small>
                </div>
                {esGestion(usuario) && actual.estado !== 'cerrado' && (
                  <div className="acciones">
                    {actual.estadoTurno.toLowerCase().includes('paus')
                      ? <button className="btn btn-primario" disabled={actuando} onClick={() => void accionTurno('reanudar')}>Reanudar turno</button>
                      : <button className="btn btn-suave" disabled={actuando} onClick={() => void accionTurno('pausar')}>Pausar</button>}
                    <button className="btn btn-suave" disabled={actuando} onClick={() => void accionTurno('cerrar')}>Cerrar turno</button>
                  </div>
                )}
              </Tarjeta>
            ) : <Tarjeta><Vacio titulo="Sin turnos con ese filtro" detalle="Prueba con otra zona o estado." /></Tarjeta>}
            <Tarjeta>
              <h2>Turnos activos</h2>
              {visibles.length === 0 ? <Vacio titulo="Nada por aquí" detalle="Ningún turno coincide con los filtros." /> : (
                <ul className="lista">
                  {visibles.map((c) => (
                    <li key={c.id}>
                      <button className={`fila-btn ${actual?.id === c.id ? 'activa' : ''}`} onClick={() => setSel(c.id)}>
                        <span><strong>{c.unidad}</strong> · {c.zona}<br /><small>{c.conductor} · {c.franja}</small></span>
                        <Chip tono={etiquetaEstado[c.estado].tono}>{etiquetaEstado[c.estado].texto}</Chip>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Tarjeta>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------------- Planificación: asignar ruta a conductor ---------------- */
/** Respaldo si GET /configuracion falla: las franjas que el frontend
 *  traía fijas, para que Planificación y Rutas sigan funcionando. */
const FRANJAS = ['6:30–9:00', '7:00–9:30', '9:00–11:30', '10:00–12:30', '14:00–16:30', '16:00–18:30'];

/** Franjas activas de Configuración; null si la carga falló (respaldo). */
function useFranjasConfiguradas(): FranjaConfiguracion[] | null {
  const [franjas, setFranjas] = useState<FranjaConfiguracion[] | null>(null);
  useEffect(() => {
    let vivo = true;
    api.configuracion()
      .then((c) => { if (vivo) setFranjas(c.franjas.filter((f) => f.activa)); })
      .catch(() => { if (vivo) setFranjas(null); });
    return () => { vivo = false; };
  }, []);
  return franjas;
}

/** Compara franjas sin importar el guion (– o -) ni el cero inicial. */
const normalizarFranja = (s: string): string =>
  s.replace(/[–—]/g, '-').replace(/\s/g, '').replace(/^0(?=\d:)/, '').replace(/-0(?=\d:)/, '-');

/**
 * Selector de franja: opciones de Configuración (valor = etiqueta,
 * texto = nombre + etiqueta). Si la configuración no cargó, usa la
 * lista fija de siempre. El valor actual siempre queda como opción,
 * aunque ya no esté entre las activas, para no perderlo en silencio.
 */
function SelectorFranja({ valor, cambiar, franjas }: {
  valor: string;
  cambiar: (franja: string) => void;
  franjas: FranjaConfiguracion[] | null;
}) {
  if (!franjas) {
    const opciones = FRANJAS.includes(valor) ? FRANJAS : [valor, ...FRANJAS];
    return (
      <select value={valor} onChange={(e) => cambiar(e.target.value)}>
        {opciones.map((f) => <option key={f} value={f}>{f}</option>)}
      </select>
    );
  }
  const valorEnActivas = franjas.some((f) => f.etiqueta === valor);
  return (
    <select value={valor} onChange={(e) => cambiar(e.target.value)}>
      {!valorEnActivas && <option value={valor}>{valor} (actual)</option>}
      {franjas.length === 0 && <option value={valor} disabled>Sin franjas activas en Configuración</option>}
      {franjas.map((f) => (
        <option key={f.id || f.etiqueta} value={f.etiqueta}>{f.nombre} · {f.etiqueta}</option>
      ))}
    </select>
  );
}
const hoyIso = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD local

const DIAS_SEMANA = [
  { n: 1, corto: 'Lun', completo: 'Lunes' }, { n: 2, corto: 'Mar', completo: 'Martes' },
  { n: 3, corto: 'Mié', completo: 'Miércoles' }, { n: 4, corto: 'Jue', completo: 'Jueves' },
  { n: 5, corto: 'Vie', completo: 'Viernes' }, { n: 6, corto: 'Sáb', completo: 'Sábado' },
  { n: 7, corto: 'Dom', completo: 'Domingo' },
];
const nombresDias = (dias?: number[]): string =>
  DIAS_SEMANA.filter((d) => dias?.includes(d.n)).map((d) => d.corto).join(', ');

/** Chips Lun–Dom para elegir días (servicio y frecuencia semanal). */
function ChipsDias({ dias, cambiar }: { dias: number[]; cambiar: (dias: number[]) => void }) {
  return (
    <span className="dias-semana" role="group" aria-label="Días de la semana">
      {DIAS_SEMANA.map((d) => {
        const activo = dias.includes(d.n);
        return (
          <button key={d.n} type="button" aria-pressed={activo} title={d.completo}
            className={`dia-chip ${activo ? 'activo' : ''}`}
            onClick={() => cambiar(activo ? dias.filter((x) => x !== d.n) : [...dias, d.n].sort((a, b) => a - b))}>
            {d.corto}
          </button>
        );
      })}
    </span>
  );
}

const etiquetaFrecuencia = (a: Asignacion): string => {
  switch (a.frecuencia) {
    case 'diaria': return 'Diaria';
    case 'laborables': return 'Días laborables (lun a vie)';
    case 'semanal': return `Semanal${a.diasSemana?.length ? `: ${nombresDias(a.diasSemana)}` : ''}`;
    case 'una_vez': return 'Una vez';
    default: return '';
  }
};

/** Estado de confirmación del conductor, visible para administración. */
function ChipConfirmacion({ valor }: { valor: ConfirmacionConductor }) {
  if (valor === 'confirmada') return <Chip>Conductor confirmó</Chip>;
  if (valor === 'rechazada') return <Chip tono="rojo">Conductor rechazó</Chip>;
  return <Chip tono="ambar">Confirmación pendiente</Chip>;
}

/** «2026-12-31» → «jueves 31 dic» sin corrimiento de zona horaria. */
function fechaLegible(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'short' });
}

interface DatosPlanificacion { asignaciones: Asignacion[]; rutas: Ruta[]; vehiculos: Vehiculo[]; conductores: Conductor[] }

export function Planificacion({ avisar, irRutas }: { avisar: Avisar; irRutas?: () => void }) {
  const carga = useCarga<DatosPlanificacion>(async () => {
    const [asignaciones, rutas, vehiculos, conductores] = await Promise.all([
      api.asignaciones(), api.rutas(), api.vehiculos(), api.conductores(),
    ]);
    return { asignaciones, rutas, vehiculos, conductores };
  });
  const [lista, setLista] = useState<Asignacion[] | null>(null);
  const [rutaId, setRutaId] = useState('');
  const [conductorId, setConductorId] = useState('');
  const [vehiculoId, setVehiculoId] = useState('');
  const [fecha, setFecha] = useState(hoyIso());
  const [fechaFin, setFechaFin] = useState('');
  const [frecuencia, setFrecuencia] = useState<FrecuenciaAsignacion>('una_vez');
  const [diasSemana, setDiasSemana] = useState<number[]>([1, 2, 3, 4, 5]);
  const [franja, setFranja] = useState('9:00–11:30');
  const [errorForm, setErrorForm] = useState('');
  const [resultado, setResultado] = useState<{ texto: string; conflictos: ConflictoAsignacion[] } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [publicando, setPublicando] = useState('');
  const franjasConfiguradas = useFranjasConfiguradas();
  const franjaTocada = useRef(false);

  // Al llegar las franjas de Configuración, la preselección pasa a su
  // etiqueta (mismo horario con guion corto) o a la primera activa,
  // salvo que la persona ya haya elegido una a mano.
  useEffect(() => {
    if (!franjasConfiguradas?.length || franjaTocada.current) return;
    const coincidencia = franjasConfiguradas.find(
      (f) => normalizarFranja(f.etiqueta) === normalizarFranja(franja));
    if (coincidencia) { if (coincidencia.etiqueta !== franja) setFranja(coincidencia.etiqueta); }
    else setFranja(franjasConfiguradas[0].etiqueta);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [franjasConfiguradas]);

  const datos = carga.datos;
  const rutasPublicadas = (datos?.rutas ?? []).filter((r) => r.estado.toLowerCase().includes('public'));
  const asignaciones = lista ?? datos?.asignaciones ?? [];

  // Preselecciona la primera opción de cada selector al cargar.
  useEffect(() => {
    if (!datos) return;
    if (!rutaId && rutasPublicadas[0]) setRutaId(rutasPublicadas[0].id);
    if (!conductorId && datos.conductores[0]) setConductorId(datos.conductores[0].id);
    if (!vehiculoId && datos.vehiculos[0]) setVehiculoId(datos.vehiculos[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datos]);

  const crear = async () => {
    setErrorForm(''); setResultado(null);
    if (!rutaId || !conductorId || !vehiculoId || !fecha || !franja) {
      setErrorForm('Completa ruta, conductor, vehículo, fecha y franja para crear la asignación.');
      return;
    }
    if (frecuencia === 'semanal' && diasSemana.length === 0) {
      setErrorForm('Elige al menos un día de la semana para la frecuencia semanal.');
      return;
    }
    if (frecuencia !== 'una_vez' && fechaFin && fechaFin < fecha) {
      setErrorForm('La fecha de fin no puede ser anterior a la fecha de inicio.');
      return;
    }
    setGuardando(true);
    try {
      const { asignaciones: creadas, conflictos } = await api.crearAsignacion({
        fecha, franja, rutaId, vehiculoId, conductorId, frecuencia,
        diasSemana: frecuencia === 'semanal' ? diasSemana : undefined,
        fechaInicio: fecha,
        fechaFin: frecuencia !== 'una_vez' && fechaFin ? fechaFin : undefined,
      });
      setLista([...creadas, ...asignaciones]);
      const primera = creadas[0];
      const texto = creadas.length === 1
        ? `Asignación creada: ${primera.rutaNombre} → ${primera.conductorNombre} (${primera.vehiculoCodigo}), ${fechaLegible(primera.fecha)} · ${primera.franja}. Publícala para que salga en Operación; el conductor la verá en «Mis asignaciones» para confirmarla.`
        : `Asignación periódica creada: ${creadas.length} fechas de ${primera.rutaNombre} → ${primera.conductorNombre} (${primera.vehiculoCodigo}), desde ${fechaLegible(creadas[0].fecha)} hasta ${fechaLegible(creadas[creadas.length - 1].fecha)} · ${primera.franja}. Publícalas para que salgan en Operación.`;
      setResultado({ texto, conflictos });
      avisar(conflictos.length
        ? `Asignación guardada con ${conflictos.length} conflicto${conflictos.length === 1 ? '' : 's'} por fecha: revisa el detalle en Planificación.`
        : texto);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setErrorForm(`Conflicto: ese conductor o vehículo ya está asignado en esa franja (${fecha} · ${franja}). Elige otro conductor, otro vehículo u otra franja. Detalle del servidor: ${e.message}`);
      } else {
        setErrorForm(mensajeError(e));
      }
    } finally { setGuardando(false); }
  };

  const publicar = async (a: Asignacion) => {
    setErrorForm(''); setPublicando(a.id);
    try {
      await api.publicarAsignacion(a.id);
      setLista(asignaciones.map((x) => (x.id === a.id ? { ...x, estado: 'publicada' } : x)));
      avisar(`Asignación publicada: ${a.rutaNombre} con ${a.conductorNombre} ya se refleja como turno en Operación.`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setErrorForm(`Conflicto al publicar: ese conductor o vehículo ya está asignado en esa franja (${a.fecha} · ${a.franja}). Detalle del servidor: ${e.message}`);
      } else {
        setErrorForm(mensajeError(e));
      }
    } finally { setPublicando(''); }
  };

  return (
    <>
      <Titulo titulo="Planificación" sub="Asigna rutas a conductores y publica los turnos del día"
        accion={irRutas ? <button className="btn btn-primario btn-grande" onClick={irRutas}>Trazar una ruta en el mapa</button> : undefined} />
      {carga.cargando && !datos ? <Cargando /> : carga.error && !datos ? (
        <ErrorCaja mensaje={carga.error} reintentar={carga.recargar} />
      ) : datos && (
        <>
          <Tarjeta className="asignar-destacada">
            <h2>Asignar ruta a conductor</h2>
            <p className="nota">Elige la ruta publicada, el conductor y el vehículo. Al <strong>publicar</strong> la asignación, el backend crea el turno y aparece en <strong>Operación</strong> (se refresca sola cada 15 s). ¿Falta una ruta?{irRutas && <> <button type="button" className="btn btn-suave" onClick={irRutas}>Trázala en el mapa</button> y vuelve: quedará publicada y lista para asignar.</>}</p>
            <div className="formulario rejilla-form">
              <label>Ruta publicada
                <select value={rutaId} onChange={(e) => setRutaId(e.target.value)}>
                  {rutasPublicadas.length === 0 && <option value="">Sin rutas publicadas</option>}
                  {rutasPublicadas.map((r) => <option key={r.id} value={r.id}>{r.nombre} · {r.zona}</option>)}
                </select>
              </label>
              {(() => {
                const elegida = rutasPublicadas.find((r) => r.id === rutaId);
                return elegida ? (
                  <p className="nota" role="status">
                    Ruta elegida: <strong>{elegida.nombre}</strong> · {elegida.zona} · franja {elegida.franja}
                    {elegida.distanciaKm !== null ? ` · ${formatoDistancia(elegida.distanciaKm)}` : ''}
                    {' '}· {elegida.paradas.length} paradas
                    {elegida.paradas.length > 0 ? `: ${elegida.paradas.map((p) => p.nombre).join(' → ')}` : ''}
                  </p>
                ) : null;
              })()}
              <label>Conductor
                <select value={conductorId} onChange={(e) => setConductorId(e.target.value)}>
                  {datos.conductores.length === 0 && <option value="">Sin conductores</option>}
                  {datos.conductores.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </select>
              </label>
              <label>Vehículo
                <select value={vehiculoId} onChange={(e) => setVehiculoId(e.target.value)}>
                  {datos.vehiculos.length === 0 && <option value="">Sin vehículos</option>}
                  {datos.vehiculos.map((v) => <option key={v.id} value={v.id}>{v.unidad} · {v.placa}</option>)}
                </select>
              </label>
              <label>Frecuencia
                <select value={frecuencia} onChange={(e) => setFrecuencia(e.target.value as FrecuenciaAsignacion)}>
                  <option value="una_vez">Una vez</option>
                  <option value="diaria">Diaria (todos los días)</option>
                  <option value="laborables">Días laborables (lun a vie)</option>
                  <option value="semanal">Semanal (días elegidos)</option>
                </select>
              </label>
              {frecuencia === 'semanal' && (
                <label>Días de la semana
                  <ChipsDias dias={diasSemana} cambiar={setDiasSemana} />
                </label>
              )}
              <label>{frecuencia === 'una_vez' ? 'Fecha' : 'Fecha de inicio'}
                <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
              </label>
              {frecuencia !== 'una_vez' && (
                <label>Fecha de fin (opcional)
                  <input type="date" value={fechaFin} min={fecha} onChange={(e) => setFechaFin(e.target.value)} />
                </label>
              )}
              <label>Franja horaria
                <SelectorFranja valor={franja} franjas={franjasConfiguradas}
                  cambiar={(f) => { franjaTocada.current = true; setFranja(f); }} />
              </label>
            </div>
            {frecuencia !== 'una_vez' && (
              <p className="nota">Se crea una asignación por cada fecha que toque
                {frecuencia === 'diaria' ? ' (todos los días)' : frecuencia === 'laborables' ? ' de lunes a viernes' : ` los días ${nombresDias(diasSemana) || 'elegidos'}`}
                {fechaFin ? `, hasta el ${fechaLegible(fechaFin)}` : ', sin fecha de fin'}.
                Si alguna fecha choca con otra asignación del conductor o del vehículo, el servidor lo reporta por fecha y aquí verás el detalle.</p>
            )}
            {resultado && (
              <div className={resultado.conflictos.length ? 'alerta' : 'exito-caja'} role="status">
                <span>{resultado.texto}</span>
                {resultado.conflictos.length > 0 && (
                  <span>
                    <strong>Conflictos por fecha ({resultado.conflictos.length}):</strong>
                    <ul className="conflictos-lista">
                      {resultado.conflictos.map((c, i) => (
                        <li key={`${c.fecha}-${i}`}>{fechaLegible(c.fecha)}: {c.detalle}</li>
                      ))}
                    </ul>
                  </span>
                )}
              </div>
            )}
            {errorForm && <p className="alerta" role="alert">{errorForm}</p>}
            <button className="btn btn-primario btn-grande" onClick={() => void crear()} disabled={guardando}>
              {guardando ? 'Creando asignación…' : frecuencia === 'una_vez' ? 'Crear asignación' : 'Crear asignación periódica'}
            </button>
          </Tarjeta>

          <Tarjeta>
            <div className="fila-entre">
              <h2>Asignaciones del día y próximas</h2>
              <button className="btn btn-suave" onClick={() => { setLista(null); carga.recargar(); }}>Actualizar</button>
            </div>
            {asignaciones.length === 0 ? (
              <Vacio titulo="Sin asignaciones" detalle="Crea la primera con el formulario de arriba: ruta + conductor + vehículo." />
            ) : (
              <ul className="lista">
                {asignaciones.map((a) => {
                  const publicada = a.estado.toLowerCase().includes('public');
                  return (
                    <li key={a.id} className="fila-entre borde">
                      <span>
                        <strong>{a.rutaNombre}</strong>{a.zonaNombre ? ` · ${a.zonaNombre}` : ''} → <strong>{a.conductorNombre}</strong> · {a.vehiculoCodigo}
                        <br /><small>{a.fecha === hoyIso() ? 'Hoy' : fechaLegible(a.fecha)} · {a.franja} · estado: {a.estado}
                          {etiquetaFrecuencia(a) ? ` · ${etiquetaFrecuencia(a)}` : ''}
                          {a.fechaFin ? ` · hasta ${fechaLegible(a.fechaFin)}` : ''}</small>
                      </span>
                      <span className="acciones">
                        {a.confirmacionConductor && <ChipConfirmacion valor={a.confirmacionConductor} />}
                        {publicada
                          ? <Chip>Publicada · en Operación</Chip>
                          : <button className="btn btn-primario" disabled={publicando === a.id} onClick={() => void publicar(a)}>
                              {publicando === a.id ? 'Publicando…' : 'Publicar'}
                            </button>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Tarjeta>
        </>
      )}
    </>
  );
}

/* ---------------- Rutas: editor sobre el mapa real ---------------- */
interface RutaCargadaEditor { ruta: Ruta | null; clave: number }

function EditorRuta({ zonas, cargada, onGuardada, avisar, irPlanificacion }: {
  zonas: Zona[];
  cargada: RutaCargadaEditor;
  onGuardada: (ruta: Ruta) => void;
  avisar: Avisar;
  irPlanificacion?: () => void;
}) {
  // Estado inicial desde la ruta cargada (la página remonta el editor con
  // key={cargada.clave} al abrir otra ruta o trazar una nueva).
  const rutaInicial = cargada.ruta;
  const paradasIniciales = (rutaInicial?.paradas ?? []).map((p, i) => ({ ...p, orden: i + 1 }));
  const puntosIniciales = rutaInicial && rutaInicial.trazado.length > 1
    ? rutaInicial.trazado
    : paradasIniciales
        .filter((p) => p.lat !== undefined && p.lng !== undefined)
        .map((p) => ({ lat: p.lat as number, lng: p.lng as number }));
  const [editandoId, setEditandoId] = useState<string | null>(rutaInicial?.id ?? null);
  const [nombre, setNombre] = useState(rutaInicial?.nombre ?? '');
  const [zonaId, setZonaId] = useState(rutaInicial?.zonaId ?? zonas[0]?.id ?? '');
  const [franja, setFranja] = useState(
    rutaInicial && rutaInicial.franja !== '—' ? rutaInicial.franja : zonas[0]?.franja ?? '9:00–11:30');
  const [puntos, setPuntos] = useState<PuntoRuta[]>(puntosIniciales);
  const [paradas, setParadas] = useState<ParadaRuta[]>(paradasIniciales);
  const [modo, setModo] = useState<ModoEditor>('trazado');
  const [error, setError] = useState('');
  const [nota] = useState(() => {
    if (!rutaInicial) return '';
    if (rutaInicial.trazado.length > 1) {
      return `Editando «${rutaInicial.nombre}» (${rutaInicial.version}): trazado y paradas cargados desde el servidor. Ajusta los puntos y guarda la nueva versión.`;
    }
    return puntosIniciales.length > 1
      ? `Editando «${rutaInicial.nombre}» (${rutaInicial.version}). El servidor no devolvió el trazado guardado, así que la línea une sus paradas: corrígela con clics sobre las calles y guarda.`
      : `Editando «${rutaInicial.nombre}» (${rutaInicial.version}). Esta ruta no trae coordenadas: traza el recorrido con clics sobre el mapa y marca sus paradas.`;
  });
  const [exito, setExito] = useState('');
  const [guardando, setGuardando] = useState(false);

  const distanciaKm = distanciaTrazadoKm(puntos);
  const franjasConfiguradas = useFranjasConfiguradas();

  // La franja que trae la ruta o su zona puede venir con guion largo
  // («9:00–11:30»): si calza con una activa de Configuración, se pasa
  // a su etiqueta («9:00-11:30»). Si no calza, queda como opción actual.
  useEffect(() => {
    if (!franjasConfiguradas?.length) return;
    const coincidencia = franjasConfiguradas.find(
      (f) => normalizarFranja(f.etiqueta) === normalizarFranja(franja));
    if (coincidencia && coincidencia.etiqueta !== franja) setFranja(coincidencia.etiqueta);
  }, [franjasConfiguradas, franja]);

  const clicEnMapa = (punto: PuntoRuta, conShift: boolean) => {
    setError(''); setExito('');
    if (modo === 'parada' || conShift) {
      setParadas((prev) => [...prev, {
        nombre: `Parada ${prev.length + 1}`,
        orden: prev.length + 1,
        lat: punto.lat, lng: punto.lng,
      }]);
    } else {
      setPuntos((prev) => [...prev, punto]);
    }
  };

  const cambiarZona = (id: string) => {
    setZonaId(id);
    const zona = zonas.find((z) => z.id === id);
    if (zona?.franja) setFranja(zona.franja);
  };

  const moverParada = (indice: number, direccion: -1 | 1) => {
    const destino = indice + direccion;
    if (destino < 0 || destino >= paradas.length) return;
    const copia = [...paradas];
    [copia[indice], copia[destino]] = [copia[destino], copia[indice]];
    setParadas(copia.map((p, i) => ({ ...p, orden: i + 1 })));
  };

  const usarParadasComoTrazado = () => {
    const desdeParadas = paradas
      .filter((p) => p.lat !== undefined && p.lng !== undefined)
      .map((p) => ({ lat: p.lat as number, lng: p.lng as number }));
    if (desdeParadas.length > 1) { setPuntos(desdeParadas); setError(''); }
  };

  const guardar = async () => {
    setError(''); setExito('');
    if (!nombre.trim()) { setError('Escribe el nombre de la ruta.'); return; }
    if (!zonaId) { setError('Elige la zona de la ruta.'); return; }
    if (puntos.length < 2) {
      setError('Traza el recorrido primero: haz clic sobre las calles del mapa para agregar al menos 2 puntos en orden.');
      return;
    }
    if (paradas.length === 0) {
      setError('Marca al menos una parada: cambia a «Agregar paradas» y haz clic donde para el camión (o Shift + clic).');
      return;
    }
    if (paradas.some((p) => !p.nombre.trim())) {
      setError('Toda parada necesita un nombre. Completa los nombres en la lista de paradas.');
      return;
    }
    const datos = {
      nombre: nombre.trim(), zonaId, franja,
      paradas: paradas.map((p, i) => ({ ...p, nombre: p.nombre.trim(), orden: i + 1 })),
      trazado: puntos,
    };
    setGuardando(true);
    try {
      if (!editandoId) {
        const creada = await api.crearRuta(datos);
        setEditandoId(creada.id);
        onGuardada(creada);
        setExito(`Ruta «${creada.nombre}» guardada y publicada (${formatoDistancia(distanciaKm)}, ${paradas.length} paradas). Ya puedes asignarla a un conductor en Planificación.`);
        avisar(`Ruta «${creada.nombre}» creada y publicada: asígnala en Planificación.`);
      } else {
        const { ruta, via } = await api.guardarVersionRuta(editandoId, datos);
        setEditandoId(ruta.id);
        onGuardada(ruta);
        if (via === 'versiones') {
          setExito(`Nueva versión de «${ruta.nombre}» guardada en el servidor (${ruta.version}). La ruta actualizada ya se puede asignar en Planificación.`);
        } else if (via === 'patch') {
          setExito(`Ruta «${ruta.nombre}» actualizada en el servidor. Ya se puede asignar en Planificación.`);
        } else if (via === 'nueva') {
          setExito(`El servidor todavía no ofrece editar rutas (sin versiones ni PATCH), así que «${ruta.nombre}» quedó guardada como ruta nueva publicada con este trazado y estas paradas. La anterior sigue en el catálogo; asigna esta nueva en Planificación.`);
        } else {
          setExito(`Cambios de «${ruta.nombre}» guardados en modo demostración (sin servidor).`);
        }
        avisar(`Ruta «${ruta.nombre}» guardada.`);
      }
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409
        ? `Conflicto: ya existe una ruta con ese nombre en la zona. Detalle del servidor: ${e.message}`
        : `No se pudo guardar. ${mensajeError(e)}`);
    } finally { setGuardando(false); }
  };

  return (
    <Tarjeta className="asignar-destacada">
      <div className="fila-entre">
        <h2>{editandoId ? 'Editar ruta en el mapa' : 'Trazar una ruta nueva en el mapa'}</h2>
        <Chip>{editandoId ? 'Editando ruta existente' : 'Ruta nueva'}</Chip>
      </div>
      <p className="editor-ayuda">
        Mapa real de Huancayo, Zona Mercado. En <strong>«Trazar recorrido»</strong> cada clic agrega un punto
        en orden y la línea se dibuja sobre las calles. En <strong>«Agregar paradas»</strong> (o con
        <strong> Shift + clic</strong>) marcas dónde para el camión. Arrastra para moverte y usa la rueda o los
        botones +/− para acercar. Al guardar, la ruta queda publicada y asignable en Planificación.
      </p>
      {nota && <p className="alerta" role="note">{nota}</p>}
      <div className="formulario rejilla-form">
        <label>Nombre de la ruta
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Ruta Mercado" />
        </label>
        <label>Zona
          <select value={zonaId} onChange={(e) => cambiarZona(e.target.value)}>
            {zonas.length === 0 && <option value="">Sin zonas</option>}
            {zonas.map((z) => <option key={z.id} value={z.id}>{z.nombre}</option>)}
          </select>
        </label>
        <label>Franja horaria
          <SelectorFranja valor={franja} franjas={franjasConfiguradas} cambiar={setFranja} />
        </label>
      </div>

      <div className="editor-herramientas">
        <span className="editor-modos" role="group" aria-label="Modo del editor">
          <button type="button" className={modo === 'trazado' ? 'activo' : ''} aria-pressed={modo === 'trazado'}
            onClick={() => setModo('trazado')}>Trazar recorrido</button>
          <button type="button" className={modo === 'parada' ? 'activo' : ''} aria-pressed={modo === 'parada'}
            onClick={() => setModo('parada')}>Agregar paradas</button>
        </span>
        <button type="button" className="btn btn-suave" disabled={puntos.length === 0}
          onClick={() => setPuntos((prev) => prev.slice(0, -1))}>Deshacer último punto</button>
        <button type="button" className="btn btn-suave" disabled={puntos.length === 0}
          onClick={() => setPuntos([])}>Limpiar trazado</button>
        <span className="editor-dato">Distancia estimada <strong>{formatoDistancia(distanciaKm)}</strong></span>
        <span className="editor-dato">{puntos.length} puntos · {paradas.length} paradas</span>
      </div>

      <div className="rejilla-mapa">
        <div className="sin-relleno">
          <Suspense fallback={<Cargando texto="Cargando mapa…" />}>
            <MapaEditor puntos={puntos} paradas={paradas} modo={modo}
              onClic={clicEnMapa} claveEncuadre={cargada.ruta ? `ruta-${cargada.clave}` : 'nueva'} />
          </Suspense>
        </div>
        <div className="columna">
          <div>
            <h3>Paradas de la ruta</h3>
            {paradas.length === 0 ? (
              <p className="nota">Todavía no marcas paradas. Cambia a «Agregar paradas» y haz clic en el mapa donde para el camión; cada parada guarda su latitud y longitud reales.</p>
            ) : (
              <ol className="paradas-editor">
                {paradas.map((parada, i) => (
                  <li key={`${parada.orden}-${parada.lat}-${parada.lng}`} className="parada-editor-fila">
                    <span className="parada-editor-numero">{i + 1}</span>
                    <span>
                      <input value={parada.nombre} aria-label={`Nombre de la parada ${i + 1}`}
                        onChange={(e) => setParadas(paradas.map((p, j) => (j === i ? { ...p, nombre: e.target.value } : p)))} />
                      <span className="parada-editor-coords">
                        {parada.lat !== undefined && parada.lng !== undefined
                          ? `${parada.lat.toFixed(5)}, ${parada.lng.toFixed(5)}`
                          : 'sin coordenadas'}
                      </span>
                    </span>
                    <span className="parada-editor-acciones">
                      <button type="button" className="btn btn-suave" disabled={i === 0}
                        title="Subir en el orden" aria-label={`Subir la parada ${parada.nombre}`}
                        onClick={() => moverParada(i, -1)}>↑</button>
                      <button type="button" className="btn btn-suave" disabled={i === paradas.length - 1}
                        title="Bajar en el orden" aria-label={`Bajar la parada ${parada.nombre}`}
                        onClick={() => moverParada(i, 1)}>↓</button>
                      <button type="button" className="btn btn-suave"
                        title="Quitar esta parada" aria-label={`Quitar la parada ${parada.nombre}`}
                        onClick={() => setParadas(paradas.filter((_, j) => j !== i).map((p, j) => ({ ...p, orden: j + 1 })))}>Quitar</button>
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {puntos.length < 2 && paradas.length > 1 && (
              <button type="button" className="btn btn-suave" onClick={usarParadasComoTrazado}>
                Unir las paradas como trazado
              </button>
            )}
          </div>
          <div>
            <h3>Guardar</h3>
            <p className="nota">
              Se guarda en el servidor como ruta publicada, con sus paradas y coordenadas reales,
              lista para asignarla a un conductor en Planificación.
            </p>
            {error && <p className="alerta" role="alert">{error}</p>}
            {exito && (
              <p className="exito-caja" role="status">
                <span>{exito}</span>
                {irPlanificacion && (
                  <button type="button" className="btn btn-primario" onClick={irPlanificacion}>
                    Asignarla en Planificación
                  </button>
                )}
              </p>
            )}
            <button type="button" className="btn btn-primario btn-grande" onClick={() => void guardar()} disabled={guardando}>
              {guardando ? 'Guardando en el servidor…' : editandoId ? 'Guardar nueva versión' : 'Guardar ruta publicada'}
            </button>
          </div>
        </div>
      </div>
    </Tarjeta>
  );
}

export function Rutas({ usuario, avisar, irPlanificacion }: {
  usuario: Usuario; avisar: Avisar; irPlanificacion?: () => void;
}) {
  const carga = useCarga<{ rutas: Ruta[]; zonas: Zona[] }>(async () => {
    const [rutas, zonas] = await Promise.all([api.rutas(), api.zonas()]);
    return { rutas, zonas };
  });
  const [lista, setLista] = useState<Ruta[] | null>(null);
  const [filtro, setFiltro] = useState('todas');
  const [sel, setSel] = useState('');
  const [cargada, setCargada] = useState<RutaCargadaEditor>({ ruta: null, clave: 0 });
  const [cargandoEditor, setCargandoEditor] = useState('');
  const editorRef = useRef<HTMLDivElement>(null);

  const rutas = lista ?? carga.datos?.rutas ?? [];
  const zonas = carga.datos?.zonas ?? [];
  const visibles = rutas.filter((r) => filtro === 'todas' || r.estado.toLowerCase().includes(filtro));
  const actual = rutas.find((r) => r.id === sel) ?? visibles[0];

  const irAlEditor = () => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const trazarNueva = () => {
    setCargada((prev) => ({ ruta: null, clave: prev.clave + 1 }));
    irAlEditor();
  };

  const editarEnMapa = async (ruta: Ruta) => {
    setCargandoEditor(ruta.id);
    try {
      const detalle = await api.rutaDetalle(ruta.id);
      setSel(ruta.id);
      setCargada((prev) => ({ ruta: detalle, clave: prev.clave + 1 }));
      irAlEditor();
    } catch (e) {
      avisar(`No se pudo cargar la ruta en el editor. ${mensajeError(e)}`);
    } finally { setCargandoEditor(''); }
  };

  const alGuardar = (ruta: Ruta) => {
    setLista((prev) => {
      const base = prev ?? carga.datos?.rutas ?? [];
      return base.some((r) => r.id === ruta.id)
        ? base.map((r) => (r.id === ruta.id ? ruta : r))
        : [ruta, ...base];
    });
    setSel(ruta.id);
    setFiltro('todas');
  };

  return (
    <>
      <Titulo titulo="Rutas"
        sub="Traza el recorrido sobre el mapa real de Huancayo, marca las paradas y guarda: la ruta queda publicada para asignarla en Planificación."
        accion={esGestion(usuario)
          ? <button className="btn btn-primario btn-grande" onClick={trazarNueva}>+ Trazar ruta nueva</button>
          : undefined} />
      {carga.cargando && !carga.datos ? <Cargando /> : carga.error && !carga.datos ? (
        <ErrorCaja mensaje={carga.error} reintentar={carga.recargar} />
      ) : (
        <>
          {esGestion(usuario) ? (
            <div ref={editorRef}>
              <EditorRuta key={cargada.clave} zonas={zonas} cargada={cargada} onGuardada={alGuardar}
                avisar={avisar} irPlanificacion={irPlanificacion} />
            </div>
          ) : (
            <Tarjeta><p className="nota">Tu rol ({usuario.rol}) ve el catálogo de rutas. Trazar y editar rutas es de administración y planificación.</p></Tarjeta>
          )}
          <div className="filtros">
            <label>Estado<select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
              <option value="todas">Todas</option><option value="public">Publicadas</option><option value="borrador">Borradores</option><option value="archiv">Archivadas</option>
            </select></label>
            <span className="filtros-nota">{visibles.length} rutas en el catálogo</span>
            <button className="btn btn-suave" onClick={() => { setLista(null); carga.recargar(); }}>Actualizar</button>
          </div>
          <div className="rejilla-2">
            <Tarjeta>
              {visibles.length === 0 ? <Vacio titulo="Sin rutas" detalle="Ninguna ruta con ese estado. Traza la primera en el mapa de arriba." /> : (
                <ul className="lista">
                  {visibles.map((r) => (
                    <li key={r.id}>
                      <button className={`fila-btn ${actual?.id === r.id ? 'activa' : ''}`} onClick={() => setSel(r.id)}>
                        <span><strong>{r.nombre}</strong><br />
                          <small>{r.zona} · {r.franja}{r.distanciaKm !== null ? ` · ${formatoDistancia(r.distanciaKm)}` : ''} · {r.paradas.length} paradas</small></span>
                        <Chip tono={r.estado.toLowerCase().includes('public') ? 'menta' : r.estado.toLowerCase().includes('borrador') ? 'ambar' : 'gris'}>{r.version}</Chip>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Tarjeta>
            {actual && (
              <Tarjeta>
                <div className="fila-entre"><h2>{actual.nombre}</h2><Chip tono={actual.estado.toLowerCase().includes('public') ? 'menta' : 'ambar'}>{actual.version}</Chip></div>
                <dl className="datos">
                  <div><dt>Zona</dt><dd>{actual.zona}</dd></div>
                  <div><dt>Franja para el vecino</dt><dd>{actual.franja}</dd></div>
                  <div><dt>Distancia estimada</dt><dd>{actual.distanciaKm !== null ? formatoDistancia(actual.distanciaKm) : '—'}</dd></div>
                  <div><dt>Trazado en el mapa</dt><dd>{actual.trazado.length > 1 ? `${actual.trazado.length} puntos guardados` : 'línea entre paradas'}</dd></div>
                  <div><dt>Actualizada</dt><dd>{actual.actualizada}</dd></div>
                </dl>
                <h3>Paradas en orden</h3>
                {actual.paradas.length === 0
                  ? <p className="nota">El backend no devolvió paradas para esta ruta.</p>
                  : (
                    <ol className="paradas">
                      {actual.paradas.map((p) => (
                        <li key={`${p.orden}-${p.nombre}`}>
                          {p.nombre}
                          {p.lat !== undefined && p.lng !== undefined && <small> · {p.lat.toFixed(5)}, {p.lng.toFixed(5)}</small>}
                        </li>
                      ))}
                    </ol>
                  )}
                {esGestion(usuario) && (
                  <div className="acciones">
                    <button className="btn btn-primario" disabled={cargandoEditor === actual.id}
                      onClick={() => void editarEnMapa(actual)}>
                      {cargandoEditor === actual.id ? 'Cargando en el editor…' : 'Editar en el mapa'}
                    </button>
                    {irPlanificacion && actual.estado.toLowerCase().includes('public') && (
                      <button className="btn btn-suave" onClick={irPlanificacion}>Asignarla en Planificación</button>
                    )}
                  </div>
                )}
              </Tarjeta>
            )}
          </div>
        </>
      )}
    </>
  );
}

/* ---------------- Flota: control completo de vehículos y conductores ---------------- */
export function Flota({ usuario, avisar }: { usuario: Usuario; avisar: Avisar }) {
  const carga = useCarga<{ vehiculos: Vehiculo[]; conductores: Conductor[] }>(async () => {
    const [vehiculos, conductores] = await Promise.all([api.vehiculos(), api.conductores()]);
    return { vehiculos, conductores };
  });
  const [vehiculos, setVehiculos] = useState<Vehiculo[] | null>(null);
  const [conductores, setConductores] = useState<Conductor[] | null>(null);
  const [fuente, setFuente] = useState('todas');
  const [mostrarFormVehiculo, setMostrarFormVehiculo] = useState(false);
  const [editandoVehiculo, setEditandoVehiculo] = useState<Vehiculo | null>(null);
  const [mostrarFormConductor, setMostrarFormConductor] = useState(false);
  const [editandoConductor, setEditandoConductor] = useState<Conductor | null>(null);
  const [errorForm, setErrorForm] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Formulario vehículo
  const [vCodigo, setVCodigo] = useState('');
  const [vPlaca, setVPlaca] = useState('');
  const [vCapacidad, setVCapacidad] = useState('');
  const [vFuente, setVFuente] = useState<'telefono' | 'rastreador'>('telefono');
  const [vRastreador, setVRastreador] = useState('');
  const [vConductorId, setVConductorId] = useState('');
  // Formulario conductor
  const [cNombre, setCNombre] = useState('');
  const [cLicencia, setCLicencia] = useState('');
  const [cCorreo, setCCorreo] = useState('');
  const [cClave, setCClave] = useState('');

  const listaVehiculos = vehiculos ?? carga.datos?.vehiculos ?? [];
  const listaConductores = conductores ?? carga.datos?.conductores ?? [];
  const visibles = listaVehiculos.filter((v) => fuente === 'todas' || v.fuente === fuente);
  const gestion = esGestion(usuario);

  const abrirNuevoVehiculo = () => {
    setEditandoVehiculo(null);
    setVCodigo(''); setVPlaca(''); setVCapacidad(''); setVFuente('telefono'); setVRastreador(''); setVConductorId('');
    setErrorForm(''); setMostrarFormVehiculo(true);
  };
  const abrirEditarVehiculo = (v: Vehiculo) => {
    setEditandoVehiculo(v);
    setVCodigo(v.unidad); setVPlaca(v.placa);
    setVCapacidad(v.capacidadKg !== null ? String(v.capacidadKg) : '');
    setVFuente(v.fuente); setVRastreador(v.rastreadorId); setVConductorId(v.conductorId);
    setErrorForm(''); setMostrarFormVehiculo(true);
  };
  const guardarVehiculo = async () => {
    setErrorForm('');
    if (!vCodigo.trim()) { setErrorForm('Escribe el código del vehículo (ej. U-12).'); return; }
    if (!vPlaca.trim()) { setErrorForm('Escribe la placa del vehículo.'); return; }
    const capacidadKg = Number(vCapacidad);
    if (!vCapacidad.trim() || !Number.isFinite(capacidadKg) || capacidadKg <= 0) {
      setErrorForm('La capacidad debe ser un número mayor que cero (kg).'); return;
    }
    if (vFuente === 'rastreador' && !vRastreador.trim()) {
      setErrorForm('Con fuente rastreador, escribe el código del rastreador.'); return;
    }
    const dto = {
      codigo: vCodigo.trim().toUpperCase(), placa: vPlaca.trim().toUpperCase(), capacidadKg,
      fuenteGps: vFuente,
      ...(vFuente === 'rastreador' ? { rastreadorId: vRastreador.trim() } : {}),
      ...(vConductorId ? { conductorId: vConductorId } : {}),
    };
    setGuardando(true);
    try {
      if (editandoVehiculo) {
        const actualizado = await api.editarVehiculo(editandoVehiculo.id, dto);
        setVehiculos(listaVehiculos.map((v) => (v.id === actualizado.id ? { ...actualizado, activo: v.activo } : v)));
        avisar(`Vehículo ${actualizado.unidad} actualizado.`);
      } else {
        const nuevo = await api.crearVehiculo(dto);
        setVehiculos([nuevo, ...listaVehiculos]);
        avisar(`Vehículo ${nuevo.unidad} (${nuevo.placa}) agregado a la flota. Ya puedes asignarlo en Planificación.`);
      }
      setMostrarFormVehiculo(false); setEditandoVehiculo(null);
    } catch (e) {
      setErrorForm(e instanceof ApiError && e.status === 409
        ? `Conflicto: ese código o esa placa ya existe en la flota. Detalle del servidor: ${e.message}`
        : mensajeError(e));
    } finally { setGuardando(false); }
  };
  const alternarVehiculo = async (v: Vehiculo) => {
    try {
      if (v.activo) await api.desactivarVehiculo(v.id); else await api.activarVehiculo(v.id);
      setVehiculos(listaVehiculos.map((x) => (x.id === v.id ? { ...x, activo: !x.activo } : x)));
      avisar(`Vehículo ${v.unidad} ${v.activo ? 'desactivado: ya no se ofrece para asignar' : 'activado'}.`);
    } catch (e) { avisar(mensajeError(e)); }
  };

  const abrirNuevoConductor = () => {
    setEditandoConductor(null);
    setCNombre(''); setCLicencia(''); setCCorreo(''); setCClave('');
    setErrorForm(''); setMostrarFormConductor(true);
  };
  const abrirEditarConductor = (c: Conductor) => {
    setEditandoConductor(c);
    setCNombre(c.nombre); setCLicencia(c.licencia); setCCorreo(c.correo ?? ''); setCClave('');
    setErrorForm(''); setMostrarFormConductor(true);
  };
  const guardarConductor = async () => {
    setErrorForm('');
    if (!cNombre.trim()) { setErrorForm('Escribe el nombre del conductor.'); return; }
    if (!cLicencia.trim()) { setErrorForm('Escribe la licencia del conductor.'); return; }
    if (cCorreo.trim() && !cCorreo.includes('@')) { setErrorForm('El correo del conductor no es válido.'); return; }
    const dto = {
      nombre: cNombre.trim(), licencia: cLicencia.trim(),
      ...(cCorreo.trim() ? { correo: cCorreo.trim() } : {}),
      ...(cClave ? { clave: cClave } : {}),
    };
    setGuardando(true);
    try {
      if (editandoConductor) {
        const actualizado = await api.editarConductor(editandoConductor.id, dto);
        setConductores(listaConductores.map((c) => (c.id === actualizado.id ? { ...actualizado, activo: c.activo } : c)));
        avisar(`Conductor ${actualizado.nombre} actualizado.`);
      } else {
        const nuevo = await api.crearConductor(dto);
        setConductores([nuevo, ...listaConductores]);
        avisar(`Conductor ${nuevo.nombre} agregado. Ya puedes asignarle una ruta en Planificación.`);
      }
      setMostrarFormConductor(false); setEditandoConductor(null); setCClave('');
    } catch (e) {
      setErrorForm(e instanceof ApiError && e.status === 409
        ? `Conflicto: ese conductor ya existe (licencia o correo repetido). Detalle del servidor: ${e.message}`
        : mensajeError(e));
    } finally { setGuardando(false); }
  };
  const alternarConductor = async (c: Conductor) => {
    try {
      if (c.activo) await api.desactivarConductor(c.id); else await api.activarConductor(c.id);
      setConductores(listaConductores.map((x) => (x.id === c.id ? { ...x, activo: !x.activo } : x)));
      avisar(`Conductor ${c.nombre} ${c.activo ? 'desactivado' : 'activado'}.`);
    } catch (e) { avisar(mensajeError(e)); }
  };

  return (
    <>
      <Titulo titulo="Flota" sub="Control de vehículos y conductores: agrega, edita, activa o desactiva. GPS híbrido: teléfono del conductor o rastreador."
        accion={gestion ? <button className="btn btn-primario btn-grande" onClick={abrirNuevoVehiculo}>+ Agregar vehículo</button> : undefined} />
      {carga.cargando && !carga.datos ? <Cargando /> : carga.error && !carga.datos ? (
        <ErrorCaja mensaje={carga.error} reintentar={carga.recargar} />
      ) : (
        <>
          {mostrarFormVehiculo && gestion && (
            <Tarjeta className="asignar-destacada">
              <h2>{editandoVehiculo ? `Editar vehículo ${editandoVehiculo.unidad}` : 'Agregar vehículo a la flota'}</h2>
              <div className="formulario rejilla-form">
                <label>Código (único)
                  <input value={vCodigo} onChange={(e) => setVCodigo(e.target.value)} placeholder="Ej. U-12" />
                </label>
                <label>Placa (única)
                  <input value={vPlaca} onChange={(e) => setVPlaca(e.target.value)} placeholder="Ej. WAS-412" />
                </label>
                <label>Capacidad (kg)
                  <input value={vCapacidad} onChange={(e) => setVCapacidad(e.target.value)} inputMode="numeric" placeholder="Ej. 8000" />
                </label>
                <label>Fuente GPS
                  <select value={vFuente} onChange={(e) => setVFuente(e.target.value as 'telefono' | 'rastreador')}>
                    <option value="telefono">Teléfono del conductor</option>
                    <option value="rastreador">Rastreador vehicular</option>
                  </select>
                </label>
                {vFuente === 'rastreador' && (
                  <label>Código del rastreador
                    <input value={vRastreador} onChange={(e) => setVRastreador(e.target.value)} placeholder="Ej. GNSS-07" />
                  </label>
                )}
                <label>Conductor asignado (opcional)
                  <select value={vConductorId} onChange={(e) => setVConductorId(e.target.value)}>
                    <option value="">Sin conductor fijo</option>
                    {listaConductores.filter((c) => c.activo).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                  </select>
                </label>
              </div>
              {errorForm && <p className="alerta" role="alert">{errorForm}</p>}
              <div className="acciones">
                <button className="btn btn-primario btn-grande" onClick={() => void guardarVehiculo()} disabled={guardando}>
                  {guardando ? 'Guardando…' : editandoVehiculo ? 'Guardar cambios' : 'Agregar vehículo'}
                </button>
                <button className="btn btn-suave" onClick={() => { setMostrarFormVehiculo(false); setEditandoVehiculo(null); }}>Cancelar</button>
              </div>
            </Tarjeta>
          )}

          <div className="filtros">
            <label>Fuente GPS<select value={fuente} onChange={(e) => setFuente(e.target.value)}>
              <option value="todas">Todas</option><option value="telefono">Teléfono del conductor</option><option value="rastreador">Rastreador vehicular</option>
            </select></label>
            <span className="filtros-nota">{visibles.length} vehículos · {listaConductores.length} conductores</span>
          </div>

          <Tarjeta>
            <div className="fila-entre">
              <h2>Vehículos</h2>
              {gestion && <button className="btn btn-primario" onClick={abrirNuevoVehiculo}>+ Agregar vehículo</button>}
            </div>
            {visibles.length === 0 ? (
              <Vacio titulo="Sin vehículos" detalle="Agrega el primer vehículo con el botón «Agregar vehículo»." />
            ) : (
              <div className="tabla-envoltura">
                <table className="tabla">
                  <thead><tr><th>Código</th><th>Placa</th><th>Capacidad</th><th>Fuente GPS</th><th>Conductor</th><th>Estado</th>{gestion && <th>Acciones</th>}</tr></thead>
                  <tbody>
                    {visibles.map((v) => (
                      <tr key={v.id}>
                        <td><strong>{v.unidad}</strong></td>
                        <td>{v.placa}</td>
                        <td>{v.capacidadKg !== null ? `${v.capacidadKg.toLocaleString('es-PE')} kg` : '—'}</td>
                        <td>{v.fuente === 'telefono' ? 'Teléfono del conductor' : `Rastreador ${v.rastreadorId || ''}`}</td>
                        <td>{v.conductorNombre || 'Sin conductor fijo'}</td>
                        <td><Chip tono={v.activo ? 'menta' : 'gris'}>{v.activo ? 'Activo' : 'Desactivado'}</Chip></td>
                        {gestion && (
                          <td>
                            <span className="acciones">
                              <button className="btn btn-suave" onClick={() => abrirEditarVehiculo(v)}>Editar</button>
                              <button className="btn btn-suave" onClick={() => void alternarVehiculo(v)}>
                                {v.activo ? 'Desactivar' : 'Activar'}
                              </button>
                            </span>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="nota">La ubicación del teléfono solo se comparte durante el turno activo. Un vehículo desactivado no se ofrece para nuevas asignaciones.</p>
          </Tarjeta>

          {mostrarFormConductor && gestion && (
            <Tarjeta className="asignar-destacada">
              <h2>{editandoConductor ? `Editar conductor ${editandoConductor.nombre}` : 'Agregar conductor'}</h2>
              <div className="formulario rejilla-form">
                <label>Nombre completo
                  <input value={cNombre} onChange={(e) => setCNombre(e.target.value)} placeholder="Ej. Juan Pérez" />
                </label>
                <label>Licencia
                  <input value={cLicencia} onChange={(e) => setCLicencia(e.target.value)} placeholder="Ej. A-IIb" />
                </label>
                <label>Correo (opcional, para su cuenta)
                  <input value={cCorreo} onChange={(e) => setCCorreo(e.target.value)} placeholder="conductor@organizacion.pe" />
                </label>
                <label>Clave inicial (opcional)
                  <input type="password" value={cClave} onChange={(e) => setCClave(e.target.value)} autoComplete="new-password" placeholder="Solo si se crea su cuenta" />
                </label>
              </div>
              {errorForm && <p className="alerta" role="alert">{errorForm}</p>}
              <div className="acciones">
                <button className="btn btn-primario btn-grande" onClick={() => void guardarConductor()} disabled={guardando}>
                  {guardando ? 'Guardando…' : editandoConductor ? 'Guardar cambios' : 'Agregar conductor'}
                </button>
                <button className="btn btn-suave" onClick={() => { setMostrarFormConductor(false); setEditandoConductor(null); }}>Cancelar</button>
              </div>
            </Tarjeta>
          )}

          <Tarjeta>
            <div className="fila-entre">
              <h2>Conductores</h2>
              {gestion && <button className="btn btn-primario" onClick={abrirNuevoConductor}>+ Agregar conductor</button>}
            </div>
            {listaConductores.length === 0 ? (
              <Vacio titulo="Sin conductores" detalle="Agrega el primer conductor con el botón «Agregar conductor»." />
            ) : (
              <div className="tabla-envoltura">
                <table className="tabla">
                  <thead><tr><th>Nombre</th><th>Licencia</th><th>Correo</th><th>Estado</th>{gestion && <th>Acciones</th>}</tr></thead>
                  <tbody>
                    {listaConductores.map((c) => (
                      <tr key={c.id}>
                        <td><strong>{c.nombre}</strong></td>
                        <td>{c.licencia || '—'}</td>
                        <td>{c.correo ?? '—'}</td>
                        <td><Chip tono={c.activo ? 'menta' : 'gris'}>{c.activo ? 'Activo' : 'Desactivado'}</Chip></td>
                        {gestion && (
                          <td>
                            <span className="acciones">
                              <button className="btn btn-suave" onClick={() => abrirEditarConductor(c)}>Editar</button>
                              <button className="btn btn-suave" onClick={() => void alternarConductor(c)}>
                                {c.activo ? 'Desactivar' : 'Activar'}
                              </button>
                            </span>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Tarjeta>
        </>
      )}
    </>
  );
}

/* ---------------- Incidencias ---------------- */
const etiquetaIncidencia: Record<EstadoIncidencia, string> = {
  nueva: 'Nueva', 'en-atencion': 'En atención', resuelta: 'Resuelta', descartada: 'Descartada',
};

export function Incidencias({ usuario, avisar }: { usuario: Usuario; avisar: Avisar }) {
  const carga = useCarga<{ incidencias: Incidencia[]; zonas: Zona[] }>(async () => {
    const [incidencias, zonas] = await Promise.all([api.incidencias(), api.zonas()]);
    return { incidencias, zonas };
  });
  const [lista, setLista] = useState<Incidencia[] | null>(null);
  const [estado, setEstado] = useState('todas');
  const [sel, setSel] = useState('');
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [tipo, setTipo] = useState('Contenedor');
  const [zonaId, setZonaId] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [errorForm, setErrorForm] = useState('');

  const incidencias = lista ?? carga.datos?.incidencias ?? [];
  const zonas = carga.datos?.zonas ?? [];
  useEffect(() => { if (!zonaId && zonas[0]) setZonaId(zonas[0].id); }, [zonas, zonaId]);

  const visibles = incidencias.filter((i) => estado === 'todas' || i.estado === estado);
  const actual = incidencias.find((i) => i.id === sel) ?? visibles[0];

  const crear = async () => {
    setErrorForm('');
    if (!titulo.trim() || !descripcion.trim()) { setErrorForm('Completa título y descripción de la incidencia.'); return; }
    try {
      const nueva = await api.crearIncidencia({ titulo: titulo.trim(), descripcion: descripcion.trim(), tipo, zonaId: zonaId || undefined, ubicacion: ubicacion.trim() || undefined });
      setLista([nueva, ...incidencias]); setSel(nueva.id);
      setTitulo(''); setDescripcion(''); setUbicacion('');
      avisar('Incidencia registrada en el servidor.');
    } catch (e) { setErrorForm(mensajeError(e)); }
  };

  const cambiar = async (nuevo: EstadoIncidencia) => {
    if (!actual) return;
    try {
      await api.cambiarEstadoIncidencia(actual.id, nuevo);
      setLista(incidencias.map((i) => (i.id === actual.id ? { ...i, estado: nuevo } : i)));
      avisar(`Incidencia marcada como ${etiquetaIncidencia[nuevo].toLowerCase()} y guardada en el servidor.`);
    } catch (e) { avisar(mensajeError(e)); }
  };

  return (
    <>
      <Titulo titulo="Incidencias" sub="Reportes de vecinos y conductores, con estado persistido en el backend" />
      {carga.cargando && !carga.datos ? <Cargando /> : carga.error && !carga.datos ? (
        <ErrorCaja mensaje={carga.error} reintentar={carga.recargar} />
      ) : (
        <>
          <div className="filtros">
            <label>Estado<select value={estado} onChange={(e) => setEstado(e.target.value)}>
              <option value="todas">Todas</option>
              {(Object.keys(etiquetaIncidencia) as EstadoIncidencia[]).map((e) => <option key={e} value={e}>{etiquetaIncidencia[e]}</option>)}
            </select></label>
            <span className="filtros-nota">{visibles.length} incidencias</span>
          </div>
          <div className="rejilla-2">
            <div className="columna">
              <Tarjeta>
                {visibles.length === 0 ? <Vacio titulo="Sin incidencias" detalle="Ninguna con ese estado. Buen trabajo." /> : (
                  <ul className="lista">
                    {visibles.map((i) => (
                      <li key={i.id}>
                        <button className={`fila-btn ${actual?.id === i.id ? 'activa' : ''}`} onClick={() => setSel(i.id)}>
                          <span><strong>{i.titulo}</strong><br /><small>{i.zona} · {i.origen} · {i.fecha}</small></span>
                          <Chip tono={i.estado === 'nueva' ? 'ambar' : i.estado === 'resuelta' ? 'menta' : 'gris'}>{etiquetaIncidencia[i.estado]}</Chip>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Tarjeta>
              <Tarjeta>
                <h2>Registrar incidencia</h2>
                <div className="formulario">
                  <label>Título<input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej. Contenedor desbordado" /></label>
                  <label>Tipo<select value={tipo} onChange={(e) => setTipo(e.target.value)}>
                    <option>Contenedor</option><option>Vía bloqueada</option><option>Servicio</option><option>Ciudadanía</option><option>Otro</option>
                  </select></label>
                  <label>Zona<select value={zonaId} onChange={(e) => setZonaId(e.target.value)}>
                    {zonas.map((z) => <option key={z.id} value={z.id}>{z.nombre}</option>)}
                  </select></label>
                  <label>Ubicación<input value={ubicacion} onChange={(e) => setUbicacion(e.target.value)} placeholder="Ej. Jr. Cusco, cuadra 4" /></label>
                  <label>Descripción<textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} rows={3} placeholder="Qué pasó, dónde y desde cuándo" /></label>
                </div>
                {errorForm && <p className="alerta" role="alert">{errorForm}</p>}
                <button className="btn btn-primario" onClick={() => void crear()}>Registrar incidencia</button>
              </Tarjeta>
            </div>
            {actual && (
              <Tarjeta>
                <div className="fila-entre"><h2>{actual.titulo}</h2><Chip tono={actual.estado === 'nueva' ? 'ambar' : 'menta'}>{etiquetaIncidencia[actual.estado]}</Chip></div>
                <dl className="datos">
                  <div><dt>Tipo</dt><dd>{actual.tipo}</dd></div>
                  <div><dt>Ubicación</dt><dd>{actual.ubicacion} · {actual.zona}</dd></div>
                  <div><dt>Reportó</dt><dd>{actual.origen}</dd></div>
                  <div><dt>Responsable</dt><dd>{actual.responsable}</dd></div>
                  <div><dt>Fecha</dt><dd>{actual.fecha}</dd></div>
                </dl>
                <p>{actual.descripcion}</p>
                {esGestion(usuario) ? (
                  <div className="acciones">
                    <button className="btn btn-suave" onClick={() => void cambiar('en-atencion')}>En atención</button>
                    <button className="btn btn-primario" onClick={() => void cambiar('resuelta')}>Resolver</button>
                    <button className="btn btn-suave" onClick={() => void cambiar('nueva')}>Reabrir</button>
                    <button className="btn btn-suave" onClick={() => void cambiar('descartada')}>Descartar</button>
                  </div>
                ) : <p className="nota">Tu rol ({usuario.rol}) puede registrar incidencias; el cambio de estado lo hace la organización.</p>}
              </Tarjeta>
            )}
          </div>
        </>
      )}
    </>
  );
}

/* ---------------- Historial y auditoría ---------------- */
export function Historial({ irAuditoria }: { irAuditoria: (turnoId: string) => void }) {
  const carga = useCarga<TurnoHistorial[]>(() => api.historialTurnos());
  const [buscar, setBuscar] = useState('');
  const turnos = carga.datos ?? [];
  const visibles = turnos.filter((t) => `${t.ruta} ${t.zona} ${t.unidad} ${t.conductor}`.toLowerCase().includes(buscar.toLowerCase()));
  return (
    <>
      <Titulo titulo="Historial y expediente" sub="Turnos del backend con su resumen y acceso a la auditoría" />
      {carga.cargando && !carga.datos ? <Cargando /> : carga.error && !carga.datos ? (
        <ErrorCaja mensaje={carga.error} reintentar={carga.recargar} />
      ) : (
        <>
          <div className="filtros">
            <label>Buscar<input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Ruta, zona, unidad o conductor" /></label>
            <span className="filtros-nota">{visibles.length} turnos</span>
          </div>
          <Tarjeta>
            {visibles.length === 0 ? <Vacio titulo="Sin resultados" detalle="Ningún turno coincide con la búsqueda." /> : (
              <div className="tabla-envoltura">
                <table className="tabla">
                  <thead><tr><th>Fecha</th><th>Ruta</th><th>Unidad</th><th>Conductor</th><th>Estado</th><th>Duración</th><th>Distancia</th><th>Paradas</th><th>Tiempo quieto</th><th>Incidencias</th><th /></tr></thead>
                  <tbody>
                    {visibles.map((t) => (
                      <tr key={t.id}>
                        <td>{t.fecha}</td>
                        <td><strong>{t.ruta}</strong><br /><small>{t.zona}</small></td>
                        <td>{t.unidad}</td><td>{t.conductor}</td>
                        <td><Chip tono="gris">{t.estado}</Chip></td>
                        <td>{t.duracion}</td>
                        <td>{t.distanciaKm !== null ? `${t.distanciaKm} km` : '—'}</td>
                        <td>{t.paradas ?? '—'}</td>
                        <td>{t.tiempoQuietoMin !== null ? `${t.tiempoQuietoMin} min` : '—'}</td>
                        <td>{t.incidencias ?? '—'}</td>
                        <td><button className="btn btn-suave" onClick={() => irAuditoria(t.id)}>Auditar</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Tarjeta>
        </>
      )}
    </>
  );
}

export function Auditoria({ turnoInicial, avisar }: { turnoInicial: string; avisar: Avisar }) {
  const catalogos = useCarga<{ zonas: Zona[]; rutas: Ruta[]; vehiculos: Vehiculo[]; conductores: Conductor[] }>(async () => {
    const [zonas, rutas, vehiculos, conductores] = await Promise.all([
      api.zonas(), api.rutas(), api.vehiculos(), api.conductores(),
    ]);
    return { zonas, rutas, vehiculos, conductores };
  });
  const [fecha, setFecha] = useState('');
  const [zonaId, setZonaId] = useState('');
  const [rutaId, setRutaId] = useState('');
  const [vehiculoId, setVehiculoId] = useState('');
  const [conductorId, setConductorId] = useState('');
  const [turnos, setTurnos] = useState<TurnoHistorial[] | null>(null);
  const [cargandoTurnos, setCargandoTurnos] = useState(true);
  const [errorTurnos, setErrorTurnos] = useState('');
  const [turnoId, setTurnoId] = useState(turnoInicial);
  const [auditoria, setAuditoria] = useState<AuditoriaTurno | null>(null);
  const [cargandoAuditoria, setCargandoAuditoria] = useState(false);
  const [errorAuditoria, setErrorAuditoria] = useState('');

  const cargarTurnos = useCallback(async () => {
    setCargandoTurnos(true); setErrorTurnos('');
    try {
      const listaTurnos = await api.historialTurnos({
        fecha: fecha || undefined,
        zonaId: zonaId || undefined,
        rutaId: rutaId || undefined,
        vehiculoId: vehiculoId || undefined,
        conductorId: conductorId || undefined,
      });
      setTurnos(listaTurnos);
    } catch (e) { setErrorTurnos(mensajeError(e)); setTurnos(null); }
    finally { setCargandoTurnos(false); }
  }, [fecha, zonaId, rutaId, vehiculoId, conductorId]);

  useEffect(() => { void cargarTurnos(); }, [cargarTurnos]);
  useEffect(() => { if (turnoInicial) setTurnoId(turnoInicial); }, [turnoInicial]);

  const cargarAuditoria = useCallback(async (id: string) => {
    if (!id) { setAuditoria(null); return; }
    setCargandoAuditoria(true); setErrorAuditoria('');
    try { setAuditoria(await api.auditoria(id)); }
    catch (e) { setErrorAuditoria(mensajeError(e)); setAuditoria(null); }
    finally { setCargandoAuditoria(false); }
  }, []);
  useEffect(() => { void cargarAuditoria(turnoId); }, [turnoId, cargarAuditoria]);

  const lista = turnos ?? [];
  const turnoActual = lista.find((t) => t.id === turnoId);
  const limpiarFiltros = () => { setFecha(''); setZonaId(''); setRutaId(''); setVehiculoId(''); setConductorId(''); };

  // Comparativa: mejor/peor tiempo quieto y distancia entre los filtrados.
  const conQuieto = lista.filter((t) => t.tiempoQuietoMin !== null);
  const mejorQuieto = conQuieto.length ? Math.min(...conQuieto.map((t) => t.tiempoQuietoMin as number)) : null;
  const peorQuieto = conQuieto.length ? Math.max(...conQuieto.map((t) => t.tiempoQuietoMin as number)) : null;

  const descargar = (nombre: string, contenido: string, tipo: string) => {
    const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
    const a = document.createElement('a');
    a.href = url; a.download = nombre; a.click();
    URL.revokeObjectURL(url);
    avisar(`Reporte descargado: ${nombre}`);
  };
  const exportarJson = () => {
    if (!auditoria) return;
    descargar(`auditoria-${auditoria.turnoId}.json`,
      JSON.stringify({ turno: turnoActual ?? { id: auditoria.turnoId }, auditoria }, null, 2),
      'application/json');
  };
  const exportarCsv = () => {
    if (!auditoria) return;
    const filas: string[][] = [
      ['seccion', 'detalle', 'valor'],
      ...auditoria.resumen.map((r) => ['resumen', r.etiqueta, r.valor]),
      ...auditoria.paradas.map((p) => ['parada', `${p.hora} ${p.lugar}`, `${p.minutos} min`]),
      ...auditoria.eventos.map((e) => ['evento', e.hora, e.texto]),
      ...auditoria.incidencias.map((i) => ['incidencia', i.titulo, `${i.estado} · ${i.fecha}`]),
    ];
    const csv = filas.map((f) => f.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    descargar(`auditoria-${auditoria.turnoId}.csv`, csv, 'text/csv;charset=utf-8');
  };

  // Camioncito al final del trayecto auditado, sobre el mapa real.
  const ultimoPunto = auditoria?.trazoLatLng[auditoria.trazoLatLng.length - 1];
  const camionAuditoria: Camion[] = auditoria && ultimoPunto && turnoActual ? [{
    id: auditoria.turnoId, unidad: turnoActual.unidad, placa: '', conductor: turnoActual.conductor,
    ruta: turnoActual.ruta, zona: turnoActual.zona, estado: 'cerrado', estadoTurno: turnoActual.estado,
    velocidadKmh: 0, etaMin: null, fuente: 'telefono', franja: turnoActual.franja ?? '—', ultimaSenal: turnoActual.fecha,
    lat: ultimoPunto[1], lng: ultimoPunto[0], rumbo: null, trazo: [], trazoLatLng: auditoria.trazoLatLng,
  }] : [];

  return (
    <>
      <Titulo titulo="Auditoría de recorridos"
        sub="Todos los turnos auditables, no una sola ruta: filtra por fecha, zona, ruta, vehículo o conductor y elige un turno." />
      <Tarjeta>
        <h2>Filtros</h2>
        <div className="formulario rejilla-form">
          <label>Fecha
            <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </label>
          <label>Zona
            <select value={zonaId} onChange={(e) => setZonaId(e.target.value)}>
              <option value="">Todas las zonas</option>
              {(catalogos.datos?.zonas ?? []).map((z) => <option key={z.id} value={z.id}>{z.nombre}</option>)}
            </select>
          </label>
          <label>Ruta
            <select value={rutaId} onChange={(e) => setRutaId(e.target.value)}>
              <option value="">Todas las rutas</option>
              {(catalogos.datos?.rutas ?? []).map((r) => <option key={r.id} value={r.id}>{r.nombre} · {r.zona}</option>)}
            </select>
          </label>
          <label>Vehículo
            <select value={vehiculoId} onChange={(e) => setVehiculoId(e.target.value)}>
              <option value="">Todos los vehículos</option>
              {(catalogos.datos?.vehiculos ?? []).map((v) => <option key={v.id} value={v.id}>{v.unidad} · {v.placa}</option>)}
            </select>
          </label>
          <label>Conductor
            <select value={conductorId} onChange={(e) => setConductorId(e.target.value)}>
              <option value="">Todos los conductores</option>
              {(catalogos.datos?.conductores ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </label>
        </div>
        <div className="acciones">
          <button className="btn btn-suave" onClick={limpiarFiltros}>Limpiar filtros</button>
          <span className="filtros-nota">{lista.length} turnos auditables con estos filtros</span>
        </div>
      </Tarjeta>

      {cargandoTurnos && !turnos ? <Cargando texto="Cargando turnos auditables…" /> : errorTurnos ? (
        <ErrorCaja mensaje={errorTurnos} reintentar={() => void cargarTurnos()} />
      ) : lista.length === 0 ? (
        <Tarjeta><Vacio titulo="Sin turnos con esos filtros"
          detalle="Ningún turno coincide. Prueba limpiando filtros o eligiendo otra fecha, zona, ruta, vehículo o conductor." /></Tarjeta>
      ) : (
        <Tarjeta>
          <h2>Turnos auditables y comparativa</h2>
          <div className="tabla-envoltura">
            <table className="tabla">
              <thead><tr>
                <th>Fecha</th><th>Vehículo</th><th>Conductor</th><th>Ruta</th><th>Zona</th><th>Franja</th><th>Estado</th>
                <th>Duración</th><th>Distancia</th><th>Paradas</th><th>Tiempo quieto</th><th />
              </tr></thead>
              <tbody>
                {lista.map((t) => (
                  <tr key={t.id} className={turnoId === t.id ? 'fila-seleccionada' : ''}>
                    <td>{t.fecha}</td>
                    <td><strong>{t.unidad}</strong></td>
                    <td>{t.conductor}</td>
                    <td>{t.ruta}</td>
                    <td>{t.zona}</td>
                    <td>{t.franja ?? '—'}</td>
                    <td><Chip tono="gris">{t.estado}</Chip></td>
                    <td>{t.duracion}</td>
                    <td>{t.distanciaKm !== null ? `${t.distanciaKm} km` : '—'}</td>
                    <td>{t.paradas ?? '—'}</td>
                    <td>
                      {t.tiempoQuietoMin !== null ? `${t.tiempoQuietoMin} min` : '—'}
                      {conQuieto.length > 1 && t.tiempoQuietoMin === mejorQuieto && <> <Chip>menor quieto</Chip></>}
                      {conQuieto.length > 1 && t.tiempoQuietoMin === peorQuieto && peorQuieto !== mejorQuieto && <> <Chip tono="ambar">mayor quieto</Chip></>}
                    </td>
                    <td>
                      <button className={turnoId === t.id ? 'btn btn-primario' : 'btn btn-suave'} onClick={() => setTurnoId(t.id)}>
                        {turnoId === t.id ? 'Auditando' : 'Auditar'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="nota">Comparativa de los turnos filtrados: se resalta el menor y el mayor tiempo quieto.</p>
        </Tarjeta>
      )}

      {turnoId && (cargandoAuditoria ? <Cargando texto="Cargando auditoría del turno…" /> : errorAuditoria ? (
        <ErrorCaja mensaje={errorAuditoria} reintentar={() => void cargarAuditoria(turnoId)} />
      ) : auditoria && (
        <>
          <div className="rejilla-mapa">
            <Tarjeta className="sin-relleno">
              <Suspense fallback={<Cargando texto="Cargando mapa…" />}>
                <Mapa camiones={camionAuditoria} seleccionado={auditoria.turnoId}
                  trazoAuditoriaLatLng={auditoria.trazoLatLng} paradas={auditoria.paradas}
                  trazadoPlanificado={auditoria.trazadoRuta} paradasRuta={auditoria.paradasRuta} />
              </Suspense>
            </Tarjeta>
            <Tarjeta>
              <div className="fila-entre">
                <h2>Resumen del turno{turnoActual ? ` ${turnoActual.unidad}` : ''}</h2>
                <span className="acciones">
                  <button className="btn btn-suave" onClick={exportarJson}>Descargar JSON</button>
                  <button className="btn btn-suave" onClick={exportarCsv}>Descargar CSV</button>
                </span>
              </div>
              <p className="nota">{auditoria.posiciones} posiciones GPS registradas en el trayecto.
                {auditoria.trazadoRuta.length > 1
                  ? ' Línea verde continua: recorrido planificado de la ruta con sus paradas numeradas; línea punteada: trayecto GPS real.'
                  : ' Esta ruta no trae trazado ni paradas con coordenadas para dibujar el recorrido planificado.'}</p>
              {auditoria.resumen.length === 0 && !turnoActual
                ? <p className="nota">El backend no devolvió resumen para este turno.</p>
                : (
                  <dl className="datos">
                    {turnoActual && (
                      <div><dt>Zona / franja</dt><dd>{turnoActual.zona} · {turnoActual.franja ?? '—'}</dd></div>
                    )}
                    {auditoria.resumen
                      .filter((r) => r.etiqueta.toLowerCase() !== 'franja')
                      .map((r) => (
                        <div key={r.etiqueta}><dt>{r.etiqueta}</dt><dd>{r.valor}</dd></div>
                      ))}
                  </dl>
                )}
              <h3>Paradas detectadas</h3>
              {auditoria.paradas.length === 0
                ? <p className="nota">Sin paradas detectadas en este turno.</p>
                : (
                  <ul className="lista">
                    {auditoria.paradas.map((p, i) => (
                      <li key={`${p.hora}-${i}`} className="fila-entre borde"><span>{p.hora} · {p.lugar}</span><Chip tono="ambar">{p.minutos} min</Chip></li>
                    ))}
                  </ul>
                )}
              <h3>Incidencias del turno</h3>
              {auditoria.incidencias.length === 0
                ? <p className="nota">Sin incidencias asociadas a este turno.</p>
                : (
                  <ul className="lista">
                    {auditoria.incidencias.map((inc, i) => (
                      <li key={i} className="fila-entre borde">
                        <span><strong>{inc.titulo}</strong><br /><small>{inc.fecha}</small></span>
                        <Chip tono={inc.estado.toLowerCase().includes('resuelt') ? 'menta' : 'ambar'}>{inc.estado}</Chip>
                      </li>
                    ))}
                  </ul>
                )}
            </Tarjeta>
          </div>
          <Tarjeta>
            <h2>Línea de tiempo</h2>
            {auditoria.eventos.length === 0
              ? <p className="nota">Sin eventos registrados para este turno.</p>
              : (
                <ol className="linea-tiempo">
                  {auditoria.eventos.map((e, i) => <li key={`${e.hora}-${i}`}><Chip>{e.hora}</Chip><span>{e.texto}</span></li>)}
                </ol>
              )}
            <p className="nota">Parada = velocidad casi cero por 3 minutos o más en un radio de 30 m (ajustable). La auditoría usa la hora del servidor.</p>
          </Tarjeta>
        </>
      ))}
    </>
  );
}

/* ---------------- Panel IA ---------------- */
export function PanelIA() {
  const carga = useCarga<PanelIa>(() => api.panelIa());
  const d = carga.datos;
  return (
    <>
      <Titulo titulo="Panel de IA" sub="Modelo de llegada estimada con MindSpore, tecnología Huawei · métricas reales del backend" accion={<InsigniaHuawei />} />
      {carga.cargando && !d ? <Cargando /> : carga.error && !d ? (
        <ErrorCaja mensaje={carga.error} reintentar={carga.recargar} />
      ) : d && (
        <>
          <div className="rejilla-4">
            <Tarjeta><span className="metrica-titulo">Error promedio</span><strong className="metrica-valor">{d.errorPromedioMin !== null ? `± ${d.errorPromedioMin} min` : '—'}</strong><small>del modelo ETA</small></Tarjeta>
            <Tarjeta><span className="metrica-titulo">Estimaciones hoy</span><strong className="metrica-valor">{d.estimacionesHoy ?? '—'}</strong><small>calculadas por el backend</small></Tarjeta>
            <Tarjeta><span className="metrica-titulo">Precisión Zona Mercado</span><strong className="metrica-valor">{d.precisionZonaMercado !== null ? `${d.precisionZonaMercado} %` : '—'}</strong><small>llegada dentro de ±5 min</small></Tarjeta>
            <Tarjeta><span className="metrica-titulo">Motor</span><strong className="metrica-valor">{d.motor}</strong><InsigniaHuawei compacta /><small>modelo de llegada estimada</small></Tarjeta>
          </div>
          <div className="rejilla-2">
            <Tarjeta>
              <h2>Llegada estimada por zona · en vivo</h2>
              {d.porZona.length === 0 ? <Vacio titulo="Sin estimaciones" detalle="No hay turnos activos para estimar llegada." /> : (
                <ul className="lista">
                  {d.porZona.map((z) => (
                    <li key={`${z.zona}-${z.unidad}`} className="zona-eta">
                      <span><strong>{z.zona}</strong><br /><small>Camión {z.unidad}{z.precision !== null ? ` · precisión ${z.precision} %` : ''}</small></span>
                      <Barra valor={z.precision ?? 0} />
                      <strong className="eta-numero">{z.etaMin !== null ? `${Math.round(z.etaMin)} min` : '—'}</strong>
                    </li>
                  ))}
                </ul>
              )}
              {d.historial.length > 0 && (
                <>
                  <h3>Estimaciones recientes</h3>
                  <ul className="lista">
                    {d.historial.map((h, i) => (
                      <li key={i} className="fila-entre borde"><span>{h.etiqueta}</span><strong>{h.valor}</strong></li>
                    ))}
                  </ul>
                </>
              )}
            </Tarjeta>
            <Tarjeta>
              <h2>Cómo estima la IA</h2>
              <ol className="pasos">
                {['Distancia restante de la ruta', 'Velocidad real del camión', 'Hora y franja del servicio', 'Paradas previas del turno', 'Historial de la zona']
                  .map((p, i) => <li key={p}><span>{i + 1}</span>{p}</li>)}
              </ol>
              <p className="alerta">{d.datosEntrenamiento}</p>
              <p className="nota">El vecino recibe su llegada estimada y la organización audita el error del modelo.</p>
            </Tarjeta>
          </div>
        </>
      )}
    </>
  );
}

/* ---------------- Ciudadanía ---------------- */
export function Ciudadania({ usuario, avisar }: { usuario: Usuario; avisar: Avisar }) {
  const carga = useCarga<{ publicaciones: Publicacion[]; zonas: Zona[] }>(async () => {
    const [publicaciones, zonas] = await Promise.all([api.publicaciones(), api.zonas()]);
    return { publicaciones, zonas };
  });
  const [lista, setLista] = useState<Publicacion[] | null>(null);
  const [zonaId, setZonaId] = useState('');
  const [titulo, setTitulo] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [errorForm, setErrorForm] = useState('');

  const publicaciones = lista ?? carga.datos?.publicaciones ?? [];
  const zonas = carga.datos?.zonas ?? [];
  useEffect(() => { if (!zonaId && zonas[0]) setZonaId(zonas[0].id); }, [zonas, zonaId]);

  const publicar = async () => {
    setErrorForm('');
    if (!zonaId || !titulo.trim() || !mensaje.trim()) { setErrorForm('Completa zona, título y mensaje del aviso.'); return; }
    try {
      const nueva = await api.crearPublicacion({ zonaId, titulo: titulo.trim(), mensaje: mensaje.trim() });
      setLista([nueva, ...publicaciones]);
      setTitulo(''); setMensaje('');
      avisar(`Aviso publicado para ${nueva.zonaNombre}.`);
    } catch (e) { setErrorForm(mensajeError(e)); }
  };

  return (
    <>
      <Titulo titulo="Ciudadanía" sub="Avisos por zona que ve el vecino en su app, publicados en el backend" />
      {carga.cargando && !carga.datos ? <Cargando /> : carga.error && !carga.datos ? (
        <ErrorCaja mensaje={carga.error} reintentar={carga.recargar} />
      ) : (
        <div className="rejilla-2">
          {esGestion(usuario) ? (
            <Tarjeta>
              <h2>Nuevo aviso</h2>
              <div className="formulario">
                <label>Zona<select value={zonaId} onChange={(e) => setZonaId(e.target.value)}>
                  {zonas.map((z) => <option key={z.id} value={z.id}>{z.nombre}</option>)}
                </select></label>
                <label>Título<input value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej. Cambio de horario" /></label>
                <label>Mensaje<textarea value={mensaje} onChange={(e) => setMensaje(e.target.value)} rows={3} placeholder="Lo que verá el vecino en su app" /></label>
              </div>
              {errorForm && <p className="alerta" role="alert">{errorForm}</p>}
              <button className="btn btn-primario" onClick={() => void publicar()}>Publicar aviso</button>
            </Tarjeta>
          ) : (
            <Tarjeta>
              <h2>Avisos de tu zona</h2>
              <p className="nota">Tu rol ({usuario.rol}) ve los avisos publicados por la organización. Publicar avisos es de administración y planificación.</p>
            </Tarjeta>
          )}
          <Tarjeta>
            <h2>Avisos publicados</h2>
            {publicaciones.length === 0 ? <Vacio titulo="Sin avisos" detalle="Todavía no se publicó ningún aviso." /> : (
              <ul className="lista">
                {publicaciones.map((p) => (
                  <li key={p.id} className="borde bloque">
                    <div className="fila-entre"><strong>{p.titulo}</strong><Chip>{p.zonaNombre}</Chip></div>
                    <p>{p.mensaje}</p>
                    <small>{p.creadaEn} · {p.autor}</small>
                  </li>
                ))}
              </ul>
            )}
          </Tarjeta>
        </div>
      )}
    </>
  );
}

/* ---------------- Notificaciones ---------------- */
/** Etiqueta legible del tipo: «alerta» se muestra como Alerta (rojo);
 *  los demás tipos conocidos y cualquier otro se conservan. */
function etiquetaTipoNotificacion(tipo: string): { texto: string; tono: 'rojo' | 'ambar' | 'menta' } {
  const t = tipo.toLowerCase();
  if (t.includes('alerta')) return { texto: 'Alerta', tono: 'rojo' };
  if (t.includes('aviso')) return { texto: 'Aviso', tono: 'ambar' };
  if (t === 'info' || t.includes('informacion') || t.includes('información')) return { texto: 'Información', tono: 'menta' };
  return { texto: tipo ? tipo.charAt(0).toUpperCase() + tipo.slice(1) : 'Notificación', tono: 'menta' };
}

export function Notificaciones({ avisar }: { avisar: Avisar }) {
  const carga = useCarga<Notificacion[]>(() => api.notificaciones());
  const [lista, setLista] = useState<Notificacion[] | null>(null);
  const [soloNuevas, setSoloNuevas] = useState(false);
  const notificaciones = lista ?? carga.datos ?? [];
  const visibles = notificaciones.filter((n) => !soloNuevas || !n.leida);

  const marcar = async (id: string) => {
    try {
      await api.marcarLeida(id);
      setLista(notificaciones.map((n) => (n.id === id ? { ...n, leida: true } : n)));
    } catch (e) { avisar(mensajeError(e)); }
  };
  const marcarTodas = async () => {
    try {
      await api.leerTodas();
      setLista(notificaciones.map((n) => ({ ...n, leida: true })));
      avisar('Notificaciones marcadas como leídas.');
    } catch (e) { avisar(mensajeError(e)); }
  };

  return (
    <>
      <Titulo titulo="Notificaciones" sub="Alertas operativas del backend para tu usuario"
        accion={<button className="btn btn-suave" onClick={() => void marcarTodas()}>Marcar todas leídas</button>} />
      {carga.cargando && !carga.datos ? <Cargando /> : carga.error && !carga.datos ? (
        <ErrorCaja mensaje={carga.error} reintentar={carga.recargar} />
      ) : (
        <>
          <div className="filtros">
            <label className="check"><input type="checkbox" checked={soloNuevas} onChange={(e) => setSoloNuevas(e.target.checked)} /> Solo sin leer</label>
            <span className="filtros-nota">{notificaciones.filter((n) => !n.leida).length} sin leer</span>
          </div>
          <Tarjeta>
            {visibles.length === 0 ? <Vacio titulo="Todo leído" detalle="No quedan notificaciones pendientes." /> : (
              <ul className="lista">
                {visibles.map((n) => (
                  <li key={n.id} className="fila-entre borde">
                    <span><strong>{n.titulo}</strong><br /><small>{n.mensaje} · {n.creadaEn}</small></span>
                    <span className="acciones">
                      <Chip tono={etiquetaTipoNotificacion(n.tipo).tono}>{etiquetaTipoNotificacion(n.tipo).texto}</Chip>
                      {!n.leida && <button className="btn btn-suave" onClick={() => void marcar(n.id)}>Leer</button>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Tarjeta>
        </>
      )}
    </>
  );
}

/* ---------------- Mis asignaciones (vista del conductor) ---------------- */
export function MisAsignaciones({ usuario, avisar }: { usuario: Usuario; avisar: Avisar }) {
  const [lista, setLista] = useState<MiAsignacion[] | null>(null);
  const [notificaciones, setNotificaciones] = useState<Notificacion[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [actuando, setActuando] = useState('');

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) { setCargando(true); setError(''); }
    try {
      const [asignaciones, notifs] = await Promise.all([
        api.misAsignaciones(),
        api.notificaciones().catch(() => [] as Notificacion[]),
      ]);
      setLista([...asignaciones].sort((a, b) => `${a.fecha} ${a.franja}`.localeCompare(`${b.fecha} ${b.franja}`)));
      setNotificaciones(notifs);
    } catch (e) { if (!silencioso) setError(mensajeError(e)); }
    finally { if (!silencioso) setCargando(false); }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);
  // Refresco periódico: asignaciones nuevas y recordatorios llegan solos.
  useEffect(() => {
    const id = window.setInterval(() => { void cargar(true); }, 30000);
    return () => window.clearInterval(id);
  }, [cargar]);

  const accion = async (a: MiAsignacion, tipo: 'confirmar' | 'rechazar' | 'iniciar') => {
    setActuando(`${a.asignacionId}-${tipo}`);
    try {
      if (tipo === 'confirmar') await api.confirmarMiAsignacion(a.asignacionId);
      else if (tipo === 'rechazar') await api.rechazarMiAsignacion(a.asignacionId);
      else if (a.turnoId) await api.iniciarMiTurno(a.turnoId);
      avisar(tipo === 'confirmar'
        ? `Confirmaste tu asignación: ${a.rutaNombre}, ${fechaLegible(a.fecha)} · ${a.franja}. La organización ya lo ve.`
        : tipo === 'rechazar'
          ? `Rechazaste la asignación ${a.rutaNombre} del ${fechaLegible(a.fecha)}. La organización lo verá para reasignarla.`
          : `Turno iniciado: ${a.rutaNombre} · ${a.vehiculoCodigo}. Comparte tu ubicación desde la app para que el vecino vea tu llegada.`);
      if (estaEnDemo()) {
        setLista((prev) => (prev ?? []).map((x) => (x.asignacionId !== a.asignacionId ? x : {
          ...x,
          confirmacionConductor: tipo === 'confirmar' ? 'confirmada' as ConfirmacionConductor
            : tipo === 'rechazar' ? 'rechazada' as ConfirmacionConductor : x.confirmacionConductor,
          estadoTurno: tipo === 'iniciar' ? 'en_curso' : x.estadoTurno,
        })));
      } else {
        await cargar(true);
      }
    } catch (e) { avisar(mensajeError(e)); }
    finally { setActuando(''); }
  };

  const hoy = hoyIso();
  const deHoy = (lista ?? []).filter((a) => a.fecha <= hoy);
  const proximas = (lista ?? []).filter((a) => a.fecha > hoy);
  const pendientes = (lista ?? []).filter((a) => a.confirmacionConductor === 'pendiente').length;

  const tarjeta = (a: MiAsignacion) => {
    const enCurso = a.estadoTurno.toLowerCase().includes('curso');
    const cerrado = /cerr|final|complet/.test(a.estadoTurno.toLowerCase());
    const puedeIniciar = !!a.turnoId && !enCurso && !cerrado
      && a.confirmacionConductor !== 'rechazada' && a.fecha <= hoy;
    return (
      <li key={`${a.asignacionId}-${a.fecha}`} className="tarjeta asignacion-conductor">
        <div className="fila-entre">
          <h3>{a.rutaNombre} · {a.zonaNombre}</h3>
          <ChipConfirmacion valor={a.confirmacionConductor} />
        </div>
        <dl className="datos">
          <div><dt>Fecha</dt><dd>{a.fecha === hoy ? 'Hoy' : fechaLegible(a.fecha)}</dd></div>
          <div><dt>Franja horaria</dt><dd>{a.franja}</dd></div>
          <div><dt>Vehículo</dt><dd>{a.vehiculoCodigo}</dd></div>
          <div><dt>Turno</dt><dd>{enCurso ? 'En curso' : cerrado ? 'Cerrado' : a.turnoId ? 'Programado' : 'Aún sin turno'}</dd></div>
        </dl>
        {a.paradas.length > 0 && (
          <>
            <h3>Paradas de tu ruta</h3>
            <ol className="paradas">
              {[...a.paradas].sort((x, y) => x.orden - y.orden).map((p) => <li key={p.orden}>{p.nombre}</li>)}
            </ol>
          </>
        )}
        {a.confirmacionConductor === 'pendiente' && (
          <p className="nota">La organización espera tu confirmación para esta asignación.</p>
        )}
        {!a.turnoId && a.confirmacionConductor !== 'rechazada' && (
          <p className="nota">Tu turno se habilita cuando la organización publique la asignación; aquí aparecerá el botón para iniciarlo.</p>
        )}
        <div className="acciones">
          {a.confirmacionConductor === 'pendiente' && (
            <>
              <button className="btn btn-primario" disabled={actuando !== ''}
                onClick={() => void accion(a, 'confirmar')}>
                {actuando === `${a.asignacionId}-confirmar` ? 'Confirmando…' : 'Confirmar'}
              </button>
              <button className="btn btn-suave" disabled={actuando !== ''}
                onClick={() => void accion(a, 'rechazar')}>
                {actuando === `${a.asignacionId}-rechazar` ? 'Rechazando…' : 'Rechazar'}
              </button>
            </>
          )}
          {puedeIniciar && (
            <button className="btn btn-primario btn-grande" disabled={actuando !== ''}
              onClick={() => void accion(a, 'iniciar')}>
              {actuando === `${a.asignacionId}-iniciar` ? 'Iniciando turno…' : 'Iniciar turno'}
            </button>
          )}
          {enCurso && <Chip>Turno en curso · comparte tu ubicación</Chip>}
        </div>
      </li>
    );
  };

  return (
    <>
      <Titulo titulo="Mis asignaciones"
        sub={`Hola, ${usuario.nombre}: tus rutas de hoy y próximos días · se refresca cada 30 s`}
        accion={<button className="btn btn-suave" onClick={() => void cargar()}>Actualizar</button>} />
      {pendientes > 0 && (
        <p className="alerta" role="alert">
          Tienes {pendientes} asignación{pendientes === 1 ? '' : 'es'} esperando tu confirmación.
          Confírmala{pendientes === 1 ? '' : 's'} o recházala{pendientes === 1 ? '' : 's'} para que la organización pueda organizar el servicio.
        </p>
      )}
      {cargando && !lista ? <Cargando texto="Cargando tus asignaciones…" /> : error && !lista ? (
        <ErrorCaja mensaje={error} reintentar={() => void cargar()} />
      ) : (
        <div className="rejilla-mapa">
          <div className="columna">
            <Tarjeta>
              <h2>Hoy</h2>
              {deHoy.length === 0
                ? <Vacio titulo="Sin asignaciones para hoy" detalle="Cuando la organización te asigne una ruta, aparecerá aquí y te llegará una notificación." />
                : <ul className="lista asignaciones-conductor">{deHoy.map(tarjeta)}</ul>}
            </Tarjeta>
            <Tarjeta>
              <h2>Próximos días</h2>
              {proximas.length === 0
                ? <Vacio titulo="Nada programado todavía" detalle="Tus próximas asignaciones se listarán aquí con su fecha y franja." />
                : <ul className="lista asignaciones-conductor">{proximas.map(tarjeta)}</ul>}
            </Tarjeta>
          </div>
          <Tarjeta>
            <h2>Tus notificaciones</h2>
            <p className="nota">Nueva asignación y recordatorio antes de tu franja, según lo configurado por la organización.</p>
            {notificaciones.length === 0
              ? <Vacio titulo="Sin notificaciones" detalle="Aquí verás tus asignaciones nuevas y recordatorios." />
              : (
                <ul className="lista">
                  {notificaciones.slice(0, 6).map((n) => (
                    <li key={n.id} className="borde bloque">
                      <span className="acciones">
                        <strong>{n.titulo}</strong>
                        <Chip tono={etiquetaTipoNotificacion(n.tipo).tono}>{etiquetaTipoNotificacion(n.tipo).texto}</Chip>
                        {!n.leida && <Chip tono="ambar">Nueva</Chip>}
                      </span>
                      <br /><small>{n.mensaje} · {n.creadaEn}</small>
                    </li>
                  ))}
                </ul>
              )}
          </Tarjeta>
        </div>
      )}
    </>
  );
}

/* ---------------- Configuración de la organización (solo admin) ---------------- */
const ZONAS_HORARIAS = [
  { valor: 'America/Lima', texto: 'America/Lima · Perú' },
  { valor: 'America/Bogota', texto: 'America/Bogota · Colombia' },
  { valor: 'America/Guayaquil', texto: 'America/Guayaquil · Ecuador' },
  { valor: 'America/La_Paz', texto: 'America/La_Paz · Bolivia' },
  { valor: 'America/Santiago', texto: 'America/Santiago · Chile' },
  { valor: 'America/Argentina/Buenos_Aires', texto: 'America/Argentina/Buenos_Aires · Argentina' },
  { valor: 'America/Montevideo', texto: 'America/Montevideo · Uruguay' },
  { valor: 'America/Asuncion', texto: 'America/Asuncion · Paraguay' },
  { valor: 'America/Caracas', texto: 'America/Caracas · Venezuela' },
  { valor: 'America/Mexico_City', texto: 'America/Mexico_City · México' },
  { valor: 'America/Guatemala', texto: 'America/Guatemala · Guatemala' },
  { valor: 'America/Panama', texto: 'America/Panama · Panamá' },
  { valor: 'America/Havana', texto: 'America/Havana · Cuba' },
  { valor: 'America/Santo_Domingo', texto: 'America/Santo_Domingo · Rep. Dominicana' },
  { valor: 'UTC', texto: 'UTC · hora universal' },
];

type ClaveUmbral = 'avisoCercaniaMinutos' | 'avisoCercaniaRadioM' | 'recordatorioConductorMin'
  | 'tiempoQuietoAlertaMin' | 'desvioRutaAlertaM' | 'sinSenalAlertaMin' | 'velocidadMaximaKmh';
const UMBRALES: { clave: ClaveUmbral; titulo: string; unidad: string; ayuda: string }[] = [
  { clave: 'avisoCercaniaMinutos', titulo: 'Aviso de cercanía al vecino', unidad: 'minutos antes',
    ayuda: 'Cuántos minutos antes de la llegada estimada se avisa al vecino que el camión está cerca.' },
  { clave: 'avisoCercaniaRadioM', titulo: 'Radio de cercanía', unidad: 'metros',
    ayuda: 'Distancia del camión a la zona a partir de la cual se considera «cerca» para el aviso.' },
  { clave: 'recordatorioConductorMin', titulo: 'Recordatorio al conductor', unidad: 'minutos antes de la franja',
    ayuda: 'Cuántos minutos antes de que empiece su franja se le recuerda al conductor su asignación.' },
  { clave: 'tiempoQuietoAlertaMin', titulo: 'Alerta de tiempo quieto', unidad: 'minutos',
    ayuda: 'Si el camión permanece detenido más de este tiempo, se genera la alerta «Tiempo quieto» en Operación.' },
  { clave: 'desvioRutaAlertaM', titulo: 'Alerta de desvío de ruta', unidad: 'metros',
    ayuda: 'Distancia máxima al recorrido planificado antes de generar la alerta «Fuera de ruta».' },
  { clave: 'sinSenalAlertaMin', titulo: 'Alerta sin señal', unidad: 'minutos',
    ayuda: 'Si el camión deja de enviar su posición por más de este tiempo, se genera la alerta «Sin señal».' },
  { clave: 'velocidadMaximaKmh', titulo: 'Velocidad máxima', unidad: 'km/h',
    ayuda: 'Sobre esta velocidad se genera la alerta «Velocidad excesiva».' },
];

export function Configuracion({ avisar }: { avisar: Avisar }) {
  const carga = useCarga<ConfiguracionOrganizacion>(() => api.configuracion());
  const [form, setForm] = useState<ConfiguracionOrganizacion | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [exito, setExito] = useState('');

  useEffect(() => {
    if (carga.datos) setForm(structuredClone(carga.datos));
  }, [carga.datos]);

  if (carga.cargando && !form) {
    return <><Titulo titulo="Configuración" sub="Organización, franjas horarias y umbrales de alerta" /><Cargando texto="Cargando la configuración…" /></>;
  }
  if (carga.error && !form) {
    return <><Titulo titulo="Configuración" sub="Organización, franjas horarias y umbrales de alerta" /><ErrorCaja mensaje={carga.error} reintentar={carga.recargar} /></>;
  }
  if (!form) return null;

  const cambiar = <K extends keyof ConfiguracionOrganizacion>(clave: K, valor: ConfiguracionOrganizacion[K]) => {
    setForm({ ...form, [clave]: valor }); setExito('');
  };
  const cambiarFranja = (indice: number, cambios: Partial<FranjaConfiguracion>) => {
    cambiar('franjas', form.franjas.map((f, i) => (i === indice ? { ...f, ...cambios } : f)));
  };
  const agregarFranja = () => cambiar('franjas', [...form.franjas, {
    id: `nueva-${Date.now()}`, nombre: 'Nueva franja',
    horaInicio: '09:00', horaFin: '11:30', activa: true, etiqueta: '9:00-11:30',
  }]);
  const quitarFranja = (indice: number) =>
    cambiar('franjas', form.franjas.filter((_, i) => i !== indice));

  const validar = (): string[] => {
    const errores: string[] = [];
    if (!form.nombreOrganizacion.trim()) errores.push('Escribe el nombre de la organización.');
    if (!form.zonaHoraria.trim()) errores.push('Elige o escribe la zona horaria.');
    if (form.diasServicio.length === 0) errores.push('Elige al menos un día de servicio.');
    if (form.franjas.length === 0) errores.push('Agrega al menos una franja horaria.');
    if (form.franjas.length > 0 && !form.franjas.some((f) => f.activa)) {
      errores.push('Deja al menos una franja activa: son las que se ofrecen en Planificación y Rutas.');
    }
    const etiquetas = new Set<string>();
    form.franjas.forEach((f, i) => {
      const nombre = f.nombre.trim() || `Franja ${i + 1}`;
      if (!f.nombre.trim()) errores.push(`La franja ${i + 1} necesita un nombre.`);
      if (!f.horaInicio || !f.horaFin) errores.push(`«${nombre}»: completa la hora de inicio y de fin.`);
      else if (f.horaInicio >= f.horaFin) errores.push(`«${nombre}»: la hora de inicio debe ser menor que la de fin.`);
      const etiqueta = etiquetaFranja(f.horaInicio, f.horaFin);
      if (etiquetas.has(etiqueta)) errores.push(`Hay dos franjas con el mismo horario (${etiqueta}): deja una sola.`);
      etiquetas.add(etiqueta);
    });
    UMBRALES.forEach(({ clave, titulo }) => {
      const valor = form[clave];
      if (!Number.isFinite(valor) || valor <= 0) errores.push(`«${titulo}» debe ser un número mayor que cero.`);
    });
    return errores;
  };

  const guardar = async () => {
    setError(''); setExito('');
    const errores = validar();
    if (errores.length) { setError(errores.join(' ')); return; }
    setGuardando(true);
    try {
      const guardada = await api.guardarConfiguracion({
        organizacionId: form.organizacionId || undefined,
        nombreOrganizacion: form.nombreOrganizacion.trim(),
        zonaHoraria: form.zonaHoraria.trim(),
        diasServicio: [...form.diasServicio].sort((a, b) => a - b),
        franjas: form.franjas.map((f) => ({
          // Las franjas nuevas viajan sin id: lo asigna el servidor.
          ...(f.id && !f.id.startsWith('nueva-') ? { id: f.id } : {}),
          nombre: f.nombre.trim(), horaInicio: f.horaInicio, horaFin: f.horaFin,
          activa: f.activa, etiqueta: etiquetaFranja(f.horaInicio, f.horaFin),
        })),
        avisoCercaniaMinutos: form.avisoCercaniaMinutos,
        avisoCercaniaRadioM: form.avisoCercaniaRadioM,
        recordatorioConductorMin: form.recordatorioConductorMin,
        tiempoQuietoAlertaMin: form.tiempoQuietoAlertaMin,
        desvioRutaAlertaM: form.desvioRutaAlertaM,
        sinSenalAlertaMin: form.sinSenalAlertaMin,
        velocidadMaximaKmh: form.velocidadMaximaKmh,
      });
      setForm(guardada);
      const mensaje = 'Configuración guardada. Las franjas activas ya se ofrecen en Planificación y Rutas, y los umbrales alimentan las alertas de Operación.';
      setExito(mensaje);
      avisar(mensaje);
    } catch (e) {
      setError(mensajeError(e));
    } finally { setGuardando(false); }
  };

  const zonaEnLista = ZONAS_HORARIAS.some((z) => z.valor === form.zonaHoraria);

  return (
    <>
      <Titulo titulo="Configuración"
        sub="Todo lo asignable de la organización: días, franjas horarias, avisos y umbrales de alerta. Solo el administrador guarda cambios." />
      {error && <p className="alerta" role="alert">{error}</p>}
      {exito && <p className="exito-caja" role="status"><span>{exito}</span></p>}

      <Tarjeta>
        <h2>Organización</h2>
        <div className="formulario rejilla-form">
          <label>Nombre de la organización
            <input value={form.nombreOrganizacion}
              onChange={(e) => cambiar('nombreOrganizacion', e.target.value)}
              placeholder="Ej. Municipalidad o empresa de limpieza" />
          </label>
          <label>Zona horaria
            <select value={zonaEnLista ? form.zonaHoraria : '__otra'}
              onChange={(e) => { if (e.target.value !== '__otra') cambiar('zonaHoraria', e.target.value); }}>
              {ZONAS_HORARIAS.map((z) => <option key={z.valor} value={z.valor}>{z.texto}</option>)}
              {!zonaEnLista && <option value="__otra">{form.zonaHoraria} (escrita a mano)</option>}
            </select>
          </label>
          <label>O escribe otra zona horaria
            <input value={form.zonaHoraria}
              onChange={(e) => cambiar('zonaHoraria', e.target.value)}
              placeholder="Formato IANA, ej. America/Lima" />
          </label>
          <label>Días de servicio
            <ChipsDias dias={form.diasServicio} cambiar={(dias) => cambiar('diasServicio', dias)} />
          </label>
        </div>
        <p className="nota">Días en que opera el servicio: {nombresDias(form.diasServicio) || 'ninguno elegido'}.
          La zona horaria manda en franjas, recordatorios y alertas.</p>
      </Tarjeta>

      <Tarjeta>
        <div className="fila-entre">
          <h2>Franjas horarias</h2>
          <button type="button" className="btn btn-suave" onClick={agregarFranja}>+ Agregar franja</button>
        </div>
        <p className="nota">Las franjas <strong>activas</strong> son las que se pueden asignar en Planificación y en el editor de Rutas
          (se guardan por su etiqueta, ej. 9:00-11:30). Desactiva una franja para dejar de ofrecerla sin borrarla.</p>
        {form.franjas.length === 0 ? (
          <Vacio titulo="Sin franjas" detalle="Agrega la primera franja horaria del servicio." />
        ) : (
          <ul className="lista franjas-editor">
            {form.franjas.map((f, i) => (
              <li key={f.id || i} className={`franja-fila ${f.activa ? '' : 'inactiva'}`}>
                <label>Nombre
                  <input value={f.nombre} aria-label={`Nombre de la franja ${i + 1}`}
                    onChange={(e) => cambiarFranja(i, { nombre: e.target.value })}
                    placeholder="Ej. Media mañana" />
                </label>
                <label>Inicio
                  <input type="time" value={f.horaInicio} aria-label={`Hora de inicio de ${f.nombre}`}
                    onChange={(e) => cambiarFranja(i, { horaInicio: e.target.value })} />
                </label>
                <label>Fin
                  <input type="time" value={f.horaFin} aria-label={`Hora de fin de ${f.nombre}`}
                    onChange={(e) => cambiarFranja(i, { horaFin: e.target.value })} />
                </label>
                <span className="franja-etiqueta">
                  <Chip tono={f.activa ? 'menta' : 'gris'}>{etiquetaFranja(f.horaInicio, f.horaFin)}</Chip>
                </span>
                <label className="check franja-activa">
                  <input type="checkbox" checked={f.activa}
                    onChange={(e) => cambiarFranja(i, { activa: e.target.checked })} /> Activa
                </label>
                <button type="button" className="btn btn-suave btn-rojo"
                  aria-label={`Eliminar la franja ${f.nombre}`} onClick={() => quitarFranja(i)}>
                  Eliminar
                </button>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>

      <Tarjeta>
        <h2>Avisos y umbrales de alerta</h2>
        <p className="nota">Con estos valores el sistema avisa al vecino, recuerda al conductor y genera las alertas
          que el administrador ve en Operación (fuera de ruta, sin señal, tiempo quieto, velocidad excesiva).</p>
        <div className="formulario rejilla-form umbrales">
          {UMBRALES.map(({ clave, titulo, unidad, ayuda }) => (
            <label key={clave}>{titulo} ({unidad})
              <input type="number" min="1" step="1" inputMode="numeric"
                value={Number.isFinite(form[clave]) ? form[clave] : ''}
                onChange={(e) => cambiar(clave, e.target.value === '' ? Number.NaN : Number(e.target.value))} />
              <small className="campo-ayuda">{ayuda}</small>
            </label>
          ))}
        </div>
      </Tarjeta>

      <Tarjeta>
        <div className="fila-entre">
          <span className="nota">
            {form.actualizadaEn
              ? `Última actualización: ${fechaHora(form.actualizadaEn)}`
              : 'Todavía sin guardar en el servidor.'}
          </span>
          <span className="acciones">
            <button type="button" className="btn btn-suave" disabled={guardando}
              onClick={() => { setError(''); setExito(''); carga.recargar(); }}>
              Descartar y recargar
            </button>
            <button type="button" className="btn btn-primario btn-grande" disabled={guardando}
              onClick={() => void guardar()}>
              {guardando ? 'Guardando…' : 'Guardar configuración'}
            </button>
          </span>
        </div>
      </Tarjeta>
    </>
  );
}

/* ---------------- Identidad ---------------- */
const etiquetaRol: Record<string, string> = {
  admin: 'Administrador', planificacion: 'Planificación', conductor: 'Conductor', vecino: 'Vecino',
};

export function Identidad() {
  const carga = useCarga<{ usuarios: Miembro[]; organizaciones: { id: string; nombre: string }[] }>(async () => {
    const [usuarios, organizaciones] = await Promise.all([api.usuarios(), api.organizaciones()]);
    return { usuarios, organizaciones };
  });
  const usuarios = carga.datos?.usuarios ?? [];
  const organizaciones = carga.datos?.organizaciones ?? [];
  return (
    <>
      <Titulo titulo="Identidad y roles" sub="Usuarios reales del backend y permisos por rol" />
      {carga.cargando && !carga.datos ? <Cargando /> : carga.error && !carga.datos ? (
        <ErrorCaja mensaje={carga.error} reintentar={carga.recargar} />
      ) : (
        <div className="rejilla-2">
          <Tarjeta>
            <h2>Usuarios{organizaciones[0] ? ` · ${organizaciones.map((o) => o.nombre).join(', ')}` : ''}</h2>
            {usuarios.length === 0 ? <Vacio titulo="Sin usuarios" detalle="El backend no devolvió usuarios." /> : (
              <div className="tabla-envoltura">
                <table className="tabla">
                  <thead><tr><th>Nombre</th><th>Rol</th><th>Estado</th><th>Organización</th></tr></thead>
                  <tbody>
                    {usuarios.map((m) => (
                      <tr key={m.id || m.correo}>
                        <td><strong>{m.nombre}</strong><br /><small>{m.correo}</small></td>
                        <td>{etiquetaRol[m.rol] ?? m.rol}</td>
                        <td><Chip tono={m.estado.toLowerCase().includes('activ') ? 'menta' : 'ambar'}>{m.estado}</Chip></td>
                        <td>{m.organizacion}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="nota">Las cuentas se crean en el backend (seed local o administración). Nadie comparte contraseñas por chat.</p>
          </Tarjeta>
          <Tarjeta>
            <h2>Permisos por rol</h2>
            <ul className="lista">
              <li className="borde bloque"><strong>Administrador</strong><br /><small>Todo el panel: operación, planificación, flota, incidencias, auditoría, panel IA, ciudadanía, notificaciones, identidad y configuración (franjas, días y umbrales de alerta).</small></li>
              <li className="borde bloque"><strong>Planificación</strong><br /><small>Todo el panel operativo: asigna rutas a conductores (también periódicas) y publica turnos. Usa las franjas de Configuración, pero no la edita.</small></li>
              <li className="borde bloque"><strong>Conductor</strong><br /><small>«Mis asignaciones» (hoy y próximos: confirma, rechaza e inicia su turno), su operación, incidencias y notificaciones. No ve planificación ni identidad.</small></li>
              <li className="borde bloque"><strong>Vecino</strong><br /><small>Avisos de su zona, reportar incidencias y notificaciones. No ve el panel interno.</small></li>
            </ul>
          </Tarjeta>
        </div>
      )}
    </>
  );
}
