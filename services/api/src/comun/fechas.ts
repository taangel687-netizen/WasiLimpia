/** Fechas en hora de Lima (America/Lima): la operación diaria se cuenta ahí. */
const ZONA_HORARIA = 'America/Lima';

const formatoFecha = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_HORARIA, year: 'numeric', month: '2-digit', day: '2-digit',
});
const formatoHora = new Intl.DateTimeFormat('en-GB', {
  timeZone: ZONA_HORARIA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** Fecha (YYYY-MM-DD) en Lima de un instante ISO o Date. */
export function fechaLima(instante: string | Date): string {
  return formatoFecha.format(typeof instante === 'string' ? new Date(instante) : instante);
}
export function hoyLima(ahora = new Date()): string { return fechaLima(ahora); }

/** Minutos desde medianoche en Lima (0-1439). */
export function minutosLima(ahora = new Date()): number {
  const [h, m] = formatoHora.format(ahora).split(':').map(Number);
  return h * 60 + m;
}
export function horaLima(ahora = new Date()): number { return Math.floor(minutosLima(ahora) / 60); }

/** Suma días a una fecha YYYY-MM-DD (aritmética de calendario, sin zona). */
export function sumarDias(fecha: string, dias: number): string {
  const [a, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}
export function esFechaValida(fecha: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const [a, m, d] = fecha.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

export interface Franja { inicioMin: number; finMin: number; texto: string; }
const textoHora = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

/** Parsea '9:00-11:30' (también '09:00 - 11:30'); null si no calza. */
export function parseFranja(franja: string): Franja | null {
  const m = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec(franja.trim());
  if (!m) return null;
  const inicioMin = Number(m[1]) * 60 + Number(m[2]);
  const finMin = Number(m[3]) * 60 + Number(m[4]);
  if (inicioMin >= 1440 || finMin > 1440 || finMin <= inicioMin) return null;
  return { inicioMin, finMin, texto: `${textoHora(inicioMin)}-${textoHora(finMin)}` };
}

/** Instante UTC (ISO) de una fecha + minutos del día en Lima. */
export function instanteLima(fecha: string, minutosDelDia: number): string {
  const [a, m, d] = fecha.split('-').map(Number);
  // Lima es UTC-5 todo el año (sin horario de verano); se verifica con Intl
  // para no depender de ese dato: se corrige según la hora que Lima reporta.
  let utc = Date.UTC(a, m - 1, d, 0, minutosDelDia) + 5 * 3600_000;
  const desfase = minutosLima(new Date(utc)) - minutosDelDia;
  if (desfase !== 0 && fechaLima(new Date(utc)) === fecha) utc -= desfase * 60_000;
  return new Date(utc).toISOString();
}
