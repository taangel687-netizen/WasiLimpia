import { Injectable } from '@nestjs/common';
import { metricasPanelIa } from '../comun/contratos';
import { fechaLima, horaLima, hoyLima } from '../comun/fechas';
import { detectarParadas, distanciaKm, distanciaRecorridaKm } from '../comun/geo';
import { Almacen } from '../datos/almacen';
import { trazadoDe } from '../comun/rutas';
import { Posicion, Turno } from '../datos/tipos';
import { EtaService } from '../eta/eta.service';
import { AlertasService } from '../alertas/alertas.service';
import { PlanificacionService } from '../planificacion/planificacion.service';

const redondear2 = (n: number) => Math.round(n * 100) / 100;

/** Contexto enriquecido de un turno + ETA a la siguiente parada pendiente. */
@Injectable()
export class OperacionService {
  private cacheEta = new Map<string, { clave: string; expira: number; etaMinutos: number | null; motorEta: string | null }>();

  constructor(
    private almacen: Almacen, private eta: EtaService,
    private alertas: AlertasService, private planificacion: PlanificacionService,
  ) {}

  contexto(turno: Turno) {
    const ruta = this.almacen.rutas.find((r) => r.id === turno.rutaId);
    const zona = this.almacen.zonas.find((z) => z.id === ruta?.zonaId);
    const vehiculo = this.almacen.vehiculos.find((v) => v.id === turno.vehiculoId);
    const conductor = this.almacen.conductores.find((c) => c.id === turno.conductorId);
    const posiciones = this.posicionesDe(turno.id);
    return { ruta, zona, vehiculo, conductor, posiciones, ultima: posiciones[posiciones.length - 1] };
  }

  posicionesDe(turnoId: string): Posicion[] {
    return this.almacen.posiciones
      .filter((p) => p.turnoId === turnoId)
      .sort((a, b) => a.registradaEn.localeCompare(b.registradaEn));
  }

  /**
   * ETA (minutos) a la primera parada de la ruta aún no visitada, calculado
   * con el servicio ETA (o su respaldo local, el motor lo dice). Sin posición,
   * turno programado/cerrado o ruta completa: null. Cache 30 s por posición.
   */
  async etaTurno(turno: Turno): Promise<{ etaMinutos: number | null; motorEta: string | null }> {
    const { ruta, zona, posiciones, ultima } = this.contexto(turno);
    if (!ultima || !ruta || turno.estado === 'programado' || turno.estado === 'cerrado') {
      return { etaMinutos: null, motorEta: null };
    }
    const destino = [...ruta.paradas]
      .sort((a, b) => a.orden - b.orden)
      .find((parada) => !posiciones.some((p) => distanciaKm(p, parada) <= 0.08));
    if (!destino) return { etaMinutos: null, motorEta: null };
    const clave = `${turno.id}:${ultima.id}:${destino.id}`;
    const enCache = this.cacheEta.get(turno.id);
    if (enCache && enCache.clave === clave && enCache.expira > Date.now()) {
      return { etaMinutos: enCache.etaMinutos, motorEta: enCache.motorEta };
    }
    const respuesta = await this.eta.estimar({
      distancia_km: redondear2(distanciaKm(ultima, destino)) || 0.01,
      velocidad_kmh: Math.max(ultima.velocidadKmh, 8),
      hora: horaLima(),
      zona: zona?.slug,
      paradas_restantes: 0,
    });
    const resultado = { etaMinutos: respuesta.minutos, motorEta: respuesta.motor };
    this.cacheEta.set(turno.id, { clave, expira: Date.now() + 30_000, ...resultado });
    return resultado;
  }

  /** GET /operacion/resumen: evalúa alertas y recordatorios antes de responder. */
  async resumen() {
    const alertasActivas = this.alertas.activas();
    this.planificacion.revisarRecordatorios();
    const hoy = hoyLima();
    const abiertos = this.almacen.turnos.filter(
      (t) => t.estado === 'activo' || t.estado === 'pausado'
        || (t.estado === 'programado' && t.fechaServicio === hoy),
    );
    const turnos = await Promise.all(abiertos.map(async (turno) => {
      const { ruta, zona, vehiculo, conductor, ultima } = this.contexto(turno);
      const { etaMinutos, motorEta } = await this.etaTurno(turno);
      const asignacion = this.almacen.asignaciones.find((a) => a.id === turno.asignacionId);
      return {
        turnoId: turno.id,
        asignacionId: turno.asignacionId ?? null,
        confirmacionConductor: turno.confirmacionConductor
          ?? asignacion?.confirmacionConductor ?? null,
        estado: turno.estado,
        vehiculoCodigo: vehiculo?.codigo ?? null,
        conductorNombre: conductor?.nombre ?? null,
        rutaNombre: ruta?.nombre ?? null,
        zonaNombre: zona?.nombre ?? null,
        franja: turno.franja ?? zona?.franja ?? null,
        fuenteGps: ultima?.fuente ?? null,
        ultimaPosicion: ultima
          ? { lat: ultima.lat, lng: ultima.lng, velocidadKmh: ultima.velocidadKmh, registradaEn: ultima.registradaEn }
          : null,
        etaMinutos,
        motorEta,
        rutaTrazado: ruta ? trazadoDe(ruta) : [],
      };
    }));
    return {
      generadoEn: new Date().toISOString(),
      conteos: {
        turnosActivos: this.almacen.turnos.filter((t) => t.estado === 'activo').length,
        incidenciasAbiertas: this.almacen.incidencias.filter((i) => i.estado !== 'resuelta').length,
        avisosHoy: this.almacen.avisos.filter((a) => fechaLima(a.creadoEn) === hoy).length,
        alertasActivas: alertasActivas.length,
      },
      alertasActivas,
      turnos,
    };
  }

