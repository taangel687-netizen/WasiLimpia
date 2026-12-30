import {
  BadRequestException, ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import { conflictoAsignacion } from '../comun/contratos';
import { CrearAsignacionDto } from '../comun/dtos';
import { esFechaValida, hoyLima, instanteLima, minutosLima, parseFranja } from '../comun/fechas';
import { ConfiguracionService } from '../configuracion/configuracion.service';
import { Almacen } from '../datos/almacen';
import { Asignacion, Turno } from '../datos/tipos';
import { expandirFechas, fechasDeAsignacion } from './recurrencia';

export interface ConflictoFecha { fecha: string; motivo: string; }
export interface TurnoGenerado {
  fecha: string; turnoId: string; estado: Turno['estado']; yaExistia: boolean;
}

/**
 * Asignación de rutas al conductor, una vez o periódica:
 * crear (borrador; una_vez choca con 409, la periódica devuelve los
 * conflictos por fecha sin frenar) -> publicar genera los turnos de cada
 * fecha que calce y no choque (activo si es hoy y la franja ya empezó,
 * programado si es futura), avisa a operación y al conductor («Nueva
 * asignación») y devuelve turnosGenerados + conflictos por fecha.
 * Republicar no duplica: misma asignación+fecha reusa su turno y solo
 * completa fechas nuevas (p. ej. al correrse el horizonte de 30 días).
 */
@Injectable()
export class PlanificacionService {
  constructor(private almacen: Almacen, private configuracion: ConfiguracionService) {}

  enriquecer(a: Asignacion) {
    const ruta = this.almacen.rutas.find((r) => r.id === a.rutaId);
    const zona = this.almacen.zonas.find((z) => z.id === ruta?.zonaId);
    const vehiculo = this.almacen.vehiculos.find((v) => v.id === a.vehiculoId);
    const conductor = this.almacen.conductores.find((c) => c.id === a.conductorId);
    return {
      id: a.id, fecha: a.fecha, franja: a.franja,
      frecuencia: a.frecuencia ?? 'una_vez',
      diasSemana: a.diasSemana ?? null,
      fechaInicio: a.fechaInicio ?? a.fecha,
      fechaFin: a.fechaFin ?? null,
      confirmacionConductor: a.confirmacionConductor ?? 'pendiente',
      confirmadaEn: a.confirmadaEn ?? null,
      rutaId: a.rutaId, rutaNombre: ruta?.nombre ?? null,
      zonaId: zona?.id ?? null, zonaNombre: zona?.nombre ?? null,
      vehiculoId: a.vehiculoId, vehiculoCodigo: vehiculo?.codigo ?? null,
      conductorId: a.conductorId, conductorNombre: conductor?.nombre ?? null,
      estado: a.estado, turnoId: a.turnoId ?? null,
    };
  }

  listar(fecha?: string, estado?: string) {
    return this.almacen.asignaciones
      .filter((a) => (!fecha || fechasDeAsignacion(a).includes(fecha))
        && (!estado || a.estado === estado))
      .sort((a, b) => `${a.fecha} ${a.franja}`.localeCompare(`${b.fecha} ${b.franja}`))
      .map((a) => this.enriquecer(a));
  }

  crear(dto: CrearAsignacionDto, organizacionId: string) {
    const fechaInicio = dto.fechaInicio ?? dto.fecha;
    if (!fechaInicio) {
      throw new BadRequestException('fechaInicio (o fecha) es obligatoria, en formato YYYY-MM-DD');
    }
    if (!esFechaValida(fechaInicio)) {
      throw new BadRequestException('fechaInicio debe ser una fecha real YYYY-MM-DD');
    }
    const frecuencia = dto.frecuencia ?? 'una_vez';
    let diasSemana: number[] | undefined;
    if (frecuencia === 'semanal') {
      if (!dto.diasSemana?.length) {
        throw new BadRequestException('diasSemana es obligatorio en frecuencia semanal (1=lunes a 7=domingo)');
      }
      if (dto.diasSemana.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
        throw new BadRequestException('diasSemana solo acepta días enteros del 1 (lunes) al 7 (domingo)');
      }
      diasSemana = [...new Set(dto.diasSemana)].sort((x, y) => x - y);
    }
    let fechaFin: string | undefined;
    if (frecuencia !== 'una_vez' && dto.fechaFin) {
      if (!esFechaValida(dto.fechaFin)) {
        throw new BadRequestException('fechaFin debe ser una fecha real YYYY-MM-DD');
      }
      if (dto.fechaFin < fechaInicio) {
        throw new BadRequestException('fechaFin no puede ser anterior a fechaInicio');
      }
      const dias = (Date.parse(dto.fechaFin) - Date.parse(fechaInicio)) / 86_400_000;
      if (dias > 366) {
        throw new BadRequestException('El rango de la asignación periódica no puede pasar de 366 días');
      }
      fechaFin = dto.fechaFin;
    }
    const franja = parseFranja(dto.franja);
    if (!franja) throw new BadRequestException('franja debe ser como 9:00-11:30, con fin mayor que inicio');
    const ruta = this.almacen.rutas.find((r) => r.id === dto.rutaId);
    if (!ruta) throw new BadRequestException('Ruta no encontrada');
    if (ruta.estado !== 'publicada') {
      throw new BadRequestException(`La ruta "${ruta.nombre}" está en ${ruta.estado}; solo se asignan rutas publicadas`);
    }
    const vehiculo = this.almacen.vehiculos.find((v) => v.id === dto.vehiculoId);
    if (!vehiculo) throw new BadRequestException('Vehículo no encontrado');
    if (!vehiculo.activo) throw new ConflictException(`El vehículo ${vehiculo.codigo} está desactivado`);
    const conductor = this.almacen.conductores.find((c) => c.id === dto.conductorId);
    if (!conductor) throw new BadRequestException('Conductor no encontrado');
    if (!conductor.activo) throw new ConflictException(`El conductor ${conductor.nombre} está desactivado`);

    const fechas = expandirFechas(
      { frecuencia, fechaInicio, fechaFin, diasSemana },
      hoyLima(),
      this.configuracion.obtener().diasServicio,
    );
    const conflictos = this.conflictosEnFechas(fechas, franja.texto, dto.vehiculoId, dto.conductorId);
    if (frecuencia === 'una_vez' && conflictos.length) {
      throw new ConflictException(conflictos[0].motivo);
    }
    const asignacion: Asignacion = {
      id: this.almacen.id(), organizacionId,
      fecha: fechaInicio, franja: franja.texto, rutaId: dto.rutaId,
      vehiculoId: dto.vehiculoId, conductorId: dto.conductorId,
      estado: 'borrador', creadaEn: new Date().toISOString(),
      frecuencia, diasSemana, fechaInicio, fechaFin,
      confirmacionConductor: 'pendiente',
    };
    this.almacen.asignaciones.push(asignacion);
    return { ...this.enriquecer(asignacion), conflictos };
  }

  publicar(id: string) {
    const asignacion = this.almacen.asignaciones.find((a) => a.id === id);
    if (!asignacion) throw new NotFoundException('Asignación no encontrada');
    const hoy = hoyLima();
    const frecuencia = asignacion.frecuencia ?? 'una_vez';
    if (frecuencia === 'una_vez' && asignacion.estado === 'publicada' && asignacion.turnoId) {
      const turno = this.almacen.turnos.find((t) => t.id === asignacion.turnoId);
      return {
        ...this.enriquecer(asignacion),
        turno: turno ?? null,
        turnosGenerados: turno
          ? [{ fecha: turno.fechaServicio, turnoId: turno.id, estado: turno.estado, yaExistia: true }]
          : [],
        conflictos: [] as ConflictoFecha[],
      };
    }
    if (frecuencia === 'una_vez' && asignacion.fecha < hoy) {
      throw new ConflictException(`No se puede publicar una asignación de fecha pasada (${asignacion.fecha})`);
    }
    const primeraPublicacion = asignacion.estado !== 'publicada';
    const franja = parseFranja(asignacion.franja)!;
    const fechas = fechasDeAsignacion(
      asignacion, hoy, this.configuracion.obtener().diasServicio,
    );
    const turnosGenerados: TurnoGenerado[] = [];
    const conflictos: ConflictoFecha[] = [];
    for (const fecha of fechas) {
      if (fecha < hoy) {
        conflictos.push({ fecha, motivo: 'Fecha pasada: no se genera turno' });
        continue;
      }
      const existente = this.almacen.turnos.find(
        (t) => t.asignacionId === asignacion.id && t.fechaServicio === fecha,
      );
      if (existente) {
        turnosGenerados.push({
          fecha, turnoId: existente.id, estado: existente.estado, yaExistia: true,
        });
        continue;
      }
      const conflicto = conflictoAsignacion(
        { fecha, franja: asignacion.franja, vehiculoId: asignacion.vehiculoId, conductorId: asignacion.conductorId },
        this.almacen.asignaciones, this.almacen.turnos,
        this.almacen.rutas, this.almacen.zonas, asignacion.id,
        this.configuracion.obtener().diasServicio,
      );
      if (conflicto) {
        conflictos.push({ fecha, motivo: conflicto });
        continue;
      }
      const estadoTurno: Turno['estado'] = fecha === hoy && minutosLima() >= franja.inicioMin
        ? 'activo' : 'programado';
      if (estadoTurno === 'activo') {
        const abierto = this.turnoAbiertoEnConflicto(asignacion);
        if (abierto) {
          conflictos.push({ fecha, motivo: abierto });
          continue;
        }
      }
      const turno: Turno = {
        id: this.almacen.id(), organizacionId: asignacion.organizacionId,
        rutaId: asignacion.rutaId, vehiculoId: asignacion.vehiculoId,
        conductorId: asignacion.conductorId, estado: estadoTurno,
        inicio: estadoTurno === 'activo'
          ? new Date().toISOString()
          : instanteLima(fecha, franja.inicioMin),
        fechaServicio: fecha, franja: asignacion.franja, asignacionId: asignacion.id,
        confirmacionConductor: asignacion.confirmacionConductor ?? 'pendiente',
      };
      this.almacen.turnos.push(turno);
      turnosGenerados.push({ fecha, turnoId: turno.id, estado: estadoTurno, yaExistia: false });
    }
    if (!turnosGenerados.length) {
      const primero = conflictos[0]?.motivo ?? 'ninguna fecha calza con la frecuencia y los días de servicio';
      const resto = conflictos.length > 1 ? ` (y ${conflictos.length - 1} fechas más sin turno)` : '';
      throw new ConflictException(`No se pudo generar ningún turno: ${primero}${resto}`);
    }
    asignacion.estado = 'publicada';
    asignacion.publicadaEn ??= new Date().toISOString();
    asignacion.turnoId = (turnosGenerados.find((t) => t.fecha >= hoy) ?? turnosGenerados[0]).turnoId;
    const enriquecida = this.enriquecer(asignacion);
    if (primeraPublicacion) {
      this.almacen.notificar({
        titulo: 'Asignación publicada',
        mensaje: `${enriquecida.vehiculoCodigo} con ${enriquecida.conductorNombre} en `
          + `${enriquecida.rutaNombre} (${asignacion.franja}, ${frecuencia}): `
          + `${turnosGenerados.length} turno(s) generado(s).`,
        tipo: 'planificacion', organizacionId: asignacion.organizacionId,
      });
      const conductor = this.almacen.conductores.find((c) => c.id === asignacion.conductorId);
      if (conductor?.usuarioId) {
        this.almacen.notificar({
          titulo: 'Nueva asignación',
          mensaje: `Tienes una nueva asignación en ${enriquecida.rutaNombre} `
            + `(${enriquecida.zonaNombre}), franja ${asignacion.franja}, `
            + `desde el ${enriquecida.fechaInicio}. Confírmala en la app.`,
          tipo: 'planificacion', usuarioId: conductor.usuarioId,
          organizacionId: asignacion.organizacionId,
        });
      }
    }
    const turno = this.almacen.turnos.find((t) => t.id === asignacion.turnoId) ?? null;
    return { ...enriquecida, turno, turnosGenerados, conflictos };
  }

  /**
   * Recordatorio al conductor: si hoy tiene asignación publicada y faltan
   * recordatorioConductorMin o menos para su franja (y aún no empieza),
   * crea la notificación una sola vez por fecha. Se revisa al consultar
   * mis-asignaciones y el resumen de operación. Devuelve cuántos envió.
   */
  revisarRecordatorios(ahora = new Date()): number {
    const config = this.configuracion.obtener();
    const hoy = hoyLima(ahora);
    const minutosAhora = minutosLima(ahora);
    let enviados = 0;
    for (const asignacion of this.almacen.asignaciones) {
      if (asignacion.estado !== 'publicada') continue;
      if (asignacion.confirmacionConductor === 'rechazada') continue;
      if (asignacion.ultimoRecordatorioFecha === hoy) continue;
      if (!fechasDeAsignacion(asignacion, hoy, config.diasServicio).includes(hoy)) continue;
      const franja = parseFranja(asignacion.franja);
      if (!franja) continue;
      const faltanMin = franja.inicioMin - minutosAhora;
      if (faltanMin < 0 || faltanMin > config.recordatorioConductorMin) continue;
      const conductor = this.almacen.conductores.find((c) => c.id === asignacion.conductorId);
      if (!conductor?.usuarioId) continue;
      const enriquecida = this.enriquecer(asignacion);
      this.almacen.notificar({
        titulo: 'Recordatorio de turno',
        mensaje: `Tu turno de hoy en ${enriquecida.rutaNombre} empieza a las `
          + `${asignacion.franja.split('-')[0]} (franja ${asignacion.franja}) `
          + `con el ${enriquecida.vehiculoCodigo}.`,
        tipo: 'planificacion', usuarioId: conductor.usuarioId,
        organizacionId: asignacion.organizacionId,
      });
      asignacion.ultimoRecordatorioFecha = hoy;
      enviados += 1;
    }
    return enviados;
  }

  private conflictosEnFechas(
    fechas: string[], franja: string, vehiculoId: string, conductorId: string,
  ): ConflictoFecha[] {
    const conflictos: ConflictoFecha[] = [];
    for (const fecha of fechas) {
      const motivo = conflictoAsignacion(
        { fecha, franja, vehiculoId, conductorId },
        this.almacen.asignaciones, this.almacen.turnos,
        this.almacen.rutas, this.almacen.zonas, undefined,
        this.configuracion.obtener().diasServicio,
      );
      if (motivo) conflictos.push({ fecha, motivo });
    }
    return conflictos;
  }

  /** Motivo si vehículo/conductor ya tienen un turno abierto (para activar hoy). */
  private turnoAbiertoEnConflicto(asignacion: Asignacion): string | null {
    const vehiculo = this.almacen.vehiculos.find((v) => v.id === asignacion.vehiculoId);
    const conductor = this.almacen.conductores.find((c) => c.id === asignacion.conductorId);
    if (this.almacen.turnos.some((t) => t.vehiculoId === asignacion.vehiculoId
      && (t.estado === 'activo' || t.estado === 'pausado'))) {
      return `El vehículo ${vehiculo?.codigo ?? ''} ya tiene un turno abierto`;
    }
    if (this.almacen.turnos.some((t) => t.conductorId === asignacion.conductorId
      && (t.estado === 'activo' || t.estado === 'pausado'))) {
      return `El conductor ${conductor?.nombre ?? ''} ya tiene un turno abierto`;
    }
    return null;
  }
}
