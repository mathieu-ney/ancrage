package fr.ney.ancrage

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.util.concurrent.TimeUnit

/* Background work: the widget refreshed every half hour, just after midnight (a new today), at the time of the day's notifications
   (when on) and on demand; a tap on a task sent to the account as soon as there is network (the latest tap on a task wins). */
object Work {
    fun schedule(context: Context) {
        WorkManager.getInstance(context).enqueueUniquePeriodicWork("refresh", ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<RefreshWorker>(30, TimeUnit.MINUTES).build())
        midnight(context)
        morning(context)
    }

    /** An alarm a minute after the coming midnight (inexact: no permission needed), handled by TasksWidget. */
    fun midnight(context: Context) {
        val at = LocalDate.now().plusDays(1).atStartOfDay(ZoneId.systemDefault()).plusMinutes(1).toInstant().toEpochMilli()
        context.getSystemService(AlarmManager::class.java).setAndAllowWhileIdle(AlarmManager.RTC, at, midnightIntent(context))
    }

    /** The alarm of the day's notifications, at the next time set in the app (inexact as well), handled by NotifyReceiver; none when off. */
    fun morning(context: Context) {
        val alarms = context.getSystemService(AlarmManager::class.java)
        val store = Store(context)
        if (!store.notify) return alarms.cancel(morningIntent(context))
        val now = LocalDateTime.now()
        var at = LocalDate.now().atTime(LocalTime.of(store.notifyAt / 60, store.notifyAt % 60))
        if (!at.isAfter(now)) at = at.plusDays(1)
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli(), morningIntent(context))
    }

    fun cancel(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork("refresh")
        context.getSystemService(AlarmManager::class.java).cancel(midnightIntent(context))
        context.getSystemService(AlarmManager::class.java).cancel(morningIntent(context))
    }

    private fun midnightIntent(context: Context) = PendingIntent.getBroadcast(context, 0,
        Intent(context, TasksWidget::class.java).setAction(TasksWidget.MIDNIGHT), PendingIntent.FLAG_IMMUTABLE)

    private fun morningIntent(context: Context) = PendingIntent.getBroadcast(context, 1,
        Intent(context, NotifyReceiver::class.java).setAction(Notifier.MORNING), PendingIntent.FLAG_IMMUTABLE)

    fun refreshNow(context: Context) {
        WorkManager.getInstance(context).enqueueUniqueWork("refresh-now", ExistingWorkPolicy.REPLACE,
            OneTimeWorkRequestBuilder<RefreshWorker>().setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST).build())
    }

    fun setDone(context: Context, space: String, task: String, done: Boolean) {
        WorkManager.getInstance(context).enqueueUniqueWork("task-$space-$task", ExistingWorkPolicy.REPLACE,
            OneTimeWorkRequestBuilder<DoneWorker>()
                .setInputData(workDataOf("space" to space, "task" to task, "done" to done))
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
                .build())
    }
}

class RefreshWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        Sync(applicationContext).refresh()
        Work.midnight(applicationContext) // alarms do not survive a restart of the phone
        Work.morning(applicationContext)
        return Result.success()
    }
}

class DoneWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val space = inputData.getString("space") ?: return Result.failure()
        val task = inputData.getString("task") ?: return Result.failure()
        return if (Sync(applicationContext).setDone(space, task, inputData.getBoolean("done", true))) Result.success() else Result.retry()
    }
}
