package pe.wasilimpia.datos

import android.content.Context
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.URLEncoder
import java.net.UnknownHostException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Cliente de la API pública de WasiLimpia (services/api).
 * Mismo patrón que [EtaCliente]: HttpURLConnection + org.json + corrutinas,
 * sin librerías extra.
 *
 * Contrato usado (conductor):
 *  - POST /auth/login {correo, clave} -> {token, usuario{rol, ...}}
 *  - GET  /conductor/mis-asignaciones (Bearer, rol conductor)
 *  - POST /conductor/asignaciones/:id/confirmar | /rechazar
 *  - POST /conductor/turnos/:id/iniciar
 *  - GET  /notificaciones (Bearer)
 *
 * Contrato usado (mapa en vivo, vecino y GPS del conductor):
 *  - GET  /auth/yo -> usuario con casa{lat,lng,direccion,zonaId} si es vecino
 *  - GET  /turnos + /rutas + /zonas + /flota/vehiculos + /flota/conductores
 *         + /turnos/:id/posiciones (se componen en [turnosEnVivo])
 *  - POST /eta/estimar {turnoId} -> {minutos, distanciaKm, motor, mensaje}
 *  - POST /avisos/evaluar {turnoId} -> {avisoCreado, estimacion, aviso?}
 *  - GET  /avisos/vecino/:id
 *  - POST /turnos/:id/posiciones {lat,lng,velocidadKmh,rumbo?,precisionM?,
 *         fuente:"telefono",registradaEn} (GPS del celular, tiempos cortos)
 *  - POST /turnos/:id/cerrar | /pausar | /reanudar
 *  - GET  /configuracion -> franjas/umbrales (solo admin/planificación;
 *         conductor y vecino reciben 403, ver [configuracion])
 *
 * Contrato usado (zona/casa del vecino, ver ZonaVecino.kt):
 *  - GET  /zonas -> [{id,nombre,slug,franja}] (para elegir zona manual)
 *  - POST /zonas/resolver {lat,lng,radioM?} -> ResolucionZona: zona cuya
 *         ruta publicada queda más cerca dentro del radio de cobertura
 *         (configuración del servidor, defecto 1000 m); fuera de cobertura
 *         zona=null y zonasDisponibles ordenadas por distancia
 *  - PUT  /auth/yo/casa {lat,lng,direccion?,zonaId?} (rol vecino) guarda la
 *         casa; sin zonaId resuelve por coordenadas y da 400 si el punto
 *         queda fuera de cobertura (ahí se reintenta con zonaId manual)
 *
 * La URL base es configurable desde la pantalla de ingreso (se guarda en el
 * celular); por defecto apunta a la API desplegada. Ojo: el plan gratis de
 * Render duerme el servidor, la primera petición puede tardar ~1 minuto en
 * despertar; por eso los tiempos de espera son largos y el error lo explica.
 */
object ApiCliente {

    const val URL_BASE_POR_DEFECTO = "https://wasilimpia-api.onrender.com"

    /** Servidor actual; la pantalla de ingreso puede cambiarlo. */
    var urlBase: String = URL_BASE_POR_DEFECTO

    /** Token de sesión (Bearer). Se guarda/restaura con [SesionLocal]. */
    var token: String? = null

    data class UsuarioSesion(
        val id: String,
        val nombre: String,
        val correo: String,
        val rol: String,
    )

    data class ParadaAsignacion(
        val orden: Int,
        val nombre: String,
        val lat: Double?,
        val lng: Double?,
    )

    data class AsignacionConductor(
        val asignacionId: String,
        val fecha: String,
        val franja: String,
        val rutaNombre: String,
        val zonaNombre: String,
        val vehiculoCodigo: String,
        val paradas: List<ParadaAsignacion>,
        /** pendiente | confirmada | rechazada */
        val confirmacionConductor: String,
        val turnoId: String?,
        val estadoTurno: String?,
    )

    data class Notificacion(
        val id: String,
        val titulo: String,
        val mensaje: String,
        val tipo: String,
        val creadaEn: String,
        val leida: Boolean,
    )

    /** Punto del mapa (ruta planificada, trayecto o casa). */
    data class PuntoMapa(val lat: Double, val lng: Double)

    /**
     * Turno listo para pintar en el mapa en vivo: datos del turno cruzados
     * con su ruta, zona, vehículo y conductor. [lat]/[lng]/[velocidadKmh]/
     * [ultimaSenal] salen de la última posición GPS y van en null si el
     * camión aún no comparte ubicación (p. ej. turno programado).
     * [rutaPlanificada] es el trazado de la ruta (o la línea entre paradas
     * si la ruta no tiene trazado) y [trayecto] lo ya recorrido según GPS.
     */
    data class TurnoEnVivo(
        val turnoId: String,
        /** activo | pausado | programado */
        val estado: String,
        val rutaNombre: String,
        val zonaNombre: String,
        val franja: String,
        val vehiculoCodigo: String,
        val conductorNombre: String,
        val lat: Double?,
        val lng: Double?,
        val velocidadKmh: Double?,
        /** ISO de la última posición recibida, o null si aún no hay señal. */
        val ultimaSenal: String?,
        val rutaPlanificada: List<PuntoMapa>,
        val trayecto: List<PuntoMapa>,
        val paradas: List<ParadaAsignacion>,
    )

