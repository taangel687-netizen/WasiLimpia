import { useCallback, useEffect, useRef, useState } from 'react';
import { API_URL, ApiError, api, mensajeError, suscribirConexion, tokenGuardado, usuarioGuardado } from './api/client';
import { BannerDemo, Cargando, InterruptorTema, Logo, Marca, type Tema } from './components/ui';
import {
  Auditoria, Ciudadania, Configuracion, Flota, Historial, Identidad,
  Incidencias, MisAsignaciones, Notificaciones, Operacion, PanelIA,
  Planificacion, Rutas,
} from './pages/paginas';
import type { Usuario } from './types';

type Modulo = 'operacion' | 'mis-asignaciones' | 'planificacion' | 'rutas' | 'flota' | 'incidencias' | 'historial' | 'auditoria' | 'panel-ia' | 'ciudadania' | 'notificaciones' | 'identidad' | 'configuracion';

const NAV: { id: Modulo; texto: string }[] = [
  { id: 'mis-asignaciones', texto: 'Mis asignaciones' },
  { id: 'operacion', texto: 'Operación' },
  { id: 'planificacion', texto: 'Planificación' },
  { id: 'rutas', texto: 'Rutas' },
  { id: 'flota', texto: 'Flota' },
  { id: 'incidencias', texto: 'Incidencias' },
  { id: 'historial', texto: 'Historial' },
  { id: 'auditoria', texto: 'Auditoría' },
  { id: 'panel-ia', texto: 'Panel IA' },
  { id: 'ciudadania', texto: 'Ciudadanía' },
  { id: 'notificaciones', texto: 'Notificaciones' },
  { id: 'identidad', texto: 'Identidad' },
  { id: 'configuracion', texto: 'Configuración' },
];

/** Módulos visibles por rol. admin: todo, incluida Configuración.
 *  planificacion: todo el panel operativo, sin Configuración (usa las
 *  franjas vía GET) ni la vista del conductor. conductor: su pantalla
 *  principal es «Mis asignaciones». El backend además autoriza cada
 *  llamada; esto solo ordena la interfaz. */
function modulosDe(rol: string): Modulo[] {
  if (rol === 'admin') return NAV.map((n) => n.id).filter((id) => id !== 'mis-asignaciones');
  if (rol === 'planificacion') {
    return NAV.map((n) => n.id).filter((id) => id !== 'mis-asignaciones' && id !== 'configuracion');
  }
  if (rol === 'conductor') return ['mis-asignaciones', 'operacion', 'incidencias', 'notificaciones'];
  return ['ciudadania', 'incidencias', 'notificaciones']; // vecino y otros
}

const etiquetaRol: Record<string, string> = {
  admin: 'Administrador', planificacion: 'Planificación', conductor: 'Conductor', vecino: 'Vecino',
};

const CLAVE_TEMA = 'wasilimpia.tema';
function temaGuardado(): Tema {
  // Fondo blanco predeterminado: claro al abrir por primera vez;
  // después manda la preferencia guardada del interruptor.
  return localStorage.getItem(CLAVE_TEMA) === 'oscuro' ? 'oscuro' : 'claro';
}

