import {
  BadRequestException, Body, ConflictException, Controller, Get, NotFoundException,
  Param, Post, Query, HttpCode } from '@nestjs/common';
import { CargaJwt } from '../auth/seguridad';
import { conflictoAsignacion } from '../comun/contratos';
import { CrearAsignacionDto } from '../comun/dtos';
import { esFechaValida, hoyLima, instanteLima, minutosLima, parseFranja } from '../comun/fechas';
import { Roles, UsuarioActual } from '../comun/guardias';
import { Almacen } from '../datos/almacen';
import { Asignacion, Turno } from '../datos/tipos';

/**
 * Asignación de rutas al conductor, flujo completo:
 * crear (borrador, 409 si conductor/vehículo ya están en esa fecha+franja,
 * contando asignaciones y turnos abiertos) -> publicar crea el turno real:
 * 'activo' si es hoy y la franja ya empezó, 'programado' si la franja es
 * futura (hoy más tarde o fecha futura). Publicar una fecha pasada: 409.
 * Republicar es idempotente: devuelve el mismo turnoId, no crea otro turno.
 */
@Controller('planificacion/asignaciones')
export class PlanificacionController {
  constructor(private almacen: Almacen) {}

  private enriquecer(a: Asignacion) {
    const ruta = this.almacen.rutas.find((r) => r.id === a.rutaId);
    const zona = this.almacen.zonas.find((z) => z.id === ruta?.zonaId);
    const vehiculo = this.almacen.vehiculos.find((v) => v.id === a.vehiculoId);
    const conductor = this.almacen.conductores.find((c) => c.id === a.conductorId);
    return {
      id: a.id, fecha: a.fecha, franja: a.franja,
      rutaId: a.rutaId, rutaNombre: ruta?.nombre ?? null, zonaNombre: zona?.nombre ?? null,
      vehiculoId: a.vehiculoId, vehiculoCodigo: vehiculo?.codigo ?? null,
      conductorId: a.conductorId, conductorNombre: conductor?.nombre ?? null,
      estado: a.estado, turnoId: a.turnoId ?? null,
    };
  }

  @Roles('admin', 'planificacion') @Get()
  listar(@Query('fecha') fecha?: string, @Query('estado') estado?: string) {
    return this.almacen.asignaciones
      .filter((a) => (!fecha || a.fecha === fecha) && (!estado || a.estado === estado))
      .sort((a, b) => `${a.fecha} ${a.franja}`.localeCompare(`${b.fecha} ${b.franja}`))
      .map((a) => this.enriquecer(a));
  }

  @Roles('admin', 'planificacion') @Post()
  crear(@Body() dto: CrearAsignacionDto, @UsuarioActual() actual: CargaJwt) {
    if (!esFechaValida(dto.fecha)) throw new BadRequestException('fecha debe ser una fecha real YYYY-MM-DD');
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
    const conflicto = conflictoAsignacion(
      { fecha: dto.fecha, franja: franja.texto, vehiculoId: dto.vehiculoId, conductorId: dto.conductorId },
      this.almacen.asignaciones, this.almacen.turnos, this.almacen.rutas, this.almacen.zonas,
    );
    if (conflicto) throw new ConflictException(conflicto);
    const asignacion: Asignacion = {
      id: this.almacen.id(), organizacionId: actual.organizacionId,
      fecha: dto.fecha, franja: franja.texto, rutaId: dto.rutaId,
      vehiculoId: dto.vehiculoId, conductorId: dto.conductorId,
      estado: 'borrador', creadaEn: new Date().toISOString(),
    };
    this.almacen.asignaciones.push(asignacion);
    return this.enriquecer(asignacion);
  }

  @Roles('admin', 'planificacion') @HttpCode(200) @Post(':id/publicar')
  publicar(@Param('id') id: string) {
    const asignacion = this.almacen.asignaciones.find((a) => a.id === id);
    if (!asignacion) throw new NotFoundException('Asignación no encontrada');
    if (asignacion.estado === 'publicada' && asignacion.turnoId) {
      const turno = this.almacen.turnos.find((t) => t.id === asignacion.turnoId);
      return { ...this.enriquecer(asignacion), turno: turno ?? null };
    }
    const hoy = hoyLima();
    if (asignacion.fecha < hoy) {
      throw new ConflictException(`No se puede publicar una asignación de fecha pasada (${asignacion.fecha})`);
    }
    const franja = parseFranja(asignacion.franja)!;
    const esHoy = asignacion.fecha === hoy;
    const franjaYaEmpezo = esHoy && minutosLima() >= franja.inicioMin;
    const estadoTurno: Turno['estado'] = franjaYaEmpezo ? 'activo' : 'programado';
    if (estadoTurno === 'activo') {
      const vehiculo = this.almacen.vehiculos.find((v) => v.id === asignacion.vehiculoId);
      const conductor = this.almacen.conductores.find((c) => c.id === asignacion.conductorId);
      if (this.almacen.turnos.some((t) => t.vehiculoId === asignacion.vehiculoId
        && (t.estado === 'activo' || t.estado === 'pausado'))) {
        throw new ConflictException(`El vehículo ${vehiculo?.codigo ?? ''} ya tiene un turno abierto`);
      }
      if (this.almacen.turnos.some((t) => t.conductorId === asignacion.conductorId
        && (t.estado === 'activo' || t.estado === 'pausado'))) {
        throw new ConflictException(`El conductor ${conductor?.nombre ?? ''} ya tiene un turno abierto`);
      }
    }
    const turno: Turno = {
      id: this.almacen.id(), organizacionId: asignacion.organizacionId,
      rutaId: asignacion.rutaId, vehiculoId: asignacion.vehiculoId,
      conductorId: asignacion.conductorId, estado: estadoTurno,
      inicio: estadoTurno === 'activo'
        ? new Date().toISOString()
        : instanteLima(asignacion.fecha, franja.inicioMin),
      fechaServicio: asignacion.fecha, franja: asignacion.franja, asignacionId: asignacion.id,
    };
    this.almacen.turnos.push(turno);
    asignacion.estado = 'publicada';
    asignacion.turnoId = turno.id;
    asignacion.publicadaEn = new Date().toISOString();
    const enriquecida = this.enriquecer(asignacion);
    this.almacen.notificar({
      titulo: 'Asignación publicada',
      mensaje: `${enriquecida.vehiculoCodigo} con ${enriquecida.conductorNombre} en ${enriquecida.rutaNombre} (${asignacion.fecha}, ${asignacion.franja}): turno ${estadoTurno}.`,
      tipo: 'planificacion', organizacionId: asignacion.organizacionId,
    });
    return { ...enriquecida, turno };
  }
}
