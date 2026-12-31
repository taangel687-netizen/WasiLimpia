package pe.wasilimpia

import android.app.Activity
import android.graphics.Color as ColorAndroid
import android.graphics.drawable.ColorDrawable
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import pe.wasilimpia.datos.ApiCliente
import pe.wasilimpia.datos.SesionLocal
import pe.wasilimpia.ubicacion.EstadoUbicacion
import pe.wasilimpia.ui.DialogoAjustes
import pe.wasilimpia.ui.EstadoTema
import pe.wasilimpia.ui.PantallaAvisoCercania
import pe.wasilimpia.ui.PantallaConductor
import pe.wasilimpia.ui.PantallaIngreso
import pe.wasilimpia.ui.PantallaMisAsignaciones
import pe.wasilimpia.ui.PantallaVecino
import pe.wasilimpia.ui.TemaWasiLimpia

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Tema elegido por el usuario (claro/blanco por defecto, sin seguir
        // el sistema) antes de pintar: así no hay destello de otro fondo.
        EstadoTema.cargar(this)
        window.setBackgroundDrawable(
            ColorDrawable(
                if (EstadoTema.oscuro) ColorAndroid.rgb(13, 27, 46)
                else ColorAndroid.WHITE,
            ),
        )
        setContent {
            TemaWasiLimpia {
                AppWasiLimpia()
            }
        }
    }
}

private enum class Pestana(val etiqueta: String, val icono: String) {
    SERVICIO("Servicio", "⌂"),
    AVISOS("Avisos", "◉"),
    MI_TURNO("Mi turno", "◎"),
    PROXIMAS("Próximas", "☰"),
}

/**
 * Flujo de la app:
 *  - Sin sesión: solo la pantalla de ingreso, sin pestañas.
 *  - Vecino: Servicio + Avisos.
 *  - Conductor: Mi turno + Próximas + Avisos.
 *  - Otro rol: aviso claro con salida (esta app es de vecinos y conductores).
 * Ajustes (tema, servidor, cerrar sesión) va como acción discreta en la
 * barra inferior y abre el diálogo escondido de PantallaIngreso.
 * Cuando una pantalla cierra sesión o la sesión vence, [refrescarSesion]
 * vuelve a leerla y la app regresa sola al ingreso.
 */
@Composable
fun AppWasiLimpia() {
    val contexto = LocalContext.current
    var usuario by remember { mutableStateOf(SesionLocal.restaurar(contexto)) }
    var pestana by remember { mutableStateOf(Pestana.SERVICIO) }
    var mostrarAjustes by remember { mutableStateOf(false) }

    fun refrescarSesion() {
        usuario = SesionLocal.restaurar(contexto)
    }

    // El fondo de la ventana sigue al tema elegido (blanco por defecto),
    // también cuando se cambia en Ajustes sin reiniciar la app.
    LaunchedEffect(EstadoTema.oscuro) {
        (contexto as? Activity)?.window?.setBackgroundDrawable(
            ColorDrawable(
                if (EstadoTema.oscuro) ColorAndroid.rgb(13, 27, 46)
                else ColorAndroid.WHITE,
            ),
        )
    }

    val rol = usuario?.rol?.trim()?.lowercase()
    val pestanas = when (rol) {
        "vecino" -> listOf(Pestana.SERVICIO, Pestana.AVISOS)
        "conductor" -> listOf(Pestana.MI_TURNO, Pestana.PROXIMAS, Pestana.AVISOS)
        else -> emptyList()
    }

    // Al ingresar (o cambiar de cuenta), abrir en la pestaña útil del rol:
    // el conductor con turno en curso va a Mi turno; si no, a Próximas.
    LaunchedEffect(usuario?.correo, rol) {
        pestana = when (rol) {
            "conductor" ->
                if (EstadoUbicacion.turnoId != null) Pestana.MI_TURNO
                else Pestana.PROXIMAS
            else -> Pestana.SERVICIO
        }
    }

    val actual = usuario
    if (actual == null) {
        PantallaIngreso(alIngresar = { nuevo -> usuario = nuevo })
        return
    }

    if (pestanas.isEmpty()) {
        PantallaRolNoSoportado(
            rol = actual.rol.ifBlank { "sin rol" },
            correo = actual.correo,
            alCerrarSesion = {
                SesionLocal.borrar(contexto)
                refrescarSesion()
            },
        )
        return
    }

    // Pestaña efectiva: nunca pintar una pantalla de otro rol ni un
    // instante, aunque el efecto de arriba aún no acomode la pestaña.
    val pestanaEfectiva = if (pestana in pestanas) {
        pestana
    } else if (rol == "conductor") {
        Pestana.PROXIMAS
    } else {
        Pestana.SERVICIO
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        bottomBar = {
            NavigationBar(
                containerColor = MaterialTheme.colorScheme.surface,
                contentColor = MaterialTheme.colorScheme.onSurface,
            ) {
                pestanas.forEach { item ->
                    NavigationBarItem(
                        selected = pestanaEfectiva == item,
                        onClick = { pestana = item },
                        icon = { Text(item.icono) },
                        label = { Text(item.etiqueta) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = MaterialTheme.colorScheme.primary,
                            selectedTextColor = MaterialTheme.colorScheme.primary,
                            unselectedIconColor =
                                MaterialTheme.colorScheme.onSurfaceVariant,
                            unselectedTextColor =
                                MaterialTheme.colorScheme.onSurfaceVariant,
                            indicatorColor = MaterialTheme.colorScheme.primaryContainer,
                        ),
                    )
                }
                // Acción, no pestaña: abre Ajustes sin salir de la pantalla.
                NavigationBarItem(
                    selected = false,
                    onClick = { mostrarAjustes = true },
                    icon = { Text("⚙") },
                    label = { Text("Ajustes") },
                    colors = NavigationBarItemDefaults.colors(
                        unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                        unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
                        indicatorColor = MaterialTheme.colorScheme.primaryContainer,
                    ),
                )
            }
        },
    ) { relleno ->
        Box(
            Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background)
                .padding(relleno),
        ) {
            when (pestanaEfectiva) {
                Pestana.SERVICIO -> PantallaVecino(
                    alCambiarSesion = { refrescarSesion() },
                )
                Pestana.AVISOS -> if (rol == "conductor") {
                    // PantallaAvisoCercania es solo del vecino; el conductor
                    // ve aquí sus notificaciones reales.
                    PantallaAvisosConductor(alCambiarSesion = { refrescarSesion() })
                } else {
                    PantallaAvisoCercania(alCambiarSesion = { refrescarSesion() })
                }
                Pestana.MI_TURNO -> PantallaConductor(
                    turnoId = EstadoUbicacion.turnoId,
                    rutaNombre = "Tu ruta",
                    alVolver = { pestana = Pestana.PROXIMAS },
                )
                // Hoy, próximas y anteriores; desde ahí se confirma la ruta
                // y se abre el turno (compartir ubicación) sin salir.
                Pestana.PROXIMAS -> PantallaMisAsignaciones(
                    alCambiarSesion = { refrescarSesion() },
                )
            }
        }
    }

    if (mostrarAjustes) {
        DialogoAjustes(
            alCerrar = { mostrarAjustes = false },
            alCerrarSesion = { refrescarSesion() },
        )
    }
}

