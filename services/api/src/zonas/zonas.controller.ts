import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CrearZonaDto, ResolverZonaDto } from '../comun/dtos';
import { Roles } from '../comun/guardias';
import { ConfiguracionService } from '../configuracion/configuracion.service';
import { Almacen } from '../datos/almacen';
import { resolverZona } from './resolucion-zona';

@Controller('zonas')
export class ZonasController {
  constructor(private almacen: Almacen, private configuracion: ConfiguracionService) {}
  @Get() listar() { return this.almacen.zonas; }
  @Roles('admin', 'planificacion') @Post()
  crear(@Body() dto: CrearZonaDto) {
    const zona = { id: this.almacen.id(), ...dto };
    this.almacen.zonas.push(zona);
    return zona;
  }

  /**
   * Zona que atiende un punto (casa del vecino), cualquier rol autenticado.
   * POST /zonas/resolver {lat, lng, radioM?} ->
   * {dentroCobertura, radioM, zona|null, rutaId, rutaNombre, distanciaM,
   *  paradaMasCercana|null, zonasDisponibles:[{id,nombre,slug,franja,distanciaM|null}]}
   * Sin radioM se usa coberturaZonaRadioM de la configuración (defecto 1000).
   * Fuera de cobertura: zona null y la lista ordenada por distancia para
   * elegir manual (guardar con PUT /auth/yo/casa pasando zonaId).
   */
  @HttpCode(200) @Post('resolver')
  resolver(@Body() dto: ResolverZonaDto) {
    const radioM = dto.radioM ?? this.configuracion.obtener().coberturaZonaRadioM;
    return resolverZona(dto, this.almacen.zonas, this.almacen.rutas, radioM);
  }
}
