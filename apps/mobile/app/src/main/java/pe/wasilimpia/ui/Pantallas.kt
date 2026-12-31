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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import pe.wasilimpia.datos.ApiCliente
import pe.wasilimpia.datos.SesionLocal
import pe.wasilimpia.ubicacion.EstadoUbicacion
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

// Pantallas reales de WasiLimpia: mapa de verdad (MapaReal), camiones en
// vivo, llegada estimada por IA y turno del conductor compartiendo GPS.
// Sin datos de ejemplo: si la API no responde, se dice y se puede reintentar.

private const val CENTRO_LAT = -12.0651
private const val CENTRO_LNG = -75.2049
private const val REFRESCO_MS = 15_000L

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
        Column {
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
        Text("● $texto", style = MaterialTheme.typography.labelSmall, color = colorTexto)
    }
}

@Composable
fun BotonPrincipal(texto: String, habilitado: Boolean = true, alPulsar: () -> Unit = {}) {
    Button(
        onClick = alPulsar,
        enabled = habilitado,
        modifier = Modifier.fillMaxWidth().height(52.dp),
        shape = RoundedCornerShape(14.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = MaterialTheme.colorScheme.primary,
            contentColor = MaterialTheme.colorScheme.onPrimary,
        ),
    ) {
        Text(texto, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun Tarjeta(
    modifier: Modifier = Modifier,
    borde: Color? = null,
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
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        contenido()
    }
}

@Composable
private fun TarjetaErrorPantalla(mensaje: String, alReintentar: () -> Unit) {
    Tarjeta(borde = MaterialTheme.colorScheme.tertiary) {
        Text(
            mensaje, style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurface,
        )
        Text(
            "Si el servidor estaba dormido (plan gratis de Render), despertar " +
                "puede tardar cerca de un minuto.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        BotonPrincipal("Reintentar") { alReintentar() }
    }
}

@Composable
private fun Cargando(texto: String) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
        Text(
            texto, style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun CampoIngreso(
    etiqueta: String,
    valor: String,
    alCambiar: (String) -> Unit,
    teclado: KeyboardType,
    esClave: Boolean = false,
) {
    OutlinedTextField(
        value = valor,
        onValueChange = alCambiar,
        label = { Text(etiqueta) },
        singleLine = true,
        visualTransformation =
            if (esClave) PasswordVisualTransformation() else VisualTransformation.None,
        keyboardOptions = KeyboardOptions(
            keyboardType = teclado,
            imeAction = ImeAction.Next,
        ),
        modifier = Modifier.fillMaxWidth(),
    )
}

/**
 * Ingreso de vecino contra la API (mismo patrón que el de conductor:
 * servidor configurable guardado en el celular + cuenta demo de un toque).
 */
@Composable
private fun FormularioIngresoVecino(
    errorExterno: String?,
    alIngresar: (ApiCliente.UsuarioSesion) -> Unit,
) {
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()
    var correo by remember { mutableStateOf("") }
    var clave by remember { mutableStateOf("") }
    var servidor by remember { mutableStateOf(ApiCliente.urlBase) }
    var ingresando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun ingresar(correoValor: String, claveValor: String) {
        if (correoValor.isBlank() || claveValor.isBlank()) {
            error = "Escribe tu correo y tu clave."
            return
        }
        alcance.launch {
            ingresando = true
            error = null
            ApiCliente.urlBase = servidor.trim().trimEnd('/')
                .ifBlank { ApiCliente.URL_BASE_POR_DEFECTO }
            servidor = ApiCliente.urlBase
            SesionLocal.guardarServidor(contexto)
            try {
                val usuario = ApiCliente.login(correoValor, claveValor)
                if (usuario.rol.isNotBlank() && usuario.rol != "vecino") {
                    ApiCliente.cerrarSesion()
                    error = "Esa cuenta es de rol «${usuario.rol}», no de vecino. " +
                        "Ingresa con tu cuenta de vecino."
                } else {
                    SesionLocal.guardar(contexto, usuario)
                    alIngresar(usuario)
                }
            } catch (e: ApiCliente.ErrorApi) {
                error = e.message
            } catch (e: Exception) {
                error = "No se pudo ingresar. Revisa tu conexión y reintenta."
            } finally {
                ingresando = false
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        EncabezadoMarca("Tu camión en vivo")
        Text(
            "Ingresa para ver tu camión en el mapa y saber en cuántos minutos " +
                "llega a tu casa.",
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        CampoIngreso("Correo", correo, { correo = it }, KeyboardType.Email)
        CampoIngreso("Clave", clave, { clave = it }, KeyboardType.Password, esClave = true)
        BotonPrincipal(
            if (ingresando) "Ingresando… (el servidor puede estar despertando)"
            else "Ingresar",
            habilitado = !ingresando,
        ) { ingresar(correo, clave) }
        OutlinedButton(
            onClick = {
                correo = "vecino@wasilimpia.local"
                clave = "demo1234"
                ingresar("vecino@wasilimpia.local", "demo1234")
            },
            enabled = !ingresando,
            modifier = Modifier.fillMaxWidth().height(50.dp),
            shape = RoundedCornerShape(14.dp),
        ) {
            Text(
                "Entrar como vecino demo",
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.SemiBold,
            )
        }
        Text(
            "Demo: vecino@wasilimpia.local / demo1234",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.align(Alignment.CenterHorizontally),
        )
        (error ?: errorExterno)?.let { mensaje ->
            TarjetaErrorPantalla(mensaje) { ingresar(correo, clave) }
        }
        Spacer(Modifier.height(8.dp))
        Text(
            "SERVIDOR", style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        CampoIngreso("Dirección de la API", servidor, { servidor = it }, KeyboardType.Uri)
        Text(
            "Por defecto: ${ApiCliente.URL_BASE_POR_DEFECTO}. Cámbiala solo si " +
                "la API corre en otra dirección. Se guarda en el celular.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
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

/**
 * Pantalla vecino: ingreso real y, con sesión, mapa real con los camiones
 * en vivo, su casa, la ruta y el trayecto del turno más cercano, llegada
 * estimada por IA y aviso de cercanía evaluado contra la API.
 * Se refresca sola cada 15 segundos.
 */
@Composable
fun PantallaVecino(alCambiarSesion: (() -> Unit)? = null) {
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()

    var usuario by remember { mutableStateOf<ApiCliente.UsuarioSesion?>(null) }
    var sesionRestaurada by remember { mutableStateOf(false) }
    var casa by remember { mutableStateOf<ApiCliente.CasaVecino?>(null) }
    var turnos by remember { mutableStateOf<List<ApiCliente.TurnoEnVivo>?>(null) }
    var estimacion by remember { mutableStateOf<ApiCliente.EstimacionVecino?>(null) }
    var avisoCercania by remember { mutableStateOf(false) }
    var seleccionadoId by remember { mutableStateOf<String?>(null) }
    var cargando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var recargas by remember { mutableStateOf(0) }

    suspend fun cargar(silencioso: Boolean = false) {
        val actual = usuario ?: return
        if (actual.rol.isNotBlank() && actual.rol != "vecino") return
        if (!silencioso) cargando = true
        try {
            // La casa no bloquea el mapa si aún no está registrada.
            casa = runCatching { ApiCliente.miCasa() }.getOrNull() ?: casa
            val enVivo = ApiCliente.turnosEnVivo()
            turnos = enVivo
            error = null
            val principal = turnoPrincipal(enVivo, casa, seleccionadoId)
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
                error = e.message
                alCambiarSesion?.invoke()
            } else if (!silencioso || turnos == null) {
                error = e.message
            }
        } catch (e: Exception) {
            if (!silencioso || turnos == null) {
                error = "Algo salió mal al consultar tu servicio. Reintenta."
            }
        } finally {
            cargando = false
        }
    }

    LaunchedEffect(Unit) {
        usuario = SesionLocal.restaurar(contexto)
        sesionRestaurada = true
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

    if (!sesionRestaurada) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
        }
        return
    }

    val actual = usuario
    if (actual == null) {
        FormularioIngresoVecino(errorExterno = error) { nuevo ->
            usuario = nuevo
            error = null
            alCambiarSesion?.invoke()
        }
        return
    }

    if (actual.rol.isNotBlank() && actual.rol != "vecino") {
        Column(
            modifier = Modifier.fillMaxSize().padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            EncabezadoMarca("Tu camión en vivo")
            Tarjeta {
                Text(
                    "Estás ingresado como ${actual.rol} (${actual.correo}). " +
                        "Esta pantalla es del vecino: cierra sesión e ingresa " +
                        "con una cuenta de vecino para ver tu camión.",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                BotonPrincipal("Cerrar sesión") {
                    SesionLocal.borrar(contexto)
                    usuario = null
                    alCambiarSesion?.invoke()
                }
            }
        }
        return
    }

    val lista = turnos
    val principal = lista?.let { turnoPrincipal(it, casa, seleccionadoId) }
    val centroLat = casa?.lat ?: principal?.lat ?: CENTRO_LAT
    val centroLng = casa?.lng ?: principal?.lng ?: CENTRO_LNG

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.weight(1f)) {
                EncabezadoMarca(
                    casa?.direccion?.takeIf { it.isNotBlank() }
                        ?: "Tu camión en vivo",
                )
            }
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

        when {
            cargando && lista == null -> Cargando(
                "Buscando tu camión… Si el servidor estaba dormido (plan " +
                    "gratis), despertar puede tardar cerca de un minuto.",
            )
            lista == null && error != null -> TarjetaErrorPantalla(error!!) { recargas++ }
            lista != null -> {
                if (error != null) {
                    TarjetaErrorPantalla(error!!) { recargas++ }
                }
                Box {
                    MapaReal(
                        modifier = Modifier.fillMaxWidth().height(360.dp),
                        marcadores = marcadoresVecino(lista, casa),
                        rutaPlanificada = principal?.rutaPlanificada
                            ?.map { it.lat to it.lng } ?: emptyList(),
                        trayecto = principal?.trayecto
                            ?.map { it.lat to it.lng } ?: emptyList(),
                        centroLat = centroLat,
                        centroLng = centroLng,
                        zoom = 15.0,
                    )
                    Box(Modifier.align(Alignment.TopStart).padding(14.dp)) {
                        ChipEnVivo(
                            when {
                                avisoCercania -> "CERCA DE TU CASA"
                                lista.isEmpty() -> "SIN CAMIONES EN RUTA"
                                else -> "EN VIVO · se actualiza cada 15 s"
                            },
                            if (avisoCercania) MaterialTheme.colorScheme.tertiary
                            else VerdeMenta,
                        )
                    }
                }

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

                TarjetaEtaVecino(principal, estimacion, casa)

                if (lista.isEmpty()) {
                    Tarjeta {
                        Text(
                            "No hay camiones en ruta ahora",
                            style = MaterialTheme.typography.bodyLarge,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        Text(
                            "Cuando un conductor inicie su turno, su camión " +
                                "aparecerá aquí en el mapa. Esta pantalla se " +
                                "actualiza sola cada 15 segundos.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                } else {
                    Text(
                        "Camiones en ruta (${lista.size})",
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                    lista.forEach { turno ->
                        TarjetaTurnoEnVivo(
                            turno = turno,
                            esPrincipal = turno.turnoId == principal?.turnoId,
                            casa = casa,
                        ) { seleccionadoId = turno.turnoId }
                    }
                }

                OutlinedButton(
                    onClick = { alcance.launch { cargar() } },
                    enabled = !cargando,
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(14.dp),
                ) {
                    Text(
                        if (cargando) "Actualizando…" else "Actualizar ahora",
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }
}

@Composable
private fun TarjetaEtaVecino(
    principal: ApiCliente.TurnoEnVivo?,
    estimacion: ApiCliente.EstimacionVecino?,
    casa: ApiCliente.CasaVecino?,
) {
    Tarjeta {
        Text(
            "LLEGADA ESTIMADA POR IA · MINDSPORE",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        when {
            principal == null -> Text(
                "Sin camión asignado por ahora. Te avisaremos cuando salga a tu zona.",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
            principal.lat == null -> {
                Text(
                    "Tu camión aún no comparte su ubicación",
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    "El ${principal.vehiculoCodigo.ifBlank { "camión" }} de la ruta " +
                        "${principal.rutaNombre} está en turno, pero todavía no " +
                        "envía su posición. En cuanto lo haga, verás aquí en " +
                        "cuántos minutos llega.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            estimacion != null -> {
                val minutos = estimacion.minutos.toDouble().roundToInt()
                Text(
                    if (minutos <= 1) "¡Ya casi llega!" else "$minutos minutos",
                    style = MaterialTheme.typography.headlineMedium,
                    color = MaterialTheme.colorScheme.primary,
                )
                val distancia = estimacion.distanciaKm.toDouble()
                Text(
                    buildString {
                        append(
                            "El camión ${principal.vehiculoCodigo} está a " +
                                if (distancia < 1) {
                                    "${(distancia * 1000).roundToInt()} metros"
                                } else {
                                    "%.1f km".format(distancia)
                                } + " de tu casa",
                        )
                        if (estimacion.mensaje.isNotBlank()) {
                            append(". ${estimacion.mensaje}")
                        }
                        if (estimacion.motor.isNotBlank()) {
                            append(" (motor: ${estimacion.motor})")
                        }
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
            casa == null -> Text(
                "Tu camión ${principal.vehiculoCodigo} ya está en ruta. " +
                    "Registra la dirección de tu casa para estimar la llegada.",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
            else -> Text(
                "Calculando la llegada de tu camión ${principal.vehiculoCodigo}…",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
        }
    }
}

@Composable
private fun TarjetaTurnoEnVivo(
    turno: ApiCliente.TurnoEnVivo,
    esPrincipal: Boolean,
    casa: ApiCliente.CasaVecino?,
    alPulsar: () -> Unit,
) {
    Tarjeta(
        modifier = Modifier.clickable { alPulsar() },
        borde = if (esPrincipal) MaterialTheme.colorScheme.primary else null,
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(
                    listOf(turno.vehiculoCodigo, turno.rutaNombre)
                        .filter { it.isNotBlank() }.joinToString(" · ")
                        .ifBlank { "Camión en ruta" },
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    listOf(turno.zonaNombre, turno.franja, turno.conductorNombre)
                        .filter { it.isNotBlank() }.joinToString(" · "),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            ChipEnVivo(
                if (turno.lat != null) "EN VIVO" else "SIN SEÑAL",
                if (turno.lat != null) VerdeMenta
                else MaterialTheme.colorScheme.tertiary,
            )
        }
        val detalle = buildList {
            if (turno.estado.isNotBlank()) add("Estado: ${turno.estado}")
            turno.velocidadKmh?.let { add("%.0f km/h".format(it.toDouble())) }
            val turnoLat = turno.lat
            val turnoLng = turno.lng
            if (casa != null && turnoLat != null && turnoLng != null) {
                val km = distanciaKm(casa.lat, casa.lng, turnoLat, turnoLng)
                add(
                    if (km < 1) "a ${(km * 1000).roundToInt()} m de tu casa"
                    else "a %.1f km de tu casa".format(km),
                )
            }
            if (!turno.ultimaSenal.isNullOrBlank()) {
                add("Última señal: ${turno.ultimaSenal}")
            }
        }.joinToString(" · ")
        if (detalle.isNotBlank()) {
            Text(
                detalle, style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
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
 * Pantalla de avisos: avisos de cercanía reales de la API para este vecino
 * y el mapa real con su camión. Se refresca cada 15 segundos.
 */
@Composable
fun PantallaAvisoCercania(alCambiarSesion: (() -> Unit)? = null) {
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()

    var usuario by remember { mutableStateOf<ApiCliente.UsuarioSesion?>(null) }
    var sesionRestaurada by remember { mutableStateOf(false) }
    var avisos by remember { mutableStateOf<List<ApiCliente.AvisoVecino>?>(null) }
    var casa by remember { mutableStateOf<ApiCliente.CasaVecino?>(null) }
    var turnos by remember { mutableStateOf<List<ApiCliente.TurnoEnVivo>>(emptyList()) }
    var cargando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var recargas by remember { mutableStateOf(0) }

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
                error = e.message
                alCambiarSesion?.invoke()
            } else if (!silencioso || avisos == null) {
                error = e.message
            }
        } catch (e: Exception) {
            if (!silencioso || avisos == null) {
                error = "Algo salió mal al consultar tus avisos. Reintenta."
            }
        } finally {
            cargando = false
        }
    }

    LaunchedEffect(Unit) {
        usuario = SesionLocal.restaurar(contexto)
        sesionRestaurada = true
    }
    LaunchedEffect(usuario?.correo, recargas) {
        if (usuario == null) return@LaunchedEffect
        cargar()
        while (true) {
            delay(REFRESCO_MS)
            cargar(silencioso = true)
        }
    }

    if (!sesionRestaurada) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
        }
        return
    }

    val actual = usuario
    if (actual == null) {
        FormularioIngresoVecino(errorExterno = error) { nuevo ->
            usuario = nuevo
            error = null
            alCambiarSesion?.invoke()
        }
        return
    }

    val principal = turnoPrincipal(turnos, casa, null)
    val lista = avisos

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        EncabezadoMarca("Avisos de cercanía")

        if (actual.rol.isNotBlank() && actual.rol != "vecino") {
            Tarjeta {
                Text(
                    "Estás ingresado como ${actual.rol}. Los avisos de " +
                        "cercanía son para la cuenta de vecino.",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }
            return@Column
        }

        when {
            cargando && lista == null -> Cargando(
                "Consultando tus avisos… Si el servidor estaba dormido " +
                    "(plan gratis), despertar puede tardar cerca de un minuto.",
            )
            lista == null && error != null -> TarjetaErrorPantalla(error!!) { recargas++ }
            lista != null -> {
                if (error != null) {
                    TarjetaErrorPantalla(error!!) { recargas++ }
                }
                val ultimo = lista.firstOrNull()
                if (ultimo != null) {
                    Tarjeta(borde = MaterialTheme.colorScheme.tertiary) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(
                                modifier = Modifier.size(44.dp).clip(CircleShape)
                                    .background(MaterialTheme.colorScheme.primaryContainer),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    "!", color = MaterialTheme.colorScheme.primary,
                                    style = MaterialTheme.typography.titleLarge,
                                )
                            }
                            Spacer(Modifier.size(14.dp))
                            Column {
                                Text(
                                    "El camión está cerca",
                                    style = MaterialTheme.typography.titleLarge,
                                    color = MaterialTheme.colorScheme.onSurface,
                                )
                                Text(
                                    listOf(
                                        principal?.zonaNombre.orEmpty(),
                                        principal?.vehiculoCodigo.orEmpty(),
                                    ).filter { it.isNotBlank() }.joinToString(" · ")
                                        .ifBlank { "Tu zona" },
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    style = MaterialTheme.typography.bodyMedium,
                                )
                            }
                        }
                        Text(
                            ultimo.mensaje.ifBlank {
                                "Saca tu basura ahora. El camión pasará por tu cuadra en esta ronda."
                            },
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        ultimo.etaMinutos?.let { eta ->
                            Text(
                                "Llegada estimada por IA: " +
                                    "${eta.toDouble().roundToInt()} minutos.",
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }
                    }
                }

                MapaReal(
                    modifier = Modifier.fillMaxWidth().height(300.dp),
                    marcadores = marcadoresVecino(turnos, casa),
                    rutaPlanificada = principal?.rutaPlanificada
                        ?.map { it.lat to it.lng } ?: emptyList(),
                    trayecto = principal?.trayecto
                        ?.map { it.lat to it.lng } ?: emptyList(),
                    centroLat = casa?.lat ?: principal?.lat ?: CENTRO_LAT,
                    centroLng = casa?.lng ?: principal?.lng ?: CENTRO_LNG,
                    zoom = 15.0,
                )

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
                        "Tus avisos (${lista.size})",
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                    lista.forEach { aviso ->
                        Tarjeta {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    aviso.mensaje.ifBlank { "Aviso de cercanía" },
                                    style = MaterialTheme.typography.bodyLarge,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.weight(1f),
                                )
                                if (!aviso.leido) ChipEnVivo("NUEVO")
                            }
                            val detalle = buildList {
                                aviso.etaMinutos?.let {
                                    add("Llegada estimada: ${it.toDouble().roundToInt()} min")
                                }
                                if (aviso.creadoEn.isNotBlank()) add(aviso.creadoEn)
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
                }

                OutlinedButton(
                    onClick = { alcance.launch { cargar() } },
                    enabled = !cargando,
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    shape = RoundedCornerShape(14.dp),
                ) {
                    Text(
                        if (cargando) "Actualizando…" else "Actualizar avisos",
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }
}

@Composable
fun DatoTurno(etiqueta: String, valor: String, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(16.dp))
            .padding(18.dp),
    ) {
        Text(
            etiqueta, style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(6.dp))
        Text(
            valor, style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onSurface,
        )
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
 * Reporta una incidencia contra POST /incidencias (endpoint existente en la
 * API). Va directo aquí porque ApiCliente aún no expone esta función.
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
            val texto = conexion.errorStream?.bufferedReader()?.readText().orEmpty()
            val mensaje = runCatching { JSONObject(texto).optString("message") }
                .getOrDefault("")
            throw ApiCliente.ErrorApi(
                mensaje.ifBlank {
                    "El servidor no aceptó la incidencia (error $codigo). Reintenta."
                },
                codigo,
            )
        }
    } finally {
        conexion.disconnect()
    }
}

/**
 * Pantalla conductor: turno activo compartiendo ubicación real.
 * Se llega aquí desde «Mis asignaciones» al iniciar el turno, pasando el
 * [turnoId], el vehículo y las paradas; [alVolver] regresa a esa lista.
 * Sin turnoId (pestaña Turno sin asignación abierta) lo explica y no
 * inventa un turno.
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
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()

    // Si el servicio ya comparte otro turno (p. ej. se volvió a la pestaña),
    // ese es el turno en curso aunque no nos pasen el id.
    val turnoEfectivo = turnoId ?: EstadoUbicacion.turnoId
    val compartiendo = EstadoUbicacion.activo &&
        (turnoEfectivo == null || EstadoUbicacion.turnoId == turnoEfectivo)

    var permisoConcedido by remember { mutableStateOf(tienePermisoUbicacion(contexto)) }
    var gpsActivo by remember { mutableStateOf(gpsEncendido(contexto)) }
    var estadoTurno by remember(turnoEfectivo) { mutableStateOf("activo") }
    var accionEnCurso by remember { mutableStateOf<String?>(null) }
    var mensaje by remember { mutableStateOf<String?>(null) }
    var errorLocal by remember { mutableStateOf<String?>(null) }
    var mostrarIncidencia by remember { mutableStateOf(false) }
    var confirmarCierre by remember { mutableStateOf(false) }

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
    ) { resultados ->
        permisoConcedido = tienePermisoUbicacion(contexto)
        if (permisoConcedido) {
            errorLocal = null
            if (turnoEfectivo != null && gpsEncendido(contexto)) {
                EstadoUbicacion.iniciar(contexto, turnoEfectivo)
                mensaje = "Compartiendo tu ubicación con los vecinos de tu ruta."
            }
        } else {
            errorLocal = "Sin permiso de ubicación no se puede compartir tu " +
                "posición. Actívalo en los ajustes de WasiLimpia para que " +
                "los vecinos vean tu camión."
        }
    }

    fun pedirPermisosEIniciar() {
        val permisos = mutableListOf(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            permisos += Manifest.permission.POST_NOTIFICATIONS
        }
        lanzadorPermisos.launch(permisos.toTypedArray())
    }

    fun iniciarCompartir() {
        errorLocal = null
        mensaje = null
        when {
            turnoEfectivo == null -> errorLocal =
                "Todavía no tienes un turno abierto. Ve a «Mis asignaciones», " +
                    "confirma tu ruta e inicia el turno para compartir tu ubicación."
            !permisoConcedido -> pedirPermisosEIniciar()
            !gpsEncendido(contexto) -> {
                gpsActivo = false
                errorLocal = "El GPS está apagado. Activa la ubicación del " +
                    "celular y vuelve a intentarlo."
            }
            else -> {
                EstadoUbicacion.iniciar(contexto, turnoEfectivo)
                mensaje = "Compartiendo tu ubicación con los vecinos de tu ruta."
            }
        }
    }

    fun ejecutarAccionTurno(clave: String, bloque: suspend () -> Unit) {
        val id = turnoEfectivo ?: return
        alcance.launch {
            accionEnCurso = clave
            errorLocal = null
            mensaje = null
            try {
                bloque()
            } catch (e: ApiCliente.ErrorApi) {
                errorLocal = e.message
            } catch (e: Exception) {
                errorLocal = "Algo salió mal (turno $id). Revisa tu conexión y reintenta."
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

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        EncabezadoMarca(
            "Conductor · " + when (estadoTurno) {
                "pausado" -> "Turno pausado"
                "cerrado" -> "Turno cerrado"
                else -> "Turno activo"
            },
        )
        if (alVolver != null) {
            TextButton(onClick = alVolver) {
                Text(
                    "← Mis asignaciones",
                    color = MaterialTheme.colorScheme.primary,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }

        // Estado de compartir ubicación: GPS, señal y último envío, visibles.
        Tarjeta(
            borde = if (compartiendo) MaterialTheme.colorScheme.primary else null,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier.size(16.dp).clip(CircleShape).background(
                        if (compartiendo) MaterialTheme.colorScheme.primary
                        else MaterialTheme.colorScheme.outline,
                    ),
                )
                Spacer(Modifier.size(14.dp))
                Column {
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
                                "GPS activo · solo durante tu turno · " +
                                    "se envía cada 8 segundos"
                            turnoEfectivo == null ->
                                "Inicia tu turno desde «Mis asignaciones»"
                            else -> "Los vecinos aún no ven tu camión en el mapa"
                        },
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
            }
            val datosSenal = buildList {
                val lat = EstadoUbicacion.lat
                val lng = EstadoUbicacion.lng
                if (lat != null && lng != null) {
                    add("Posición: %.5f, %.5f".format(lat, lng))
                }
                EstadoUbicacion.velocidadKmh?.let {
                    add("Velocidad: %.0f km/h".format(it))
                }
                EstadoUbicacion.precisionM?.let {
                    add("Precisión: ±${it.roundToInt()} m")
                }
                EstadoUbicacion.ultimoEnvio?.let { add("Último envío: $it") }
                add(if (gpsActivo) "GPS: encendido" else "GPS: apagado")
                add(
                    if (permisoConcedido) "Permiso de ubicación: concedido"
                    else "Permiso de ubicación: falta concederlo",
                )
            }.joinToString("\n")
            Text(
                datosSenal, style = MaterialTheme.typography.bodyMedium,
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
                    OutlinedButton(
                        onClick = {
                            contexto.startActivity(
                                Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS),
                            )
                        },
                        modifier = Modifier.fillMaxWidth().height(48.dp),
                        shape = RoundedCornerShape(14.dp),
                    ) {
                        Text(
                            "Abrir ajustes de ubicación",
                            color = MaterialTheme.colorScheme.primary,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }
        mensaje?.let { texto ->
            Tarjeta(borde = MaterialTheme.colorScheme.primary) {
                Text(
                    texto, style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }
        }

        MapaReal(
            modifier = Modifier.fillMaxWidth().height(320.dp),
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

        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            DatoTurno("RUTA", rutaNombre, Modifier.weight(1f))
            DatoTurno(
                "PARADAS", paradasTexto ?: "${paradas.size}",
                Modifier.weight(1f),
            )
        }
        if (vehiculoCodigo.isNotBlank()) {
            DatoTurno("VEHÍCULO", vehiculoCodigo)
        }

        if (compartiendo) {
            OutlinedButton(
                onClick = {
                    EstadoUbicacion.detener(contexto)
                    mensaje = "Dejaste de compartir tu ubicación. Tu turno sigue abierto."
                },
                modifier = Modifier.fillMaxWidth().height(52.dp),
                shape = RoundedCornerShape(14.dp),
            ) {
                Text(
                    "Detener compartir ubicación",
                    color = MaterialTheme.colorScheme.error,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        } else {
            BotonPrincipal(
                if (permisoConcedido) "Compartir mi ubicación"
                else "Permitir ubicación y compartir",
                habilitado = estadoTurno != "cerrado",
            ) { iniciarCompartir() }
        }

        BotonPrincipal("Reportar incidencia") { mostrarIncidencia = true }

        if (turnoEfectivo != null && estadoTurno != "cerrado") {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                if (estadoTurno == "pausado") {
                    Button(
                        onClick = {
                            ejecutarAccionTurno("reanudar") {
                                ApiCliente.reanudarTurno(turnoEfectivo)
                                estadoTurno = "activo"
                                mensaje = "Turno reanudado. Comparte tu ubicación " +
                                    "para que los vecinos te vean."
                            }
                        },
                        enabled = accionEnCurso == null,
                        modifier = Modifier.weight(1f).height(50.dp),
                        shape = RoundedCornerShape(14.dp),
                    ) {
                        Text(
                            if (accionEnCurso == "reanudar") "Reanudando…"
                            else "Reanudar turno",
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                } else {
                    OutlinedButton(
                        onClick = {
                            ejecutarAccionTurno("pausar") {
                                ApiCliente.pausarTurno(turnoEfectivo)
                                EstadoUbicacion.detener(contexto)
                                estadoTurno = "pausado"
                                mensaje = "Turno pausado. Ya no compartes tu ubicación."
                            }
                        },
                        enabled = accionEnCurso == null,
                        modifier = Modifier.weight(1f).height(50.dp),
                        shape = RoundedCornerShape(14.dp),
                    ) {
                        Text(
                            if (accionEnCurso == "pausar") "Pausando…"
                            else "Pausar turno",
                            color = MaterialTheme.colorScheme.tertiary,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
                OutlinedButton(
                    onClick = { confirmarCierre = true },
                    enabled = accionEnCurso == null,
                    modifier = Modifier.weight(1f).height(50.dp),
                    shape = RoundedCornerShape(14.dp),
                ) {
                    Text(
                        if (accionEnCurso == "cerrar") "Cerrando…"
                        else "Cerrar turno",
                        color = MaterialTheme.colorScheme.error,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }

    if (confirmarCierre) {
        AlertDialog(
            onDismissRequest = { confirmarCierre = false },
            title = { Text("¿Cerrar tu turno?") },
            text = {
                Text(
                    "Dejarás de compartir tu ubicación y los vecinos ya no " +
                        "verán tu camión. Esto no se puede deshacer.",
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmarCierre = false
                    val id = turnoEfectivo ?: return@TextButton
                    ejecutarAccionTurno("cerrar") {
                        ApiCliente.cerrarTurno(id)
                        EstadoUbicacion.detener(contexto)
                        estadoTurno = "cerrado"
                        mensaje = "Turno cerrado. ¡Buen trabajo!"
                        alVolver?.invoke()
                    }
                }) {
                    Text("Sí, cerrar turno", color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmarCierre = false }) {
                    Text("Cancelar")
                }
            },
        )
    }

    if (mostrarIncidencia) {
        DialogoIncidencia(
            alCerrar = { mostrarIncidencia = false },
            alEnviar = { tipo, descripcion ->
                mostrarIncidencia = false
                alcance.launch {
                    accionEnCurso = "incidencia"
                    errorLocal = null
                    mensaje = null
                    try {
                        mensaje = reportarIncidencia(turnoEfectivo, tipo, descripcion)
                    } catch (e: ApiCliente.ErrorApi) {
                        errorLocal = e.message
                    } catch (e: Exception) {
                        errorLocal = "No se pudo reportar la incidencia. " +
                            "Revisa tu conexión y reintenta."
                    } finally {
                        accionEnCurso = null
                    }
                }
            },
        )
    }
}

@Composable
private fun DialogoIncidencia(
    alCerrar: () -> Unit,
    alEnviar: (tipo: String, descripcion: String) -> Unit,
) {
    var tipo by remember { mutableStateOf("Retraso") }
    var descripcion by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = alCerrar,
        title = { Text("Reportar incidencia") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(
                    "Cuéntale a planificación qué pasó en tu ruta " +
                        "(retraso, calle cerrada, avería…).",
                    style = MaterialTheme.typography.bodyMedium,
                )
                OutlinedTextField(
                    value = tipo,
                    onValueChange = { tipo = it },
                    label = { Text("Tipo") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = descripcion,
                    onValueChange = { descripcion = it },
                    label = { Text("¿Qué pasó?") },
                    modifier = Modifier.fillMaxWidth(),
                )
                error?.let {
                    Text(it, color = MaterialTheme.colorScheme.error)
                }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                if (tipo.isBlank() || descripcion.isBlank()) {
                    error = "Escribe el tipo y qué pasó."
                } else {
                    alEnviar(tipo.trim(), descripcion.trim())
                }
            }) {
                Text("Enviar reporte")
            }
        },
        dismissButton = {
            TextButton(onClick = alCerrar) { Text("Cancelar") }
        },
    )
}
