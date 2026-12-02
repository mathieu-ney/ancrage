package fr.ney.ancrage

import android.content.Context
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
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ExecutionException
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
            val sandbox = connect()
            try {
                sandbox.createIsolate().use { within(RUN_MS, it.evaluateJavaScriptAsync(code)) }
            } finally { sandbox.close() } // a run still going fails with it
        }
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

    class Unsupported : Exception("Le moteur JavaScript d'Android (WebView) est trop ancien : mettez à jour Android System WebView.")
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
