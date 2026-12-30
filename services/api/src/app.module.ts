import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AlertasController } from './alertas/alertas.controller';
import { AlertasService } from './alertas/alertas.service';
import { AuditoriaController } from './auditoria/auditoria.controller';
import { CiudadaniaController } from './ciudadania/ciudadania.controller';
import { ConductorController } from './conductor/conductor.controller';
import { ConductorService } from './conductor/conductor.service';
import { ConfiguracionController } from './configuracion/configuracion.controller';
import { ConfiguracionService } from './configuracion/configuracion.service';
import { NotificacionesController } from './notificaciones/notificaciones.controller';
import { OperacionController } from './operacion/operacion.controller';
import { OperacionService } from './operacion/operacion.service';
import { PlanificacionController } from './planificacion/planificacion.controller';
import { PlanificacionService } from './planificacion/planificacion.service';
import { AuthController } from './auth/auth.controller';
import { AvisosController } from './avisos/avisos.controller';
import { GuardiaJwt } from './comun/guardias';
import { Almacen } from './datos/almacen';
import { EtaService } from './eta/eta.service';
import { FlotaController } from './flota/flota.controller';
import { IncidenciasController } from './incidencias/incidencias.controller';
import { OrganizacionesController, UsuariosController } from './organizaciones/organizaciones.controller';
import { PosicionesController } from './posiciones/posiciones.controller';
import { RutasController } from './rutas/rutas.controller';
import { SaludController } from './salud/salud.controller';
import { TurnosController } from './turnos/turnos.controller';
import { ZonasController } from './zonas/zonas.controller';

@Module({
  controllers: [
    SaludController, AuthController, OrganizacionesController, UsuariosController,
    ZonasController, RutasController, FlotaController, TurnosController,
    PosicionesController, AuditoriaController, IncidenciasController, AvisosController,
    OperacionController, PlanificacionController, NotificacionesController, CiudadaniaController,
    ConfiguracionController, AlertasController, ConductorController,
  ],
  providers: [
    Almacen, EtaService, ConfiguracionService, AlertasService,
    PlanificacionService, ConductorService, OperacionService,
    { provide: APP_GUARD, useClass: GuardiaJwt },
  ],
})
export class AppModule {}
