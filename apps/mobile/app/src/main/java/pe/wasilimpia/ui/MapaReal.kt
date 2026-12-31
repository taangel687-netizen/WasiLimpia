package pe.wasilimpia.ui

import android.content.Context
import android.content.ContextWrapper
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import java.io.File
import kotlin.math.ceil
import kotlin.math.max
import org.osmdroid.config.Configuration
import org.osmdroid.tileprovider.tilesource.TileSourceFactory
import org.osmdroid.util.BoundingBox
import org.osmdroid.util.GeoPoint
import org.osmdroid.views.CustomZoomButtonsController
import org.osmdroid.views.MapView
import org.osmdroid.views.overlay.Marker
import org.osmdroid.views.overlay.Polyline

/**
 * Un marcador del mapa.
 *
 * - Camión (por defecto): pastilla verde con el [codigo] (p. ej. "C-01").
 * - [esCasa]: círculo azul con una casa (la vivienda del vecino).
 * - [esParada]: círculo ámbar con el número de parada que trae [codigo].
 */
data class MarcadorMapa(
    val lat: Double,
    val lng: Double,
    val codigo: String,
    val titulo: String = codigo,
    val esCasa: Boolean = false,
    val esParada: Boolean = false,
)

/**
 * Mapa real de OpenStreetMap con osmdroid (gratis, sin clave de API).
 *
 * Los pares de [rutaPlanificada] y [trayecto] son (lat, lng): la ruta
 * planificada se dibuja verde continua y el trayecto ya recorrido azul
 * punteado. [centroLat], [centroLng] y [zoom] son el encuadre inicial y el
 * que se usa cuando todavía no hay marcadores ni ruta.
 *
 * El MapView se crea una sola vez; cuando cambian los datos solo se
 * reemplazan las capas (overlays). El encuadre automático ocurre la primera
 * vez y cuando cambia el conjunto de códigos de los marcadores, así un
 * refresco de posiciones no le mueve el mapa al usuario mientras lo mira.
 */
@Composable
fun MapaReal(
    modifier: Modifier = Modifier,
    marcadores: List<MarcadorMapa> = emptyList(),
    rutaPlanificada: List<Pair<Double, Double>> = emptyList(),
    trayecto: List<Pair<Double, Double>> = emptyList(),
    centroLat: Double = -12.0651,
    centroLng: Double = -75.2049,
    zoom: Double = 15.0,
) {
    val estado = remember { EstadoMapa() }

    // Al salir de la composición se libera el MapView (tiles, hilos).
    DisposableEffect(Unit) {
        onDispose { estado.desacoplar() }
    }

    AndroidView(
        modifier = modifier,
        factory = { ctx ->
            crearMapView(ctx, estado, centroLat, centroLng, zoom)
        },
        update = { mapView ->
            sincronizar(
                mapView = mapView,
                estado = estado,
                marcadores = marcadores,
                rutaPlanificada = rutaPlanificada,
                trayecto = trayecto,
                centroLat = centroLat,
                centroLng = centroLng,
                zoom = zoom,
            )
        },
    )
}

/** Estado que sobrevive a las recomposiciones sin recrear el MapView. */
private class EstadoMapa {
    var mapView: MapView? = null
    var claveEncuadre: String? = null
    var ultimoSnapshot: Triple<
        List<MarcadorMapa>,
        List<Pair<Double, Double>>,
        List<Pair<Double, Double>>,
        >? = null
    var desacoplado: Boolean = false
    var duenioCicloDeVida: LifecycleOwner? = null
    var observadorCicloDeVida: LifecycleEventObserver? = null
    val iconos: MutableMap<String, Drawable> = mutableMapOf()

    fun desacoplar() {
        if (!desacoplado) {
            desacoplado = true
            val observador = observadorCicloDeVida
            if (observador != null) {
                duenioCicloDeVida?.lifecycle?.removeObserver(observador)
            }
            mapView?.onDetach()
        }
    }
}

