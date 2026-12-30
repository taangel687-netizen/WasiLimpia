import { Body, ConflictException, Controller, Get, Param, Post } from '@nestjs/common';
import { CrearOrganizacionDto, CrearSedeDto, CrearUsuarioDto } from '../comun/dtos';
import { Roles } from '../comun/guardias';
import { Almacen } from '../datos/almacen';
import { hashClave } from '../auth/seguridad';

@Controller('organizaciones')
export class OrganizacionesController {
  constructor(private almacen: Almacen) {}
  @Get() listar() { return this.almacen.organizaciones; }
  @Roles('admin') @Post()
  crear(@Body() dto: CrearOrganizacionDto) {
    const org = { id: this.almacen.id(), nombre: dto.nombre, ruc: dto.ruc, activa: true };
    this.almacen.organizaciones.push(org);
    return org;
  }
  @Get(':id/sedes')
  sedes(@Param('id') id: string) { return this.almacen.sedes.filter((s) => s.organizacionId === id); }
  @Roles('admin') @Post('sedes')
  crearSede(@Body() dto: CrearSedeDto) {
    const sede = { id: this.almacen.id(), ...dto };
    this.almacen.sedes.push(sede);
    return sede;
  }
}

@Controller('usuarios')
export class UsuariosController {
  constructor(private almacen: Almacen) {}
  @Roles('admin', 'planificacion') @Get()
  listar() { return this.almacen.usuarios.map(({ claveHash: _c, ...u }) => u); }
  @Roles('admin') @Post()
  crear(@Body() dto: CrearUsuarioDto) {
    if (this.almacen.usuarios.some((u) => u.correo === dto.correo)) {
      throw new ConflictException('Ya existe un usuario con ese correo');
    }
    const usuario = {
      id: this.almacen.id(), organizacionId: dto.organizacionId, nombre: dto.nombre,
      correo: dto.correo, claveHash: hashClave(dto.clave), rol: dto.rol, activo: true,
    };
    this.almacen.usuarios.push(usuario);
    const { claveHash: _c, ...publico } = usuario;
    return publico;
  }
}
