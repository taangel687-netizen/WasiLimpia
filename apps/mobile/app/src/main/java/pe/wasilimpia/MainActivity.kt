package pe.wasilimpia

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import pe.wasilimpia.ui.AzulMarino
import pe.wasilimpia.ui.AzulSuperficie
import pe.wasilimpia.ui.PantallaAvisoCercania
import pe.wasilimpia.ui.PantallaMisAsignaciones
import pe.wasilimpia.ui.PantallaVecino
import pe.wasilimpia.ui.TemaWasiLimpia
import pe.wasilimpia.ui.TextoSuave
import pe.wasilimpia.ui.VerdeMenta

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

private enum class Pestana(val etiqueta: String) {
    SERVICIO("Servicio"),
    CONDUCTOR("Conductor"),
    AVISOS("Avisos"),
}

@Composable
fun AppWasiLimpia() {
    var pestana by remember { mutableStateOf(Pestana.SERVICIO) }
    Scaffold(
        containerColor = AzulMarino,
        bottomBar = {
            NavigationBar(containerColor = AzulSuperficie) {
                Pestana.entries.forEach { item ->
                    NavigationBarItem(
                        selected = pestana == item,
                        onClick = { pestana = item },
                        icon = { Text("●") },
                        label = { Text(item.etiqueta) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = VerdeMenta,
                            selectedTextColor = VerdeMenta,
                            unselectedIconColor = TextoSuave,
                            unselectedTextColor = TextoSuave,
                            indicatorColor = AzulMarino,
                        ),
                    )
                }
            }
        },
    ) { relleno ->
        androidx.compose.foundation.layout.Box(Modifier.padding(relleno)) {
            when (pestana) {
                Pestana.SERVICIO -> PantallaVecino()
                // Ingreso + «Mis asignaciones»; al iniciar turno enlaza con la
                // pantalla de compartir ubicación (PantallaConductor).
                Pestana.CONDUCTOR -> PantallaMisAsignaciones()
                Pestana.AVISOS -> PantallaAvisoCercania()
            }
        }
    }
}
