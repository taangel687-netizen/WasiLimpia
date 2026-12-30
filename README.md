# WasiLimpia · sistema completo

Plataforma de recolección de residuos con IA: el vecino sabe cuándo pasa el
camión, el conductor comparte su ubicación durante el turno y la organización
audita cada recorrido. Marca: azul marino `#0D1B2E`, verde menta `#3DDC97`,
fondo blanco predeterminado en la web (oscuro opcional), Unbounded en títulos
y Poppins en texto. Historia de referencia: Zona Mercado, Huancayo
(lat -12.065, lng -75.205), camión U-12, franja 9:00–11:30.

## Arranque en un comando

```bash
./arrancar.sh
```

Levanta el servicio ETA con MindSpore (puerto 8001), la API NestJS (3000) y
la web React (5173). Abre http://localhost:5173 y entra con:

- `admin@wasilimpia.local` / `demo1234` (administrador)
- `planificacion@wasilimpia.local`, `conductor@wasilimpia.local`,
  `vecino@wasilimpia.local` — misma clave, roles distintos.

Alternativa con Docker: `docker compose up --build`.

Sin `DATABASE_URL` la API corre en memoria con seed demo **simulado y marcado
como simulado** (se pierde al reiniciar; `/salud` lo dice). Con Neon: copia
`.env.example` a `.env`, pon la cadena de conexión solo ahí y aplica las
migraciones de `database/migraciones/` (001–005, PostgreSQL/PostGIS).

## Qué probar (flujo completo)

1. **Flota**: agrega un vehículo y un conductor nuevos.
2. **Rutas**: «Trazar ruta nueva» — clics sobre el mapa real de Huancayo,
   paradas con nombre, distancia en vivo, guardar.
3. **Planificación**: asigna ruta + conductor + vehículo + franja; repite y
   verás el conflicto; publica y el turno aparece en **Operación** con su
   camioncito sobre el mapa real (MapLibre + OpenFreeMap, sin clave).
4. **Operación**: turnos en vivo, llegada estimada por IA, pausar/cerrar.
5. **Incidencias**: crea una y cambia su estado; se refleja en Auditoría.
6. **Auditoría**: filtros por fecha/zona/ruta/vehículo/conductor, comparativa
   entre turnos, trayecto, paradas, tiempo quieto, exportación JSON/CSV.
7. **Panel IA**: error del modelo MindSpore, llegada por zona e historial.
8. **Ciudadanía / Notificaciones / Identidad**: publicar avisos por zona,
   notificaciones generadas por eventos y usuarios por rol.

## Estructura

| Carpeta | Qué es |
|---|---|
| `apps/web/` | Panel admin React + TypeScript + Vite, mapa MapLibre/OpenFreeMap |
| `apps/mobile/` | App Android Kotlin + Compose, vecino y conductor |
| `services/api/` | Backend NestJS + Fastify, JWT por roles, auditoría, avisos |
| `services/eta/` | Estimación de llegada con MindSpore (Huawei) + respaldo |
| `database/` | Migraciones PostgreSQL/PostGIS para Neon y seed demo |
| `contracts/openapi/` | Contrato OpenAPI del servicio ETA |

## Verificación

```bash
python3 prueba-punta-a-punta.py   # flujo completo ETA + API, todo OK
cd apps/web && npm run typecheck && npm run build
cd services/api && npm test       # 9 pruebas
cd services/eta && python3 -m unittest discover -s tests   # 9 pruebas
```

Pendientes fuera de esta carpeta: invitación al proyecto Neon del equipo,
APK exportado desde Android Studio y datos reales de piloto para reentrenar
la IA (hoy entrenada con datos simulados marcados como tales).
