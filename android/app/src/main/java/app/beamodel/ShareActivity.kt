package app.beamodel

import android.app.Activity
import android.content.ContentResolver
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.Toast
import androidx.core.content.IntentCompat
import java.io.File
import java.util.UUID
import kotlin.concurrent.thread

/** Recibe fotos o enlaces de otras apps y los manda al servidor en segundo plano. */
class ShareActivity : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        if (Prefs(this).server.isEmpty()) { say("Abre BeAModel y conecta tu servidor primero"); startActivity(Intent(this, MainActivity::class.java)); finish(); return }
        val i = intent
        val uris = when (i.action) {
            Intent.ACTION_SEND -> listOfNotNull(IntentCompat.getParcelableExtra(i, Intent.EXTRA_STREAM, Uri::class.java))
            Intent.ACTION_SEND_MULTIPLE -> IntentCompat.getParcelableArrayListExtra(i, Intent.EXTRA_STREAM, Uri::class.java) ?: emptyList()
            else -> emptyList()
            // Solo content:// de otras apps: nadie puede hacer que se envíen archivos internos
        }.filter { it.scheme == ContentResolver.SCHEME_CONTENT && it.authority?.startsWith(packageName) != true }.take(12)
        val text = i.getStringExtra(Intent.EXTRA_TEXT)?.take(2000)
        if (uris.isEmpty()) {
            if (text != null && text.contains("http")) { UploadWorker.link(applicationContext, text); say("Leyendo el estilo del enlace") } else say("Comparte una foto o un enlace")
            finish(); return
        }
        say(if (uris.size == 1) "Enviando la foto a tu servidor" else "Enviando ${uris.size} fotos a tu servidor")
        val app = applicationContext
        val resolver = contentResolver
        // Se copian ahora, mientras el permiso de lectura sigue vivo
        thread {
            val dir = File(app.cacheDir, "share/${UUID.randomUUID()}").apply { mkdirs() }
            uris.forEachIndexed { n, u ->
                val f = File(dir, "$n")
                val ok = try {
                    resolver.openInputStream(u)?.use { s -> f.outputStream().use { o -> val b = ByteArray(65536); var t = 0L; while (true) { val r = s.read(b); if (r < 0) break; t += r; if (t > MAX) return@use false; o.write(b, 0, r) }; t > 0 } } ?: false
                } catch (_: Exception) { false }
                if (!ok) f.delete()
            }
            if (dir.list().isNullOrEmpty()) dir.delete() else UploadWorker.photos(app, dir.name)
            runOnUiThread { finish() }
        }
    }

    private fun say(t: String) = Toast.makeText(applicationContext, t, Toast.LENGTH_SHORT).show()

    companion object { const val MAX = 25L * 1024 * 1024 }
}
