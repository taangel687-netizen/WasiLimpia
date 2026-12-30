import { Body, Controller, Get, Post, UnauthorizedException } from '@nestjs/common';
import { LoginDto } from '../comun/dtos';
import { Publico, UsuarioActual } from '../comun/guardias';
import { Almacen } from '../datos/almacen';
import { CargaJwt, firmarJwt, verificarClave } from './seguridad';

@Controller('auth')
export class AuthController {
  constructor(private almacen: Almacen) {}

  @Publico()
  @Post('login')
  login(@Body() dto: LoginDto) {
    const usuario = this.almacen.usuarios.find((u) => u.correo === dto.correo && u.activo);
    if (!usuario || !verificarClave(dto.clave, usuario.claveHash)) {
      throw new UnauthorizedException('Correo o clave incorrectos');
    }
    const token = firmarJwt({
      sub: usuario.id, rol: usuario.rol, organizacionId: usuario.organizacionId, correo: usuario.correo,
    });
    return {
      token, tipo: 'Bearer',
      usuario: { id: usuario.id, nombre: usuario.nombre, correo: usuario.correo, rol: usuario.rol },
    };
  }

  @Get('yo')
  yo(@UsuarioActual() actual: CargaJwt) {
    const usuario = this.almacen.usuarios.find((u) => u.id === actual.sub);
    if (!usuario) throw new UnauthorizedException('Usuario no encontrado');
    const { claveHash: _omitida, ...publico } = usuario;
    return publico;
  }
}
