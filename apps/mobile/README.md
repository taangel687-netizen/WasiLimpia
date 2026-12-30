# App Android de WasiLimpia (Kotlin + Jetpack Compose)

Tres pestañas: **Servicio** (vecino: mapa + llegada estimada por IA),
**Conductor** (ingreso real + «Mis asignaciones») y **Avisos** (cercanía).

## Flujo del conductor

1. Pestaña **Conductor** → ingresar con correo y clave, o tocar
   **«Entrar como conductor demo»**
   (`conductor@wasilimpia.local` / `demo1234`).
   La sesión (token) queda guardada en el celular; no hay que ingresar
   cada vez. «Cerrar sesión» la borra.
2. **Mis asignaciones**: hoy y próximos días (y anteriores al final), con
   ruta, zona, franja, vehículo y paradas en orden. La lista se
   **actualiza sola cada minuto** y también con el botón «Actualizar»,
   para que una asignación nueva le salga al conductor sin reabrir la app.
   Debajo van los **avisos** (`GET /notificaciones`).
3. En cada asignación pendiente: **Confirmar** o **Rechazar**.
4. Confirmada y con turno publicado: **Iniciar turno** → abre la pantalla
   de compartir ubicación del turno activo (con «← Mis asignaciones» para
   volver). Si el turno ya está activo, el botón dice
   «Turno activo · compartir ubicación».

## API que consume

La misma API pública del panel web. Contrato usado
(`datos/ApiCliente.kt`, HttpURLConnection + org.json + corrutinas, mismo
patrón que `datos/EtaCliente.kt`; sin librerías nuevas):

| Método | Ruta | Para qué |
|---|---|---|
| POST | `/auth/login` `{correo, clave}` | Ingreso; devuelve `{token, usuario{rol,…}}` |
| GET | `/conductor/mis-asignaciones` | Asignaciones del conductor (Bearer) |
| POST | `/conductor/asignaciones/:id/confirmar` | Confirmar asignación |
| POST | `/conductor/asignaciones/:id/rechazar` | Rechazar asignación |
| POST | `/conductor/turnos/:id/iniciar` | Iniciar el turno |
| GET | `/notificaciones` | Avisos del conductor (Bearer) |

Cada asignación trae `asignacionId, fecha, franja, rutaNombre, zonaNombre,
vehiculoCodigo, paradas[{orden, nombre, lat?, lng?}],
confirmacionConductor (pendiente|confirmada|rechazada), turnoId,
estadoTurno`.

## Cambiar de servidor

Por defecto: **https://wasilimpia-api.onrender.com**
(constante `URL_BASE_POR_DEFECTO` en `datos/ApiCliente.kt`).

Sin recompilar: en la pantalla de ingreso, campo **«Dirección de la API»**
(sección SERVIDOR). Se guarda en el celular y se usa en los siguientes
ingresos. Ejemplos:

- API local desde el **emulador**: `http://10.0.2.2:3000`
- API local desde un **celular real** en la misma red: `http://192.168.x.x:3000`
  (la IP de la PC; el manifiesto ya permite tráfico HTTP para desarrollo).

Ojo con Render gratis: el servidor **se duerme** sin uso y la primera
petición puede tardar cerca de un minuto en despertarlo. La app espera
(60 s de lectura), lo dice en pantalla y ofrece **Reintentar** ante
sin conexión / servidor dormido / error del servidor. Un 401 cierra la
sesión guardada y pide ingresar de nuevo; una cuenta que no es de
conductor recibe un aviso claro en vez de una lista vacía.

## Estructura

| Archivo | Qué es |
|---|---|
| `MainActivity.kt` | Pestañas Servicio / Conductor / Avisos |
| `ui/Pantallas.kt` | Vecino, aviso de cercanía y turno activo del conductor |
| `ui/PantallaConductorAsignaciones.kt` | Ingreso + Mis asignaciones + avisos |
| `ui/Tema.kt` | Colores y tipografía de marca |
| `datos/ApiCliente.kt` | Cliente de la API + sesión guardada en el celular |
| `datos/EtaCliente.kt` | Cliente del servicio ETA (llegada estimada) |

## Pendientes honestos

- El **APK se exporta en Android Studio** (aquí no se compiló); abrir esta
  carpeta como proyecto y correr en emulador o celular.
- La pantalla de turno activo aún **no envía GPS real**: es la vista de
  compartir ubicación; falta el servicio en primer plano que publique la
  posición durante el turno (TODO ya anotado en `Pantallas.kt`).
- El token se guarda en SharedPreferences simple (demo). Antes de un
  piloto real, moverlo a almacenamiento cifrado.
- Tipografía de marca (Unbounded/Poppins): faltan los `.ttf` en
  `res/font` (TODO en `Tema.kt`); hoy usa la fuente del sistema.
