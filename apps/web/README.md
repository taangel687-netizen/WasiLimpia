# WasiLimpia · Web admin

Panel de la organización (React + TypeScript + Vite, stack de Zair),
conectado al backend NestJS. Marca WasiLimpia: azul marino #0D1B2E,
verde menta #3DDC97, blanco #EEF4F1, Unbounded en títulos y Poppins en
texto. **Fondo blanco (modo claro) predeterminado**; el interruptor de la
barra superior cambia a oscuro y la preferencia se guarda en
`localStorage` (`wasilimpia.tema`).

## Correr en local

```bash
npm install
npm run dev     # desarrollo
npm run build   # tsc + build de producción en dist/
npm run typecheck
```

Backend en `http://localhost:3000` por defecto; configurable con
`VITE_API_URL` (ver `.env.example`). Login real contra
`POST /auth/login {correo, clave}`; el token JWT se guarda en
`localStorage` y se valida con `GET /auth/yo` al cargar. El botón
«Acceso demo» solo rellena `admin@wasilimpia.local` / `demo1234`
(seed local documentado) y hace el login real. Roles: `admin` y
`planificacion` ven todo el panel; `conductor` ve operación,
incidencias y notificaciones; `vecino` ve ciudadanía, incidencias y
notificaciones.

## Módulos (todos contra la API, con Authorization Bearer)

- **Operación**: `GET /operacion/resumen`, refresco cada 15 s, mapa real
  con camioncitos, pausar/reanudar/cerrar turno.
- **Planificación**: formulario destacado «Asignar ruta a conductor»
  (ruta publicada + conductor + vehículo + fecha + franja) contra
  `POST /planificacion/asignaciones`; conflicto 409 visible; publicar
  crea el turno y se refleja en Operación.
- **Rutas**: catálogo + crear ruta con paradas (`POST /rutas`).
- **Flota**: control completo de vehículos y conductores
  (agregar/editar/activar/desactivar, asignar conductor a vehículo)
  contra `/flota/vehiculos` y `/flota/conductores`; 409 por
  código/placa únicos visible.
- **Incidencias**: crear y cambiar estado persistido
  (`PATCH /incidencias/:id/estado`).
- **Historial**: `GET /historial/turnos`.
- **Auditoría**: filtros por fecha/zona/ruta/vehículo/conductor sobre
  `GET /historial/turnos?...`, comparativa de turnos, trayecto en mapa
  real, paradas, incidencias del turno y exportación JSON/CSV.
- **Panel IA**: `GET /panel-ia/resumen` (ETA real, motor MindSpore).
- **Ciudadanía**: publicar avisos por zona.
- **Notificaciones**: leer / marcar todas.
- **Identidad**: usuarios y organizaciones reales, permisos por rol.

## Mapa real

MapLibre GL (`maplibre-gl`) + teselas OpenFreeMap sin clave: estilo
Positron en claro y Dark en oscuro; si OpenFreeMap no carga, teselas
raster de OpenStreetMap; sin internet, aviso «Mapa no disponible sin
conexión» con la lista de vehículos. Centro Huancayo, Zona Mercado
(lat -12.065, lng -75.205). Camioncitos SVG como marcadores HTML con
código U-xx, color por estado (activo menta, pausado ámbar, sin señal
gris con punto rojo) y orientación por rumbo; trayectos como líneas
GeoJSON; paradas y casa del vecino como marcadores; controles de
zoom/navegación y atribución visibles.

## Respaldo demo

`src/data/demo.ts` (historia Zona Mercado / U-12, 9:00–11:30, ETA
8 min, coordenadas reales cercanas) solo se muestra si la API **no
responde** (error de red), con banner visible «Sin conexión con el
servidor — mostrando datos de demostración». Si la API responde con
error HTTP (401/403/404/409), la pantalla muestra ese error. La base
PostgreSQL/PostGIS vive en Neon y la web nunca se conecta directo a
ella; claves solo en variables de entorno, nunca en el repo.
