-- WasiLimpia 005: estado de la API, planificación, notificaciones,
-- ciudadanía, control de flota y turno programado.
--
-- Por qué estado_api: la API trabaja con ids de texto ('zona-mercado',
-- uuid, etc.) y colecciones completas en memoria. Con DATABASE_URL, el
-- almacén carga/persiste cada colección como JSONB en estado_api (fuente
-- operativa) y además escribe un espejo relacional (upsert, sin borrar) en
-- las tablas 001-005 con uuid determinista derivado del id de texto.
-- La API crea estado_api sola si falta; el resto de esta migración se
-- aplica con psql como las anteriores para que el espejo relacional viva.

CREATE TABLE IF NOT EXISTS estado_api (
  coleccion text PRIMARY KEY,
  datos jsonb NOT NULL,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE estado_api IS
  'Estado operativo de la API: una fila JSONB por colección (ver services/api/src/datos/persistencia.ts).';

-- Turno programado: lo crea publicar una asignación de franja futura.
ALTER TABLE turnos DROP CONSTRAINT IF EXISTS turnos_estado_check;
ALTER TABLE turnos ADD CONSTRAINT turnos_estado_check
  CHECK (estado IN ('programado','activo','pausado','cerrado'));
ALTER TABLE turnos ADD COLUMN IF NOT EXISTS franja text;

-- Error conocido de la estimación (para error promedio / precisión del panel IA).
ALTER TABLE estimaciones_eta ADD COLUMN IF NOT EXISTS error_min numeric(6,2);

-- Control de vehículos: capacidad, fuente GPS y conductor habitual.
ALTER TABLE vehiculos ADD COLUMN IF NOT EXISTS capacidad_kg numeric(8,2);
ALTER TABLE vehiculos ADD COLUMN IF NOT EXISTS fuente_gps text NOT NULL DEFAULT 'telefono'
  CHECK (fuente_gps IN ('telefono','rastreador'));
-- conductores se crea en 002; la FK va después de asegurar la tabla.
ALTER TABLE vehiculos ADD COLUMN IF NOT EXISTS conductor_id uuid REFERENCES conductores(id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_vehiculos_placa_unica
  ON vehiculos (upper(placa)) WHERE placa IS NOT NULL;

-- Conductor sin usuario (se le crea usuario solo si viene correo) y licencia única.
ALTER TABLE conductores ALTER COLUMN usuario_id DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_conductores_licencia_unica
  ON conductores (upper(licencia)) WHERE licencia IS NOT NULL;

-- Asignaciones de planificación: ruta publicada + conductor + vehículo.
-- Al publicar se crea el turno (turno_id) que se ve en operación/turnos.
CREATE TABLE IF NOT EXISTS asignaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid NOT NULL REFERENCES organizaciones(id),
  fecha date NOT NULL,
  franja text NOT NULL,
  ruta_id uuid NOT NULL REFERENCES rutas(id),
  vehiculo_id uuid NOT NULL REFERENCES vehiculos(id),
  conductor_id uuid NOT NULL REFERENCES conductores(id),
  estado text NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','publicada')),
  turno_id uuid REFERENCES turnos(id),
  creada_en timestamptz NOT NULL DEFAULT now(),
  publicada_en timestamptz
);
CREATE INDEX IF NOT EXISTS idx_asignaciones_fecha_franja ON asignaciones (fecha, franja);

-- Notificaciones generadas por eventos (incidencia, aviso, turno, planificación).
CREATE TABLE IF NOT EXISTS notificaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid NOT NULL REFERENCES organizaciones(id),
  usuario_id uuid REFERENCES usuarios(id),
  audiencia text NOT NULL DEFAULT 'operacion' CHECK (audiencia IN ('operacion','usuario')),
  titulo text NOT NULL,
  mensaje text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('incidencia','aviso','turno','planificacion','sistema')),
  leida boolean NOT NULL DEFAULT false,
  creada_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notificaciones_creada ON notificaciones (creada_en DESC);

-- Publicaciones para la ciudadanía por zona.
CREATE TABLE IF NOT EXISTS publicaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid NOT NULL REFERENCES organizaciones(id),
  zona_id uuid NOT NULL REFERENCES zonas(id),
  autor_id uuid REFERENCES usuarios(id),
  autor text NOT NULL,
  titulo text NOT NULL,
  mensaje text NOT NULL,
  creada_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_publicaciones_zona ON publicaciones (zona_id, creada_en DESC);

-- Editor de rutas trazable: polilínea del trazado sobre el mapa (jsonb de
-- puntos {lat,lng}), franja propia de la ruta y distancia calculada en
-- servidor desde el trazado (haversine) cuando no viene.
ALTER TABLE rutas ADD COLUMN IF NOT EXISTS franja text;
ALTER TABLE rutas ADD COLUMN IF NOT EXISTS trazado jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE rutas ADD COLUMN IF NOT EXISTS distancia_km numeric(8,2);
COMMENT ON COLUMN rutas.trazado IS 'Polilínea trazada en el editor de rutas: [{lat,lng}, ...] sobre calles reales.';
