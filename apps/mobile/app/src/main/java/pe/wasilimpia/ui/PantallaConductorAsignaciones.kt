package pe.wasilimpia.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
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
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import pe.wasilimpia.datos.ApiCliente
import pe.wasilimpia.datos.SesionLocal
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * Conductor como TAREAS, en una sola columna que se desplaza:
 *
 *  1) Tarjeta grande «Mi turno de hoy»: ruta, zona, franja con la hora
 *     exacta, vehículo, paradas, estado y cuenta regresiva en grande
 *     («Te toca en 2 h 15 min» / «Te toca ahora» / «En recorrido»).
 *     Botones grandes en orden, un paso a la vez:
 *     Aceptar tarea → Iniciar recorrido → Pausar/Reanudar → Terminar.
 *     Al iniciar, el mapa (260dp, dentro de la tarjeta) y los controles
 *     de GPS aparecen DEBAJO, sin solapar nada. Incidencia en 2 toques.
 *  2) Próximas tareas por día y hora, debajo.
 *  3) Avisos al final.
 *
 * El ingreso y el servidor viven fuera de esta pantalla: se asume la
 * sesión de conductor ya iniciada y, si no hay sesión, se dice claro.
 * La lista se refresca sola cada minuto y la cuenta regresiva cada
 * 20 segundos.
 */
