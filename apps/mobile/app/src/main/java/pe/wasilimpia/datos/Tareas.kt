package pe.wasilimpia.datos

import java.time.Duration
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime

/**
 * Lógica pura de tareas del conductor y modelo de configuración.
 *
 * Sin Android ni org.json a propósito: se prueba en JVM (testDebugUnitTest)
 * y la pantalla solo pinta el resultado. Las horas son locales de la
 * operación (America/Lima según la configuración); quien llama pasa
 * [LocalDateTime] ya convertido a esa zona.
 *
 * Contrato del servidor (GET /configuracion, roles admin/planificación):
 * franjas con etiqueta "7:00-9:30", diasServicio 1=lunes..7=domingo y
 * umbrales de alerta/aviso. Ojo: conductor y vecino reciben 403 en ese
 * endpoint hoy, así que la app debe tolerar no tener configuración y usar
 * la etiqueta de franja que ya trae cada asignación.
 */

/** Franja horaria de servicio, tal como la devuelve GET /configuracion. */
data class FranjaHoraria(
    val id: String,
    val nombre: String,
    /** "HH:MM" 24 h; el fin puede ser "24:00". */
    val horaInicio: String,
    val horaFin: String,
    val activa: Boolean,
    /** Etiqueta que traen zonas/turnos/asignaciones, p. ej. "7:00-9:30". */
    val etiqueta: String,
) {
    val inicio: LocalTime? get() = horaDesde(horaInicio)
    /** "24:00" se representa como fin del día (23:59:59.999...). */
    val fin: LocalTime? get() = if (horaFin == "24:00") LocalTime.MAX else horaDesde(horaFin)
}

/** Configuración de la organización: franjas, días y umbrales. */
data class ConfiguracionOrganizacion(
    val organizacionId: String,
    val nombreOrganizacion: String,
    val zonaHoraria: String,
    /** 1=lunes .. 7=domingo. */
    val diasServicio: List<Int>,
    val franjas: List<FranjaHoraria>,
    val avisoCercaniaMinutos: Double,
    val avisoCercaniaRadioM: Double,
    val tiempoQuietoAlertaMin: Double,
    val desvioRutaAlertaM: Double,
    val sinSenalAlertaMin: Double,
    val velocidadMaximaKmh: Double,
    val recordatorioConductorMin: Double,
    val actualizadaEn: String,
) {
    /** Franja activa con esa etiqueta ("7:00-9:30"); null si no calza. */
    fun franjaPorEtiqueta(etiqueta: String): FranjaHoraria? =
        franjas.firstOrNull { it.activa && it.etiqueta == etiqueta.trim() }
}

/** Tarea del conductor: lo mínimo de una asignación para decidir su estado. */
data class TareaConductor(
    val id: String,
    /** Fecha de servicio "yyyy-MM-dd" (puede traer hora ISO; se toman 10). */
    val fecha: String,
    /** Etiqueta de franja, p. ej. "7:00-9:30". */
    val franja: String,
    /** pendiente | confirmada | rechazada */
    val confirmacion: String,
    /** programado | activo | pausado | cerrado; null si aún no hay turno. */
    val estadoTurno: String?,
    val turnoId: String?,
)

enum class EstadoTarea {
    /** Falta más que el recordatorio para que empiece su franja. */
    CUENTA_REGRESIVA,

    /** Falta el recordatorio o menos, o ya está dentro de su franja sin iniciar. */
    TE_TOCA_AHORA,

    /** Turno activo: ya salió a recorrer. */
    EN_RECORRIDO,

    /** Turno pausado en plena ruta. */
    PAUSADA,

    /** Su franja ya terminó y el turno nunca se inició. */
    VENCIDA_SIN_INICIAR,

    RECHAZADA,
    CERRADA,

    /** Fecha u horario no interpretables: no se inventa un estado. */
    SIN_HORARIO,
}

enum class AccionTarea { ACEPTAR, INICIAR, PAUSAR, TERMINAR, NINGUNA }

data class EvaluacionTarea(
    val estado: EstadoTarea,
    /** Minutos hasta el inicio de la franja; 0 si ya empezó, null sin horario. */
    val minutosParaInicio: Long?,
    /** Minutos hasta el fin de la franja; 0 si ya terminó, null sin horario. */
    val minutosParaFin: Long?,
    val dentroDeFranja: Boolean,
    /** Acciones que el conductor puede hacer ya, en orden de uso. */
    val accionesPermitidas: List<AccionTarea>,
) {
    /** La siguiente acción a mostrar como botón principal. */
    val siguienteAccion: AccionTarea get() = accionesPermitidas.firstOrNull() ?: AccionTarea.NINGUNA

    /** "en 2 h 5 min" / "en 45 min" / "ahora"; null si no hay cuenta regresiva. */
    val textoCuentaRegresiva: String?
        get() = minutosParaInicio?.let { minutos ->
            when {
                minutos <= 0L -> "ahora"
                minutos < 60L -> "en $minutos min"
                minutos % 60L == 0L -> "en ${minutos / 60} h"
                else -> "en ${minutos / 60} h ${minutos % 60} min"
            }
        }
}

object Tareas {

