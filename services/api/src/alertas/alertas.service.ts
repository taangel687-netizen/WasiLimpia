import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { distanciaATrazadoM } from '../comun/geo';
import { trazadoDe } from '../comun/rutas';
import { ConfiguracionService } from '../configuracion/configuracion.service';
import { Almacen } from '../datos/almacen';
import {
  Alerta, ConfiguracionOrganizacion, EstadoAlerta, Posicion, TipoAlerta, Turno,
} from '../datos/tipos';

interface Condicion {
  valorMedido: number; umbral: number; unidad: string; detalle: string;
}

const TITULOS: Record<TipoAlerta, string> = {
  fuera_de_ruta: 'fuera de ruta',
  sin_senal: 'sin señal',
  tiempo_quieto: 'demasiado tiempo quieto',
  velocidad_excesiva: 'velocidad excesiva',
};

/**
 * Motor de alertas operativas. Evalúa los turnos activo/pausado contra los
 * umbrales de la configuración y mantiene UNA alerta no resuelta por
 * turno+tipo: si la condición sigue, actualiza valor/detalle; si ya no se
 * cumple (o el turno se cerró), se resuelve sola como 'automatica'.
 * Se evalúa al consultar alertas/operación, al recibir posiciones y al
 * cerrar un turno; crear una alerta nueva avisa a operación (notificación).
 */
@Injectable()
export class AlertasService {
  constructor(private almacen: Almacen, private configuracion: ConfiguracionService) {}

  /** Evalúa todo y devuelve las alertas sin resolver (activas + reconocidas). */
  evaluar(ahora = new Date()): Alerta[] {
    const config = this.configuracion.obtener();
    const abiertos = this.almacen.turnos.filter(
      (t) => t.estado === 'activo' || t.estado === 'pausado',
    );
    for (const turno of abiertos) this.evaluarTurno(turno, config, ahora);
    // Turno cerrado/programado (o borrado): sus alertas se resuelven solas.
    const idsAbiertos = new Set(abiertos.map((t) => t.id));
    for (const alerta of this.almacen.alertas) {
      if (alerta.estado !== 'resuelta' && !idsAbiertos.has(alerta.turnoId)) {
        this.resolverAutomatica(alerta, ahora);
      }
    }
    return this.sinResolver();
  }

  /** GET /alertas: evalúa antes de responder; filtro opcional por estado. */
  listar(estado?: EstadoAlerta): Alerta[] {
    this.evaluar();
    return [...this.almacen.alertas]
      .filter((a) => !estado || a.estado === estado)
      .sort((a, b) => b.creadaEn.localeCompare(a.creadaEn));
  }

  /** Activas + reconocidas, para el resumen de operación. */
  activas(): Alerta[] {
    this.evaluar();
    return this.sinResolver();
  }

  reconocer(id: string): Alerta {
    const alerta = this.buscar(id);
    if (alerta.estado === 'resuelta') {
      throw new ConflictException('La alerta ya está resuelta; no se puede reconocer');
    }
    if (alerta.estado === 'activa') {
      alerta.estado = 'reconocida';
      alerta.reconocidaEn = new Date().toISOString();
      alerta.actualizadaEn = alerta.reconocidaEn;
    }
    return alerta;
  }

  resolver(id: string): Alerta {
    const alerta = this.buscar(id);
    if (alerta.estado !== 'resuelta') {
      alerta.estado = 'resuelta';
      alerta.resolucion = 'admin';
      alerta.resueltaEn = new Date().toISOString();
      alerta.actualizadaEn = alerta.resueltaEn;
    }
    return alerta;
  }

  private buscar(id: string): Alerta {
    const alerta = this.almacen.alertas.find((a) => a.id === id);
    if (!alerta) throw new NotFoundException('Alerta no encontrada');
    return alerta;
  }

  private sinResolver(): Alerta[] {
    return this.almacen.alertas
      .filter((a) => a.estado !== 'resuelta')
      .sort((a, b) => b.creadaEn.localeCompare(a.creadaEn));
  }

  private resolverAutomatica(alerta: Alerta, ahora: Date): void {
    alerta.estado = 'resuelta';
    alerta.resolucion = 'automatica';
    alerta.resueltaEn = ahora.toISOString();
    alerta.actualizadaEn = alerta.resueltaEn;
  }

  private evaluarTurno(turno: Turno, config: ConfiguracionOrganizacion, ahora: Date): void {
    const posiciones = this.almacen.posiciones
      .filter((p) => p.turnoId === turno.id)
      .sort((a, b) => a.registradaEn.localeCompare(b.registradaEn));
    const ultima = posiciones[posiciones.length - 1];
    const vehiculo = this.almacen.vehiculos.find((v) => v.id === turno.vehiculoId);
    const codigo = vehiculo?.codigo ?? 'camión';
    const condiciones: Record<TipoAlerta, Condicion | null> = {
      fuera_de_ruta: this.fueraDeRuta(turno, ultima, config, codigo),
      sin_senal: this.sinSenal(turno, ultima, config, codigo, ahora),
      tiempo_quieto: this.tiempoQuieto(posiciones, config, codigo),
      velocidad_excesiva: this.velocidadExcesiva(ultima, config, codigo),
    };
    for (const tipo of Object.keys(condiciones) as TipoAlerta[]) {
      const condicion = condiciones[tipo];
      const existente = this.almacen.alertas.find(
        (a) => a.turnoId === turno.id && a.tipo === tipo && a.estado !== 'resuelta',
      );
      if (!condicion) {
        if (existente) this.resolverAutomatica(existente, ahora);
        continue;
      }
      if (existente) {
        Object.assign(existente, condicion, this.contexto(turno), {
          actualizadaEn: ahora.toISOString(),
        });
        continue;
      }
      const alerta: Alerta = {
        id: this.almacen.id(),
        organizacionId: turno.organizacionId,
        turnoId: turno.id,
        vehiculoId: turno.vehiculoId,
        ...this.contexto(turno),
        tipo,
        estado: 'activa',
        ...condicion,
        creadaEn: ahora.toISOString(),
        actualizadaEn: ahora.toISOString(),
      };
      this.almacen.alertas.push(alerta);
      this.almacen.notificar({
        titulo: `Alerta: ${codigo} ${TITULOS[tipo]}`,
        mensaje: condicion.detalle,
        tipo: 'alerta',
        organizacionId: turno.organizacionId,
      });
    }
  }

