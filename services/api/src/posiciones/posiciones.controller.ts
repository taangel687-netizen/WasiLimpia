import { Body, ConflictException, Controller, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { LotePosicionesDto, PosicionDto } from '../comun/dtos';
import { Roles } from '../comun/guardias';
import { Almacen } from '../datos/almacen';
import { Posicion } from '../datos/tipos';
import { AlertasService } from '../alertas/alertas.service';

@Controller('turnos/:turnoId/posiciones')
export class PosicionesController {
  constructor(private almacen: Almacen, private alertas: AlertasService) {}

  private turnoAbierto(turnoId: string) {
    const turno = this.almacen.turnos.find((t) => t.id === turnoId);
    if (!turno) throw new NotFoundException('Turno no encontrado');
    if (turno.estado === 'cerrado') throw new ConflictException('No se aceptan posiciones de un turno cerrado');
    // El conductor salió: la primera posición activa el turno programado.
    if (turno.estado === 'programado') {
      turno.estado = 'activo';
      turno.inicio = new Date().toISOString();
    }
    return turno;
  }
  private guardar(turnoId: string, dto: PosicionDto): Posicion {
    const posicion: Posicion = {
      id: this.almacen.id(), turnoId, lat: dto.lat, lng: dto.lng,
      velocidadKmh: dto.velocidadKmh, rumbo: dto.rumbo, precisionM: dto.precisionM,
      fuente: dto.fuente, registradaEn: dto.registradaEn, recibidaEn: new Date().toISOString(),
    };
    this.almacen.posiciones.push(posicion);
    return posicion;
  }

  /** Ingesta GPS: teléfono del conductor en turno o rastreador vehicular. */
  @Roles('admin', 'conductor') @Post()
  registrar(@Param('turnoId') turnoId: string, @Body() dto: PosicionDto) {
    this.turnoAbierto(turnoId);
    const posicion = this.guardar(turnoId, dto);
    this.alertas.evaluar(); // desvío/velocidad/quieto se detectan al instante
    return posicion;
  }

  /** Lote para cuando el celular recupera conexión tras estar sin señal. */
  @Roles('admin', 'conductor') @Post('lote')
  registrarLote(@Param('turnoId') turnoId: string, @Body() dto: LotePosicionesDto) {
    this.turnoAbierto(turnoId);
    const guardadas = dto.posiciones.map((p) => this.guardar(turnoId, p));
    this.alertas.evaluar();
    return { recibidas: guardadas.length, posiciones: guardadas };
  }

  @Get()
  listar(@Param('turnoId') turnoId: string) {
    if (!this.almacen.turnos.some((t) => t.id === turnoId)) throw new NotFoundException('Turno no encontrado');
    return this.almacen.posiciones
      .filter((p) => p.turnoId === turnoId)
      .sort((a, b) => a.registradaEn.localeCompare(b.registradaEn));
  }

  @Get('ultima')
  ultima(@Param('turnoId') turnoId: string) {
    const lista = this.listar(turnoId);
    if (!lista.length) throw new NotFoundException('El turno aún no tiene posiciones');
    return lista[lista.length - 1];
  }
}