function Login({ entrar, tema, alternarTema }: { entrar: (u: Usuario) => void; tema: Tema; alternarTema: () => void }) {
  const [correo, setCorreo] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [servidor, setServidor] = useState<'revisando' | 'ok' | 'caido'>('revisando');

  useEffect(() => {
    let vivo = true;
    api.salud().then((ok) => { if (vivo) setServidor(ok ? 'ok' : 'caido'); });
    return () => { vivo = false; };
  }, []);

  const enviar = async (correoLogin: string, claveLogin: string) => {
    setError('');
    if (!correoLogin.includes('@')) { setError('Escribe un correo válido.'); return; }
    if (!claveLogin) { setError('Escribe tu contraseña.'); return; }
    setEnviando(true);
    try {
      entrar(await api.login(correoLogin.trim(), claveLogin));
    } catch (e) {
      if (e instanceof ApiError && e.sinConexion) {
        setError(`Sin conexión con el servidor (${API_URL}). Levanta el backend NestJS e inténtalo de nuevo.`);
      } else if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        setError('Correo o clave incorrectos. Revisa tus datos e inténtalo de nuevo.');
      } else {
        setError(mensajeError(e));
      }
    } finally { setEnviando(false); }
  };

  const accesoDemo = () => {
    setCorreo('admin@wasilimpia.local');
    setClave('demo1234');
    void enviar('admin@wasilimpia.local', 'demo1234');
  };

  return (
    <main className="login">
      <div className="login-tema"><InterruptorTema tema={tema} alternar={alternarTema} /></div>
      <section className="login-caja">
        <Logo size={72} />
        <h1>Wasi<span>Limpia</span></h1>
        <p className="lema">Tu casa sabe cuándo pasa el camión.</p>
        <p className="login-sub">Panel de la organización · ingreso con tu cuenta del backend</p>
        <form
          className="formulario"
          onSubmit={(e) => { e.preventDefault(); void enviar(correo, clave); }}
        >
          <label>Correo
            <input value={correo} onChange={(e) => setCorreo(e.target.value)} autoComplete="username" placeholder="admin@wasilimpia.local" />
          </label>
          <label>Contraseña
            <input type="password" value={clave} onChange={(e) => setClave(e.target.value)} autoComplete="current-password" placeholder="Tu clave" />
          </label>
          {error && <p className="alerta" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primario btn-ancho" disabled={enviando}>
            {enviando ? 'Ingresando…' : 'Entrar al panel'}
          </button>
        </form>
        <button type="button" className="btn btn-suave btn-ancho" onClick={accesoDemo} disabled={enviando}>
          Acceso demo (admin@wasilimpia.local)
        </button>
        <small>
          {servidor === 'revisando' && `Revisando servidor ${API_URL}…`}
          {servidor === 'ok' && `Servidor conectado · ${API_URL}`}
          {servidor === 'caido' && `Servidor sin responder · ${API_URL} (levanta el backend para ingresar)`}
          <br />IA con MindSpore · tecnología Huawei
        </small>
      </section>
    </main>
  );
}

