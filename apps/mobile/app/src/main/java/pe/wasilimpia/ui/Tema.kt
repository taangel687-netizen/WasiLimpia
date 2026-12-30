package pe.wasilimpia.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

// Tokens de marca WasiLimpia (mismos del logo y de las pantallas Figma).
val AzulMarino = Color(0xFF0D1B2E)
val AzulTarjeta = Color(0xFF16283F)
val AzulSuperficie = Color(0xFF12263D)
val VerdeMenta = Color(0xFF3DDC97)
val Blanco = Color(0xFFEEF4F1)
val TextoSuave = Color(0xFFA7BCB2)
val AmbarAviso = Color(0xFFF5B84C)
val RojoAlerta = Color(0xFFF26D6D)
val Linea = Color(0xFF22364F)

// Tipografía de marca: Unbounded en títulos, Poppins en texto.
// TODO: agregar los .ttf en res/font y reemplazar FontFamily.Default por
// FontFamily(Font(R.font.unbounded)) / FontFamily(Font(R.font.poppins)).
val FuenteTitulos: FontFamily = FontFamily.Default
val FuenteTexto: FontFamily = FontFamily.Default

private val Esquema = darkColorScheme(
    primary = VerdeMenta,
    onPrimary = AzulMarino,
    background = AzulMarino,
    onBackground = Blanco,
    surface = AzulSuperficie,
    onSurface = Blanco,
    surfaceVariant = AzulTarjeta,
    onSurfaceVariant = TextoSuave,
    outline = Linea,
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
    MaterialTheme(colorScheme = Esquema, typography = Tipografia, content = contenido)
}