    /** Llegada estimada del camión a la casa del vecino (ETA = tiempo estimado de llegada). */
    data class EstimacionVecino(
        val minutos: Double,
        val distanciaKm: Double,
        /** Motor que estimó en el servidor (p. ej. el modelo de IA o el respaldo). */
        val motor: String,
        val mensaje: String,
    )

    /** Aviso de cercanía ya creado para el vecino. */
    data class AvisoVecino(
        val id: String,
        val mensaje: String,
        val etaMinutos: Double?,
        val creadoEn: String,
        val leido: Boolean,
    )

    /** Casa registrada del vecino, para centrar el mapa y estimar la llegada. */
    data class CasaVecino(
        val lat: Double,
        val lng: Double,
        val direccion: String,
        val zonaId: String,
    )

    /** Error ya traducido a un mensaje que el conductor puede entender. */
    class ErrorApi(mensaje: String, val codigoHttp: Int? = null) : Exception(mensaje)

    suspend fun login(correo: String, clave: String): UsuarioSesion {
        val cuerpo = JSONObject()
            .put("correo", correo.trim())
            .put("clave", clave)
        val texto = peticion("POST", "/auth/login", cuerpo, conToken = false)
        val json = JSONObject(texto)
        val nuevoToken = json.optString("token")
        if (nuevoToken.isBlank()) {
            throw ErrorApi("El servidor no devolvió la sesión. Inténtalo de nuevo.")
        }
        val u = json.optJSONObject("usuario") ?: JSONObject()
        token = nuevoToken
        return UsuarioSesion(
            id = u.optString("id"),
            nombre = u.optString("nombre", correo.trim()),
            correo = u.optString("correo", correo.trim()),
            rol = u.optString("rol"),
        )
    }

    suspend fun misAsignaciones(): List<AsignacionConductor> {
        val texto = peticion("GET", "/conductor/mis-asignaciones", null, conToken = true)
        return arregloDesde(texto, "asignaciones").let { arreglo ->
            (0 until arreglo.length()).map { i ->
                val a = arreglo.optJSONObject(i) ?: JSONObject()
                val paradasJson = a.optJSONArray("paradas") ?: JSONArray()
                AsignacionConductor(
                    asignacionId = a.optString("asignacionId").ifBlank { a.optString("id") },
                    fecha = a.optString("fecha"),
                    franja = a.optString("franja"),
                    rutaNombre = a.optString("rutaNombre", "Ruta sin nombre"),
                    zonaNombre = a.optString("zonaNombre"),
                    vehiculoCodigo = a.optString("vehiculoCodigo"),
                    paradas = (0 until paradasJson.length()).map { j ->
                        val p = paradasJson.optJSONObject(j) ?: JSONObject()
                        ParadaAsignacion(
                            orden = p.optInt("orden", j + 1),
                            nombre = p.optString("nombre", "Parada ${j + 1}"),
                            lat = if (p.has("lat") && !p.isNull("lat")) p.optDouble("lat") else null,
                            lng = if (p.has("lng") && !p.isNull("lng")) p.optDouble("lng") else null,
                        )
                    }.sortedBy { it.orden },
                    confirmacionConductor =
                        a.optString("confirmacionConductor", "pendiente").lowercase(),
                    turnoId = a.optString("turnoId").takeIf { it.isNotBlank() },
                    estadoTurno = a.optString("estadoTurno").takeIf { it.isNotBlank() },
                )
            }
        }
    }

    suspend fun confirmarAsignacion(asignacionId: String) {
        peticion(
            "POST",
            "/conductor/asignaciones/${segmento(asignacionId)}/confirmar",
            JSONObject(), conToken = true,
        )
    }

    suspend fun rechazarAsignacion(asignacionId: String) {
        peticion(
            "POST",
            "/conductor/asignaciones/${segmento(asignacionId)}/rechazar",
            JSONObject(), conToken = true,
        )
    }

    suspend fun iniciarTurno(turnoId: String) {
        peticion(
            "POST",
            "/conductor/turnos/${segmento(turnoId)}/iniciar",
            JSONObject(), conToken = true,
        )
    }

    suspend fun notificaciones(): List<Notificacion> {
        val texto = peticion("GET", "/notificaciones", null, conToken = true)
        val arreglo = arregloDesde(texto, "notificaciones")
        return (0 until arreglo.length()).map { i ->
            val n = arreglo.optJSONObject(i) ?: JSONObject()
            Notificacion(
                id = n.optString("id"),
                titulo = n.optString("titulo", "Aviso"),
                mensaje = n.optString("mensaje"),
                tipo = n.optString("tipo"),
                creadaEn = n.optString("creadaEn"),
                leida = n.optBoolean("leida", false),
            )
        }
    }

