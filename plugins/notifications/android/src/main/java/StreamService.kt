package email.slim.notifications

import android.app.Service
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/** Whether something should run, and what. Everything that changes this ends in [refresh]. */
object Keeper {
    @Volatile var engine: Engine? = null
    /** As the running service last saw it. */
    @Volatile var states: Map<String, State> = emptyMap()
    /** The thread on the screen, if the app is in front. */
    @Volatile var visible = false
    /** The person swiped the lasting notification away. */
    @Volatile var hidden = false
    @Volatile var viewing: Pair<String, Long>? = null

    fun allowed(context: Context) = NotificationManagerCompat.from(context).areNotificationsEnabled()

    /** There is a server to listen to, and someone to tell. */
    fun wanted(context: Context) = allowed(context) && Store.of(context).direct().any { it.stopped == null }

    fun refresh(context: Context) {
        CheckJob.plan(context, wanted(context))
        if (wanted(context) && Store.of(context).stay) {
            engine?.reload() ?: start(context)
        } else {
            Log.i(TAG, "Nothing to listen to, or not allowed")
            context.stopService(Intent(context, StreamService::class.java))
        }
    }

    /** False when Android doesn't let it start now. The check every 15 minutes tries again. */
    fun start(context: Context): Boolean = try {
        ContextCompat.startForegroundService(context, Intent(context, StreamService::class.java))
        true
    } catch (error: IllegalStateException) {
        // ForegroundServiceStartNotAllowedException is one, and only exists since Android 12.
        Log.i(TAG, "Not allowed to start now")
        false
    }
}

/** Holds the streams while the app is closed. Its type and why: docs/notifications-android.md. */
class StreamService : Service() {
    @Volatile private var engine: Engine? = null
    private var said: String? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val notices = Notices(this)
        if (intent?.action == OFF) Store.of(this).options(stay = false, language = null)
        Keeper.hidden = false
        try {
            // Within five seconds of being started, whatever comes after.
            val type = if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0
            ServiceCompat.startForeground(this, Notices.CONNECTION, notices.connection(said ?: notices.sentence(Store.of(this).direct().map { it to State.Connecting })), type)
        } catch (error: IllegalStateException) {
            Log.i(TAG, "Not allowed in the foreground now")
            stopSelf()
            return START_NOT_STICKY
        }
        if (!Keeper.wanted(this) || !Store.of(this).stay) {
            stop(leave = false)
            return START_NOT_STICKY
        }
        if (engine == null) engine = Engine(this, ::changed).also { Keeper.engine = it } else engine?.reload()
        return START_STICKY
    }

    /** On the engine's thread. */
    private fun changed(links: List<Link>) {
        Keeper.states = links.associate { it.server.id to it.state }
        val notices = Notices(this)
        val text = notices.sentence(links.map { it.server to it.state })
        if (text != said) {
            said = text
            if (!Keeper.hidden || links.any { it.state.final }) notices.update(text)
        }
        // Nothing left that it could do by itself. The notification stays and says what to do.
        if (links.isNotEmpty() && links.all { it.state.final }) stop(leave = links.any { it.state != State.Replaced })
    }

    private fun stop(leave: Boolean) {
        Log.i(TAG, "The service ends")
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        if (leave) said?.let { Notices(this).update(it, over = true) }
        // From now on a new subscription starts it again instead of talking to this one.
        engine?.stop()
        engine = null
        Keeper.engine = null
        stopSelf()
    }

    override fun onDestroy() {
        // Another one may already have taken its place.
        engine?.let {
            it.stop()
            if (Keeper.engine === it) Keeper.engine = null
        }
        engine = null
        if (Keeper.engine == null) Keeper.states = emptyMap()
    }

    companion object {
        const val OFF = "email.slim.notifications.OFF"
    }
}

/** After a restart or an update, when a sleeping phone has to send a ping, and before a meeting. */
class Starter : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            TICK -> Keeper.engine?.tick() ?: Keeper.refresh(context)
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> {
                Keeper.refresh(context)
                Reminders.ring(context)
            }
            HIDDEN -> Keeper.hidden = true
            RING, Intent.ACTION_TIMEZONE_CHANGED, Intent.ACTION_TIME_CHANGED -> Reminders.ring(context)
        }
    }

    companion object {
        const val TICK = "email.slim.notifications.TICK"
        const val HIDDEN = "email.slim.notifications.HIDDEN"
        const val RING = "email.slim.notifications.RING"
    }
}

/**
 * The net below the service: every 15 minutes it starts it again, or, where that
 * isn't allowed or wanted, looks for what waits by itself. Android's own
 * scheduler, which WorkManager would also use, so there is nothing to add to the app.
 */
class CheckJob : JobService() {
    private var engine: Engine? = null

    override fun onStartJob(params: JobParameters): Boolean {
        if (Keeper.engine != null || !Keeper.wanted(this)) return false
        if (Store.of(this).stay && Keeper.start(this)) return false
        engine = Engine(this, {}, once = { jobFinished(params, false) })
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        engine?.stop()
        return false
    }

    companion object {
        private const val ID = 0x511E
        private const val PERIOD = 15 * 60_000L

        fun plan(context: Context, wanted: Boolean) {
            val jobs = context.getSystemService(JobScheduler::class.java)
            if (!wanted) return jobs.cancel(ID)
            // Planning it again would start the 15 minutes over.
            if (jobs.getPendingJob(ID) != null) return
            jobs.schedule(
                JobInfo.Builder(ID, ComponentName(context, CheckJob::class.java))
                    .setPeriodic(PERIOD).setPersisted(true).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build(),
            )
        }
    }
}
