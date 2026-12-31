package pe.wasilimpia

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import pe.wasilimpia.datos.SesionLocal
import pe.wasilimpia.ubicacion.EstadoUbicacion
import pe.wasilimpia.ui.PantallaAvisoCercania
import pe.wasilimpia.ui.PantallaConductor
import pe.wasilimpia.ui.PantallaMisAsignaciones
import pe.wasilimpia.ui.PantallaVecino
import pe.wasilimpia.ui.TemaWasiLimpia

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            TemaWasiLimpia {
                AppWasiLimpia()
            }
        }
    }
}

private enum class Pestana(val etiqueta: String, val icono: String) {
    SERVICIO("Servicio", "⌂"),
    CONDUCTOR("Conductor", "➤"),
    TURNO("Turno", "◎"),
    AVISOS("Avisos", "◉"),
}

/**
 * Navegación según el rol de la sesión guardada:
 *  - vecino: Servicio + Avisos
 *  - conductor: Mis asignaciones + Turno
 *  - sin sesión (u otro rol): Servicio + Conductor + Avisos, como antes,
 *    para que cada quien ingrese desde su pestaña.
 * Al ingresar o cerrar sesión dentro de una pantalla, [refrescarSesion]
 * vuelve a leer la sesión y las pestañas se acomodan solas.
 */
@Composable
fun AppWasiLimpia() {
    val contexto = LocalContext.current
    var rol by remember { mutableStateOf<String?>(null) }
    var pestana by remember { mutableStateOf(Pestana.SERVICIO) }

    fun refrescarSesion() {
        rol = SesionLocal.restaurar(contexto)?.rol?.lowercase()
    }

    LaunchedEffect(Unit) { refrescarSesion() }

    val pestanas = when (rol) {
        "vecino" -> listOf(Pestana.SERVICIO, Pestana.AVISOS)
        "conductor" -> listOf(Pestana.CONDUCTOR, Pestana.TURNO)
        else -> listOf(Pestana.SERVICIO, Pestana.CONDUCTOR, Pestana.AVISOS)
    }

    // Si el rol cambió y la pestaña actual ya no existe, ir a la primera.
    LaunchedEffect(pestanas) {
        if (pestana !in pestanas) pestana = pestanas.first()
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        bottomBar = {
            NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                pestanas.forEach { item ->
                    NavigationBarItem(
                        selected = pestana == item,
                        onClick = { pestana = item },
                        icon = { Text(item.icono) },
                        label = {
                            Text(
                                if (item == Pestana.CONDUCTOR && rol == "conductor") {
                                    "Mis asignaciones"
                                } else {
                                    item.etiqueta
                                },
                            )
                        },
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
            }
        },
    ) { relleno ->
        Box(Modifier.padding(relleno)) {
            when (pestana) {
                Pestana.SERVICIO -> PantallaVecino(alCambiarSesion = { refrescarSesion() })
                // Ingreso + «Mis asignaciones»; al iniciar turno enlaza con la
                // pantalla de compartir ubicación (PantallaConductor).
                Pestana.CONDUCTOR -> PantallaMisAsignaciones(
                    alCambiarSesion = { refrescarSesion() },
                )
                // Turno en curso: si el servicio ya comparte ubicación, se
                // retoma ese turno; si no, la pantalla explica cómo iniciar.
                Pestana.TURNO -> PantallaConductor(
                    turnoId = EstadoUbicacion.turnoId,
                    rutaNombre = "Tu ruta",
                    alVolver = { pestana = Pestana.CONDUCTOR },
                )
                Pestana.AVISOS -> PantallaAvisoCercania(
                    alCambiarSesion = { refrescarSesion() },
                )
            }
        }
    }
}
