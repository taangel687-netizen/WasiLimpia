-- WasiLimpia 002: zonas, rutas versionadas y flota
CREATE TABLE IF NOT EXISTS zonas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid NOT NULL REFERENCES organizaciones(id),
  nombre text NOT NULL,
  slug text NOT NULL,
  franja text NOT NULL,
  UNIQUE (organizacion_id, slug)
);
CREATE TABLE IF NOT EXISTS rutas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid NOT NULL REFERENCES organizaciones(id),
  zona_id uuid NOT NULL REFERENCES zonas(id),
  nombre text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  estado text NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','publicada','archivada')),
  creada_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (zona_id, nombre, version)
);
CREATE TABLE IF NOT EXISTS paradas_ruta (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ruta_id uuid NOT NULL REFERENCES rutas(id) ON DELETE CASCADE,
  orden integer NOT NULL,
  nombre text NOT NULL,
  ubicacion geography(Point, 4326) NOT NULL,
  UNIQUE (ruta_id, orden)
);
CREATE INDEX IF NOT EXISTS idx_paradas_ruta_ubicacion ON paradas_ruta USING gist (ubicacion);
CREATE TABLE IF NOT EXISTS vehiculos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid NOT NULL REFERENCES organizaciones(id),
  codigo text NOT NULL,
  placa text,
  rastreador_id text,
  activo boolean NOT NULL DEFAULT true,
  UNIQUE (organizacion_id, codigo)
);
CREATE TABLE IF NOT EXISTS conductores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL UNIQUE REFERENCES usuarios(id),
  nombre text NOT NULL,
  licencia text,
  activo boolean NOT NULL DEFAULT true
);
