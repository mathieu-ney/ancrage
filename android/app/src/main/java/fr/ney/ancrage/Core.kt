package fr.ney.ancrage

import android.content.Context
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.javascriptengine.JavaScriptSandbox
import com.google.common.util.concurrent.ListenableFuture
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ExecutionException
import java.net.HttpURLConnection
import java.net.URL

/* The rules of Ancrage, run as the app runs them: its "ancrage-core" script, then assets/widget.js on top, in Android's JavaScript
   sandbox (the V8 of the system WebView); where that sandbox does not answer (seen on an Android 14 phone) or is missing, in a
   WebView kept off screen, the same V8 by another way. The core is the site's when fetched (at most once a day: a deploy reaches the widget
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
        val glue = asset("widget.js")
        val cores = listOfNotNull(fetched.takeIf { it.exists() }?.readText(), asset("core.js"))
        var error: Exception? = null
        for (core in cores) {
            try {
                val out = eval("$core\n$glue\nAncrageWidget.fits() ? $call : 'unfit'")
                if (out != "unfit") return JSONObject(out)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Stuck) {
                throw e // the engine, not the core: the other core would wait as long
            } catch (e: Exception) { error = e } // the fetched core may not suit this widget.js: the built-in one next
        }
        throw error ?: IllegalStateException("ancrage-core incompatible")
    }

    /* Android allows one connected sandbox per process: one at a time here, whichever worker or screen asks. And never cancelled once
       started: the library's flag "a sandbox is connected" stays up for good when a connection is cancelled midway (until the process dies).
       But never waited for without end either: a connection or a run that does not come back in time is given up on (Stuck), else the
       lock stayed taken and every refresh after it waited behind it, the widget stuck on « Actualisation… » until the process died. */
    private suspend fun eval(code: String): String = sandboxLock.withLock {
        withContext(NonCancellable) {
            val store = Store(context)
            // the sandbox stuck lately: the WebView straight away for a day (no 20 s lost on each run), then the sandbox tried again
            val stuckLately = System.currentTimeMillis() - store.sandboxStuckAt < 86_400_000L
            if (!stuckLately && JavaScriptSandbox.isSupported()) try {
                return@withContext sandboxEval(code).also { store.engine = null }
            } catch (_: Stuck) {
                store.sandboxStuckAt = System.currentTimeMillis()
            }
            webEval(code).also { store.engine = "WebView" }
        }
    }

    private suspend fun sandboxEval(code: String): String {
        val sandbox = connect()
        try {
            return sandbox.createIsolate().use { within(RUN_MS, it.evaluateJavaScriptAsync(code)) }
        } finally { sandbox.close() } // a run still going fails with it
    }

    /* The same code in a WebView off screen, on the main thread as a WebView must be. Its errors come back as text (« error: … »), as
       evaluateJavascript gives no other way; the value comes as JSON, decoded here. */
    private suspend fun webEval(code: String): String = withContext(Dispatchers.Main) {
        val web = WebView(context.applicationContext)
        try {
            web.settings.javaScriptEnabled = true
            val out = withTimeoutOrNull(RUN_MS) {
                suspendCancellableCoroutine<Unit> { cont ->
                    web.webViewClient = object : WebViewClient() {
                        override fun onPageFinished(view: WebView, url: String?) { if (cont.isActive) cont.resume(Unit) }
                    }
                    web.loadDataWithBaseURL(null, "<!DOCTYPE html><html></html>", "text/html", "utf-8", null)
                }
                suspendCancellableCoroutine<String?> { cont ->
                    web.evaluateJavascript("(function(){try{return String((0,eval)(${q(code)}))}catch(e){return 'error: '+e}})()") {
                        if (cont.isActive) cont.resume(it)
                    }
                }
            } ?: throw Stuck()
            val text = JSONArray("[$out]").opt(0) as? String ?: throw IllegalStateException("WebView : pas de réponse")
            if (text.startsWith("error: ")) throw IllegalStateException(text.removePrefix("error: "))
            text
        } finally { web.destroy() }
    }

    // a connection late to come is not cancelled (see above) but kept, and waited for again by the next run: asking for another one
    // meanwhile would fail (« Binding to already bound service »)
    private suspend fun connect(): JavaScriptSandbox {
        val future = connecting ?: JavaScriptSandbox.createConnectedInstanceAsync(context.applicationContext).also { connecting = it }
        return try {
            within(CONNECT_MS, future).also { connecting = null }
        } catch (e: Stuck) {
            throw e
        } catch (e: Exception) {
            connecting = null; throw e
        }
    }

    // the future's value, or Stuck when it takes longer than ms; the future itself is left as it is (not cancelled)
    private suspend fun <T> within(ms: Long, future: ListenableFuture<T>): T = withTimeoutOrNull(ms) {
        suspendCancellableCoroutine { cont ->
            future.addListener({
                cont.resumeWith(try { Result.success(future.get()) } catch (e: ExecutionException) { Result.failure(e.cause ?: e) }
                    catch (e: Exception) { Result.failure(e) })
            }, Runnable::run)
        }
    } ?: throw Stuck()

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

    class Stuck : Exception("Le moteur JavaScript d'Android ne répond pas : nouvel essai à la prochaine actualisation.")

    companion object {
        const val SITE = "https://ancrage-tasks.web.app/ancrage.html"
        private const val CONNECT_MS = 20_000L
        private const val RUN_MS = 30_000L
        private val sandboxLock = Mutex()
        @Volatile private var connecting: ListenableFuture<JavaScriptSandbox>? = null
        private fun q(s: String) = JSONObject.quote(s)
    }
}
