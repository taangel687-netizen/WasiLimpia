package pe.wasilimpia.datos

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Tests JVM de la lógica pura de zona del vecino y del parseo de
 * POST /zonas/resolver. Sin Android: ZonaVecino.kt no lo usa y org.json
 * real viene como testImplementation. Mismos casos que el backend
 * (services/api/test/zona-vecino.test.js) para que no se desalineen.
 */
class ZonaVecinoTest {

    // Casa vecina demo / Zona Mercado, Huancayo (seed del servidor).
    private val mercado = Coordenada(-12.0651, -75.2049)

    // Lima: lejos de toda ruta de Huancayo.
    private val fuera = Coordenada(-12.0464, -77.0428)

    private val zonas = listOf(
        ZonaDisponible("zona-mercado", "Zona Mercado", "mercado", "9:00-11:30"),
        ZonaDisponible("zona-centro-este", "Centro-Este", "centro-este", "7:00-9:30"),
    )

    private val rutas = listOf(
        RutaZona(
            id = "ruta-mercado-v1", nombre = "Ruta Mercado", zonaId = "zona-mercado",
            paradas = listOf(
                ParadaZona("par-1", "Mercado Central", -12.0712, -75.2115),
                ParadaZona("par-3", "Casa vecina demo", -12.0651, -75.2049),
            ),
            trazado = listOf(
                Coordenada(-12.0712, -75.2115),
                Coordenada(-12.0651, -75.2049),
                Coordenada(-12.0623, -75.2018),
            ),
        ),
        RutaZona(
            id = "ruta-centro-este-v1", nombre = "Ruta Centro-Este", zonaId = "zona-centro-este",
            paradas = listOf(ParadaZona("par-ce-3", "Parque Constitución", -12.0652, -75.1942)),
            trazado = listOf(Coordenada(-12.0705, -75.1995), Coordenada(-12.0626, -75.1916)),
        ),
    )

    @Test
    fun `punto sobre la Ruta Mercado asigna Zona Mercado a 0 m`() {
        val r = ZonaVecino.resolver(mercado, zonas, rutas)
        assertTrue(r.dentroCobertura)
        assertEquals("zona-mercado", r.zona?.id)
        assertEquals("ruta-mercado-v1", r.rutaId)
        assertEquals(0, r.distanciaM)
        assertEquals("Casa vecina demo", r.paradaMasCercana?.nombre)
        assertEquals(0, r.paradaMasCercana?.distanciaM)
        assertEquals("zona-mercado", r.zonasDisponibles.first().zona.id)
    }

    @Test
    fun `fuera de cobertura no asigna y lista zonas para elegir manual`() {
        val r = ZonaVecino.resolver(fuera, zonas, rutas)
        assertFalse(r.dentroCobertura)
        assertNull(r.zona)
        assertTrue((r.distanciaM ?: 0) > 100_000)
        assertEquals(2, r.zonasDisponibles.size)
        assertTrue(r.zonasDisponibles.all { (it.distanciaM ?: 0) > 1000 })
    }

    @Test
    fun `radio chico excluye y radio grande incluye el mismo punto`() {
        // ~300 m al norte de la casa demo: cerca de la ruta, pero no encima.
        val cerca = Coordenada(mercado.lat + 0.0027, mercado.lng)
        val conRadioChico = ZonaVecino.resolver(cerca, zonas, rutas, radioM = 50.0)
        assertFalse(conRadioChico.dentroCobertura)
        assertTrue((conRadioChico.distanciaM ?: 0) in 51..399)
        val conRadioGrande = ZonaVecino.resolver(cerca, zonas, rutas, radioM = 1000.0)
        assertTrue(conRadioGrande.dentroCobertura)
        assertEquals("zona-mercado", conRadioGrande.zona?.id)
    }

    @Test
    fun `borradores no asignan y zona sin ruta publicada va con distancia null`() {
        val zonas2 = listOf(
            ZonaDisponible("z-borrador", "Borrador", "b", "7:00-9:30"),
            ZonaDisponible("z-sin-ruta", "Sin ruta", "s", "7:00-9:30"),
        )
        val rutas2 = listOf(
            RutaZona(
                id = "r1", nombre = "R", zonaId = "z-borrador", estado = "borrador",
                paradas = listOf(ParadaZona("p1", "P", mercado.lat, mercado.lng)),
                trazado = listOf(mercado),
            ),
        )
        val r = ZonaVecino.resolver(mercado, zonas2, rutas2)
        assertFalse(r.dentroCobertura)
        assertNull(r.zona)
        assertNull(r.distanciaM)
        assertEquals(listOf(null, null), r.zonasDisponibles.map { it.distanciaM })
    }

    @Test
    fun `distancia a trazado vacio es infinita y a un punto es la haversine`() {
        assertEquals(
            Double.POSITIVE_INFINITY,
            ZonaVecino.distanciaATrazadoM(mercado, emptyList()),
            0.0,
        )
        assertEquals(0.0, ZonaVecino.distanciaATrazadoM(mercado, listOf(mercado)), 0.001)
        // Casa demo a Jr. Cusco: entre 400 y 700 m (mismo rango que el backend).
        val d = ZonaVecino.distanciaM(Coordenada(-12.0684, -75.2081), mercado)
        assertTrue(d in 400.0..700.0)
    }

    @Test
    fun `parseo de la respuesta de resolver, dentro y fuera de cobertura`() {
        val dentro = ApiCliente.resolucionZonaDesde(
            JSONObject(
                """
                {"dentroCobertura":true,"radioM":1000,
                 "zona":{"id":"zona-mercado","nombre":"Zona Mercado","slug":"mercado","franja":"9:00-11:30"},
                 "rutaId":"ruta-mercado-v1","rutaNombre":"Ruta Mercado","distanciaM":0,
                 "paradaMasCercana":{"id":"par-3","nombre":"Casa vecina demo","distanciaM":0},
                 "zonasDisponibles":[
                   {"id":"zona-mercado","nombre":"Zona Mercado","slug":"mercado","franja":"9:00-11:30","distanciaM":0},
                   {"id":"z-sin-ruta","nombre":"Sin ruta","slug":"s","franja":"7:00-9:30","distanciaM":null}]}
                """.trimIndent(),
            ),
        )
        assertTrue(dentro.dentroCobertura)
        assertEquals("zona-mercado", dentro.zona?.id)
        assertEquals(0, dentro.distanciaM)
        assertEquals("Casa vecina demo", dentro.paradaMasCercana?.nombre)
        assertNull(dentro.zonasDisponibles[1].distanciaM)

        val fueraJson = ApiCliente.resolucionZonaDesde(
            JSONObject(
                """{"dentroCobertura":false,"radioM":1000,"zona":null,"rutaId":"ruta-mercado-v1",
                    "rutaNombre":"Ruta Mercado","distanciaM":190000,"paradaMasCercana":null,
                    "zonasDisponibles":[]}""",
            ),
        )
        assertFalse(fueraJson.dentroCobertura)
        assertNull(fueraJson.zona)
        assertEquals(190000, fueraJson.distanciaM)
        assertNull(fueraJson.paradaMasCercana)
    }
}
