package pe.wasilimpia.ui

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import pe.wasilimpia.datos.ApiCliente
import pe.wasilimpia.datos.Coordenada
import pe.wasilimpia.datos.ParadaZona
import pe.wasilimpia.datos.ResolucionZona
import pe.wasilimpia.datos.RutaZona
import pe.wasilimpia.datos.ZonaDisponible
import pe.wasilimpia.datos.ZonaVecino
import pe.wasilimpia.datos.SesionLocal
import pe.wasilimpia.ubicacion.EstadoUbicacion
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

// Pantallas de WasiLimpia, simples y en una sola columna que se desplaza:
//  - Vecino: mapa real arriba (altura fija), llegada estimada en grande,
//    camión cercano y aviso de cercanía. Sin tecnicismos.
//  - Conductor en recorrido: mapa de altura fija dentro de su tarjeta y
//    los controles de GPS DEBAJO del mapa, nunca encima.
// El ingreso y la configuración del servidor viven fuera de estas
// pantallas (otro frente): aquí se asume la sesión ya iniciada y, si no
// hay sesión, se dice claro qué hacer. Nada de campos de servidor ni
// formularios de ingreso duplicados.

private const val CENTRO_LAT = -12.0651
private const val CENTRO_LNG = -75.2049
private const val REFRESCO_MS = 15_000L

/** Altura fija del mapa del conductor, dentro de su tarjeta. */
internal val ALTO_MAPA_CONDUCTOR = 260.dp

/** Altura fija del mapa del vecino y de avisos. */
internal val ALTO_MAPA_VECINO = 280.dp

@Composable
fun EncabezadoMarca(subtitulo: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(
            modifier = Modifier
                .size(44.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(MaterialTheme.colorScheme.primaryContainer),
            contentAlignment = Alignment.Center,
        ) {
            // Casa (wasi) con pin: marca simplificada hasta importar el logo SVG.
            Text(
                "⌂", color = MaterialTheme.colorScheme.primary,
                style = MaterialTheme.typography.titleLarge,
            )
        }
        Spacer(Modifier.size(12.dp))
        Column(Modifier.weight(1f)) {
            Row {
                Text(
                    "Wasi", style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onBackground,
                )
                Text(
                    "Limpia", style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
            Text(
                subtitulo, style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
fun ChipEnVivo(texto: String, color: Color = VerdeMenta) {
    // La menta pura no contrasta sobre blanco: en claro se usa el primary.
    val colorTexto = if (color == VerdeMenta) MaterialTheme.colorScheme.primary else color
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, colorTexto, RoundedCornerShape(50))
            .padding(horizontal = 12.dp, vertical = 5.dp),
    ) {
        Text(
            "● $texto", style = MaterialTheme.typography.labelSmall,
            color = colorTexto, maxLines = 1, overflow = TextOverflow.Ellipsis,
        )
    }
}

/** Botón grande de ancho completo: el paso principal de cada pantalla. */
@Composable
fun BotonPrincipal(texto: String, habilitado: Boolean = true, alPulsar: () -> Unit = {}) {
    Button(
        onClick = alPulsar,
        enabled = habilitado,
        modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
        shape = RoundedCornerShape(14.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = MaterialTheme.colorScheme.primary,
            contentColor = MaterialTheme.colorScheme.onPrimary,
        ),
    ) {
        Text(
            texto, fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.Center, maxLines = 2,
        )
    }
}

/** Botón secundario de ancho completo (nunca dos botones apretados en fila). */
@Composable
internal fun BotonSecundario(
    texto: String,
    habilitado: Boolean = true,
    colorTexto: Color? = null,
    alPulsar: () -> Unit = {},
) {
    OutlinedButton(
        onClick = alPulsar,
        enabled = habilitado,
        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
        shape = RoundedCornerShape(14.dp),
    ) {
        Text(
            texto, fontWeight = FontWeight.SemiBold,
            color = colorTexto ?: MaterialTheme.colorScheme.primary,
            textAlign = TextAlign.Center, maxLines = 2,
        )
    }
}

/** Tarjeta clara con borde suave; el fondo sale de MaterialTheme. */
@Composable
internal fun Tarjeta(
    modifier: Modifier = Modifier,
    borde: Color? = null,
    relleno: Dp = 16.dp,
    contenido: @Composable () -> Unit,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(
                1.dp, borde ?: MaterialTheme.colorScheme.outline,
                RoundedCornerShape(18.dp),
            )
            .padding(relleno),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        contenido()
    }
}

/** Dato con etiqueta arriba y valor debajo: no se corta en pantalla chica. */
@Composable
internal fun FilaDato(etiqueta: String, valor: String) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(
            etiqueta.uppercase(), style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Text(
            valor, style = MaterialTheme.typography.bodyLarge,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.onSurface,
        )
    }
}

@Composable
internal fun TarjetaErrorUi(mensaje: String, alReintentar: () -> Unit) {
    Tarjeta(borde = MaterialTheme.colorScheme.tertiary) {
        Text(
            mensaje, style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurface,
        )
        BotonPrincipal("Reintentar") { alReintentar() }
    }
}

@Composable
internal fun TarjetaMensajeUi(mensaje: String) {
    Tarjeta(borde = MaterialTheme.colorScheme.primary) {
        Text(
            mensaje, style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurface,
        )
    }
}

@Composable
internal fun CargandoUi(texto: String) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
        Text(
            texto, style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
        )
    }
}

/**
 * Sin sesión: mensaje claro, sin formulario duplicado. El ingreso lo hace
 * la pantalla principal; aquí solo se ofrece volver a revisar si la
 * persona ya ingresó.
 */
@Composable
internal fun SinSesionUi(
    subtitulo: String,
    detalle: String,
    error: String?,
    alRevisarSesion: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        EncabezadoMarca(subtitulo)
        Tarjeta {
            Text(
                "Primero inicia sesión",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Text(
                detalle,
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (!error.isNullOrBlank()) {
                Text(
                    error, style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.tertiary,
                )
            }
            BotonPrincipal("Ya ingresé, revisar de nuevo") { alRevisarSesion() }
        }
    }
}

/** Cuenta equivocada para esta pantalla (p. ej. conductor en la de vecino). */
@Composable
internal fun RolEquivocadoUi(
    subtitulo: String,
    mensaje: String,
    alCerrarSesion: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        EncabezadoMarca(subtitulo)
        Tarjeta {
            Text(
                mensaje, style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
            BotonPrincipal("Cerrar sesión e ingresar con la cuenta correcta") {
                alCerrarSesion()
            }
        }
    }
}

/**
 * Mensaje de error en palabras simples: nunca se muestra una dirección
 * de servidor ni jerga técnica en pantalla.
 */
internal fun mensajeSimple(error: Exception, respaldo: String): String {
    if (error is ApiCliente.ErrorApi) {
        if (error.codigoHttp == 401) return "Tu sesión venció. Ingresa de nuevo."
        val texto = error.message.orEmpty()
        val tecnico = texto.contains("http", ignoreCase = true) ||
            texto.contains("servidor", ignoreCase = true) ||
            texto.contains("404") || texto.contains("500")
        if (texto.isNotBlank() && !tecnico) return texto
        return "No se pudo conectar. Revisa tu internet y reintenta en unos segundos."
    }
    return respaldo
}

/** Distancia en km entre dos puntos (para elegir el camión más cercano). */
private fun distanciaKm(lat1: Double, lng1: Double, lat2: Double, lng2: Double): Double {
    val radioTierra = 6371.0
    val dLat = Math.toRadians(lat2 - lat1)
    val dLng = Math.toRadians(lng2 - lng1)
    val a = sin(dLat / 2) * sin(dLat / 2) +
        cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) *
        sin(dLng / 2) * sin(dLng / 2)
    return radioTierra * 2 * atan2(sqrt(a), sqrt(1 - a))
}

private fun distanciaLegible(km: Double): String =
    if (km < 1) "${(km * 1000).roundToInt()} metros" else "%.1f km".format(km)

