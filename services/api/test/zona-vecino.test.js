const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolverZona } = require('../dist/zonas/resolucion-zona');
const { ZonasController } = require('../dist/zonas/zonas.controller');
const { AuthController } = require('../dist/auth/auth.controller');
const { ConfiguracionService } = require('../dist/configuracion/configuracion.service');
const { Almacen } = require('../dist/datos/almacen');

// Casa vecina demo / Zona Mercado, Huancayo (seed).
const MERCADO = { lat: -12.0651, lng: -75.2049 };
// Lima: lejos de toda ruta de Huancayo.
const FUERA = { lat: -12.0464, lng: -77.0428 };

function controladores(almacen = new Almacen()) {
  const configuracion = new ConfiguracionService(almacen);
  return {
    almacen, configuracion,
    zonas: new ZonasController(almacen, configuracion),
    auth: new AuthController(almacen, configuracion),
  };
}
const vecinoJwt = { sub: 'usr-vecino', rol: 'vecino', organizacionId: 'org-demo', correo: 'vecino@wasilimpia.local' };

test('resolución: punto sobre la Ruta Mercado asigna Zona Mercado a 0 m', () => {
  const { almacen } = controladores();
  const r = resolverZona(MERCADO, almacen.zonas, almacen.rutas, 1000);
  assert.equal(r.dentroCobertura, true);
  assert.equal(r.zona.id, 'zona-mercado');
  assert.equal(r.rutaId, 'ruta-mercado-v1');
  assert.equal(r.distanciaM, 0);
  assert.equal(r.paradaMasCercana.nombre, 'Casa vecina demo');
  assert.equal(r.paradaMasCercana.distanciaM, 0);
  assert.equal(r.zonasDisponibles.length, 4);
  assert.equal(r.zonasDisponibles[0].id, 'zona-mercado');
  const distancias = r.zonasDisponibles.map((z) => z.distanciaM);
  assert.deepEqual(distancias, [...distancias].sort((a, b) => a - b));
});

test('resolución: fuera de cobertura no asigna y lista zonas para elegir manual', () => {
  const { almacen } = controladores();
  const r = resolverZona(FUERA, almacen.zonas, almacen.rutas, 1000);
  assert.equal(r.dentroCobertura, false);
  assert.equal(r.zona, null);
  assert.ok(r.distanciaM > 100000, `distancia ${r.distanciaM}`);
  assert.equal(r.zonasDisponibles.length, 4);
  assert.ok(r.zonasDisponibles.every((z) => z.distanciaM > 1000));
});

test('resolución: radio chico excluye y radio grande incluye el mismo punto', () => {
  const { almacen } = controladores();
  // ~300 m al norte de la casa demo: cerca de la ruta, pero no encima.
  const cerca = { lat: MERCADO.lat + 0.0027, lng: MERCADO.lng };
  const conRadioChico = resolverZona(cerca, almacen.zonas, almacen.rutas, 50);
  assert.equal(conRadioChico.dentroCobertura, false);
  assert.ok(conRadioChico.distanciaM > 50 && conRadioChico.distanciaM < 400);
  const conRadioGrande = resolverZona(cerca, almacen.zonas, almacen.rutas, 1000);
  assert.equal(conRadioGrande.dentroCobertura, true);
  assert.equal(conRadioGrande.zona.id, 'zona-mercado');
});

test('resolución: borradores/archivadas no asignan; zona sin ruta publicada va con distancia null', () => {
  const zonas = [
    { id: 'z-borrador', organizacionId: 'o', nombre: 'Borrador', slug: 'b', franja: '7:00-9:30' },
    { id: 'z-sin-ruta', organizacionId: 'o', nombre: 'Sin ruta', slug: 's', franja: '7:00-9:30' },
  ];
  const rutas = [{
    id: 'r1', organizacionId: 'o', zonaId: 'z-borrador', nombre: 'R', version: 1,
    estado: 'borrador', trazado: [MERCADO], paradas: [{ id: 'p1', orden: 1, nombre: 'P', ...MERCADO }],
  }];
  const r = resolverZona(MERCADO, zonas, rutas, 1000);
  assert.equal(r.dentroCobertura, false);
  assert.equal(r.zona, null);
  assert.equal(r.distanciaM, null);
  assert.deepEqual(r.zonasDisponibles.map((z) => z.distanciaM), [null, null]);
});

test('endpoint resolver usa coberturaZonaRadioM de configuración y acepta radioM', () => {
  const { zonas, configuracion } = controladores();
  assert.equal(configuracion.obtener().coberturaZonaRadioM, 1000);
  const r = zonas.resolver({ ...MERCADO });
  assert.equal(r.radioM, 1000);
  assert.equal(r.zona.id, 'zona-mercado');
  const fuera = zonas.resolver({ ...FUERA, radioM: 500 });
  assert.equal(fuera.radioM, 500);
  assert.equal(fuera.dentroCobertura, false);
  // La configuración se puede cambiar y el endpoint la sigue.
  configuracion.guardar({ coberturaZonaRadioM: 200 });
  assert.equal(zonas.resolver({ ...MERCADO }).radioM, 200);
  assert.throws(() => configuracion.guardar({ coberturaZonaRadioM: 0 }), /mayor que 0/);
});

test('guardar casa: resuelve zona sola, conserva dirección y se ve en /auth/yo', () => {
  const { auth } = controladores();
  const guardada = auth.guardarCasa({ ...MERCADO }, vecinoJwt);
  assert.equal(guardada.casa.zonaId, 'zona-mercado');
  assert.equal(guardada.casa.direccion, 'Jr. Cusco 123 (simulado)');
  assert.equal(guardada.dentroCobertura, true);
  assert.equal(guardada.distanciaM, 0);
  assert.equal(auth.yo(vecinoJwt).casa.zonaId, 'zona-mercado');
});

test('guardar casa: fuera de cobertura sin zonaId da 400; con zonaId manual guarda', () => {
  const { auth } = controladores();
  assert.throws(() => auth.guardarCasa({ ...FUERA }, vecinoJwt), /fuera de la cobertura/);
  const manual = auth.guardarCasa(
    { ...FUERA, direccion: 'Casa lejos', zonaId: 'zona-ronda-norte' }, vecinoJwt,
  );
  assert.equal(manual.casa.zonaId, 'zona-ronda-norte');
  assert.equal(manual.casa.direccion, 'Casa lejos');
  assert.equal(manual.dentroCobertura, false);
  assert.throws(
    () => auth.guardarCasa({ ...MERCADO, zonaId: 'zona-que-no-existe' }, vecinoJwt),
    /Zona no encontrada/,
  );
});