private fun crearMapView(
    contexto: Context,
    estado: EstadoMapa,
    centroLat: Double,
    centroLng: Double,
    zoom: Double,
): MapView {
    configurarOsmdroid(contexto)
    val mapView = MapView(contexto).apply {
        setTileSource(TileSourceFactory.MAPNIK)
        setMultiTouchControls(true)
        zoomController.setVisibility(CustomZoomButtonsController.Visibility.SHOW_AND_FADEOUT)
        setMinZoomLevel(5.0)
        setMaxZoomLevel(19.0)
        setTilesScaledToDpi(true)
        controller.setZoom(zoom.coerceIn(5.0, 19.0))
        controller.setCenter(GeoPoint(centroLat, centroLng))
    }
    estado.mapView = mapView
    registrarCicloDeVida(contexto, mapView, estado)
    return mapView
}

/**
 * osmdroid exige un user-agent que identifique a la app (política de tiles
 * de OpenStreetMap); se usa el packageName. La caché de tiles va en
 * cacheDir para no pedir permiso de almacenamiento.
 */
private fun configurarOsmdroid(contexto: Context) {
    val configuracion = Configuration.getInstance()
    configuracion.load(
        contexto,
        contexto.getSharedPreferences("osmdroid", Context.MODE_PRIVATE),
    )
    val base = File(contexto.cacheDir, "osmdroid")
    val tiles = File(base, "tiles")
    tiles.mkdirs()
    configuracion.osmdroidBasePath = base
    configuracion.osmdroidTileCache = tiles
    configuracion.userAgentValue = contexto.packageName
}

/** Conecta onResume/onPause/onDetach del MapView con la actividad. */
private fun registrarCicloDeVida(contexto: Context, mapView: MapView, estado: EstadoMapa) {
    val duenio = buscarLifecycleOwner(contexto)
    if (duenio == null) {
        mapView.onResume()
        return
    }
    lateinit var observador: LifecycleEventObserver
    observador = LifecycleEventObserver { _, evento ->
        when (evento) {
            Lifecycle.Event.ON_RESUME -> if (!estado.desacoplado) mapView.onResume()
            Lifecycle.Event.ON_PAUSE -> if (!estado.desacoplado) mapView.onPause()
            Lifecycle.Event.ON_DESTROY -> estado.desacoplar()
            else -> Unit
        }
    }
    estado.duenioCicloDeVida = duenio
    estado.observadorCicloDeVida = observador
    // Si la actividad ya está en RESUMED, el registro entrega los eventos
    // previos y el MapView recibe su onResume de inmediato.
    duenio.lifecycle.addObserver(observador)
}

private fun buscarLifecycleOwner(contexto: Context): LifecycleOwner? {
    var actual: Context? = contexto
    while (actual != null) {
        if (actual is LifecycleOwner) return actual
        actual = (actual as? ContextWrapper)?.baseContext
    }
    return null
}

private fun sincronizar(
    mapView: MapView,
    estado: EstadoMapa,
    marcadores: List<MarcadorMapa>,
    rutaPlanificada: List<Pair<Double, Double>>,
    trayecto: List<Pair<Double, Double>>,
    centroLat: Double,
    centroLng: Double,
    zoom: Double,
) {
    val snapshot = Triple(marcadores, rutaPlanificada, trayecto)
    if (snapshot != estado.ultimoSnapshot) {
        estado.ultimoSnapshot = snapshot
        reconstruirCapas(mapView, estado, marcadores, rutaPlanificada, trayecto)
        mapView.invalidate()
    }

    // Re-encuadrar solo si cambia el conjunto de códigos (o la primera vez).
    // Sin marcadores, la identidad la da la ruta, para encuadrarla cuando
    // llegue; el trayecto nunca dispara un re-encuadre.
    val clave = if (marcadores.isNotEmpty()) {
        marcadores.map { it.codigo }.sorted().joinToString("|")
    } else {
        "sin-marcadores|${rutaPlanificada.size}|" +
            "${rutaPlanificada.firstOrNull()}|${rutaPlanificada.lastOrNull()}"
    }
    if (clave != estado.claveEncuadre) {
        estado.claveEncuadre = clave
        encuadrar(mapView, estado, clave, marcadores, rutaPlanificada, centroLat, centroLng, zoom)
    }
}