  /** Resumen de auditoría básico de un turno (historial y expediente). */
  auditoriaBasica(turno: Turno) {
    const posiciones = this.posicionesDe(turno.id);
    const paradas = detectarParadas(posiciones);
    const inicio = turno.inicio;
    const fin = turno.fin ?? posiciones[posiciones.length - 1]?.registradaEn ?? new Date().toISOString();
    return {
      duracionMin: Math.max(0, Math.round((Date.parse(fin) - Date.parse(inicio)) / 60000)),
      distanciaKm: redondear2(distanciaRecorridaKm(posiciones)),
      paradasDetectadas: paradas.length,
      tiempoQuietoMin: Math.round(paradas.reduce((s, p) => s + p.duracionS, 0) / 60),
      incidencias: this.almacen.incidencias.filter((i) => i.turnoId === turno.id).length,
      muestrasGps: posiciones.length,
      paradas,
      posiciones,
    };
  }

  /** GET /historial/turnos con filtros; forma exacta por turno. */
  historial(filtros: {
    fecha?: string; zonaId?: string; rutaId?: string;
    vehiculoId?: string; conductorId?: string; estado?: string;
  }) {
    return this.almacen.turnos
      .filter((turno) => {
        const { ruta, zona } = this.contexto(turno);
        if (filtros.fecha && turno.fechaServicio !== filtros.fecha) return false;
        if (filtros.zonaId && zona?.id !== filtros.zonaId) return false;
        if (filtros.rutaId && turno.rutaId !== filtros.rutaId) return false;
        if (filtros.vehiculoId && turno.vehiculoId !== filtros.vehiculoId) return false;
        if (filtros.conductorId && turno.conductorId !== filtros.conductorId) return false;
        if (filtros.estado && turno.estado !== filtros.estado) return false;
        return true;
      })
      .sort((a, b) => b.inicio.localeCompare(a.inicio))
      .map((turno) => {
        const { ruta, zona, vehiculo, conductor } = this.contexto(turno);
        const auditoria = this.auditoriaBasica(turno);
        return {
          turnoId: turno.id,
          fechaServicio: turno.fechaServicio,
          estado: turno.estado,
          vehiculoId: turno.vehiculoId,
          vehiculoCodigo: vehiculo?.codigo ?? null,
          conductorId: turno.conductorId,
          conductorNombre: conductor?.nombre ?? null,
          rutaId: turno.rutaId,
          rutaNombre: ruta?.nombre ?? null,
          zonaId: zona?.id ?? null,
          zonaNombre: zona?.nombre ?? null,
          inicio: turno.inicio,
          fin: turno.fin ?? null,
          duracionMin: auditoria.duracionMin,
          distanciaKm: auditoria.distanciaKm,
          paradasDetectadas: auditoria.paradasDetectadas,
          tiempoQuietoMin: auditoria.tiempoQuietoMin,
          incidencias: auditoria.incidencias,
          rutaTrazado: ruta ? trazadoDe(ruta) : [],
        };
      });
  }

  /** GET /panel-ia/resumen desde las estimaciones y turnos reales del almacén. */
  async panelIa() {
    const hoy = hoyLima();
    const metricas = metricasPanelIa(this.almacen.estimaciones, hoy);
    const abiertos = this.almacen.turnos.filter((t) => t.estado === 'activo' || t.estado === 'pausado');
    const porZona = await Promise.all(abiertos.map(async (turno) => {
      const { zona, vehiculo } = this.contexto(turno);
      const { etaMinutos } = await this.etaTurno(turno);
      return { zona: zona?.nombre ?? null, vehiculoCodigo: vehiculo?.codigo ?? null, etaMinutos };
    }));
    const historial = [...this.almacen.estimaciones]
      .sort((a, b) => b.creadaEn.localeCompare(a.creadaEn))
      .slice(0, 20)
      .map((e) => ({
        ...e,
        zonaNombre: this.almacen.zonas.find((z) => z.slug === e.zona)?.nombre ?? e.zona,
      }));
    return {
      motor: metricas.motor,
      errorPromedioMin: metricas.errorPromedioMin,
      precisionZonaMercado: metricas.precisionZonaMercado,
      estimacionesHoy: metricas.estimacionesHoy,
      porZona,
      historial,
      datosEntrenamiento: 'simulados' as const,
    };
  }
}
