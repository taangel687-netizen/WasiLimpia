import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { esFechaValida } from '../comun/fechas';
import { Roles } from '../comun/guardias';
import { OperacionService } from './operacion.service';

const ESTADOS_TURNO = ['programado', 'activo', 'pausado', 'cerrado'];

@Controller()
export class OperacionController {
  constructor(private operacion: OperacionService) {}

  @Roles('admin', 'planificacion') @Get('operacion/resumen')
  resumen() { return this.operacion.resumen(); }

  @Roles('admin', 'planificacion') @Get('panel-ia/resumen')
  panelIa() { return this.operacion.panelIa(); }

  /** Todos los turnos que calcen con los filtros (sin filtro: todos). */
  @Roles('admin', 'planificacion') @Get('historial/turnos')
  historial(
    @Query('fecha') fecha?: string,
    @Query('zonaId') zonaId?: string,
    @Query('rutaId') rutaId?: string,
    @Query('vehiculoId') vehiculoId?: string,
    @Query('conductorId') conductorId?: string,
    @Query('estado') estado?: string,
  ) {
    if (fecha && !esFechaValida(fecha)) {
      throw new BadRequestException('fecha debe ser YYYY-MM-DD');
    }
    if (estado && !ESTADOS_TURNO.includes(estado)) {
      throw new BadRequestException(`estado debe ser uno de: ${ESTADOS_TURNO.join(', ')}`);
    }
    return this.operacion.historial({ fecha, zonaId, rutaId, vehiculoId, conductorId, estado });
  }
}
