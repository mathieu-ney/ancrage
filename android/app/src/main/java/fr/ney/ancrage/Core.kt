package fr.ney.ancrage

import android.content.Context
import androidx.concurrent.futures.await
import androidx.javascriptengine.JavaScriptSandbox
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/* The rules of Ancrage, run as the app runs them: its "ancrage-core" script, then assets/widget.js on top, in Android's JavaScript
   sandbox (the V8 of the system WebView). The core is the site's when fetched (at most once a day: a deploy reaches the widget
   without a new APK), else the copy built into the APK. */
class Core(private val context: Context) {
    private val fetched = File(context.filesDir, "core.js")

    /** Today in every space, as JSON (see AncrageWidget.view). */
    suspend fun view(json: String, today: String, now: Long): JSONObject =
        run("AncrageWidget.view(${q(json)}, ${q(today)}, $now)")

    /** Task finished or reopened, as JSON (see AncrageWidget.set). */
    suspend fun set(json: String, space: String, task: String, done: Boolean, today: String, now: Long): JSONObject =
        run("AncrageWidget.set(${q(json)}, ${q(space)}, ${q(task)}, $done, ${q(today)}, $now)")

    private suspend fun run(call: String): JSONObject {
        if (!JavaScriptSandbox.isSupported()) throw Unsupported()
        val glue = asset("widget.js")
        val cores = listOfNotNull(fetched.takeIf { it.exists() }?.readText(), asset("core.js"))
        var error: Exception? = null
        for (core in cores) {
            try {
                val out = eval("$core\n$glue\nAncrageWidget.fits() ? $call : 'unfit'")
                if (out != "unfit") return JSONObject(out)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) { error = e } // the fetched core may not suit this widget.js: the built-in one next
        }
        throw error ?: IllegalStateException("ancrage-core incompatible")
    }

    /* Android allows one connected sandbox per process: one at a time here, whichever worker or screen asks. And never cancelled once
       started: the library's flag "a sandbox is connected" stays up for good when a connection is cancelled midway (until the process dies). */
    private suspend fun eval(code: String): String = sandboxLock.withLock {
        withContext(NonCancellable) {
            val sandbox = JavaScriptSandbox.createConnectedInstanceAsync(context.applicationContext).await()
            try {
                sandbox.createIsolate().use { it.evaluateJavaScriptAsync(code).await() }
            } finally { sandbox.close() }
        }
    }

    private fun asset(name: String) = context.assets.open(name).bufferedReader().use { it.readText() }

    /** The site's core, when the last fetch is more than a day old; kept only when the widget runs with it. */
    suspend fun refresh() = withContext(Dispatchers.IO) {
        val store = Store(context)
        if (System.currentTimeMillis() - store.coreAt < 86_400_000L) return@withContext
        try {
            val conn = URL(SITE).openConnection() as HttpURLConnection
            conn.connectTimeout = 10_000; conn.readTimeout = 20_000
            val html = conn.inputStream.bufferedReader().use { it.readText() }
            val core = Regex("""<script id="ancrage-core">([\s\S]*?)</script>""").find(html)?.groupValues?.get(1) ?: return@withContext
            val ok = eval("$core\n${asset("widget.js")}\nString(AncrageWidget.fits())") == "true"
            if (ok) fetched.writeText(core)
            store.coreAt = System.currentTimeMillis()
        } catch (_: Exception) {} // offline: tried again at the next refresh
    }

    class Unsupported : Exception("Le moteur JavaScript d'Android (WebView) est trop ancien : mettez à jour Android System WebView.")

    companion object {
        const val SITE = "https://ancrage-tasks.web.app/ancrage.html"
        private val sandboxLock = Mutex()
        private fun q(s: String) = JSONObject.quote(s)
    }
}