  /** Nombres legibles para que el admin ubique el camión sin cruzar ids. */
  private contexto(turno: Turno) {
    const ruta = this.almacen.rutas.find((r) => r.id === turno.rutaId);
    const zona = this.almacen.zonas.find((z) => z.id === ruta?.zonaId);
    const vehiculo = this.almacen.vehiculos.find((v) => v.id === turno.vehiculoId);
    const conductor = this.almacen.conductores.find((c) => c.id === turno.conductorId);
    return {
      vehiculoCodigo: vehiculo?.codigo ?? '',
      conductorNombre: conductor?.nombre ?? '',
      zonaNombre: zona?.nombre ?? '',
      rutaNombre: ruta?.nombre ?? '',
      franja: turno.franja ?? zona?.franja ?? '',
    };
  }

  /** Último punto a más de desvioRutaAlertaM del trazado planificado. */
  private fueraDeRuta(
    turno: Turno, ultima: Posicion | undefined,
    config: ConfiguracionOrganizacion, codigo: string,
  ): Condicion | null {
    if (!ultima) return null;
    const ruta = this.almacen.rutas.find((r) => r.id === turno.rutaId);
    if (!ruta) return null;
    const trazado = trazadoDe(ruta); // sin trazado guardado, la línea entre paradas
    if (!trazado.length) return null;
    const distanciaM = distanciaATrazadoM(ultima, trazado);
    if (distanciaM <= config.desvioRutaAlertaM) return null;
    const valor = Math.round(distanciaM);
    return {
      valorMedido: valor,
      umbral: config.desvioRutaAlertaM,
      unidad: 'm',
      detalle: `El ${codigo} está a ${valor} m de su ruta planificada ${ruta.nombre} `
        + `(máximo permitido ${config.desvioRutaAlertaM} m).`,
    };
  }

  /** Turno activo sin posiciones (o última muy vieja) por más del umbral. */
  private sinSenal(
    turno: Turno, ultima: Posicion | undefined,
    config: ConfiguracionOrganizacion, codigo: string, ahora: Date,
  ): Condicion | null {
    if (turno.estado !== 'activo') return null;
    const referencia = ultima?.registradaEn ?? turno.inicio;
    const minutos = (ahora.getTime() - Date.parse(referencia)) / 60_000;
    if (!(minutos > config.sinSenalAlertaMin)) return null;
    const valor = Math.round(minutos);
    return {
      valorMedido: valor,
      umbral: config.sinSenalAlertaMin,
      unidad: 'min',
      detalle: ultima
        ? `El ${codigo} no envía señal desde hace ${valor} min `
          + `(máximo permitido ${config.sinSenalAlertaMin} min).`
        : `El ${codigo} inició su turno hace ${valor} min y aún no envía ninguna posición `
          + `(máximo permitido ${config.sinSenalAlertaMin} min).`,
    };
  }

  /** Racha final de muestras quietas (<=2 km/h) que ya dura el umbral o más. */
  private tiempoQuieto(
    posiciones: Posicion[], config: ConfiguracionOrganizacion, codigo: string,
  ): Condicion | null {
    let primera = posiciones.length;
    while (primera > 0 && posiciones[primera - 1].velocidadKmh <= 2) primera -= 1;
    const racha = posiciones.slice(primera);
    if (racha.length < 2) return null;
    const minutos = (Date.parse(racha[racha.length - 1].registradaEn)
      - Date.parse(racha[0].registradaEn)) / 60_000;
    if (minutos < config.tiempoQuietoAlertaMin) return null;
    const valor = Math.round(minutos);
    return {
      valorMedido: valor,
      umbral: config.tiempoQuietoAlertaMin,
      unidad: 'min',
      detalle: `El ${codigo} lleva ${valor} min quieto `
        + `(máximo permitido ${config.tiempoQuietoAlertaMin} min).`,
    };
  }

  private velocidadExcesiva(
    ultima: Posicion | undefined, config: ConfiguracionOrganizacion, codigo: string,
  ): Condicion | null {
    if (!ultima || ultima.velocidadKmh <= config.velocidadMaximaKmh) return null;
    return {
      valorMedido: ultima.velocidadKmh,
      umbral: config.velocidadMaximaKmh,
      unidad: 'km/h',
      detalle: `El ${codigo} va a ${ultima.velocidadKmh} km/h `
        + `(máximo permitido ${config.velocidadMaximaKmh} km/h).`,
    };
  }
}
