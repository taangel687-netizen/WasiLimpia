import { Controller, Get, NotFoundException, Param, Patch, Post, Query, HttpCode } from '@nestjs/common';
import { CargaJwt } from '../auth/seguridad';
import { UsuarioActual } from '../comun/guardias';
import { Almacen } from '../datos/almacen';
import { Notificacion } from '../datos/tipos';

/**
 * Notificaciones generadas por eventos reales (incidencia creada/resuelta,
 * aviso de cercanía, turno cerrado, asignación publicada) más el seed demo.
 * Admin/planificación ven las de audiencia 'operacion' y las suyas; conductor
 * y vecino solo las dirigidas a su usuario.
 */
@Controller('notificaciones')
export class NotificacionesController {
  constructor(private almacen: Almacen) {}

  private visibles(actual: CargaJwt): Notificacion[] {
    const esOperacion = actual.rol === 'admin' || actual.rol === 'planificacion';
    return this.almacen.notificaciones.filter(
      (n) => n.usuarioId === actual.sub || (esOperacion && n.audiencia === 'operacion'),
    );
  }

  private presentar(n: Notificacion) {
    return {
      id: n.id, titulo: n.titulo, mensaje: n.mensaje, tipo: n.tipo,
      creadaEn: n.creadaEn, leida: n.leida,
    };
  }

  @Get()
  listar(@UsuarioActual() actual: CargaJwt, @Query('soloNoLeidas') soloNoLeidas?: string) {
    return this.visibles(actual)
      .filter((n) => soloNoLeidas !== 'true' || !n.leida)
      .sort((a, b) => b.creadaEn.localeCompare(a.creadaEn))
      .map((n) => this.presentar(n));
  }

  @Patch(':id/leida')
  marcarLeida(@Param('id') id: string, @UsuarioActual() actual: CargaJwt) {
    const notificacion = this.visibles(actual).find((n) => n.id === id);
    if (!notificacion) throw new NotFoundException('Notificación no encontrada');
    notificacion.leida = true;
    return this.presentar(notificacion);
  }

  @HttpCode(200) @Post('leer-todas')
  leerTodas(@UsuarioActual() actual: CargaJwt) {
    const pendientes = this.visibles(actual).filter((n) => !n.leida);
    for (const n of pendientes) n.leida = true;
    return { actualizadas: pendientes.length };
  }
}
