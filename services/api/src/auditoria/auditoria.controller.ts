import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { distanciaKm, distanciaRecorridaKm, detectarParadas } from '../comun/geo';
import { Roles } from '../comun/guardias';
import { Almacen } from '../datos/almacen';
import { presentarRuta, trazadoDe } from '../comun/rutas';

interface EventoLineaTiempo { tipo: string; fecha: string; descripcion: string; }

@Controller('auditoria')
export class AuditoriaController {
  constructor(private almacen: Almacen) {}

  /**
   * Expediente completo del turno: trayecto (posiciones GPS con su fuente),
   * paradas detectadas, tiempo quieto, calles no recorridas, incidencias del
   * turno y línea de tiempo de eventos. Solo admin/planificación.
   */
  @Roles('admin', 'planificacion') @Get('turnos/:id')
  turno(@Param('id') id: string) {
    const turno = this.almacen.turnos.find((t) => t.id === id);
    if (!turno) throw new NotFoundException('Turno no encontrado');
    const posiciones = this.almacen.posiciones
      .filter((p) => p.turnoId === id)
      .sort((a, b) => a.registradaEn.localeCompare(b.registradaEn));
    const paradas = detectarParadas(posiciones);
    const tiempoQuietoS = paradas.reduce((s, p) => s + p.duracionS, 0);
    const ruta = this.almacen.rutas.find((r) => r.id === turno.rutaId);
    const zona = this.almacen.zonas.find((z) => z.id === ruta?.zonaId);
    const vehiculo = this.almacen.vehiculos.find((v) => v.id === turno.vehiculoId);
    const conductor = this.almacen.conductores.find((c) => c.id === turno.conductorId);
    const incidencias = this.almacen.incidencias
      .filter((i) => i.turnoId === id)
      .sort((a, b) => a.creadaEn.localeCompare(b.creadaEn));
    const callesNoRecorridas = (ruta?.paradas ?? [])
      .filter((parada) => !posiciones.some((p) => distanciaKm(p, parada) <= 0.08))
      .map((p) => ({ orden: p.orden, nombre: p.nombre }));
    const inicio = posiciones[0]?.registradaEn ?? turno.inicio;
    const fin = posiciones[posiciones.length - 1]?.registradaEn ?? turno.fin ?? turno.inicio;

    const lineaTiempo: EventoLineaTiempo[] = [
      {
        tipo: 'inicio_turno', fecha: turno.inicio,
        descripcion: `Turno ${turno.estado === 'programado' ? 'programado' : 'iniciado'}: ${vehiculo?.codigo ?? 'vehículo'} con ${conductor?.nombre ?? 'conductor'} en ${ruta?.nombre ?? 'la ruta'}${turno.franja ? ` (${turno.franja})` : ''}.`,
      },
      ...paradas.map((p) => ({
        tipo: 'parada_detectada', fecha: p.inicio,
        descripcion: `Parada quieta de ${Math.round(p.duracionS / 60)} min (${p.muestras} muestras GPS).`,
      })),
      ...incidencias.flatMap((i) => [
        { tipo: 'incidencia_creada', fecha: i.creadaEn, descripcion: `${i.tipo}: ${i.descripcion}` },
        ...(i.resueltaEn
          ? [{ tipo: 'incidencia_resuelta', fecha: i.resueltaEn, descripcion: i.resolucion ?? 'Incidencia resuelta.' }]
          : []),
      ]),
      ...(turno.fin
        ? [{ tipo: 'cierre_turno', fecha: turno.fin, descripcion: 'Turno cerrado.' }]
        : []),
    ].sort((a, b) => a.fecha.localeCompare(b.fecha));

    return {
      turno: {
        ...turno,
        vehiculoCodigo: vehiculo?.codigo ?? null,
        conductorNombre: conductor?.nombre ?? null,
        rutaNombre: ruta?.nombre ?? null,
        zonaId: zona?.id ?? null,
        zonaNombre: zona?.nombre ?? null,
        franja: turno.franja ?? zona?.franja ?? null,
        rutaTrazado: ruta ? trazadoDe(ruta) : [],
      },
      ruta: ruta ? presentarRuta(this.almacen, ruta) : null,
      vehiculo: vehiculo ?? null,
      conductor: conductor ?? null,
      resumen: {
        duracionMin: Math.max(0, Math.round((Date.parse(fin) - Date.parse(inicio)) / 60000)),
        distanciaKm: Math.round(distanciaRecorridaKm(posiciones) * 100) / 100,
        muestrasGps: posiciones.length,
        fuentes: {
          telefono: posiciones.filter((p) => p.fuente === 'telefono').length,
          rastreador: posiciones.filter((p) => p.fuente === 'rastreador').length,
        },
        paradasDetectadas: paradas.length,
        tiempoQuietoMin: Math.round(tiempoQuietoS / 60),
        paradaMasLargaMin: paradas.length ? Math.round(Math.max(...paradas.map((p) => p.duracionS)) / 60) : 0,
        callesNoRecorridas,
        incidencias: incidencias.length,
      },
      paradas,
      trayecto: posiciones,
      recorrido: posiciones,
      incidencias,
      lineaTiempo,
    };
  }
}
