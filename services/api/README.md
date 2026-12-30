# API de WasiLimpia (NestJS + Fastify + TypeScript)

Backend de la plataforma: organizaciones/sedes/usuarios con roles, zonas, rutas
versionadas con paradas, control de vehículos y conductores, planificación de
asignaciones que al publicarse crean el turno real, turnos, ingesta de
posiciones GPS (teléfono del conductor en turno + rastreadores vehiculares
opcionales, fuente registrada), operación en vivo, auditoría de turno con
paradas/tiempo quieto/línea de tiempo, historial con filtros, incidencias,
avisos de cercanía, notificaciones por eventos, publicaciones de ciudadanía,
panel IA y llegada estimada vía `services/eta`.

## Correr en local (sin base de datos)

```bash
cd services/api
npm install
npm run build
npm start          # http://127.0.0.1:3000  ·  salud: GET /salud
npm test           # build + pruebas de lógica y contratos
```

Sin `DATABASE_URL` corre en **modo demo en memoria** con seed simulado
coherente sobre coordenadas reales de Huancayo (Zona Mercado, U-12,
9:00-11:30, más Centro-Este/Centro-Norte/Ronda Norte, 2 turnos activos y 4
cerrados auditables). `GET /salud` lo dice claro: `baseDatos: "memoria"`,
`datosSimulados: true`. Usuarios demo (solo local):
`admin@wasilimpia.local`, `planificacion@wasilimpia.local`,
`conductor@wasilimpia.local` (+ conductor2/3/4), `vecino@wasilimpia.local`,
clave `demo1234`.

Para la IA real, levanta también `services/eta` en el puerto 8001
(`ETA_URL`); si no está, la API responde con respaldo local y el campo
`motor`/`motorEta` lo dice (`mindspore`, `respaldo` o `respaldo-local`).
CORS permite la web admin de Vite: `http://localhost:5173` y
`http://127.0.0.1:5173` (extra por `CORS_ORIGINS`).

## Persistencia PostgreSQL

Con `DATABASE_URL` (Neon u otro PostgreSQL/PostGIS) el almacén **carga y
persiste todas las colecciones** en la tabla auxiliar `estado_api` (JSONB por
colección, migración `database/migraciones/005...`) y escribe además un
**espejo relacional** (upsert, sin borrar) en las tablas de las migraciones
001-005 donde calza, con uuid determinista derivado del id de texto y puntos
PostGIS para paradas/posiciones/casa. Si las migraciones no están aplicadas,
el espejo reporta `parcial` en `/salud` pero el estado igual persiste.

Si la BD no responde al arrancar, la API **no se cae**: opera en memoria,
`GET /salud` reporta `baseDatos: "postgres-sin-conexion"` con el error, y
reintenta conectar cada 15 s (al volver, carga el estado guardado si no hubo
cambios locales; si los hubo, persiste el estado local).

## Contratos principales (web admin)

- `GET /operacion/resumen` → `{generadoEn, conteos:{turnosActivos,
  incidenciasAbiertas, avisosHoy}, turnos:[{turnoId, estado, vehiculoCodigo,
  conductorNombre, rutaNombre, zonaNombre, franja, fuenteGps, ultimaPosicion,
  etaMinutos, motorEta}]}`. Turnos abiertos + programados de hoy;
  `etaMinutos` es la llegada estimada a la siguiente parada pendiente.
- Flota: `GET/POST /flota/vehiculos`, `PATCH /flota/vehiculos/:id`,
  `POST /flota/vehiculos/:id/activar|desactivar` con
  `{id,codigo,placa,capacidadKg,fuenteGps,rastreadorId,conductorId,
  conductorNombre,activo}`; código/placa únicos → 409; no desactivar con
  turno abierto → 409. Conductores igual con `{id,nombre,licencia,activo,
  usuarioId}`; licencia única → 409; con `correo`+`clave` se crea su usuario
  rol conductor.
