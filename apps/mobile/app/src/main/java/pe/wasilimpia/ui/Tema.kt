package pe.wasilimpia.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

// Tokens de marca WasiLimpia (mismos del logo y de las pantallas Figma).
// Se conservan estos nombres porque PantallaConductorAsignaciones los usa;
// las pantallas nuevas deben preferir MaterialTheme.colorScheme, que ya
// trae el par claro/oscuro correcto según el sistema.
val AzulMarino = Color(0xFF0D1B2E)
val AzulTarjeta = Color(0xFF16283F)
val AzulSuperficie = Color(0xFF12263D)
val VerdeMenta = Color(0xFF3DDC97)
val Blanco = Color(0xFFEEF4F1)
val TextoSuave = Color(0xFFA7BCB2)
val AmbarAviso = Color(0xFFF5B84C)
val RojoAlerta = Color(0xFFF26D6D)
val Linea = Color(0xFF22364F)

// Variantes legibles sobre fondo blanco (la menta pura no contrasta en claro).
val VerdeOscuro = Color(0xFF0B7A55)
val VerdeContenedorClaro = Color(0xFFD9F5E8)
val AmbarOscuro = Color(0xFF9A6200)
val RojoOscuro = Color(0xFFB3261E)
val TextoSuaveClaro = Color(0xFF4A5D57)
val LineaClara = Color(0xFFD5E0DA)

// Tipografía de marca: Unbounded en títulos, Poppins en texto.
// TODO: agregar los .ttf en res/font y reemplazar FontFamily.Default por
// FontFamily(Font(R.font.unbounded)) / FontFamily(Font(R.font.poppins)).
val FuenteTitulos: FontFamily = FontFamily.Default
val FuenteTexto: FontFamily = FontFamily.Default

/** Claro predeterminado: fondo blanco, texto azul marino, verde de marca. */
private val EsquemaClaro = lightColorScheme(
    primary = VerdeOscuro,
    onPrimary = Color.White,
    primaryContainer = VerdeContenedorClaro,
    onPrimaryContainer = AzulMarino,
    secondary = AzulMarino,
    onSecondary = Color.White,
    tertiary = AmbarOscuro,
    onTertiary = Color.White,
    error = RojoOscuro,
    onError = Color.White,
    background = Color.White,
    onBackground = AzulMarino,
    surface = Color.White,
    onSurface = AzulMarino,
    surfaceVariant = Color(0xFFEEF4F1),
    onSurfaceVariant = TextoSuaveClaro,
    outline = LineaClara,
    outlineVariant = LineaClara,
)

/** Oscuro según sistema: azul marino de marca con menta. */
private val EsquemaOscuro = darkColorScheme(
    primary = VerdeMenta,
    onPrimary = AzulMarino,
    primaryContainer = AzulTarjeta,
    onPrimaryContainer = VerdeMenta,
    secondary = Blanco,
    onSecondary = AzulMarino,
    tertiary = AmbarAviso,
    onTertiary = AzulMarino,
    error = RojoAlerta,
    onError = AzulMarino,
    background = AzulMarino,
    onBackground = Blanco,
    surface = AzulSuperficie,
    onSurface = Blanco,
    surfaceVariant = AzulTarjeta,
    onSurfaceVariant = TextoSuave,
    outline = Linea,
    outlineVariant = Linea,
)

private val Tipografia = Typography(
    headlineMedium = TextStyle(
        fontFamily = FuenteTitulos, fontWeight = FontWeight.Bold, fontSize = 26.sp,
    ),
    titleLarge = TextStyle(
        fontFamily = FuenteTitulos, fontWeight = FontWeight.Bold, fontSize = 19.sp,
    ),
    bodyLarge = TextStyle(fontFamily = FuenteTexto, fontSize = 15.sp),
    bodyMedium = TextStyle(fontFamily = FuenteTexto, fontSize = 13.sp),
    labelSmall = TextStyle(
        fontFamily = FuenteTexto, fontWeight = FontWeight.SemiBold, fontSize = 11.sp,
    ),
)

@Composable
fun TemaWasiLimpia(contenido: @Composable () -> Unit) {
    val esquema = if (isSystemInDarkTheme()) EsquemaOscuro else EsquemaClaro
    MaterialTheme(colorScheme = esquema, typography = Tipografia, content = contenido)
}
