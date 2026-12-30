-- SEED DEMO SIMULADO de WasiLimpia. Datos de ejemplo, NO reales.
-- Historia: Zona Mercado, camión U-12, franja 9:00-11:30.
-- Las claves de usuarios se crean desde la API (hash scrypt), no aquí.
INSERT INTO organizaciones (id, nombre) VALUES
  ('00000000-0000-0000-0000-000000000001', 'Organización demo WasiLimpia (simulado)')
ON CONFLICT (id) DO NOTHING;
INSERT INTO zonas (id, organizacion_id, nombre, slug, franja) VALUES
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000001', 'Zona Mercado', 'mercado', '9:00-11:30'),
  ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000001', 'Centro-Este', 'centro-este', '7:00-9:30')
ON CONFLICT (id) DO NOTHING;
INSERT INTO vehiculos (id, organizacion_id, codigo) VALUES
  ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000001', 'U-12')
ON CONFLICT (id) DO NOTHING;
INSERT INTO rutas (id, organizacion_id, zona_id, nombre, version, estado) VALUES
  ('00000000-0000-0000-0000-000000000301', '00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000101', 'Ruta Mercado', 1, 'publicada')
ON CONFLICT (id) DO NOTHING;
INSERT INTO paradas_ruta (ruta_id, orden, nombre, ubicacion) VALUES
  ('00000000-0000-0000-0000-000000000301', 1, 'Mercado Central', ST_SetSRID(ST_MakePoint(-75.2115, -12.0712), 4326)),
  ('00000000-0000-0000-0000-000000000301', 2, 'Jr. Cusco', ST_SetSRID(ST_MakePoint(-75.2081, -12.0684), 4326)),
  ('00000000-0000-0000-0000-000000000301', 3, 'Casa vecina demo', ST_SetSRID(ST_MakePoint(-75.2049, -12.0651), 4326))
ON CONFLICT (ruta_id, orden) DO NOTHING;