    /**
     * Configuración de la organización (franjas y umbrales) según
     * GET /configuracion. Ojo: el servidor solo la entrega a admin y
     * planificación; con sesión de conductor o vecino responde 403
     * (ErrorApi con codigoHttp 403) y la pantalla debe seguir con la
     * etiqueta de franja de cada asignación, sin tumbarse.
     */
    suspend fun configuracion(): ConfiguracionOrganizacion {
        val texto = peticion("GET", "/configuracion", null, conToken = true)
        return configuracionDesde(JSONObject(texto))
    }

    /**
     * Casa del vecino según GET /auth/yo; null si la cuenta no tiene casa
     * registrada (conductor/admin) o si le faltan las coordenadas.
     */
    suspend fun miCasa(): CasaVecino? {
        val texto = peticion("GET", "/auth/yo", null, conToken = true)
        val raiz = JSONObject(texto)
        // El servidor devuelve el usuario directo; se tolera envuelto en {usuario:{...}}.
        val usuario = raiz.optJSONObject("usuario") ?: raiz
        val casa = usuario.optJSONObject("casa") ?: return null
        val punto = puntoDesde(casa) ?: return null
        return CasaVecino(
            lat = punto.lat,
            lng = punto.lng,
            direccion = textoDe(casa, "direccion"),
            zonaId = textoDe(casa, "zonaId"),
        )
    }

    /** Zonas de servicio (GET /zonas), para que el vecino elija la suya a mano. */
    suspend fun zonas(): List<ZonaDisponible> {
        val texto = peticion("GET", "/zonas", null, conToken = true)
        return objetosDesde(texto, "zonas").mapNotNull { zonaDesde(it) }
    }

    /**
     * Zona que atiende un punto según el servidor (POST /zonas/resolver).
     * Sin [radioM] manda el radio de cobertura de la configuración del
     * servidor (defecto 1000 m). Fuera de cobertura no es error: vuelve
     * dentroCobertura=false, zona=null y la lista para elegir manual.
     * Si el servidor desplegado aún no tiene el endpoint, responde 404
     * (ErrorApi con codigoHttp 404) y la pantalla puede resolver en el
     * celular con [ZonaVecino.resolver] y las zonas/rutas descargadas.
     */
    suspend fun resolverZona(lat: Double, lng: Double, radioM: Double? = null): ResolucionZona {
        if (!lat.isFinite() || !lng.isFinite()) {
            throw ErrorApi("La ubicación del celular aún no es válida. Espera la señal GPS.")
        }
        val cuerpo = JSONObject()
            .put("lat", lat.coerceIn(-90.0, 90.0))
            .put("lng", lng.coerceIn(-180.0, 180.0))
        if (radioM != null && radioM.isFinite()) cuerpo.put("radioM", radioM)
        val texto = peticion("POST", "/zonas/resolver", cuerpo, conToken = true)
        return resolucionZonaDesde(JSONObject(texto))
    }

    /**
     * Guarda la casa del vecino (PUT /auth/yo/casa, rol vecino) y devuelve
     * la casa ya guardada. Con [zonaId] es elección manual; sin zonaId el
     * servidor resuelve por coordenadas y responde 400 si el punto queda
     * fuera de cobertura (ErrorApi con ese mensaje: toca elegir zona de
     * [resolverZona]/[zonas] y reintentar con zonaId). Sin [direccion] se
     * conserva la anterior si había.
     */
    suspend fun guardarCasa(
        lat: Double,
        lng: Double,
        direccion: String? = null,
        zonaId: String? = null,
    ): CasaVecino {
        if (!lat.isFinite() || !lng.isFinite()) {
            throw ErrorApi("La ubicación del celular aún no es válida. Espera la señal GPS.")
        }
        val cuerpo = JSONObject()
            .put("lat", lat.coerceIn(-90.0, 90.0))
            .put("lng", lng.coerceIn(-180.0, 180.0))
        if (!direccion.isNullOrBlank()) cuerpo.put("direccion", direccion.trim())
        if (!zonaId.isNullOrBlank()) cuerpo.put("zonaId", zonaId)
        val texto = peticion("PUT", "/auth/yo/casa", cuerpo, conToken = true)
        val raiz = JSONObject(texto)
        val casa = raiz.optJSONObject("casa") ?: raiz
        val punto = puntoDesde(casa)
            ?: throw ErrorApi("El servidor no devolvió la casa guardada. Inténtalo de nuevo.")
        return CasaVecino(
            lat = punto.lat,
            lng = punto.lng,
            direccion = textoDe(casa, "direccion"),
            zonaId = textoDe(casa, "zonaId"),
        )
    }