@Composable
fun PantallaMisAsignaciones(alCambiarSesion: (() -> Unit)? = null) {
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()

    var usuario by remember { mutableStateOf<ApiCliente.UsuarioSesion?>(null) }
    var sesionRevisada by remember { mutableStateOf(false) }
    var asignaciones by remember { mutableStateOf<List<ApiCliente.AsignacionConductor>?>(null) }
    var notificaciones by remember { mutableStateOf<List<ApiCliente.Notificacion>>(emptyList()) }
    var cargando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var mensaje by remember { mutableStateOf<String?>(null) }
    var accionEnCurso by remember { mutableStateOf<String?>(null) }
    var ahoraMs by remember { mutableStateOf(System.currentTimeMillis()) }
    // Recién iniciado desde la tarea: el GPS arranca solo al abrir controles.
    var gpsAutomaticoId by remember { mutableStateOf<String?>(null) }

    // Lo que el conductor ya hizo en esta pantalla manda sobre la lista
    // mientras el sistema termina de actualizarse (aceptar, pausar…).
    val confirmacionLocal = remember { mutableStateMapOf<String, String>() }
    val estadoTurnoLocal = remember { mutableStateMapOf<String, String>() }

    fun confirmacionDe(a: ApiCliente.AsignacionConductor): String =
        confirmacionLocal[a.asignacionId] ?: a.confirmacionConductor

    fun estadoTurnoDe(a: ApiCliente.AsignacionConductor): String =
        (estadoTurnoLocal[a.asignacionId] ?: a.estadoTurno).orEmpty().lowercase()

    fun revisarSesion() {
        usuario = SesionLocal.restaurar(contexto)
        sesionRevisada = true
        alCambiarSesion?.invoke()
    }

    suspend fun cargar(silencioso: Boolean = false) {
        val actual = usuario ?: return
        if (actual.rol.isNotBlank() && actual.rol != "conductor") return
        if (!silencioso) cargando = true
        try {
            asignaciones = ApiCliente.misAsignaciones()
            error = null
            // Los avisos no bloquean las tareas si fallan.
            notificaciones = runCatching { ApiCliente.notificaciones() }
                .getOrDefault(notificaciones)
        } catch (e: ApiCliente.ErrorApi) {
            if (e.codigoHttp == 401) {
                SesionLocal.borrar(contexto)
                usuario = null
                asignaciones = null
                error = mensajeSimple(e, "Tu sesión venció. Ingresa de nuevo.")
                alCambiarSesion?.invoke()
            } else if (!silencioso) {
                error = mensajeSimple(e, "Algo salió mal. Reintenta.")
            }
        } catch (e: Exception) {
            if (!silencioso) {
                error = "Algo salió mal al buscar tus tareas. Reintenta."
            }
        } finally {
            cargando = false
        }
    }

    fun ejecutar(
        clave: String,
        bloque: suspend () -> Unit,
        despues: () -> Unit = {},
    ) {
        alcance.launch {
            accionEnCurso = clave
            error = null
            mensaje = null
            try {
                bloque()
                despues()
                cargar(silencioso = true)
            } catch (e: Exception) {
                error = mensajeSimple(
                    e, "Algo salió mal. Revisa tu conexión y reintenta.",
                )
            } finally {
                accionEnCurso = null
            }
        }
    }

    LaunchedEffect(Unit) { revisarSesion() }
    LaunchedEffect(usuario?.correo) {
        if (usuario == null) return@LaunchedEffect
        cargar()
        while (true) {
            delay(60_000)
            cargar(silencioso = true)
        }
    }
    // Cuenta regresiva viva sin recargar la lista.
    LaunchedEffect(Unit) {
        while (true) {
            delay(20_000)
            ahoraMs = System.currentTimeMillis()
        }
    }

    if (!sesionRevisada) {
        Box(
            Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background),
            contentAlignment = Alignment.Center,
        ) {
            CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
        }
        return
    }

    val actual = usuario
    if (actual == null) {
        SinSesionUi(
            subtitulo = "Conductor · Próximas",
            detalle = "Ingresa con tu cuenta de conductor en la pantalla " +
                "de ingreso para ver tu tarea de hoy, aceptarla e iniciar " +
                "tu recorrido.",
            error = error,
            alRevisarSesion = { revisarSesion() },
        )
        return
    }

    if (actual.rol.isNotBlank() && actual.rol != "conductor") {
        RolEquivocadoUi(
            subtitulo = "Conductor · Próximas",
            mensaje = "Estás ingresado como ${actual.rol}. Esta pantalla " +
                "es del conductor: cierra sesión e ingresa con una cuenta " +
                "de conductor para ver tu tarea de hoy.",
            alCerrarSesion = {
                SesionLocal.borrar(contexto)
                usuario = null
                alCambiarSesion?.invoke()
            },
        )
        return
    }

    val lista = asignaciones
    val hoy = fechaHoy()

    // Tarea principal: la que está en recorrido o la próxima por tocar.
    val principal = lista?.let { tareas ->
        val vivas = tareas.filter {
            confirmacionDe(it) != "rechazada" &&
                estadoTurnoDe(it) !in setOf("cerrado", "finalizado", "completado", "cancelado")
        }
        vivas.firstOrNull { estadoTurnoDe(it) in setOf("activo", "en_curso", "en curso", "iniciado", "pausado") }
            ?: vivas.filter { it.fecha.take(10) >= hoy }
                .minWithOrNull(compareBy({ it.fecha.take(10) }, { minutosInicio(it.franja) }))
    }
    val proximas = lista.orEmpty()
        .filter { it.asignacionId != principal?.asignacionId && it.fecha.take(10) >= hoy }
        .sortedWith(compareBy({ it.fecha.take(10) }, { minutosInicio(it.franja) }))
    val anteriores = lista.orEmpty()
        .filter { it.asignacionId != principal?.asignacionId && it.fecha.take(10) < hoy }
        .sortedWith(
            compareByDescending<ApiCliente.AsignacionConductor> { it.fecha.take(10) }
                .thenBy { minutosInicio(it.franja) },
        )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        EncabezadoMarca("Conductor · Próximas")
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                actual.nombre.ifBlank { actual.correo },
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.weight(1f),
            )
            TextButton(onClick = {
                SesionLocal.borrar(contexto)
                usuario = null
                asignaciones = null
                notificaciones = emptyList()
                error = null
                mensaje = null
                alCambiarSesion?.invoke()
            }) {
                Text(
                    "Cerrar sesión", color = MaterialTheme.colorScheme.tertiary,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }

        error?.let { texto ->
            TarjetaErrorUi(texto) { alcance.launch { cargar() } }
        }
        mensaje?.let { TarjetaMensajeUi(it) }

        when {
            cargando && lista == null -> CargandoUi("Buscando tu tarea de hoy…")
            lista != null -> {
                if (principal != null) {
                    TarjetaTurnoDeHoy(
                        asignacion = principal,
                        confirmacion = confirmacionDe(principal),
                        estadoTurno = estadoTurnoDe(principal),
                        ahoraMs = ahoraMs,
                        accionEnCurso = accionEnCurso,
                        gpsAutomatico = gpsAutomaticoId == principal.asignacionId,
                        alAceptar = {
                            ejecutar("aceptar-${principal.asignacionId}", {
                                ApiCliente.confirmarAsignacion(principal.asignacionId)
                            }) {
                                confirmacionLocal[principal.asignacionId] = "confirmada"
                                mensaje = "Tarea aceptada. Cuando sea tu hora, " +
                                    "toca «Iniciar recorrido»."
                            }
                        },
                        alRechazar = {
                            ejecutar("rechazar-${principal.asignacionId}", {
                                ApiCliente.rechazarAsignacion(principal.asignacionId)
                            }) {
                                confirmacionLocal[principal.asignacionId] = "rechazada"
                                mensaje = "Avisaste que no puedes hacer esta tarea."
                            }
                        },
                        alIniciar = {
                            val turnoId = principal.turnoId
                            if (turnoId != null) {
                                ejecutar("iniciar-${principal.asignacionId}", {
                                    ApiCliente.iniciarTurno(turnoId)
                                }) {
                                    estadoTurnoLocal[principal.asignacionId] = "activo"
                                    gpsAutomaticoId = principal.asignacionId
                                    mensaje = "Recorrido iniciado. Comparte tu " +
                                        "ubicación para que los vecinos te vean."
                                }
                            }
                        },
                        alCambiarEstadoTurno = { nuevo ->
                            estadoTurnoLocal[principal.asignacionId] = nuevo
                            if (nuevo == "cerrado") {
                                mensaje = "Recorrido terminado. ¡Buen trabajo!"
                            }
                        },
                        alResultadoIncidencia = { nuevoMensaje, nuevoError ->
                            mensaje = nuevoMensaje
                            error = nuevoError
                        },
                    )
                } else {
                    Tarjeta {
                        Text(
                            "Hoy no tienes turno",
                            style = MaterialTheme.typography.titleLarge,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        Text(
                            "Cuando planificación te asigne una ruta, tu " +
                                "tarea aparecerá aquí con su hora exacta. " +
                                "Esta pantalla se actualiza sola cada minuto.",
                            style = MaterialTheme.typography.bodyLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }

                if (proximas.isNotEmpty()) {
                    Text(
                        "Próximas tareas",
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                    var diaAnterior: String? = null
                    proximas.forEach { tarea ->
                        val dia = tarea.fecha.take(10)
                        if (dia != diaAnterior) {
                            diaAnterior = dia
                            Text(
                                etiquetaDia(dia),
                                style = MaterialTheme.typography.bodyLarge,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }
                        TarjetaTareaProxima(
                            asignacion = tarea,
                            confirmacion = confirmacionDe(tarea),
                            estadoTurno = estadoTurnoDe(tarea),
                            accionEnCurso = accionEnCurso,
                            alAceptar = {
                                ejecutar("aceptar-${tarea.asignacionId}", {
                                    ApiCliente.confirmarAsignacion(tarea.asignacionId)
                                }) {
                                    confirmacionLocal[tarea.asignacionId] = "confirmada"
                                    mensaje = "Tarea aceptada para el " +
                                        "${fechaLegible(tarea.fecha)}."
                                }
                            },
                            alRechazar = {
                                ejecutar("rechazar-${tarea.asignacionId}", {
                                    ApiCliente.rechazarAsignacion(tarea.asignacionId)
                                }) {
                                    confirmacionLocal[tarea.asignacionId] = "rechazada"
                                    mensaje = "Avisaste que no puedes hacer esa tarea."
                                }
                            },
                        )
                    }
                }

                if (anteriores.isNotEmpty()) {
                    Text(
                        "Tareas anteriores",
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                    anteriores.forEach { tarea ->
                        Tarjeta {
                            Text(
                                tarea.rutaNombre,
                                style = MaterialTheme.typography.bodyLarge,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.onSurface,
                            )
                            Text(
                                listOf(
                                    fechaLegible(tarea.fecha), tarea.franja,
                                    tarea.zonaNombre, tarea.vehiculoCodigo,
                                ).filter { it.isNotBlank() }.joinToString(" · "),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            ChipEstadoTarea(confirmacionDe(tarea), estadoTurnoDe(tarea))
                        }
                    }
                }

                BotonSecundario(
                    if (cargando) "Actualizando…" else "Actualizar mis tareas",
                    habilitado = !cargando,
                ) { alcance.launch { cargar() } }
                Text(
                    "Se actualiza solo cada minuto.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        if (notificaciones.isNotEmpty()) {
            Text(
                "Avisos",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onBackground,
            )
            notificaciones.forEach { aviso -> TarjetaAvisoConductor(aviso) }
        }
    }
}

/** Chip de estado de la tarea, en palabras del conductor. */
@Composable
private fun ChipEstadoTarea(confirmacion: String, estadoTurno: String) {
    when {
        estadoTurno in setOf("activo", "en_curso", "en curso", "iniciado") ->
            ChipEnVivo("EN RECORRIDO")
        estadoTurno == "pausado" ->
            ChipEnVivo("EN PAUSA", MaterialTheme.colorScheme.tertiary)
        estadoTurno in setOf("cerrado", "finalizado", "completado") ->
            ChipEnVivo("TERMINADA", MaterialTheme.colorScheme.primary)
        estadoTurno == "cancelado" ->
            ChipEnVivo("CANCELADA", MaterialTheme.colorScheme.error)
        confirmacion == "confirmada" ->
            ChipEnVivo("ACEPTADA", MaterialTheme.colorScheme.primary)
        confirmacion == "rechazada" ->
            ChipEnVivo("NO PUEDES HACERLA", MaterialTheme.colorScheme.error)
        else -> ChipEnVivo("POR ACEPTAR", MaterialTheme.colorScheme.tertiary)
    }
}

/**
 * Tarjeta grande «Mi turno de hoy»: cuenta regresiva en grande, datos
 * de la tarea y el paso que toca ahora, un botón grande a la vez.
 */
@Composable
private fun TarjetaTurnoDeHoy(
    asignacion: ApiCliente.AsignacionConductor,
    confirmacion: String,
    estadoTurno: String,
    ahoraMs: Long,
    accionEnCurso: String?,
    gpsAutomatico: Boolean,
    alAceptar: () -> Unit,
    alRechazar: () -> Unit,
    alIniciar: () -> Unit,
    alCambiarEstadoTurno: (String) -> Unit,
    alResultadoIncidencia: (String?, String?) -> Unit,
) {
    val enRecorrido = estadoTurno in
        setOf("activo", "en_curso", "en curso", "iniciado", "pausado")
    val terminado = estadoTurno in setOf("cerrado", "finalizado", "completado")
    val ocupado = accionEnCurso != null
    var confirmarRechazo by remember { mutableStateOf(false) }

    Tarjeta(borde = MaterialTheme.colorScheme.primary) {
        Text(
            if (asignacion.fecha.take(10) == fechaHoy()) {
                "MI TURNO DE HOY"
            } else {
                "TU PRÓXIMO TURNO"
            },
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Text(
            textoCuentaRegresiva(asignacion, estadoTurno, ahoraMs),
            style = MaterialTheme.typography.headlineMedium,
            color = MaterialTheme.colorScheme.primary,
        )
        ChipEstadoTarea(confirmacion, estadoTurno)

        Text(
            asignacion.rutaNombre,
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onSurface,
        )
        if (asignacion.zonaNombre.isNotBlank()) {
            FilaDato("Zona", asignacion.zonaNombre)
        }
        FilaDato(
            "Cuándo",
            listOf(fechaLegible(asignacion.fecha), asignacion.franja)
                .filter { it.isNotBlank() }.joinToString(" · "),
        )
        if (asignacion.vehiculoCodigo.isNotBlank()) {
            FilaDato("Vehículo", asignacion.vehiculoCodigo)
        }

        if (asignacion.paradas.isNotEmpty()) {
            Text(
                "PARADAS (${asignacion.paradas.size})",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            asignacion.paradas.forEach { parada ->
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Box(
                        modifier = Modifier.size(26.dp).clip(CircleShape)
                            .background(MaterialTheme.colorScheme.surfaceVariant),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            "${parada.orden}",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                    Text(
                        parada.nombre,
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }

        // El paso que toca ahora, en orden. Un solo botón principal.
        when {
            terminado -> Text(
                "Recorrido terminado. ¡Buen trabajo!",
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.primary,
            )
            enRecorrido && asignacion.turnoId != null -> {
                Text(
                    "Paso 3 de 4 · Estás en recorrido. Pausa si lo " +
                        "necesitas y termina al llegar a tu última parada.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                ControlesRecorrido(
                    // La rama ya garantiza turnoId no nulo.
                    turnoId = asignacion.turnoId!!,
                    vehiculoCodigo = asignacion.vehiculoCodigo,
                    paradas = asignacion.paradas,
                    estadoInicial = if (estadoTurno == "pausado") "pausado" else "activo",
                    iniciarGpsAlEntrar = gpsAutomatico,
                    alCambiarEstado = alCambiarEstadoTurno,
                )
            }
            confirmacion == "confirmada" && asignacion.turnoId != null -> {
                Text(
                    "Paso 2 de 4 · Ya aceptaste. Cuando sea tu hora, " +
                        "inicia el recorrido y comparte tu ubicación.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                BotonPrincipal(
                    if (accionEnCurso == "iniciar-${asignacion.asignacionId}") {
                        "Iniciando recorrido…"
                    } else {
                        "Iniciar recorrido"
                    },
                    habilitado = !ocupado,
                ) { alIniciar() }
                BotonIncidencia(asignacion.turnoId, habilitado = !ocupado) { m, e ->
                    alResultadoIncidencia(m, e)
                }
            }
            confirmacion == "confirmada" -> {
                Text(
                    "Ya aceptaste esta tarea. Cuando planificación abra " +
                        "tu turno, aquí aparecerá el botón para iniciar " +
                        "el recorrido.",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                BotonIncidencia(asignacion.turnoId, habilitado = !ocupado) { m, e ->
                    alResultadoIncidencia(m, e)
                }
            }
            else -> {
                Text(
                    "Paso 1 de 4 · Acepta tu tarea para confirmar que " +
                        "saldrás a esta hora.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                BotonPrincipal(
                    if (accionEnCurso == "aceptar-${asignacion.asignacionId}") {
                        "Aceptando tarea…"
                    } else {
                        "Aceptar tarea"
                    },
                    habilitado = !ocupado,
                ) { alAceptar() }
                BotonSecundario(
                    if (accionEnCurso == "rechazar-${asignacion.asignacionId}") {
                        "Avisando…"
                    } else {
                        "No puedo hacerla"
                    },
                    habilitado = !ocupado,
                    colorTexto = MaterialTheme.colorScheme.error,
                ) { confirmarRechazo = true }
                BotonIncidencia(asignacion.turnoId, habilitado = !ocupado) { m, e ->
                    alResultadoIncidencia(m, e)
                }
            }
        }
    }

    if (confirmarRechazo) {
        AlertDialog(
            onDismissRequest = { confirmarRechazo = false },
            title = { Text("¿No puedes hacer esta tarea?") },
            text = {
                Text(
                    "Planificación verá que no puedes salir en este turno " +
                        "y buscará a otro conductor.",
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmarRechazo = false
                    alRechazar()
                }) {
                    Text(
                        "Sí, no puedo",
                        color = MaterialTheme.colorScheme.error,
                    )
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmarRechazo = false }) {
                    Text("Cancelar")
                }
            },
        )
    }
}

/** Tarea próxima: día y hora claros, aceptar en un toque. */
@Composable
private fun TarjetaTareaProxima(
    asignacion: ApiCliente.AsignacionConductor,
    confirmacion: String,
    estadoTurno: String,
    accionEnCurso: String?,
    alAceptar: () -> Unit,
    alRechazar: () -> Unit,
) {
    val ocupado = accionEnCurso != null
    var confirmarRechazo by remember { mutableStateOf(false) }

    Tarjeta {
        Text(
            listOf(fechaLegible(asignacion.fecha), asignacion.franja)
                .filter { it.isNotBlank() }.joinToString(" · "),
            style = MaterialTheme.typography.bodyLarge,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.primary,
        )
        Text(
            asignacion.rutaNombre,
            style = MaterialTheme.typography.titleLarge,
            color = MaterialTheme.colorScheme.onSurface,
        )
        val detalle = listOf(asignacion.zonaNombre, asignacion.vehiculoCodigo)
            .filter { it.isNotBlank() }.joinToString(" · ")
        if (detalle.isNotBlank()) {
            Text(
                detalle, style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (asignacion.paradas.isNotEmpty()) {
            Text(
                "${asignacion.paradas.size} paradas: " +
                    asignacion.paradas.joinToString(", ") { it.nombre },
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        ChipEstadoTarea(confirmacion, estadoTurno)

        when {
            confirmacion == "rechazada" -> Text(
                "Avisaste que no puedes hacerla. Si fue un error, " +
                    "avisa a planificación.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            confirmacion == "confirmada" -> Text(
                "Ya aceptaste esta tarea.",
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.primary,
            )
            else -> {
                BotonPrincipal(
                    if (accionEnCurso == "aceptar-${asignacion.asignacionId}") {
                        "Aceptando tarea…"
                    } else {
                        "Aceptar tarea"
                    },
                    habilitado = !ocupado,
                ) { alAceptar() }
                BotonSecundario(
                    "No puedo hacerla",
                    habilitado = !ocupado,
                    colorTexto = MaterialTheme.colorScheme.error,
                ) { confirmarRechazo = true }
            }
        }
    }

    if (confirmarRechazo) {
        AlertDialog(
            onDismissRequest = { confirmarRechazo = false },
            title = { Text("¿No puedes hacer esta tarea?") },
            text = {
                Text(
                    "Planificación verá que no puedes salir en este turno " +
                        "y buscará a otro conductor.",
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmarRechazo = false
                    alRechazar()
                }) {
                    Text("Sí, no puedo", color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmarRechazo = false }) {
                    Text("Cancelar")
                }
            },
        )
    }
}

@Composable
private fun TarjetaAvisoConductor(aviso: ApiCliente.Notificacion) {
    Tarjeta {
        Row(
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (!aviso.leida) {
                Box(
                    Modifier.padding(top = 6.dp).size(10.dp).clip(CircleShape)
                        .background(MaterialTheme.colorScheme.primary),
                )
            }
            Column(
                Modifier.weight(1f),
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
                if (aviso.creadaEn.isNotBlank()) {
                    Text(
                        fechaHoraSimple(aviso.creadaEn),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

// ---------------------------------------------------------------------------
// Fechas, franja y cuenta regresiva: que el conductor sepa cuándo le toca.
// ---------------------------------------------------------------------------

private fun fechaHoy(): String =
    SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())

private fun fechaManana(): String {
    val calendario = Calendar.getInstance()
    calendario.add(Calendar.DAY_OF_YEAR, 1)
    return SimpleDateFormat("yyyy-MM-dd", Locale.US).format(calendario.time)
}

/** "Hoy", "Mañana" o el día con fecha, para agrupar las próximas tareas. */
private fun etiquetaDia(fecha: String): String = when (fecha.take(10)) {
    fechaHoy() -> "Hoy"
    fechaManana() -> "Mañana"
    else -> fechaLegible(fecha)
}

private fun fechaLegible(fecha: String): String {
    val dia = fecha.take(10)
    val texto = try {
        val parsed = SimpleDateFormat("yyyy-MM-dd", Locale.US).parse(dia)
        if (parsed == null) {
            dia
        } else {
            SimpleDateFormat("EEEE d 'de' MMMM", Locale("es", "PE"))
                .format(parsed)
                .replaceFirstChar { it.uppercase() }
        }
    } catch (e: Exception) {
        dia
    }
    return when (dia) {
        fechaHoy() -> "Hoy · $texto"
        fechaManana() -> "Mañana · $texto"
        else -> texto
    }
}

/** Hora de inicio de la franja ("06:00 - 10:00", "6:00 a. m. - …") o null. */
private fun horaInicioFranja(franja: String): Pair<Int, Int>? {
    val coincidencia = Regex("""(\d{1,2}):(\d{2})""").find(franja) ?: return null
    var hora = coincidencia.groupValues[1].toIntOrNull() ?: return null
    val minuto = coincidencia.groupValues[2].toIntOrNull() ?: return null
    if (hora !in 0..23 || minuto !in 0..59) return null
    // "6:00 p. m." -> 18:00; "12:00 a. m." -> 00:00.
    val cola = franja.substring(coincidencia.range.last + 1)
        .take(6).lowercase(Locale.US)
    if (cola.contains("p") && hora < 12) hora += 12
    if (cola.contains("a") && hora == 12) hora = 0
    return hora to minuto
}

/** Minutos desde medianoche del inicio, para ordenar por hora. */
private fun minutosInicio(franja: String): Int {
    val inicio = horaInicioFranja(franja) ?: return Int.MAX_VALUE
    return inicio.first * 60 + inicio.second
}

private fun horaLegible(hora: Int, minuto: Int): String {
    val sufijo = if (hora < 12) "a. m." else "p. m."
    val hora12 = when {
        hora == 0 -> 12
        hora > 12 -> hora - 12
        else -> hora
    }
    return "%d:%02d %s".format(hora12, minuto, sufijo)
}

/** Instante exacto en que empieza la tarea, o null si falta fecha/hora. */
private fun instanteInicio(asignacion: ApiCliente.AsignacionConductor): Long? {
    val inicio = horaInicioFranja(asignacion.franja) ?: return null
    val partes = asignacion.fecha.take(10).split("-")
    if (partes.size != 3) return null
    val anio = partes[0].toIntOrNull() ?: return null
    val mes = partes[1].toIntOrNull() ?: return null
    val dia = partes[2].toIntOrNull() ?: return null
    val calendario = Calendar.getInstance()
    calendario.set(anio, mes - 1, dia, inicio.first, inicio.second, 0)
    calendario.set(Calendar.MILLISECOND, 0)
    return calendario.timeInMillis
}

/**
 * Cuenta regresiva en palabras claras:
 * «En recorrido», «En pausa», «Te toca ahora»,
 * «Te toca en 2 h 15 min», «Te toca mañana a las 6:00 a. m.»…
 */
private fun textoCuentaRegresiva(
    asignacion: ApiCliente.AsignacionConductor,
    estadoTurno: String,
    ahoraMs: Long,
): String {
    when (estadoTurno) {
        "activo", "en_curso", "en curso", "iniciado" -> return "En recorrido"
        "pausado" -> return "En pausa"
        "cerrado", "finalizado", "completado" -> return "Recorrido terminado"
    }
    val inicio = instanteInicio(asignacion)
        ?: return "Tu turno: ${asignacion.franja}".trim()
    val diferenciaMs = inicio - ahoraMs
    val dia = asignacion.fecha.take(10)
    val horaInicio = horaInicioFranja(asignacion.franja)
    val horaTexto = horaInicio?.let { horaLegible(it.first, it.second) }.orEmpty()

    if (diferenciaMs <= 0) {
        val minutosPasados = (-diferenciaMs / 60_000).toInt()
        return if (minutosPasados < 15) {
            "Te toca ahora"
        } else {
            "Tu turno ya empezó"
        }
    }
    if (dia == fechaManana()) return "Te toca mañana a las $horaTexto"
    if (dia > fechaHoy()) {
        return "Te toca el ${fechaLegible(asignacion.fecha).lowercase(Locale("es", "PE"))}" +
            if (horaTexto.isNotBlank()) " a las $horaTexto" else ""
    }
    val minutos = ((diferenciaMs + 59_999) / 60_000).toInt()
    return when {
        minutos < 60 -> "Te toca en $minutos min"
        minutos % 60 == 0 -> "Te toca en ${minutos / 60} h"
        else -> "Te toca en ${minutos / 60} h ${minutos % 60} min"
    }
}
