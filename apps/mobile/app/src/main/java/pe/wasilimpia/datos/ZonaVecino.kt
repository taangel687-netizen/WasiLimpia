package pe.wasilimpia.datos

import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Lógica pura de zona del vecino: qué zona atiende un punto (su casa).
 *
 * Sin Android ni org.json a propósito: se prueba en JVM (testDebugUnitTest)
 * y espeja la lógica del servidor (services/api, POST /zonas/resolver) para
 * poder resolver en el celular con las zonas/rutas ya descargadas, o pintar
 * el resultado que devuelve la API con el mismo modelo ([ResolucionZona]).
 *
 * Regla: la zona asignada es la cuya ruta publicada (trazado o paradas, lo
 * que quede más cerca) esté a menor distancia, siempre que entre en el
 * radio de cobertura. Si ninguna entra, el punto queda fuera de cobertura
 * y [ResolucionZona.zonasDisponibles] trae todas las zonas ordenadas por
 * distancia para elegir una a mano. Borradores y archivadas no cuentan;
 * una zona sin ruta publicada va con distanciaM null (elegible manual,
 * nunca asignada sola).
 */

/** Punto del mapa en grados. */
data class Coordenada(val lat: Double, val lng: Double)

/** Zona de servicio tal como la lista GET /zonas. */
data class ZonaDisponible(
    val id: String,
    val nombre: String,
    val slug: String,
    val franja: String,
)

/** Zona con su distancia al punto consultado; null si no tiene ruta publicada. */
data class ZonaConDistancia(
    val zona: ZonaDisponible,
    val distanciaM: Int?,
)

/** Parada de una ruta, para medir distancia y nombrar la más cercana. */
data class ParadaZona(
    val id: String,
    val nombre: String,
    val lat: Double,
    val lng: Double,
)

/** Ruta con lo mínimo para resolver zona: zona dueña, estado, paradas y trazado. */
data class RutaZona(
    val id: String,
    val nombre: String,
    val zonaId: String,
    /** borrador | publicada | archivada; solo publicada atiende vecinos. */
    val estado: String = "publicada",
    val paradas: List<ParadaZona> = emptyList(),
    val trazado: List<Coordenada> = emptyList(),
)

/** Parada más cercana de la ruta ganadora. */
data class ParadaCercana(
    val id: String,
    val nombre: String,
    val distanciaM: Int,
)

/**
 * Resultado de resolver un punto, mismo contrato que POST /zonas/resolver:
 * [zona] va en null si el punto está fuera de cobertura; [distanciaM] es la
 * distancia a la zona más cercana aunque quede fuera (null si ninguna zona
 * tiene ruta publicada).
 */
data class ResolucionZona(
    val dentroCobertura: Boolean,
    val radioM: Double,
    val zona: ZonaDisponible?,
    val rutaId: String?,
    val rutaNombre: String?,
    val distanciaM: Int?,
    val paradaMasCercana: ParadaCercana?,
    val zonasDisponibles: List<ZonaConDistancia>,
)

object ZonaVecino {

    /** Mismo defecto que coberturaZonaRadioM en la configuración del servidor. */
    const val RADIO_POR_DEFECTO_M = 1000.0

    private const val RADIO_TIERRA_KM = 6371.0

    private fun rad(grados: Double) = grados * PI / 180.0

    /** Distancia haversine entre dos puntos, en metros. */
    fun distanciaM(a: Coordenada, b: Coordenada): Double {
        val dLat = rad(b.lat - a.lat)
        val dLng = rad(b.lng - a.lng)
        val h = sin(dLat / 2) * sin(dLat / 2) +
            cos(rad(a.lat)) * cos(rad(b.lat)) * sin(dLng / 2) * sin(dLng / 2)
        return 2 * RADIO_TIERRA_KM * asin(sqrt(h)) * 1000
    }

    /** Proyección local a metros (equirectangular) con origen en [origen]. */
    private fun aMetros(punto: Coordenada, origen: Coordenada): Pair<Double, Double> =
        rad(punto.lng - origen.lng) * RADIO_TIERRA_KM * 1000 * cos(rad(origen.lat)) to
            rad(punto.lat - origen.lat) * RADIO_TIERRA_KM * 1000