/** Cuenta de otro rol (p. ej. administración): salida clara, sin pestañas. */
@Composable
private fun PantallaRolNoSoportado(
    rol: String,
    correo: String,
    alCerrarSesion: () -> Unit,
) {
    var mostrarAjustes by remember { mutableStateOf(false) }
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Spacer(Modifier.height(24.dp))
        Text(
            "Esta app es para vecinos y conductores",
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Text(
            "Ingresaste como «$rol» ($correo). Cierra sesión e ingresa con " +
                "una cuenta de vecino o de conductor para continuar.",
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Button(
            onClick = alCerrarSesion,
            modifier = Modifier.fillMaxWidth().height(52.dp),
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = MaterialTheme.colorScheme.primary,
                contentColor = MaterialTheme.colorScheme.onPrimary,
            ),
        ) {
            Text("Cerrar sesión", fontWeight = FontWeight.SemiBold)
        }
        OutlinedButton(
            onClick = { mostrarAjustes = true },
            modifier = Modifier.fillMaxWidth().height(48.dp),
            shape = RoundedCornerShape(14.dp),
        ) {
            Text(
                "Ajustes",
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
    if (mostrarAjustes) {
        DialogoAjustes(
            alCerrar = { mostrarAjustes = false },
            alCerrarSesion = alCerrarSesion,
        )
    }
}

/**
 * Avisos del conductor (notificaciones reales de su cuenta). Vive aquí
 * porque PantallaAvisoCercania es exclusiva del vecino y no se toca.
 */
@Composable
private fun PantallaAvisosConductor(alCambiarSesion: () -> Unit) {
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()
    var avisos by remember { mutableStateOf<List<ApiCliente.Notificacion>?>(null) }
    var cargando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun cargar() {
        if (cargando) return
        cargando = true
        alcance.launch {
            try {
                avisos = ApiCliente.notificaciones()
                error = null
            } catch (e: ApiCliente.ErrorApi) {
                if (e.codigoHttp == 401) {
                    SesionLocal.borrar(contexto)
                    alCambiarSesion()
                } else {
                    error = "No pudimos cargar tus avisos. Revisa tu " +
                        "conexión a internet e inténtalo de nuevo."
                }
            } catch (e: Exception) {
                error = "Algo salió mal al cargar tus avisos. Inténtalo de nuevo."
            } finally {
                cargando = false
            }
        }
    }

    LaunchedEffect(Unit) { cargar() }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Text(
            "Avisos",
            style = MaterialTheme.typography.headlineMedium,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Text(
            "Novedades de tus rutas y asignaciones.",
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        error?.let { mensaje ->
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .border(
                        1.dp, MaterialTheme.colorScheme.tertiary,
                        RoundedCornerShape(16.dp),
                    )
                    .padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    mensaje,
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                OutlinedButton(
                    onClick = { cargar() },
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Text(
                        "Reintentar",
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }

        val lista = avisos
        when {
            cargando && lista == null -> Column(
                modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
                Text(
                    "Cargando tus avisos… La primera vez puede tardar unos segundos.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            lista != null && lista.isEmpty() && error == null -> Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .background(MaterialTheme.colorScheme.surface)
                    .border(
                        1.dp, MaterialTheme.colorScheme.outline,
                        RoundedCornerShape(16.dp),
                    )
                    .padding(18.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    "Todavía no tienes avisos",
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    "Cuando haya novedades de tu ruta, aparecerán aquí.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            lista != null -> lista.forEach { aviso ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(MaterialTheme.colorScheme.surface)
                        .border(
                            1.dp, MaterialTheme.colorScheme.outline,
                            RoundedCornerShape(16.dp),
                        )
                        .padding(16.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(
                        Modifier
                            .padding(top = 6.dp)
                            .size(10.dp)
                            .clip(RoundedCornerShape(50))
                            .background(
                                if (aviso.leida) MaterialTheme.colorScheme.outline
                                else MaterialTheme.colorScheme.primary,
                            ),
                    )
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(
                            aviso.titulo,
                            style = MaterialTheme.typography.bodyLarge,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        if (aviso.mensaje.isNotBlank()) {
                            Text(
                                aviso.mensaje,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
        }

        OutlinedButton(
            onClick = { cargar() },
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
