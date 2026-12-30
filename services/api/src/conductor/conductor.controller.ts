import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CargaJwt } from '../auth/seguridad';
import { Roles, UsuarioActual } from '../comun/guardias';
import { ConductorService } from './conductor.service';

/** Lo que ve y decide el conductor con su propio usuario. */
@Controller('conductor')
export class ConductorController {
  constructor(private conductor: ConductorService) {}

  /** Hoy y próximos 14 días; de paso revisa el recordatorio de hoy. */
  @Roles('conductor') @Get('mis-asignaciones')
  misAsignaciones(@UsuarioActual() actual: CargaJwt) {
    return this.conductor.misAsignaciones(actual.sub);
  }

  @Roles('conductor') @HttpCode(200) @Post('asignaciones/:id/confirmar')
  confirmar(@Param('id') id: string, @UsuarioActual() actual: CargaJwt) {
    return this.conductor.confirmar(actual.sub, id);
  }

  @Roles('conductor') @HttpCode(200) @Post('asignaciones/:id/rechazar')
  rechazar(@Param('id') id: string, @UsuarioActual() actual: CargaJwt) {
    return this.conductor.rechazar(actual.sub, id);
  }

  @Roles('conductor') @HttpCode(200) @Post('turnos/:id/iniciar')
  iniciarTurno(@Param('id') id: string, @UsuarioActual() actual: CargaJwt) {
    return this.conductor.iniciarTurno(actual.sub, id);
  }
}
