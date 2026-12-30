package pe.wasilimpia.ui

import androidx.compose.foundation.Canvas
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import pe.wasilimpia.datos.EtaCliente
import java.util.Calendar

// Historia de datos de la demo (ejemplo, no datos reales):
// Zona Mercado, camión U-12, hoy 9:00-11:30, llegada estimada ~8 minutos.

@Composable
fun EncabezadoMarca(subtitulo: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(
            modifier = Modifier
                .size(44.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(AzulSuperficie),
            contentAlignment = Alignment.Center,
        ) {
            // Casa (wasi) con pin: marca simplificada hasta importar el logo SVG.
            Text("⌂", color = VerdeMenta, style = MaterialTheme.typography.titleLarge)
        }
        Spacer(Modifier.size(12.dp))
        Column {
            Row {
                Text("Wasi", style = MaterialTheme.typography.titleLarge, color = Blanco)
                Text("Limpia", style = MaterialTheme.typography.titleLarge, color = VerdeMenta)
            }
            Text(subtitulo, style = MaterialTheme.typography.bodyMedium, color = TextoSuave)
        }
    }
}

@Composable
fun ChipEnVivo(texto: String, color: androidx.compose.ui.graphics.Color = VerdeMenta) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(50))
            .background(AzulMarino)
            .border(1.dp, color, RoundedCornerShape(50))
            .padding(horizontal = 12.dp, vertical = 5.dp),
    ) {
        Text("● $texto", style = MaterialTheme.typography.labelSmall, color = color)
    }
}

/**
 * Mapa placeholder dibujado con Canvas: calles, ruta punteada, camión y casa.
 * Se reemplaza por el mapa real (MapLibre/osmdroid) al conectar el backend
 * con la ubicación en vivo del conductor.
 */
@Composable
fun MapaPlaceholder(modifier: Modifier = Modifier, camionCerca: Boolean = false) {
    Box(modifier = modifier.clip(RoundedCornerShape(18.dp)).background(AzulTarjeta)) {
        Canvas(Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            // Calles
            for (i in 1..4) {
                drawLine(Linea, Offset(0f, h * i / 5), Offset(w, h * i / 5), strokeWidth = 10f)
                drawLine(Linea, Offset(w * i / 5, 0f), Offset(w * i / 5, h), strokeWidth = 10f)
            }
            // Ruta punteada camión -> casa
            val camion = if (camionCerca) Offset(w * 0.68f, h * 0.34f)
            else Offset(w * 0.50f, h * 0.52f)
            val casa = Offset(w * 0.86f, h * 0.16f)
            val ruta = Path().apply {
                moveTo(w * 0.08f, h * 0.90f)
                cubicTo(w * 0.30f, h * 0.72f, w * 0.34f, h * 0.56f, camion.x, camion.y)
                quadraticTo(w * 0.74f, h * 0.30f, casa.x, casa.y)
            }
            drawPath(
                ruta, VerdeMenta,
                style = Stroke(
                    width = 5f,
                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(2f, 14f)),
                ),
            )
            // Casa del vecino
            drawCircle(VerdeMenta, radius = 16f, center = casa)
            drawCircle(AzulMarino, radius = 6f, center = casa)
            // Camión U-12
            drawCircle(Blanco, radius = 24f, center = camion)
        }
        Text(
            "U-12",
            color = AzulMarino,
            fontWeight = FontWeight.Bold,
            style = MaterialTheme.typography.labelSmall,
            modifier = Modifier
                .align(if (camionCerca) Alignment.TopEnd else Alignment.Center)
                .padding(if (camionCerca) 44.dp else 0.dp),
        )
        Box(Modifier.align(Alignment.TopStart).padding(14.dp)) {
            ChipEnVivo(if (camionCerca) "CERCA DE TU CASA" else "EN VIVO · hace 8 s",
                if (camionCerca) AmbarAviso else VerdeMenta)
        }
    }
}

@Composable
fun TarjetaEta() {
    // Pide la estimación real al servicio ETA; si no responde, muestra el
    // valor de la historia de demo y lo dice, sin inventar un dato en vivo.
    var texto by remember { mutableStateOf("8 minutos") }
    var detalle by remember {
        mutableStateOf("El camión U-12 está a 6 cuadras de tu casa.")
    }
    LaunchedEffect(Unit) {
        try {
            val hora = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
            val est = EtaCliente.estimar(0.6, 12.0, hora, "mercado", 4)
            texto = "${est.minutos.toInt()} minutos"
            detalle = "El camión U-12 está a 6 cuadras de tu casa. (motor: ${est.motor})"
        } catch (e: Exception) {
            detalle = "El camión U-12 está a 6 cuadras de tu casa. (demo, sin conexión al ETA)"
        }
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(AzulSuperficie)
            .border(1.dp, Linea, RoundedCornerShape(18.dp))
            .padding(20.dp),
    ) {
        Text(
            "LLEGADA ESTIMADA POR IA · MINDSPORE",
            style = MaterialTheme.typography.labelSmall, color = TextoSuave,
        )
        Spacer(Modifier.height(8.dp))
        Text(texto, style = MaterialTheme.typography.headlineMedium, color = VerdeMenta)
        Spacer(Modifier.height(6.dp))
        Text(detalle, style = MaterialTheme.typography.bodyLarge, color = Blanco)
        Text(
            "Saca tu basura ahora para no perder el paso.",
            style = MaterialTheme.typography.bodyMedium, color = TextoSuave,
        )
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
            containerColor = VerdeMenta, contentColor = AzulMarino,
        ),
    ) {
        Text(texto, fontWeight = FontWeight.SemiBold)
    }
}