export default function App() {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [revisandoSesion, setRevisandoSesion] = useState(true);
  const [modulo, setModulo] = useState<Modulo>('operacion');
  const [turnoAuditoria, setTurnoAuditoria] = useState('');
  const [enDemo, setEnDemo] = useState(false);
  const [aviso, setAviso] = useState('');
  const [tema, setTema] = useState<Tema>(temaGuardado);
  const temporizador = useRef<number | undefined>(undefined);

  // Tema claro/oscuro: token en <html data-tema> + preferencia guardada.
  useEffect(() => {
    document.documentElement.dataset.tema = tema;
    localStorage.setItem(CLAVE_TEMA, tema);
  }, [tema]);
  const alternarTema = useCallback(() => setTema((t) => (t === 'claro' ? 'oscuro' : 'claro')), []);

  useEffect(() => suscribirConexion(setEnDemo), []);

  const avisar = useCallback((mensaje: string) => {
    setAviso(mensaje);
    window.clearTimeout(temporizador.current);
    temporizador.current = window.setTimeout(() => setAviso(''), 4200);
  }, []);

  // Al cargar: si hay token, validar contra GET /auth/yo. Si el servidor
  // no responde se conserva la sesión guardada y entra el respaldo demo
  // con banner; si el token ya no vale (401), se cierra sesión.
  useEffect(() => {
    let vivo = true;
    (async () => {
      if (!tokenGuardado()) { if (vivo) setRevisandoSesion(false); return; }
      try {
        const yo = await api.yo();
        if (vivo) setUsuario(yo);
      } catch (e) {
        if (e instanceof ApiError && e.sinConexion) {
          const guardado = usuarioGuardado();
          if (vivo && guardado) setUsuario(guardado);
        } else {
          api.logout();
        }
      } finally {
        if (vivo) setRevisandoSesion(false);
      }
    })();
    return () => { vivo = false; };
  }, []);

  const permitidos = usuario ? modulosDe(usuario.rol) : [];
  useEffect(() => {
    if (!usuario) return;
    // El conductor aterriza en «Mis asignaciones»; los demás, en el
    // primer módulo que su rol permite si el actual no le corresponde.
    if (usuario.rol === 'conductor') setModulo('mis-asignaciones');
    else if (!permitidos.includes(modulo)) setModulo(permitidos[0] ?? 'ciudadania');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuario]);

  if (revisandoSesion) {
    return (
      <main className="login">
        <div className="login-tema"><InterruptorTema tema={tema} alternar={alternarTema} /></div>
        <Cargando texto="Revisando tu sesión…" />
      </main>
    );
  }
  if (!usuario) return <Login entrar={setUsuario} tema={tema} alternarTema={alternarTema} />;

  const salir = () => { api.logout(); setUsuario(null); setModulo('operacion'); };
  const navVisible = NAV.filter((n) => permitidos.includes(n.id));
  const rolLimitado = usuario.rol !== 'admin' && usuario.rol !== 'planificacion';

  return (
    <div className="app">
      <aside className="lateral">
        <Marca sub="Panel de la organización" />
        <nav aria-label="Módulos">
          {navVisible.map((n) => (
            <button key={n.id} className={modulo === n.id ? 'activo' : ''} onClick={() => setModulo(n.id)}>{n.texto}</button>
          ))}
        </nav>
        <div className="lateral-pie">
          <strong>{usuario.nombre}</strong>
          <span>{usuario.correo}</span>
          <span>Rol: {etiquetaRol[usuario.rol] ?? usuario.rol}</span>
          <button className="btn btn-suave" onClick={salir}>Cerrar sesión</button>
        </div>
      </aside>
      <main className="contenido">
        <div className="barra-superior">
          <span className="barra-superior-dato">
            {enDemo ? 'Modo demostración (sin servidor)' : `Conectado a ${API_URL}`}
          </span>
          <InterruptorTema tema={tema} alternar={alternarTema} />
        </div>
        {enDemo && <BannerDemo />}
        {rolLimitado && (
          <p className="alerta" role="note">
            Estás ingresando como {etiquetaRol[usuario.rol] ?? usuario.rol}: ves solo tus módulos
            ({navVisible.map((n) => n.texto).join(', ')}). El panel completo es de administración y planificación.
          </p>
        )}
        {modulo === 'mis-asignaciones' && <MisAsignaciones usuario={usuario} avisar={avisar} />}
        {modulo === 'operacion' && <Operacion usuario={usuario} avisar={avisar} />}
        {modulo === 'planificacion' && <Planificacion avisar={avisar} irRutas={() => setModulo('rutas')} />}
        {modulo === 'rutas' && <Rutas usuario={usuario} avisar={avisar} irPlanificacion={() => setModulo('planificacion')} />}
        {modulo === 'flota' && <Flota usuario={usuario} avisar={avisar} />}
        {modulo === 'incidencias' && <Incidencias usuario={usuario} avisar={avisar} />}
        {modulo === 'historial' && <Historial irAuditoria={(id) => { setTurnoAuditoria(id); setModulo('auditoria'); }} />}
        {modulo === 'auditoria' && <Auditoria turnoInicial={turnoAuditoria} avisar={avisar} />}
        {modulo === 'panel-ia' && <PanelIA />}
        {modulo === 'ciudadania' && <Ciudadania usuario={usuario} avisar={avisar} />}
        {modulo === 'notificaciones' && <Notificaciones avisar={avisar} />}
        {modulo === 'identidad' && <Identidad />}
        {modulo === 'configuracion' && <Configuracion avisar={avisar} />}
      </main>
      {aviso && <div className="toast" role="status">{aviso}</div>}
    </div>
  );
}