    /**
     * Parseo de POST /zonas/resolver al modelo puro de ZonaVecino.kt.
     * Tolerante: zona/parada nulas o ausentes quedan en null y una zona de
     * la lista sin id se descarta. Internal para probarlo en JVM sin red.
     */
    internal fun resolucionZonaDesde(raiz: JSONObject): ResolucionZona {
        val json = raiz.optJSONObject("resolucion") ?: raiz
        val disponiblesJson = json.optJSONArray("zonasDisponibles") ?: JSONArray()
        val paradaJson = json.optJSONObject("paradaMasCercana")
        return ResolucionZona(
            dentroCobertura = json.optBoolean("dentroCobertura", false),
            radioM = numeroONulo(json, "radioM") ?: ZonaVecino.RADIO_POR_DEFECTO_M,
            zona = json.optJSONObject("zona")?.let { zonaDesde(it) },
            rutaId = textoDe(json, "rutaId").takeIf { it.isNotBlank() },
            rutaNombre = textoDe(json, "rutaNombre").takeIf { it.isNotBlank() },
            distanciaM = numeroONulo(json, "distanciaM")?.toInt(),
            paradaMasCercana = paradaJson?.let { parada ->
                ParadaCercana(
                    id = textoDe(parada, "id"),
                    nombre = textoDe(parada, "nombre"),
                    distanciaM = numeroONulo(parada, "distanciaM")?.toInt() ?: 0,
                )
            },
            zonasDisponibles = (0 until disponiblesJson.length()).mapNotNull { i ->
                val z = disponiblesJson.optJSONObject(i) ?: return@mapNotNull null
                val zona = zonaDesde(z) ?: return@mapNotNull null
                ZonaConDistancia(zona, numeroONulo(z, "distanciaM")?.toInt())
            },
        )
    }

    /** Zona desde un objeto {id,nombre,slug,franja}; null si le falta el id. */
    private fun zonaDesde(json: JSONObject): ZonaDisponible? {
        val id = textoDe(json, "id")
        if (id.isBlank()) return null
        return ZonaDisponible(
            id = id,
            nombre = textoDe(json, "nombre").ifBlank { "Zona sin nombre" },
            slug = textoDe(json, "slug"),
            franja = textoDe(json, "franja"),
        )
    }

    /**
     * Turnos para el mapa en vivo: los activos y pausados (ya salieron, sea
     * cual sea su fecha de servicio) más los programados de hoy en hora de
     * Lima. Compone GET /turnos con rutas, zonas, vehículos y conductores, y
     * pide las posiciones de cada turno activo o pausado para el trayecto y
     * la última señal. Tolerante: si una lista de apoyo o las posiciones de
     * un turno fallan, ese turno igual se devuelve con los datos que haya
     * (nombres de respaldo y sin posición) en vez de tumbar todo el mapa.
     */
    suspend fun turnosEnVivo(): List<TurnoEnVivo> = coroutineScope {
        val turnosDef = async {
            objetosDesde(peticion("GET", "/turnos", null, conToken = true), "turnos")
        }
        val rutasDef = async { objetosOpcional("/rutas", "rutas") }
        val zonasDef = async { objetosOpcional("/zonas", "zonas") }
        val vehiculosDef = async { objetosOpcional("/flota/vehiculos", "vehiculos") }
        val conductoresDef = async { objetosOpcional("/flota/conductores", "conductores") }

        val hoy = hoyLima()
        val candidatos = turnosDef.await().filter { turno ->
            when (textoDe(turno, "estado").lowercase()) {
                "activo", "pausado" -> true
                // Sin fecha de servicio se incluye igual: mejor mostrarlo
                // que esconder un camión por un campo faltante.
                "programado" -> textoDe(turno, "fechaServicio").let { it.isBlank() || it == hoy }
                else -> false
            }
        }
        val rutasPorId = rutasDef.await()
            .filter { textoDe(it, "id").isNotBlank() }.associateBy { textoDe(it, "id") }
        val zonasPorId = zonasDef.await()
            .filter { textoDe(it, "id").isNotBlank() }.associateBy { textoDe(it, "id") }
        val vehiculosPorId = vehiculosDef.await()
            .filter { textoDe(it, "id").isNotBlank() }.associateBy { textoDe(it, "id") }
        val conductoresPorId = conductoresDef.await()
            .filter { textoDe(it, "id").isNotBlank() }.associateBy { textoDe(it, "id") }

        // Posiciones en paralelo, solo de turnos que ya salieron.
        val posicionesPorTurno = candidatos
            .filter { textoDe(it, "estado").lowercase() in setOf("activo", "pausado") }
            .mapNotNull { turno -> textoDe(turno, "id", "turnoId").takeIf { it.isNotBlank() } }
            .distinct()
            .map { turnoId ->
                async {
                    turnoId to objetosOpcional(
                        "/turnos/${segmento(turnoId)}/posiciones", "posiciones",
                    )
                }
            }
            .awaitAll()
            .toMap()

        candidatos.map { turno ->
            val turnoId = textoDe(turno, "id", "turnoId")
            val ruta = rutasPorId[textoDe(turno, "rutaId")]
            val zona = zonasPorId[
                textoDe(turno, "zonaId").ifBlank { textoDe(ruta, "zonaId") }
            ]
            val vehiculo = vehiculosPorId[textoDe(turno, "vehiculoId")]
            val conductor = conductoresPorId[textoDe(turno, "conductorId")]

            val paradas = paradasDesde(
                ruta?.optJSONArray("paradas") ?: turno.optJSONArray("paradas"),
            )
            val trazado = puntosDesde(ruta?.optJSONArray("trazado"))
            val rutaPlanificada = if (trazado.size >= 2) {
                trazado
            } else {
                paradas.mapNotNull { parada ->
                    val lat = parada.lat
                    val lng = parada.lng
                    if (lat != null && lng != null) PuntoMapa(lat, lng) else null
                }
            }

            val posiciones = (posicionesPorTurno[turnoId] ?: emptyList())
                .sortedBy { textoDe(it, "registradaEn", "recibidaEn") }
            val ultima = posiciones.lastOrNull { puntoDesde(it) != null }
            val ultimaEmbebida = turno.optJSONObject("ultimaPosicion")
            val ultimoPunto = ultima?.let { puntoDesde(it) }
                ?: ultimaEmbebida?.let { puntoDesde(it) }
                ?: puntoDesde(turno)

            TurnoEnVivo(
                turnoId = turnoId,
                estado = textoDe(turno, "estado").lowercase(),
                rutaNombre = textoDe(turno, "rutaNombre")
                    .ifBlank { textoDe(ruta, "nombre") }
                    .ifBlank { "Ruta sin nombre" },
                zonaNombre = textoDe(turno, "zonaNombre").ifBlank { textoDe(zona, "nombre") },
                franja = textoDe(turno, "franja")
                    .ifBlank { textoDe(ruta, "franja") }
                    .ifBlank { textoDe(zona, "franja") },
                vehiculoCodigo = textoDe(turno, "vehiculoCodigo")
                    .ifBlank { textoDe(vehiculo, "codigo") },
                conductorNombre = textoDe(turno, "conductorNombre")
                    .ifBlank { textoDe(conductor, "nombre") }
                    .ifBlank { textoDe(vehiculo, "conductorNombre") },
                lat = ultimoPunto?.lat,
                lng = ultimoPunto?.lng,
                velocidadKmh = ultima?.let { numeroONulo(it, "velocidadKmh") }
                    ?: ultimaEmbebida?.let { numeroONulo(it, "velocidadKmh") }
                    ?: numeroONulo(turno, "velocidadKmh"),
                ultimaSenal = textoDe(ultima, "registradaEn", "recibidaEn")
                    .ifBlank { textoDe(ultimaEmbebida, "registradaEn", "recibidaEn") }
                    .ifBlank { textoDe(turno, "ultimaSenal", "ultimaPosicionEn") }
                    .takeIf { it.isNotBlank() },
                rutaPlanificada = rutaPlanificada,
                trayecto = posiciones.mapNotNull { puntoDesde(it) },
                paradas = paradas,
            )
        }.sortedWith(
            compareBy<TurnoEnVivo>(
                {
                    when (it.estado) {
                        "activo" -> 0
                        "pausado" -> 1
                        else -> 2
                    }
                },
                { it.franja },
                { it.rutaNombre },
            ),
        )
    }