private fun reconstruirCapas(
    mapView: MapView,
    estado: EstadoMapa,
    marcadores: List<MarcadorMapa>,
    rutaPlanificada: List<Pair<Double, Double>>,
    trayecto: List<Pair<Double, Double>>,
) {
    val densidad = mapView.resources.displayMetrics.density
    mapView.overlays.clear()

    // Trayecto recorrido: azul punteado, debajo de la ruta.
    if (trayecto.size >= 2) {
        mapView.overlays.add(
            Polyline(mapView).apply {
                setPoints(trayecto.map { GeoPoint(it.first, it.second) })
                setInfoWindow(null)
                outlinePaint.apply {
                    color = Color.rgb(21, 101, 192)
                    strokeWidth = 4f * densidad
                    style = Paint.Style.STROKE
                    strokeCap = Paint.Cap.ROUND
                    strokeJoin = Paint.Join.ROUND
                    isAntiAlias = true
                    pathEffect = DashPathEffect(
                        floatArrayOf(12f * densidad, 10f * densidad),
                        0f,
                    )
                }
            },
        )
    }

    // Ruta planificada: verde continua.
    if (rutaPlanificada.size >= 2) {
        mapView.overlays.add(
            Polyline(mapView).apply {
                setPoints(rutaPlanificada.map { GeoPoint(it.first, it.second) })
                setInfoWindow(null)
                outlinePaint.apply {
                    color = Color.rgb(27, 122, 67)
                    strokeWidth = 5f * densidad
                    style = Paint.Style.STROKE
                    strokeCap = Paint.Cap.ROUND
                    strokeJoin = Paint.Join.ROUND
                    isAntiAlias = true
                }
            },
        )
    }

    // Marcadores encima de las líneas.
    for (marcador in marcadores) {
        mapView.overlays.add(
            Marker(mapView).apply {
                position = GeoPoint(marcador.lat, marcador.lng)
                setAnchor(Marker.ANCHOR_CENTER, Marker.ANCHOR_BOTTOM)
                icon = iconoMarcador(mapView.context, marcador, estado.iconos)
                title = marcador.titulo
                if (marcador.titulo != marcador.codigo) {
                    snippet = marcador.codigo
                }
                setInfoWindow(null)
            },
        )
    }
}

private fun encuadrar(
    mapView: MapView,
    estado: EstadoMapa,
    clave: String,
    marcadores: List<MarcadorMapa>,
    rutaPlanificada: List<Pair<Double, Double>>,
    centroLat: Double,
    centroLng: Double,
    zoom: Double,
) {
    val puntos = marcadores.map { GeoPoint(it.lat, it.lng) } +
        rutaPlanificada.map { GeoPoint(it.first, it.second) }

    fun aplicar() {
        // Si mientras tanto llegó otro conjunto, ese manda.
        if (estado.claveEncuadre != clave || estado.desacoplado) return
        when {
            puntos.isEmpty() -> {
                mapView.controller.setZoom(zoom.coerceIn(mapView.minZoomLevel, mapView.maxZoomLevel))
                mapView.controller.setCenter(GeoPoint(centroLat, centroLng))
            }
            puntos.size == 1 ||
                puntos.all { it.latitude == puntos[0].latitude && it.longitude == puntos[0].longitude } -> {
                mapView.controller.setZoom(max(zoom, 16.0).coerceAtMost(18.0))
                mapView.controller.setCenter(puntos[0])
            }
            else -> {
                val minLat = puntos.minOf { it.latitude }
                val maxLat = puntos.maxOf { it.latitude }
                val minLng = puntos.minOf { it.longitude }
                val maxLng = puntos.maxOf { it.longitude }
                val margenLat = max((maxLat - minLat) * 0.15, 0.0008)
                val margenLng = max((maxLng - minLng) * 0.15, 0.0008)
                val caja = BoundingBox(
                    maxLat + margenLat,
                    maxLng + margenLng,
                    minLat - margenLat,
                    minLng - margenLng,
                )
                val relleno = (48f * mapView.resources.displayMetrics.density).toInt()
                mapView.zoomToBoundingBox(caja, true, relleno)
            }
        }
    }

    if (mapView.width > 0 && mapView.height > 0) {
        aplicar()
    } else {
        // Primera composición: esperar a que el MapView tenga tamaño.
        mapView.addOnFirstLayoutListener { _, _, _, _, _ -> aplicar() }
    }
}

// ---------------------------------------------------------------------------
// Iconos dibujados por código (sin recursos ni imágenes externas).
// Todos terminan en una punta inferior: el ancla es centro-abajo.
// ---------------------------------------------------------------------------

