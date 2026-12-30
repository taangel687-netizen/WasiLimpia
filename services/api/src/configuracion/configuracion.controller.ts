import { Body, Controller, Get, Put } from '@nestjs/common';
import { Roles } from '../comun/guardias';
import { ConfiguracionService } from './configuracion.service';

/** Horarios, días de servicio y umbrales de alerta/aviso de la organización. */
@Controller('configuracion')
export class ConfiguracionController {
  constructor(private configuracion: ConfiguracionService) {}

  @Roles('admin', 'planificacion') @Get()
  obtener() { return this.configuracion.obtener(); }

  /** Solo admin: valida horas, franjas sin duplicar y umbrales (400 en español). */
  @Roles('admin') @Put()
  guardar(@Body() datos: unknown) { return this.configuracion.guardar(datos); }
}
