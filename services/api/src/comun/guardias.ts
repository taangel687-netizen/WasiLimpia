import {
  CanActivate, ExecutionContext, ForbiddenException, Injectable,
  SetMetadata, UnauthorizedException, createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CargaJwt, verificarJwt } from '../auth/seguridad';
import { Rol } from '../datos/tipos';

export const ROLES = 'roles';
export const Roles = (...roles: Rol[]) => SetMetadata(ROLES, roles);
export const Publico = () => SetMetadata('publico', true);

export const UsuarioActual = createParamDecorator((_d: unknown, ctx: ExecutionContext): CargaJwt => {
  return ctx.switchToHttp().getRequest().usuario;
});

@Injectable()
export class GuardiaJwt implements CanActivate {
  constructor(private reflector: Reflector) {}
  canActivate(ctx: ExecutionContext): boolean {
    if (this.reflector.getAllAndOverride<boolean>('publico', [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest();
    const cabecera: string = req.headers?.authorization ?? '';
    const token = cabecera.startsWith('Bearer ') ? cabecera.slice(7) : '';
    const carga = token ? verificarJwt(token) : null;
    if (!carga) throw new UnauthorizedException('Token ausente, inválido o vencido');
    req.usuario = carga;
    const roles = this.reflector.getAllAndOverride<Rol[]>(ROLES, [ctx.getHandler(), ctx.getClass()]);
    if (roles?.length && !roles.includes(carga.rol)) {
      throw new ForbiddenException(`Rol ${carga.rol} sin permiso para esta acción`);
    }
    return true;
  }
}
