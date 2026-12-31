package pe.wasilimpia.datos

import android.content.Context

/**
 * Preferencias simples guardadas en el celular (SharedPreferences).
 *
 * Hoy solo guarda el tema elegido por el usuario. Regla de marca: la app
 * arranca SIEMPRE en claro (fondo blanco) y NO sigue el tema del sistema;
 * el oscuro solo aparece si el usuario lo elige en Ajustes, y esa elección
 * queda guardada aquí para las próximas aperturas.
 */
object Preferencias {

    private const val ARCHIVO = "wasilimpia_preferencias"
    private const val CLAVE_TEMA_OSCURO = "tema_oscuro"

    /** false = claro (predeterminado, fondo blanco); true = oscuro elegido. */
    fun temaOscuro(contexto: Context): Boolean =
        contexto.getSharedPreferences(ARCHIVO, Context.MODE_PRIVATE)
            .getBoolean(CLAVE_TEMA_OSCURO, false)

    fun guardarTemaOscuro(contexto: Context, oscuro: Boolean) {
        contexto.getSharedPreferences(ARCHIVO, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(CLAVE_TEMA_OSCURO, oscuro)
            .apply()
    }
}
