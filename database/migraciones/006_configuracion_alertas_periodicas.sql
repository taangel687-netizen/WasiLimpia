-- WasiLimpia 006: configuración de la organización, alertas operativas y
-- asignaciones periódicas con confirmación del conductor.
--
-- Como en 005, la fuente operativa sigue siendo estado_api (una fila JSONB
-- por colección: configuraciones y alertas ya persisten ahí). Estas tablas
-- son el espejo relacional documental de esas colecciones; el espejo de
-- persistencia.ts todavía NO las escribe (itera solo las tablas conocidas
-- de 001-005, así que las colecciones nuevas no rompen nada). Aplicar esta
-- migración deja el esquema listo y además:
--   * permite el tipo de notificación 'alerta' en el espejo,
--   * corrige el índice de turno abierto: un vehículo puede tener varios
--     turnos programados futuros (asignación periódica), solo uno abierto.

CREATE TABLE IF NOT EXISTS configuracion_organizacion (
  organizacion_id uuid PRIMARY KEY REFERENCES organizaciones(id),
  nombre_organizacion text NOT NULL,
  zona_horaria text NOT NULL DEFAULT 'America/Lima',
  dias_servicio integer[] NOT NULL DEFAULT '{1,2,3,4,5,6}',
  franjas jsonb NOT NULL DEFAULT '[]'::jsonb,
  aviso_cercania_minutos numeric(8,2) NOT NULL DEFAULT 5,
  aviso_cercania_radio_m numeric(10,2) NOT NULL DEFAULT 500,
  tiempo_quieto_alerta_min numeric(8,2) NOT NULL DEFAULT 15,
  desvio_ruta_alerta_m numeric(10,2) NOT NULL DEFAULT 150,
  sin_senal_alerta_min numeric(8,2) NOT NULL DEFAULT 10,
  velocidad_maxima_kmh numeric(8,2) NOT NULL DEFAULT 60,
  recordatorio_conductor_min numeric(8,2) NOT NULL DEFAULT 60,
  actualizada_en timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE configuracion_organizacion IS
  'Horarios, días de servicio y umbrales de alerta/aviso por organización (GET/PUT /configuracion). Franjas: [{id,nombre,horaInicio,horaFin,activa,etiqueta}].';

CREATE TABLE IF NOT EXISTS alertas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizacion_id uuid NOT NULL REFERENCES organizaciones(id),
  turno_id uuid NOT NULL REFERENCES turnos(id),
  vehiculo_id uuid NOT NULL REFERENCES vehiculos(id),
  vehiculo_codigo text NOT NULL DEFAULT '',
  conductor_nombre text NOT NULL DEFAULT '',
  zona_nombre text NOT NULL DEFAULT '',
  ruta_nombre text NOT NULL DEFAULT '',
  franja text NOT NULL DEFAULT '',
  tipo text NOT NULL CHECK (tipo IN ('fuera_de_ruta','sin_senal','tiempo_quieto','velocidad_excesiva')),
  estado text NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa','reconocida','resuelta')),
  detalle text NOT NULL,
  valor_medido numeric(12,2) NOT NULL,
  umbral numeric(12,2) NOT NULL,
  unidad text NOT NULL,
  creada_en timestamptz NOT NULL DEFAULT now(),
  actualizada_en timestamptz NOT NULL DEFAULT now(),
  reconocida_en timestamptz,
  resuelta_en timestamptz,
  resolucion text CHECK (resolucion IN ('automatica','admin'))
);
-- Una sola alerta sin resolver por turno+tipo (el motor actualiza, no duplica).
CREATE UNIQUE INDEX IF NOT EXISTS idx_alertas_turno_tipo_abierta
  ON alertas (turno_id, tipo) WHERE estado <> 'resuelta';
CREATE INDEX IF NOT EXISTS idx_alertas_estado_creada
  ON alertas (estado, creada_en DESC);

-- Notificaciones de alerta para operación.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE tablename = 'notificaciones') THEN
    ALTER TABLE notificaciones DROP CONSTRAINT IF EXISTS notificaciones_tipo_check;
    ALTER TABLE notificaciones ADD CONSTRAINT notificaciones_tipo_check
      CHECK (tipo IN ('incidencia','aviso','turno','planificacion','sistema','alerta'));
  END IF;
END $$;

-- Asignación periódica + confirmación del conductor.
ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS frecuencia text NOT NULL DEFAULT 'una_vez'
  CHECK (frecuencia IN ('una_vez','diaria','semanal','laborables'));
ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS dias_semana integer[];
ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS fecha_inicio date;
ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS fecha_fin date;
ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS confirmacion_conductor text NOT NULL DEFAULT 'pendiente'
  CHECK (confirmacion_conductor IN ('pendiente','confirmada','rechazada'));
ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS confirmada_en timestamptz;
ALTER TABLE asignaciones ADD COLUMN IF NOT EXISTS ultimo_recordatorio_fecha date;

-- Turno: de qué asignación salió y confirmación heredada.
ALTER TABLE turnos ADD COLUMN IF NOT EXISTS asignacion_id uuid REFERENCES asignaciones(id);
ALTER TABLE turnos ADD COLUMN IF NOT EXISTS confirmacion_conductor text
  CHECK (confirmacion_conductor IN ('pendiente','confirmada','rechazada'));
-- Sin duplicar turno de la misma asignación en la misma fecha.
CREATE UNIQUE INDEX IF NOT EXISTS idx_turnos_asignacion_fecha
  ON turnos (asignacion_id, fecha_servicio) WHERE asignacion_id IS NOT NULL;
-- Varios programados futuros por vehículo sí; abierto (activo/pausado) solo uno.
DROP INDEX IF EXISTS idx_turno_abierto_por_vehiculo;
CREATE UNIQUE INDEX IF NOT EXISTS idx_turno_abierto_por_vehiculo
  ON turnos (vehiculo_id) WHERE estado IN ('activo','pausado');
