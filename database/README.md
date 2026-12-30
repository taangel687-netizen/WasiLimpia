# Base de datos de WasiLimpia (PostgreSQL + PostGIS, Neon)

Migraciones numeradas en `migraciones/` y seed demo **simulado** en `seed/`.

```bash
# Con la cadena de Neon solo en tu entorno local, nunca en el repo:
export DATABASE_URL='postgres://usuario:clave@host/base?sslmode=require'
for f in database/migraciones/*.sql; do psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"; done
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/seed/seed_demo_simulado.sql
```

Esquema: organizaciones, sedes, usuarios con rol y casa del vecino (geography),
zonas, rutas versionadas con paradas, vehículos (capacidad, fuente GPS
teléfono/rastreador, conductor habitual, código/placa únicos), conductores
(licencia única, usuario opcional), turnos (programado/activo/pausado/cerrado,
un turno abierto por vehículo), posiciones GPS con fuente
`telefono`/`rastreador` e índices GiST, paradas detectadas, incidencias con
evidencia, avisos, estimaciones ETA de la IA (con error conocido),
asignaciones de planificación (al publicar crean el turno), notificaciones
por eventos y publicaciones de ciudadanía.

La migración 005 agrega además `estado_api`: con `DATABASE_URL`, la API carga
y persiste ahí sus colecciones completas como JSONB (fuente operativa, ids de
texto) y escribe un espejo relacional en estas tablas con uuid determinista.
La API crea `estado_api` sola si falta; aplicar 001-005 hace que el espejo
relacional también viva. Sin `DATABASE_URL`, la API corre en memoria con seed
simulado y `GET /salud` lo reporta.
