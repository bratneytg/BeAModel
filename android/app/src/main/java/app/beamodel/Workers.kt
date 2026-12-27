package app.beamodel

import android.Manifest
import android.app.PendingIntent
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.widget.Toast
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit

private val ONLINE = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

object Notes {
    fun show(c: Context, channel: String, id: Int, title: String, text: String, path: String?) {
        if (channel == App.DONE && App.visible) return
        if (Build.VERSION.SDK_INT >= 33 && ActivityCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val open = Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP).apply { path?.let { putExtra("path", it) } }
        val n = NotificationCompat.Builder(c, channel).setSmallIcon(R.drawable.ic_note).setColor(0xFF2447F9.toInt()).setContentTitle(title).setContentText(text).setAutoCancel(true)
            // En la pantalla de bloqueo no se ve el contenido
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)).build()
        NotificationManagerCompat.from(c).notify(id, n)
    }
}

/** Vigila los trabajos del servidor mientras la app no está delante y avisa al terminar. */
class WatchWorker(c: Context, p: WorkerParameters) : CoroutineWorker(c, p) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val prefs = Prefs(applicationContext)
        if (prefs.server.isEmpty()) return@withContext Result.success()
        val end = System.currentTimeMillis() + 8 * 60_000
        val photos = HashMap<String, Int>()
        try {
            while (!isStopped && System.currentTimeMillis() < end) {
                val c = Net.open(prefs.server, "/api/jobs/wait?since=${prefs.since}")
                val j = try { when (c.responseCode) { 200 -> JSONObject(c.inputStream.bufferedReader().readText()); 401 -> return@withContext Result.success(); else -> throw IOException() } } finally { c.disconnect() }
                val done = j.getJSONArray("finished")
                val first = prefs.since == 0L
                for (i in 0 until done.length()) {
                    val x = done.getJSONObject(i)
                    prefs.since = maxOf(prefs.since, x.getLong("finished"))
                    if (first && j.getLong("now") - x.getLong("finished") > 120_000) continue
                    val bad = x.getString("status") == "error"
                    if (bad && !prefs.notifyError || !bad && !prefs.notifyDone) continue
                    val type = x.getString("type"); val ref = x.optString("ref")
                    if (bad) Notes.show(applicationContext, App.DONE, x.getString("id").hashCode(), "No se pudo terminar", x.optString("error").ifEmpty { x.getString("title") }, null)
                    else if (type == "foto.local" || type == "foto.ia") { val t = x.getString("title").substringBeforeLast(": "); photos[t] = (photos[t] ?: 0) + 1; val n = photos[t]!!; Notes.show(applicationContext, App.DONE, t.hashCode(), t, if (n == 1) "1 foto lista" else "$n fotos listas", "/fotos") }
                    else Notes.show(applicationContext, App.DONE, x.getString("id").hashCode(), when (type) { "avatar" -> "Avatar listo"; "video" -> "Vídeo listo"; "inspiracion" -> "Estilo listo para usar"; else -> "Edición lista" }, x.getString("title"), when (type) { "avatar" -> "/avatar/$ref"; "video" -> "/videos"; "inspiracion" -> "/estilos"; else -> "/fotos" })
                }
                if (j.getInt("active") == 0 && done.length() == 0) return@withContext Result.success()
            }
        } catch (_: IOException) { return@withContext if (runAttemptCount < 8) Result.retry() else Result.success() }
        // Aún queda trabajo: otra ronda
        WorkManager.getInstance(applicationContext).enqueueUniqueWork(NAME, ExistingWorkPolicy.APPEND_OR_REPLACE, request())
        Result.success()
    }

    companion object {
        private const val NAME = "vigilar"
        private fun request() = OneTimeWorkRequestBuilder<WatchWorker>().setConstraints(ONLINE).setBackoffCriteria(BackoffPolicy.LINEAR, 30, TimeUnit.SECONDS).build()
        fun enqueue(c: Context) { WorkManager.getInstance(c).enqueueUniqueWork(NAME, ExistingWorkPolicy.KEEP, request()) }
    }
}

