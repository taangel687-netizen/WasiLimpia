import { ParadaDetectada, Posicion } from '../datos/tipos';

const R_KM = 6371;
const rad = (g: number) => (g * Math.PI) / 180;

export function distanciaKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.sqrt(h));
}

type Punto = { lat: number; lng: number };

/** Proyección local a metros (equirectangular) con origen en `origen`. */
function aMetros(punto: Punto, origen: Punto): { x: number; y: number } {
  return {
    x: rad(punto.lng - origen.lng) * R_KM * 1000 * Math.cos(rad(origen.lat)),
    y: rad(punto.lat - origen.lat) * R_KM * 1000,
  };
}

/** Distancia en metros de un punto al segmento a-b (con tope en los extremos). */
export function distanciaPuntoSegmentoM(punto: Punto, a: Punto, b: Punto): number {
  const pa = aMetros(a, punto);
  const pb = aMetros(b, punto);
  const dx = pb.x - pa.x;
  const dy = pb.y - pa.y;
  const largo2 = dx * dx + dy * dy;
  const t = largo2 === 0 ? 0 : Math.max(0, Math.min(1, (-pa.x * dx - pa.y * dy) / largo2));
  return Math.hypot(pa.x + t * dx, pa.y + t * dy);
}

/**
 * Distancia en metros de un punto a una polilínea (trazado planificado):
 * el mínimo punto-segmento. Un solo punto: distancia a ese punto.
 * Trazado vacío: Infinity (no hay ruta contra qué medir).
 */
export function distanciaATrazadoM(punto: Punto, trazado: Punto[]): number {
  if (!trazado.length) return Number.POSITIVE_INFINITY;
  if (trazado.length === 1) return distanciaKm(punto, trazado[0]) * 1000;
  let minima = Number.POSITIVE_INFINITY;
  for (let i = 1; i < trazado.length; i++) {
    minima = Math.min(minima, distanciaPuntoSegmentoM(punto, trazado[i - 1], trazado[i]));
  }
  return minima;
}

export function distanciaRecorridaKm(posiciones: Posicion[]): number {
  let total = 0;
  for (let i = 1; i < posiciones.length; i++) total += distanciaKm(posiciones[i - 1], posiciones[i]);
  return total;
}

/** Agrupa muestras consecutivas casi quietas; una parada exige duración mínima. */
export function detectarParadas(
  posiciones: Posicion[],
  velocidadMaxKmh = Number(process.env.PARADA_VELOCIDAD_MAX_KMH ?? 2),
  duracionMinS = Number(process.env.PARADA_DURACION_MIN_S ?? 180),
): ParadaDetectada[] {
  const ordenadas = [...posiciones].sort((a, b) => a.registradaEn.localeCompare(b.registradaEn));
  const paradas: ParadaDetectada[] = [];
  let grupo: Posicion[] = [];
  const cerrar = () => {
    if (grupo.length >= 2) {
      const inicio = grupo[0].registradaEn;
      const fin = grupo[grupo.length - 1].registradaEn;
      const duracionS = (Date.parse(fin) - Date.parse(inicio)) / 1000;
      if (duracionS >= duracionMinS) {
        paradas.push({
          inicio, fin, duracionS,
          lat: grupo.reduce((s, p) => s + p.lat, 0) / grupo.length,
          lng: grupo.reduce((s, p) => s + p.lng, 0) / grupo.length,
          muestras: grupo.length,
        });
      }
    }
    grupo = [];
  };
  for (const p of ordenadas) {
    if (p.velocidadKmh <= velocidadMaxKmh) grupo.push(p);
    else cerrar();
  }
  cerrar();
  return paradas;
}
