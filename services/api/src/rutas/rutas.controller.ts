import {
  BadRequestException, Body, Controller, Get, HttpCode, NotFoundException, Param, Post,
} from '@nestjs/common';
import { CargaJwt } from '../auth/seguridad';
import { CrearRutaDto, NuevaVersionRutaDto } from '../comun/dtos';
import { Roles, UsuarioActual } from '../comun/guardias';
import { distanciaTrazadoKm, presentarRuta } from '../comun/rutas';
import { Almacen } from '../datos/almacen';
import { Ruta } from '../datos/tipos';

/**
 * Rutas versionadas con paradas y trazado sobre el mapa.
 * Forma pública: {id,nombre,zonaId,franja,version,estado,
 * paradas:[{id,nombre,orden,lat,lng}],trazado:[{lat,lng}],distanciaKm}.
 * distanciaKm se calcula en servidor desde el trazado (haversine) si no viene.
 */
@Controller('rutas')
export class RutasController {
  constructor(private almacen: Almacen) {}

  @Get() listar() { return this.almacen.rutas.map((r) => presentarRuta(this.almacen, r)); }

  @Get(':id')
  obtener(@Param('id') id: string) { return presentarRuta(this.almacen, this.buscar(id)); }

  private buscar(id: string): Ruta {
    const ruta = this.almacen.rutas.find((r) => r.id === id);
    if (!ruta) throw new NotFoundException('Ruta no encontrada');
    return ruta;
  }

  private armarParadas(paradas: CrearRutaDto['paradas']) {
    return [...paradas].sort((a, b) => a.orden - b.orden)
      .map((p) => ({ id: this.almacen.id(), ...p }));
  }

  /**
   * Crea una versión nueva de la ruta con paradas y trazado. Con estado
   * 'publicada' (defecto) la versión anterior publicada queda archivada; con
   * 'borrador' convive hasta publicarla con POST /rutas/:id/publicar.
   */
  @Roles('admin', 'planificacion') @Post()
  crear(@Body() dto: CrearRutaDto, @UsuarioActual() actual: CargaJwt) {
    if (!this.almacen.zonas.some((z) => z.id === dto.zonaId)) {
      throw new BadRequestException('Zona no encontrada');
    }
    if (!dto.paradas.length) throw new BadRequestException('La ruta necesita al menos una parada');
    const estado = dto.estado ?? 'publicada';
    const previas = this.almacen.rutas.filter((r) => r.zonaId === dto.zonaId && r.nombre === dto.nombre);
    const version = previas.length ? Math.max(...previas.map((r) => r.version)) + 1 : 1;
    if (estado === 'publicada') {
      for (const previa of previas) if (previa.estado === 'publicada') previa.estado = 'archivada';
    }
    const trazado = dto.trazado ?? [];
    const ruta: Ruta = {
      id: this.almacen.id(), organizacionId: dto.organizacionId ?? actual.organizacionId,
      zonaId: dto.zonaId, nombre: dto.nombre, franja: dto.franja, version, estado,
      paradas: this.armarParadas(dto.paradas), trazado,
      distanciaKm: dto.distanciaKm ?? (trazado.length ? distanciaTrazadoKm(trazado) : undefined),
    };
    this.almacen.rutas.push(ruta);
    return presentarRuta(this.almacen, ruta);
  }

  /**
   * Nueva versión publicada de una ruta existente (editor de trazado):
   * version+1, archiva la anterior publicada y hereda zona/organización
   * (nombre y franja se pueden cambiar).
   */
  @Roles('admin', 'planificacion') @Post(':id/versiones')
  nuevaVersion(@Param('id') id: string, @Body() dto: NuevaVersionRutaDto) {
    const base = this.buscar(id);
    if (!dto.paradas.length) throw new BadRequestException('La ruta necesita al menos una parada');
    if (!dto.trazado.length) throw new BadRequestException('La nueva versión necesita el trazado sobre el mapa');
    const nombre = dto.nombre ?? base.nombre;
    const hermanas = this.almacen.rutas.filter((r) => r.zonaId === base.zonaId && r.nombre === nombre);
    const version = Math.max(base.version, ...hermanas.map((r) => r.version)) + 1;
    for (const hermana of hermanas) if (hermana.estado === 'publicada') hermana.estado = 'archivada';
    if (base.estado === 'publicada') base.estado = 'archivada';
    const ruta: Ruta = {
      id: this.almacen.id(), organizacionId: base.organizacionId, zonaId: base.zonaId,
      nombre, franja: dto.franja ?? base.franja, version, estado: 'publicada',
      paradas: this.armarParadas(dto.paradas), trazado: dto.trazado,
      distanciaKm: dto.distanciaKm ?? distanciaTrazadoKm(dto.trazado),
    };
    this.almacen.rutas.push(ruta);
    return presentarRuta(this.almacen, ruta);
  }

  /** Publica un borrador: archiva la versión publicada anterior de esa ruta. */
  @Roles('admin', 'planificacion') @HttpCode(200) @Post(':id/publicar')
  publicar(@Param('id') id: string) {
    const ruta = this.buscar(id);
    if (ruta.estado !== 'publicada') {
      for (const otra of this.almacen.rutas) {
        if (otra.id !== ruta.id && otra.zonaId === ruta.zonaId && otra.nombre === ruta.nombre
          && otra.estado === 'publicada') otra.estado = 'archivada';
      }
      ruta.estado = 'publicada';
    }
    return presentarRuta(this.almacen, ruta);
  }
}
