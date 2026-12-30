-- WasiLimpia 003: turnos y posiciones GPS (teléfono o rastreador)
CREATE TABLE IF NOT EXISTS turnos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid NOT NULL REFERENCES organizaciones(id),
  ruta_id uuid NOT NULL REFERENCES rutas(id),
  vehiculo_id uuid NOT NULL REFERENCES vehiculos(id),
  conductor_id uuid NOT NULL REFERENCES conductores(id),
  estado text NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo','pausado','cerrado')),
  fecha_servicio date NOT NULL,
  inicio timestamptz NOT NULL DEFAULT now(),
  fin timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_turno_abierto_por_vehiculo
  ON turnos (vehiculo_id) WHERE estado <> 'cerrado';

CREATE TABLE IF NOT EXISTS posiciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  turno_id uuid NOT NULL REFERENCES turnos(id) ON DELETE CASCADE,
  ubicacion geography(Point, 4326) NOT NULL,
  velocidad_kmh numeric(6,2) NOT NULL CHECK (velocidad_kmh >= 0),
  rumbo numeric(5,2),
  precision_m numeric(8,2),
  fuente text NOT NULL CHECK (fuente IN ('telefono','rastreador')),
  registrada_en timestamptz NOT NULL,
  recibida_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_posiciones_turno_fecha ON posiciones (turno_id, registrada_en);
CREATE INDEX IF NOT EXISTS idx_posiciones_ubicacion ON posiciones USING gist (ubicacion);

CREATE TABLE IF NOT EXISTS paradas_detectadas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  turno_id uuid NOT NULL REFERENCES turnos(id) ON DELETE CASCADE,
  inicio timestamptz NOT NULL,
  fin timestamptz NOT NULL,
  duracion_s integer NOT NULL,
  ubicacion geography(Point, 4326) NOT NULL,
  muestras integer NOT NULL
);