private fun iconoMarcador(
    contexto: Context,
    marcador: MarcadorMapa,
    cache: MutableMap<String, Drawable>,
): Drawable {
    val clave = "${marcador.codigo}|${marcador.titulo}|${marcador.esCasa}|${marcador.esParada}"
    return cache.getOrPut(clave) {
        val bitmap = when {
            marcador.esCasa -> dibujarCasa(contexto)
            marcador.esParada -> dibujarParada(contexto, textoParada(marcador.codigo))
            else -> dibujarCamion(
                contexto,
                marcador.codigo.ifBlank { marcador.titulo.ifBlank { "Camión" } },
            )
        }
        BitmapDrawable(contexto.resources, bitmap)
    }
}

private fun textoParada(codigo: String): String {
    val limpio = codigo.trim()
    if (limpio.length <= 3) return limpio.ifBlank { "•" }
    val digitos = limpio.filter { it.isDigit() }
    return if (digitos.isNotEmpty() && digitos.length <= 3) {
        digitos
    } else {
        limpio.take(2).uppercase()
    }
}

/** Pastilla verde con un camión blanco y el código del camión. */
private fun dibujarCamion(contexto: Context, texto: String): Bitmap {
    val d = contexto.resources.displayMetrics.density
    val verde = Color.rgb(27, 122, 67)
    val verdeOscuro = Color.rgb(13, 59, 33)

    val pinturaTexto = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.WHITE
        textSize = 13f * d
        typeface = Typeface.DEFAULT_BOLD
    }
    val anchoIcono = 24f * d
    val separacion = 6f * d
    val relleno = 10f * d
    val altoPastilla = 34f * d
    val altoPunta = 8f * d
    val ancho = ceil(relleno * 2 + anchoIcono + separacion + pinturaTexto.measureText(texto))
        .toInt().coerceAtLeast(1)
    val alto = ceil(altoPastilla + altoPunta + 2f * d).toInt().coerceAtLeast(1)

    val bitmap = Bitmap.createBitmap(ancho, alto, Bitmap.Config.ARGB_8888)
    val lienzo = Canvas(bitmap)
    val centroX = ancho / 2f

    // Punta inferior.
    val punta = Path().apply {
        moveTo(centroX - 7f * d, altoPastilla - 2f * d)
        lineTo(centroX + 7f * d, altoPastilla - 2f * d)
        lineTo(centroX, altoPastilla + altoPunta)
        close()
    }
    lienzo.drawPath(punta, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = verde })

    // Pastilla.
    val rectPastilla = RectF(1f * d, 1f * d, ancho - 1f * d, altoPastilla)
    lienzo.drawRoundRect(
        rectPastilla,
        altoPastilla / 2f,
        altoPastilla / 2f,
        Paint(Paint.ANTI_ALIAS_FLAG).apply { color = verde },
    )
    lienzo.drawRoundRect(
        rectPastilla,
        altoPastilla / 2f,
        altoPastilla / 2f,
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            style = Paint.Style.STROKE
            strokeWidth = 2f * d
        },
    )

    // Camión blanco: caja de carga, cabina y ruedas.
    val x = relleno
    val cy = altoPastilla / 2f
    val blanco = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE }
    lienzo.drawRoundRect(
        RectF(x, cy - 8f * d, x + 13f * d, cy + 4f * d),
        2f * d,
        2f * d,
        blanco,
    )
    val cabina = Path().apply {
        moveTo(x + 13f * d, cy - 4f * d)
        lineTo(x + 18f * d, cy - 4f * d)
        lineTo(x + 23f * d, cy + 1f * d)
        lineTo(x + 23f * d, cy + 4f * d)
        lineTo(x + 13f * d, cy + 4f * d)
        close()
    }
    lienzo.drawPath(cabina, blanco)
    val ventana = Path().apply {
        moveTo(x + 15f * d, cy - 2.5f * d)
        lineTo(x + 17.5f * d, cy - 2.5f * d)
        lineTo(x + 20.5f * d, cy + 0.5f * d)
        lineTo(x + 15f * d, cy + 0.5f * d)
        close()
    }
    lienzo.drawPath(
        ventana,
        Paint(Paint.ANTI_ALIAS_FLAG).apply { color = verde },
    )
    val rueda = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = verdeOscuro }
    lienzo.drawCircle(x + 5f * d, cy + 6f * d, 2.8f * d, rueda)
    lienzo.drawCircle(x + 18f * d, cy + 6f * d, 2.8f * d, rueda)

    // Código del camión.
    val baseTexto = cy - (pinturaTexto.descent() + pinturaTexto.ascent()) / 2f
    lienzo.drawText(texto, relleno + anchoIcono + separacion, baseTexto, pinturaTexto)

    return bitmap
}

