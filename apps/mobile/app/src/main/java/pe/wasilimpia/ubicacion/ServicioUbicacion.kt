package pe.wasilimpia.ubicacion

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import pe.wasilimpia.datos.ApiCliente
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Estado observable del compartir ubicación, para que la pantalla del
 * conductor pinte GPS / señal / último envío / error sin hablar con el
 * servicio directamente. Solo vive en memoria: si Android mata el proceso,
 * el servicio se reinicia (START_STICKY) y vuelve a publicar aquí.
 */
object EstadoUbicacion {
    var activo by mutableStateOf(false)
    var lat by mutableStateOf<Double?>(null)
    var lng by mutableStateOf<Double?>(null)
    var velocidadKmh by mutableStateOf<Double?>(null)
    var precisionM by mutableStateOf<Double?>(null)
    var ultimoEnvio by mutableStateOf<String?>(null)
    var error by mutableStateOf<String?>(null)
    var turnoId by mutableStateOf<String?>(null)

    /**
     * Arranca el servicio en primer plano para [turnoId]. La UI ya pidió el
     * permiso de ubicación; si igual falta, el servicio lo reporta en
     * [error] y se detiene sin crashear.
     */
    fun iniciar(contexto: Context, turnoId: String) {
        this.turnoId = turnoId
        error = null
        val intent = Intent(contexto, ServicioUbicacion::class.java)
            .putExtra(ServicioUbicacion.EXTRA_TURNO_ID, turnoId)
        try {
            ContextCompat.startForegroundService(contexto, intent)
        } catch (e: Exception) {
            activo = false
            error = "No se pudo iniciar el compartir ubicación: ${e.message ?: "error del sistema"}"
        }
    }

    /** Detiene el servicio y limpia el estado visible. */
    fun detener(contexto: Context) {
        try {
            contexto.stopService(Intent(contexto, ServicioUbicacion::class.java))
        } catch (e: Exception) {
            // Si el sistema ya lo detuvo, no hay nada que limpiar fuera.
        }
        activo = false
        turnoId = null
    }
}

/**
 * Servicio en primer plano (tipo location) que comparte la posición del
 * conductor solo durante su turno: escucha GPS + red con LocationManager y
 * envía cada ~8 segundos o 15 metros a ApiCliente.enviarPosicion.
 * Notificación persistente en español con botón «Detener».
 *
 * Requiere en AndroidManifest.xml:
 *  - permisos FOREGROUND_SERVICE y FOREGROUND_SERVICE_LOCATION
 *  - <service android:name=".ubicacion.ServicioUbicacion"
 *        android:exported="false"
 *        android:foregroundServiceType="location" />
 */
class ServicioUbicacion : Service(), LocationListener {

    private var gestorUbicacion: LocationManager? = null
    private var alcance: CoroutineScope? = null
    private var turnoIdActual: String? = null
    private var ultimoEnvioMs: Long = 0L
    private var ultimaPosicionEnviada: Location? = null

    override fun onCreate() {
        super.onCreate()
        crearCanalNotificacion()
        alcance = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACCION_DETENER) {
            detenerTodo()
            stopSelf()
            return START_NOT_STICKY
        }

        val turnoId = intent?.getStringExtra(EXTRA_TURNO_ID)
            ?: EstadoUbicacion.turnoId
        if (turnoId.isNullOrBlank()) {
            EstadoUbicacion.activo = false
            EstadoUbicacion.error =
                "No hay un turno activo para compartir ubicación. Inicia tu turno primero."
            stopSelf()
            return START_NOT_STICKY
        }
        turnoIdActual = turnoId
        EstadoUbicacion.turnoId = turnoId

