import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { hashClave } from '../auth/seguridad';
import { fechaLima, hoyLima, instanteLima, sumarDias } from '../comun/fechas';
import { distanciaKm } from '../comun/geo';
import { configuracionPorDefecto } from '../configuracion/configuracion';
import { expandirFechas } from '../planificacion/recurrencia';
import { PersistidorPostgres } from './persistencia';
import {
  Alerta, Asignacion, Aviso, Colecciones, Conductor, ConfiguracionOrganizacion,
  Estimacion, Incidencia, Notificacion, Organizacion, Posicion, Publicacion, Ruta,
  Sede, TipoNotificacion, Turno, Usuario, Vehiculo, Zona,
} from './tipos';

export type ModoPersistencia = 'memoria' | 'postgres' | 'postgres-sin-conexion';

export interface EstadoPersistencia {
  modo: ModoPersistencia;
  detalle: string;
  cargadoDesdePostgres: boolean;
  ultimaPersistenciaEn: string | null;
  error: string | null;
  espejoRelacional: 'no-aplica' | 'ok' | 'parcial' | 'error';
  espejoError: string | null;
}

const NOMBRES_COLECCIONES: (keyof Colecciones)[] = [
  'organizaciones', 'sedes', 'usuarios', 'zonas', 'rutas', 'vehiculos', 'conductores',
  'turnos', 'posiciones', 'incidencias', 'avisos', 'estimaciones', 'asignaciones',
  'notificaciones', 'publicaciones', 'configuraciones', 'alertas',
];

/**
 * Almacén de la API.
 *
 * Sin DATABASE_URL: memoria con seed demo SIMULADO (historia Zona Mercado /
 * U-12), lo dice GET /salud. Con DATABASE_URL: carga las colecciones desde
 * PostgreSQL (tabla estado_api, migración 005) y persiste cada cambio con un
 * espejo relacional a las tablas 001-005. Si la BD no responde al arrancar la
 * API igual levanta en memoria, lo reporta en /salud y reintenta conectar.
 */
@Injectable()
export class Almacen implements OnModuleInit, OnModuleDestroy {
  private log = new Logger('Almacen');
  organizaciones: Organizacion[] = [];
  sedes: Sede[] = [];
  usuarios: Usuario[] = [];
  zonas: Zona[] = [];
  rutas: Ruta[] = [];
  vehiculos: Vehiculo[] = [];
  conductores: Conductor[] = [];
  turnos: Turno[] = [];
  posiciones: Posicion[] = [];
  incidencias: Incidencia[] = [];
  avisos: Aviso[] = [];
  estimaciones: Estimacion[] = [];
  asignaciones: Asignacion[] = [];
  notificaciones: Notificacion[] = [];
  publicaciones: Publicacion[] = [];
  configuraciones: ConfiguracionOrganizacion[] = [];
  alertas: Alerta[] = [];

  persistencia: EstadoPersistencia = {
    modo: 'memoria',
    detalle: 'Sin DATABASE_URL: datos en memoria con seed simulado; se pierden al reiniciar.',
    cargadoDesdePostgres: false,
    ultimaPersistenciaEn: null,
    error: null,
    espejoRelacional: 'no-aplica',
    espejoError: null,
  };
  /** true mientras los datos sean el seed demo (no cargados de PostgreSQL). */
  datosSimulados = true;

  private persistidor?: PersistidorPostgres;
  private temporizador?: NodeJS.Timeout;
  private hashGuardado = '';
  private hashSemilla = '';
  private guardando = false;
  private ultimoIntentoConexion = 0;

  constructor() {
    this.sembrarDemo();
    this.hashSemilla = this.hashEstado();
    this.hashGuardado = this.hashSemilla;
  }

  id(): string { return randomUUID(); }

  colecciones(): Colecciones {
    return {
      organizaciones: this.organizaciones, sedes: this.sedes, usuarios: this.usuarios,
      zonas: this.zonas, rutas: this.rutas, vehiculos: this.vehiculos,
      conductores: this.conductores, turnos: this.turnos, posiciones: this.posiciones,
      incidencias: this.incidencias, avisos: this.avisos, estimaciones: this.estimaciones,
      asignaciones: this.asignaciones, notificaciones: this.notificaciones,
      publicaciones: this.publicaciones, configuraciones: this.configuraciones,
      alertas: this.alertas,
    };
  }

