package fr.ney.ancrage

import android.content.Context
import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.firestore
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.tasks.await
import java.time.LocalDate

/* The account's copy of the tasks (Firestore, users/{uid}: the whole data as JSON, as the app writes it), read for the widget and
   changed by it. A change is made in a transaction on the copy of the moment and dated for merging (AncrageWidget.set), as the app's
   own sends are: the app on other devices merges it in, task by task. */
class Sync(private val context: Context) {
    private val store = Store(context)
    private val core = Core(context)

    private fun doc() = Firebase.auth.currentUser?.let { Firebase.firestore.collection("users").document(it.uid) }

    /** The account's copy read again (the phone's cached copy when offline), the widget's view computed from it. */
    suspend fun refresh() {
        core.refresh()
        val ref = doc() ?: return show(null, "Connectez-vous dans l'appli Ancrage du téléphone.")
        val json = try {
            ref.get().await().getString("json")
        } catch (e: Exception) {
            return show(store.view, "Lecture du compte impossible : ${e.message}")
        } ?: return show(null, "Aucune tâche dans ce compte : ouvrez Ancrage une fois connecté.")
        compute(json)
    }

    /** Task finished (done) or reopened, in the account's copy. False: to be tried again later (network). */
    suspend fun setDone(space: String, task: String, done: Boolean): Boolean {
        val ref = doc() ?: return true.also { refresh() }
        val now = System.currentTimeMillis()
        val today = LocalDate.now().toString()
        val written = try {
            Firebase.firestore.runTransaction { tx ->
                val json = tx.get(ref).getString("json") ?: throw Refused("gone")
                val out = runBlocking { core.set(json, space, task, done, today, now) }
                if (!out.optBoolean("ok")) throw Refused(out.optString("why"))
                val next = out.optString("json").takeIf { !out.isNull("json") }
                if (next != null) tx.set(ref, mapOf("json" to next, "rev" to now, "by" to BY, "updatedAt" to FieldValue.serverTimestamp()))
                next
            }.await()
        } catch (e: Exception) {
            val refused = e as? Refused ?: e.cause as? Refused
            if (refused == null && (e as? FirebaseFirestoreException)?.code == FirebaseFirestoreException.Code.UNAVAILABLE) return false
            if (e is Core.Stuck || e.cause is Core.Stuck) return false // the JavaScript engine not answering: the tap sent later
            refresh() // the list as it really is, the tapped task back in its state
            store.problem = when (refused?.why) {
                "newer" -> "Les tâches viennent d'une version plus récente d'Ancrage : cochez depuis l'appli."
                "old" -> "Ouvrez Ancrage une fois pour mettre à jour les tâches du compte."
                "gone" -> return true // deleted or moved meanwhile: the refreshed list no longer shows it
                else -> "Modification impossible : ${e.message}"
            }
            TasksWidget.updateAll(context)
            return true
        }
        if (written != null) compute(written) else refresh()
        return true
    }

    private suspend fun compute(json: String) {
        val today = LocalDate.now().toString()
        val view = try {
            core.view(json, today, System.currentTimeMillis())
        } catch (e: CancellationException) {
            throw e // the work stopped: not a problem to show in the widget
        } catch (e: Exception) {
            return show(store.view, e.message ?: "Lecture des tâches impossible.")
        }
        if (!view.optBoolean("ok")) return show(store.view,
            if (view.optString("why") == "newer") "Les tâches viennent d'une version plus récente d'Ancrage : mettez à jour l'appli Android."
            else "Les tâches du compte sont illisibles.")
        store.view = view; store.day = today; store.at = System.currentTimeMillis(); store.problem = null
        TasksWidget.updateAll(context)
        Notifier.update(context)
    }

    private fun show(view: org.json.JSONObject?, problem: String) {
        if (view == null) store.clear()
        store.problem = problem
        TasksWidget.updateAll(context)
        Notifier.update(context)
    }

    private class Refused(val why: String) : Exception(why)

    companion object {
        const val BY = "android" // the "by" of the account's document: whoever sent the copy (the app puts its tab's id there)
    }
}
