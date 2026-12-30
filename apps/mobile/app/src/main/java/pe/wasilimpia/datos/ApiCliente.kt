package pe.wasilimpia.datos

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URL
import java.net.URLEncoder
import java.net.UnknownHostException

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

    fun cerrarSesion() {
        token = null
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

    private fun segmento(valor: String): String =
        URLEncoder.encode(valor, "UTF-8").replace("+", "%20")

    private suspend fun peticion(
        metodo: String,
        ruta: String,
        cuerpo: JSONObject?,
        conToken: Boolean,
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
            // Render gratis duerme: despertar puede tomar cerca de un minuto.
            conexion.connectTimeout = 20_000
            conexion.readTimeout = 60_000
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
                "Esta cuenta no tiene permiso de conductor para ver asignaciones."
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
