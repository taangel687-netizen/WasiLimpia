package pe.wasilimpia.datos

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Cliente del servicio ETA (services/eta, contrato en contracts/openapi/eta.yaml).
 * Sin librerías extra: HttpURLConnection + org.json, que ya vienen en Android.
 *
 * En desarrollo, el emulador llega a la PC con 10.0.2.2; en un celular real
 * se usa la IP de la PC en la misma red o la URL desplegada del servicio.
 * Nunca poner credenciales aquí: el servicio ETA no las usa.
 */
object EtaCliente {

    var urlBase: String = "https://wasilimpia-eta.onrender.com"

    data class Estimacion(val minutos: Double, val motor: String)

    suspend fun estimar(
        distanciaKm: Double,
        velocidadKmh: Double,
        hora: Int,
        zona: String,
        paradasRestantes: Int,
    ): Estimacion = withContext(Dispatchers.IO) {
        val cuerpo = JSONObject()
            .put("distancia_km", distanciaKm)
            .put("velocidad_kmh", velocidadKmh)
            .put("hora", hora)
            .put("zona", zona)
            .put("paradas_restantes", paradasRestantes)
            .toString()

        val conexion = URL("$urlBase/estimar").openConnection() as HttpURLConnection
        try {
            conexion.requestMethod = "POST"
            conexion.setRequestProperty("Content-Type", "application/json")
            conexion.connectTimeout = 5000
            conexion.readTimeout = 5000
            conexion.doOutput = true
            conexion.outputStream.use { it.write(cuerpo.toByteArray()) }
            val respuesta = conexion.inputStream.bufferedReader().readText()
            val json = JSONObject(respuesta)
            Estimacion(
                minutos = json.getDouble("minutos"),
                motor = json.getString("motor"),
            )
        } finally {
            conexion.disconnect()
        }
    }
}
