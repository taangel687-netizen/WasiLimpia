-- WasiLimpia 004: incidencias, avisos y estimaciones IA
CREATE TABLE IF NOT EXISTS incidencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid NOT NULL REFERENCES organizaciones(id),
  turno_id uuid REFERENCES turnos(id),
  zona_id uuid REFERENCES zonas(id),
  reportada_por uuid NOT NULL REFERENCES usuarios(id),
  tipo text NOT NULL,
  descripcion text NOT NULL,
  estado text NOT NULL DEFAULT 'abierta'
    CHECK (estado IN ('abierta','en_revision','resuelta','reabierta')),
  evidencia_nombre text,
  evidencia_url text,
  resolucion text,
  creada_en timestamptz NOT NULL DEFAULT now(),
  resuelta_en timestamptz
);
CREATE TABLE IF NOT EXISTS avisos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vecino_id uuid NOT NULL REFERENCES usuarios(id),
  turno_id uuid NOT NULL REFERENCES turnos(id),
  tipo text NOT NULL CHECK (tipo IN ('cercania','llegada','servicio')),
  mensaje text NOT NULL,
  eta_minutos numeric(6,2),
  leido boolean NOT NULL DEFAULT false,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_avisos_vecino ON avisos (vecino_id, creado_en DESC);
CREATE TABLE IF NOT EXISTS estimaciones_eta (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  turno_id uuid REFERENCES turnos(id),
  vecino_id uuid REFERENCES usuarios(id),
  zona text NOT NULL,
  distancia_km numeric(8,3) NOT NULL,
  velocidad_kmh numeric(6,2) NOT NULL,
  minutos numeric(6,2) NOT NULL,
  motor text NOT NULL,
  creada_en timestamptz NOT NULL DEFAULT now()
);
