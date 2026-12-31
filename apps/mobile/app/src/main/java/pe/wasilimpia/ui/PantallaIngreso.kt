package pe.wasilimpia.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import pe.wasilimpia.datos.ApiCliente
import pe.wasilimpia.datos.SesionLocal

// Cuentas demo ya sembradas (las mismas que usaban los formularios por rol).
private const val CORREO_DEMO_VECINO = "vecino@wasilimpia.local"
private const val CORREO_DEMO_CONDUCTOR = "conductor@wasilimpia.local"
private const val CLAVE_DEMO = "demo1234"

/**
 * Ingreso único de WasiLimpia: marca, correo, clave y botón Entrar.
 * Nada técnico a la vista (sin servidor ni direcciones): eso vive escondido
 * en Ajustes, que se abre con el enlace discreto del pie o con toque largo
 * en el logo. Al ingresar bien, guarda la sesión y avisa con [alIngresar];
 * el rol de la cuenta decide las pestañas en MainActivity.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun PantallaIngreso(alIngresar: (ApiCliente.UsuarioSesion) -> Unit) {
    val contexto = LocalContext.current
    val alcance = rememberCoroutineScope()

    var correo by remember { mutableStateOf("") }
    var clave by remember { mutableStateOf("") }
    var claveVisible by remember { mutableStateOf(false) }
    var entrando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var mostrarAjustes by remember { mutableStateOf(false) }

    fun ingresar(correoValor: String, claveValor: String) {
        val correoLimpio = correoValor.trim()
        error = when {
            correoLimpio.isBlank() -> "Escribe tu correo para ingresar."
            !correoLimpio.contains("@") || !correoLimpio.substringAfter("@").contains(".") ->
                "Ese correo no se ve completo. Revísalo, por ejemplo: nombre@correo.com."
            claveValor.isBlank() -> "Escribe tu clave para ingresar."
            else -> null
        }
        if (error != null || entrando) return
        entrando = true
        alcance.launch {
            try {
                val usuario = ApiCliente.login(correoLimpio, claveValor)
                SesionLocal.guardar(contexto, usuario)
                error = null
                alIngresar(usuario)
            } catch (e: ApiCliente.ErrorApi) {
                // Nunca se muestra el mensaje crudo: puede traer datos
                // técnicos. Se traduce a español claro según el caso.
                error = when (e.codigoHttp) {
                    401 -> "Correo o clave incorrectos. Revisa tus datos e inténtalo de nuevo."
                    403 -> "Esta cuenta no tiene permiso para ingresar a la app."
                    else -> "No pudimos iniciar sesión. Revisa tu conexión " +
                        "a internet e inténtalo de nuevo."
                }
            } catch (e: Exception) {
                error = "Algo salió mal al ingresar. Inténtalo de nuevo en unos segundos."
            } finally {
                entrando = false
            }
        }
    }

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .imePadding()
                .padding(horizontal = 24.dp, vertical = 32.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Spacer(Modifier.height(16.dp))

            // Marca: casa (wasi) en verde, igual que el encabezado interno.
            // Toque largo = Ajustes escondidos.
            Box(
                modifier = Modifier
                    .size(72.dp)
                    .clip(RoundedCornerShape(20.dp))
                    .background(MaterialTheme.colorScheme.primaryContainer)
                    .combinedClickable(
                        onClick = {},
                        onLongClick = { mostrarAjustes = true },
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    "⌂",
                    color = MaterialTheme.colorScheme.primary,
                    fontSize = 38.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row {
                    Text(
                        "Wasi",
                        style = MaterialTheme.typography.headlineMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                    Text(
                        "Limpia",
                        style = MaterialTheme.typography.headlineMedium,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
                Text(
                    "Tu camión recolector en vivo, sin esperas.",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            Spacer(Modifier.height(8.dp))

            Text(
                "Ingresa a tu cuenta",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onBackground,
            )

            CampoIngreso(
                etiqueta = "Correo",
                valor = correo,
                alCambiar = { correo = it; error = null },
                teclado = KeyboardType.Email,
                imeAction = ImeAction.Next,
                habilitado = !entrando,
                conError = error != null,
            )
            CampoIngreso(
                etiqueta = "Clave",
                valor = clave,
                alCambiar = { clave = it; error = null },
                teclado = KeyboardType.Password,
                imeAction = ImeAction.Done,
                habilitado = !entrando,
                conError = error != null,
                esClave = true,
                claveVisible = claveVisible,
                alAlternarClave = { claveVisible = !claveVisible },
                alConfirmar = { ingresar(correo, clave) },
            )

            error?.let { mensaje ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(MaterialTheme.colorScheme.errorContainer)
                        .border(
                            1.dp, MaterialTheme.colorScheme.error,
                            RoundedCornerShape(14.dp),
                        )
                        .padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        "!",
                        color = MaterialTheme.colorScheme.error,
                        fontWeight = FontWeight.Bold,
                        style = MaterialTheme.typography.titleLarge,
                    )
                    Text(
                        mensaje,
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                    )
                }
            }

            Button(
                onClick = { ingresar(correo, clave) },
                enabled = !entrando,
                modifier = Modifier.fillMaxWidth().height(56.dp),
                shape = RoundedCornerShape(16.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary,
                ),
            ) {
                if (entrando) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(22.dp),
                        color = MaterialTheme.colorScheme.onPrimary,
                        strokeWidth = 2.5.dp,
                    )
                    Spacer(Modifier.size(12.dp))
                    Text(
                        "Entrando…",
                        style = MaterialTheme.typography.bodyLarge,
                        fontWeight = FontWeight.SemiBold,
                    )
                } else {
                    Text(
                        "Entrar",
                        style = MaterialTheme.typography.bodyLarge,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
            if (entrando) {
                Text(
                    "La primera vez puede tardar unos segundos.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            // Acceso demo discreto: probar sin cuenta, sin estorbar el ingreso.
            Spacer(Modifier.height(8.dp))
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                HorizontalDivider(
                    modifier = Modifier.weight(1f),
                    color = MaterialTheme.colorScheme.outline,
                )
                Text(
                    "¿Solo quieres probar?",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                HorizontalDivider(
                    modifier = Modifier.weight(1f),
                    color = MaterialTheme.colorScheme.outline,
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedButton(
                    onClick = { ingresar(CORREO_DEMO_VECINO, CLAVE_DEMO) },
                    enabled = !entrando,
                    modifier = Modifier.weight(1f).height(48.dp),
                    shape = RoundedCornerShape(14.dp),
                ) {
                    Text(
                        "Vecino demo",
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                OutlinedButton(
                    onClick = { ingresar(CORREO_DEMO_CONDUCTOR, CLAVE_DEMO) },
                    enabled = !entrando,
                    modifier = Modifier.weight(1f).height(48.dp),
                    shape = RoundedCornerShape(14.dp),
                ) {
                    Text(
                        "Conductor demo",
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }

            Spacer(Modifier.height(24.dp))
            TextButton(
                onClick = { mostrarAjustes = true },
                modifier = Modifier.align(Alignment.CenterHorizontally),
            ) {
                Text(
                    "Ajustes",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }

    if (mostrarAjustes) {
        DialogoAjustes(alCerrar = { mostrarAjustes = false })
    }
}

@Composable
private fun CampoIngreso(
    etiqueta: String,
    valor: String,
    alCambiar: (String) -> Unit,
    teclado: KeyboardType,
    imeAction: ImeAction,
    habilitado: Boolean,
    conError: Boolean,
    esClave: Boolean = false,
    claveVisible: Boolean = false,
    alAlternarClave: (() -> Unit)? = null,
    alConfirmar: (() -> Unit)? = null,
) {
    OutlinedTextField(
        value = valor,
        onValueChange = alCambiar,
        label = { Text(etiqueta) },
        singleLine = true,
        enabled = habilitado,
        isError = conError,
        visualTransformation = if (esClave && !claveVisible) {
            PasswordVisualTransformation()
        } else {
            VisualTransformation.None
        },
        trailingIcon = if (esClave && alAlternarClave != null) {
            {
                TextButton(onClick = alAlternarClave) {
                    Text(
                        if (claveVisible) "Ocultar" else "Mostrar",
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
        } else {
            null
        },
        keyboardOptions = KeyboardOptions(keyboardType = teclado, imeAction = imeAction),
        keyboardActions = KeyboardActions(onDone = { alConfirmar?.invoke() }),
        shape = RoundedCornerShape(14.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = MaterialTheme.colorScheme.primary,
            focusedLabelColor = MaterialTheme.colorScheme.primary,
            unfocusedBorderColor = MaterialTheme.colorScheme.outline,
            focusedContainerColor = MaterialTheme.colorScheme.surface,
            unfocusedContainerColor = MaterialTheme.colorScheme.surface,
            disabledContainerColor = MaterialTheme.colorScheme.surface,
        ),
        modifier = Modifier.fillMaxWidth(),
    )
}

/**
 * Ajustes escondidos (enlace discreto o toque largo en el logo; también lo
 * abre la barra inferior con sesión): servidor editable, tema claro/oscuro
 * y cerrar sesión. Es el único lugar donde se ve algo técnico.
 *
 * Si el servidor cambia habiendo sesión, la sesión se cierra (la cuenta era
 * del servidor anterior) y se avisa con [alCerrarSesion].
 */