        // La notificación persistente va primero: en Android 12+ un servicio
        // en primer plano que no la muestra a tiempo hace crashear la app.
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    ID_NOTIFICACION, crearNotificacion(),
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION,
                )
            } else {
                startForeground(ID_NOTIFICACION, crearNotificacion())
            }
        } catch (e: Exception) {
            EstadoUbicacion.activo = false
            EstadoUbicacion.error =
                "Android no permitió compartir ubicación en segundo plano. " +
                    "Revisa el permiso de ubicación de WasiLimpia."
            stopSelf()
            return START_NOT_STICKY
        }

        if (!tienePermisoUbicacion()) {
            EstadoUbicacion.activo = false
            EstadoUbicacion.error =
                "Falta el permiso de ubicación. Actívalo para compartir tu posición en el turno."
            detenerTodo()
            stopSelf()
            return START_NOT_STICKY
        }

        val gestor = getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        if (gestor == null) {
            EstadoUbicacion.activo = false
            EstadoUbicacion.error = "Este celular no ofrece servicio de ubicación."
            detenerTodo()
            stopSelf()
            return START_NOT_STICKY
        }
        gestorUbicacion = gestor

        val gpsActivo = gestor.isProviderEnabled(LocationManager.GPS_PROVIDER)
        val redActiva = gestor.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
        if (!gpsActivo && !redActiva) {
            EstadoUbicacion.activo = false
            EstadoUbicacion.error =
                "El GPS está apagado. Activa la ubicación del celular para compartir tu posición."
            detenerTodo()
            stopSelf()
            return START_NOT_STICKY
        }
        if (!gpsActivo) {
            EstadoUbicacion.error =
                "GPS apagado: se usa la ubicación por red, menos precisa. Activa el GPS si puedes."
        }

        try {
            if (gpsActivo) {
                gestor.requestLocationUpdates(
                    LocationManager.GPS_PROVIDER, INTERVALO_MS, DISTANCIA_M, this,
                )
            }
            if (redActiva) {
                gestor.requestLocationUpdates(
                    LocationManager.NETWORK_PROVIDER, INTERVALO_MS, DISTANCIA_M, this,
                )
            }
            // Última posición conocida para no esperar el primer fix en blanco.
            val conocida = listOf(
                LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER,
            ).mapNotNull { proveedor ->
                try {
                    gestor.getLastKnownLocation(proveedor)
                } catch (e: SecurityException) {
                    null
                }
            }.maxByOrNull { it.time }
            if (conocida != null) onLocationChanged(conocida)
        } catch (e: SecurityException) {
            EstadoUbicacion.activo = false
            EstadoUbicacion.error =
                "Falta el permiso de ubicación. Actívalo para compartir tu posición en el turno."
            detenerTodo()
            stopSelf()
            return START_NOT_STICKY
        } catch (e: Exception) {
            EstadoUbicacion.activo = false
            EstadoUbicacion.error =
                "No se pudo escuchar el GPS: ${e.message ?: "error del sistema"}"
            detenerTodo()
            stopSelf()
            return START_NOT_STICKY
        }

        EstadoUbicacion.activo = true
        // Si Android mata el proceso, reinicia el servicio con el mismo turno.
        return START_STICKY
    }

    override fun onLocationChanged(ubicacion: Location) {
        val velocidad = if (ubicacion.hasSpeed()) ubicacion.speed * 3.6 else null
        EstadoUbicacion.lat = ubicacion.latitude
        EstadoUbicacion.lng = ubicacion.longitude
        EstadoUbicacion.velocidadKmh = velocidad
        EstadoUbicacion.precisionM =
            if (ubicacion.hasAccuracy()) ubicacion.accuracy.toDouble() else null

        // GPS + red pueden avisar casi a la vez: enviar cada ~8 s o si el
        // camión se movió 15 m desde el último envío, lo que pase primero.
        val ahora = System.currentTimeMillis()
        val anterior = ultimaPosicionEnviada
        val seMovio = anterior == null || ubicacion.distanceTo(anterior) >= DISTANCIA_M
        if (anterior != null && !seMovio && ahora - ultimoEnvioMs < INTERVALO_MS) return

        val turnoId = turnoIdActual ?: EstadoUbicacion.turnoId ?: return
        ultimoEnvioMs = ahora
        ultimaPosicionEnviada = Location(ubicacion)
        val rumbo = if (ubicacion.hasBearing()) ubicacion.bearing.toDouble() else 0.0
        alcance?.launch {
            try {
                ApiCliente.enviarPosicion(
                    turnoId = turnoId,
                    lat = ubicacion.latitude,
                    lng = ubicacion.longitude,
                    velocidadKmh = velocidad ?: 0.0,
                    rumbo = rumbo,
                    precisionM = EstadoUbicacion.precisionM ?: 0.0,
                )
                EstadoUbicacion.ultimoEnvio =
                    SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
                if (EstadoUbicacion.error?.startsWith("No se pudo enviar") == true) {
                    EstadoUbicacion.error = null
                }
            } catch (e: Exception) {
                // No se detiene el turno por un envío fallido: el siguiente
                // intento sale en ~8 s y el error queda visible en pantalla.
                EstadoUbicacion.error =
                    "No se pudo enviar tu ubicación (${e.message ?: "sin conexión"}). " +
                        "Se reintenta solo; revisa tu internet."
            }
        }
    }

    override fun onProviderDisabled(proveedor: String) {
        if (proveedor == LocationManager.GPS_PROVIDER) {
            EstadoUbicacion.error =
                "El GPS se apagó. Activa la ubicación del celular para seguir compartiendo tu posición."
        }
    }

    override fun onProviderEnabled(proveedor: String) {
        if (proveedor == LocationManager.GPS_PROVIDER &&
            EstadoUbicacion.error?.contains("GPS") == true
        ) {
            EstadoUbicacion.error = null
        }
    }

    @Deprecated("Requerido por LocationListener en versiones antiguas")
    override fun onStatusChanged(proveedor: String?, estado: Int, extras: Bundle?) {
        // Sin uso: el estado visible sale de onLocationChanged/onProvider*.
    }

    override fun onDestroy() {
        detenerTodo()
        alcance?.cancel()
        alcance = null
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun detenerTodo() {
        try {
            gestorUbicacion?.removeUpdates(this)
        } catch (e: Exception) {
            // Ya estaba detenido.
        }
        gestorUbicacion = null
        EstadoUbicacion.activo = false
        try {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } catch (e: Exception) {
            // El servicio puede no haber llegado a primer plano.
        }
    }

    private fun tienePermisoUbicacion(): Boolean =
        ContextCompat.checkSelfPermission(
            this, Manifest.permission.ACCESS_FINE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(
                this, Manifest.permission.ACCESS_COARSE_LOCATION,
            ) == PackageManager.PERMISSION_GRANTED

    private fun crearCanalNotificacion() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val canal = NotificationChannel(
            ID_CANAL, "Turno en vivo", NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = "Aviso persistente mientras compartes tu ubicación en tu turno."
        }
        val gestor = getSystemService(NotificationManager::class.java)
        gestor?.createNotificationChannel(canal)
    }

    private fun crearNotificacion(): Notification {
        val abrirApp = packageManager.getLaunchIntentForPackage(packageName)
        val intencionAbrir = if (abrirApp != null) {
            PendingIntent.getActivity(
                this, 0, abrirApp,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
        } else {
            null
        }
        val intencionDetener = PendingIntent.getService(
            this, 1,
            Intent(this, ServicioUbicacion::class.java).setAction(ACCION_DETENER),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, ID_CANAL)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle("WasiLimpia · Turno activo")
            .setContentText("Compartiendo tu ubicación con los vecinos de tu ruta.")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(intencionAbrir)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Detener", intencionDetener)
            .build()
    }

    companion object {
        const val EXTRA_TURNO_ID = "turnoId"
        private const val ACCION_DETENER = "pe.wasilimpia.DETENER_UBICACION"
        private const val ID_CANAL = "turno_en_vivo"
        private const val ID_NOTIFICACION = 1001
        private const val INTERVALO_MS = 8_000L
        private const val DISTANCIA_M = 15f

        fun iniciar(contexto: Context, turnoId: String) =
            EstadoUbicacion.iniciar(contexto, turnoId)

        fun detener(contexto: Context) = EstadoUbicacion.detener(contexto)
    }
}