    /** Llegada estimada a la casa del vecino que inició sesión, para ese turno. */
    suspend fun estimarLlegada(turnoId: String): EstimacionVecino {
        val cuerpo = JSONObject().put("turnoId", turnoId)
        val texto = peticion("POST", "/eta/estimar", cuerpo, conToken = true)
        val raiz = JSONObject(texto)
        return estimacionDesde(raiz.optJSONObject("estimacion") ?: raiz)
    }

    /**
     * Pide al servidor que evalúe si ya toca avisar al vecino (camión cerca).
     * Devuelve si se creó el aviso y la estimación usada (null si el servidor
     * no la incluyó).
     */
    suspend fun evaluarAviso(turnoId: String): Pair<Boolean, EstimacionVecino?> {
        val cuerpo = JSONObject().put("turnoId", turnoId)
        val texto = peticion("POST", "/avisos/evaluar", cuerpo, conToken = true)
        val raiz = JSONObject(texto)
        val avisoCreado = raiz.optBoolean(
            "avisoCreado",
            raiz.has("aviso") && !raiz.isNull("aviso"),
        )
        val estimacion = raiz.optJSONObject("estimacion")?.let { estimacionDesde(it) }
        return avisoCreado to estimacion
    }

    /** Avisos de cercanía del vecino, del más reciente al más antiguo. */
    suspend fun misAvisos(vecinoId: String): List<AvisoVecino> {
        val texto = peticion(
            "GET", "/avisos/vecino/${segmento(vecinoId)}", null, conToken = true,
        )
        return objetosDesde(texto, "avisos").map { aviso ->
            AvisoVecino(
                id = textoDe(aviso, "id"),
                mensaje = textoDe(aviso, "mensaje"),
                etaMinutos = numeroONulo(aviso, "etaMinutos"),
                creadoEn = textoDe(aviso, "creadoEn", "creadaEn"),
                leido = aviso.optBoolean("leido", false),
            )
        }.sortedByDescending { it.creadoEn }
    }

