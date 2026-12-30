const { test } = require('node:test');
const assert = require('node:assert/strict');
const { conflictoAsignacion, metricasPanelIa } = require('../dist/comun/contratos');
const { parseFranja, fechaLima, instanteLima, hoyLima } = require('../dist/comun/fechas');
const { uuidDe } = require('../dist/datos/persistencia');
const { Almacen } = require('../dist/datos/almacen');

test('franja se parsea y normaliza; fecha Lima e instante Lima cuadran', () => {
  assert.deepEqual(parseFranja('09:00 - 11:30'), { inicioMin: 540, finMin: 690, texto: '9:00-11:30' });
  assert.equal(parseFranja('11:30-9:00'), null);
  assert.equal(fechaLima('2026-12-30T16:00:00.000Z'), '2026-12-30'); // 11:00 en Lima
  assert.equal(instanteLima('2026-12-30', 540), '2026-12-30T14:00:00.000Z'); // 9:00 Lima = 14:00 UTC
});

test('conflicto de asignación: conductor, vehículo y turno abierto de la franja', () => {
  const zonas = [{ id: 'z1', organizacionId: 'o', nombre: 'Zona Mercado', slug: 'mercado', franja: '9:00-11:30' }];
  const rutas = [{ id: 'r1', organizacionId: 'o', zonaId: 'z1', nombre: 'Ruta Mercado', version: 1, estado: 'publicada', paradas: [] }];
  const asignaciones = [{
    id: 'a1', organizacionId: 'o', fecha: '2026-12-31', franja: '9:00-11:30',
    rutaId: 'r1', vehiculoId: 'veh-u12', conductorId: 'cond-1', estado: 'borrador', creadaEn: '',
  }];
  const pedido = { fecha: '2026-12-31', franja: '09:00-11:30', vehiculoId: 'veh-u07', conductorId: 'cond-1' };
  assert.match(conflictoAsignacion(pedido, asignaciones, [], rutas, zonas), /conductor ya está asignado/);
  assert.match(
    conflictoAsignacion({ ...pedido, conductorId: 'cond-2', vehiculoId: 'veh-u12' }, asignaciones, [], rutas, zonas),
    /vehículo ya está asignado/,
  );
  assert.equal(
    conflictoAsignacion({ ...pedido, conductorId: 'cond-2' }, asignaciones, [], rutas, zonas), null,
  );
  const turnos = [{
    id: 't1', organizacionId: 'o', rutaId: 'r1', vehiculoId: 'veh-u07', conductorId: 'cond-9',
    estado: 'activo', inicio: '', fechaServicio: '2026-12-31',
  }];
  assert.match(
    conflictoAsignacion({ ...pedido, conductorId: 'cond-2' }, [], turnos, rutas, zonas),
    /vehículo ya tiene un turno activo/,
  );
});

test('métricas del panel IA desde estimaciones con error', () => {
  const hoy = hoyLima();
  const est = (zona, errorMin, creadaEn) => ({
    id: zona + errorMin, zona, distanciaKm: 1, velocidadKmh: 12, minutos: 5,
    motor: 'mindspore', creadaEn, errorMin,
  });
  const ahora = new Date().toISOString();
  const m = metricasPanelIa([
    est('mercado', -1, ahora), est('mercado', 2, ahora), est('mercado', 5, ahora),
    est('centro-este', -4, ahora),
  ], hoy);
  assert.equal(m.errorPromedioMin, 3);
  assert.equal(m.precisionZonaMercado, 67); // 2 de 3 con |error| <= 3
  assert.equal(m.estimacionesHoy, 4);
  assert.equal(m.motor, 'mindspore');
});

test('uuidDe es estable y deja pasar uuid reales', () => {
  assert.equal(uuidDe('zona-mercado'), uuidDe('zona-mercado'));
  assert.match(uuidDe('zona-mercado'), /^[0-9a-f-]{36}$/);
  const real = '00000000-0000-0000-0000-000000000101';
  assert.equal(uuidDe(real), real);
});

test('seed coherente: varios turnos auditables, flota, asignaciones sin conflicto', () => {
  const a = new Almacen();
  const cerrados = a.turnos.filter((t) => t.estado === 'cerrado');
  const activos = a.turnos.filter((t) => t.estado === 'activo');
  assert.ok(cerrados.length >= 4, `cerrados ${cerrados.length}`);
  assert.ok(activos.length >= 2, `activos ${activos.length}`);
  assert.ok(new Set(a.turnos.map((t) => t.rutaId)).size >= 4, 'rutas distintas');
  for (const turno of a.turnos) {
    // Los programados (asignación periódica futura) aún no tienen GPS.
    if (turno.estado === 'programado') continue;
    assert.ok(a.posiciones.some((p) => p.turnoId === turno.id), `posiciones de ${turno.id}`);
  }
  // Coordenadas reales de Huancayo (centro aprox. -12.065, -75.205).
  for (const p of a.posiciones) {
    assert.ok(p.lat > -12.09 && p.lat < -12.03, `lat ${p.lat}`);
    assert.ok(p.lng > -75.23 && p.lng < -75.18, `lng ${p.lng}`);
  }
  const u12 = a.vehiculos.find((v) => v.codigo === 'U-12');
  assert.equal(u12.fuenteGps, 'telefono');
  assert.ok(u12.capacidadKg > 0 && u12.conductorId);
  assert.ok(a.notificaciones.length >= 3 && a.publicaciones.length >= 2);
  assert.ok(a.asignaciones.some((x) => x.estado === 'publicada' && x.turnoId));
  for (const asig of a.asignaciones) {
    const conflicto = conflictoAsignacion(
      { fecha: asig.fecha, franja: asig.franja, vehiculoId: asig.vehiculoId, conductorId: asig.conductorId },
      a.asignaciones, a.turnos, a.rutas, a.zonas, asig.id,
    );
    // La asignación publicada convive con su propio turno; el resto no choca.
    if (!asig.turnoId) assert.equal(conflicto, null, `${asig.id}: ${conflicto}`);
  }
});
