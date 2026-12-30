import { Body, Controller, Get, Post } from '@nestjs/common';
import { CrearZonaDto } from '../comun/dtos';
import { Roles } from '../comun/guardias';
import { Almacen } from '../datos/almacen';

@Controller('zonas')
export class ZonasController {
  constructor(private almacen: Almacen) {}
  @Get() listar() { return this.almacen.zonas; }
  @Roles('admin', 'planificacion') @Post()
  crear(@Body() dto: CrearZonaDto) {
    const zona = { id: this.almacen.id(), ...dto };
    this.almacen.zonas.push(zona);
    return zona;
  }
}
