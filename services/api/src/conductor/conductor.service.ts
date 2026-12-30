import {
  ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { hoyLima, sumarDias } from '../comun/fechas';
import { ConfiguracionService } from '../configuracion/configuracion.service';
import { Almacen } from '../datos/almacen';
import { ConfirmacionConductor, Conductor, Turno } from '../datos/tipos';
import { PlanificacionService } from '../planificacion/planificacion.service';
import { fechasDeAsignacion } from '../planificacion/recurrencia';

/**
 * Vista del conductor: sus asignaciones publicadas de hoy y los próximos
 * 14 días, confirmación/rechazo de la asignación e inicio de su turno
 * programado. Todo exige ser el conductor dueño.
 */
@Injectable()
export class ConductorService {
  constructor(
    private almacen: Almacen,
    private configuracion: ConfiguracionService,
    private planificacion: PlanificacionService,
  ) {}

  /** Conductor vinculado al usuario del token; 404 si no tiene ficha. */
  conductorDe(usuarioId: string): Conductor {
    const conductor = this.almacen.conductores.find((c) => c.usuarioId === usuarioId);
    if (!conductor) {
      throw new NotFoundException('Tu usuario no está vinculado a un conductor');
    }
    return conductor;
  }

  misAsignaciones(usuarioId: string) {
    const conductor = this.conductorDe(usuarioId);
    this.planificacion.revisarRecordatorios();
    const hoy = hoyLima();
    const hasta = sumarDias(hoy, 14);
    const diasServicio = this.configuracion.obtener().diasServicio;
    const items = [];
    for (const asignacion of this.almacen.asignaciones) {
      if (asignacion.conductorId !== conductor.id || asignacion.estado !== 'publicada') continue;
      const enriquecida = this.planificacion.enriquecer(asignacion);
      const ruta = this.almacen.rutas.find((r) => r.id === asignacion.rutaId);
      const paradas = [...(ruta?.paradas ?? [])]
        .sort((a, b) => a.orden - b.orden)
        .map((p) => ({ id: p.id, nombre: p.nombre, orden: p.orden, lat: p.lat, lng: p.lng }));
      for (const fecha of fechasDeAsignacion(asignacion, hoy, diasServicio)) {
        if (fecha < hoy || fecha > hasta) continue;
        const turno = this.almacen.turnos.find(
          (t) => t.asignacionId === asignacion.id && t.fechaServicio === fecha,
        ) ?? (asignacion.turnoId && fecha === enriquecida.fechaInicio
          ? this.almacen.turnos.find((t) => t.id === asignacion.turnoId)
          : undefined);
        items.push({
          asignacionId: asignacion.id,
          fecha,
          franja: asignacion.franja,
          frecuencia: enriquecida.frecuencia,
          diasSemana: enriquecida.diasSemana,
          fechaInicio: enriquecida.fechaInicio,
          fechaFin: enriquecida.fechaFin,
          rutaId: asignacion.rutaId,
          rutaNombre: enriquecida.rutaNombre,
          zonaId: enriquecida.zonaId,
          zonaNombre: enriquecida.zonaNombre,
          vehiculoId: asignacion.vehiculoId,
          vehiculoCodigo: enriquecida.vehiculoCodigo,
          paradas,
          confirmacionConductor: enriquecida.confirmacionConductor,
          confirmadaEn: enriquecida.confirmadaEn,
          turnoId: turno?.id ?? null,
          estadoTurno: turno?.estado ?? null,
        });
      }
    }
    return items.sort((a, b) => `${a.fecha} ${a.franja}`.localeCompare(`${b.fecha} ${b.franja}`));
  }

  confirmar(usuarioId: string, asignacionId: string) {
    return this.decidir(usuarioId, asignacionId, 'confirmada');
  }

  rechazar(usuarioId: string, asignacionId: string) {
    return this.decidir(usuarioId, asignacionId, 'rechazada');
  }

  private decidir(usuarioId: string, asignacionId: string, decision: ConfirmacionConductor) {
    const conductor = this.conductorDe(usuarioId);
    const asignacion = this.almacen.asignaciones.find((a) => a.id === asignacionId);
    if (!asignacion) throw new NotFoundException('Asignación no encontrada');
    if (asignacion.conductorId !== conductor.id) {
      throw new ForbiddenException('Esta asignación es de otro conductor');
    }
    asignacion.confirmacionConductor = decision;
    asignacion.confirmadaEn = new Date().toISOString();
    for (const turno of this.almacen.turnos) {
      if (turno.asignacionId === asignacion.id) turno.confirmacionConductor = decision;
    }
    const enriquecida = this.planificacion.enriquecer(asignacion);
    this.almacen.notificar({
      titulo: decision === 'confirmada'
        ? 'Conductor confirmó su asignación' : 'Conductor rechazó su asignación',
      mensaje: `${conductor.nombre} ${decision === 'confirmada' ? 'confirmó' : 'rechazó'} `
        + `${enriquecida.rutaNombre} (${asignacion.franja}, desde el ${enriquecida.fechaInicio}).`,
      tipo: 'planificacion', organizacionId: asignacion.organizacionId,
    });
    return enriquecida;
  }

  /** Pasa su turno programado a activo (hoy o fecha pasada sin cerrar). */
  iniciarTurno(usuarioId: string, turnoId: string): Turno {
    const conductor = this.conductorDe(usuarioId);
    const turno = this.almacen.turnos.find((t) => t.id === turnoId);
    if (!turno) throw new NotFoundException('Turno no encontrado');
    if (turno.conductorId !== conductor.id) {
      throw new ForbiddenException('Este turno es de otro conductor');
    }
    if (turno.estado !== 'programado') {
      throw new ConflictException(`Solo se inicia un turno programado; este está ${turno.estado}`);
    }
    if (turno.fechaServicio > hoyLima()) {
      throw new ConflictException(
        `Este turno es del ${turno.fechaServicio}; aún no se puede iniciar`,
      );
    }
    if (this.almacen.turnos.some((t) => t.id !== turno.id
      && (t.vehiculoId === turno.vehiculoId || t.conductorId === turno.conductorId)
      && (t.estado === 'activo' || t.estado === 'pausado'))) {
      throw new ConflictException('Ya hay un turno abierto para este vehículo o conductor');
    }
    turno.estado = 'activo';
    turno.inicio = new Date().toISOString();
    return turno;
  }
}
