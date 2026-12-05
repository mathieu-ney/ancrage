package fr.ney.ancrage

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.util.Locale

/* Notifications of today's deadlines: one per open task of today (in every space) that has a deadline (AncrageWidget.view's
   "deadlines"), saying it: today, a later date, or how many days late. A tap opens the task in Ancrage; « Terminer » finishes it,
   as the widget's icon does. They ring once a day, from the time set in the app (an alarm then refreshes: Work.morning); a task
   with a deadline that shows up later in the day rings once, at the next refresh. Every refresh keeps them true to the account,
   silently: a task finished, moved or without deadline any more loses its notification. A notification swiped away does not come
   back that day, nor one opened by a tap; the next day, those still there ring again. They are bundled together in the
   notification shade: Android groups them only under a summary notification of their group (summary()), silent, out while
   at least one of them is. */
object Notifier {
    private const val CHANNEL = "deadlines"
    private const val GROUP = "fr.ney.ancrage.DEADLINES"
    private const val SUMMARY = 1 // the group's summary: no tag (the tasks' notifications have one, and the id 0)
    const val DONE = "fr.ney.ancrage.NOTIF_DONE"
    const val MORNING = "fr.ney.ancrage.MORNING"
    private val DUE = DateTimeFormatter.ofPattern("EEE d MMM", Locale.FRENCH)

    fun allowed(context: Context) = Build.VERSION.SDK_INT < 33 ||
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    /** The notifications made to match the stored view (after each refresh, and when the settings change). */
    @SuppressLint("MissingPermission") // allowed() checked first
    fun update(context: Context) {
        val store = Store(context)
        val manager = NotificationManagerCompat.from(context)
        val today = LocalDate.now().toString()
        if (store.notifyDay != today) { // a new day: yesterday's notifications go, today's will ring
            manager.cancelAll()
            store.notifyDay = today; store.notified = emptySet(); store.dismissed = emptySet()
        }
        val view = store.view
        if (!store.notify || !allowed(context) || view == null) { manager.cancelAll(); store.notified = emptySet(); return }
        if (store.day != today) return // a view of another day (offline since): nothing announced from it
        // announced and no longer out (swiped away, or opened by a tap): not again that day
        val out = context.getSystemService(NotificationManager::class.java).activeNotifications.mapNotNull { it.tag }.toSet()
        store.notified.filter { tag(it) !in out }.toSet().takeIf { it.isNotEmpty() }?.let { store.notified -= it; store.dismissed += it }
        val list = view.optJSONArray("deadlines")?.let { a -> (0 until a.length()).map { a.getJSONObject(it) } } ?: emptyList()
        val wanted = list.associateBy { key(it) }.filterKeys { it !in store.dismissed }
        // gone from today, finished, moved, its deadline removed or changed: its notification goes
        (store.notified - wanted.keys).forEach { manager.cancel(tag(it), 0) }
        val time = LocalTime.now().let { it.hour * 60 + it.minute } >= store.notifyAt
        val shown = if (time) wanted.keys else store.notified intersect wanted.keys // before the time: only update those already out
        channel(context)
        for (k in shown) runCatching { manager.notify(tag(k), 0, build(context, wanted.getValue(k), k)) }
        store.notified = shown
        summary(context, shown.size)
    }

    /** A task finished from its notification or from the widget: its notification goes, not to come back that day. */
    fun done(context: Context, space: String, task: String) {
        val store = Store(context)
        val keys = store.notified.filter { tag(it) == "$space/$task" }
        keys.forEach { NotificationManagerCompat.from(context).cancel(tag(it), 0) }
        store.notified -= keys.toSet()
        store.dismissed += keys
        summary(context, store.notified.size)
    }

    /** The group's summary, which bundles the notifications in the shade: out while some are, gone with the last one. Silent
        (the tasks' notifications ring, not it); Android (from 7, so always here) never shows it: the group shows
        its newest notification on top, the others under it, unfolded. It still has to be there, or nothing is grouped. */
    @SuppressLint("MissingPermission") // only after the notifications themselves, allowed() checked
    private fun summary(context: Context, count: Int) {
        val manager = NotificationManagerCompat.from(context)
        if (count == 0) { manager.cancel(SUMMARY); return }
        val text = if (count > 1) "$count deadlines aujourd'hui" else "1 deadline aujourd'hui"
        runCatching {
            manager.notify(SUMMARY, NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_notif)
                .setContentTitle(text)
                .setContentText(text)
                .setStyle(NotificationCompat.InboxStyle().setSummaryText(text))
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setColor(0xFFB26A00.toInt())
                .setGroup(GROUP)
                .setGroupSummary(true)
                .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
                .setOnlyAlertOnce(true)
                .setAutoCancel(true)
                .build())
        }
    }

    // the deadline alone under the title (no space's name: beside the title, as a subtext, it shortened it)
    private fun build(context: Context, t: JSONObject, key: String): android.app.Notification {
        val space = t.optString("space"); val task = t.optString("id")
        val due = LocalDate.parse(t.optString("due"))
        val lateBy = t.optInt("lateBy")
        val detail = when {
            t.optBoolean("late") -> if (lateBy > 1) "$lateBy jours de retard" else "1 jour de retard"
            due == LocalDate.now() -> "Deadline aujourd'hui"
            else -> "Deadline : " + DUE.format(due)
        }
        val id = "$space/$task".hashCode()
        val open = PendingIntent.getActivity(context, id, Intent(Intent.ACTION_VIEW, Uri.parse(TasksWidget.link(space, task))),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val finish = PendingIntent.getBroadcast(context, id, receiver(context, DONE, key).putExtra("space", space).putExtra("task", task),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        return NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notif)
            .setContentTitle(t.optString("title"))
            .setContentText(detail)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setColor(if (t.optBoolean("late")) 0xFFC62828.toInt() else 0xFFB26A00.toInt())
            .setGroup(GROUP)
            .setOnlyAlertOnce(true) // announced once; later refreshes only update the text ("4 jours de retard")
            .setAutoCancel(true)
            .setContentIntent(open)
            .addAction(0, "Terminer", finish)
            .build()
    }

    // the key carries the deadline (a deadline moved is announced again); the notification's tag is the task alone
    private fun key(t: JSONObject) = "${t.optString("space")}/${t.optString("id")}/${t.optString("due")}"
    private fun tag(key: String) = key.substringBeforeLast('/')

    // each notification's own intent (its data): PendingIntents differing only by their extras would otherwise be one and the same
    private fun receiver(context: Context, action: String, key: String) = Intent(context, NotifyReceiver::class.java)
        .setAction(action).setData(Uri.parse("ancrage://notif/" + Uri.encode(key)))

    private fun channel(context: Context) = context.getSystemService(NotificationManager::class.java).createNotificationChannel(
        NotificationChannel(CHANNEL, "Deadlines du jour", NotificationManager.IMPORTANCE_DEFAULT)
            .apply { description = "Les tâches d'aujourd'hui qui ont une deadline" })
}

/** « Terminer » on a notification; the alarm of the day's notifications. */
class NotifyReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Notifier.DONE -> {
                val space = intent.getStringExtra("space") ?: return
                val task = intent.getStringExtra("task") ?: return
                TasksWidget.tap(context, Intent().putExtra("space", space).putExtra("task", task).putExtra("done", true))
            }
            Notifier.MORNING -> { Work.refreshNow(context); Work.morning(context) }
        }
    }
}