/** El turno en vivo más cercano a la casa; si no hay casa, el primero activo. */
private fun turnoPrincipal(
    turnos: List<ApiCliente.TurnoEnVivo>,
    casa: ApiCliente.CasaVecino?,
    seleccionadoId: String?,
): ApiCliente.TurnoEnVivo? {
    turnos.firstOrNull { it.turnoId == seleccionadoId }?.let { return it }
    val conSenal = turnos.filter { it.lat != null && it.lng != null }
    if (casa != null && conSenal.isNotEmpty()) {
        return conSenal.minByOrNull {
            distanciaKm(casa.lat, casa.lng, it.lat ?: casa.lat, it.lng ?: casa.lng)
        }
    }
    return conSenal.firstOrNull() ?: turnos.firstOrNull()
}

/** Marcadores del mapa del vecino: su casa + cada camión con señal. */
private fun marcadoresVecino(
    turnos: List<ApiCliente.TurnoEnVivo>,
    casa: ApiCliente.CasaVecino?,
): List<MarcadorMapa> {
    val lista = mutableListOf<MarcadorMapa>()
    if (casa != null) {
        lista += MarcadorMapa(
            lat = casa.lat, lng = casa.lng, codigo = "Casa",
            titulo = casa.direccion.ifBlank { "Tu casa" }, esCasa = true,
        )
    }
    turnos.forEach { turno ->
        val lat = turno.lat
        val lng = turno.lng
        if (lat != null && lng != null) {
            lista += MarcadorMapa(
                lat = lat, lng = lng,
                codigo = turno.vehiculoCodigo.ifBlank { "Camión" },
                titulo = listOf(turno.vehiculoCodigo, turno.rutaNombre)
                    .filter { it.isNotBlank() }.joinToString(" · "),
            )
        }
    }
    return lista
}

/** Mapa dentro de su tarjeta, altura fija y estado debajo (sin solapar). */
@Composable
private fun TarjetaMapaVecino(
    turnos: List<ApiCliente.TurnoEnVivo>,
    casa: ApiCliente.CasaVecino?,
    principal: ApiCliente.TurnoEnVivo?,
    avisoCercania: Boolean,
) {
    Tarjeta(relleno = 12.dp) {
        MapaReal(
            modifier = Modifier
                .fillMaxWidth()
                .height(ALTO_MAPA_VECINO)
                .clip(RoundedCornerShape(14.dp)),
            marcadores = marcadoresVecino(turnos, casa),
            rutaPlanificada = principal?.rutaPlanificada
                ?.map { it.lat to it.lng } ?: emptyList(),
            trayecto = principal?.trayecto
                ?.map { it.lat to it.lng } ?: emptyList(),
            centroLat = casa?.lat ?: principal?.lat ?: CENTRO_LAT,
            centroLng = casa?.lng ?: principal?.lng ?: CENTRO_LNG,
            zoom = 15.0,
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            ChipEnVivo(
                when {
                    avisoCercania -> "CERCA DE TU CASA"
                    turnos.isEmpty() -> "SIN CAMIONES EN RUTA"
                    else -> "EN VIVO"
                },
                if (avisoCercania) MaterialTheme.colorScheme.tertiary else VerdeMenta,
            )
            Text(
                "Se actualiza solo cada 15 segundos.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.weight(1f),
            )
        }
    }
}



/** Días y franjas de servicio según la configuración, si está disponible. */
private data class ConfigServicioUi(val dias: List<Int>, val franjas: List<String>)

/**
 * Zona elegida a mano por el vecino, guardada en el celular por cuenta.
 * Si su casa tiene coordenadas, la zona se resuelve sola con
 * [ZonaVecino.resolver]; la elección manual queda como respaldo y para
 * corregirla cuando quiera.
 */
private object ZonaElegidaLocal {
    private const val ARCHIVO = "wasilimpia_zona_vecino"
    fun leer(contexto: Context, correo: String): ZonaDisponible? {
        val prefs = contexto.getSharedPreferences(ARCHIVO, Context.MODE_PRIVATE)
        val id = prefs.getString("id_$correo", null)?.takeIf { it.isNotBlank() } ?: return null
        return ZonaDisponible(
            id = id,
            nombre = prefs.getString("nombre_$correo", "").orEmpty(),
            slug = "",
            franja = prefs.getString("franja_$correo", "").orEmpty(),
        )
    }
    fun guardar(contexto: Context, correo: String, zona: ZonaDisponible) {
        contexto.getSharedPreferences(ARCHIVO, Context.MODE_PRIVATE).edit()
            .putString("id_$correo", zona.id)
            .putString("nombre_$correo", zona.nombre)
            .putString("franja_$correo", zona.franja)
            .apply()
    }
}

/** Petición simple de lectura; el error sale en palabras claras. */
private suspend fun pedirTexto(ruta: String): String = withContext(Dispatchers.IO) {
    val base = ApiCliente.urlBase.trim().trimEnd('/')
    val conexion = URL("$base$ruta").openConnection() as HttpURLConnection
    try {
        conexion.requestMethod = "GET"
        conexion.connectTimeout = 20_000
        conexion.readTimeout = 60_000
        conexion.setRequestProperty("Accept", "application/json")
        ApiCliente.token?.takeIf { it.isNotBlank() }?.let {
            conexion.setRequestProperty("Authorization", "Bearer $it")
        }
        val codigo = conexion.responseCode
        if (codigo in 200..299) {
            conexion.inputStream?.bufferedReader()?.readText().orEmpty()
        } else {
            throw ApiCliente.ErrorApi(
                "No se pudo cargar. Revisa tu conexión y reintenta.", codigo,
            )
        }
    } finally {
        conexion.disconnect()
    }
}

/** Lista de zonas para que el vecino elija la suya a mano. */
private suspend fun cargarZonasServicio(): List<ZonaDisponible> {
    val texto = pedirTexto("/zonas").trim()
    val arreglo = if (texto.startsWith("[")) {
        org.json.JSONArray(texto)
    } else {
        val objeto = JSONObject(texto)
        objeto.optJSONArray("zonas") ?: objeto.optJSONArray("items")
            ?: org.json.JSONArray()
    }
    return (0 until arreglo.length()).mapNotNull { i ->
        val z = arreglo.optJSONObject(i) ?: return@mapNotNull null
        val nombre = z.optString("nombre").trim()
        if (nombre.isBlank()) return@mapNotNull null
        ZonaDisponible(
            id = z.optString("id").trim(),
            nombre = nombre,
            slug = z.optString("slug").trim(),
            franja = z.optString("franja").trim(),
        )
    }.sortedBy { it.nombre }
}

/** Rutas publicadas con paradas/trazado, para resolver la zona por casa. */
private suspend fun cargarRutasZona(): List<RutaZona> {
    val texto = pedirTexto("/rutas").trim()
    val arreglo = if (texto.startsWith("[")) {
        org.json.JSONArray(texto)
    } else {
        val objeto = JSONObject(texto)
        objeto.optJSONArray("rutas") ?: objeto.optJSONArray("items")
            ?: org.json.JSONArray()
    }
    fun punto(o: JSONObject): Coordenada? {
        if (!o.has("lat") || o.isNull("lat") || !o.has("lng") || o.isNull("lng")) return null
        return Coordenada(o.optDouble("lat"), o.optDouble("lng"))
    }
    return (0 until arreglo.length()).mapNotNull { i ->
        val r = arreglo.optJSONObject(i) ?: return@mapNotNull null
        val paradasJson = r.optJSONArray("paradas") ?: org.json.JSONArray()
        val trazadoJson = r.optJSONArray("trazado") ?: org.json.JSONArray()
        RutaZona(
            id = r.optString("id").trim(),
            nombre = r.optString("nombre").trim(),
            zonaId = r.optString("zonaId").trim(),
            estado = r.optString("estado", "publicada").trim().ifBlank { "publicada" },
            paradas = (0 until paradasJson.length()).mapNotNull { j ->
                val parada = paradasJson.optJSONObject(j) ?: return@mapNotNull null
                val coord = punto(parada) ?: return@mapNotNull null
                ParadaZona(
                    id = parada.optString("id").trim(),
                    nombre = parada.optString("nombre").trim(),
                    lat = coord.lat, lng = coord.lng,
                )
            },
            trazado = (0 until trazadoJson.length()).mapNotNull { j ->
                trazadoJson.optJSONObject(j)?.let { punto(it) }
            },
        )
    }
}

