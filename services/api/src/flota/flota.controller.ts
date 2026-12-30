import {
  BadRequestException, Body, ConflictException, Controller, Get, NotFoundException,
  Param, Patch, Post, HttpCode } from '@nestjs/common';
import { CargaJwt } from '../auth/seguridad';
import { hashClave } from '../auth/seguridad';
import {
  CrearConductorDto, CrearVehiculoDto, EditarConductorDto, EditarVehiculoDto,
} from '../comun/dtos';
import { Roles, UsuarioActual } from '../comun/guardias';
import { Almacen } from '../datos/almacen';
import { Conductor, Vehiculo } from '../datos/tipos';

const normalizar = (v?: string) => v?.trim().toUpperCase() ?? '';

/**
 * Control de vehículos y conductores.
 * Vehículo: código y placa únicos (409), fuente GPS teléfono o rastreador,
 * conductor habitual asignable, activar/desactivar (no con turno abierto).
 * Conductor: licencia única si viene (409); con correo+clave se crea también
 * su usuario con rol conductor para que entre a la app.
 */
@Controller('flota')
export class FlotaController {
  constructor(private almacen: Almacen) {}

  private presentarVehiculo(v: Vehiculo) {
    return {
      id: v.id, codigo: v.codigo, placa: v.placa ?? null,
      capacidadKg: v.capacidadKg ?? null, fuenteGps: v.fuenteGps ?? 'telefono',
      rastreadorId: v.rastreadorId ?? null, conductorId: v.conductorId ?? null,
      conductorNombre: this.almacen.conductores.find((c) => c.id === v.conductorId)?.nombre ?? null,
      activo: v.activo,
    };
  }
  private presentarConductor(c: Conductor) {
    return {
      id: c.id, nombre: c.nombre, licencia: c.licencia ?? null,
      activo: c.activo, usuarioId: c.usuarioId ?? null,
    };
  }
  private vehiculo(id: string): Vehiculo {
    const vehiculo = this.almacen.vehiculos.find((v) => v.id === id);
    if (!vehiculo) throw new NotFoundException('Vehículo no encontrado');
    return vehiculo;
  }
  private conductor(id: string): Conductor {
    const conductor = this.almacen.conductores.find((c) => c.id === id);
    if (!conductor) throw new NotFoundException('Conductor no encontrado');
    return conductor;
  }
  private validarVehiculo(
    datos: { codigo?: string; placa?: string; fuenteGps?: string; rastreadorId?: string; conductorId?: string },
    excluirId?: string,
  ): void {
    if (datos.codigo !== undefined) {
      const codigo = normalizar(datos.codigo);
      if (!codigo) throw new BadRequestException('El código del vehículo es obligatorio');
      if (this.almacen.vehiculos.some((v) => v.id !== excluirId && normalizar(v.codigo) === codigo)) {
        throw new ConflictException(`Ya existe un vehículo con el código ${datos.codigo.trim()}`);
      }
    }
    if (datos.placa) {
      const placa = normalizar(datos.placa);
      if (this.almacen.vehiculos.some((v) => v.id !== excluirId && normalizar(v.placa) === placa)) {
        throw new ConflictException(`Ya existe un vehículo con la placa ${datos.placa.trim()}`);
      }
    }
    if (datos.fuenteGps === 'rastreador' && !datos.rastreadorId) {
      throw new BadRequestException('Si la fuente GPS es rastreador, indica el rastreadorId');
    }
    if (datos.conductorId && !this.almacen.conductores.some((c) => c.id === datos.conductorId)) {
      throw new BadRequestException('Conductor no encontrado');
    }
  }
  private validarLicencia(licencia?: string, excluirId?: string): void {
    if (!licencia) return;
    if (this.almacen.conductores.some(
      (c) => c.id !== excluirId && normalizar(c.licencia) === normalizar(licencia),
    )) {
      throw new ConflictException(`Ya existe un conductor con la licencia ${licencia.trim()}`);
    }
  }

  @Get('vehiculos')
  vehiculos() { return this.almacen.vehiculos.map((v) => this.presentarVehiculo(v)); }

  @Roles('admin', 'planificacion') @Post('vehiculos')
  crearVehiculo(@Body() dto: CrearVehiculoDto, @UsuarioActual() actual: CargaJwt) {
    this.validarVehiculo(dto);
    const vehiculo: Vehiculo = {
      id: this.almacen.id(), organizacionId: dto.organizacionId ?? actual.organizacionId,
      codigo: dto.codigo.trim(), placa: dto.placa?.trim() || undefined,
      capacidadKg: dto.capacidadKg, fuenteGps: dto.fuenteGps ?? 'telefono',
      rastreadorId: dto.rastreadorId, conductorId: dto.conductorId, activo: true,
    };
    this.almacen.vehiculos.push(vehiculo);
    return this.presentarVehiculo(vehiculo);
  }