    /**
     * Envía la posición GPS del celular del conductor. Tiempos de espera
     * cortos (conexión 10 s, lectura 20 s) para no bloquear el envío
     * periódico si la señal está mala: si falla, la siguiente posición sale
     * en el próximo ciclo. La velocidad se recorta al rango que acepta el
     * servidor (0 a 200 km/h).
     */
    suspend fun enviarPosicion(
        turnoId: String,
        lat: Double,
        lng: Double,
        velocidadKmh: Double,
        rumbo: Double?,
        precisionM: Double?,
    ) {
        if (!lat.isFinite() || !lng.isFinite() || !velocidadKmh.isFinite()) {
            throw ErrorApi("La ubicación del celular aún no es válida. Espera la señal GPS.")
        }
        val cuerpo = JSONObject()
            .put("lat", lat.coerceIn(-90.0, 90.0))
            .put("lng", lng.coerceIn(-180.0, 180.0))
            .put("velocidadKmh", velocidadKmh.coerceIn(0.0, 200.0))
            .put("fuente", "telefono")
            .put("registradaEn", ahoraIsoUtc())
        if (rumbo != null && rumbo.isFinite()) cuerpo.put("rumbo", rumbo)
        if (precisionM != null && precisionM.isFinite()) {
            cuerpo.put("precisionM", precisionM.coerceAtLeast(0.0))
        }
        peticion(
            "POST",
            "/turnos/${segmento(turnoId)}/posiciones",
            cuerpo, conToken = true,
            timeoutConexionMs = 10_000,
            timeoutLecturaMs = 20_000,
        )
    }

    suspend fun cerrarTurno(turnoId: String) {
        peticion(
            "POST",
            "/turnos/${segmento(turnoId)}/cerrar",
            JSONObject(), conToken = true,
        )
    }

    suspend fun pausarTurno(turnoId: String) {
        peticion(
            "POST",
            "/turnos/${segmento(turnoId)}/pausar",
            JSONObject(), conToken = true,
        )
    }

    suspend fun reanudarTurno(turnoId: String) {
        peticion(
            "POST",
            "/turnos/${segmento(turnoId)}/reanudar",
            JSONObject(), conToken = true,
        )
    }

    fun cerrarSesion() {
        token = null
    }

    /**
     * Parseo de GET /configuracion al modelo puro de Tareas.kt. Tolerante:
     * campo ausente o nulo cae en el valor por defecto del servidor, y una
     * franja sin horas se descarta en vez de tumbar toda la configuración.
     * Internal para poder probarlo en JVM sin red.
     */
    internal fun configuracionDesde(raiz: JSONObject): ConfiguracionOrganizacion {
        val json = raiz.optJSONObject("configuracion") ?: raiz
        val franjasJson = json.optJSONArray("franjas") ?: JSONArray()
        val franjas = (0 until franjasJson.length()).mapNotNull { i ->
            val f = franjasJson.optJSONObject(i) ?: return@mapNotNull null
            val inicio = textoDe(f, "horaInicio")
            val fin = textoDe(f, "horaFin")
            if (inicio.isBlank() || fin.isBlank()) return@mapNotNull null
            FranjaHoraria(
                id = textoDe(f, "id"),
                nombre = textoDe(f, "nombre"),
                horaInicio = inicio,
                horaFin = fin,
                activa = f.optBoolean("activa", true),
                etiqueta = textoDe(f, "etiqueta").ifBlank {
                    "${inicio.removePrefix("0")}-${fin.removePrefix("0")}"
                },
            )
        }
        val diasJson = json.optJSONArray("diasServicio") ?: JSONArray()
        return ConfiguracionOrganizacion(
            organizacionId = textoDe(json, "organizacionId"),
            nombreOrganizacion = textoDe(json, "nombreOrganizacion"),
            zonaHoraria = textoDe(json, "zonaHoraria").ifBlank { "America/Lima" },
            diasServicio = (0 until diasJson.length())
                .map { diasJson.optInt(it) }.filter { it in 1..7 },
            franjas = franjas,
            avisoCercaniaMinutos = numeroONulo(json, "avisoCercaniaMinutos") ?: 5.0,
            avisoCercaniaRadioM = numeroONulo(json, "avisoCercaniaRadioM") ?: 500.0,
            tiempoQuietoAlertaMin = numeroONulo(json, "tiempoQuietoAlertaMin") ?: 15.0,
            desvioRutaAlertaM = numeroONulo(json, "desvioRutaAlertaM") ?: 150.0,
            sinSenalAlertaMin = numeroONulo(json, "sinSenalAlertaMin") ?: 10.0,
            velocidadMaximaKmh = numeroONulo(json, "velocidadMaximaKmh") ?: 60.0,
            recordatorioConductorMin = numeroONulo(json, "recordatorioConductorMin") ?: 60.0,
            actualizadaEn = textoDe(json, "actualizadaEn"),
        )
    }

    /** Acepta un arreglo directo o envuelto: {asignaciones: [...]} / {items: [...]}. */
    private fun arregloDesde(texto: String, clave: String): JSONArray {
        val limpio = texto.trim()
        if (limpio.startsWith("[")) return JSONArray(limpio)
        val objeto = JSONObject(limpio)
        return objeto.optJSONArray(clave)
            ?: objeto.optJSONArray("items")
            ?: objeto.optJSONArray("datos")
            ?: JSONArray()
    }

    /** Como [arregloDesde] pero ya convertido a lista de objetos. */
    private fun objetosDesde(respuesta: String, clave: String): List<JSONObject> {
        val arreglo = arregloDesde(respuesta, clave)
        return (0 until arreglo.length()).mapNotNull { arreglo.optJSONObject(it) }
    }

