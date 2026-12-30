import { Asignacion, Estimacion, Turno, Zona, Ruta } from '../datos/tipos';
import { fechaLima, parseFranja } from './fechas';
import { fechasDeAsignacion } from '../planificacion/recurrencia';

export interface PedidoAsignacion {
  fecha: string; franja: string; vehiculoId: string; conductorId: string;
}

const mismaFranja = (a: string, b: string): boolean => {
  const fa = parseFranja(a); const fb = parseFranja(b);
  return fa && fb ? fa.inicioMin === fb.inicioMin && fa.finMin === fb.finMin : a === b;
};

/**
 * Conflicto de asignación: mismo conductor o vehículo en la misma fecha+franja,
 * contando asignaciones existentes (las periódicas se expanden a sus fechas)
 * y turnos abiertos (activo/pausado/programado de esa fecha) cuya franja
 * coincide. Devuelve el motivo o null.
 */
export function conflictoAsignacion(
  pedido: PedidoAsignacion,
  asignaciones: Asignacion[],
  turnos: Turno[],
  rutas: Ruta[],
  zonas: Zona[],
  excluirAsignacionId?: string,
  diasServicio?: number[],
): string | null {
  for (const a of asignaciones) {
    if (a.id === excluirAsignacionId) continue;
    if (!mismaFranja(a.franja, pedido.franja)) continue;
    if (!fechasDeAsignacion(a, pedido.fecha, diasServicio).includes(pedido.fecha)) continue;
    if (a.conductorId === pedido.conductorId) {
      return `El conductor ya está asignado el ${pedido.fecha} en la franja ${pedido.franja}`;
    }
    if (a.vehiculoId === pedido.vehiculoId) {
      return `El vehículo ya está asignado el ${pedido.fecha} en la franja ${pedido.franja}`;
    }
  }
  for (const t of turnos) {
    if (t.estado === 'cerrado' || t.fechaServicio !== pedido.fecha) continue;
    if (excluirAsignacionId && t.asignacionId === excluirAsignacionId) continue;
    const ruta = rutas.find((r) => r.id === t.rutaId);
    const franjaTurno = t.franja ?? zonas.find((z) => z.id === ruta?.zonaId)?.franja;
    if (!franjaTurno || !mismaFranja(franjaTurno, pedido.franja)) continue;
    if (t.conductorId === pedido.conductorId) {
      return `El conductor ya tiene un turno ${t.estado} el ${pedido.fecha} en la franja ${pedido.franja}`;
    }
    if (t.vehiculoId === pedido.vehiculoId) {
      return `El vehículo ya tiene un turno ${t.estado} el ${pedido.fecha} en la franja ${pedido.franja}`;
    }
  }
  return null;
}

export interface MetricasIa {
  motor: string;
  errorPromedioMin: number | null;
  precisionZonaMercado: number | null;
  estimacionesHoy: number;
}

const redondear1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Métricas del panel IA desde las estimaciones del almacén.
 * errorPromedioMin: promedio de |error| de las estimaciones con error conocido.
 * precisionZonaMercado: % de estimaciones de Zona Mercado con |error| <= 3 min.
 */
export function metricasPanelIa(estimaciones: Estimacion[], hoy: string): MetricasIa {
  const ordenadas = [...estimaciones].sort((a, b) => b.creadaEn.localeCompare(a.creadaEn));
  const conError = estimaciones.filter((e) => typeof e.errorMin === 'number');
  const mercado = conError.filter((e) => e.zona === 'mercado' || e.zona === 'Zona Mercado');
  return {
    motor: ordenadas[0]?.motor ?? 'sin-estimaciones',
    errorPromedioMin: conError.length
      ? redondear1(conError.reduce((s, e) => s + Math.abs(e.errorMin!), 0) / conError.length)
      : null,
    precisionZonaMercado: mercado.length
      ? Math.round((mercado.filter((e) => Math.abs(e.errorMin!) <= 3).length / mercado.length) * 100)
      : null,
    estimacionesHoy: estimaciones.filter((e) => fechaLima(e.creadaEn) === hoy).length,
  };
}