  @Roles('admin', 'planificacion') @Patch('vehiculos/:id')
  editarVehiculo(@Param('id') id: string, @Body() dto: EditarVehiculoDto) {
    const vehiculo = this.vehiculo(id);
    this.validarVehiculo({ ...vehiculo, ...dto }, id);
    if (dto.codigo !== undefined) vehiculo.codigo = dto.codigo.trim();
    if (dto.placa !== undefined) vehiculo.placa = dto.placa.trim() || undefined;
    if (dto.capacidadKg !== undefined) vehiculo.capacidadKg = dto.capacidadKg;
    if (dto.fuenteGps !== undefined) vehiculo.fuenteGps = dto.fuenteGps;
    if (dto.rastreadorId !== undefined) vehiculo.rastreadorId = dto.rastreadorId || undefined;
    if (dto.conductorId !== undefined) vehiculo.conductorId = dto.conductorId || undefined;
    return this.presentarVehiculo(vehiculo);
  }

  @Roles('admin', 'planificacion') @HttpCode(200) @Post('vehiculos/:id/activar')
  activarVehiculo(@Param('id') id: string) {
    const vehiculo = this.vehiculo(id);
    vehiculo.activo = true;
    return this.presentarVehiculo(vehiculo);
  }

  @Roles('admin', 'planificacion') @HttpCode(200) @Post('vehiculos/:id/desactivar')
  desactivarVehiculo(@Param('id') id: string) {
    const vehiculo = this.vehiculo(id);
    const turnoAbierto = this.almacen.turnos.find(
      (t) => t.vehiculoId === id && (t.estado === 'activo' || t.estado === 'pausado'),
    );
    if (turnoAbierto) {
      throw new ConflictException(
        `No se puede desactivar el vehículo ${vehiculo.codigo}: tiene un turno ${turnoAbierto.estado} en curso. Ciérralo primero.`,
      );
    }
    vehiculo.activo = false;
    return this.presentarVehiculo(vehiculo);
  }

  @Get('conductores')
  conductores() { return this.almacen.conductores.map((c) => this.presentarConductor(c)); }

  @Roles('admin', 'planificacion') @Post('conductores')
  crearConductor(@Body() dto: CrearConductorDto, @UsuarioActual() actual: CargaJwt) {
    this.validarLicencia(dto.licencia);
    let usuarioId: string | null = null;
    if (dto.correo) {
      if (!dto.clave) {
        throw new BadRequestException('Si indicas correo para crear su usuario, indica también la clave');
      }
      if (this.almacen.usuarios.some((u) => u.correo.toLowerCase() === dto.correo!.toLowerCase())) {
        throw new ConflictException(`Ya existe un usuario con el correo ${dto.correo}`);
      }
      usuarioId = this.almacen.id();
      this.almacen.usuarios.push({
        id: usuarioId, organizacionId: actual.organizacionId, nombre: dto.nombre.trim(),
        correo: dto.correo, claveHash: hashClave(dto.clave), rol: 'conductor', activo: true,
      });
    }
    const conductor: Conductor = {
      id: this.almacen.id(), usuarioId, nombre: dto.nombre.trim(),
      licencia: dto.licencia?.trim() || undefined, activo: true,
    };
    this.almacen.conductores.push(conductor);
    return this.presentarConductor(conductor);
  }

  @Roles('admin', 'planificacion') @Patch('conductores/:id')
  editarConductor(@Param('id') id: string, @Body() dto: EditarConductorDto) {
    const conductor = this.conductor(id);
    this.validarLicencia(dto.licencia, id);
    if (dto.nombre !== undefined) conductor.nombre = dto.nombre.trim();
    if (dto.licencia !== undefined) conductor.licencia = dto.licencia.trim() || undefined;
    return this.presentarConductor(conductor);
  }

  @Roles('admin', 'planificacion') @HttpCode(200) @Post('conductores/:id/activar')
  activarConductor(@Param('id') id: string) {
    const conductor = this.conductor(id);
    conductor.activo = true;
    return this.presentarConductor(conductor);
  }

  @Roles('admin', 'planificacion') @HttpCode(200) @Post('conductores/:id/desactivar')
  desactivarConductor(@Param('id') id: string) {
    const conductor = this.conductor(id);
    const turnoAbierto = this.almacen.turnos.find(
      (t) => t.conductorId === id && (t.estado === 'activo' || t.estado === 'pausado'),
    );
    if (turnoAbierto) {
      throw new ConflictException(
        `No se puede desactivar al conductor ${conductor.nombre}: tiene un turno ${turnoAbierto.estado} en curso. Ciérralo primero.`,
      );
    }
    conductor.activo = false;
    return this.presentarConductor(conductor);
  }
}