@Composable
fun DialogoAjustes(
    alCerrar: () -> Unit,
    alCerrarSesion: (() -> Unit)? = null,
) {
    val contexto = LocalContext.current
    // Restaurar primero: deja ApiCliente.urlBase en el servidor guardado.
    val haySesion = remember { SesionLocal.restaurar(contexto) != null }
    var servidor by remember { mutableStateOf(ApiCliente.urlBase) }
    var errorServidor by remember { mutableStateOf<String?>(null) }
    var guardado by remember { mutableStateOf(false) }

    fun guardarServidor() {
        val limpio = servidor.trim().trimEnd('/')
        if (!limpio.startsWith("http://") && !limpio.startsWith("https://")) {
            errorServidor = "La dirección debe empezar con http:// o https://."
            guardado = false
            return
        }
        val cambio = limpio != ApiCliente.urlBase.trim().trimEnd('/')
        ApiCliente.urlBase = limpio
        SesionLocal.guardarServidor(contexto)
        servidor = limpio
        errorServidor = null
        guardado = true
        if (cambio && haySesion) {
            SesionLocal.borrar(contexto)
            alCerrarSesion?.invoke()
            alCerrar()
        }
    }

    AlertDialog(
        onDismissRequest = alCerrar,
        containerColor = MaterialTheme.colorScheme.surface,
        title = {
            Text(
                "Ajustes",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "Tema",
                        style = MaterialTheme.typography.bodyLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        BotonTema(
                            texto = "Claro",
                            elegido = !EstadoTema.oscuro,
                            modifier = Modifier.weight(1f),
                        ) { EstadoTema.fijar(contexto, false) }
                        BotonTema(
                            texto = "Oscuro",
                            elegido = EstadoTema.oscuro,
                            modifier = Modifier.weight(1f),
                        ) { EstadoTema.fijar(contexto, true) }
                    }
                    Text(
                        "El claro (fondo blanco) es el predeterminado.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                HorizontalDivider(color = MaterialTheme.colorScheme.outline)

                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "Servidor",
                        style = MaterialTheme.typography.bodyLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    OutlinedTextField(
                        value = servidor,
                        onValueChange = {
                            servidor = it
                            errorServidor = null
                            guardado = false
                        },
                        label = { Text("Dirección del servidor") },
                        singleLine = true,
                        isError = errorServidor != null,
                        supportingText = {
                            when {
                                errorServidor != null -> Text(
                                    errorServidor!!,
                                    color = MaterialTheme.colorScheme.error,
                                )
                                guardado -> Text(
                                    "Guardado.",
                                    color = MaterialTheme.colorScheme.primary,
                                )
                                haySesion -> Text(
                                    "Si lo cambias, se cerrará tu sesión.",
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        },
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Uri,
                            imeAction = ImeAction.Done,
                        ),
                        keyboardActions = KeyboardActions(onDone = { guardarServidor() }),
                        shape = RoundedCornerShape(14.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = MaterialTheme.colorScheme.primary,
                            focusedLabelColor = MaterialTheme.colorScheme.primary,
                            unfocusedBorderColor = MaterialTheme.colorScheme.outline,
                            focusedContainerColor = MaterialTheme.colorScheme.surface,
                            unfocusedContainerColor = MaterialTheme.colorScheme.surface,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextButton(
                            onClick = {
                                servidor = ApiCliente.URL_BASE_POR_DEFECTO
                                guardarServidor()
                            },
                        ) {
                            Text(
                                "Restablecer",
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                        Spacer(Modifier.weight(1f))
                        Button(
                            onClick = { guardarServidor() },
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = MaterialTheme.colorScheme.primary,
                                contentColor = MaterialTheme.colorScheme.onPrimary,
                            ),
                        ) {
                            Text("Guardar", fontWeight = FontWeight.SemiBold)
                        }
                    }
                }

                if (haySesion) {
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline)
                    OutlinedButton(
                        onClick = {
                            SesionLocal.borrar(contexto)
                            alCerrarSesion?.invoke()
                            alCerrar()
                        },
                        modifier = Modifier.fillMaxWidth().height(48.dp),
                        shape = RoundedCornerShape(14.dp),
                    ) {
                        Text(
                            "Cerrar sesión",
                            color = MaterialTheme.colorScheme.error,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = alCerrar) {
                Text(
                    "Cerrar",
                    color = MaterialTheme.colorScheme.primary,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        },
    )
}

@Composable
private fun BotonTema(
    texto: String,
    elegido: Boolean,
    modifier: Modifier = Modifier,
    alPulsar: () -> Unit,
) {
    if (elegido) {
        Button(
            onClick = alPulsar,
            modifier = modifier.height(48.dp),
            shape = RoundedCornerShape(14.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = MaterialTheme.colorScheme.primary,
                contentColor = MaterialTheme.colorScheme.onPrimary,
            ),
        ) {
            Text(texto, fontWeight = FontWeight.SemiBold)
        }
    } else {
        OutlinedButton(
            onClick = alPulsar,
            modifier = modifier.height(48.dp),
            shape = RoundedCornerShape(14.dp),
        ) {
            Text(
                texto,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}
