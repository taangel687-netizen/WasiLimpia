import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api, distanciaTrazadoKm, fechaHora, formatoDistancia, mensajeError } from '../api/client';
// Mapa real (MapLibre) en carga diferida: no pesa en el arranque.
const Mapa = lazy(() => import('../components/Mapa').then((m) => ({ default: m.Mapa })));
const MapaEditor = lazy(() => import('../components/MapaEditor').then((m) => ({ default: m.MapaEditor })));
import type { ModoEditor } from '../components/MapaEditor';
import { Barra, Cargando, Chip, ErrorCaja, Tarjeta, Titulo, Vacio } from '../components/ui';
import type {
  Asignacion, AuditoriaTurno, Camion, Conductor, EstadoIncidencia, Incidencia,
  Miembro, Notificacion, PanelIa, ParadaRuta, Publicacion, PuntoRuta,
  ResumenOperacion, Ruta, TurnoHistorial, Usuario, Vehiculo, Zona,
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

export function Operacion({ usuario, avisar }: { usuario: Usuario; avisar: Avisar }) {
  const [resumen, setResumen] = useState<ResumenOperacion | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [zona, setZona] = useState('Todas');
  const [estado, setEstado] = useState('Todos');
  const [sel, setSel] = useState('');
  const [actuando, setActuando] = useState(false);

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

  return (
    <>
      <Titulo titulo="Operación en vivo"
        sub={`Turnos activos, posición y llegada estimada por IA · actualizado ${resumen ? fechaHora(resumen.generadoEn) : '—'} · se refresca cada 15 s`}
        accion={<span className="acciones"><Chip>● EN VIVO</Chip><button className="btn btn-suave" onClick={() => void cargar()}>Actualizar</button></span>} />
      <div className="rejilla-4">
        <Tarjeta><span className="metrica-titulo">Turnos activos</span><strong className="metrica-valor">{resumen?.conteos.turnosActivos ?? 0}</strong><small>en este momento</small></Tarjeta>
        <Tarjeta><span className="metrica-titulo">Incidencias abiertas</span><strong className="metrica-valor">{resumen?.conteos.incidenciasAbiertas ?? 0}</strong><small>por atender</small></Tarjeta>
        <Tarjeta><span className="metrica-titulo">Avisos de hoy</span><strong className="metrica-valor">{resumen?.conteos.avisosHoy ?? 0}</strong><small>publicados a vecinos</small></Tarjeta>
      </div>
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
const FRANJAS = ['6:30–9:00', '7:00–9:30', '9:00–11:30', '10:00–12:30', '14:00–16:30', '16:00–18:30'];
const hoyIso = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD local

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
  const [franja, setFranja] = useState('9:00–11:30');
  const [errorForm, setErrorForm] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [publicando, setPublicando] = useState('');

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
    setErrorForm('');
    if (!rutaId || !conductorId || !vehiculoId || !fecha || !franja) {
      setErrorForm('Completa ruta, conductor, vehículo, fecha y franja para crear la asignación.');
      return;
    }
    setGuardando(true);
    try {
      const nueva = await api.crearAsignacion({ fecha, franja, rutaId, vehiculoId, conductorId });
      setLista([nueva, ...asignaciones]);
      avisar(`Asignación creada: ${nueva.rutaNombre} → ${nueva.conductorNombre} (${nueva.vehiculoCodigo}). Publícala para que salga en Operación.`);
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
              <label>Fecha
                <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
              </label>
              <label>Franja horaria
                <select value={franja} onChange={(e) => setFranja(e.target.value)}>
                  {FRANJAS.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
              </label>
            </div>
            {errorForm && <p className="alerta" role="alert">{errorForm}</p>}
            <button className="btn btn-primario btn-grande" onClick={() => void crear()} disabled={guardando}>
              {guardando ? 'Creando asignación…' : 'Crear asignación'}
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
                        <br /><small>{a.fecha === hoyIso() ? 'Hoy' : a.fecha} · {a.franja} · estado: {a.estado}</small>
                      </span>
                      {publicada
                        ? <Chip>Publicada · en Operación</Chip>
                        : <button className="btn btn-primario" disabled={publicando === a.id} onClick={() => void publicar(a)}>
                            {publicando === a.id ? 'Publicando…' : 'Publicar'}
                          </button>}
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
  const franjasOpciones = FRANJAS.includes(franja) ? FRANJAS : [franja, ...FRANJAS];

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
          <select value={franja} onChange={(e) => setFranja(e.target.value)}>
            {franjasOpciones.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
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
    velocidadKmh: 0, etaMin: null, fuente: 'telefono', franja: '—', ultimaSenal: turnoActual.fecha,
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
                <th>Fecha</th><th>Vehículo</th><th>Conductor</th><th>Ruta</th><th>Zona</th><th>Estado</th>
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
              {auditoria.resumen.length === 0
                ? <p className="nota">El backend no devolvió resumen para este turno.</p>
                : (
                  <dl className="datos">
                    {auditoria.resumen.map((r) => (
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
      <Titulo titulo="Panel de IA" sub="Estimación de llegada con MindSpore · tecnología Huawei · métricas reales del backend" />
      {carga.cargando && !d ? <Cargando /> : carga.error && !d ? (
        <ErrorCaja mensaje={carga.error} reintentar={carga.recargar} />
      ) : d && (
        <>
          <div className="rejilla-4">
            <Tarjeta><span className="metrica-titulo">Error promedio</span><strong className="metrica-valor">{d.errorPromedioMin !== null ? `± ${d.errorPromedioMin} min` : '—'}</strong><small>del modelo ETA</small></Tarjeta>
            <Tarjeta><span className="metrica-titulo">Estimaciones hoy</span><strong className="metrica-valor">{d.estimacionesHoy ?? '—'}</strong><small>calculadas por el backend</small></Tarjeta>
            <Tarjeta><span className="metrica-titulo">Precisión Zona Mercado</span><strong className="metrica-valor">{d.precisionZonaMercado !== null ? `${d.precisionZonaMercado} %` : '—'}</strong><small>llegada dentro de ±5 min</small></Tarjeta>
            <Tarjeta><span className="metrica-titulo">Motor</span><strong className="metrica-valor">{d.motor}</strong><small>estimación de llegada</small></Tarjeta>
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
                      <Chip tono={n.tipo.toLowerCase().includes('alerta') ? 'rojo' : n.tipo.toLowerCase().includes('aviso') ? 'ambar' : 'menta'}>{n.tipo}</Chip>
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
              <li className="borde bloque"><strong>Administrador</strong><br /><small>Todo el panel: operación, planificación, flota, incidencias, auditoría, panel IA, ciudadanía, notificaciones e identidad.</small></li>
              <li className="borde bloque"><strong>Planificación</strong><br /><small>Todo el panel operativo: asigna rutas a conductores y publica turnos.</small></li>
              <li className="borde bloque"><strong>Conductor</strong><br /><small>Su operación, incidencias y notificaciones. No ve planificación ni identidad.</small></li>
              <li className="borde bloque"><strong>Vecino</strong><br /><small>Avisos de su zona, reportar incidencias y notificaciones. No ve el panel interno.</small></li>
            </ul>
          </Tarjeta>
        </div>
      )}
    </>
  );
}