/** Sube lo compartido. Si no hay red, espera y reintenta. */
class UploadWorker(c: Context, p: WorkerParameters) : CoroutineWorker(c, p) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val server = Prefs(applicationContext).server
        val link = inputData.getString("link")
        val dir = inputData.getString("dir")?.let { File(applicationContext.cacheDir, "share/$it") }
        val fail = { m: String -> dir?.deleteRecursively(); Notes.show(applicationContext, App.FILES, (link ?: dir?.name).hashCode(), "No se pudo enviar", m, "/estilos"); Result.failure() }
        try {
            val c = Net.open(server, if (link != null) "/api/inspirations/link" else "/api/inspirations", "POST", 120_000)
            c.doOutput = true
            if (link != null) {
                c.setRequestProperty("Content-Type", "application/json")
                c.outputStream.use { it.write(JSONObject().put("text", link).toString().toByteArray()) }
            } else {
                val files = dir?.listFiles()?.sortedBy { it.name }.orEmpty()
                if (files.isEmpty()) return@withContext Result.success()
                val b = "bam${System.nanoTime()}"
                c.setRequestProperty("Content-Type", "multipart/form-data; boundary=$b")
                c.setChunkedStreamingMode(65536)
                c.outputStream.use { o ->
                    for (f in files) { o.write("--$b\r\nContent-Disposition: form-data; name=\"file\"; filename=\"${f.name}.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n".toByteArray()); f.inputStream().use { it.copyTo(o) }; o.write("\r\n".toByteArray()) }
                    o.write("--$b--\r\n".toByteArray())
                }
            }
            val code = c.responseCode
            val msg = if (code >= 400) try { JSONObject(c.errorStream?.bufferedReader()?.readText() ?: "{}").optString("error") } catch (_: Exception) { "" } else ""
            c.disconnect()
            when {
                code in 200..299 -> { dir?.deleteRecursively(); WatchWorker.enqueue(applicationContext); Result.success() }
                code == 401 -> fail("Abre la app e inicia sesión.")
                code in 400..499 && code != 429 -> fail(msg.ifEmpty { "El servidor no aceptó el archivo." })
                runAttemptCount < 10 -> Result.retry()
                else -> fail("El servidor no responde.")
            }
        } catch (_: IOException) { if (runAttemptCount < 10) Result.retry() else fail("No se llegó a tu servidor. ¿Está Tailscale activo?") }
    }

    companion object {
        private fun send(c: Context, d: Data) { WorkManager.getInstance(c).enqueue(OneTimeWorkRequestBuilder<UploadWorker>().setInputData(d).setConstraints(ONLINE).setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 15, TimeUnit.SECONDS).build()) }
        fun link(c: Context, text: String) = send(c, Data.Builder().putString("link", text).build())
        fun photos(c: Context, dir: String) = send(c, Data.Builder().putString("dir", dir).build())
    }
}

/** Descarga con la sesión de la app y guarda en la galería, sin pedir permisos de almacenamiento. */
class DownloadWorker(c: Context, p: WorkerParameters) : CoroutineWorker(c, p) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val path = inputData.getString("path") ?: return@withContext Result.failure()
        val name = inputData.getString("name") ?: "BeAModel"
        val mime = inputData.getString("mime") ?: "application/octet-stream"
        try {
            val c = Net.open(Prefs(applicationContext).server, path, readMs = 300_000)
            if (c.responseCode != 200) { c.disconnect(); return@withContext bad(name) }
            Files.save(applicationContext, name, mime) { o -> c.inputStream.use { it.copyTo(o) } }
            c.disconnect()
            Notes.show(applicationContext, App.FILES, name.hashCode(), "Guardado en el móvil", name, null)
            Result.success()
        } catch (_: IOException) { if (runAttemptCount < 4) Result.retry() else bad(name) }
    }

    private fun bad(n: String): Result { Notes.show(applicationContext, App.FILES, n.hashCode(), "No se pudo descargar", n, null); return Result.failure() }

    companion object {
        fun enqueue(c: Context, path: String, disposition: String?, mime: String?) {
            val name = Regex("filename=\"?([^\";]+)").find(disposition ?: "")?.groupValues?.get(1)?.replace(Regex("[^\\w. -]"), "_")?.take(80) ?: "BeAModel"
            WorkManager.getInstance(c).enqueue(OneTimeWorkRequestBuilder<DownloadWorker>().setInputData(Data.Builder().putString("path", path).putString("name", name).putString("mime", mime?.substringBefore(';')).build()).setConstraints(ONLINE).build())
        }
    }
}

object Files {
    fun save(c: Context, name: String, mime: String, write: (java.io.OutputStream) -> Unit) {
        val (base, folder) = when {
            mime.startsWith("image/") -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI to Environment.DIRECTORY_PICTURES
            mime.startsWith("video/") -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI to Environment.DIRECTORY_MOVIES
            else -> (if (Build.VERSION.SDK_INT >= 29) MediaStore.Downloads.EXTERNAL_CONTENT_URI else null) to Environment.DIRECTORY_DOWNLOADS
        }
        if (Build.VERSION.SDK_INT < 29 || base == null) { // Android 9: carpeta propia de la app, visible por USB
            File(c.getExternalFilesDir(folder), name).outputStream().use(write); return
        }
        val v = ContentValues().apply { put(MediaStore.MediaColumns.DISPLAY_NAME, name); put(MediaStore.MediaColumns.MIME_TYPE, mime); put(MediaStore.MediaColumns.RELATIVE_PATH, "$folder/BeAModel"); put(MediaStore.MediaColumns.IS_PENDING, 1) }
        val uri: Uri = c.contentResolver.insert(base, v) ?: throw IOException("sin espacio")
        try { c.contentResolver.openOutputStream(uri)?.use(write) ?: throw IOException(); v.clear(); v.put(MediaStore.MediaColumns.IS_PENDING, 0); c.contentResolver.update(uri, v, null, null) } catch (e: IOException) { c.contentResolver.delete(uri, null, null); throw e }
    }

    fun saveText(c: Context, name: String, text: String) { try { save(c, name, "application/json") { it.write(text.toByteArray()) }; Toast.makeText(c, "Guardado en Descargas", Toast.LENGTH_SHORT).show() } catch (_: IOException) { Toast.makeText(c, "No se pudo guardar", Toast.LENGTH_SHORT).show() } }
}