    /**
     * Lista de apoyo para el mapa: si ese endpoint falla, devuelve lista
     * vacía y el turno se pinta con datos de respaldo. La cancelación de la
     * corrutina sí se propaga (no se traga).
     */
    private suspend fun objetosOpcional(ruta: String, clave: String): List<JSONObject> =
        try {
            objetosDesde(peticion("GET", ruta, null, conToken = true), clave)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            emptyList()
        }

    /** Primer texto no vacío entre las claves dadas; "" si ninguna viene. */
    private fun textoDe(json: JSONObject?, vararg claves: String): String {
        if (json == null) return ""
        for (clave in claves) {
            val valor = json.optString(clave).trim()
            if (valor.isNotBlank() && valor != "null") return valor
        }
        return ""
    }

    /** Número de la clave, o null si falta, viene nulo o no es un número válido. */
    private fun numeroONulo(json: JSONObject, clave: String): Double? {
        if (!json.has(clave) || json.isNull(clave)) return null
        return json.optDouble(clave, Double.NaN).takeIf { it.isFinite() }
    }

    /** Punto desde un objeto {lat,lng}; null si faltan o salen del mapa. */
    private fun puntoDesde(json: JSONObject): PuntoMapa? {
        val lat = numeroONulo(json, "lat") ?: return null
        val lng = numeroONulo(json, "lng") ?: return null
        if (lat !in -90.0..90.0 || lng !in -180.0..180.0) return null
        return PuntoMapa(lat, lng)
    }

    private fun puntosDesde(arreglo: JSONArray?): List<PuntoMapa> {
        if (arreglo == null) return emptyList()
        return (0 until arreglo.length()).mapNotNull { i ->
            arreglo.optJSONObject(i)?.let { puntoDesde(it) }
        }
    }

    private fun paradasDesde(arreglo: JSONArray?): List<ParadaAsignacion> {
        if (arreglo == null) return emptyList()
        return (0 until arreglo.length()).map { i ->
            val parada = arreglo.optJSONObject(i) ?: JSONObject()
            ParadaAsignacion(
                orden = parada.optInt("orden", i + 1),
                nombre = textoDe(parada, "nombre").ifBlank { "Parada ${i + 1}" },
                lat = numeroONulo(parada, "lat"),
                lng = numeroONulo(parada, "lng"),
            )
        }.sortedBy { it.orden }
    }

    private fun estimacionDesde(json: JSONObject): EstimacionVecino {
        val minutos = numeroONulo(json, "minutos")
            ?: numeroONulo(json, "etaMinutos")
            ?: 0.0
        val minutosTexto = if (minutos == minutos.toInt().toDouble()) {
            minutos.toInt().toString()
        } else {
            String.format(Locale.US, "%.1f", minutos)
        }
        return EstimacionVecino(
            minutos = minutos,
            distanciaKm = numeroONulo(json, "distanciaKm") ?: 0.0,
            motor = textoDe(json, "motor"),
            mensaje = textoDe(json, "mensaje")
                .ifBlank { "Llegada estimada: $minutosTexto minutos." },
        )
    }

    /** Hoy en hora de Lima (la operación diaria se cuenta ahí, igual que el servidor). */
    private fun hoyLima(): String =
        SimpleDateFormat("yyyy-MM-dd", Locale.US)
            .apply { timeZone = TimeZone.getTimeZone("America/Lima") }
            .format(Date())

    /** Ahora en ISO UTC, como espera registradaEn del servidor. */
    private fun ahoraIsoUtc(): String =
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            .apply { timeZone = TimeZone.getTimeZone("UTC") }
            .format(Date())

    private fun segmento(valor: String): String =
        URLEncoder.encode(valor, "UTF-8").replace("+", "%20")

    private suspend fun peticion(
        metodo: String,
        ruta: String,
        cuerpo: JSONObject?,
        conToken: Boolean,
        // Por defecto, largos: Render gratis duerme y despertar toma ~1 minuto.
        // El GPS pasa tiempos cortos para no bloquear su envío periódico.
        timeoutConexionMs: Int = 20_000,
        timeoutLecturaMs: Int = 60_000,
    ): String = withContext(Dispatchers.IO) {
        val base = urlBase.trim().trimEnd('/')
        if (base.isBlank()) {
            throw ErrorApi("Falta la dirección del servidor. Revísala en la pantalla de ingreso.")
        }
        if (conToken && token.isNullOrBlank()) {
            throw ErrorApi("Tu sesión venció. Ingresa de nuevo.", 401)
        }
        val conexion = try {
            URL("$base$ruta").openConnection() as HttpURLConnection
        } catch (e: Exception) {
            throw ErrorApi("La dirección del servidor no es válida: $base")
        }
        try {
            conexion.requestMethod = metodo
            conexion.setRequestProperty("Accept", "application/json")
            if (conToken) {
                conexion.setRequestProperty("Authorization", "Bearer $token")
            }
            conexion.connectTimeout = timeoutConexionMs
            conexion.readTimeout = timeoutLecturaMs
            if (cuerpo != null) {
                conexion.doOutput = true
                conexion.setRequestProperty("Content-Type", "application/json")
                conexion.outputStream.use { it.write(cuerpo.toString().toByteArray()) }
            }
            val codigo = conexion.responseCode
            val texto = if (codigo in 200..299) {
                conexion.inputStream?.bufferedReader()?.readText().orEmpty()
            } else {
                conexion.errorStream?.bufferedReader()?.readText().orEmpty()
            }
            if (codigo !in 200..299) {
                throw ErrorApi(mensajeDeError(codigo, texto), codigo)
            }
            texto
        } catch (e: ErrorApi) {
            throw e
        } catch (e: UnknownHostException) {
            throw ErrorApi(
                "Sin conexión: no se encontró el servidor. Revisa tu internet " +
                    "o la dirección del servidor y reintenta.",
            )
        } catch (e: SocketTimeoutException) {
            throw ErrorApi(
                "El servidor tardó demasiado (en el plan gratis se duerme y " +
                    "despertar toma cerca de un minuto). Reintenta en unos segundos.",
            )
        } catch (e: IOException) {
            throw ErrorApi(
                "No se pudo conectar con el servidor. Revisa tu internet y reintenta.",
            )
        } finally {
            conexion.disconnect()
        }
    }