/**
 * Días y franjas desde la configuración. Hoy esa configuración puede no
 * estar disponible para la cuenta de vecino: en ese caso devuelve null y
 * la pantalla muestra el horario de su zona sin inventar días.
 */
private suspend fun cargarConfigServicio(): ConfigServicioUi? = runCatching {
    val raiz = JSONObject(pedirTexto("/configuracion"))
    val config = raiz.optJSONObject("configuracion") ?: raiz
    val diasJson = config.optJSONArray("diasServicio") ?: org.json.JSONArray()
    val dias = (0 until diasJson.length()).mapNotNull { diasJson.optInt(it, 0).takeIf { d -> d in 1..7 } }
    val franjasJson = config.optJSONArray("franjas") ?: org.json.JSONArray()
    val franjas = (0 until franjasJson.length()).mapNotNull { i ->
        val f = franjasJson.optJSONObject(i) ?: return@mapNotNull null
        if (f.has("activa") && !f.optBoolean("activa", true)) return@mapNotNull null
        val etiqueta = f.optString("etiqueta").trim().ifBlank {
            listOf(f.optString("horaInicio"), f.optString("horaFin"))
                .filter { it.isNotBlank() }.joinToString("-")
        }
        val nombre = f.optString("nombre").trim()
        listOf(nombre, franjaLegible(etiqueta)).filter { it.isNotBlank() }
            .joinToString(" · ").takeIf { it.isNotBlank() }
    }
    if (dias.isEmpty() && franjas.isEmpty()) null else ConfigServicioUi(dias, franjas)
}.getOrNull()

/** "9:00-11:30" -> "9:00 a. m. a 11:30 a. m."; si no calza, tal cual. */
private fun franjaLegible(franja: String): String {
    val horas = Regex("""(\d{1,2}):(\d{2})""").findAll(franja).toList()
    if (horas.size < 2) return franja
    fun legible(m: MatchResult): String {
        val hora = m.groupValues[1].toIntOrNull() ?: return m.value
        val minuto = m.groupValues[2]
        val sufijo = if (hora < 12) "a. m." else "p. m."
        val hora12 = when { hora == 0 -> 12; hora > 12 -> hora - 12; else -> hora }
        return "$hora12:$minuto $sufijo"
    }
    return "${legible(horas[0])} a ${legible(horas[1])}"
}

private fun diasLegibles(dias: List<Int>): String {
    val nombres = listOf(
        "lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo",
    )
    val ordenados = dias.distinct().sorted()
    if (ordenados.isEmpty()) return ""
    // Tramo continuo desde el lunes: "de lunes a sábado".
    val continuo = ordenados == (ordenados.first()..ordenados.last()).toList()
    return if (continuo && ordenados.size > 2) {
        "De ${nombres[ordenados.first() - 1]} a ${nombres[ordenados.last() - 1]}"
    } else {
        ordenados.joinToString(", ") { nombres[it - 1] }
            .replaceFirstChar { it.uppercase() }
    }
}

/**
 * «Tu zona» bien visible. Si el vecino aún no confirmó su casa/zona,
 * tarjeta clara «Confirma tu casa» para elegir su zona de la lista y
 * guardarla en el celular; con zona conocida, cambiarla es un toque.
 */
