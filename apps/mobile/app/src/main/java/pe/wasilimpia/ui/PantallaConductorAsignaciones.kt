package pe.wasilimpia.ui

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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import pe.wasilimpia.datos.ApiCliente
import pe.wasilimpia.datos.SesionLocal
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Pestaña Conductor: ingreso real contra la API pública y «Mis asignaciones»
 * (hoy y próximos días) con confirmar / rechazar / iniciar turno.
 * La lista se refresca sola cada minuto para que una asignación nueva le
 * salga al conductor sin que tenga que cerrar y abrir la app.
 */
@Composable
fun PantallaMisAsignaciones(alCambiarSesion: (() -> Unit)? = null) {
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()

    var usuario by remember { mutableStateOf<ApiCliente.UsuarioSesion?>(null) }
    var sesionRestaurada by remember { mutableStateOf(false) }
    var asignaciones by remember { mutableStateOf<List<ApiCliente.AsignacionConductor>?>(null) }
    var notificaciones by remember { mutableStateOf<List<ApiCliente.Notificacion>>(emptyList()) }
    var cargando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var accionEnCurso by remember { mutableStateOf<String?>(null) }
    var turnoAbierto by remember { mutableStateOf<ApiCliente.AsignacionConductor?>(null) }

    suspend fun cargar(silencioso: Boolean = false) {
        val actual = usuario ?: return
        if (actual.rol.isNotBlank() && actual.rol != "conductor") {
            error = "La cuenta ${actual.correo} es de rol «${actual.rol}», no de conductor. " +
                "Cierra sesión e ingresa con una cuenta de conductor."
            return
        }
        if (!silencioso) cargando = true
        try {
            asignaciones = ApiCliente.misAsignaciones()
            error = null
            // Los avisos no bloquean las asignaciones si fallan.
            notificaciones = runCatching { ApiCliente.notificaciones() }
                .getOrDefault(notificaciones)
        } catch (e: ApiCliente.ErrorApi) {
            if (e.codigoHttp == 401) {
                SesionLocal.borrar(contexto)
                usuario = null
                asignaciones = null
                error = e.message
                alCambiarSesion?.invoke()
            } else if (!silencioso) {
                error = e.message
            }
        } catch (e: Exception) {
            if (!silencioso) {
                error = "Algo salió mal al consultar tus asignaciones. Reintenta."
            }
        } finally {
            cargando = false
        }
    }

    fun ejecutarAccion(
        clave: String,
        bloque: suspend () -> Unit,
        despues: (() -> Unit)? = null,
    ) {
        alcance.launch {
            accionEnCurso = clave
            error = null
            try {
                bloque()
                cargar(silencioso = true)
                despues?.invoke()
            } catch (e: ApiCliente.ErrorApi) {
                error = e.message
            } catch (e: Exception) {
                error = "Algo salió mal. Revisa tu conexión y reintenta."
            } finally {
                accionEnCurso = null
            }
        }
    }

    LaunchedEffect(Unit) {
        usuario = SesionLocal.restaurar(contexto)
        sesionRestaurada = true
        if (usuario != null) cargar()
    }

    // Refresco periódico silencioso: la asignación nueva aparece sola.
    LaunchedEffect(usuario?.correo) {
        if (usuario == null) return@LaunchedEffect
        while (true) {
            delay(60_000)
            cargar(silencioso = true)
        }
    }

    val abierto = turnoAbierto
    if (abierto != null) {
        PantallaConductor(
            turnoId = abierto.turnoId,
            rutaNombre = abierto.rutaNombre,
            vehiculoCodigo = abierto.vehiculoCodigo,
            paradas = abierto.paradas,
            paradasTexto = "0 / ${abierto.paradas.size}",
            alVolver = {
                turnoAbierto = null
                alcance.launch { cargar(silencioso = true) }
            },
        )
        return
    }

    if (!sesionRestaurada) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
        }
        return
    }

    val actual = usuario
    if (actual == null) {
        FormularioIngresoConductor(
            errorExterno = error,
            alIngresar = { nuevo ->
                usuario = nuevo
                error = null
                alCambiarSesion?.invoke()
                alcance.launch { cargar() }
            },
        )
        return
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        EncabezadoMarca("Conductor · Mis asignaciones")

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(
                    actual.nombre.ifBlank { actual.correo },
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    actual.correo,
                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            TextButton(onClick = {
                SesionLocal.borrar(contexto)
                usuario = null
                asignaciones = null
                notificaciones = emptyList()
                error = null
                alCambiarSesion?.invoke()
            }) {
                Text("Cerrar sesión", color = MaterialTheme.colorScheme.tertiary, fontWeight = FontWeight.SemiBold)
            }
        }

        OutlinedButton(
            onClick = { alcance.launch { cargar() } },
            enabled = !cargando,
            modifier = Modifier.fillMaxWidth().height(48.dp),
            shape = RoundedCornerShape(14.dp),
        ) {
            Text(
                if (cargando) "Actualizando…" else "Actualizar asignaciones",
                color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold,
            )
        }
        Text(
            "Se actualiza sola cada minuto. Servidor: ${ApiCliente.urlBase}",
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        error?.let { mensaje ->
            TarjetaError(mensaje) { alcance.launch { cargar() } }
        }

        val lista = asignaciones
        when {
            cargando && lista == null -> {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
                    Text(
                        "Consultando tus asignaciones… Si el servidor estaba " +
                            "dormido (plan gratis), despertar puede tardar cerca " +
                            "de un minuto.",
                        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            lista != null && lista.isEmpty() && error == null -> {
                TarjetaSimple(
                    "Todavía no tienes asignaciones",
                    "Cuando planificación te asigne una ruta, aparecerá aquí " +
                        "para que la confirmes. La lista se actualiza sola cada minuto.",
                )
            }
            lista != null -> {
                val hoy = fechaHoy()
                val deHoy = lista.filter { it.fecha.take(10) == hoy }
                    .sortedBy { it.franja }
                val proximas = lista.filter { it.fecha.take(10) > hoy }
                    .sortedWith(compareBy({ it.fecha }, { it.franja }))
                val anteriores = lista.filter { it.fecha.take(10) < hoy }
                    .sortedWith(compareByDescending<ApiCliente.AsignacionConductor> { it.fecha }
                        .thenBy { it.franja })

                if (deHoy.isEmpty() && proximas.isEmpty() && anteriores.isNotEmpty()) {
                    TarjetaSimple(
                        "Sin asignaciones para hoy ni próximos días",
                        "Abajo quedan tus asignaciones anteriores.",
                    )
                }
                SeccionAsignaciones("Hoy", deHoy, accionEnCurso, { clave, bloque, despues -> ejecutarAccion(clave, bloque, despues) }) {
                    turnoAbierto = it
                }
                SeccionAsignaciones("Próximas", proximas, accionEnCurso, { clave, bloque, despues -> ejecutarAccion(clave, bloque, despues) }) {
                    turnoAbierto = it
                }
                SeccionAsignaciones("Anteriores", anteriores, accionEnCurso, { clave, bloque, despues -> ejecutarAccion(clave, bloque, despues) }) {
                    turnoAbierto = it
                }
            }
        }

        if (notificaciones.isNotEmpty()) {
            Text(
                "Avisos",
                style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface,
            )
            notificaciones.forEach { aviso -> TarjetaNotificacion(aviso) }
        }
    }
}

@Composable
private fun SeccionAsignaciones(
    titulo: String,
    lista: List<ApiCliente.AsignacionConductor>,
    accionEnCurso: String?,
    ejecutarAccion: (String, suspend () -> Unit, (() -> Unit)?) -> Unit,
    alAbrirTurno: (ApiCliente.AsignacionConductor) -> Unit,
) {
    if (lista.isEmpty()) return
    Text(titulo, style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface)
    lista.forEach { asignacion ->
        TarjetaAsignacion(
            asignacion = asignacion,
            accionEnCurso = accionEnCurso,
            alConfirmar = {
                ejecutarAccion("confirmar-${asignacion.asignacionId}", {
                    ApiCliente.confirmarAsignacion(asignacion.asignacionId)
                }, null)
            },
            alRechazar = {
                ejecutarAccion("rechazar-${asignacion.asignacionId}", {
                    ApiCliente.rechazarAsignacion(asignacion.asignacionId)
                }, null)
            },
            alIniciarTurno = {
                val turnoId = asignacion.turnoId ?: return@TarjetaAsignacion
                ejecutarAccion("iniciar-${asignacion.asignacionId}", {
                    ApiCliente.iniciarTurno(turnoId)
                }, { alAbrirTurno(asignacion) })
            },
            alAbrirTurno = { alAbrirTurno(asignacion) },
        )
    }
}

@Composable
private fun TarjetaAsignacion(
    asignacion: ApiCliente.AsignacionConductor,
    accionEnCurso: String?,
    alConfirmar: () -> Unit,
    alRechazar: () -> Unit,
    alIniciarTurno: () -> Unit,
    alAbrirTurno: () -> Unit,
) {
    val estadoTurno = asignacion.estadoTurno?.lowercase().orEmpty()
    val turnoActivo = estadoTurno in setOf("activo", "en_curso", "en curso", "iniciado")
    val turnoCerrado = estadoTurno in
        setOf("cerrado", "finalizado", "completado", "cancelado", "pausado")
    val ocupado = accionEnCurso != null

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(18.dp))
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(
                    asignacion.rutaNombre,
                    style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    listOf(asignacion.zonaNombre, asignacion.vehiculoCodigo)
                        .filter { it.isNotBlank() }.joinToString(" · "),
                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            when (asignacion.confirmacionConductor) {
                "confirmada" -> ChipEnVivo("CONFIRMADA", MaterialTheme.colorScheme.primary)
                "rechazada" -> ChipEnVivo("RECHAZADA", MaterialTheme.colorScheme.error)
                else -> ChipEnVivo("POR CONFIRMAR", MaterialTheme.colorScheme.tertiary)
            }
        }

        Text(
            "${fechaLegible(asignacion.fecha)}" +
                if (asignacion.franja.isNotBlank()) " · ${asignacion.franja}" else "",
            style = MaterialTheme.typography.bodyLarge,
            fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface,
        )
        if (asignacion.estadoTurno != null) {
            Text(
                "Turno: ${estadoTurnoLegible(estadoTurno)}",
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        if (asignacion.paradas.isNotEmpty()) {
            Text(
                "PARADAS (${asignacion.paradas.size})",
                style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            asignacion.paradas.forEach { parada ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier.size(24.dp).clip(CircleShape)
                            .background(MaterialTheme.colorScheme.surfaceVariant),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            "${parada.orden}",
                            style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary,
                        )
                    }
                    Spacer(Modifier.size(10.dp))
                    Text(
                        parada.nombre,
                        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface,
                    )
                }
            }
        }

        when {
            asignacion.confirmacionConductor == "rechazada" -> Text(
                "Rechazaste esta asignación. Si fue un error, avisa a planificación.",
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            turnoActivo -> BotonPrincipal(
                "Turno activo · compartir ubicación", habilitado = !ocupado,
            ) { alAbrirTurno() }
            asignacion.confirmacionConductor == "confirmada" &&
                asignacion.turnoId != null && !turnoCerrado ->
                BotonPrincipal(
                    if (accionEnCurso == "iniciar-${asignacion.asignacionId}")
                        "Iniciando turno…" else "Iniciar turno",
                    habilitado = !ocupado,
                ) { alIniciarTurno() }
            asignacion.confirmacionConductor == "confirmada" -> Text(
                "Confirmada. El turno se habilitará cuando planificación lo publique.",
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            else -> Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Button(
                    onClick = alConfirmar,
                    enabled = !ocupado,
                    modifier = Modifier.weight(1f).height(50.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.primary, contentColor = MaterialTheme.colorScheme.onPrimary,
                    ),
                ) {
                    Text(
                        if (accionEnCurso == "confirmar-${asignacion.asignacionId}")
                            "Confirmando…" else "Confirmar",
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                OutlinedButton(
                    onClick = alRechazar,
                    enabled = !ocupado,
                    modifier = Modifier.weight(1f).height(50.dp),
                    shape = RoundedCornerShape(14.dp),
                ) {
                    Text(
                        if (accionEnCurso == "rechazar-${asignacion.asignacionId}")
                            "Rechazando…" else "Rechazar",
                        color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        }
    }
}

@Composable
private fun TarjetaNotificacion(aviso: ApiCliente.Notificacion) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(16.dp))
            .padding(16.dp),
        verticalAlignment = Alignment.Top,
    ) {
        if (!aviso.leida) {
            Box(
                Modifier.padding(top = 6.dp).size(10.dp).clip(CircleShape)
                    .background(MaterialTheme.colorScheme.primary),
            )
            Spacer(Modifier.size(12.dp))
        }
        Column {
            Text(
                aviso.titulo,
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface,
            )
            if (aviso.mensaje.isNotBlank()) {
                Text(
                    aviso.mensaje,
                    style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            if (aviso.creadaEn.isNotBlank()) {
                Text(
                    fechaHoraLegible(aviso.creadaEn),
                    style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun TarjetaError(mensaje: String, alReintentar: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.tertiary, RoundedCornerShape(16.dp))
            .padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            mensaje,
            style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurface,
        )
        BotonPrincipal("Reintentar") { alReintentar() }
    }
}

@Composable
private fun TarjetaSimple(titulo: String, detalle: String) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surface)
            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(16.dp))
            .padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(titulo, style = MaterialTheme.typography.bodyLarge,
            fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurface)
        Text(detalle, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun FormularioIngresoConductor(
    errorExterno: String?,
    alIngresar: (ApiCliente.UsuarioSesion) -> Unit,
) {
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()
    var correo by remember { mutableStateOf("") }
    var clave by remember { mutableStateOf("") }
    var servidor by remember { mutableStateOf(ApiCliente.urlBase) }
    var ingresando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun ingresar(correoValor: String, claveValor: String) {
        if (correoValor.isBlank() || claveValor.isBlank()) {
            error = "Escribe tu correo y tu clave."
            return
        }
        alcance.launch {
            ingresando = true
            error = null
            ApiCliente.urlBase = servidor.trim().trimEnd('/')
                .ifBlank { ApiCliente.URL_BASE_POR_DEFECTO }
            servidor = ApiCliente.urlBase
            SesionLocal.guardarServidor(contexto)
            try {
                val usuario = ApiCliente.login(correoValor, claveValor)
                if (usuario.rol.isNotBlank() && usuario.rol != "conductor") {
                    ApiCliente.cerrarSesion()
                    error = "Esa cuenta es de rol «${usuario.rol}», no de conductor. " +
                        "Ingresa con tu cuenta de conductor."
                } else {
                    SesionLocal.guardar(contexto, usuario)
                    alIngresar(usuario)
                }
            } catch (e: ApiCliente.ErrorApi) {
                error = e.message
            } catch (e: Exception) {
                error = "No se pudo ingresar. Revisa tu conexión y reintenta."
            } finally {
                ingresando = false
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        EncabezadoMarca("Conductor · Ingreso")
        Text(
            "Ingresa para ver tus asignaciones, confirmarlas e iniciar tu turno.",
            style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        CampoTexto(
            etiqueta = "Correo",
            valor = correo,
            alCambiar = { correo = it },
            teclado = KeyboardType.Email,
        )
        CampoTexto(
            etiqueta = "Clave",
            valor = clave,
            alCambiar = { clave = it },
            teclado = KeyboardType.Password,
            esClave = true,
        )
        BotonPrincipal(
            if (ingresando) "Ingresando… (el servidor puede estar despertando)"
            else "Ingresar",
            habilitado = !ingresando,
        ) { ingresar(correo, clave) }

        OutlinedButton(
            onClick = {
                correo = "conductor@wasilimpia.local"
                clave = "demo1234"
                ingresar("conductor@wasilimpia.local", "demo1234")
            },
            enabled = !ingresando,
            modifier = Modifier.fillMaxWidth().height(50.dp),
            shape = RoundedCornerShape(14.dp),
        ) {
            Text(
                "Entrar como conductor demo",
                color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.SemiBold,
            )
        }
        Text(
            "Demo: conductor@wasilimpia.local / demo1234",
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.align(Alignment.CenterHorizontally),
        )

        (error ?: errorExterno)?.let { mensaje ->
            TarjetaError(mensaje) { ingresar(correo, clave) }
        }

        Spacer(Modifier.height(8.dp))
        Text(
            "SERVIDOR",
            style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        CampoTexto(
            etiqueta = "Dirección de la API",
            valor = servidor,
            alCambiar = { servidor = it },
            teclado = KeyboardType.Uri,
        )
        Text(
            "Por defecto: ${ApiCliente.URL_BASE_POR_DEFECTO}. Cámbiala solo si " +
                "la API corre en otra dirección (p. ej. http://10.0.2.2:3000 en " +
                "el emulador contra tu PC). Se guarda en el celular.",
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun CampoTexto(
    etiqueta: String,
    valor: String,
    alCambiar: (String) -> Unit,
    teclado: KeyboardType,
    esClave: Boolean = false,
) {
    OutlinedTextField(
        value = valor,
        onValueChange = alCambiar,
        label = { Text(etiqueta) },
        singleLine = true,
        visualTransformation =
            if (esClave) PasswordVisualTransformation() else VisualTransformation.None,
        keyboardOptions = KeyboardOptions(
            keyboardType = teclado,
            imeAction = ImeAction.Next,
        ),
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = MaterialTheme.colorScheme.primary,
            unfocusedBorderColor = MaterialTheme.colorScheme.outline,
            focusedTextColor = MaterialTheme.colorScheme.onSurface,
            unfocusedTextColor = MaterialTheme.colorScheme.onSurface,
            cursorColor = MaterialTheme.colorScheme.primary,
            focusedLabelColor = MaterialTheme.colorScheme.primary,
            unfocusedLabelColor = MaterialTheme.colorScheme.onSurfaceVariant,
        ),
        modifier = Modifier.fillMaxWidth(),
    )
}

private fun fechaHoy(): String =
    SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())

private fun fechaLegible(fecha: String): String {
    val dia = fecha.take(10)
    val hoy = fechaHoy()
    val texto = try {
        val parsed = SimpleDateFormat("yyyy-MM-dd", Locale.US).parse(dia)
        if (parsed == null) dia else SimpleDateFormat(
            "EEEE d 'de' MMMM", Locale("es", "PE"),
        ).format(parsed).replaceFirstChar { it.uppercase() }
    } catch (e: Exception) {
        dia
    }
    return if (dia == hoy) "Hoy · $texto" else texto
}

private fun fechaHoraLegible(iso: String): String {
    // 2026-12-30T13:45:00.000Z -> 30/12/2026 13:45 (hora tal como la manda la API)
    if (iso.length < 16) return iso
    val dia = iso.substring(8, 10)
    val mes = iso.substring(5, 7)
    val anio = iso.substring(0, 4)
    val hora = iso.substring(11, 16)
    return "$dia/$mes/$anio $hora"
}

private fun estadoTurnoLegible(estado: String): String = when (estado) {
    "programado" -> "programado"
    "activo", "en_curso", "en curso", "iniciado" -> "activo"
    "pausado" -> "pausado"
    "cerrado", "finalizado", "completado" -> "cerrado"
    "cancelado" -> "cancelado"
    else -> estado
}
