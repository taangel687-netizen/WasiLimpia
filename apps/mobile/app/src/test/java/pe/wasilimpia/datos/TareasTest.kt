package pe.wasilimpia.datos

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime

/**
 * Tests JVM de la lógica pura de tareas y del parseo de configuración.
 * Sin Android: Tareas.kt no lo usa y org.json real viene como testImplementation.
 */
class TareasTest {

    private fun tarea(
        id: String = "t1",
        fecha: String = "2026-12-31",
        franja: String = "7:00-9:30",
        confirmacion: String = "confirmada",
        estadoTurno: String? = "programado",
        turnoId: String? = "turno-1",
    ) = TareaConductor(id, fecha, franja, confirmacion, estadoTurno, turnoId)

    private fun ahora(hora: Int, minuto: Int, dia: Int = 31) =
        LocalDateTime.of(2026, 12, dia, hora, minuto)

    // --- Cuenta regresiva y "te toca ahora" ---

    @Test
    fun `cuenta regresiva cuando falta mas que el recordatorio`() {
        val e = Tareas.evaluar(tarea(), ahora(5, 0))
        assertEquals(EstadoTarea.CUENTA_REGRESIVA, e.estado)
        assertEquals(120L, e.minutosParaInicio)
        assertEquals("en 2 h", e.textoCuentaRegresiva)
        assertFalse(e.dentroDeFranja)
    }

    @Test
    fun `te toca ahora justo al entrar el recordatorio`() {
        // Faltan exactamente 60 min: borde inclusivo.
        val e = Tareas.evaluar(tarea(), ahora(6, 0))
        assertEquals(EstadoTarea.TE_TOCA_AHORA, e.estado)
        assertEquals(60L, e.minutosParaInicio)
        // Un minuto antes todavía es cuenta regresiva.
        assertEquals(
            EstadoTarea.CUENTA_REGRESIVA,
            Tareas.evaluar(tarea(), ahora(5, 59)).estado,
        )
    }

    @Test
    fun `recordatorio configurable cambia el borde`() {
        val e = Tareas.evaluar(tarea(), ahora(6, 30), recordatorioMin = 15)
        assertEquals(EstadoTarea.CUENTA_REGRESIVA, e.estado)
        assertEquals(30L, e.minutosParaInicio)
        assertEquals("en 30 min", e.textoCuentaRegresiva)
    }

    @Test
    fun `texto de cuenta regresiva con horas y minutos`() {
        val e = Tareas.evaluar(tarea(), ahora(4, 55))
        assertEquals(125L, e.minutosParaInicio)
        assertEquals("en 2 h 5 min", e.textoCuentaRegresiva)
    }

    // --- Bordes de franja ---

    @Test
    fun `inicio de franja inclusivo`() {
        val e = Tareas.evaluar(tarea(), ahora(7, 0))
        assertEquals(EstadoTarea.TE_TOCA_AHORA, e.estado)
        assertTrue(e.dentroDeFranja)
        assertEquals(0L, e.minutosParaInicio)
        assertEquals(150L, e.minutosParaFin)
        assertEquals("ahora", e.textoCuentaRegresiva)
    }

    @Test
    fun `fin de franja exclusivo y vencida sin iniciar`() {
        val dentro = Tareas.evaluar(tarea(), ahora(9, 29))
        assertEquals(EstadoTarea.TE_TOCA_AHORA, dentro.estado)
        assertTrue(dentro.dentroDeFranja)
        val vencida = Tareas.evaluar(tarea(), ahora(9, 30))
        assertEquals(EstadoTarea.VENCIDA_SIN_INICIAR, vencida.estado)
        assertFalse(vencida.dentroDeFranja)
        assertEquals(0L, vencida.minutosParaFin)
    }

