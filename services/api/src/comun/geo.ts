import { ParadaDetectada, Posicion } from '../datos/tipos';

const R_KM = 6371;
const rad = (g: number) => (g * Math.PI) / 180;

export function distanciaKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.sqrt(h));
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
