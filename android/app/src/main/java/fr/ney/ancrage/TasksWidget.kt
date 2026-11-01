package fr.ney.ancrage

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Typeface
import android.net.Uri
import android.text.SpannableString
import android.text.Spanned
import android.text.style.StyleSpan
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import com.google.androidbrowserhelper.trusted.LauncherActivity
import org.json.JSONObject
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Locale

/* The home-screen widget: today's column of one space, as the app draws it (the day, its progress bar, the task in progress in the
   colour of its tag, the to-dos tinted with theirs; waiting and finished ones stay out, the finished ones counted in the bar).
   One widget for every height: on a single row, the bar and the task of the moment; from two rows, the header and what is left
   to do in a list that scrolls; from about three, the next days too, as the app's « Adaptatif » view on a phone.
   A tap on a task's icon finishes it, or reopens it when done: shown at once, sent to the account in the background (Work.setDone).
   A tap on the task opens it in Ancrage (in the list, both go through TapActivity: a list takes one click action only);
   + opens « Nouvelle tâche » there; the day opens the space; ↻ refreshes; ⋯ opens this app. */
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
            TAP -> tap(context, intent)
            else -> super.onReceive(context, intent)
        }
    }

    companion object {
        const val TAP = "fr.ney.ancrage.TAP"
        const val REFRESH = "fr.ney.ancrage.REFRESH"
        const val MIDNIGHT = "fr.ney.ancrage.MIDNIGHT"

        /** A task's icon tapped (extras space, task, done): shown at once, sent to the account in the background. */
        fun tap(context: Context, intent: Intent) {
            val space = intent.getStringExtra("space") ?: return
            val task = intent.getStringExtra("task") ?: return
            val done = intent.getBooleanExtra("done", true)
            shownAs(context, space, task, done)
            Work.setDone(context, space, task, done)
        }

        // the tapped task shown in its new state right away; the list as the account has it comes back with the next refresh
        private fun shownAs(context: Context, space: String, task: String, done: Boolean) {
            val store = Store(context)
            val view = store.view ?: return
            val spaces = view.getJSONArray("spaces")
            for (i in 0 until spaces.length()) {
                val sp = spaces.getJSONObject(i)
                if (sp.getString("id") != space) continue
                val lists = listOf(sp.getJSONArray("tasks")) + sp.optJSONArray("days").let { d ->
                    if (d == null) emptyList() else (0 until d.length()).map { d.getJSONObject(it).getJSONArray("tasks") } }
                for (tasks in lists) for (j in 0 until tasks.length()) {
                    val t = tasks.getJSONObject(j)
                    if (t.getString("id") == task) t.put("state", if (done) "done" else "todo") // reopened: its former state comes with the refresh
                }
            }
            store.view = view
            updateAll(context)
        }

        private val DATE = DateTimeFormatter.ofPattern("d MMM", Locale.FRENCH)
        private val DUE = DateTimeFormatter.ofPattern("EEE d MMM", Locale.FRENCH)

        // the heights (dp) a layout is made for: Android shows the tallest one that fits the widget
        private val HEIGHTS = listOf(50f, 110f, 190f, 260f)
        private const val MINI = 110f  // below: a single row (bar, one task, +)
        private const val FULL = 190f  // from: the caption under the bar
        private const val DAYS = 260f  // from: the days after today, as « Adaptatif » on a phone

        fun updateAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, TasksWidget::class.java))
            if (ids.isNotEmpty()) { val v = views(context); ids.forEach { manager.updateAppWidget(it, v) } }
        }

        /** What the widget shows: the space picked in the app, its tasks of today, the last problem met. */
        private class Today(store: Store) {
            val space: JSONObject? = store.shown()
            val id: String? = space?.optString("id")
            val tasks: List<JSONObject> = space?.optJSONArray("tasks")?.let { a -> (0 until a.length()).map { a.getJSONObject(it) } } ?: emptyList()
            val several = (store.view?.optJSONArray("spaces")?.length() ?: 0) > 1
            val problem: String? = store.problem
            val day: LocalDate = space?.optString("day")?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: LocalDate.now()
            fun of(state: String) = tasks.filter { it.optString("state") == state }
            // the days after today (AncrageWidget.view): each with its to-dos (one just ticked in the widget left out)
            val days: List<kotlin.Pair<LocalDate, List<JSONObject>>> = space?.optJSONArray("days")?.let { a ->
                (0 until a.length()).mapNotNull { i ->
                    val d = a.getJSONObject(i)
                    val date = runCatching { LocalDate.parse(d.optString("date")) }.getOrNull() ?: return@mapNotNull null
                    val ts = d.optJSONArray("tasks")?.let { t -> (0 until t.length()).map { t.getJSONObject(it) } } ?: emptyList()
                    date to ts.filter { it.optString("state") == "todo" }
                }
            } ?: emptyList()
        }

        private fun views(context: Context): RemoteViews {
            val store = Store(context)
            Colors.theme = store.theme
            val today = Today(store)
            return RemoteViews(HEIGHTS.associate { SizeF(110f, it) to build(context, today, it) })
        }

        private fun build(context: Context, m: Today, h: Float): RemoteViews {
            val mini = h < MINI
            val full = h >= FULL
            val rv = RemoteViews(context.packageName, if (mini) R.layout.widget_mini else R.layout.widget)
            val doing = m.of("doing"); val todo = m.of("todo"); val done = m.of("done")

            // progress: one segment per task, finished first, then in progress, then to do; waiting ones left out (as in the app)
            rv.removeAllViews(R.id.bar)
            (done.map { R.drawable.seg_done to Colors.ink } + doing.map { R.drawable.seg_doing to Colors.ink } + todo.map { R.drawable.seg_todo to Colors.line })
                .take(40).forEach { (shape, color) ->
                    rv.addView(R.id.bar, RemoteViews(context.packageName, R.layout.segment).apply { setImageViewResource(R.id.seg, shape); tint(R.id.seg, color) })
                }
            rv.back(android.R.id.background, Colors.surface)
            rv.back(R.id.add, Colors.ink); rv.tint(R.id.add, Colors.surface)
            rv.setViewVisibility(R.id.bar, if (m.tasks.any { it.optString("state") != "waiting" }) View.VISIBLE else View.INVISIBLE)
            rv.setOnClickPendingIntent(R.id.add, open(context, m.id, add = true))

            if (mini) {
                rv.removeAllViews(R.id.cards)
                // the task of the moment: in progress, else the next one to do, else the day's summary
                val t = doing.firstOrNull() ?: todo.firstOrNull()
                rv.addView(R.id.cards, if (t != null) card(context, m, t, wide = false) else fin(context, m))
                return rv
            }

            val day = m.day.dayOfWeek.getDisplayName(TextStyle.FULL, Locale.FRENCH).replaceFirstChar { it.uppercase() }
            rv.setTextViewText(R.id.day, day); rv.text(R.id.day, Colors.ink)
            rv.setTextViewText(R.id.date, DATE.format(m.day)); rv.back(R.id.date, Colors.ink); rv.text(R.id.date, Colors.surface)
            rv.text(R.id.count, Colors.muted); rv.text(R.id.caption, Colors.muted); rv.text(R.id.note, Colors.late)
            rv.tint(R.id.refresh, Colors.muted); rv.tint(R.id.settings, Colors.muted)
            val counted = done.size + doing.size + todo.size
            rv.setTextViewText(R.id.count, if (!full && counted > 0) "${done.size} / $counted" else "")
            rv.setViewVisibility(R.id.caprow, if (full) View.VISIBLE else View.GONE)
            rv.setTextViewText(R.id.caption, caption(done.size, doing.size, todo.size, m.tasks.isNotEmpty()))
            rv.setTextViewText(R.id.space, if (m.several) "● " + m.space?.optString("name").orEmpty() else "")
            if (m.several) rv.text(R.id.space, Colors.solid(m.space?.optDouble("hue")))
            rv.setTextViewText(R.id.note, m.problem ?: "")
            rv.setViewVisibility(R.id.note, if (m.problem != null) View.VISIBLE else View.GONE)
            rv.setOnClickPendingIntent(R.id.head, open(context, m.id))
            rv.setOnClickPendingIntent(R.id.refresh, PendingIntent.getBroadcast(context, 3,
                Intent(context, TasksWidget::class.java).setAction(REFRESH), PendingIntent.FLAG_IMMUTABLE))
            rv.setOnClickPendingIntent(R.id.settings, PendingIntent.getActivity(context, 4,
                Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE))

            // what is left to do today in a list that scrolls, in the column's order: in progress, then to do (waiting and finished
            // ones stay out of the widget; the finished ones still count in the bar)
            val items = RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(2)
            if (doing.isEmpty() && todo.isEmpty()) items.addItem(0L, fin(context, m, list = true))
            (doing + todo).forEach { items.addItem(key(it), card(context, m, it, wide = true, list = true)) }
            // tall enough: the next days on screen, each under its heading, with its to-dos
            if (h >= DAYS) m.days.forEach { (date, tasks) ->
                items.addItem(date.hashCode().toLong() shl 1, dayHead(context, m, date, tasks.isEmpty()))
                tasks.forEach { items.addItem(key(it), card(context, m, it, wide = true, list = true)) }
            }
            rv.setRemoteAdapter(R.id.list, items.build())
            rv.setPendingIntentTemplate(R.id.list, PendingIntent.getActivity(context, 5,
                Intent(context, TapActivity::class.java), PendingIntent.FLAG_MUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            return rv
        }
        private fun key(t: JSONObject) = t.optString("id").hashCode().toLong() shl 1 or 1L

        private fun dayHead(context: Context, m: Today, date: LocalDate, empty: Boolean): RemoteViews {
            val rv = RemoteViews(context.packageName, R.layout.day_head)
            rv.setTextViewText(R.id.dname, date.dayOfWeek.getDisplayName(TextStyle.FULL, Locale.FRENCH).replaceFirstChar { it.uppercase() })
            rv.setTextViewText(R.id.ddate, DATE.format(date))
            rv.setViewVisibility(R.id.dnone, if (empty) View.VISIBLE else View.GONE)
            rv.text(R.id.dname, Colors.ink); rv.text(R.id.ddate, Colors.ink2); rv.text(R.id.dnone, Colors.muted)
            rv.setOnClickFillInIntent(R.id.dayrow, Intent().putExtra("url", link(m.id)))
            return rv
        }

        // the caption under the bar, as in the app: « 2 terminées · 1 en cours · 8 à faire »
        private fun caption(done: Int, doing: Int, todo: Int, any: Boolean): String {
            val parts = listOfNotNull(
                done.takeIf { it > 0 }?.let { "$it terminée" + if (it > 1) "s" else "" },
                doing.takeIf { it > 0 }?.let { "$it en cours" },
                todo.takeIf { it > 0 }?.let { "$it à faire" })
            return if (parts.isNotEmpty()) parts.joinToString(" · ") else if (any) "Rien à traiter" else "Aucune tâche"
        }

        private fun card(context: Context, m: Today, t: JSONObject, wide: Boolean, list: Boolean = false): RemoteViews {
            val rv = RemoteViews(context.packageName, R.layout.card)
            // a list reuses the views of cards scrolled away: every property a card may change is set again, from the layout's defaults
            rv.setImageViewResource(R.id.edge, R.drawable.card_shape); rv.setViewVisibility(R.id.edge, View.VISIBLE)
            rv.setImageViewResource(R.id.fill, R.drawable.card_inner); rv.setViewVisibility(R.id.fill, View.VISIBLE)
            rv.setTextViewTextSize(R.id.title, TypedValue.COMPLEX_UNIT_SP, 14f); rv.setInt(R.id.title, "setMaxLines", 1)
            rv.setViewVisibility(R.id.sub, View.GONE); rv.setViewVisibility(R.id.due, View.GONE); rv.setViewVisibility(R.id.days, View.GONE)
            val state = t.optString("state")
            val hue = if (t.isNull("hue")) null else t.optDouble("hue")
            val title = t.optString("title")
            val since = if (t.isNull("since")) 0 else t.optInt("since")
            fun tint(id: Int, c: Colors.Pair) = rv.tint(id, c)
            fun text(id: Int, c: Colors.Pair) = rv.text(id, c)
            when (state) {
                "doing" -> { // the card in the tag's colour, its title in bold, « EN COURS · DEPUIS 2 J »
                    val solid = Colors.solid(hue)
                    tint(R.id.edge, solid); tint(R.id.fill, solid)
                    rv.setImageViewResource(R.id.check, R.drawable.state_doing); tint(R.id.check, Colors.solidInk)
                    rv.setTextViewText(R.id.title, SpannableString(title).apply { setSpan(StyleSpan(Typeface.BOLD), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE) })
                    rv.setTextViewTextSize(R.id.title, TypedValue.COMPLEX_UNIT_SP, 15f)
                    if (wide) rv.setInt(R.id.title, "setMaxLines", 2)
                    text(R.id.title, Colors.solidInk); text(R.id.sub, Colors.solidInk)
                    rv.setTextViewText(R.id.sub, if (since > 0) "EN COURS · DEPUIS $since J" else "EN COURS")
                    rv.setViewVisibility(R.id.sub, View.VISIBLE)
                }
                else -> { // to do: tinted with its tag
                    tint(R.id.edge, Colors.edge(hue)); tint(R.id.fill, Colors.tint(hue))
                    rv.setImageViewResource(R.id.check, R.drawable.state_ring); tint(R.id.check, Colors.tag(hue))
                    rv.setTextViewText(R.id.title, title); text(R.id.title, Colors.ink)
                }
            }
            due(rv, t, m.day)

            val space = m.id.orEmpty(); val id = t.optString("id")
            if (list) {
                rv.setOnClickFillInIntent(R.id.check, Intent().putExtra("space", space).putExtra("task", id).putExtra("done", state != "done"))
                rv.setOnClickFillInIntent(R.id.card, Intent().putExtra("url", link(m.id, task = id)))
                return rv
            }
            rv.setOnClickPendingIntent(R.id.check, PendingIntent.getBroadcast(context, 0,
                Intent(context, TasksWidget::class.java).setAction(TAP).setData(Uri.parse("ancrage://tap/${Uri.encode(space)}/${Uri.encode(id)}"))
                    .putExtra("space", space).putExtra("task", id).putExtra("done", state != "done"),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            rv.setOnClickPendingIntent(R.id.card, open(context, m.id, task = id))
            return rv
        }

        // the deadline of a task still open, as the app shows it: « 3 j de retard » (red), « auj. », « lun. 2 nov. »
        private fun due(rv: RemoteViews, t: JSONObject, day: LocalDate) {
            if (t.isNull("due")) return
            val due = runCatching { LocalDate.parse(t.optString("due")) }.getOrNull() ?: return
            val lateBy = t.optInt("lateBy")
            // the chip: its shape, its colour (border or fill), its text's colour, its text
            val (bg, chip, ink, label) = when {
                lateBy > 0 -> Quad(R.drawable.chip_late, Colors.late, Colors.lateInk, "$lateBy j de retard")
                due == day -> Quad(R.drawable.chip_due, Colors.due, Colors.due, "auj.")
                else -> Quad(R.drawable.chip_muted, Colors.line2, Colors.ink2, DUE.format(due))
            }
            // the flag as a character, in the text's colour: a widget may not recolour a TextView's icon (the card would not show)
            rv.setTextViewText(R.id.due, "⚑ $label")
            rv.setInt(R.id.due, "setBackgroundResource", bg); rv.back(R.id.due, chip)
            rv.text(R.id.due, ink)
            rv.setViewVisibility(R.id.due, View.VISIBLE)
        }
        private data class Quad(val bg: Int, val chip: Colors.Pair, val ink: Colors.Pair, val label: String)

        // colours, as the theme picked in the app has them (Colors.Pair.themed): of an image, of a text, of a view's background shape
        private fun RemoteViews.tint(id: Int, c: Colors.Pair) = c.themed().let { setColorInt(id, "setColorFilter", it.light, it.dark) }
        private fun RemoteViews.text(id: Int, c: Colors.Pair) = c.themed().let { setColorInt(id, "setTextColor", it.light, it.dark) }
        private fun RemoteViews.back(id: Int, c: Colors.Pair) = c.themed().let {
            setColorStateList(id, "setBackgroundTintList", ColorStateList.valueOf(it.light), ColorStateList.valueOf(it.dark))
        }

        // nothing left to do today: « Journée bouclée » (as the app's card), or an empty day; not signed in or not loaded yet: why
        private fun fin(context: Context, m: Today, list: Boolean = false): RemoteViews {
            val rv = RemoteViews(context.packageName, R.layout.card)
            // a list reuses the views of cards scrolled away: every property a card may change is set again, from the layout's defaults
            rv.setImageViewResource(R.id.edge, R.drawable.card_shape); rv.setViewVisibility(R.id.edge, View.VISIBLE)
            rv.setImageViewResource(R.id.fill, R.drawable.card_inner); rv.setViewVisibility(R.id.fill, View.VISIBLE)
            rv.setTextViewTextSize(R.id.title, TypedValue.COMPLEX_UNIT_SP, 14f); rv.setInt(R.id.title, "setMaxLines", 1)
            rv.setViewVisibility(R.id.sub, View.GONE); rv.setViewVisibility(R.id.due, View.GONE); rv.setViewVisibility(R.id.days, View.GONE)
            rv.tint(R.id.edge, Colors.line); rv.tint(R.id.fill, Colors.surface2)
            val done = m.of("done").size
            val (icon, title, sub) = when {
                m.space == null -> Triple(R.drawable.state_ring, m.problem ?: "Actualisation…", null)
                done > 0 -> Triple(R.drawable.state_check, "Journée bouclée", "$done terminée" + (if (done > 1) "s" else "") +
                    m.of("waiting").size.let { if (it > 0) " · $it en attente" else "" })
                m.tasks.isNotEmpty() -> Triple(R.drawable.state_wait, "Rien à traiter", "${m.tasks.size} en attente")
                else -> Triple(R.drawable.state_ring, "Aucune tâche aujourd'hui", null)
            }
            rv.setImageViewResource(R.id.check, icon); rv.tint(R.id.check, Colors.muted)
            rv.setTextViewText(R.id.title, title); rv.text(R.id.title, Colors.ink)
            if (sub != null) {
                rv.setTextViewText(R.id.sub, sub.uppercase(Locale.FRENCH)); rv.text(R.id.sub, Colors.muted)
                rv.setViewVisibility(R.id.sub, View.VISIBLE)
            }
            if (list) rv.setOnClickFillInIntent(R.id.card, Intent().putExtra("url", link(m.id)))
            else rv.setOnClickPendingIntent(R.id.card, if (m.space == null)
                PendingIntent.getActivity(context, 4, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
                else open(context, m.id))
            return rv
        }

        /** Ancrage on a space; on a task of it, or on « Nouvelle tâche » there (#… read by ancrage.html). */
        private fun open(context: Context, space: String?, task: String? = null, add: Boolean = false): PendingIntent =
            PendingIntent.getActivity(context, 0, ancrage(context, link(space, task, add)), PendingIntent.FLAG_IMMUTABLE)

        /** Ancrage on [url], in this app: the site full screen in Chrome (Trusted Web Activity; LauncherActivity reads the url from
         *  the intent's data), not whatever app Android picks for the address (the installed web app, a browser tab). */
        fun ancrage(context: Context, url: String): Intent =
            Intent(Intent.ACTION_VIEW, Uri.parse(url), context, LauncherActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        fun link(space: String?, task: String? = null, add: Boolean = false): String {
            val hash = listOfNotNull(space?.let { "espace=" + Uri.encode(it) }, task?.let { "tache=" + Uri.encode(it) }, if (add) "ajouter" else null)
            return Core.SITE + if (hash.isEmpty()) "" else "#" + hash.joinToString("&")
        }
    }
}