    @Test
    fun `franja de manana vista la noche anterior`() {
        val e = Tareas.evaluar(tarea(fecha = "2027-01-01"), ahora(22, 0))
        assertEquals(EstadoTarea.CUENTA_REGRESIVA, e.estado)
        assertEquals(540L, e.minutosParaInicio)
    }

    @Test
    fun `horario invalido no inventa estado`() {
        for (franja in listOf("", "sin hora", "25:00-26:00", "9:30-7:00", "7:00")) {
            assertEquals(
                franja,
                EstadoTarea.SIN_HORARIO,
                Tareas.evaluar(tarea(franja = franja), ahora(6, 0)).estado,
            )
        }
        val e = Tareas.evaluar(tarea(fecha = "no-es-fecha"), ahora(6, 0))
        assertEquals(EstadoTarea.SIN_HORARIO, e.estado)
        assertNull(e.minutosParaInicio)
        assertNull(e.textoCuentaRegresiva)
    }

    // --- En recorrido / pausada mandan sobre el reloj ---

    @Test
    fun `en recorrido aunque ya paso su franja`() {
        val e = Tareas.evaluar(tarea(estadoTurno = "activo"), ahora(12, 0))
        assertEquals(EstadoTarea.EN_RECORRIDO, e.estado)
        assertEquals(
            listOf(AccionTarea.PAUSAR, AccionTarea.TERMINAR),
            e.accionesPermitidas,
        )
        assertEquals(AccionTarea.PAUSAR, e.siguienteAccion)
    }

    @Test
    fun `pausada permite reanudar o terminar`() {
        val e = Tareas.evaluar(tarea(estadoTurno = "pausado"), ahora(8, 0))
        assertEquals(EstadoTarea.PAUSADA, e.estado)
        assertEquals(
            listOf(AccionTarea.INICIAR, AccionTarea.TERMINAR),
            e.accionesPermitidas,
        )
    }

    // --- Siguiente acción permitida ---

    @Test
    fun `pendiente solo puede aceptar`() {
        val e = Tareas.evaluar(tarea(confirmacion = "pendiente"), ahora(7, 30))
        assertEquals(EstadoTarea.TE_TOCA_AHORA, e.estado)
        assertEquals(listOf(AccionTarea.ACEPTAR), e.accionesPermitidas)
        assertEquals(AccionTarea.ACEPTAR, e.siguienteAccion)
    }

    @Test
    fun `confirmada con turno puede iniciar`() {
        val e = Tareas.evaluar(tarea(), ahora(6, 30))
        assertEquals(listOf(AccionTarea.INICIAR), e.accionesPermitidas)
    }

    @Test
    fun `confirmada sin turno publicado no puede iniciar todavia`() {
        val e = Tareas.evaluar(tarea(turnoId = null, estadoTurno = null), ahora(7, 30))
        assertEquals(EstadoTarea.TE_TOCA_AHORA, e.estado)
        assertEquals(AccionTarea.NINGUNA, e.siguienteAccion)
    }

    @Test
    fun `rechazada y cerrada no permiten acciones`() {
        val rechazada = Tareas.evaluar(tarea(confirmacion = "rechazada"), ahora(7, 30))
        assertEquals(EstadoTarea.RECHAZADA, rechazada.estado)
        assertEquals(AccionTarea.NINGUNA, rechazada.siguienteAccion)
        val cerrada = Tareas.evaluar(tarea(estadoTurno = "cerrado"), ahora(7, 30))
        assertEquals(EstadoTarea.CERRADA, cerrada.estado)
        assertTrue(cerrada.accionesPermitidas.isEmpty())
    }

    // --- Orden de próximas ---

