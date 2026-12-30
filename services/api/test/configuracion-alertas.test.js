const { test } = require('node:test');
const assert = require('node:assert/strict');
const { distanciaATrazadoM } = require('../dist/comun/geo');
const { hoyLima, instanteLima, sumarDias } = require('../dist/comun/fechas');
const {
  configuracionPorDefecto, etiquetaFranja, validarConfiguracion,
} = require('../dist/configuracion/configuracion');
const { ConfiguracionService } = require('../dist/configuracion/configuracion.service');
const { AlertasService } = require('../dist/alertas/alertas.service');
const { PlanificacionService } = require('../dist/planificacion/planificacion.service');
const { ConductorService } = require('../dist/conductor/conductor.service');
const { expandirFechas } = require('../dist/planificacion/recurrencia');
const { Almacen } = require('../dist/datos/almacen');

function servicios(almacen = new Almacen()) {
  const configuracion = new ConfiguracionService(almacen);
  const alertas = new AlertasService(almacen, configuracion);
  const planificacion = new PlanificacionService(almacen, configuracion);
  const conductor = new ConductorService(almacen, configuracion, planificacion);
  return { almacen, configuracion, alertas, planificacion, conductor };
}

test('etiqueta de franja calza con los datos existentes (sin cero inicial)', () => {
  assert.equal(etiquetaFranja('07:00', '09:30'), '7:00-9:30');
  assert.equal(etiquetaFranja('09:00', '11:30'), '9:00-11:30');
  assert.equal(etiquetaFranja('11:30', '14:00'), '11:30-14:00');
  const { configuracion } = servicios();
  const config = configuracion.obtener();
  assert.deepEqual(config.diasServicio, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(
    config.franjas.map((f) => f.etiqueta),
    ['7:00-9:30', '9:00-11:30', '11:30-14:00', '14:00-16:30'],
  );
  assert.equal(config.recordatorioConductorMin, 60);
});

test('validación de configuración: horas, duplicadas, umbrales, días, zona', () => {
  const actual = configuracionPorDefecto('org', 'Org');
  const id = () => 'id-nuevo';
  const ok = validarConfiguracion({ desvioRutaAlertaM: 200 }, actual, id);
  assert.equal(ok.desvioRutaAlertaM, 200);
  assert.equal(ok.sinSenalAlertaMin, 10); // campo ausente se queda
  assert.throws(
    () => validarConfiguracion({ franjas: [{ nombre: 'X', horaInicio: '9:00', horaFin: '11:30' }] }, actual, id),
    /horaInicio debe ser una hora HH:MM/,
  );
  assert.throws(
    () => validarConfiguracion({ franjas: [{ nombre: 'X', horaInicio: '11:30', horaFin: '09:00' }] }, actual, id),
    /debe empezar antes de terminar/,
  );
  assert.throws(
    () => validarConfiguracion({
      franjas: [
        { nombre: 'A', horaInicio: '07:00', horaFin: '09:30' },
        { nombre: 'B', horaInicio: '07:00', horaFin: '09:30' },
      ],
    }, actual, id),
    /mismo horario 7:00-9:30/,
  );
  assert.throws(() => validarConfiguracion({ desvioRutaAlertaM: 0 }, actual, id), /mayor que 0/);
  assert.throws(() => validarConfiguracion({ velocidadMaximaKmh: 999 }, actual, id), /hasta 200/);
  assert.throws(() => validarConfiguracion({ diasServicio: [1, 8] }, actual, id), /1 \(lunes\) al 7/);
  assert.throws(() => validarConfiguracion({ diasServicio: [] }, actual, id), /al menos un día/);
  assert.throws(() => validarConfiguracion({ zonaHoraria: '' }, actual, id), /no puede ir vacío/);
  assert.throws(() => validarConfiguracion({ zonaHoraria: 'No/Existe' }, actual, id), /no es una zona horaria válida/);
  assert.throws(() => validarConfiguracion({ recordatorioConductorMin: -5 }, actual, id), /mayor que 0/);
});

test('guardar configuración renombra la organización', () => {
  const { almacen, configuracion } = servicios();
  const guardada = configuracion.guardar({ nombreOrganizacion: 'Municipalidad de Prueba' });
  assert.equal(guardada.nombreOrganizacion, 'Municipalidad de Prueba');
  assert.equal(almacen.organizaciones[0].nombre, 'Municipalidad de Prueba');
  assert.equal(configuracion.obtener().nombreOrganizacion, 'Municipalidad de Prueba');
});

test('distancia punto-trazado: sobre la línea ~0, desviado ~300 m, tope en extremos', () => {
  const trazado = [{ lat: -12.065, lng: -75.21 }, { lat: -12.065, lng: -75.2 }];
  assert.ok(distanciaATrazadoM({ lat: -12.065, lng: -75.205 }, trazado) < 1);
  const desviado = distanciaATrazadoM({ lat: -12.065 + 0.0027, lng: -75.205 }, trazado);
  assert.ok(desviado > 280 && desviado < 320, `desviado ${desviado}`);
  // Más allá del extremo: mide al extremo, no a la prolongación de la línea.
  const extremo = distanciaATrazadoM({ lat: -12.065, lng: -75.19 }, trazado);
  assert.ok(extremo > 1000 && extremo < 1200, `extremo ${extremo}`);
  assert.equal(distanciaATrazadoM({ lat: 0, lng: 0 }, []), Number.POSITIVE_INFINITY);
});

test('seed demo: 1 alerta fuera_de_ruta (U-12) + 1 sin_senal (U-07), sin duplicar', () => {
  const { almacen, alertas } = servicios();
  const activas = alertas.activas();
  assert.equal(activas.length, 2);
  const desvio = activas.find((a) => a.tipo === 'fuera_de_ruta');
  const sinSenal = activas.find((a) => a.tipo === 'sin_senal');
  assert.equal(desvio.vehiculoCodigo, 'U-12');
  assert.ok(desvio.valorMedido > 150 && desvio.umbral === 150 && desvio.unidad === 'm');
  assert.equal(sinSenal.vehiculoCodigo, 'U-07');
  assert.ok(sinSenal.valorMedido > 10 && sinSenal.umbral === 10 && sinSenal.unidad === 'min');
  // Segunda evaluación: mismas alertas, ninguna notificación nueva.
  const notificaciones = almacen.notificaciones.filter((n) => n.tipo === 'alerta').length;
  assert.equal(notificaciones, 2);
  assert.deepEqual(alertas.activas().map((a) => a.id).sort(), activas.map((a) => a.id).sort());
  assert.equal(almacen.notificaciones.filter((n) => n.tipo === 'alerta').length, 2);
});

test('alerta se reconoce, no se duplica y se auto-resuelve al volver a ruta / señal', () => {
  const { almacen, alertas } = servicios();
  const [desvio, sinSenal] = [
    alertas.activas().find((a) => a.tipo === 'fuera_de_ruta'),
    alertas.activas().find((a) => a.tipo === 'sin_senal'),
  ];
  alertas.reconocer(desvio.id);
  assert.equal(alertas.activas().find((a) => a.id === desvio.id).estado, 'reconocida');
  // El U-12 vuelve al trazado con posición reciente: desvío se resuelve solo.
  almacen.posiciones.push({
    id: 'pos-vuelta', turnoId: 'turno-demo-1', lat: -12.0672, lng: -75.2068,
    velocidadKmh: 10, fuente: 'telefono',
    registradaEn: new Date().toISOString(), recibidaEn: new Date().toISOString(),
  });
  let activas = alertas.activas();
  assert.equal(activas.length, 1);
  const resuelta = almacen.alertas.find((a) => a.id === desvio.id);
  assert.equal(resuelta.estado, 'resuelta');
  assert.equal(resuelta.resolucion, 'automatica');
  // El U-07 vuelve a enviar señal sobre su ruta: sin_senal se resuelve solo.
  almacen.posiciones.push({
    id: 'pos-senal', turnoId: 'turno-demo-2', lat: -12.0665, lng: -75.1955,
    velocidadKmh: 12, fuente: 'rastreador',
    registradaEn: new Date().toISOString(), recibidaEn: new Date().toISOString(),
  });
  activas = alertas.activas();
  assert.equal(activas.length, 0);
  assert.equal(almacen.alertas.find((a) => a.id === sinSenal.id).resolucion, 'automatica');
  assert.throws(() => alertas.reconocer(desvio.id), /ya está resuelta/);
});

test('expansión de recurrencia: diaria, laborables, semanal, horizonte y una_vez', () => {
  // 2026-12-30 es miércoles; 2027-01-02 sábado, 01-03 domingo, 01-04 lunes.
  const rango = { fechaInicio: '2026-12-30', fechaFin: '2027-01-03' };
  assert.deepEqual(
    expandirFechas({ frecuencia: 'diaria', ...rango }, '2026-12-30', [1, 2, 3, 4, 5, 6]),
    ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'], // respeta diasServicio: sin domingo
  );
  assert.deepEqual(
    expandirFechas({ frecuencia: 'laborables', ...rango }, '2026-12-30', [1, 2, 3, 4, 5, 6]),
    ['2026-12-30', '2026-12-31', '2027-01-01'],
  );
  assert.deepEqual(
    expandirFechas(
      { frecuencia: 'semanal', diasSemana: [1, 3], fechaInicio: '2026-12-28', fechaFin: '2027-01-04' },
      '2026-12-28', [1, 2, 3, 4, 5, 6, 7],
    ),
    ['2026-12-28', '2026-12-30', '2027-01-04'],
  );
  const horizonte = expandirFechas(
    { frecuencia: 'diaria', fechaInicio: '2026-12-30' }, '2026-12-30', [1, 2, 3, 4, 5, 6, 7],
  );
  assert.equal(horizonte.length, 30);
  assert.equal(horizonte[29], '2027-01-28');
  // una_vez respeta la fecha explícita aunque no sea día de servicio.
  assert.deepEqual(
    expandirFechas({ frecuencia: 'una_vez', fechaInicio: '2027-01-03' }, '2026-12-30', [1, 2, 3, 4, 5, 6]),
    ['2027-01-03'],
  );
});

test('periódica: publicar genera turnos por fecha y republicar no duplica', () => {
  const { almacen, configuracion, planificacion } = servicios();
  configuracion.guardar({ diasServicio: [1, 2, 3, 4, 5, 6, 7] });
  const hoy = hoyLima();
  const creada = planificacion.crear({
    franja: '7:00-9:30', rutaId: 'ruta-centro-norte-v1', vehiculoId: 'veh-u21',
    conductorId: 'cond-3', frecuencia: 'diaria',
    fechaInicio: sumarDias(hoy, 1), fechaFin: sumarDias(hoy, 3),
  }, 'org-demo');
  assert.deepEqual(creada.conflictos, []);
  assert.equal(creada.confirmacionConductor, 'pendiente');
  const publicada = planificacion.publicar(creada.id);
  assert.equal(publicada.turnosGenerados.length, 3);
  const avisoConductor = almacen.notificaciones.find(
    (n) => n.titulo === 'Nueva asignación' && n.usuarioId === 'usr-conductor-3',
  );
  assert.ok(avisoConductor && avisoConductor.audiencia === 'usuario');
  assert.ok(publicada.turnosGenerados.every((t) => t.estado === 'programado' && !t.yaExistia));
  const turnosAntes = almacen.turnos.length;
  const republicada = planificacion.publicar(creada.id);
  assert.equal(republicada.turnosGenerados.length, 3);
  assert.ok(republicada.turnosGenerados.every((t) => t.yaExistia));
  assert.equal(almacen.turnos.length, turnosAntes);
});

test('conflicto por fecha: genera las fechas libres y lista las que chocan', () => {
  const { configuracion, planificacion } = servicios();
  configuracion.guardar({ diasServicio: [1, 2, 3, 4, 5, 6, 7] });
  const hoy = hoyLima();
  const base = {
    franja: '7:00-9:30', rutaId: 'ruta-centro-norte-v1', conductorId: 'cond-3',
    frecuencia: 'diaria', fechaInicio: sumarDias(hoy, 1),
  };
  const primera = planificacion.crear(
    { ...base, vehiculoId: 'veh-u21', fechaFin: sumarDias(hoy, 3) }, 'org-demo',
  );
  planificacion.publicar(primera.id);
  // Mismo conductor y franja, rango más largo: 3 fechas chocan, 2 quedan libres.
  const segunda = planificacion.crear(
    { ...base, vehiculoId: 'veh-u03', fechaFin: sumarDias(hoy, 5) }, 'org-demo',
  );
  assert.equal(segunda.conflictos.length, 3);
  const publicada = planificacion.publicar(segunda.id);
  assert.equal(publicada.turnosGenerados.length, 2);
  assert.equal(publicada.conflictos.length, 3);
  assert.match(publicada.conflictos[0].motivo, /conductor ya está asignado/);
});

test('conductor: mis-asignaciones, confirmar/rechazar solo el dueño', () => {
  const { almacen, conductor } = servicios();
  const mias = conductor.misAsignaciones('usr-conductor');
  const periodica = mias.filter((m) => m.asignacionId === 'asig-demo-periodica');
  assert.ok(periodica.length >= 1, 'la periódica laborables se ve como conductor');
  assert.equal(periodica[0].confirmacionConductor, 'pendiente');
  assert.ok(periodica[0].paradas.length >= 1 && periodica[0].turnoId);
  assert.equal(periodica[0].estadoTurno, 'programado');
  assert.throws(
    () => conductor.confirmar('usr-conductor-2', 'asig-demo-periodica'),
    /es de otro conductor/,
  );
  const confirmada = conductor.confirmar('usr-conductor', 'asig-demo-periodica');
  assert.equal(confirmada.confirmacionConductor, 'confirmada');
  assert.ok(almacen.turnos
    .filter((t) => t.asignacionId === 'asig-demo-periodica')
    .every((t) => t.confirmacionConductor === 'confirmada'));
  const rechazada = conductor.rechazar('usr-conductor', 'asig-demo-periodica');
  assert.equal(rechazada.confirmacionConductor, 'rechazada');
});

test('conductor: iniciar su turno programado de hoy; otro conductor no puede', () => {
  const { almacen, conductor } = servicios();
  const turno = almacen.turnos.find((t) => t.asignacionId === 'asig-demo-periodica');
  // Futuro: aún no se puede iniciar.
  assert.throws(() => conductor.iniciarTurno('usr-conductor', turno.id), /aún no se puede iniciar/);
  // Se trae a hoy y se cierra el turno activo del mismo vehículo (demo).
  turno.fechaServicio = hoyLima();
  almacen.turnos.find((t) => t.id === 'turno-demo-1').estado = 'cerrado';
  assert.throws(() => conductor.iniciarTurno('usr-conductor-2', turno.id), /es de otro conductor/);
  const iniciado = conductor.iniciarTurno('usr-conductor', turno.id);
  assert.equal(iniciado.estado, 'activo');
  assert.throws(() => conductor.iniciarTurno('usr-conductor', turno.id), /Solo se inicia un turno programado/);
});

test('recordatorio al conductor: una sola vez por fecha dentro de la ventana', () => {
  const { almacen, planificacion } = servicios();
  const hoy = hoyLima();
  const asignacion = almacen.asignaciones.find((a) => a.id === 'asig-demo-1');
  asignacion.franja = '8:30-11:30'; // empieza 30 min después de las 8:00
  const aLasOcho = new Date(instanteLima(hoy, 8 * 60));
  assert.equal(planificacion.revisarRecordatorios(aLasOcho), 1);
  assert.equal(planificacion.revisarRecordatorios(aLasOcho), 0);
  const recordatorio = almacen.notificaciones.find((n) => n.titulo === 'Recordatorio de turno');
  assert.equal(recordatorio.usuarioId, 'usr-conductor');
  assert.equal(recordatorio.audiencia, 'usuario');
});