    /** Distancia en metros de un punto al segmento a-b (con tope en los extremos). */
    fun distanciaPuntoSegmentoM(punto: Coordenada, a: Coordenada, b: Coordenada): Double {
        val (ax, ay) = aMetros(a, punto)
        val (bx, by) = aMetros(b, punto)
        val dx = bx - ax
        val dy = by - ay
        val largo2 = dx * dx + dy * dy
        val t = if (largo2 == 0.0) 0.0 else max(0.0, min(1.0, (-ax * dx - ay * dy) / largo2))
        return hypot(ax + t * dx, ay + t * dy)
    }

    /**
     * Distancia en metros de un punto a una polilínea (trazado planificado):
     * el mínimo punto-segmento. Un solo punto: distancia a ese punto.
     * Trazado vacío: infinito (no hay ruta contra qué medir).
     */
    fun distanciaATrazadoM(punto: Coordenada, trazado: List<Coordenada>): Double {
        if (trazado.isEmpty()) return Double.POSITIVE_INFINITY
        if (trazado.size == 1) return distanciaM(punto, trazado[0])
        var minima = Double.POSITIVE_INFINITY
        for (i in 1 until trazado.size) {
            minima = min(minima, distanciaPuntoSegmentoM(punto, trazado[i - 1], trazado[i]))
        }
        return minima
    }

    /** Distancia del punto a una ruta: mínimo entre su trazado y sus paradas. */
    fun distanciaARutaM(punto: Coordenada, ruta: RutaZona): Double {
        var minima = distanciaATrazadoM(punto, ruta.trazado)
        for (parada in ruta.paradas) {
            minima = min(minima, distanciaM(punto, Coordenada(parada.lat, parada.lng)))
        }
        return minima
    }

    /** Parada más cercana entre las dadas; null si no hay paradas. */
    fun paradaMasCercana(punto: Coordenada, paradas: List<ParadaZona>): ParadaCercana? =
        paradas
            .map { ParadaCercana(it.id, it.nombre, distanciaM(punto, Coordenada(it.lat, it.lng)).roundToInt()) }
            .minByOrNull { it.distanciaM }

    /**
     * Resuelve la zona de [punto] con las zonas y rutas ya descargadas,
     * igual que el servidor. [radioM] por defecto es [RADIO_POR_DEFECTO_M];
     * si la pantalla conoce la configuración, pasa su coberturaZonaRadioM.
     */
    fun resolver(
        punto: Coordenada,
        zonas: List<ZonaDisponible>,
        rutas: List<RutaZona>,
        radioM: Double = RADIO_POR_DEFECTO_M,
    ): ResolucionZona {
        // Mejor (ruta, distancia) por zona, solo rutas publicadas.
        val mejorPorZona = mutableMapOf<String, Pair<RutaZona, Double>>()
        for (ruta in rutas.filter { it.estado == "publicada" }) {
            val distancia = distanciaARutaM(punto, ruta)
            if (!distancia.isFinite()) continue
            val previa = mejorPorZona[ruta.zonaId]
            if (previa == null || distancia < previa.second) {
                mejorPorZona[ruta.zonaId] = ruta to distancia
            }
        }

        val disponibles = zonas
            .map { zona ->
                ZonaConDistancia(zona, mejorPorZona[zona.id]?.second?.roundToInt())
            }
            .sortedBy { it.distanciaM ?: Int.MAX_VALUE }

        val ganadora = disponibles.firstOrNull { it.distanciaM != null }
        val dentro = ganadora != null && ganadora.distanciaM!! <= radioM
        val mejor = ganadora?.let { mejorPorZona[it.zona.id] }

        return ResolucionZona(
            dentroCobertura = dentro,
            radioM = radioM,
            zona = if (dentro) ganadora?.zona else null,
            rutaId = mejor?.first?.id,
            rutaNombre = mejor?.first?.nombre,
            distanciaM = ganadora?.distanciaM,
            paradaMasCercana = mejor?.let { paradaMasCercana(punto, it.first.paradas) },
            zonasDisponibles = disponibles,
        )
    }
}
