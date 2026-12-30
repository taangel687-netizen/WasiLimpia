import { BadRequestException, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { Roles } from '../comun/guardias';
import { EstadoAlerta } from '../datos/tipos';
import { AlertasService } from './alertas.service';

const ESTADOS: EstadoAlerta[] = ['activa', 'reconocida', 'resuelta'];

/** Alertas operativas para admin/planificación (fuera de ruta, sin señal...). */
@Controller('alertas')
export class AlertasController {
  constructor(private alertas: AlertasService) {}

  /** Evalúa los turnos abiertos antes de responder. */
  @Roles('admin', 'planificacion') @Get()
  listar(@Query('estado') estado?: string) {
    if (estado && !ESTADOS.includes(estado as EstadoAlerta)) {
      throw new BadRequestException(`estado debe ser uno de: ${ESTADOS.join(', ')}`);
    }
    return this.alertas.listar(estado as EstadoAlerta | undefined);
  }

  @Roles('admin', 'planificacion') @Patch(':id/reconocer')
  reconocer(@Param('id') id: string) { return this.alertas.reconocer(id); }

  @Roles('admin', 'planificacion') @Patch(':id/resolver')
  resolver(@Param('id') id: string) { return this.alertas.resolver(id); }
}
