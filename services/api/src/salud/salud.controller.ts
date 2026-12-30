import { Controller, Get } from '@nestjs/common';
import { Publico } from '../comun/guardias';
import { Almacen } from '../datos/almacen';
import { EtaService } from '../eta/eta.service';

@Controller('salud')
export class SaludController {
  constructor(private almacen: Almacen, private eta: EtaService) {}

  /**
   * Estado real: persistencia (memoria / postgres / postgres-sin-conexion),
   * si los datos son el seed simulado y si el servicio ETA responde.
   */
  @Publico() @Get()
  async salud() {
    const p = this.almacen.persistencia;
    return {
      estado: 'ok',
      servicio: 'api-wasilimpia',
      baseDatos: p.modo,
      persistencia: p,
      datosSimulados: this.almacen.datosSimulados,
      eta: { url: this.eta.url, disponible: await this.eta.disponible() },
      fecha: new Date().toISOString(),
    };
  }
}
