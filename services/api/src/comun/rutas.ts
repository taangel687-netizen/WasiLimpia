import { Almacen } from '../datos/almacen';
import { PuntoTrazado, Ruta } from '../datos/tipos';
import { distanciaKm } from './geo';

/** Distancia haversine de una polilínea trazada, en km (2 decimales). */
export function distanciaTrazadoKm(trazado: PuntoTrazado[]): number {
  let total = 0;
  for (let i = 1; i < trazado.length; i++) total += distanciaKm(trazado[i - 1], trazado[i]);
  return Math.round(total * 100) / 100;
}

/** Trazado efectivo: el guardado, o la línea entre paradas en rutas viejas. */
export function trazadoDe(ruta: Ruta): PuntoTrazado[] {
  if (ruta.trazado?.length) return ruta.trazado;
  return [...ruta.paradas].sort((a, b) => a.orden - b.orden).map((p) => ({ lat: p.lat, lng: p.lng }));
}

/** Forma pública exacta de una ruta para el editor/mapa de la web. */
export function presentarRuta(almacen: Almacen, ruta: Ruta) {
  const trazado = trazadoDe(ruta);
  return {
    id: ruta.id,
    nombre: ruta.nombre,
    zonaId: ruta.zonaId,
    franja: ruta.franja ?? almacen.zonas.find((z) => z.id === ruta.zonaId)?.franja ?? null,
    version: ruta.version,
    estado: ruta.estado,
    paradas: [...ruta.paradas].sort((a, b) => a.orden - b.orden)
      .map((p) => ({ id: p.id, nombre: p.nombre, orden: p.orden, lat: p.lat, lng: p.lng })),
    trazado,
    distanciaKm: ruta.distanciaKm ?? distanciaTrazadoKm(trazado),
  };
}
