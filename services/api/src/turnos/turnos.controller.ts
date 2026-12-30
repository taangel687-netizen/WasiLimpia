import {
  BadRequestException, Body, ConflictException, Controller, Get, NotFoundException, Param, Post, HttpCode } from '@nestjs/common';
import { IniciarTurnoDto } from '../comun/dtos';
import { Roles, UsuarioActual } from '../comun/guardias';
import { Almacen } from '../datos/almacen';
import { CargaJwt } from '../auth/seguridad';
import { Turno } from '../datos/tipos';
import { fechaLima } from '../comun/fechas';
import { AlertasService } from '../alertas/alertas.service';

@Controller('turnos')
export class TurnosController {
  constructor(private almacen: Almacen, private alertas: AlertasService) {}

  @Get() listar() { return this.almacen.turnos; }
  @Get(':id')
  obtener(@Param('id') id: string): Turno {
    const turno = this.almacen.turnos.find((t) => t.id === id);
    if (!turno) throw new NotFoundException('Turno no encontrado');
    return turno;
  }

  @Roles('admin', 'planificacion', 'conductor') @Post()
  iniciar(@Body() dto: IniciarTurnoDto, @UsuarioActual() actual: CargaJwt) {
    const ruta = this.almacen.rutas.find((r) => r.id === dto.rutaId && r.estado === 'publicada');
    if (!ruta) throw new BadRequestException('Ruta publicada no encontrada');
    if (!this.almacen.vehiculos.some((v) => v.id === dto.vehiculoId && v.activo)) {
      throw new BadRequestException('Vehículo no encontrado o inactivo');
    }
    const conductor = this.almacen.conductores.find((c) => c.id === dto.conductorId && c.activo);
    if (!conductor) throw new BadRequestException('Conductor no encontrado o inactivo');
    if (this.almacen.turnos.some((t) => t.vehiculoId === dto.vehiculoId
      && (t.estado === 'activo' || t.estado === 'pausado'))) {
      throw new ConflictException('El vehículo ya tiene un turno abierto');
    }
    const inicio = dto.inicio ?? new Date().toISOString();
    const turno: Turno = {
      id: this.almacen.id(), organizacionId: actual.organizacionId, rutaId: dto.rutaId,
      vehiculoId: dto.vehiculoId, conductorId: dto.conductorId, estado: 'activo',
      inicio, fechaServicio: fechaLima(inicio),
      franja: this.almacen.zonas.find((z) => z.id === ruta.zonaId)?.franja,
    };
    this.almacen.turnos.push(turno);
    return turno;
  }

  @Roles('admin', 'planificacion', 'conductor') @HttpCode(200) @Post(':id/pausar')
  pausar(@Param('id') id: string) {
    const turno = this.obtener(id);
    if (turno.estado !== 'activo') throw new ConflictException('Solo se pausa un turno activo');
    turno.estado = 'pausado';
    return turno;
  }

  @Roles('admin', 'planificacion', 'conductor') @HttpCode(200) @Post(':id/reanudar')
  reanudar(@Param('id') id: string) {
    const turno = this.obtener(id);
    if (turno.estado !== 'pausado') throw new ConflictException('Solo se reanuda un turno pausado');
    turno.estado = 'activo';
    return turno;
  }

  @Roles('admin', 'planificacion', 'conductor') @HttpCode(200) @Post(':id/cerrar')
  cerrar(@Param('id') id: string) {
    const turno = this.obtener(id);
    if (turno.estado === 'cerrado') throw new ConflictException('El turno ya está cerrado');
    turno.estado = 'cerrado';
    turno.fin = new Date().toISOString();
    this.alertas.evaluar(); // sus alertas se resuelven solas al cerrar
    const vehiculo = this.almacen.vehiculos.find((v) => v.id === turno.vehiculoId);
    const ruta = this.almacen.rutas.find((r) => r.id === turno.rutaId);
    const zona = this.almacen.zonas.find((z) => z.id === ruta?.zonaId);
    this.almacen.notificar({
      titulo: `Turno cerrado${zona ? ` en ${zona.nombre}` : ''}`,
      mensaje: `El ${vehiculo?.codigo ?? 'vehículo'} cerró su turno de ${ruta?.nombre ?? 'la ruta'}${turno.franja ? ` (${turno.franja})` : ''}.`,
      tipo: 'turno', organizacionId: turno.organizacionId,
    });
    return turno;
  }
}
