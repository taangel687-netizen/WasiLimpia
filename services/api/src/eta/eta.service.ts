import { Injectable, Logger } from '@nestjs/common';

export interface SolicitudEta {
  distancia_km: number; velocidad_kmh: number; hora: number;
  zona?: string; paradas_restantes: number;
}
export interface RespuestaEta { minutos: number; motor: string; }

/** Cliente del servicio ETA (MindSpore). Si no responde, respaldo local marcado. */
@Injectable()
export class EtaService {
  private log = new Logger('ETA');
  private estadoCache: { expira: number; disponible: boolean } | null = null;

  get url(): string { return process.env.ETA_URL ?? 'http://127.0.0.1:8001'; }

  /** ¿Responde el servicio ETA? Cache 10 s para no golpearlo en cada /salud. */
  async disponible(): Promise<boolean> {
    if (this.estadoCache && this.estadoCache.expira > Date.now()) return this.estadoCache.disponible;
    let disponible = false;
    try {
      const respuesta = await fetch(`${this.url}/salud`, { signal: AbortSignal.timeout(700) });
      disponible = respuesta.ok;
    } catch { disponible = false; }
    this.estadoCache = { expira: Date.now() + 10_000, disponible };
    return disponible;
  }
  async estimar(solicitud: SolicitudEta): Promise<RespuestaEta> {
    const base = this.url;
    try {
      const respuesta = await fetch(`${base}/estimar`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(solicitud),
        signal: AbortSignal.timeout(Number(process.env.ETA_TIMEOUT_MS ?? 10000)),
      });
      if (!respuesta.ok) throw new Error(`ETA respondió ${respuesta.status}`);
      const datos = (await respuesta.json()) as RespuestaEta;
      return { minutos: Number(datos.minutos), motor: String(datos.motor) };
    } catch (error) {
      this.log.warn(`Servicio ETA no disponible, respaldo local: ${String(error)}`);
      const velocidad = Math.max(solicitud.velocidad_kmh, 5);
      const minutos = (solicitud.distancia_km / velocidad) * 60 + solicitud.paradas_restantes * 1.2;
      return { minutos: Math.min(120, Math.max(1, Math.round(minutos * 10) / 10)), motor: 'respaldo-local' };
    }
  }
}
