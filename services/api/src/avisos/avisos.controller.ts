import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { EstimarDto, EvaluarAvisoDto } from '../comun/dtos';
import { distanciaKm } from '../comun/geo';
import { UsuarioActual } from '../comun/guardias';
import { Almacen } from '../datos/almacen';
import { CargaJwt } from '../auth/seguridad';
import { EtaService } from '../eta/eta.service';
import { Aviso, Estimacion } from '../datos/tipos';
import { ConfiguracionService } from '../configuracion/configuracion.service';

@Controller()
export class AvisosController {
  constructor(
    private almacen: Almacen, private eta: EtaService,
    private configuracion: ConfiguracionService,
  ) {}

  private contexto(turnoId: string, vecinoId: string) {
    const turno = this.almacen.turnos.find((t) => t.id === turnoId);
    if (!turno) throw new NotFoundException('Turno no encontrado');
    const vecino = this.almacen.usuarios.find((u) => u.id === vecinoId && u.rol === 'vecino');
    if (!vecino?.casa) throw new BadRequestException('Vecino sin casa registrada');
    const posiciones = this.almacen.posiciones
      .filter((p) => p.turnoId === turnoId)
      .sort((a, b) => a.registradaEn.localeCompare(b.registradaEn));
    const ultima = posiciones[posiciones.length - 1];
    if (!ultima) throw new BadRequestException('El turno aún no comparte ubicación');
    const ruta = this.almacen.rutas.find((r) => r.id === turno.rutaId);
    const zona = this.almacen.zonas.find((z) => z.id === ruta?.zonaId);
    const paradas = ruta?.paradas ?? [];
    const paradaCasa = paradas.reduce((mejor, p) =>
      distanciaKm(p, vecino.casa!) < distanciaKm(mejor, vecino.casa!) ? p : mejor, paradas[0]);
    const paradasRestantes = paradas.filter((p) =>
      p.orden < (paradaCasa?.orden ?? 0) &&
      !posiciones.some((pos) => distanciaKm(pos, p) <= 0.08)).length;
    return { turno, vecino, ultima, zona, paradasRestantes };
  }

  /** Llegada estimada por IA para el vecino, según la última posición del camión. */
  @Post('eta/estimar')
  async estimar(@Body() dto: EstimarDto, @UsuarioActual() actual: CargaJwt) {
    const vecinoId = dto.vecinoId ?? actual.sub;
    const { vecino, ultima, zona, paradasRestantes } = this.contexto(dto.turnoId, vecinoId);
    const distancia = distanciaKm(ultima, vecino.casa!);
    const velocidad = Math.max(ultima.velocidadKmh, 8);
    const respuesta = await this.eta.estimar({
      distancia_km: Math.round(distancia * 1000) / 1000,
      velocidad_kmh: velocidad,
      hora: new Date(ultima.registradaEn).getHours(),
      zona: zona?.slug,
      paradas_restantes: paradasRestantes,
    });
    const estimacion: Estimacion = {
      id: this.almacen.id(), turnoId: dto.turnoId, vecinoId, zona: zona?.slug ?? 'sin-zona',
      distanciaKm: Math.round(distancia * 1000) / 1000, velocidadKmh: velocidad,
      minutos: respuesta.minutos, motor: respuesta.motor, creadaEn: new Date().toISOString(),
    };
    this.almacen.estimaciones.push(estimacion);
    return { ...estimacion, mensaje: `Llegada estimada por IA: ${respuesta.minutos} minutos` };
  }

  /** Crea aviso de cercanía si el ETA ya está dentro del umbral configurado. */
  @Post('avisos/evaluar')
  async evaluar(@Body() dto: EvaluarAvisoDto, @UsuarioActual() actual: CargaJwt) {
    const vecinoId = dto.vecinoId ?? actual.sub;
    const estimacion = await this.estimar({ turnoId: dto.turnoId, vecinoId }, actual);
    // Umbrales configurables por el admin: avisa si el ETA ya bajó de los
    // minutos configurados O el camión entró al radio configurado.
    const config = this.configuracion.obtener();
    const distanciaM = estimacion.distanciaKm * 1000;
    if (estimacion.minutos > config.avisoCercaniaMinutos
      && distanciaM > config.avisoCercaniaRadioM) {
      return { avisoCreado: false, estimacion };
    }
    const yaExiste = this.almacen.avisos.some(
      (a) => a.vecinoId === vecinoId && a.turnoId === dto.turnoId && a.tipo === 'cercania' && !a.leido,
    );
    if (yaExiste) return { avisoCreado: false, motivo: 'Ya hay un aviso de cercanía sin leer', estimacion };
    const aviso: Aviso = {
      id: this.almacen.id(), vecinoId, turnoId: dto.turnoId, tipo: 'cercania',
      mensaje: `El camión está cerca: llega en unos ${estimacion.minutos} minutos. Saca tu basura ahora.`,
      etaMinutos: estimacion.minutos, creadoEn: new Date().toISOString(), leido: false,
    };
    this.almacen.avisos.push(aviso);
    this.almacen.notificar({
      titulo: 'Tu camión está cerca', mensaje: aviso.mensaje, tipo: 'aviso', usuarioId: vecinoId,
    });
    const turno = this.almacen.turnos.find((t) => t.id === dto.turnoId);
    const vehiculo = this.almacen.vehiculos.find((v) => v.id === turno?.vehiculoId);
    this.almacen.notificar({
      titulo: 'Aviso de cercanía enviado',
      mensaje: `Se avisó al vecino que el ${vehiculo?.codigo ?? 'camión'} llega en unos ${estimacion.minutos} minutos.`,
      tipo: 'aviso', organizacionId: turno?.organizacionId,
    });
    return { avisoCreado: true, aviso, estimacion };
  }

  @Get('avisos/vecino/:vecinoId')
  porVecino(@Param('vecinoId') vecinoId: string) {
    return this.almacen.avisos.filter((a) => a.vecinoId === vecinoId);
  }
  @Get('eta/historial')
  historial() { return this.almacen.estimaciones; }
}
