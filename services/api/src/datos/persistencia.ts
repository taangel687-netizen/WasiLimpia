import { Logger } from '@nestjs/common';
import { createHash } from 'crypto';
import { Pool } from 'pg';
import { Colecciones } from './tipos';

/**
 * Persistencia PostgreSQL del almacén.
 *
 * Fuente operativa: tabla auxiliar `estado_api` (migración 005), una fila JSONB
 * por colección. Los ids de la API son de texto ('zona-mercado', uuid, etc.) y
 * las colecciones se cargan/persisten completas, así que el estado vive ahí.
 *
 * Además se escribe un espejo relacional en las tablas de las migraciones
 * 001-005 donde calza (organizaciones, zonas, rutas/paradas con PostGIS,
 * turnos, posiciones, incidencias, avisos, estimaciones, asignaciones,
 * notificaciones, publicaciones), con uuid determinista derivado del id de
 * texto. El espejo es de solo escritura (upsert, no borra) y si las
 * migraciones no están aplicadas falla sin tumbar la API: queda reportado
 * en GET /salud (persistencia.espejoRelacional).
 */

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Id de texto -> uuid estable para las tablas relacionales (uuid pasa tal cual). */
export function uuidDe(id: string): string {
  if (RE_UUID.test(id)) return id.toLowerCase();
  const h = createHash('md5').update(`wasilimpia:${id}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const fk = (id?: string | null): string | null => (id ? uuidDe(id) : null);

function sslPara(url: string): { rejectUnauthorized: boolean } | undefined {
  try {
    const u = new URL(url);
    const modo = u.searchParams.get('sslmode');
    if (modo === 'disable') return undefined;
    if (modo) return { rejectUnauthorized: false };
    // Neon y cualquier host remoto piden SSL; un Postgres local, no.
    return ['localhost', '127.0.0.1', '::1'].includes(u.hostname)
      ? undefined
      : { rejectUnauthorized: false };
  } catch {
    return { rejectUnauthorized: false };
  }
}

type Valor = string | number | boolean | null;
interface Columna {
  nombre: string;
  /** Valores que aporta la columna (1 normal, 2 para un punto geográfico). */
  valores: (fila: never) => Valor[];
  expr?: (marcas: string[]) => string;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const col = (nombre: string, extraer: (fila: any) => Valor): Columna => ({
  nombre, valores: (f) => [extraer(f)],
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const geo = (nombre: string, punto: (fila: any) => { lat: number; lng: number } | undefined): Columna => ({
  nombre,
  valores: (f) => { const p = punto(f); return p ? [p.lng, p.lat] : [null, null]; },
  expr: ([lng, lat]) =>
    `CASE WHEN ${lng}::double precision IS NULL THEN NULL ` +
    `ELSE ST_SetSRID(ST_MakePoint(${lng}::double precision, ${lat}::double precision), 4326)::geography END`,
});

interface EspejoTabla { tabla: string; columnas: Columna[]; filas: unknown[]; }

/** Espejo relacional: una entrada por tabla de las migraciones, en orden FK. */
function espejoDe(c: Colecciones): EspejoTabla[] {
  return [
    { tabla: 'organizaciones', filas: c.organizaciones, columnas: [
      col('id', (o: Colecciones['organizaciones'][0]) => uuidDe(o.id)),
      col('nombre', (o) => o.nombre), col('ruc', (o) => o.ruc ?? null),
      col('activa', (o) => o.activa),
    ] },
    { tabla: 'sedes', filas: c.sedes, columnas: [
      col('id', (s: Colecciones['sedes'][0]) => uuidDe(s.id)),
      col('organizacion_id', (s) => fk(s.organizacionId)),
      col('nombre', (s) => s.nombre), col('direccion', (s) => s.direccion ?? null),
    ] },
    { tabla: 'usuarios', filas: c.usuarios, columnas: [
      col('id', (u: Colecciones['usuarios'][0]) => uuidDe(u.id)),
      col('organizacion_id', (u) => fk(u.organizacionId)),
      col('sede_id', (u) => fk(u.sedeId)),
      col('nombre', (u) => u.nombre), col('correo', (u) => u.correo),
      col('clave_hash', (u) => u.claveHash), col('rol', (u) => u.rol),
      geo('casa', (u: Colecciones['usuarios'][0]) => u.casa),
      col('casa_direccion', (u) => u.casa?.direccion ?? null),
      col('activo', (u) => u.activo),
    ] },
    { tabla: 'zonas', filas: c.zonas, columnas: [
      col('id', (z: Colecciones['zonas'][0]) => uuidDe(z.id)),
      col('organizacion_id', (z) => fk(z.organizacionId)),
      col('nombre', (z) => z.nombre), col('slug', (z) => z.slug), col('franja', (z) => z.franja),
    ] },
    { tabla: 'rutas', filas: c.rutas, columnas: [
      col('id', (r: Colecciones['rutas'][0]) => uuidDe(r.id)),
      col('organizacion_id', (r) => fk(r.organizacionId)),
      col('zona_id', (r) => fk(r.zonaId)), col('nombre', (r) => r.nombre),
      col('franja', (r) => r.franja ?? null),
      col('version', (r) => r.version), col('estado', (r) => r.estado),
      col('trazado', (r) => JSON.stringify(r.trazado ?? [])),
      col('distancia_km', (r) => r.distanciaKm ?? null),
    ] },
    { tabla: 'paradas_ruta',
      filas: c.rutas.flatMap((r) => r.paradas.map((p) => ({ ...p, rutaId: r.id }))),
      columnas: [
        col('id', (p: { id: string }) => uuidDe(p.id)),
        col('ruta_id', (p: { rutaId: string }) => fk(p.rutaId)),
        col('orden', (p: { orden: number }) => p.orden),
        col('nombre', (p: { nombre: string }) => p.nombre),
        geo('ubicacion', (p: { lat: number; lng: number }) => p),
      ] },
    { tabla: 'conductores', filas: c.conductores, columnas: [
      col('id', (k: Colecciones['conductores'][0]) => uuidDe(k.id)),
      col('usuario_id', (k) => fk(k.usuarioId)), col('nombre', (k) => k.nombre),
      col('licencia', (k) => k.licencia ?? null), col('activo', (k) => k.activo),
    ] },
    { tabla: 'vehiculos', filas: c.vehiculos, columnas: [
      col('id', (v: Colecciones['vehiculos'][0]) => uuidDe(v.id)),
      col('organizacion_id', (v) => fk(v.organizacionId)),
      col('codigo', (v) => v.codigo), col('placa', (v) => v.placa ?? null),
      col('capacidad_kg', (v) => v.capacidadKg ?? null),
      col('fuente_gps', (v) => v.fuenteGps ?? 'telefono'),
      col('rastreador_id', (v) => v.rastreadorId ?? null),
      col('conductor_id', (v) => fk(v.conductorId)), col('activo', (v) => v.activo),
    ] },
    { tabla: 'turnos', filas: c.turnos, columnas: [
      col('id', (t: Colecciones['turnos'][0]) => uuidDe(t.id)),
      col('organizacion_id', (t) => fk(t.organizacionId)),
      col('ruta_id', (t) => fk(t.rutaId)), col('vehiculo_id', (t) => fk(t.vehiculoId)),
      col('conductor_id', (t) => fk(t.conductorId)), col('estado', (t) => t.estado),
      col('fecha_servicio', (t) => t.fechaServicio), col('inicio', (t) => t.inicio),
      col('fin', (t) => t.fin ?? null), col('franja', (t) => t.franja ?? null),
    ] },
    { tabla: 'posiciones', filas: c.posiciones, columnas: [
      col('id', (p: Colecciones['posiciones'][0]) => uuidDe(p.id)),
      col('turno_id', (p) => fk(p.turnoId)),
      geo('ubicacion', (p: Colecciones['posiciones'][0]) => p),
      col('velocidad_kmh', (p) => p.velocidadKmh), col('rumbo', (p) => p.rumbo ?? null),
      col('precision_m', (p) => p.precisionM ?? null), col('fuente', (p) => p.fuente),
      col('registrada_en', (p) => p.registradaEn), col('recibida_en', (p) => p.recibidaEn),
    ] },
    { tabla: 'incidencias', filas: c.incidencias, columnas: [
      col('id', (i: Colecciones['incidencias'][0]) => uuidDe(i.id)),
      col('organizacion_id', (i) => fk(i.organizacionId)),
      col('turno_id', (i) => fk(i.turnoId)), col('zona_id', (i) => fk(i.zonaId)),
      col('reportada_por', (i) => fk(i.reportadaPor)), col('tipo', (i) => i.tipo),
      col('descripcion', (i) => i.descripcion), col('estado', (i) => i.estado),
      col('evidencia_nombre', (i) => i.evidencia?.nombre ?? null),
      col('evidencia_url', (i) => i.evidencia?.url ?? null),
      col('resolucion', (i) => i.resolucion ?? null),
      col('creada_en', (i) => i.creadaEn), col('resuelta_en', (i) => i.resueltaEn ?? null),
    ] },
    { tabla: 'avisos', filas: c.avisos, columnas: [
      col('id', (a: Colecciones['avisos'][0]) => uuidDe(a.id)),
      col('vecino_id', (a) => fk(a.vecinoId)), col('turno_id', (a) => fk(a.turnoId)),
      col('tipo', (a) => a.tipo), col('mensaje', (a) => a.mensaje),
      col('eta_minutos', (a) => a.etaMinutos), col('leido', (a) => a.leido),
      col('creado_en', (a) => a.creadoEn),
    ] },
    { tabla: 'estimaciones_eta', filas: c.estimaciones, columnas: [
      col('id', (e: Colecciones['estimaciones'][0]) => uuidDe(e.id)),
      col('turno_id', (e) => fk(e.turnoId)), col('vecino_id', (e) => fk(e.vecinoId)),
      col('zona', (e) => e.zona), col('distancia_km', (e) => e.distanciaKm),
      col('velocidad_kmh', (e) => e.velocidadKmh), col('minutos', (e) => e.minutos),
      col('motor', (e) => e.motor), col('creada_en', (e) => e.creadaEn),
      col('error_min', (e) => e.errorMin ?? null),
    ] },
    { tabla: 'asignaciones', filas: c.asignaciones, columnas: [
      col('id', (a: Colecciones['asignaciones'][0]) => uuidDe(a.id)),
      col('organizacion_id', (a) => fk(a.organizacionId)),
      col('fecha', (a) => a.fecha), col('franja', (a) => a.franja),
      col('ruta_id', (a) => fk(a.rutaId)), col('vehiculo_id', (a) => fk(a.vehiculoId)),
      col('conductor_id', (a) => fk(a.conductorId)), col('estado', (a) => a.estado),
      col('turno_id', (a) => fk(a.turnoId)), col('creada_en', (a) => a.creadaEn),
      col('publicada_en', (a) => a.publicadaEn ?? null),
    ] },
    { tabla: 'notificaciones', filas: c.notificaciones, columnas: [
      col('id', (n: Colecciones['notificaciones'][0]) => uuidDe(n.id)),
      col('organizacion_id', (n) => fk(n.organizacionId)),
      col('usuario_id', (n) => fk(n.usuarioId)), col('audiencia', (n) => n.audiencia),
      col('titulo', (n) => n.titulo), col('mensaje', (n) => n.mensaje),
      col('tipo', (n) => n.tipo), col('leida', (n) => n.leida),
      col('creada_en', (n) => n.creadaEn),
    ] },
    { tabla: 'publicaciones', filas: c.publicaciones, columnas: [
      col('id', (p: Colecciones['publicaciones'][0]) => uuidDe(p.id)),
      col('organizacion_id', (p) => fk(p.organizacionId)),
      col('zona_id', (p) => fk(p.zonaId)), col('autor_id', (p) => fk(p.autorId)),
      col('autor', (p) => p.autor), col('titulo', (p) => p.titulo),
      col('mensaje', (p) => p.mensaje), col('creada_en', (p) => p.creadaEn),
    ] },
  ];
}

export interface ResultadoEspejo { estado: 'ok' | 'parcial' | 'error'; error?: string; }

export class PersistidorPostgres {
  private log = new Logger('Persistencia');
  private pool: Pool;
  conectado = false;

  constructor(url: string) {
    this.pool = new Pool({
      connectionString: url, ssl: sslPara(url), max: 5,
      connectionTimeoutMillis: 3000, idleTimeoutMillis: 30_000,
    });
    // Un error de cliente ocioso no debe tumbar el proceso.
    this.pool.on('error', (e) => this.log.warn(`Cliente PostgreSQL: ${e.message}`));
  }

  /** Conecta y asegura la tabla auxiliar; lanza si la BD no responde. */
  async conectar(): Promise<void> {
    await this.pool.query('SELECT 1');
    await this.pool.query(
      `CREATE TABLE IF NOT EXISTS estado_api (
         coleccion text PRIMARY KEY,
         datos jsonb NOT NULL,
         actualizado_en timestamptz NOT NULL DEFAULT now()
       )`,
    );
    this.conectado = true;
  }

  /** Colecciones guardadas, o null si la BD aún no tiene estado (primer arranque). */
  async cargar(): Promise<Partial<Colecciones> | null> {
    const { rows } = await this.pool.query<{ coleccion: string; datos: unknown }>(
      'SELECT coleccion, datos FROM estado_api',
    );
    if (!rows.length) return null;
    const salida: Record<string, unknown> = {};
    for (const fila of rows) salida[fila.coleccion] = fila.datos;
    return salida as Partial<Colecciones>;
  }

  /** Persiste todas las colecciones en estado_api y luego el espejo relacional. */
  async guardar(colecciones: Colecciones): Promise<ResultadoEspejo> {
    const entradas = Object.entries(colecciones);
    const valores: Valor[] = [];
    const marcas = entradas.map(([nombre, datos], i) => {
      valores.push(nombre, JSON.stringify(datos));
      return `($${i * 2 + 1}, $${i * 2 + 2}::jsonb, now())`;
    });
    await this.pool.query(
      `INSERT INTO estado_api (coleccion, datos, actualizado_en) VALUES ${marcas.join(', ')}
       ON CONFLICT (coleccion) DO UPDATE SET datos = EXCLUDED.datos, actualizado_en = now()`,
      valores,
    );
    return this.espejar(colecciones);
  }

  private async espejar(colecciones: Colecciones): Promise<ResultadoEspejo> {
    let fallos = 0;
    let primerError: string | undefined;
    for (const { tabla, columnas, filas } of espejoDe(colecciones)) {
      if (!filas.length) continue;
      try {
        for (let desde = 0; desde < filas.length; desde += 100) {
          await this.upsert(tabla, columnas, filas.slice(desde, desde + 100));
        }
      } catch (error) {
        fallos += 1;
        primerError ??= `${tabla}: ${(error as Error).message}`;
      }
    }
    if (!fallos) return { estado: 'ok' };
    this.log.warn(`Espejo relacional parcial (${fallos} tablas): ${primerError}`);
    return { estado: fallos >= 16 ? 'error' : 'parcial', error: primerError };
  }

  private async upsert(tabla: string, columnas: Columna[], filas: unknown[]): Promise<void> {
    const valores: Valor[] = [];
    const tuplas = filas.map((fila) => {
      const partes = columnas.map((c) => {
        const vs = c.valores(fila as never);
        const marcas = vs.map((v) => { valores.push(v); return `$${valores.length}`; });
        return c.expr ? c.expr(marcas) : marcas[0];
      });
      return `(${partes.join(', ')})`;
    });
    const nombres = columnas.map((c) => c.nombre).join(', ');
    const actualiza = columnas
      .filter((c) => c.nombre !== 'id')
      .map((c) => `${c.nombre} = EXCLUDED.${c.nombre}`)
      .join(', ');
    await this.pool.query(
      `INSERT INTO ${tabla} (${nombres}) VALUES ${tuplas.join(', ')}
       ON CONFLICT (id) DO UPDATE SET ${actualiza}`,
      valores,
    );
  }

  async cerrar(): Promise<void> {
    this.conectado = false;
    await this.pool.end().catch(() => undefined);
  }
}
