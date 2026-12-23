package id.lestari.prospectra

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.app.Notification
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/** The screen each notice opens. */
fun screenOf(kind: String) = when (kind) {
    "draft_ready" -> "review"
    "replies_waiting" -> "inbox"
    "lead_blocked" -> "discover"
    "budget_exceeded" -> "you"
    else -> "home"
}

/**
 * Asks the server for new notices about every quarter of an hour, which Android
 * allows without Google's push service. A watch shows them by itself.
 */
object Notices {
    private const val CHANNEL = "work"

    fun schedule(context: Context) {
        val work = PeriodicWorkRequestBuilder<NoticeWorker>(15, TimeUnit.MINUTES)
            .setConstraints(Constraints(requiredNetworkType = NetworkType.CONNECTED)).build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork("notices", ExistingPeriodicWorkPolicy.KEEP, work)
    }

    fun allowed(context: Context) = (Build.VERSION.SDK_INT < 33 ||
        context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) &&
        context.getSystemService(NotificationManager::class.java).areNotificationsEnabled()

    /** Shows what is new since last time. Names of companies stay off the lock screen. */
    suspend fun check(context: Context, graph: Graph) {
        if (!graph.client.signedIn || !allowed(context)) return
        val seen = graph.prefs.lastNotice
        val fresh = graph.client.notices().takeIf { it.savedAt == null }?.data?.items.orEmpty().filter { it.readAt == null && it.createdAt > seen }
        if (fresh.isEmpty()) return
        val t = Words(graph.prefs.locale)
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL, t("Notifications"), NotificationManager.IMPORTANCE_DEFAULT))
        for ((kind, items) in fresh.groupBy { it.kind }) {
            val open = Intent(Intent.ACTION_VIEW, Uri.parse("prospectra://open/${screenOf(kind)}"), context, MainActivity::class.java)
            manager.notify(
                kind.hashCode(),
                Notification.Builder(context, CHANNEL).setSmallIcon(R.drawable.ic_notice).setContentTitle(t(events[kind] ?: "Notifications"))
                    .setNumber(items.size).setAutoCancel(true)
                    .setContentIntent(PendingIntent.getActivity(context, kind.hashCode(), open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
                    .build(),
            )
        }
        graph.prefs.lastNotice = fresh.maxOf { it.createdAt }
    }
}

class NoticeWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = try {
        Notices.check(applicationContext, (applicationContext as App).graph)
        Result.success()
    } catch (_: ApiError) {
        Result.success() // the next round is soon enough
    }
}