    /**
     * Estado de una tarea a la hora [ahora].
     *
     * Bordes: el inicio de franja es inclusivo y el fin exclusivo
     * (a las 9:30 en punto una franja 7:00-9:30 ya venció). "Te toca
     * ahora" empieza [recordatorioMin] minutos antes del inicio, igual
     * que el recordatorio que manda el servidor. Un turno activo o
     * pausado manda sobre el reloj: sigue en recorrido aunque pase su
     * franja. Iniciar solo se permite con asignación confirmada y turno
     * publicado; aceptar, solo si está pendiente.
     */
    fun evaluar(
        tarea: TareaConductor,
        ahora: LocalDateTime,
        recordatorioMin: Long = 60,
        configuracion: ConfiguracionOrganizacion? = null,
    ): EvaluacionTarea {
        val confirmacion = tarea.confirmacion.trim().lowercase()
        val turno = tarea.estadoTurno?.trim()?.lowercase().orEmpty()
        val ventana = ventanaDe(tarea, configuracion)
        val minutosInicio = ventana?.let {
            Duration.between(ahora, it.first).toMinutes().coerceAtLeast(0)
        }
        val minutosFin = ventana?.let {
            Duration.between(ahora, it.second).toMinutes().coerceAtLeast(0)
        }
        val dentro = ventana != null && !ahora.isBefore(ventana.first) && ahora.isBefore(ventana.second)

        fun resultado(estado: EstadoTarea, acciones: List<AccionTarea>) = EvaluacionTarea(
            estado = estado,
            minutosParaInicio = minutosInicio,
            minutosParaFin = minutosFin,
            dentroDeFranja = dentro,
            accionesPermitidas = acciones,
        )

        return when {
            confirmacion == "rechazada" -> resultado(EstadoTarea.RECHAZADA, emptyList())
            turno in setOf("cerrado", "finalizado", "completado", "cancelado") ->
                resultado(EstadoTarea.CERRADA, emptyList())
            turno in setOf("activo", "en_curso", "en curso", "iniciado") ->
                resultado(
                    EstadoTarea.EN_RECORRIDO,
                    listOf(AccionTarea.PAUSAR, AccionTarea.TERMINAR),
                )
            turno == "pausado" -> resultado(
                EstadoTarea.PAUSADA,
                listOf(AccionTarea.INICIAR, AccionTarea.TERMINAR),
            )
            ventana == null -> resultado(
                EstadoTarea.SIN_HORARIO,
                if (confirmacion == "pendiente") listOf(AccionTarea.ACEPTAR) else emptyList(),
            )
            else -> {
                val estado = when {
                    !ahora.isBefore(ventana.second) -> EstadoTarea.VENCIDA_SIN_INICIAR
                    dentro || minutosInicio!! <= recordatorioMin.coerceAtLeast(0) ->
                        EstadoTarea.TE_TOCA_AHORA
                    else -> EstadoTarea.CUENTA_REGRESIVA
                }
                val acciones = when {
                    confirmacion == "pendiente" -> listOf(AccionTarea.ACEPTAR)
                    confirmacion == "confirmada" && !tarea.turnoId.isNullOrBlank() ->
                        listOf(AccionTarea.INICIAR)
                    else -> emptyList()
                }
                resultado(estado, acciones)
            }
        }
    }

    /**
     * Próximas primero: en recorrido/pausada, te toca ahora, cuenta
     * regresiva por inicio más cercano, vencidas, sin horario y al final
     * cerradas/rechazadas. Empates por fecha, franja e id (estable).
     */
    fun ordenarProximas(
        tareas: List<TareaConductor>,
        ahora: LocalDateTime,
        recordatorioMin: Long = 60,
        configuracion: ConfiguracionOrganizacion? = null,
    ): List<TareaConductor> {
        fun prioridad(tarea: TareaConductor): Int =
            when (evaluar(tarea, ahora, recordatorioMin, configuracion).estado) {
                EstadoTarea.EN_RECORRIDO, EstadoTarea.PAUSADA -> 0
                EstadoTarea.TE_TOCA_AHORA -> 1
                EstadoTarea.CUENTA_REGRESIVA -> 2
                EstadoTarea.VENCIDA_SIN_INICIAR -> 3
                EstadoTarea.SIN_HORARIO -> 4
                EstadoTarea.CERRADA, EstadoTarea.RECHAZADA -> 5
            }
        return tareas.sortedWith(
            compareBy<TareaConductor>({ prioridad(it) })
                .thenBy { ventanaDe(it, configuracion)?.first ?: LocalDateTime.MAX }
                .thenBy { it.fecha }
                .thenBy { it.franja }
                .thenBy { it.id },
        )
    }

    /** Inicio/fin absolutos de la tarea; null si fecha u horario no calzan. */
    fun ventanaDe(
        tarea: TareaConductor,
        configuracion: ConfiguracionOrganizacion? = null,
    ): Pair<LocalDateTime, LocalDateTime>? {
        val fecha = runCatching { LocalDate.parse(tarea.fecha.take(10)) }.getOrNull()
            ?: return null
        val franja = configuracion?.franjaPorEtiqueta(tarea.franja)
        val inicio = franja?.inicio ?: horaDesde(tarea.franja.substringBefore('-'))
        val finTexto = franja?.horaFin ?: tarea.franja.substringAfter('-', "")
        val fin = if (finTexto.trim() == "24:00") LocalTime.MAX else horaDesde(finTexto)
        if (inicio == null || fin == null || !fin.isAfter(inicio)) return null
        return fecha.atTime(inicio) to fecha.atTime(fin)
    }
}

/** "7:00" / "07:00" -> LocalTime; null si no es una hora válida del día. */
internal fun horaDesde(texto: String): LocalTime? {
    val partes = texto.trim().split(':')
    if (partes.size != 2) return null
    val hora = partes[0].toIntOrNull() ?: return null
    val minuto = partes[1].toIntOrNull() ?: return null
    if (hora !in 0..23 || minuto !in 0..59) return null
    return LocalTime.of(hora, minuto)
}