/** Pantalla vecino: mapa en vivo + llegada estimada por IA (diseño 01). */
@Composable
fun PantallaVecino() {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        EncabezadoMarca("Zona Mercado · Hoy 9:00–11:30")
        MapaPlaceholder(Modifier.fillMaxWidth().height(360.dp))
        TarjetaEta()
        BotonPrincipal("Avisarme cuando esté cerca")
        TextButton(onClick = {}, modifier = Modifier.align(Alignment.CenterHorizontally)) {
            Text("Reportar un problema", color = TextoSuave)
        }
    }
}

/** Pantalla vecino: aviso de cercanía (diseño 02). */
@Composable
fun PantallaAvisoCercania() {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        EncabezadoMarca("Aviso de cercanía")
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(20.dp))
                .background(AzulSuperficie)
                .border(1.dp, Linea, RoundedCornerShape(20.dp))
                .padding(20.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier.size(44.dp).clip(CircleShape).background(VerdeMenta),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("!", color = AzulMarino, style = MaterialTheme.typography.titleLarge)
                }
                Spacer(Modifier.size(14.dp))
                Column {
                    Text("El camión está cerca", style = MaterialTheme.typography.titleLarge)
                    Text("Zona Mercado · U-12", color = TextoSuave,
                        style = MaterialTheme.typography.bodyMedium)
                }
            }
            Spacer(Modifier.height(16.dp))
            Text("Llegada estimada por IA: 3 minutos.", fontWeight = FontWeight.SemiBold)
            Text(
                "Saca tu basura ahora. El camión pasará por tu cuadra en esta ronda.",
                color = TextoSuave, style = MaterialTheme.typography.bodyMedium,
            )
        }
        MapaPlaceholder(Modifier.fillMaxWidth().height(300.dp), camionCerca = true)
        BotonPrincipal("Ver el camión en el mapa")
        TextButton(onClick = {}, modifier = Modifier.align(Alignment.CenterHorizontally)) {
            Text("Ya saqué mi basura", color = VerdeMenta, fontWeight = FontWeight.SemiBold)
        }
    }
}

/**
 * Pantalla conductor: turno activo compartiendo ubicación (diseño 03).
 * Se llega aquí desde «Mis asignaciones» al iniciar el turno; [alVolver]
 * regresa a esa lista. Sin argumentos muestra la historia de demo.
 */
@Composable
fun PantallaConductor(
    rutaNombre: String = "Mercado",
    paradasTexto: String = "12 / 18",
    alVolver: (() -> Unit)? = null,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        EncabezadoMarca("Conductor · Turno activo")
        if (alVolver != null) {
            TextButton(onClick = alVolver) {
                Text("← Mis asignaciones", color = VerdeMenta, fontWeight = FontWeight.SemiBold)
            }
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(18.dp))
                .background(AzulSuperficie)
                .border(1.dp, Linea, RoundedCornerShape(18.dp))
                .padding(20.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(16.dp).clip(CircleShape).background(VerdeMenta))
            Spacer(Modifier.size(14.dp))
            Column {
                Text("Compartiendo tu ubicación", fontWeight = FontWeight.SemiBold,
                    style = MaterialTheme.typography.bodyLarge)
                Text("GPS activo · solo durante tu turno", color = TextoSuave,
                    style = MaterialTheme.typography.bodyMedium)
            }
        }
        MapaPlaceholder(Modifier.fillMaxWidth().height(320.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            DatoTurno("RUTA", rutaNombre, Modifier.weight(1f))
            DatoTurno("PARADAS", paradasTexto, Modifier.weight(1f))
        }
        BotonPrincipal("Reportar incidencia")
        TextButton(onClick = {}, modifier = Modifier.align(Alignment.CenterHorizontally)) {
            Text("Pausar turno", color = AmbarAviso, fontWeight = FontWeight.SemiBold)
        }
        // TODO ubicación en vivo: servicio en primer plano + WorkManager para
        // enviar la posición cada pocos segundos solo durante el turno,
        // con cola Room si no hay conexión. Ver plan-desarrollo-movil.md.
    }
}

@Composable
fun DatoTurno(etiqueta: String, valor: String, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .background(AzulSuperficie)
            .border(1.dp, Linea, RoundedCornerShape(16.dp))
            .padding(18.dp),
    ) {
        Text(etiqueta, style = MaterialTheme.typography.labelSmall, color = TextoSuave)
        Spacer(Modifier.height(6.dp))
        Text(valor, style = MaterialTheme.typography.titleLarge, color = Blanco)
    }
}