  /** Crea una notificación real desde un evento del sistema. */
  notificar(datos: {
    titulo: string; mensaje: string; tipo: TipoNotificacion;
    usuarioId?: string; organizacionId?: string;
  }): Notificacion {
    const notificacion: Notificacion = {
      id: this.id(),
      organizacionId: datos.organizacionId ?? this.organizaciones[0]?.id ?? 'org-demo',
      usuarioId: datos.usuarioId,
      audiencia: datos.usuarioId ? 'usuario' : 'operacion',
      titulo: datos.titulo, mensaje: datos.mensaje, tipo: datos.tipo,
      creadaEn: new Date().toISOString(), leida: false,
    };
    this.notificaciones.push(notificacion);
    return notificacion;
  }

  async onModuleInit(): Promise<void> {
    const url = process.env.DATABASE_URL;
    if (!url) return;
    this.persistidor = new PersistidorPostgres(url);
    await this.intentarConectar(true);
    // Revisa cambios y persiste; si la BD estaba caída, reintenta conectar.
    this.temporizador = setInterval(() => { void this.cicloPersistencia(); }, 1500);
    this.temporizador.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.temporizador) clearInterval(this.temporizador);
    if (this.persistidor?.conectado) await this.persistirSiCambio().catch(() => undefined);
    await this.persistidor?.cerrar();
  }

  private hashEstado(): string {
    return createHash('sha256').update(JSON.stringify(this.colecciones())).digest('hex');
  }

  private aplicar(guardadas: Partial<Colecciones>): void {
    for (const nombre of NOMBRES_COLECCIONES) {
      const valor = guardadas[nombre];
      if (Array.isArray(valor)) (this as unknown as Record<string, unknown>)[nombre] = valor;
    }
  }

  private async intentarConectar(primerArranque = false): Promise<void> {
    if (!this.persistidor) return;
    this.ultimoIntentoConexion = Date.now();
    try {
      await this.persistidor.conectar();
      const guardadas = await this.persistidor.cargar();
      const sinCambiosLocales = this.hashEstado() === this.hashSemilla;
      if (guardadas && (primerArranque || sinCambiosLocales)) {
        this.aplicar(guardadas);
        this.datosSimulados = false;
        this.persistencia.cargadoDesdePostgres = true;
        this.hashGuardado = this.hashEstado();
        this.log.log('Colecciones cargadas desde PostgreSQL (estado_api).');
      } else {
        if (guardadas) {
          this.log.warn('PostgreSQL volvió con estado previo, pero ya hubo cambios locales: se persiste el estado local.');
        }
        await this.persistir(true);
      }
      this.persistencia.modo = 'postgres';
      this.persistencia.error = null;
      this.persistencia.detalle = 'Persistencia en PostgreSQL (estado_api + espejo relacional 001-005).';
    } catch (error) {
      // La API no se cae: sigue en memoria y /salud lo reporta.
      this.persistencia.modo = 'postgres-sin-conexion';
      this.persistencia.error = (error as Error).message;
      this.persistencia.detalle =
        'DATABASE_URL presente pero PostgreSQL no responde: operando en memoria con seed simulado y reintentando.';
      this.log.warn(`PostgreSQL no responde, sigo en memoria: ${(error as Error).message}`);
    }
  }

  private async cicloPersistencia(): Promise<void> {
    if (!this.persistidor) return;
    if (!this.persistidor.conectado) {
      if (Date.now() - this.ultimoIntentoConexion >= 15_000) await this.intentarConectar();
      return;
    }
    await this.persistirSiCambio().catch(() => undefined);
  }

  private async persistirSiCambio(): Promise<void> {
    if (this.hashEstado() !== this.hashGuardado) await this.persistir(false);
  }

  private async persistir(forzar: boolean): Promise<void> {
    if (!this.persistidor?.conectado || this.guardando) return;
    const hash = this.hashEstado();
    if (!forzar && hash === this.hashGuardado) return;
    this.guardando = true;
    try {
      const espejo = await this.persistidor.guardar(this.colecciones());
      this.hashGuardado = hash;
      this.persistencia.ultimaPersistenciaEn = new Date().toISOString();
      this.persistencia.error = null;
      this.persistencia.espejoRelacional = espejo.estado;
      this.persistencia.espejoError = espejo.error ?? null;
    } catch (error) {
      this.persistidor.conectado = false;
      this.persistencia.modo = 'postgres-sin-conexion';
      this.persistencia.error = (error as Error).message;
      this.persistencia.detalle =
        'Se perdió la conexión con PostgreSQL: operando en memoria y reintentando.';
      this.log.warn(`No se pudo persistir en PostgreSQL: ${(error as Error).message}`);
    } finally {
      this.guardando = false;
    }
  }

  /** Seed demo SIMULADO y coherente: Zona Mercado / U-12 y el resto de la operación. */
  private sembrarDemo(): void {
    const ahora = Date.now();
    const haceMin = (min: number) => new Date(ahora - min * 60_000).toISOString();
    const hoy = hoyLima(new Date(ahora));
    const manana = sumarDias(hoy, 1);

    const org: Organizacion = { id: 'org-demo', nombre: 'Organización demo WasiLimpia', activa: true };
    const sede: Sede = { id: 'sede-central', organizacionId: org.id, nombre: 'Sede Central' };
    this.organizaciones.push(org);
    this.sedes.push(sede);
    // Configuración por defecto (franjas/umbrales editables por el admin).
    this.configuraciones.push(configuracionPorDefecto(org.id, org.nombre));
    // Claves solo de demostración local; en producción se crean usuarios reales.
    const claveDemo = hashClave('demo1234');
    this.usuarios.push(
      { id: 'usr-admin', organizacionId: org.id, sedeId: sede.id, nombre: 'Admin Demo', correo: 'admin@wasilimpia.local', claveHash: claveDemo, rol: 'admin', activo: true },
      { id: 'usr-plan', organizacionId: org.id, sedeId: sede.id, nombre: 'Sofía Planificación', correo: 'planificacion@wasilimpia.local', claveHash: claveDemo, rol: 'planificacion', activo: true },
      { id: 'usr-conductor', organizacionId: org.id, sedeId: sede.id, nombre: 'Carlos Rojas', correo: 'conductor@wasilimpia.local', claveHash: claveDemo, rol: 'conductor', activo: true },
      { id: 'usr-conductor-2', organizacionId: org.id, sedeId: sede.id, nombre: 'María Quispe', correo: 'conductor2@wasilimpia.local', claveHash: claveDemo, rol: 'conductor', activo: true },
      { id: 'usr-conductor-3', organizacionId: org.id, sedeId: sede.id, nombre: 'Jorge Paredes', correo: 'conductor3@wasilimpia.local', claveHash: claveDemo, rol: 'conductor', activo: true },
      { id: 'usr-conductor-4', organizacionId: org.id, sedeId: sede.id, nombre: 'Luis Torres', correo: 'conductor4@wasilimpia.local', claveHash: claveDemo, rol: 'conductor', activo: true },
      {
        id: 'usr-vecino', organizacionId: org.id, nombre: 'Vecina Demo', correo: 'vecino@wasilimpia.local',
        claveHash: claveDemo, rol: 'vecino', activo: true,
        casa: { lat: -12.0651, lng: -75.2049, direccion: 'Jr. Cusco 123 (simulado)', zonaId: 'zona-mercado' },
      },
    );
    this.zonas.push(
      { id: 'zona-mercado', organizacionId: org.id, nombre: 'Zona Mercado', slug: 'mercado', franja: '9:00-11:30' },
      { id: 'zona-centro-este', organizacionId: org.id, nombre: 'Centro-Este', slug: 'centro-este', franja: '7:00-9:30' },
      { id: 'zona-centro-norte', organizacionId: org.id, nombre: 'Centro-Norte', slug: 'centro-norte', franja: '11:30-14:00' },
      { id: 'zona-ronda-norte', organizacionId: org.id, nombre: 'Ronda Norte', slug: 'ronda-norte', franja: '14:00-16:30' },
    );
    this.rutas.push(
      {
        id: 'ruta-mercado-v1', organizacionId: org.id, zonaId: 'zona-mercado',
        nombre: 'Ruta Mercado', version: 1, estado: 'publicada',
        trazado: [{ lat: -12.0712, lng: -75.2115 }, { lat: -12.0701, lng: -75.2102 }, { lat: -12.0693, lng: -75.2091 }, { lat: -12.0684, lng: -75.2081 }, { lat: -12.0672, lng: -75.2068 }, { lat: -12.0661, lng: -75.2058 }, { lat: -12.0651, lng: -75.2049 }, { lat: -12.0638, lng: -75.2034 }, { lat: -12.0623, lng: -75.2018 }],
        paradas: [
          { id: 'par-1', orden: 1, nombre: 'Mercado Central', lat: -12.0712, lng: -75.2115 },
          { id: 'par-2', orden: 2, nombre: 'Jr. Cusco', lat: -12.0684, lng: -75.2081 },
          { id: 'par-3', orden: 3, nombre: 'Casa vecina demo', lat: -12.0651, lng: -75.2049 },
          { id: 'par-4', orden: 4, nombre: 'Parque Inmaculada', lat: -12.0623, lng: -75.2018 },
        ],
      },
      {
        id: 'ruta-centro-este-v1', organizacionId: org.id, zonaId: 'zona-centro-este',
        nombre: 'Ruta Centro-Este', version: 1, estado: 'publicada',
        trazado: [{ lat: -12.0705, lng: -75.1995 }, { lat: -12.0692, lng: -75.1982 }, { lat: -12.0678, lng: -75.1968 }, { lat: -12.0665, lng: -75.1955 }, { lat: -12.0652, lng: -75.1942 }, { lat: -12.0639, lng: -75.1929 }, { lat: -12.0626, lng: -75.1916 }],
        paradas: [
          { id: 'par-ce-1', orden: 1, nombre: 'Av. Ferrocarril', lat: -12.0705, lng: -75.1995 },
          { id: 'par-ce-2', orden: 2, nombre: 'Jr. Ayacucho', lat: -12.0678, lng: -75.1968 },
          { id: 'par-ce-3', orden: 3, nombre: 'Parque Constitución', lat: -12.0652, lng: -75.1942 },
          { id: 'par-ce-4', orden: 4, nombre: 'Jr. Loreto', lat: -12.0626, lng: -75.1916 },
        ],
      },
      {
        id: 'ruta-centro-norte-v1', organizacionId: org.id, zonaId: 'zona-centro-norte',
        nombre: 'Ruta Centro-Norte', version: 1, estado: 'publicada',
        trazado: [{ lat: -12.0585, lng: -75.2085 }, { lat: -12.0571, lng: -75.2071 }, { lat: -12.0558, lng: -75.2058 }, { lat: -12.0544, lng: -75.2044 }, { lat: -12.0531, lng: -75.2031 }],
        paradas: [
          { id: 'par-cn-1', orden: 1, nombre: 'Av. Huancavelica', lat: -12.0585, lng: -75.2085 },
          { id: 'par-cn-2', orden: 2, nombre: 'Jr. Puno', lat: -12.0558, lng: -75.2058 },
          { id: 'par-cn-3', orden: 3, nombre: 'Mercado Modelo', lat: -12.0531, lng: -75.2031 },
        ],
      },
      {
        id: 'ruta-ronda-norte-v1', organizacionId: org.id, zonaId: 'zona-ronda-norte',
        nombre: 'Ruta Ronda Norte', version: 1, estado: 'publicada',
        trazado: [{ lat: -12.0485, lng: -75.2155 }, { lat: -12.0471, lng: -75.2141 }, { lat: -12.0458, lng: -75.2128 }, { lat: -12.0444, lng: -75.2114 }, { lat: -12.0431, lng: -75.2101 }],
        paradas: [
          { id: 'par-rn-1', orden: 1, nombre: 'Óvalo Cahuide', lat: -12.0485, lng: -75.2155 },
          { id: 'par-rn-2', orden: 2, nombre: 'Jr. Cajamarca', lat: -12.0458, lng: -75.2128 },
          { id: 'par-rn-3', orden: 3, nombre: 'Parque Túpac Amaru', lat: -12.0431, lng: -75.2101 },
        ],
      },
    );
    for (const ruta of this.rutas) {
      let total = 0;
      for (let i = 1; i < ruta.trazado.length; i++) total += distanciaKm(ruta.trazado[i - 1], ruta.trazado[i]);
      ruta.distanciaKm = Math.round(total * 100) / 100;
    }
    this.vehiculos.push(
      { id: 'veh-u12', organizacionId: org.id, codigo: 'U-12', placa: 'WAS-120', capacidadKg: 3500, fuenteGps: 'telefono', conductorId: 'cond-1', activo: true },
      { id: 'veh-u07', organizacionId: org.id, codigo: 'U-07', placa: 'WAS-070', capacidadKg: 5000, fuenteGps: 'rastreador', rastreadorId: 'rast-u07', conductorId: 'cond-2', activo: true },
      { id: 'veh-u21', organizacionId: org.id, codigo: 'U-21', placa: 'WAS-210', capacidadKg: 3500, fuenteGps: 'telefono', conductorId: 'cond-3', activo: true },
      { id: 'veh-u03', organizacionId: org.id, codigo: 'U-03', placa: 'WAS-030', capacidadKg: 2500, fuenteGps: 'telefono', conductorId: 'cond-4', activo: true },
    );
    this.conductores.push(
      { id: 'cond-1', usuarioId: 'usr-conductor', nombre: 'Carlos Rojas', licencia: 'Q-100001', activo: true },
      { id: 'cond-2', usuarioId: 'usr-conductor-2', nombre: 'María Quispe', licencia: 'Q-100002', activo: true },
      { id: 'cond-3', usuarioId: 'usr-conductor-3', nombre: 'Jorge Paredes', licencia: 'Q-100003', activo: true },
      { id: 'cond-4', usuarioId: 'usr-conductor-4', nombre: 'Luis Torres', licencia: 'Q-100004', activo: true },
    );

    // Turnos: dos activos ahora (uno por teléfono, uno por rastreador) y dos
    // cerrados para el historial/auditoría. Tiempos relativos al arranque.
    this.turnos.push(
      { id: 'turno-demo-1', organizacionId: org.id, rutaId: 'ruta-mercado-v1', vehiculoId: 'veh-u12', conductorId: 'cond-1', estado: 'activo', inicio: haceMin(52), fechaServicio: fechaLima(haceMin(52)), franja: '9:00-11:30', asignacionId: 'asig-demo-1', confirmacionConductor: 'confirmada' },
      { id: 'turno-demo-2', organizacionId: org.id, rutaId: 'ruta-centro-este-v1', vehiculoId: 'veh-u07', conductorId: 'cond-2', estado: 'activo', inicio: haceMin(38), fechaServicio: fechaLima(haceMin(38)), franja: '7:00-9:30', asignacionId: 'asig-demo-2', confirmacionConductor: 'confirmada' },
      { id: 'turno-demo-3', organizacionId: org.id, rutaId: 'ruta-ronda-norte-v1', vehiculoId: 'veh-u21', conductorId: 'cond-3', estado: 'cerrado', inicio: haceMin(60 * 26), fin: haceMin(60 * 24), fechaServicio: fechaLima(haceMin(60 * 26)), franja: '14:00-16:30' },
      { id: 'turno-demo-4', organizacionId: org.id, rutaId: 'ruta-centro-norte-v1', vehiculoId: 'veh-u03', conductorId: 'cond-4', estado: 'cerrado', inicio: haceMin(300), fin: haceMin(180), fechaServicio: fechaLima(haceMin(300)), franja: '11:30-14:00' },
      { id: 'turno-demo-5', organizacionId: org.id, rutaId: 'ruta-centro-este-v1', vehiculoId: 'veh-u07', conductorId: 'cond-2', estado: 'cerrado', inicio: haceMin(60 * 29), fin: haceMin(60 * 27), fechaServicio: fechaLima(haceMin(60 * 29)), franja: '7:00-9:30' },
      { id: 'turno-demo-6', organizacionId: org.id, rutaId: 'ruta-mercado-v1', vehiculoId: 'veh-u12', conductorId: 'cond-1', estado: 'cerrado', inicio: haceMin(60 * 50), fin: haceMin(60 * 48), fechaServicio: fechaLima(haceMin(60 * 50)), franja: '9:00-11:30' },
    );
    const serie = (
      turnoId: string, fuente: Posicion['fuente'],
      puntos: [number, number, number, number][],
    ) => puntos.forEach(([minAtras, lat, lng, vel], i) => this.posiciones.push({
      id: `pos-${turnoId}-${i + 1}`, turnoId, lat, lng, velocidadKmh: vel, fuente,
      registradaEn: haceMin(minAtras), recibidaEn: haceMin(minAtras),
    }));
    // U-12 va del Mercado Central hacia Jr. Cusco; última posición hace 2 min
    // pero desviada ~300 m del trazado (simulado): al consultar operación se
    // ve la alerta fuera_de_ruta del U-12.
    serie('turno-demo-1', 'telefono', [
      [52, -12.0712, -75.2115, 0], [44, -12.0704, -75.2104, 12], [36, -12.0697, -75.2096, 14],
      [28, -12.0690, -75.2088, 10], [20, -12.0685, -75.2082, 0], [14, -12.0684, -75.2081, 0],
      [8, -12.0680, -75.2077, 9], [2, -12.0657, -75.2091, 11],
    ]);
    // U-07 sobre su ruta, pero su última señal fue hace 14 min (simulado):
    // al consultar operación se ve la alerta sin_senal del U-07.
    serie('turno-demo-2', 'rastreador', [
      [38, -12.0705, -75.1995, 0], [32, -12.0696, -75.1986, 15], [26, -12.0687, -75.1977, 13],
      [21, -12.0679, -75.1969, 0], [17, -12.0678, -75.1968, 0], [14, -12.0670, -75.1960, 14],
    ]);
    // Cerrado de ayer con una parada quieta de ~6 minutos (auditoría).
    serie('turno-demo-3', 'telefono', [
      [60 * 26, -12.0485, -75.2155, 0], [60 * 25.5, -12.0472, -75.2142, 16],
      [60 * 25, -12.0458, -75.2128, 0], [60 * 25 - 6, -12.0458, -75.2128, 0],
      [60 * 24.5, -12.0444, -75.2114, 15], [60 * 24, -12.0431, -75.2101, 0],
    ]);
    serie('turno-demo-4', 'telefono', [
      [300, -12.0585, -75.2085, 0], [260, -12.0571, -75.2071, 13],
      [220, -12.0558, -75.2058, 0], [180, -12.0531, -75.2031, 0],
    ]);
    // Cerrado de ayer en Centro-Este (rastreador) con parada quieta de 8 min.
    serie('turno-demo-5', 'rastreador', [
      [60 * 29, -12.0705, -75.1995, 0], [60 * 28.6, -12.0692, -75.1982, 15],
      [60 * 28.2, -12.0678, -75.1968, 0], [60 * 28.2 - 8, -12.0678, -75.1968, 0],
      [60 * 27.6, -12.0664, -75.1954, 14], [60 * 27.2, -12.0652, -75.1942, 0],
      [60 * 27, -12.0626, -75.1916, 0],
    ]);
    // Cerrado de anteayer en Zona Mercado con parada quieta de 5 min.
    serie('turno-demo-6', 'telefono', [
      [60 * 50, -12.0712, -75.2115, 0], [60 * 49.5, -12.0698, -75.2098, 13],
      [60 * 49, -12.0684, -75.2081, 0], [60 * 49 - 5, -12.0684, -75.2081, 0],
      [60 * 48.5, -12.0667, -75.2064, 12], [60 * 48.2, -12.0651, -75.2049, 0],
      [60 * 48, -12.0623, -75.2018, 0],
    ]);

    this.incidencias.push(
      { id: 'inc-demo-1', organizacionId: org.id, turnoId: 'turno-demo-1', zonaId: 'zona-mercado', reportadaPor: 'usr-conductor', tipo: 'contenedor_lleno', descripcion: 'Contenedor de Jr. Cusco lleno, se necesita apoyo (simulado).', estado: 'abierta', creadaEn: haceMin(40) },
      { id: 'inc-demo-2', organizacionId: org.id, turnoId: 'turno-demo-2', zonaId: 'zona-centro-este', reportadaPor: 'usr-vecino', tipo: 'basura_en_calle', descripcion: 'Bolsas acumuladas en la esquina de Jr. Ayacucho (simulado).', estado: 'en_revision', creadaEn: haceMin(95) },
      { id: 'inc-demo-3', organizacionId: org.id, turnoId: 'turno-demo-3', zonaId: 'zona-ronda-norte', reportadaPor: 'usr-conductor-3', tipo: 'vehiculo', descripcion: 'Falla menor de luces traseras (simulado).', estado: 'resuelta', creadaEn: haceMin(60 * 25), resueltaEn: haceMin(60 * 23), resolucion: 'Reparado en taller (simulado).' },
    );
    this.avisos.push(
      { id: 'aviso-demo-1', vecinoId: 'usr-vecino', turnoId: 'turno-demo-1', tipo: 'cercania', mensaje: 'El camión está cerca: llega en unos 4 minutos. Saca tu basura ahora. (simulado)', etaMinutos: 4, creadoEn: haceMin(10), leido: false },
      { id: 'aviso-demo-2', vecinoId: 'usr-vecino', turnoId: 'turno-demo-1', tipo: 'servicio', mensaje: 'Hoy la Zona Mercado se atiende en la franja 9:00-11:30. (simulado)', etaMinutos: 0, creadoEn: haceMin(25), leido: true },
    );
    // Estimaciones con error conocido (simulado): alimentan el panel IA.
    const estimacion = (
      n: number, minAtras: number, zona: string, minutos: number, errorMin: number,
      motor = 'mindspore', turnoId?: string,
    ): Estimacion => ({
      id: `est-demo-${n}`, turnoId, vecinoId: 'usr-vecino', zona,
      distanciaKm: Math.round(minutos * 0.18 * 1000) / 1000, velocidadKmh: 12,
      minutos, motor, creadaEn: haceMin(minAtras), errorMin,
    });
    this.estimaciones.push(
      estimacion(1, 8, 'mercado', 4.2, -1.2, 'mindspore', 'turno-demo-1'),
      estimacion(2, 18, 'mercado', 6.5, 1.4, 'mindspore', 'turno-demo-1'),
      estimacion(3, 32, 'mercado', 8.1, -2.1, 'mindspore', 'turno-demo-1'),
      estimacion(4, 47, 'mercado', 5.4, 0.8, 'mindspore', 'turno-demo-1'),
      estimacion(5, 63, 'mercado', 9.7, 3.6, 'respaldo', 'turno-demo-1'),
      estimacion(6, 85, 'mercado', 7.3, -0.6, 'mindspore', 'turno-demo-1'),
      estimacion(7, 12, 'centro-este', 5.9, 1.1, 'mindspore', 'turno-demo-2'),
      estimacion(8, 29, 'centro-este', 7.8, -1.8, 'mindspore', 'turno-demo-2'),
      estimacion(9, 55, 'centro-este', 4.6, 0.5, 'mindspore', 'turno-demo-2'),
      estimacion(10, 140, 'centro-norte', 6.2, -2.4, 'mindspore', 'turno-demo-4'),
      estimacion(11, 190, 'centro-norte', 8.4, 2.9, 'respaldo', 'turno-demo-4'),
      estimacion(12, 60 * 24, 'ronda-norte', 7.1, -1.5, 'mindspore', 'turno-demo-3'),
    );
    // Asignaciones: hoy publicadas (ya crearon su turno), mañana en borrador
    // y una periódica laborables publicada para Carlos Rojas (confirmación
    // pendiente, para verla como conductor en mis-asignaciones).
    this.asignaciones.push(
      { id: 'asig-demo-1', organizacionId: org.id, fecha: hoy, franja: '9:00-11:30', rutaId: 'ruta-mercado-v1', vehiculoId: 'veh-u12', conductorId: 'cond-1', estado: 'publicada', turnoId: 'turno-demo-1', creadaEn: haceMin(180), publicadaEn: haceMin(120), frecuencia: 'una_vez', fechaInicio: hoy, confirmacionConductor: 'confirmada', confirmadaEn: haceMin(110) },
      { id: 'asig-demo-2', organizacionId: org.id, fecha: hoy, franja: '7:00-9:30', rutaId: 'ruta-centro-este-v1', vehiculoId: 'veh-u07', conductorId: 'cond-2', estado: 'publicada', turnoId: 'turno-demo-2', creadaEn: haceMin(200), publicadaEn: haceMin(150), frecuencia: 'una_vez', fechaInicio: hoy, confirmacionConductor: 'confirmada', confirmadaEn: haceMin(140) },
      { id: 'asig-demo-3', organizacionId: org.id, fecha: manana, franja: '14:00-16:30', rutaId: 'ruta-ronda-norte-v1', vehiculoId: 'veh-u21', conductorId: 'cond-3', estado: 'borrador', creadaEn: haceMin(60), frecuencia: 'una_vez', fechaInicio: manana, confirmacionConductor: 'pendiente' },
      { id: 'asig-demo-4', organizacionId: org.id, fecha: manana, franja: '11:30-14:00', rutaId: 'ruta-centro-norte-v1', vehiculoId: 'veh-u03', conductorId: 'cond-4', estado: 'borrador', creadaEn: haceMin(45), frecuencia: 'una_vez', fechaInicio: manana, confirmacionConductor: 'pendiente' },
    );
    const finPeriodica = sumarDias(manana, 13);
    const fechasPeriodica = expandirFechas(
      { frecuencia: 'laborables', fechaInicio: manana, fechaFin: finPeriodica },
      hoy, this.configuraciones[0].diasServicio,
    );
    const turnosPeriodica = fechasPeriodica.map((fecha, i): Turno => ({
      id: `turno-demo-periodico-${i + 1}`, organizacionId: org.id,
      rutaId: 'ruta-ronda-norte-v1', vehiculoId: 'veh-u12', conductorId: 'cond-1',
      estado: 'programado', inicio: instanteLima(fecha, 14 * 60),
      fechaServicio: fecha, franja: '14:00-16:30',
      asignacionId: 'asig-demo-periodica', confirmacionConductor: 'pendiente',
    }));
    this.turnos.push(...turnosPeriodica);
    this.asignaciones.push({
      id: 'asig-demo-periodica', organizacionId: org.id, fecha: manana, franja: '14:00-16:30',
      rutaId: 'ruta-ronda-norte-v1', vehiculoId: 'veh-u12', conductorId: 'cond-1',
      estado: 'publicada', turnoId: turnosPeriodica[0]?.id,
      creadaEn: haceMin(90), publicadaEn: haceMin(80),
      frecuencia: 'laborables', fechaInicio: manana, fechaFin: finPeriodica,
      confirmacionConductor: 'pendiente',
    });
    this.notificaciones.push(
      { id: 'notif-demo-1', organizacionId: org.id, audiencia: 'operacion', titulo: 'Incidencia abierta en Zona Mercado', mensaje: 'Contenedor de Jr. Cusco lleno, se necesita apoyo (simulado).', tipo: 'incidencia', creadaEn: haceMin(40), leida: false },
      { id: 'notif-demo-2', organizacionId: org.id, audiencia: 'operacion', titulo: 'Aviso de cercanía enviado', mensaje: 'Se avisó a la vecina demo que el U-12 llega en unos 4 minutos (simulado).', tipo: 'aviso', creadaEn: haceMin(10), leida: false },
      { id: 'notif-demo-3', organizacionId: org.id, audiencia: 'operacion', titulo: 'Turno cerrado en Centro-Norte', mensaje: 'El U-03 cerró su turno de la franja 11:30-14:00 (simulado).', tipo: 'turno', creadaEn: haceMin(180), leida: true },
      { id: 'notif-demo-4', organizacionId: org.id, audiencia: 'operacion', titulo: 'Planificación de mañana en borrador', mensaje: 'Hay 2 asignaciones de mañana sin publicar (simulado).', tipo: 'planificacion', creadaEn: haceMin(45), leida: false },
      { id: 'notif-demo-5', organizacionId: org.id, usuarioId: 'usr-conductor', audiencia: 'usuario', titulo: 'Nueva asignación', mensaje: 'Tienes una nueva asignación en Ruta Ronda Norte (Ronda Norte), franja 14:00-16:30, días laborables. Confírmala en la app. (simulado)', tipo: 'planificacion', creadaEn: haceMin(80), leida: false },
    );
    this.publicaciones.push(
      { id: 'pub-demo-1', organizacionId: org.id, zonaId: 'zona-mercado', titulo: 'Horario de recojo Zona Mercado', mensaje: 'Saca tu basura antes de las 9:00 a. m.; el camión pasa entre 9:00 y 11:30. (simulado)', creadaEn: haceMin(240), autor: 'Sofía Planificación', autorId: 'usr-plan' },
      { id: 'pub-demo-2', organizacionId: org.id, zonaId: 'zona-centro-este', titulo: 'Punto de acopio temporal', mensaje: 'Esta semana el punto de acopio de Jr. Ayacucho atiende hasta las 6:00 p. m. (simulado)', creadaEn: haceMin(60 * 5), autor: 'Admin Demo', autorId: 'usr-admin' },
    );
  }
}
