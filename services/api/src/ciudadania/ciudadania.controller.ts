import { BadRequestException, Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CargaJwt } from '../auth/seguridad';
import { CrearPublicacionDto } from '../comun/dtos';
import { Roles, UsuarioActual } from '../comun/guardias';
import { Almacen } from '../datos/almacen';
import { Publicacion } from '../datos/tipos';

/** Publicaciones para la ciudadanía por zona (avisos de horario, acopio, etc.). */
@Controller('ciudadania/publicaciones')
export class CiudadaniaController {
  constructor(private almacen: Almacen) {}

  private presentar(p: Publicacion) {
    return {
      id: p.id, zonaId: p.zonaId,
      zonaNombre: this.almacen.zonas.find((z) => z.id === p.zonaId)?.nombre ?? null,
      titulo: p.titulo, mensaje: p.mensaje, creadaEn: p.creadaEn, autor: p.autor,
    };
  }

  @Get()
  listar(@Query('zonaId') zonaId?: string) {
    return this.almacen.publicaciones
      .filter((p) => !zonaId || p.zonaId === zonaId)
      .sort((a, b) => b.creadaEn.localeCompare(a.creadaEn))
      .map((p) => this.presentar(p));
  }

  @Roles('admin', 'planificacion') @Post()
  crear(@Body() dto: CrearPublicacionDto, @UsuarioActual() actual: CargaJwt) {
    if (!this.almacen.zonas.some((z) => z.id === dto.zonaId)) {
      throw new BadRequestException('Zona no encontrada');
    }
    const autor = this.almacen.usuarios.find((u) => u.id === actual.sub);
    const publicacion: Publicacion = {
      id: this.almacen.id(), organizacionId: actual.organizacionId, zonaId: dto.zonaId,
      titulo: dto.titulo, mensaje: dto.mensaje, creadaEn: new Date().toISOString(),
      autor: autor?.nombre ?? actual.correo, autorId: actual.sub,
    };
    this.almacen.publicaciones.push(publicacion);
    return this.presentar(publicacion);
  }
}
