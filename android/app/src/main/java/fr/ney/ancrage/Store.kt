package fr.ney.ancrage

import android.content.Context
import androidx.core.content.edit
import org.json.JSONObject

/* What the widget shows, kept on the phone between refreshes: today in every space (AncrageWidget.view), the day it was computed
   for, when, the space picked in the app, and the last problem met (shown in the app and in place of an empty list). */
class Store(context: Context) {
    private val prefs = context.getSharedPreferences("widget", Context.MODE_PRIVATE)

    var view: JSONObject?
        get() = prefs.getString("view", null)?.let { runCatching { JSONObject(it) }.getOrNull() }
        set(v) = prefs.edit { putString("view", v?.toString()) }
    var day: String? // today, when the view was computed
        get() = prefs.getString("day", null)
        set(v) = prefs.edit { putString("day", v) }
    var at: Long // last successful refresh
        get() = prefs.getLong("at", 0)
        set(v) = prefs.edit { putLong("at", v) }
    var space: String? // space shown by the widget; none picked: the first one
        get() = prefs.getString("space", null)
        set(v) = prefs.edit { putString("space", v) }
    var problem: String?
        get() = prefs.getString("problem", null)
        set(v) = prefs.edit { putString("problem", v) }
    var theme: String // the widget's and this app's: Colors.SYSTEM, LIGHT or DARK
        get() = prefs.getString("theme", null) ?: Colors.SYSTEM
        set(v) = prefs.edit { putString("theme", v) }
    var coreAt: Long // last fetch of the site's core
        get() = prefs.getLong("coreAt", 0)
        set(v) = prefs.edit { putLong("coreAt", v) }
    var sandboxStuckAt: Long // last time Android's JavaScript sandbox did not answer (Core)
        get() = prefs.getLong("sandboxStuckAt", 0)
        set(v) = prefs.edit { putLong("sandboxStuckAt", v) }
    var engine: String? // the engine of the last run when not the sandbox: "WebView" (shown in the app)
        get() = prefs.getString("engine", null)
        set(v) = prefs.edit { putString("engine", v) }

    // notifications of today's deadlines (Notifier): on or off, the time of the day's alert (minutes after midnight), and for the day
    // notifyDay, the tasks already announced and those dismissed (keys "space/task/due": a deadline moved is announced again)
    var notify: Boolean
        get() = prefs.getBoolean("notify", false)
        set(v) = prefs.edit { putBoolean("notify", v) }
    var notifyAt: Int
        get() = prefs.getInt("notifyAt", 8 * 60)
        set(v) = prefs.edit { putInt("notifyAt", v) }
    var notifyDay: String?
        get() = prefs.getString("notifyDay", null)
        set(v) = prefs.edit { putString("notifyDay", v) }
    var notified: Set<String>
        get() = prefs.getStringSet("notified", null)?.toSet() ?: emptySet()
        set(v) = prefs.edit { putStringSet("notified", v) }
    var dismissed: Set<String>
        get() = prefs.getStringSet("dismissed", null)?.toSet() ?: emptySet()
        set(v) = prefs.edit { putStringSet("dismissed", v) }

    fun clear() = prefs.edit { remove("view"); remove("day"); remove("at"); remove("problem") }

    /** The space the widget shows: the one picked, else the first. */
    fun shown(): JSONObject? {
        val spaces = view?.optJSONArray("spaces") ?: return null
        val all = (0 until spaces.length()).map { spaces.getJSONObject(it) }
        return all.firstOrNull { it.optString("id") == space } ?: all.firstOrNull()
    }
}