/** Círculo azul con una casa blanca: la vivienda del vecino. */
private fun dibujarCasa(contexto: Context): Bitmap {
    val d = contexto.resources.displayMetrics.density
    val azul = Color.rgb(21, 101, 192)
    val diametro = 36f * d
    val altoPunta = 8f * d
    val ancho = ceil(diametro + 4f * d).toInt().coerceAtLeast(1)
    val alto = ceil(diametro + altoPunta + 2f * d).toInt().coerceAtLeast(1)

    val bitmap = Bitmap.createBitmap(ancho, alto, Bitmap.Config.ARGB_8888)
    val lienzo = Canvas(bitmap)
    val centroX = ancho / 2f
    val centroY = diametro / 2f + 1f * d
    val radio = diametro / 2f

    val punta = Path().apply {
        moveTo(centroX - 7f * d, centroY + radio - 4f * d)
        lineTo(centroX + 7f * d, centroY + radio - 4f * d)
        lineTo(centroX, diametro + altoPunta)
        close()
    }
    lienzo.drawPath(punta, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = azul })
    lienzo.drawCircle(
        centroX,
        centroY,
        radio,
        Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE },
    )
    lienzo.drawCircle(
        centroX,
        centroY,
        radio,
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = azul
            style = Paint.Style.STROKE
            strokeWidth = 2.5f * d
        },
    )

    // Casa: techo, cuerpo y puerta.
    val azulRelleno = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = azul }
    val techo = Path().apply {
        moveTo(centroX - 9f * d, centroY - 1f * d)
        lineTo(centroX, centroY - 9f * d)
        lineTo(centroX + 9f * d, centroY - 1f * d)
        lineTo(centroX + 6.5f * d, centroY - 1f * d)
        lineTo(centroX, centroY - 6.5f * d)
        lineTo(centroX - 6.5f * d, centroY - 1f * d)
        close()
    }
    lienzo.drawPath(techo, azulRelleno)
    lienzo.drawRect(
        RectF(centroX - 6f * d, centroY - 1f * d, centroX + 6f * d, centroY + 8f * d),
        azulRelleno,
    )
    lienzo.drawRect(
        RectF(centroX - 2f * d, centroY + 2f * d, centroX + 2f * d, centroY + 8f * d),
        Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE },
    )

    return bitmap
}

/** Círculo ámbar con el número de parada. */
private fun dibujarParada(contexto: Context, texto: String): Bitmap {
    val d = contexto.resources.displayMetrics.density
    val ambar = Color.rgb(249, 168, 37)
    val diametro = 34f * d
    val altoPunta = 8f * d
    val ancho = ceil(diametro + 4f * d).toInt().coerceAtLeast(1)
    val alto = ceil(diametro + altoPunta + 2f * d).toInt().coerceAtLeast(1)

    val bitmap = Bitmap.createBitmap(ancho, alto, Bitmap.Config.ARGB_8888)
    val lienzo = Canvas(bitmap)
    val centroX = ancho / 2f
    val centroY = diametro / 2f + 1f * d
    val radio = diametro / 2f

    val punta = Path().apply {
        moveTo(centroX - 7f * d, centroY + radio - 4f * d)
        lineTo(centroX + 7f * d, centroY + radio - 4f * d)
        lineTo(centroX, diametro + altoPunta)
        close()
    }
    lienzo.drawPath(punta, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ambar })
    lienzo.drawCircle(
        centroX,
        centroY,
        radio,
        Paint(Paint.ANTI_ALIAS_FLAG).apply { color = ambar },
    )
    lienzo.drawCircle(
        centroX,
        centroY,
        radio,
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            style = Paint.Style.STROKE
            strokeWidth = 2.5f * d
        },
    )

    val pinturaTexto = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.rgb(62, 39, 35)
        textSize = if (texto.length <= 2) 14f * d else 11f * d
        typeface = Typeface.DEFAULT_BOLD
        textAlign = Paint.Align.CENTER
    }
    val baseTexto = centroY - (pinturaTexto.descent() + pinturaTexto.ascent()) / 2f
    lienzo.drawText(texto, centroX, baseTexto, pinturaTexto)

    return bitmap
}
