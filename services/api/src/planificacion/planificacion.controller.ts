import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { CargaJwt } from '../auth/seguridad';
import { CrearAsignacionDto } from '../comun/dtos';
import { Roles, UsuarioActual } from '../comun/guardias';
import { PlanificacionService } from './planificacion.service';

/**
 * Asignaciones (una vez o periódicas): crear borrador -> publicar genera
 * los turnos por fecha. La lógica vive en PlanificacionService.
 */
@Controller('planificacion/asignaciones')
export class PlanificacionController {
  constructor(private planificacion: PlanificacionService) {}

  @Roles('admin', 'planificacion') @Get()
  listar(@Query('fecha') fecha?: string, @Query('estado') estado?: string) {
    return this.planificacion.listar(fecha, estado);
  }

  @Roles('admin', 'planificacion') @Post()
  crear(@Body() dto: CrearAsignacionDto, @UsuarioActual() actual: CargaJwt) {
    return this.planificacion.crear(dto, actual.organizacionId);
  }

  @Roles('admin', 'planificacion') @HttpCode(200) @Post(':id/publicar')
  publicar(@Param('id') id: string) {
    return this.planificacion.publicar(id);
  }
}
