const { test } = require('node:test');
const assert = require('node:assert/strict');
const { distanciaKm, detectarParadas } = require('../dist/comun/geo');
const { hashClave, verificarClave, firmarJwt, verificarJwt } = require('../dist/auth/seguridad');

test('distancia casa-camión de la demo es razonable', () => {
  const d = distanciaKm({ lat: -12.0684, lng: -75.2081 }, { lat: -12.0651, lng: -75.2049 });
  assert.ok(d > 0.4 && d < 0.7, `distancia ${d}`);
});

test('detecta parada quieta de 6 minutos y no la de 1 minuto', () => {
  const base = Date.parse('2026-12-30T09:00:00-05:00');
  const pos = (min, vel) => ({
    id: String(min), turnoId: 't', lat: -12.0684, lng: -75.2081, velocidadKmh: vel,
    fuente: 'telefono', registradaEn: new Date(base + min * 60000).toISOString(),
    recibidaEn: new Date(base).toISOString(),
  });
  const paradas = detectarParadas([pos(0, 12), pos(1, 0), pos(4, 0), pos(7, 0), pos(8, 14), pos(9, 0), pos(10, 0)], 2, 180);
  assert.equal(paradas.length, 1);
  assert.equal(paradas[0].duracionS, 360);
});

test('clave con hash scrypt verifica y rechaza la incorrecta', () => {
  const hash = hashClave('demo1234');
  assert.equal(verificarClave('demo1234', hash), true);
  assert.equal(verificarClave('otra', hash), false);
});

test('JWT firmado verifica y el manipulado no', () => {
  const token = firmarJwt({ sub: 'usr-admin', rol: 'admin', organizacionId: 'org-demo', correo: 'a@b.local' });
  assert.equal(verificarJwt(token).rol, 'admin');
  assert.equal(verificarJwt(token + 'x'), null);
});
