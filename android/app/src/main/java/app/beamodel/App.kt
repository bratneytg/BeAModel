package app.beamodel

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.net.Uri
import android.webkit.CookieManager
import androidx.core.content.edit
import java.net.HttpURLConnection
import java.net.URL

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(DONE, "Trabajos terminados", NotificationManager.IMPORTANCE_DEFAULT))
        nm.createNotificationChannel(NotificationChannel(FILES, "Envíos y descargas", NotificationManager.IMPORTANCE_LOW))
    }

    companion object {
        const val DONE = "terminados"
        const val FILES = "archivos"

        /** Con la app delante no hacen falta avisos: ya se ve en pantalla. */
        @Volatile var visible = false
    }
}

/** Ajustes propios de la app. No guarda contraseñas: la sesión vive en la cookie HttpOnly del WebView. */
class Prefs(c: Context) {
    private val p = c.getSharedPreferences("beamodel", Context.MODE_PRIVATE)
    var server: String
        get() = p.getString("server", "") ?: ""
        set(v) = p.edit { putString("server", v) }
    var lock: Boolean
        get() = p.getBoolean("lock", false)
        set(v) = p.edit { putBoolean("lock", v) }
    var noScreenshots: Boolean
        get() = p.getBoolean("secure", false)
        set(v) = p.edit { putBoolean("secure", v) }
    var notifyDone: Boolean
        get() = p.getBoolean("done", true)
        set(v) = p.edit { putBoolean("done", v) }
    var notifyError: Boolean
        get() = p.getBoolean("error", true)
        set(v) = p.edit { putBoolean("error", v) }
    var since: Long
        get() = p.getLong("since", 0)
        set(v) = p.edit { putLong("since", v) }
}

object Net {
    /** Solo https y sin usuario ni ruta: se queda con el origen. */
    fun origin(raw: String): String? {
        val t = raw.trim().trimEnd('/')
        if (t.isEmpty()) return null
        val u = Uri.parse(if (t.contains("://")) t else "https://$t")
        val host = u.host
        if (!u.scheme.equals("https", true) || host.isNullOrBlank() || !host.contains('.') || u.userInfo != null) return null
        return "https://${host.lowercase()}" + if (u.port > 0 && u.port != 443) ":${u.port}" else ""
    }

    /** Conexión con la misma sesión que el WebView. Nunca sigue redirecciones a otro sitio. */
    fun open(server: String, path: String, method: String = "GET", readMs: Int = 60_000): HttpURLConnection {
        require(path.startsWith("/api/"))
        val c = URL(server + path).openConnection() as HttpURLConnection
        c.requestMethod = method
        c.connectTimeout = 15_000
        c.readTimeout = readMs
        c.instanceFollowRedirects = false
        c.setRequestProperty("X-Bam", "1")
        c.setRequestProperty("User-Agent", "BeAModelAndroid/${BuildConfig.VERSION_NAME}")
        CookieManager.getInstance().getCookie(server)?.let { c.setRequestProperty("Cookie", it) }
        return c
    }
}
