import type { ReactNode } from 'react';

export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label="WasiLimpia">
      <rect width="48" height="48" rx="12" fill="#12263D" />
      <path d="M8 22 L24 9 L40 22" fill="none" stroke="#3DDC97" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14 20 V38 M34 20 V38" fill="none" stroke="#EEF4F1" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M24 24c-3.2 0-5.5 2.2-5.5 5 0 3.8 5.5 8 5.5 8s5.5-4.2 5.5-8c0-2.8-2.3-5-5.5-5z" fill="#3DDC97" />
      <circle cx="24" cy="29" r="2" fill="#0D1B2E" />
    </svg>
  );
}

export function Marca({ sub }: { sub: string }) {
  return (
    <div className="marca">
      <Logo />
      <div>
        <div className="marca-nombre">Wasi<span>Limpia</span></div>
        <div className="marca-sub">{sub}</div>
      </div>
    </div>
  );
}

export function Titulo({ titulo, sub, accion }: { titulo: string; sub: string; accion?: ReactNode }) {
  return (
    <header className="titulo-pagina">
      <div><h1>{titulo}</h1><p>{sub}</p></div>
      {accion}
    </header>
  );
}

export function Chip({ children, tono = 'menta' }: { children: ReactNode; tono?: 'menta' | 'ambar' | 'rojo' | 'gris' }) {
  return <span className={`chip chip-${tono}`}>{children}</span>;
}

export function Tarjeta({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`tarjeta ${className}`}>{children}</section>;
}

export function Vacio({ titulo, detalle }: { titulo: string; detalle: string }) {
  return <div className="vacio"><strong>{titulo}</strong><span>{detalle}</span></div>;
}

export function Cargando({ texto = 'Cargando desde el servidor…' }: { texto?: string }) {
  return <div className="cargando" role="status"><span className="spinner" />{texto}</div>;
}

export function ErrorCaja({ mensaje, reintentar }: { mensaje: string; reintentar: () => void }) {
  return (
    <div className="error-caja" role="alert">
      <strong>No se pudo cargar.</strong><span>{mensaje}</span>
      <button className="btn btn-suave" onClick={reintentar}>Reintentar</button>
    </div>
  );
}

export function Barra({ valor, max = 100 }: { valor: number; max?: number }) {
  return <div className="barra"><span style={{ width: `${Math.min(100, (valor / max) * 100)}%` }} /></div>;
}

/** Aviso visible cuando la API no responde y se muestran datos demo. */
export function BannerDemo() {
  return (
    <div className="banner-demo" role="alert">
      <strong>Sin conexión con el servidor — mostrando datos de demostración.</strong>
      <span>Levanta el backend NestJS y recarga: los datos reales reemplazan a estos solos.</span>
    </div>
  );
}

/**
 * Insignia «Huawei · MindSpore»: símbolo de pétalos rojo dibujado en
 * SVG propio (ocho pétalos en abanico, sin deformar la marca) + texto.
 * Solo indica la tecnología del modelo; no afirma alianza oficial.
 */
export function InsigniaHuawei({ compacta = false }: { compacta?: boolean }) {
  const petalos = [-63, -45, -27, -9, 9, 27, 45, 63];
  return (
    <span className={`insignia-huawei ${compacta ? 'compacta' : ''}`}
      role="img" aria-label="Huawei · MindSpore"
      title="Modelo de llegada estimada con MindSpore, tecnología Huawei">
      <svg width={compacta ? 26 : 34} height={compacta ? 18 : 23} viewBox="0 0 48 32" aria-hidden="true">
        {petalos.map((angulo) => (
          <path key={angulo} d="M24 30 C21.5 21 21.5 10 24 2 C26.5 10 26.5 21 24 30 Z"
            fill="#CF0A2C" transform={`rotate(${angulo} 24 30)`} />
        ))}
      </svg>
      <span className="insignia-huawei-texto">
        <strong>Huawei</strong>
        <span aria-hidden="true">·</span>
        <span>MindSpore</span>
      </span>
    </span>
  );
}

export type Tema = 'oscuro' | 'claro';

/** Interruptor claro/oscuro de la barra superior. */
export function InterruptorTema({ tema, alternar }: { tema: Tema; alternar: () => void }) {
  const claro = tema === 'claro';
  return (
    <button
      type="button"
      className="interruptor-tema"
      onClick={alternar}
      aria-pressed={claro}
      aria-label={claro ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'}
      title={claro ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'}
    >
      {claro ? (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        </svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      )}
      <span>{claro ? 'Oscuro' : 'Claro'}</span>
    </button>
  );
}
