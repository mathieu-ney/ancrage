package fr.ney.ancrage

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.text.SpannableString
import android.text.Spanned
import android.text.style.StrikethroughSpan
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/* The home-screen widget: today's tasks of one space, as in today's column of the app (in progress, to do, waiting, done).
   A tap on a task finishes it, or reopens it when done: shown at once, sent to the account in the background (Work.setDone).
   The header opens Ancrage (the installed app, or the site); ↻ refreshes; ⚙ opens this app (account, space shown). */
class TasksWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        ids.forEach { manager.updateAppWidget(it, views(context)) }
        Work.schedule(context)
    }

    override fun onEnabled(context: Context) = Work.refreshNow(context)

    override fun onDisabled(context: Context) = Work.cancel(context)

    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            MIDNIGHT -> { Work.refreshNow(context); Work.midnight(context) }
            REFRESH -> Work.refreshNow(context)
            TAP -> {
                val space = intent.getStringExtra("space") ?: return
                val task = intent.getStringExtra("task") ?: return
                val done = intent.getBooleanExtra("done", true)
                shownAs(context, space, task, done)
                Work.setDone(context, space, task, done)
            }
            else -> super.onReceive(context, intent)
        }
    }

    // the tapped task shown in its new state right away; the list as the account has it comes back with the next refresh
    private fun shownAs(context: Context, space: String, task: String, done: Boolean) {
        val store = Store(context)
        val view = store.view ?: return
        val spaces = view.getJSONArray("spaces")
        for (i in 0 until spaces.length()) {
            val sp = spaces.getJSONObject(i)
            if (sp.getString("id") != space) continue
            val tasks = sp.getJSONArray("tasks")
            for (j in 0 until tasks.length()) {
                val t = tasks.getJSONObject(j)
                if (t.getString("id") == task) t.put("state", if (done) "done" else "todo") // reopened: its former state comes with the refresh
            }
        }
        store.view = view
        updateAll(context)
    }

    companion object {
        const val TAP = "fr.ney.ancrage.TAP"
        const val REFRESH = "fr.ney.ancrage.REFRESH"
        const val MIDNIGHT = "fr.ney.ancrage.MIDNIGHT"
        private val DAY = DateTimeFormatter.ofPattern("EEEE d MMMM", Locale.FRENCH)

        fun updateAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, TasksWidget::class.java))
            if (ids.isNotEmpty()) { val v = views(context); ids.forEach { manager.updateAppWidget(it, v) } }
        }

        private fun views(context: Context): RemoteViews {
            val store = Store(context)
            val sp = store.shown()
            val rv = RemoteViews(context.packageName, R.layout.widget)

            // header: the day the list is for, the space when there are several, finished / to finish (waiting ones left out, as in the app)
            val tasks = sp?.optJSONArray("tasks")?.let { a -> (0 until a.length()).map { a.getJSONObject(it) } } ?: emptyList()
            val day = sp?.optString("day")?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: LocalDate.now()
            val several = (store.view?.optJSONArray("spaces")?.length() ?: 0) > 1
            rv.setTextViewText(R.id.title, if (day == LocalDate.now()) "Aujourd'hui" else DAY.format(day).replaceFirstChar { it.uppercase() })
            rv.setTextViewText(R.id.sub, listOfNotNull(if (day == LocalDate.now()) DAY.format(day) else null, if (several) sp?.optString("name") else null).joinToString(" · "))
            if (several && sp != null) {
                rv.setViewVisibility(R.id.dot, View.VISIBLE)
                val hue = sp.optDouble("hue", 255.0)
                rv.setColorInt(R.id.dot, "setColorFilter", Colors.solid(hue, false), Colors.solid(hue, true))
            } else rv.setViewVisibility(R.id.dot, View.GONE)
            val counted = tasks.filter { it.optString("state") != "waiting" }
            rv.setTextViewText(R.id.count, if (counted.isEmpty()) "" else "${counted.count { it.optString("state") == "done" }} / ${counted.size}")

            val problem = store.problem
            rv.setTextViewText(R.id.note, problem ?: "")
            rv.setViewVisibility(R.id.note, if (problem != null && tasks.isNotEmpty()) View.VISIBLE else View.GONE)
            rv.setTextViewText(R.id.empty, if (sp == null) problem ?: "Actualisation…" else problem ?: "Rien de prévu aujourd'hui.")

            val items = RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(1)
            tasks.forEach { t -> items.addItem(t.optString("id").hashCode().toLong(), item(context, sp!!.getString("id"), t)) }
            rv.setRemoteAdapter(R.id.list, items.build())
            rv.setEmptyView(R.id.list, R.id.empty)
            rv.setPendingIntentTemplate(R.id.list, PendingIntent.getBroadcast(context, 1,
                Intent(context, TasksWidget::class.java).setAction(TAP), PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))

            rv.setOnClickPendingIntent(R.id.head, PendingIntent.getActivity(context, 2,
                Intent(Intent.ACTION_VIEW, Uri.parse(Core.SITE)), PendingIntent.FLAG_IMMUTABLE))
            rv.setOnClickPendingIntent(R.id.refresh, PendingIntent.getBroadcast(context, 3,
                Intent(context, TasksWidget::class.java).setAction(REFRESH), PendingIntent.FLAG_IMMUTABLE))
            rv.setOnClickPendingIntent(R.id.settings, PendingIntent.getActivity(context, 4,
                Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))
            return rv
        }

        private fun item(context: Context, space: String, t: JSONObject): RemoteViews {
            val rv = RemoteViews(context.packageName, R.layout.widget_item)
            val state = t.optString("state")
            rv.setImageViewResource(R.id.check, when (state) {
                "done" -> R.drawable.state_done
                "doing" -> R.drawable.state_doing
                "waiting" -> R.drawable.state_waiting
                else -> R.drawable.state_todo
            })
            val title = t.optString("title")
            rv.setTextViewText(R.id.task, if (state == "done") SpannableString(title).apply {
                setSpan(StrikethroughSpan(), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            } else title)
            if (state == "done") rv.setColorInt(R.id.task, "setTextColor", 0xFF7A8394.toInt(), 0xFF7C8494.toInt()) // --muted
            else rv.setColorInt(R.id.task, "setTextColor", 0xFF151A24.toInt(), 0xFFE6E9EF.toInt())             // --ink

            val tag = if (t.isNull("tag")) null else t.optString("tag")
            rv.setViewVisibility(R.id.tag, if (tag != null) View.VISIBLE else View.GONE)
            if (tag != null) {
                val hue = t.optDouble("hue", 0.0)
                rv.setTextViewText(R.id.tag, tag)
                rv.setColorInt(R.id.tag, "setTextColor", Colors.tag(hue, false), Colors.tag(hue, true))
            }
            rv.setViewVisibility(R.id.late, if (t.optBoolean("late")) View.VISIBLE else View.GONE)
            rv.setViewVisibility(R.id.repeat, if (t.optBoolean("repeat")) View.VISIBLE else View.GONE)

            rv.setOnClickFillInIntent(R.id.row, Intent()
                .putExtra("space", space).putExtra("task", t.optString("id")).putExtra("done", state != "done"))
            return rv
        }
    }
}
