import { hoyLima, sumarDias } from '../comun/fechas';
import { Asignacion, FrecuenciaAsignacion } from '../datos/tipos';

/**
 * Expansión de asignaciones periódicas a fechas concretas.
 *
 * - una_vez: solo fechaInicio (la fecha explícita del admin, aunque no sea
 *   día de servicio).
 * - diaria: todos los días; laborables: lunes a viernes; semanal: los
 *   diasSemana elegidos. Las periódicas RESPETAN diasServicio de la
 *   configuración (si la organización no atiende domingo, no se genera
 *   turno el domingo aunque la frecuencia sea diaria).
 * - Sin fechaFin: horizonte de 30 días contados desde hoy, o desde
 *   fechaInicio si esta es futura (republicar extiende el horizonte).
 */

/** Día de la semana de una fecha YYYY-MM-DD: 1=lunes .. 7=domingo. */
export function diaSemana(fecha: string): number {
  const [a, m, d] = fecha.split('-').map(Number);
  const diaUtc = new Date(Date.UTC(a, m - 1, d)).getUTCDay(); // 0=domingo
  return ((diaUtc + 6) % 7) + 1;
}

export interface PedidoRecurrencia {
  frecuencia: FrecuenciaAsignacion;
  fechaInicio: string;
  fechaFin?: string;
  diasSemana?: number[];
}

export function expandirFechas(
  pedido: PedidoRecurrencia,
  hoy: string = hoyLima(),
  diasServicio?: number[],
): string[] {
  if (pedido.frecuencia === 'una_vez') return [pedido.fechaInicio];
  const baseHorizonte = pedido.fechaInicio > hoy ? pedido.fechaInicio : hoy;
  const fin = pedido.fechaFin ?? sumarDias(baseHorizonte, 29); // 30 días inclusive
  const fechas: string[] = [];
  // Tope duro de iteración (el rango válido se limita a 366 días al crear);
  // una periódica vieja sin fin no debe iterar desde hace años.
  const limite = sumarDias(fin, -399);
  const desde = pedido.fechaInicio > limite ? pedido.fechaInicio : limite;
  for (let fecha = desde, i = 0; fecha <= fin && i < 400; fecha = sumarDias(fecha, 1), i++) {
    const dia = diaSemana(fecha);
    const calza = pedido.frecuencia === 'diaria'
      || (pedido.frecuencia === 'laborables' && dia <= 5)
      || (pedido.frecuencia === 'semanal' && (pedido.diasSemana ?? []).includes(dia));
    if (!calza) continue;
    if (diasServicio?.length && !diasServicio.includes(dia)) continue;
    fechas.push(fecha);
  }
  return fechas;
}

/** Fechas de una asignación guardada (viejas sin frecuencia = una_vez). */
export function fechasDeAsignacion(
  asignacion: Pick<Asignacion, 'fecha' | 'frecuencia' | 'diasSemana' | 'fechaInicio' | 'fechaFin'>,
  hoy: string = hoyLima(),
  diasServicio?: number[],
): string[] {
  return expandirFechas({
    frecuencia: asignacion.frecuencia ?? 'una_vez',
    fechaInicio: asignacion.fechaInicio ?? asignacion.fecha,
    fechaFin: asignacion.fechaFin,
    diasSemana: asignacion.diasSemana,
  }, hoy, diasServicio);
}