    @Test
    fun `orden proximas recorrido toca cuenta vencida cerrada`() {
        val tareas = listOf(
            tarea(id = "cerrada", estadoTurno = "cerrado"),
            tarea(id = "cuenta", franja = "14:00-16:30"),
            tarea(id = "vencida", franja = "7:00-9:30"),
            tarea(id = "toca", franja = "11:30-14:00"),
            tarea(id = "recorrido", estadoTurno = "activo", franja = "9:00-11:30"),
            tarea(id = "cuenta-antes", franja = "12:00-13:00", confirmacion = "pendiente"),
        )
        // 11:00: recorrido activo; toca (11:30, dentro del recordatorio);
        // cuenta-antes (12:00, faltan 60 = recordatorio -> te toca, va
        // antes que la de las 14:00 por inicio); cuenta; vencida; cerrada.
        val orden = Tareas.ordenarProximas(tareas, ahora(11, 0)).map { it.id }
        assertEquals(
            listOf("recorrido", "toca", "cuenta-antes", "cuenta", "vencida", "cerrada"),
            orden,
        )
    }

    @Test
    fun `orden estable ante empates por id`() {
        val tareas = listOf(tarea(id = "b"), tarea(id = "a"))
        assertEquals(
            listOf("a", "b"),
            Tareas.ordenarProximas(tareas, ahora(5, 0)).map { it.id },
        )
    }

    // --- Parseo de configuración ---

    @Test
    fun `parsea configuracion completa del servidor`() {
        val json = JSONObject(
            """
            {"organizacionId":"org-demo","nombreOrganizacion":"Organización demo",
             "zonaHoraria":"America/Lima","diasServicio":[1,2,3,4,5,6],
             "franjas":[
               {"id":"franja-1","nombre":"Mañana temprano","horaInicio":"07:00",
                "horaFin":"09:30","activa":true,"etiqueta":"7:00-9:30"},
               {"id":"franja-x","nombre":"Rota","activa":true}],
             "avisoCercaniaMinutos":5,"avisoCercaniaRadioM":500,
             "tiempoQuietoAlertaMin":15,"desvioRutaAlertaM":150,
             "sinSenalAlertaMin":10,"velocidadMaximaKmh":60,
             "recordatorioConductorMin":45,"actualizadaEn":"2026-12-30T00:00:00Z"}
            """.trimIndent(),
        )
        val config = ApiCliente.configuracionDesde(json)
        assertEquals("org-demo", config.organizacionId)
        assertEquals(listOf(1, 2, 3, 4, 5, 6), config.diasServicio)
        // La franja sin horas se descarta, no tumba el parseo.
        assertEquals(1, config.franjas.size)
        assertEquals("7:00-9:30", config.franjas[0].etiqueta)
        assertEquals(150.0, config.desvioRutaAlertaM, 0.0)
        assertEquals(10.0, config.sinSenalAlertaMin, 0.0)
        assertEquals(45.0, config.recordatorioConductorMin, 0.0)
        assertEquals("franja-1", config.franjaPorEtiqueta("7:00-9:30")?.id)
        assertNull(config.franjaPorEtiqueta("14:00-16:30"))
    }

    @Test
    fun `configuracion vacia cae en valores por defecto`() {
        val config = ApiCliente.configuracionDesde(JSONObject("{}"))
        assertEquals("America/Lima", config.zonaHoraria)
        assertTrue(config.franjas.isEmpty())
        assertEquals(150.0, config.desvioRutaAlertaM, 0.0)
        assertEquals(60.0, config.recordatorioConductorMin, 0.0)
    }

    @Test
    fun `la franja de configuracion manda sobre la etiqueta`() {
        val config = ApiCliente.configuracionDesde(
            JSONObject(
                """{"franjas":[{"id":"f1","nombre":"Mañana","horaInicio":"08:00",
                   "horaFin":"10:00","activa":true,"etiqueta":"7:00-9:30"}]}""",
            ),
        )
        // Etiqueta dice 7:00 pero la configuración vigente dice 8:00.
        val e = Tareas.evaluar(tarea(), ahora(7, 30), configuracion = config)
        assertEquals(30L, e.minutosParaInicio)
        assertFalse(e.dentroDeFranja)
    }
}
