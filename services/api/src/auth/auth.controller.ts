import {
  BadRequestException, Body, Controller, Get, Post, Put, UnauthorizedException,
} from '@nestjs/common';
import { GuardarCasaDto, LoginDto } from '../comun/dtos';
import { Publico, Roles, UsuarioActual } from '../comun/guardias';
import { ConfiguracionService } from '../configuracion/configuracion.service';
import { Almacen } from '../datos/almacen';
import { resolverZona } from '../zonas/resolucion-zona';
import { CargaJwt, firmarJwt, verificarClave } from './seguridad';

@Controller('auth')
export class AuthController {
  constructor(private almacen: Almacen, private configuracion: ConfiguracionService) {}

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

  /**
   * Guarda la casa del vecino (rol vecino) en usuario.casa, el mismo campo
   * que ya leen GET /auth/yo y los avisos de cercanía.
   * PUT /auth/yo/casa {lat, lng, direccion?, zonaId?} ->
   * {casa:{lat,lng,direccion,zonaId}, zona, dentroCobertura, distanciaM}
   * Con zonaId: elección manual (debe existir). Sin zonaId: se resuelve por
   * coordenadas con el radio de configuración; fuera de cobertura -> 400
   * pidiendo elegir zona (la lista sale de POST /zonas/resolver).
   * Sin direccion se conserva la anterior si había.
   */
  @Roles('vecino') @Put('yo/casa')
  guardarCasa(@Body() dto: GuardarCasaDto, @UsuarioActual() actual: CargaJwt) {
    const usuario = this.almacen.usuarios.find((u) => u.id === actual.sub);
    if (!usuario) throw new UnauthorizedException('Usuario no encontrado');
    const radioM = this.configuracion.obtener().coberturaZonaRadioM;
    const resolucion = resolverZona(dto, this.almacen.zonas, this.almacen.rutas, radioM);
    let zona = dto.zonaId
      ? this.almacen.zonas.find((z) => z.id === dto.zonaId)
      : resolucion.zona ?? undefined;
    if (dto.zonaId && !zona) throw new BadRequestException('Zona no encontrada');
    if (!zona) {
      throw new BadRequestException(
        'Tu casa queda fuera de la cobertura de las rutas actuales. '
        + 'Elige tu zona de la lista y guarda de nuevo con zonaId.',
      );
    }
    usuario.casa = {
      lat: dto.lat, lng: dto.lng,
      direccion: dto.direccion?.trim() || usuario.casa?.direccion || '',
      zonaId: zona.id,
    };
    return {
      casa: usuario.casa, zona,
      dentroCobertura: resolucion.dentroCobertura,
      distanciaM: resolucion.zonasDisponibles.find((z) => z.id === zona!.id)?.distanciaM ?? null,
    };
  }
}
