import { distanciaATrazadoM, distanciaKm } from '../comun/geo';
import { Ruta, Zona } from '../datos/tipos';

/**
 * Resolución de zona del vecino por coordenadas (lógica pura, sin Nest):
 * la zona asignada es la cuya ruta publicada (trazado o paradas, lo que
 * quede más cerca) esté a menor distancia del punto, siempre que esa
 * distancia entre en el radio de cobertura. Si ninguna entra, el punto
 * queda fuera de cobertura y se devuelve la lista de zonas con su
 * distancia para que el vecino elija una a mano.
 *
 * Solo cuentan rutas en estado 'publicada' (borradores y archivadas no
 * atienden a nadie). Una zona sin ruta publicada aparece en la lista con
 * distanciaM null: se puede elegir manual, pero nunca se asigna sola.
 */

export interface ZonaConDistancia {
  id: string; nombre: string; slug: string; franja: string;
  /** Metros a la ruta/parada publicada más cercana; null si la zona no tiene ruta publicada. */
  distanciaM: number | null;
}

export interface ResolucionZona {
  dentroCobertura: boolean;
  /** Radio aplicado (configuración de la organización o el pedido en la consulta). */
  radioM: number;
  /** Zona asignada; null si el punto está fuera de cobertura. */
  zona: Zona | null;
  /** Ruta publicada que dio la distancia ganadora; null si no hay ninguna. */
  rutaId: string | null;
  rutaNombre: string | null;
  /** Distancia a la zona más cercana en metros (también fuera de cobertura); null si ninguna zona tiene ruta publicada. */
  distanciaM: number | null;
  /** Parada más cercana de la ruta ganadora, si esa ruta tiene paradas. */
  paradaMasCercana: { id: string; nombre: string; distanciaM: number } | null;
  /** Todas las zonas ordenadas por distancia (sin ruta publicada al final), para elegir manual. */
  zonasDisponibles: ZonaConDistancia[];
}

type Punto = { lat: number; lng: number };

const redondearM = (m: number) => Math.round(m);

/** Distancia del punto a una ruta: mínimo entre su trazado y sus paradas. */
function distanciaARutaM(punto: Punto, ruta: Ruta): number {
  let minima = distanciaATrazadoM(punto, ruta.trazado ?? []);
  for (const parada of ruta.paradas ?? []) {
    minima = Math.min(minima, distanciaKm(punto, parada) * 1000);
  }
  return minima;
}

export function resolverZona(
  punto: Punto, zonas: Zona[], rutas: Ruta[], radioM: number,
): ResolucionZona {
  const publicadas = rutas.filter((r) => r.estado === 'publicada');

  // Mejor (ruta, distancia) por zona.
  const mejorPorZona = new Map<string, { ruta: Ruta; distanciaM: number }>();
  for (const ruta of publicadas) {
    const distanciaM = distanciaARutaM(punto, ruta);
    if (!Number.isFinite(distanciaM)) continue;
    const previa = mejorPorZona.get(ruta.zonaId);
    if (!previa || distanciaM < previa.distanciaM) {
      mejorPorZona.set(ruta.zonaId, { ruta, distanciaM });
    }
  }

  const zonasDisponibles: ZonaConDistancia[] = zonas
    .map((z) => ({
      id: z.id, nombre: z.nombre, slug: z.slug, franja: z.franja,
      distanciaM: mejorPorZona.has(z.id)
        ? redondearM(mejorPorZona.get(z.id)!.distanciaM)
        : null,
    }))
    .sort((a, b) => (a.distanciaM ?? Infinity) - (b.distanciaM ?? Infinity));

  const ganadora = zonasDisponibles.find((z) => z.distanciaM !== null) ?? null;
  const dentroCobertura = ganadora !== null && ganadora.distanciaM! <= radioM;
  const mejor = ganadora ? mejorPorZona.get(ganadora.id)! : null;

  let paradaMasCercana: ResolucionZona['paradaMasCercana'] = null;
  if (mejor) {
    for (const parada of mejor.ruta.paradas ?? []) {
      const distanciaM = distanciaKm(punto, parada) * 1000;
      if (!paradaMasCercana || distanciaM < paradaMasCercana.distanciaM) {
        paradaMasCercana = { id: parada.id, nombre: parada.nombre, distanciaM: redondearM(distanciaM) };
      }
    }
  }

  return {
    dentroCobertura,
    radioM,
    zona: dentroCobertura ? zonas.find((z) => z.id === ganadora!.id) ?? null : null,
    rutaId: mejor?.ruta.id ?? null,
    rutaNombre: mejor?.ruta.nombre ?? null,
    distanciaM: ganadora?.distanciaM ?? null,
    paradaMasCercana,
    zonasDisponibles,
  };
}