@Composable
private fun TarjetaTuZona(
    miZona: ZonaDisponible?,
    direccionCasa: String?,
    zonas: List<ZonaDisponible>,
    cargandoZonas: Boolean,
    errorZonas: String?,
    mostrarSelector: Boolean,
    distanciasM: Map<String, Int?> = emptyMap(),
    alMostrarSelector: (Boolean) -> Unit,
    alElegirZona: (ZonaDisponible) -> Unit,
    alReintentarZonas: () -> Unit,
) {
    Tarjeta(
        borde = if (miZona == null) MaterialTheme.colorScheme.tertiary
        else MaterialTheme.colorScheme.primary,
    ) {
        if (miZona == null) {
            Text(
                "Confirma tu casa",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Text(
                "Elige la zona donde está tu casa para ver solo los " +
                    "camiones que pasan por ahí, su horario y cuándo " +
                    "llega el próximo.",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (!mostrarSelector) {
                BotonPrincipal("Elegir mi zona") { alMostrarSelector(true) }
            }
        } else {
            Text(
                "TU ZONA",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                "Tu zona: ${miZona.nombre}",
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.primary,
            )
            if (!direccionCasa.isNullOrBlank()) {
                Text(
                    direccionCasa,
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }
            if (miZona.franja.isNotBlank()) {
                Text(
                    "Horario de tu zona: ${franjaLegible(miZona.franja)}",
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }
            if (!mostrarSelector) {
                BotonSecundario("Cambiar mi zona") { alMostrarSelector(true) }
            }
        }

        if (mostrarSelector) {
            when {
                cargandoZonas -> CargandoUi("Buscando las zonas…")
                errorZonas != null -> {
                    Text(
                        errorZonas,
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    BotonPrincipal("Reintentar") { alReintentarZonas() }
                }
                zonas.isEmpty() -> Text(
                    "Todavía no hay zonas para elegir. Reintenta en unos minutos.",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                else -> {
                    Text(
                        "Toca tu zona:",
                        style = MaterialTheme.typography.bodyLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    zonas.sortedBy { distanciasM[it.id] ?: Int.MAX_VALUE }
                        .forEach { zona ->
                            val distancia = distanciasM[zona.id]
                            BotonSecundario(
                                zona.nombre +
                                    if (zona.franja.isNotBlank()) {
                                        " · ${franjaLegible(zona.franja)}"
                                    } else {
                                        ""
                                    } +
                                    if (distancia != null) {
                                        " · a ${distanciaLegible(distancia / 1000.0)} de tu casa"
                                    } else {
                                        ""
                                    },
                            ) { alElegirZona(zona) }
                        }
                }
            }
            BotonSecundario(
                "Cancelar",
                colorTexto = MaterialTheme.colorScheme.onSurfaceVariant,
            ) { alMostrarSelector(false) }
        }
    }
}

/** Días y horarios de servicio: configuración si hay, horario de zona si no. */
@Composable
private fun TarjetaDiasHorarios(
    miZona: ZonaDisponible?,
    configuracion: ConfigServicioUi?,
) {
    Tarjeta {
        Text(
            "Días y horarios de servicio",
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onSurface,
        )
        if (miZona != null && miZona.franja.isNotBlank()) {
            FilaDato(
                "Horario de ${miZona.nombre}",
                franjaLegible(miZona.franja),
            )
        }
        if (configuracion != null) {
            if (configuracion.dias.isNotEmpty()) {
                FilaDato("Días de servicio", diasLegibles(configuracion.dias))
                val hoy = java.util.Calendar.getInstance()
                    .get(java.util.Calendar.DAY_OF_WEEK)
                // Calendar: domingo=1..sábado=7; configuración: lunes=1..domingo=7.
                val hoyConfig = if (hoy == java.util.Calendar.SUNDAY) 7 else hoy - 1
                Text(
                    if (hoyConfig in configuracion.dias) {
                        "Hoy sí hay servicio en tu zona."
                    } else {
                        "Hoy no hay servicio. Saca tu basura el próximo día de servicio."
                    },
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
            configuracion.franjas.forEach { franja ->
                Text(
                    "• $franja",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }
        } else {
            Text(
                "Los días de servicio de tu zona aparecerán aquí en " +
                    "cuanto estén confirmados. Por ahora guía tu horario " +
                    "por el de tu zona y por el camión en vivo de arriba.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

/** Historial corto de avisos de cercanía dentro de la pantalla vecino. */
@Composable
private fun TarjetaHistorialAvisos(avisos: List<ApiCliente.AvisoVecino>) {
    Tarjeta {
        Text(
            "Historial de avisos",
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onSurface,
        )
        if (avisos.isEmpty()) {
            Text(
                "Todavía no tienes avisos. Cuando tu camión esté cerca " +
                    "de tu casa, te avisaremos aquí.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            avisos.take(5).forEach { aviso ->
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        aviso.mensaje.ifBlank { "El camión estaba cerca de tu casa." },
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    val detalle = buildList {
                        aviso.etaMinutos?.let { add("Llegaba en ${it.roundToInt()} min") }
                        if (aviso.creadoEn.isNotBlank()) add(fechaHoraSimple(aviso.creadoEn))
                    }.joinToString(" · ")
                    if (detalle.isNotBlank()) {
                        Text(
                            detalle,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
            if (avisos.size > 5) {
                Text(
                    "En la pestaña Avisos ves todos tus avisos.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

/**
 * Pantalla vecino, simple: mapa real arriba, llegada estimada por IA en
 * grande, camión cercano, aviso de cercanía y lista corta de camiones.
 * Asume sesión de vecino ya iniciada; sin sesión lo dice claro.
 */
@Composable
fun PantallaVecino(alCambiarSesion: (() -> Unit)? = null) {
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()

    var usuario by remember { mutableStateOf<ApiCliente.UsuarioSesion?>(null) }
    var sesionRevisada by remember { mutableStateOf(false) }
    var casa by remember { mutableStateOf<ApiCliente.CasaVecino?>(null) }
    var turnos by remember { mutableStateOf<List<ApiCliente.TurnoEnVivo>?>(null) }
    var estimacion by remember { mutableStateOf<ApiCliente.EstimacionVecino?>(null) }
    var avisoCercania by remember { mutableStateOf(false) }
    var seleccionadoId by remember { mutableStateOf<String?>(null) }
    var cargando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var recargas by remember { mutableStateOf(0) }
    var zonas by remember { mutableStateOf<List<ZonaDisponible>>(emptyList()) }
    var cargandoZonas by remember { mutableStateOf(false) }
    var errorZonas by remember { mutableStateOf<String?>(null) }
    var zonaElegida by remember { mutableStateOf<ZonaDisponible?>(null) }
    var mostrarSelectorZona by remember { mutableStateOf(false) }
    var configuracion by remember { mutableStateOf<ConfigServicioUi?>(null) }
    var configIntentada by remember { mutableStateOf(false) }
    var avisos by remember { mutableStateOf<List<ApiCliente.AvisoVecino>>(emptyList()) }
    var mensajeZona by remember { mutableStateOf<String?>(null) }
    var resolucionZona by remember { mutableStateOf<ResolucionZona?>(null) }

    fun revisarSesion() {
        usuario = SesionLocal.restaurar(contexto)
        sesionRevisada = true
        alCambiarSesion?.invoke()
    }

    /**
     * Zona del vecino: la de su casa registrada; si no viene, la resuelta
     * por coordenadas de su casa ([ZonaVecino]); si tampoco, la que
     * eligió a mano.
     */
    fun miZonaActual(): ZonaDisponible? {
        val deCasa = casa?.zonaId?.takeIf { it.isNotBlank() }
            ?.let { id -> zonas.firstOrNull { it.id == id } }
        if (deCasa != null) return deCasa
        resolucionZona?.zona?.let { return it }
        val elegida = zonaElegida ?: return null
        // Refrescar nombre/horario desde la lista vigente si ya llegó.
        return zonas.firstOrNull { it.id == elegida.id } ?: elegida
    }

    suspend fun cargarZonas() {
        if (cargandoZonas) return
        cargandoZonas = true
        try {
            zonas = cargarZonasServicio()
            errorZonas = null
        } catch (e: Exception) {
            errorZonas = mensajeSimple(
                e, "No se pudieron cargar las zonas. Revisa tu conexión y reintenta.",
            )
        } finally {
            cargandoZonas = false
        }
    }

    suspend fun cargar(silencioso: Boolean = false) {
        val actual = usuario ?: return
        if (actual.rol.isNotBlank() && actual.rol != "vecino") return
        if (!silencioso) cargando = true
        try {
            // La casa no bloquea el mapa si aún no está registrada.
            casa = runCatching { ApiCliente.miCasa() }.getOrNull() ?: casa
            if (zonas.isEmpty()) cargarZonas()
            val casaActual = casa
            if (casaActual != null && resolucionZona == null && zonas.isNotEmpty()) {
                resolucionZona = runCatching {
                    ZonaVecino.resolver(
                        Coordenada(casaActual.lat, casaActual.lng),
                        zonas,
                        cargarRutasZona(),
                    )
                }.getOrNull()
            }
            if (!configIntentada) {
                configIntentada = true
                configuracion = cargarConfigServicio()
            }
            avisos = runCatching { ApiCliente.misAvisos(actual.id) }
                .getOrDefault(avisos)
            val enVivo = ApiCliente.turnosEnVivo()
            turnos = enVivo
            error = null
            val nombreZona = miZonaActual()?.nombre
            val deMiZona = if (nombreZona.isNullOrBlank()) {
                emptyList()
            } else {
                enVivo.filter { it.zonaNombre.equals(nombreZona, ignoreCase = true) }
            }
            val principal = turnoPrincipal(
                deMiZona.ifEmpty { enVivo }, casa, seleccionadoId,
            )
            if (principal != null && principal.lat != null && casa != null) {
                estimacion = runCatching { ApiCliente.estimarLlegada(principal.turnoId) }
                    .getOrNull() ?: estimacion
                val evaluacion = runCatching { ApiCliente.evaluarAviso(principal.turnoId) }
                    .getOrNull()
                if (evaluacion != null) {
                    avisoCercania = evaluacion.first
                    if (estimacion == null) estimacion = evaluacion.second
                }
            } else {
                estimacion = null
                avisoCercania = false
            }
        } catch (e: ApiCliente.ErrorApi) {
            if (e.codigoHttp == 401) {
                SesionLocal.borrar(contexto)
                usuario = null
                turnos = null
                error = mensajeSimple(e, "Tu sesión venció. Ingresa de nuevo.")
                alCambiarSesion?.invoke()
            } else if (!silencioso || turnos == null) {
                error = mensajeSimple(e, "Algo salió mal. Reintenta.")
            }
        } catch (e: Exception) {
            if (!silencioso || turnos == null) {
                error = "Algo salió mal al buscar tu camión. Reintenta."
            }
        } finally {
            cargando = false
        }
    }

    LaunchedEffect(Unit) { revisarSesion() }
    LaunchedEffect(usuario?.correo) {
        val correo = usuario?.correo ?: return@LaunchedEffect
        zonaElegida = ZonaElegidaLocal.leer(contexto, correo)
    }

    // Carga inicial + refresco cada 15 s mientras haya sesión de vecino.
    LaunchedEffect(usuario?.correo, recargas, seleccionadoId) {
        if (usuario == null) return@LaunchedEffect
        cargar()
        while (true) {
            delay(REFRESCO_MS)
            cargar(silencioso = true)
        }
    }

    if (!sesionRevisada) {
        Box(
            Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background),
            contentAlignment = Alignment.Center,
        ) {
            CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
        }
        return
    }

    val actual = usuario
    if (actual == null) {
        SinSesionUi(
            subtitulo = "Tu camión en vivo",
            detalle = "Ingresa con tu cuenta de vecino en la pantalla de " +
                "ingreso para ver tu camión en el mapa y saber en cuántos " +
                "minutos llega a tu casa.",
            error = error,
            alRevisarSesion = { revisarSesion() },
        )
        return
    }

    if (actual.rol.isNotBlank() && actual.rol != "vecino") {
        RolEquivocadoUi(
            subtitulo = "Tu camión en vivo",
            mensaje = "Estás ingresado como ${actual.rol}. Esta pantalla " +
                "es del vecino: cierra sesión e ingresa con una cuenta " +
                "de vecino para ver tu camión.",
            alCerrarSesion = {
                SesionLocal.borrar(contexto)
                usuario = null
                alCambiarSesion?.invoke()
            },
        )
        return
    }

    val lista = turnos
    val miZona = miZonaActual()
    val deMiZona = if (lista == null || miZona == null) {
        emptyList()
    } else {
        lista.filter { it.zonaNombre.equals(miZona.nombre, ignoreCase = true) }
            .sortedBy { it.franja }
    }
    val principal = lista?.let {
        turnoPrincipal(deMiZona.ifEmpty { it }, casa, seleccionadoId)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        EncabezadoMarca(
            casa?.direccion?.takeIf { it.isNotBlank() } ?: "Tu camión en vivo",
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                actual.nombre.ifBlank { actual.correo },
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.weight(1f),
            )
            TextButton(onClick = {
                SesionLocal.borrar(contexto)
                usuario = null
                turnos = null
                casa = null
                estimacion = null
                alCambiarSesion?.invoke()
            }) {
                Text(
                    "Cerrar sesión", color = MaterialTheme.colorScheme.tertiary,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }

        TarjetaTuZona(
            miZona = miZona,
            direccionCasa = casa?.direccion,
            zonas = zonas,
            cargandoZonas = cargandoZonas,
            errorZonas = errorZonas,
            mostrarSelector = mostrarSelectorZona,
            distanciasM = resolucionZona?.zonasDisponibles
                ?.associate { it.zona.id to it.distanciaM } ?: emptyMap(),
            alMostrarSelector = { mostrar ->
                mostrarSelectorZona = mostrar
                if (mostrar && zonas.isEmpty()) alcance.launch { cargarZonas() }
            },
            alElegirZona = { zona ->
                ZonaElegidaLocal.guardar(contexto, actual.correo, zona)
                zonaElegida = zona
                mostrarSelectorZona = false
                seleccionadoId = null
                mensajeZona = "Listo: tu zona es ${zona.nombre}. " +
                    "Ahora verás los camiones que pasan por ahí."
                alcance.launch { cargar() }
            },
            alReintentarZonas = { alcance.launch { cargarZonas() } },
        )
        mensajeZona?.let { TarjetaMensajeUi(it) }

        when {
            cargando && lista == null -> CargandoUi("Buscando tu camión…")
            lista == null && error != null -> TarjetaErrorUi(error!!) { recargas++ }
            lista != null -> {
                if (error != null) {
                    TarjetaErrorUi(error!!) { recargas++ }
                }

                TarjetaMapaVecino(lista, casa, principal, avisoCercania)

                if (avisoCercania) {
                    Tarjeta(borde = MaterialTheme.colorScheme.tertiary) {
                        Text(
                            "¡El camión está cerca de tu casa!",
                            style = MaterialTheme.typography.titleLarge,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        Text(
                            "Saca tu basura ahora para no perder el paso.",
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }

                TarjetaLlegadaVecino(principal, estimacion, casa)

                val camionesHoy = if (miZona != null) deMiZona else lista
                Text(
                    if (miZona != null) {
                        "Camiones que pasan por tu zona hoy"
                    } else {
                        "Camiones de hoy"
                    },
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onBackground,
                )
                if (camionesHoy.isEmpty()) {
                    Tarjeta {
                        Text(
                            if (miZona != null) {
                                "Hoy no hay camión programado para ${miZona.nombre}"
                            } else {
                                "Todavía no hay camiones en ruta"
                            },
                            style = MaterialTheme.typography.bodyLarge,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        Text(
                            "Cuando el conductor salga a tu zona, su camión " +
                                "aparecerá aquí en el mapa. No tienes que " +
                                "hacer nada: esta pantalla se actualiza sola.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                } else {
                    camionesHoy.forEach { turno ->
                        TarjetaCamionVecino(
                            turno = turno,
                            esPrincipal = turno.turnoId == principal?.turnoId,
                            casa = casa,
                        ) { seleccionadoId = turno.turnoId }
                    }
                }

                TarjetaDiasHorarios(miZona, configuracion)
                TarjetaHistorialAvisos(avisos)

                BotonSecundario(
                    if (cargando) "Actualizando…" else "Actualizar ahora",
                    habilitado = !cargando,
                ) { alcance.launch { cargar() } }
            }
        }
    }
}

/** Llegada estimada en grande: lo primero que el vecino quiere saber. */
@Composable
private fun TarjetaLlegadaVecino(
    principal: ApiCliente.TurnoEnVivo?,
    estimacion: ApiCliente.EstimacionVecino?,
    casa: ApiCliente.CasaVecino?,
) {
    Tarjeta {
        Text(
            "PRÓXIMO CAMIÓN · LLEGADA ESTIMADA IA",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        when {
            principal == null -> {
                Text(
                    "Aún no sale tu camión",
                    style = MaterialTheme.typography.headlineMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    "Te avisaremos aquí cuando salga a tu zona.",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            principal.lat == null -> {
                Text(
                    "Tu camión está por salir",
                    style = MaterialTheme.typography.headlineMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    "El camión ${principal.vehiculoCodigo.ifBlank { "de tu zona" }} " +
                        "de la ruta ${principal.rutaNombre} todavía no comparte " +
                        "su ubicación. En cuanto salga, verás aquí en cuántos " +
                        "minutos llega a tu casa.",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            estimacion != null -> {
                val minutos = estimacion.minutos.roundToInt()
                Text(
                    if (minutos <= 1) "¡Ya casi llega!" else "$minutos minutos",
                    style = MaterialTheme.typography.headlineMedium,
                    color = MaterialTheme.colorScheme.primary,
                )
                Text(
                    "Tu camión ${principal.vehiculoCodigo} está a " +
                        "${distanciaLegible(estimacion.distanciaKm)} de tu casa" +
                        if (principal.zonaNombre.isNotBlank()) {
                            ", en la zona ${principal.zonaNombre}."
                        } else {
                            "."
                        },
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    "Saca tu basura ahora para no perder el paso.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            casa == null -> {
                Text(
                    "Tu camión ya está en ruta",
                    style = MaterialTheme.typography.headlineMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    "El camión ${principal.vehiculoCodigo} ya salió. Cuando " +
                        "tu casa esté registrada, aquí verás en cuántos " +
                        "minutos llega.",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            else -> Text(
                "Calculando en cuántos minutos llega tu camión " +
                    "${principal.vehiculoCodigo}…",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
        }
    }
}

@Composable
private fun TarjetaCamionVecino(
    turno: ApiCliente.TurnoEnVivo,
    esPrincipal: Boolean,
    casa: ApiCliente.CasaVecino?,
    alPulsar: () -> Unit,
) {
    Tarjeta(
        modifier = Modifier.clickable { alPulsar() },
        borde = if (esPrincipal) MaterialTheme.colorScheme.primary else null,
    ) {
        Text(
            listOf(turno.vehiculoCodigo, turno.rutaNombre)
                .filter { it.isNotBlank() }.joinToString(" · ")
                .ifBlank { "Camión en ruta" },
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onSurface,
        )
        val detalle = listOf(turno.zonaNombre, franjaLegible(turno.franja))
            .filter { it.isNotBlank() }.joinToString(" · ")
        if (detalle.isNotBlank()) {
            Text(
                detalle, style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            ChipEnVivo(
                when {
                    turno.estado == "pausado" -> "EN PAUSA"
                    turno.lat != null -> "EN VIVO"
                    turno.estado == "activo" -> "SIN SEÑAL"
                    else -> "POR SALIR"
                },
                if (turno.lat != null && turno.estado != "pausado") VerdeMenta
                else MaterialTheme.colorScheme.tertiary,
            )
            val turnoLat = turno.lat
            val turnoLng = turno.lng
            if (casa != null && turnoLat != null && turnoLng != null) {
                Text(
                    "A ${distanciaLegible(distanciaKm(casa.lat, casa.lng, turnoLat, turnoLng))} de tu casa",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.weight(1f),
                )
            }
        }
        if (esPrincipal) {
            Text(
                "Este es el camión que sigues en el mapa.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}

/**
 * Avisos de cercanía del vecino: el último aviso en grande, el mapa y
 * la lista simple. Asume sesión de vecino ya iniciada.
 */
@Composable
fun PantallaAvisoCercania(alCambiarSesion: (() -> Unit)? = null) {
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()

    var usuario by remember { mutableStateOf<ApiCliente.UsuarioSesion?>(null) }
    var sesionRevisada by remember { mutableStateOf(false) }
    var avisos by remember { mutableStateOf<List<ApiCliente.AvisoVecino>?>(null) }
    var casa by remember { mutableStateOf<ApiCliente.CasaVecino?>(null) }
    var turnos by remember { mutableStateOf<List<ApiCliente.TurnoEnVivo>>(emptyList()) }
    var cargando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var recargas by remember { mutableStateOf(0) }

    fun revisarSesion() {
        usuario = SesionLocal.restaurar(contexto)
        sesionRevisada = true
        alCambiarSesion?.invoke()
    }

    suspend fun cargar(silencioso: Boolean = false) {
        val actual = usuario ?: return
        if (actual.rol.isNotBlank() && actual.rol != "vecino") return
        if (!silencioso) cargando = true
        try {
            avisos = ApiCliente.misAvisos(actual.id)
            casa = runCatching { ApiCliente.miCasa() }.getOrNull() ?: casa
            turnos = runCatching { ApiCliente.turnosEnVivo() }.getOrDefault(turnos)
            error = null
        } catch (e: ApiCliente.ErrorApi) {
            if (e.codigoHttp == 401) {
                SesionLocal.borrar(contexto)
                usuario = null
                avisos = null
                error = mensajeSimple(e, "Tu sesión venció. Ingresa de nuevo.")
                alCambiarSesion?.invoke()
            } else if (!silencioso || avisos == null) {
                error = mensajeSimple(e, "Algo salió mal. Reintenta.")
            }
        } catch (e: Exception) {
            if (!silencioso || avisos == null) {
                error = "Algo salió mal al buscar tus avisos. Reintenta."
            }
        } finally {
            cargando = false
        }
    }

    LaunchedEffect(Unit) { revisarSesion() }
    LaunchedEffect(usuario?.correo, recargas) {
        if (usuario == null) return@LaunchedEffect
        cargar()
        while (true) {
            delay(REFRESCO_MS)
            cargar(silencioso = true)
        }
    }

    if (!sesionRevisada) {
        Box(
            Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background),
            contentAlignment = Alignment.Center,
        ) {
            CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
        }
        return
    }

    val actual = usuario
    if (actual == null) {
        SinSesionUi(
            subtitulo = "Avisos de cercanía",
            detalle = "Ingresa con tu cuenta de vecino en la pantalla de " +
                "ingreso para ver tus avisos cuando el camión esté cerca " +
                "de tu casa.",
            error = error,
            alRevisarSesion = { revisarSesion() },
        )
        return
    }

    if (actual.rol.isNotBlank() && actual.rol != "vecino") {
        RolEquivocadoUi(
            subtitulo = "Avisos de cercanía",
            mensaje = "Estás ingresado como ${actual.rol}. Los avisos de " +
                "cercanía son para la cuenta de vecino.",
            alCerrarSesion = {
                SesionLocal.borrar(contexto)
                usuario = null
                alCambiarSesion?.invoke()
            },
        )
        return
    }

    val principal = turnoPrincipal(turnos, casa, null)
    val lista = avisos

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        EncabezadoMarca("Avisos de cercanía")

        when {
            cargando && lista == null -> CargandoUi("Buscando tus avisos…")
            lista == null && error != null -> TarjetaErrorUi(error!!) { recargas++ }
            lista != null -> {
                if (error != null) {
                    TarjetaErrorUi(error!!) { recargas++ }
                }
                val ultimo = lista.firstOrNull()
                if (ultimo != null) {
                    Tarjeta(borde = MaterialTheme.colorScheme.tertiary) {
                        Text(
                            "¡El camión está cerca!",
                            style = MaterialTheme.typography.titleLarge,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        Text(
                            ultimo.mensaje.ifBlank {
                                "Saca tu basura ahora. El camión pasará por tu cuadra en esta ronda."
                            },
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        ultimo.etaMinutos?.let { eta ->
                            Text(
                                "Llega en unos ${eta.roundToInt()} minutos.",
                                style = MaterialTheme.typography.bodyLarge,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }
                    }
                }

                TarjetaMapaVecino(turnos, casa, principal, avisoCercania = ultimo != null)

                if (lista.isEmpty()) {
                    Tarjeta {
                        Text(
                            "Todavía no tienes avisos",
                            style = MaterialTheme.typography.bodyLarge,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        Text(
                            "Cuando tu camión esté cerca de tu casa, te " +
                                "avisaremos aquí para que saques tu basura a tiempo.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                } else {
                    Text(
                        "Tus avisos",
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                    lista.forEach { aviso ->
                        Tarjeta {
                            Text(
                                aviso.mensaje.ifBlank { "El camión está cerca de tu casa." },
                                style = MaterialTheme.typography.bodyLarge,
                                color = MaterialTheme.colorScheme.onSurface,
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                if (!aviso.leido) ChipEnVivo("NUEVO")
                                val detalle = buildList {
                                    aviso.etaMinutos?.let {
                                        add("Llegaba en ${it.roundToInt()} min")
                                    }
                                    if (aviso.creadoEn.isNotBlank()) {
                                        add(fechaHoraSimple(aviso.creadoEn))
                                    }
                                }.joinToString(" · ")
                                if (detalle.isNotBlank()) {
                                    Text(
                                        detalle,
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
                        }
                    }
                }

                BotonSecundario(
                    if (cargando) "Actualizando…" else "Actualizar avisos",
                    habilitado = !cargando,
                ) { alcance.launch { cargar() } }
            }
        }
    }
}

/** 2026-12-30T13:45:00.000Z -> 30/12/2026 13:45, tal como lo manda el sistema. */
internal fun fechaHoraSimple(iso: String): String {
    if (iso.length < 16) return iso
    return "${iso.substring(8, 10)}/${iso.substring(5, 7)}/${iso.substring(0, 4)} " +
        iso.substring(11, 16)
}

@Composable
fun DatoTurno(etiqueta: String, valor: String, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(16.dp))
            .padding(16.dp),
    ) {
        FilaDato(etiqueta, valor)
    }
}

private fun tienePermisoUbicacion(contexto: Context): Boolean =
    ContextCompat.checkSelfPermission(
        contexto, Manifest.permission.ACCESS_FINE_LOCATION,
    ) == PackageManager.PERMISSION_GRANTED ||
        ContextCompat.checkSelfPermission(
            contexto, Manifest.permission.ACCESS_COARSE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED

private fun gpsEncendido(contexto: Context): Boolean {
    val gestor = contexto.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        ?: return false
    return gestor.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
        gestor.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
}

/**
 * Reporta una incidencia contra POST /incidencias (función existente).
 * Va directo aquí porque ApiCliente aún no expone esta llamada; no se
 * modificó ApiCliente.
 */
private suspend fun reportarIncidencia(
    turnoId: String?,
    tipo: String,
    descripcion: String,
): String = withContext(Dispatchers.IO) {
    val base = ApiCliente.urlBase.trim().trimEnd('/')
    val conexion = URL("$base/incidencias").openConnection() as HttpURLConnection
    try {
        conexion.requestMethod = "POST"
        conexion.connectTimeout = 20_000
        conexion.readTimeout = 60_000
        conexion.setRequestProperty("Accept", "application/json")
        conexion.setRequestProperty("Content-Type", "application/json")
        ApiCliente.token?.takeIf { it.isNotBlank() }?.let {
            conexion.setRequestProperty("Authorization", "Bearer $it")
        }
        val cuerpo = JSONObject()
            .put("tipo", tipo)
            .put("descripcion", descripcion)
        if (!turnoId.isNullOrBlank()) cuerpo.put("turnoId", turnoId)
        conexion.doOutput = true
        conexion.outputStream.use { it.write(cuerpo.toString().toByteArray()) }
        val codigo = conexion.responseCode
        if (codigo in 200..299) {
            "Incidencia reportada. Planificación ya puede verla."
        } else {
            throw ApiCliente.ErrorApi(
                "No se pudo reportar la incidencia. Reintenta en unos segundos.",
                codigo,
            )
        }
    } finally {
        conexion.disconnect()
    }
}

private val TIPOS_INCIDENCIA = listOf(
    "Retraso en la ruta",
    "Calle cerrada",
    "Avería del camión",
    "Basura acumulada",
    "Otro problema",
)

/**
 * Reportar incidencia en 2 toques: botón grande → tocar el tipo y se
 * envía solo, sin escribir nada.
 */
@Composable
internal fun BotonIncidencia(
    turnoId: String?,
    habilitado: Boolean = true,
    alResultado: (mensaje: String?, error: String?) -> Unit,
) {
    val alcance = rememberCoroutineScope()
    var mostrarTipos by remember { mutableStateOf(false) }
    var enviando by remember { mutableStateOf(false) }

    BotonSecundario(
        if (enviando) "Enviando reporte…" else "Reportar incidencia",
        habilitado = habilitado && !enviando,
        colorTexto = MaterialTheme.colorScheme.tertiary,
    ) { mostrarTipos = true }

    if (mostrarTipos) {
        AlertDialog(
            onDismissRequest = { mostrarTipos = false },
            title = { Text("¿Qué pasó en tu ruta?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        "Toca el problema y se reporta al instante.",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    TIPOS_INCIDENCIA.forEach { tipo ->
                        BotonSecundario(tipo) {
                            mostrarTipos = false
                            enviando = true
                            alcance.launch {
                                try {
                                    val mensaje = reportarIncidencia(
                                        turnoId, tipo,
                                        "Reportado desde la app: $tipo.",
                                    )
                                    alResultado(mensaje, null)
                                } catch (e: Exception) {
                                    alResultado(
                                        null,
                                        mensajeSimple(
                                            e,
                                            "No se pudo reportar. Revisa tu conexión y reintenta.",
                                        ),
                                    )
                                } finally {
                                    enviando = false
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {},
            dismissButton = {
                TextButton(onClick = { mostrarTipos = false }) {
                    Text("Cancelar")
                }
            },
        )
    }
}

/**
 * Controles del recorrido ya iniciado, en orden y sin solapar nada:
 * mapa de altura fija (260dp) dentro de su tarjeta, estado del GPS y
 * botones grandes DEBAJO del mapa: compartir/detener ubicación,
 * Pausar/Reanudar, Terminar recorrido y reportar incidencia.
 * Lo usan la tarjeta «Mi turno de hoy» y la pestaña Turno.
 */
@Composable
internal fun ControlesRecorrido(
    turnoId: String,
    vehiculoCodigo: String,
    paradas: List<ApiCliente.ParadaAsignacion>,
    estadoInicial: String,
    iniciarGpsAlEntrar: Boolean = false,
    alCambiarEstado: (String) -> Unit = {},
) {
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()

    val compartiendo = EstadoUbicacion.activo && EstadoUbicacion.turnoId == turnoId
    var permisoConcedido by remember { mutableStateOf(tienePermisoUbicacion(contexto)) }
    var gpsActivo by remember { mutableStateOf(gpsEncendido(contexto)) }
    var estadoTurno by remember(turnoId) {
        mutableStateOf(if (estadoInicial == "pausado") "pausado" else "activo")
    }
    var accionEnCurso by remember { mutableStateOf<String?>(null) }
    var mensaje by remember { mutableStateOf<String?>(null) }
    var errorLocal by remember { mutableStateOf<String?>(null) }
    var confirmarTerminar by remember { mutableStateOf(false) }

    // Trayecto propio de esta sesión, para pintarlo sobre el mapa.
    val trayectoPropio = remember { mutableStateListOf<Pair<Double, Double>>() }
    LaunchedEffect(EstadoUbicacion.lat, EstadoUbicacion.lng) {
        val lat = EstadoUbicacion.lat
        val lng = EstadoUbicacion.lng
        if (lat != null && lng != null && trayectoPropio.lastOrNull() != (lat to lng)) {
            trayectoPropio.add(lat to lng)
        }
    }

    // El GPS se puede encender/apagar fuera de la app: se revisa seguido.
    LaunchedEffect(Unit) {
        while (true) {
            gpsActivo = gpsEncendido(contexto)
            permisoConcedido = tienePermisoUbicacion(contexto)
            delay(5_000)
        }
    }

    val lanzadorPermisos = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { _ ->
        permisoConcedido = tienePermisoUbicacion(contexto)
        if (permisoConcedido) {
            errorLocal = null
            if (gpsEncendido(contexto)) {
                EstadoUbicacion.iniciar(contexto, turnoId)
                mensaje = "Compartiendo tu ubicación: los vecinos ya ven tu camión."
            } else {
                errorLocal = "El GPS está apagado. Activa la ubicación del " +
                    "celular y toca «Compartir mi ubicación»."
            }
        } else {
            errorLocal = "Sin permiso de ubicación los vecinos no ven tu " +
                "camión. Actívalo en los ajustes de WasiLimpia."
        }
    }

    fun iniciarCompartir() {
        errorLocal = null
        mensaje = null
        when {
            !permisoConcedido -> {
                val permisos = mutableListOf(
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION,
                )
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    permisos += Manifest.permission.POST_NOTIFICATIONS
                }
                lanzadorPermisos.launch(permisos.toTypedArray())
            }
            !gpsEncendido(contexto) -> {
                gpsActivo = false
                errorLocal = "El GPS está apagado. Activa la ubicación del " +
                    "celular y vuelve a intentarlo."
            }
            else -> {
                EstadoUbicacion.iniciar(contexto, turnoId)
                mensaje = "Compartiendo tu ubicación: los vecinos ya ven tu camión."
            }
        }
    }

    // Al iniciar el recorrido desde la tarea, el GPS arranca solo.
    LaunchedEffect(turnoId) {
        if (iniciarGpsAlEntrar && estadoTurno == "activo" && !compartiendo) {
            iniciarCompartir()
        }
    }

    fun ejecutar(clave: String, bloque: suspend () -> Unit) {
        alcance.launch {
            accionEnCurso = clave
            errorLocal = null
            mensaje = null
            try {
                bloque()
            } catch (e: Exception) {
                errorLocal = mensajeSimple(
                    e, "Algo salió mal. Revisa tu conexión y reintenta.",
                )
            } finally {
                accionEnCurso = null
            }
        }
    }

    val marcadores = buildList {
        paradas.forEach { parada ->
            val lat = parada.lat
            val lng = parada.lng
            if (lat != null && lng != null) {
                add(
                    MarcadorMapa(
                        lat = lat, lng = lng, codigo = "${parada.orden}",
                        titulo = parada.nombre, esParada = true,
                    ),
                )
            }
        }
        val miLat = EstadoUbicacion.lat
        val miLng = EstadoUbicacion.lng
        if (miLat != null && miLng != null) {
            add(
                MarcadorMapa(
                    lat = miLat, lng = miLng,
                    codigo = vehiculoCodigo.ifBlank { "Yo" },
                    titulo = "Tu camión",
                ),
            )
        }
    }
    val primeraParada = paradas.firstOrNull { it.lat != null && it.lng != null }
    val ocupado = accionEnCurso != null

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        // 1) Mapa: altura fija, dentro de su tarjeta. Nada encima.
        Tarjeta(relleno = 12.dp) {
            MapaReal(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(ALTO_MAPA_CONDUCTOR)
                    .clip(RoundedCornerShape(14.dp)),
                marcadores = marcadores,
                rutaPlanificada = paradas.mapNotNull { parada ->
                    val lat = parada.lat
                    val lng = parada.lng
                    if (lat != null && lng != null) lat to lng else null
                },
                trayecto = trayectoPropio.toList(),
                centroLat = EstadoUbicacion.lat ?: primeraParada?.lat ?: CENTRO_LAT,
                centroLng = EstadoUbicacion.lng ?: primeraParada?.lng ?: CENTRO_LNG,
                zoom = 15.0,
            )
            Text(
                "Tu camión y tus paradas en el mapa.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        // 2) Estado del GPS, debajo del mapa.
        Tarjeta(
            borde = if (compartiendo) MaterialTheme.colorScheme.primary else null,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(
                    Modifier.size(16.dp).clip(CircleShape).background(
                        if (compartiendo) MaterialTheme.colorScheme.primary
                        else MaterialTheme.colorScheme.outline,
                    ),
                )
                Column(Modifier.weight(1f)) {
                    Text(
                        if (compartiendo) "Compartiendo tu ubicación"
                        else "Ubicación sin compartir",
                        fontWeight = FontWeight.SemiBold,
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    Text(
                        when {
                            compartiendo && EstadoUbicacion.lat == null ->
                                "Buscando señal GPS…"
                            compartiendo ->
                                "Los vecinos ven tu camión en el mapa."
                            estadoTurno == "pausado" ->
                                "Recorrido en pausa."
                            else ->
                                "Los vecinos aún no ven tu camión."
                        },
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
            }
            val detalleGps = buildList {
                add(if (gpsActivo) "GPS encendido" else "GPS apagado")
                if (!permisoConcedido) add("Falta el permiso de ubicación")
                EstadoUbicacion.velocidadKmh?.let {
                    add("Velocidad ${it.roundToInt()} km/h")
                }
                EstadoUbicacion.ultimoEnvio?.let { add("Última señal $it") }
            }.joinToString(" · ")
            Text(
                detalleGps, style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        EstadoUbicacion.error?.let { errorServicio ->
            Tarjeta(borde = MaterialTheme.colorScheme.error) {
                Text(
                    errorServicio, style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }
        }
        errorLocal?.let { error ->
            Tarjeta(borde = MaterialTheme.colorScheme.tertiary) {
                Text(
                    error, style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                if (!gpsActivo) {
                    BotonSecundario("Abrir ajustes de ubicación") {
                        contexto.startActivity(
                            Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS),
                        )
                    }
                }
            }
        }
        mensaje?.let { TarjetaMensajeUi(it) }

        // 3) Botones grandes, en orden, ancho completo.
        if (estadoTurno != "cerrado") {
            if (compartiendo) {
                BotonSecundario(
                    "Detener compartir ubicación",
                    habilitado = !ocupado,
                    colorTexto = MaterialTheme.colorScheme.error,
                ) {
                    EstadoUbicacion.detener(contexto)
                    mensaje = "Dejaste de compartir tu ubicación. " +
                        "Tu recorrido sigue abierto."
                }
            } else if (estadoTurno == "activo") {
                BotonPrincipal(
                    if (permisoConcedido) "Compartir mi ubicación"
                    else "Permitir ubicación y compartir",
                    habilitado = !ocupado,
                ) { iniciarCompartir() }
            }

            if (estadoTurno == "pausado") {
                BotonPrincipal(
                    if (accionEnCurso == "reanudar") "Reanudando…"
                    else "Reanudar recorrido",
                    habilitado = !ocupado,
                ) {
                    ejecutar("reanudar") {
                        ApiCliente.reanudarTurno(turnoId)
                        estadoTurno = "activo"
                        mensaje = "Recorrido reanudado."
                        alCambiarEstado("activo")
                        iniciarCompartir()
                    }
                }
            } else {
                BotonSecundario(
                    if (accionEnCurso == "pausar") "Pausando…"
                    else "Pausar recorrido",
                    habilitado = !ocupado,
                    colorTexto = MaterialTheme.colorScheme.tertiary,
                ) {
                    ejecutar("pausar") {
                        ApiCliente.pausarTurno(turnoId)
                        EstadoUbicacion.detener(contexto)
                        estadoTurno = "pausado"
                        mensaje = "Recorrido en pausa. Ya no compartes tu ubicación."
                        alCambiarEstado("pausado")
                    }
                }
            }

            BotonSecundario(
                if (accionEnCurso == "terminar") "Terminando…"
                else "Terminar recorrido",
                habilitado = !ocupado,
                colorTexto = MaterialTheme.colorScheme.error,
            ) { confirmarTerminar = true }

            BotonIncidencia(turnoId, habilitado = !ocupado) { nuevoMensaje, nuevoError ->
                mensaje = nuevoMensaje
                errorLocal = nuevoError
            }
        } else {
            Tarjeta(borde = MaterialTheme.colorScheme.primary) {
                Text(
                    "Recorrido terminado. ¡Buen trabajo!",
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }
        }
    }

    if (confirmarTerminar) {
        AlertDialog(
            onDismissRequest = { confirmarTerminar = false },
            title = { Text("¿Terminar tu recorrido?") },
            text = {
                Text(
                    "Dejarás de compartir tu ubicación y los vecinos ya no " +
                        "verán tu camión. Esto no se puede deshacer.",
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmarTerminar = false
                    ejecutar("terminar") {
                        ApiCliente.cerrarTurno(turnoId)
                        EstadoUbicacion.detener(contexto)
                        estadoTurno = "cerrado"
                        mensaje = "Recorrido terminado. ¡Buen trabajo!"
                        alCambiarEstado("cerrado")
                    }
                }) {
                    Text(
                        "Sí, terminar recorrido",
                        color = MaterialTheme.colorScheme.error,
                    )
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmarTerminar = false }) {
                    Text("Cancelar")
                }
            },
        )
    }
}

/**
 * Pestaña Turno: el recorrido en curso con su mapa y controles. Si aún
 * no hay recorrido, lo explica y lleva a «Mi turno de hoy» para aceptar
 * e iniciar la tarea desde ahí. No inventa un turno.
 */
@Composable
fun PantallaConductor(
    turnoId: String? = null,
    rutaNombre: String = "Mercado",
    vehiculoCodigo: String = "",
    paradas: List<ApiCliente.ParadaAsignacion> = emptyList(),
    paradasTexto: String? = null,
    alVolver: (() -> Unit)? = null,
) {
    val turnoEfectivo = turnoId ?: EstadoUbicacion.turnoId

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        EncabezadoMarca("Conductor · Mi turno")

        if (turnoEfectivo == null) {
            Tarjeta {
                Text(
                    "Todavía no estás en recorrido",
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    "Tu tarea de hoy está en la pestaña «Próximas»: ahí " +
                        "aceptas la tarea y tocas «Iniciar recorrido». " +
                        "Recién entonces compartirás tu ubicación con " +
                        "los vecinos.",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (alVolver != null) {
                    BotonPrincipal("Ver mis próximas tareas") { alVolver() }
                }
            }
            return@Column
        }

        Tarjeta {
            Text(
                rutaNombre.ifBlank { "Tu ruta" },
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
            if (vehiculoCodigo.isNotBlank()) {
                FilaDato("Vehículo", vehiculoCodigo)
            }
            FilaDato("Paradas", paradasTexto ?: "${paradas.size}")
            if (alVolver != null) {
                BotonSecundario("← Volver a Próximas") { alVolver() }
            }
        }

        ControlesRecorrido(
            turnoId = turnoEfectivo,
            vehiculoCodigo = vehiculoCodigo,
            paradas = paradas,
            estadoInicial = "activo",
        )
    }
}