    private fun mensajeDeError(codigo: Int, texto: String): String {
        val delServidor = try {
            val json = JSONObject(texto)
            when (val m = json.opt("message")) {
                is String -> m
                is JSONArray -> (0 until m.length()).joinToString(". ") { m.optString(it) }
                else -> json.optString("error")
            }
        } catch (e: Exception) {
            ""
        }
        return when {
            codigo == 401 && delServidor.isNotBlank() -> delServidor
            codigo == 401 -> "Correo o clave incorrectos, o tu sesión venció. Ingresa de nuevo."
            codigo == 403 ->
                "Esta cuenta no tiene permiso para esta acción."
            codigo == 404 ->
                "El servidor aún no tiene esta función (404). Puede estar " +
                    "desplegándose; reintenta en unos minutos."
            codigo >= 500 ->
                "El servidor tuvo un problema (error $codigo). Reintenta en unos minutos."
            delServidor.isNotBlank() -> delServidor
            else -> "El servidor respondió con error $codigo. Reintenta."
        }
    }
}

/**
 * Sesión guardada en el celular (SharedPreferences): token, datos básicos del
 * usuario y servidor elegido, para que el conductor no ingrese cada vez.
 * Nota honesta: es almacenamiento simple de la demo, no cifrado; antes de un
 * piloto real conviene mover el token a almacenamiento cifrado.
 */
object SesionLocal {

    private const val PREFERENCIAS = "wasilimpia_sesion"
    private const val CLAVE_TOKEN = "token"
    private const val CLAVE_ID = "usuario_id"
    private const val CLAVE_NOMBRE = "usuario_nombre"
    private const val CLAVE_CORREO = "usuario_correo"
    private const val CLAVE_ROL = "usuario_rol"
    private const val CLAVE_SERVIDOR = "servidor"

    fun guardar(contexto: Context, usuario: ApiCliente.UsuarioSesion) {
        contexto.getSharedPreferences(PREFERENCIAS, Context.MODE_PRIVATE)
            .edit()
            .putString(CLAVE_TOKEN, ApiCliente.token)
            .putString(CLAVE_ID, usuario.id)
            .putString(CLAVE_NOMBRE, usuario.nombre)
            .putString(CLAVE_CORREO, usuario.correo)
            .putString(CLAVE_ROL, usuario.rol)
            .putString(CLAVE_SERVIDOR, ApiCliente.urlBase)
            .apply()
    }

    /** Restaura servidor y sesión; devuelve el usuario guardado o null. */
    fun restaurar(contexto: Context): ApiCliente.UsuarioSesion? {
        val prefs = contexto.getSharedPreferences(PREFERENCIAS, Context.MODE_PRIVATE)
        prefs.getString(CLAVE_SERVIDOR, null)?.takeIf { it.isNotBlank() }?.let {
            ApiCliente.urlBase = it
        }
        val token = prefs.getString(CLAVE_TOKEN, null)?.takeIf { it.isNotBlank() }
            ?: return null
        ApiCliente.token = token
        return ApiCliente.UsuarioSesion(
            id = prefs.getString(CLAVE_ID, "").orEmpty(),
            nombre = prefs.getString(CLAVE_NOMBRE, "").orEmpty(),
            correo = prefs.getString(CLAVE_CORREO, "").orEmpty(),
            rol = prefs.getString(CLAVE_ROL, "").orEmpty(),
        )
    }

    /** Guarda solo el servidor elegido (aunque aún no haya sesión). */
    fun guardarServidor(contexto: Context) {
        contexto.getSharedPreferences(PREFERENCIAS, Context.MODE_PRIVATE)
            .edit()
            .putString(CLAVE_SERVIDOR, ApiCliente.urlBase)
            .apply()
    }

    fun borrar(contexto: Context) {
        val servidor = ApiCliente.urlBase
        contexto.getSharedPreferences(PREFERENCIAS, Context.MODE_PRIVATE)
            .edit().clear().putString(CLAVE_SERVIDOR, servidor).apply()
        ApiCliente.cerrarSesion()
    }
}