- Rutas trazables: `GET /rutas`, `GET /rutas/:id` →
  `{id,nombre,zonaId,franja,version,estado,paradas:[{id,nombre,orden,lat,
  lng}],trazado:[{lat,lng}],distanciaKm}` (distancia calculada en servidor
  desde el trazado, haversine, si no viene). `POST /rutas {zonaId,nombre,
  franja?,estado?,paradas[],trazado[]}` (borrador o publicada, versiona y
  archiva la anterior al publicar), `POST /rutas/:id/versiones {nombre?,
  franja?,paradas,trazado}` crea la nueva versión publicada (version+1) y
  archiva la anterior, y `POST /rutas/:id/publicar`. Operación, historial y
  auditoría incluyen `rutaTrazado` para dibujar la ruta en el mapa.
- Asignación de rutas al conductor: `GET /planificacion/asignaciones`,
  `POST /planificacion/asignaciones {fecha,franja,rutaId,vehiculoId,
  conductorId}` (ruta publicada; 409 si conductor o vehículo ya están en esa
  fecha+franja contando asignaciones y turnos abiertos) y
  `POST /planificacion/asignaciones/:id/publicar`, que **crea el turno**:
  `activo` si es hoy y la franja ya empezó, `programado` si la franja es
  futura (la primera posición GPS lo activa). La respuesta incluye `turnoId`
  y el `turno`; republicar es idempotente. Fecha pasada → 409.
- `GET /notificaciones`, `PATCH /notificaciones/:id/leida`,
  `POST /notificaciones/leer-todas` → `{id,titulo,mensaje,tipo,creadaEn,
  leida}`. Se generan desde eventos reales: incidencia creada/resuelta, aviso
  de cercanía, turno cerrado, asignación publicada. Admin/planificación ven
  las de operación; conductor/vecino solo las suyas.
- `GET /ciudadania/publicaciones`, `POST /ciudadania/publicaciones
  {zonaId,titulo,mensaje}` (admin/planificación) →
  `{id,zonaId,zonaNombre,titulo,mensaje,creadaEn,autor}`.
- `GET /panel-ia/resumen` → `{motor, errorPromedioMin, precisionZonaMercado,
  estimacionesHoy, porZona:[{zona,vehiculoCodigo,etaMinutos}], historial,
  datosEntrenamiento:'simulados'}` calculado de las estimaciones del almacén
  (precisión = % de Zona Mercado con |error| ≤ 3 min).
- `GET /historial/turnos?fecha=&zonaId=&rutaId=&vehiculoId=&conductorId=&estado=`
  → todos los turnos que calcen con `{turnoId,fechaServicio,estado,
  vehiculoId,vehiculoCodigo,conductorId,conductorNombre,rutaId,rutaNombre,
  zonaId,zonaNombre,inicio,fin,duracionMin,distanciaKm,paradasDetectadas,
  tiempoQuietoMin,incidencias}` (incidencias = cantidad).
- `GET /auditoria/turnos/:id` (admin/planificación; vecino 403): turno
  enriquecido, resumen, paradas detectadas, `trayecto`/`recorrido`
  (posiciones con fuente), incidencias del turno y `lineaTiempo` de eventos.
- Incidencias: `POST /incidencias`, `PATCH /incidencias/:id/estado
  {estado,resolucion?}`, `POST /incidencias/:id/resolver|reabrir`.
- `GET /salud` → `{estado, servicio, baseDatos, persistencia{...},
  datosSimulados, eta{url,disponible}, fecha}`.

## Flujo demo con curl

```bash
TOKEN=$(curl -s -X POST localhost:3000/auth/login -H 'content-type: application/json' \
  -d '{"correo":"admin@wasilimpia.local","clave":"demo1234"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
curl -s localhost:3000/salud
curl -s localhost:3000/operacion/resumen -H "authorization: Bearer $TOKEN"
curl -s localhost:3000/historial/turnos -H "authorization: Bearer $TOKEN"
curl -s localhost:3000/auditoria/turnos/turno-demo-1 -H "authorization: Bearer $TOKEN"
```

## Docker

```bash
docker build -t wasilimpia-api services/api
docker run -p 3000:3000 --env-file services/api/.env wasilimpia-api
```
