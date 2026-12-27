package app.beamodel

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.core.graphics.Insets
import androidx.core.graphics.toColorInt
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible
import androidx.fragment.app.FragmentActivity
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

class MainActivity : FragmentActivity() {
    private lateinit var prefs: Prefs
    private lateinit var root: View
    private lateinit var holder: FrameLayout
    private lateinit var form: View
    private var web: WebView? = null
    private var chooser: ValueCallback<Array<Uri>>? = null
    private var failed = false
    private var unlocked = false
    private var leftAt = 0L
    private var pendingPath: String? = null

    private val pickImages = registerForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(12)) { give(it) }
    private val pickImage = registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { give(listOfNotNull(it)) }
    private val pickFile = registerForActivityResult(ActivityResultContracts.OpenDocument()) { give(listOfNotNull(it)) }
    private val askNotify = registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    private fun give(uris: List<Uri>) {
        chooser?.onReceiveValue(uris.toTypedArray())
        chooser = null
    }

    override fun onCreate(state: Bundle?) {
        enableEdgeToEdge(SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT), SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT))
        super.onCreate(state)
        prefs = Prefs(this)
        secure(prefs.noScreenshots)
        setContentView(R.layout.main)
        root = findViewById(R.id.root)
        holder = findViewById(R.id.web_holder)
        form = findViewById(R.id.form)
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, i ->
            val b: Insets = i.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(b.left, b.top, b.right, b.bottom)
            WindowInsetsCompat.CONSUMED
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val w = web
                if (!form.isVisible && w != null && w.canGoBack()) w.goBack() else moveTaskToBack(true)
            }
        })
        readIntent(intent)
        if (prefs.server.isEmpty()) showConnect() else start()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        readIntent(intent)
        pendingPath?.let { p -> if (web != null && !failed) { web?.loadUrl(prefs.server + "/#" + p); pendingPath = null } }
    }

    /** Las notificaciones abren una pantalla concreta. Solo se admiten rutas internas conocidas. */
    private fun readIntent(i: Intent?) {
        pendingPath = i?.getStringExtra("path")?.takeIf { it.matches(Regex("/(avatar|sesion|fotos|estilos|videos)(/[A-Za-z0-9_-]{8,40})?")) }
    }

    override fun onStart() {
        super.onStart()
        App.visible = true
        if (prefs.lock && prefs.server.isNotEmpty() && (!unlocked || SystemClock.elapsedRealtime() - leftAt > 60_000)) {
            unlocked = false
            holder.visibility = View.INVISIBLE
            unlock()
        }
    }

    override fun onStop() {
        App.visible = false
        leftAt = SystemClock.elapsedRealtime()
        CookieManager.getInstance().flush()
        super.onStop()
    }

    override fun onDestroy() {
        web?.destroy()
        web = null
        super.onDestroy()
    }

    /* ── Pantallas propias ── */
    private fun panel(title: Int, text: Int, action: Int, url: Boolean, change: Boolean, run: () -> Unit) {
        findViewById<TextView>(R.id.title).setText(title)
        findViewById<TextView>(R.id.text).setText(text)
        findViewById<Button>(R.id.action).apply { setText(action); setOnClickListener { run() } }
        findViewById<Button>(R.id.change).apply { isVisible = change; setOnClickListener { showConnect() } }
        findViewById<EditText>(R.id.url).isVisible = url
        form.isVisible = true
        root.setBackgroundColor(ContextCompat.getColor(this, R.color.paper))
    }

    private fun showConnect() {
        val field = findViewById<EditText>(R.id.url)
        field.setText(prefs.server)
        val go = {
            val o = Net.origin(field.text.toString())
            if (o == null) field.error = "Tiene que ser una dirección https, como la que da Tailscale"
            else {
                if (o != prefs.server) { CookieManager.getInstance().removeAllCookies(null); prefs.since = 0 }
                prefs.server = o
                unlocked = true
                start()
            }
        }
        field.setOnEditorActionListener { _, id, _ -> if (id == EditorInfo.IME_ACTION_DONE || id == EditorInfo.IME_NULL) { go(); true } else false }
        panel(R.string.connect_title, R.string.connect_text, R.string.connect_button, url = true, change = false) { go() }
    }

    private fun showOffline() = panel(R.string.offline_title, R.string.offline_text, R.string.retry, url = false, change = true) { start() }

    /* ── WebView ── */
    @SuppressLint("SetJavaScriptEnabled")
    private fun start() {
        failed = false
        val origin = prefs.server
        web?.let { holder.removeView(it); it.destroy() }
        val w = WebView(this)
        web = w
        w.setBackgroundColor(Color.TRANSPARENT)
        w.overScrollMode = View.OVER_SCROLL_NEVER
        w.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(false)
            setGeolocationEnabled(false)
            userAgentString = "$userAgentString BeAModelAndroid/${BuildConfig.VERSION_NAME}"
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, false)
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        // Canal con la página, limitado por el sistema al origen exacto del servidor
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(w, "BeAModelNative", setOf(origin)) { _, m, source, main, _ -> if (main && source.toString().trimEnd('/') == origin) m.data?.let(::onMessage) }
        }
        w.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
                if (r.url.toString() == origin || r.url.toString().startsWith("$origin/")) return false
                if (r.url.scheme == "https" && r.hasGesture()) try { startActivity(Intent(Intent.ACTION_VIEW, r.url).addCategory(Intent.CATEGORY_BROWSABLE)) } catch (_: ActivityNotFoundException) { }
                return true
            }

            override fun onReceivedError(v: WebView, r: WebResourceRequest, e: WebResourceError) { if (r.isForMainFrame) { failed = true; showOffline() } }

            override fun onPageFinished(v: WebView, url: String) { if (!failed) { form.isVisible = false; if (!prefs.lock || unlocked) holder.isVisible = true } }

            override fun onRenderProcessGone(v: WebView, d: android.webkit.RenderProcessGoneDetail): Boolean { holder.removeView(v); v.destroy(); if (web === v) web = null; showOffline(); return true }
        }
        w.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(v: WebView, cb: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean {
                chooser?.onReceiveValue(null)
                chooser = cb
                val types = p.acceptTypes.filter { it.isNotBlank() }
                try {
                    when {
                        types.isNotEmpty() && types.all { it.startsWith("image/") } -> PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly).let { if (p.mode == FileChooserParams.MODE_OPEN_MULTIPLE) pickImages.launch(it) else pickImage.launch(it) }
                        types.any { it.startsWith("audio") } -> pickFile.launch(arrayOf("audio/*"))
                        else -> pickFile.launch(arrayOf("application/json", "text/*", "application/octet-stream"))
                    }
                } catch (_: ActivityNotFoundException) { chooser = null; return false }
                return true
            }
        }
        w.setDownloadListener { url, _, disposition, mime, _ ->
            if (url.startsWith("$origin/api/")) { DownloadWorker.enqueue(this, url.removePrefix(origin), disposition, mime); Toast.makeText(this, "Descargando", Toast.LENGTH_SHORT).show() }
        }
        holder.addView(w, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        w.loadUrl(origin + "/" + (pendingPath?.let { "#$it" } ?: ""))
        pendingPath = null
    }

    private fun onMessage(raw: String) {
        val m = try { JSONObject(raw) } catch (_: Exception) { return }
        when (m.optString("type")) {
            "jobs" -> { if (Build.VERSION.SDK_INT >= 33 && prefs.notifyDone) askNotify.launch(Manifest.permission.POST_NOTIFICATIONS); WatchWorker.enqueue(this) }
            "notify" -> { prefs.notifyDone = m.optBoolean("finish", true); prefs.notifyError = m.optBoolean("error", true) }
            "theme" -> try {
                val c = m.optString("bg").toColorInt()
                root.setBackgroundColor(c)
                val light = (Color.red(c) * 0.3 + Color.green(c) * 0.59 + Color.blue(c) * 0.11) > 140
                WindowCompat.getInsetsController(window, root).apply { isAppearanceLightStatusBars = light; isAppearanceLightNavigationBars = light }
            } catch (_: IllegalArgumentException) { }
            "save" -> { val t = m.optString("text"); if (t.length < 2_000_000) Files.saveText(this, "estilos-beamodel.json", t) }
            "lock" -> lockDialog()
        }
    }

    /* ── Bloqueo ── */
    private fun lockDialog() {
        val on = booleanArrayOf(prefs.lock, prefs.noScreenshots)
        AlertDialog.Builder(this).setTitle("Protección en este móvil")
            .setMultiChoiceItems(arrayOf("Pedir huella o PIN al abrir", "Impedir capturas de pantalla"), on) { _, i, v -> on[i] = v }
            .setNegativeButton("Cancelar", null)
            .setPositiveButton("Guardar") { _, _ ->
                if (on[0] && BiometricManager.from(this).canAuthenticate(BIOMETRIC_WEAK or DEVICE_CREDENTIAL) != BiometricManager.BIOMETRIC_SUCCESS) { Toast.makeText(this, "Configura antes una huella o un PIN en el móvil", Toast.LENGTH_LONG).show(); on[0] = false }
                prefs.lock = on[0]; unlocked = true; prefs.noScreenshots = on[1]; secure(on[1])
            }.show()
    }

    private fun secure(on: Boolean) { if (on) window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE) else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE) }

    private fun unlock() {
        panel(R.string.app_name, R.string.unlock, R.string.unlock, url = false, change = false) { unlock() }
        BiometricPrompt(this, ContextCompat.getMainExecutor(this), object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(r: BiometricPrompt.AuthenticationResult) { unlocked = true; if (failed || web == null) start() else { form.isVisible = false; holder.isVisible = true } }
        }).authenticate(BiometricPrompt.PromptInfo.Builder().setTitle("BeAModel").setSubtitle("Desbloquea para ver tus fotos").setAllowedAuthenticators(BIOMETRIC_WEAK or DEVICE_CREDENTIAL).build())
    }
}
