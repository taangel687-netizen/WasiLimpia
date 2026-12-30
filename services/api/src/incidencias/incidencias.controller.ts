import { Body, Controller, Get, NotFoundException, Param, Patch, Post, HttpCode } from '@nestjs/common';
import { CambiarEstadoIncidenciaDto, CrearIncidenciaDto, ResolverIncidenciaDto } from '../comun/dtos';
import { Roles, UsuarioActual } from '../comun/guardias';
import { Almacen } from '../datos/almacen';
import { CargaJwt } from '../auth/seguridad';
import { Incidencia } from '../datos/tipos';

@Controller('incidencias')
export class IncidenciasController {
  constructor(private almacen: Almacen) {}
  @Get() listar() { return this.almacen.incidencias; }
  @Post()
  crear(@Body() dto: CrearIncidenciaDto, @UsuarioActual() actual: CargaJwt): Incidencia {
    const incidencia: Incidencia = {
      id: this.almacen.id(), organizacionId: actual.organizacionId, turnoId: dto.turnoId,
      zonaId: dto.zonaId, reportadaPor: actual.sub, tipo: dto.tipo,
      descripcion: dto.descripcion, estado: 'abierta',
      evidencia: dto.evidenciaUrl
        ? { nombre: dto.evidenciaNombre ?? 'evidencia', url: dto.evidenciaUrl }
        : undefined,
      creadaEn: new Date().toISOString(),
    };
    this.almacen.incidencias.push(incidencia);
    const zona = this.almacen.zonas.find((z) => z.id === dto.zonaId);
    this.almacen.notificar({
      titulo: `Incidencia abierta${zona ? ` en ${zona.nombre}` : ''}`,
      mensaje: `${dto.tipo}: ${dto.descripcion}`, tipo: 'incidencia',
      organizacionId: actual.organizacionId,
    });
    return incidencia;
  }
  @Roles('admin', 'planificacion') @HttpCode(200) @Post(':id/resolver')
  resolver(@Param('id') id: string, @Body() dto: ResolverIncidenciaDto) {
    const incidencia = this.almacen.incidencias.find((i) => i.id === id);
    if (!incidencia) throw new NotFoundException('Incidencia no encontrada');
    incidencia.estado = 'resuelta';
    incidencia.resolucion = dto.resolucion;
    incidencia.resueltaEn = new Date().toISOString();
    this.notificarResuelta(incidencia);
    return incidencia;
  }
  @Roles('admin', 'planificacion') @HttpCode(200) @Post(':id/reabrir')
  reabrir(@Param('id') id: string) {
    const incidencia = this.almacen.incidencias.find((i) => i.id === id);
    if (!incidencia) throw new NotFoundException('Incidencia no encontrada');
    incidencia.estado = 'reabierta';
    incidencia.resueltaEn = undefined;
    return incidencia;
  }
  private notificarResuelta(incidencia: Incidencia): void {
    this.almacen.notificar({
      titulo: 'Incidencia resuelta',
      mensaje: `${incidencia.tipo}: ${incidencia.resolucion ?? incidencia.descripcion}`,
      tipo: 'incidencia', organizacionId: incidencia.organizacionId,
    });
  }

  /** Cambio de estado genérico (abierta/en_revision/resuelta/reabierta). */
  @Roles('admin', 'planificacion') @Patch(':id/estado')
  cambiarEstado(@Param('id') id: string, @Body() dto: CambiarEstadoIncidenciaDto) {
    const incidencia = this.almacen.incidencias.find((i) => i.id === id);
    if (!incidencia) throw new NotFoundException('Incidencia no encontrada');
    const anterior = incidencia.estado;
    incidencia.estado = dto.estado;
    if (dto.estado === 'resuelta') {
      if (dto.resolucion) incidencia.resolucion = dto.resolucion;
      incidencia.resueltaEn = new Date().toISOString();
      if (anterior !== 'resuelta') this.notificarResuelta(incidencia);
    } else {
      incidencia.resueltaEn = undefined;
      if (dto.resolucion) incidencia.resolucion = dto.resolucion;
    }
    return incidencia;
  }
}
