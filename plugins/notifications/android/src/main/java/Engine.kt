package email.slim.notifications

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import kotlin.math.max

/**
 * Runs the streams of all servers on one thread, and gives them what they have
 * no idea of: the network, the time and a phone that falls asleep.
 *
 * [once]: take what waits and stop, for the check every 15 minutes.
 */
class Engine(
    private val context: Context,
    private val changed: (List<Link>) -> Unit,
    private val once: (() -> Unit)? = null,
) {
    private val store = Store.of(context)
    private val notices = Notices(context)
    private val thread = HandlerThread("notifications").apply { start() }
    private val handler = Handler(thread.looper)
    private val networks = context.getSystemService(ConnectivityManager::class.java)
    private val alarms = context.getSystemService(AlarmManager::class.java)
    private val awake = context.getSystemService(PowerManager::class.java)
        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "SlimEmail:notifications").apply { setReferenceCounted(false) }
    private val began = SystemClock.elapsedRealtime()

    private var links = emptyList<Link>()
    private var network: Network? = null
    private var blocked = false
    private var stopped = false
    private val again = Runnable { onThread {} }

    private val opener = Sockets { LocalNetwork.refused(context) && !overVpn() }.let { sockets ->
        Opener { server, heard ->
            sockets.open(server, object : Heard {
                override fun opened() = onThread { heard.opened() }
                override fun text(text: String) = onThread { heard.text(text) }
                override fun ended(why: End) = onThread {
                    Log.i(TAG, "Stream ended: ${if (why is End.Lost) "lost" else why.toString()}")
                    heard.ended(why)
                }
            })
        }
    }

    private val outlet = object : Outlet {
        private val written = HashMap<String, Long>()

        override fun handle(server: Server, message: Message.Queued) {
            notices.show(server, message)
            store.change(server.id, server.token) { it.copy(cursor = message.cursor, lastContact = System.currentTimeMillis()) }
        }

        override fun heard(server: Server) {
            // For the settings page. Not worth writing for every ping.
            val now = SystemClock.elapsedRealtime()
            if (now - (written[server.id] ?: -HOUR) < 60_000) return
            written[server.id] = now
            store.change(server.id, server.token) { it.copy(lastContact = System.currentTimeMillis()) }
        }

        override fun stopped(server: Server, state: State) {
            // "Replaced" is over with the next start of the service; the others need the app.
            if (state != State.Replaced) store.change(server.id, server.token) { it.copy(stopped = state) }
        }
    }

    private val watcher = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = onThread {
            val fresh = network != this@Engine.network
            this@Engine.network = network
            links.forEach { it.network(!blocked, fresh) }
        }

        override fun onLost(network: Network) = onThread {
            if (network != this@Engine.network) return@onThread
            this@Engine.network = null
            links.forEach { it.network(online = false, fresh = false) }
        }

        // In deep sleep Android closes the network to apps that weren't exempted.
        override fun onBlockedStatusChanged(network: Network, blocked: Boolean) = onThread {
            if (this@Engine.blocked == blocked) return@onThread
            this@Engine.blocked = blocked
            links.forEach { it.network(this@Engine.network != null && !blocked, fresh = false) }
        }
    }

    init {
        // Known at once, or it would say "Waiting for a network" for a moment. The callback has the last word.
        network = networks.activeNetwork
        reload()
        networks.registerDefaultNetworkCallback(watcher)
        // The callback says nothing at all when there is no network.
        if (once != null) handler.postDelayed({ onThread {} }, 1000)
    }

    /** Servers were added, changed or removed. Streams of the others stay as they are. */
    fun reload() = onThread {
        val old = links.associateBy { it.server.id }
        links = store.direct().map { server ->
            old[server.id]?.takeIf { same(it.server, server) && !it.state.final } ?: Link(server, opener, outlet, SystemClock::elapsedRealtime).also {
                old[server.id]?.stop()
                if (network != null && !blocked) it.network(online = true, fresh = true)
            }
        }
        old.values.filter { it !in links && links.none { l -> l.server.id == it.server.id } }.forEach { it.stop() }
    }

    fun hurry() = onThread { links.forEach { it.hurry() } }

    /** The alarm rang. */
    fun tick() = onThread {}

    fun stop() {
        handler.post {
            if (stopped) return@post
            stopped = true
            networks.unregisterNetworkCallback(watcher)
            links.forEach { it.stop() }
            handler.removeCallbacksAndMessages(null)
            alarms.cancel(alarm())
            if (awake.isHeld) awake.release()
            thread.quitSafely()
        }
    }

    private fun same(a: Server, b: Server) = a.token == b.token && a.url == b.url && a.certificate == b.certificate && b.stopped == null

    /**
     * Everything happens here, one after the other, and with the phone awake.
     * Not called `run`: inside an object that would be Kotlin's own, on the caller's thread.
     */
    private fun onThread(what: () -> Unit) {
        awake.acquire(10_000)
        handler.post {
            if (stopped) return@post
            try {
                what()
                links.forEach { it.tick() }
            } catch (error: Exception) {
                // One bad moment may not end the connection for good. The message isn't acknowledged, so it comes again.
                Log.e(TAG, "Failed", error)
            }
            changed(links)
            if (once != null && done()) {
                stop()
                once.invoke()
            } else plan()
        }
    }

    private fun done(): Boolean {
        val age = SystemClock.elapsedRealtime() - began
        return age > 60_000 || (age > 2_000 && links.all { it.state != State.Connecting && (it.state != State.Connected || it.quiet > 3_000) })
    }

    private fun plan() {
        val now = SystemClock.elapsedRealtime()
        val next = links.mapNotNull { it.wake }.minOrNull()
        handler.removeCallbacks(again)
        val urgent = links.any { it.urgent }
        if (once != null) {
            handler.postDelayed(again, 1000)
            awake.acquire(10_000)
            return
        }
        if (next == null) {
            alarms.cancel(alarm())
            if (awake.isHeld) awake.release()
            return
        }
        val wait = max(0, next - now)
        handler.postDelayed(again, wait)
        if (urgent) {
            // Too short for an alarm: stay awake for it.
            awake.acquire(wait + 5_000)
        } else {
            // The handler's clock stands still while the phone sleeps, the alarm's doesn't.
            alarms.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, next, alarm())
            if (awake.isHeld) awake.release()
        }
    }

    private fun alarm() = PendingIntent.getBroadcast(
        context, 0, Intent(context, Starter::class.java).setAction(Starter.TICK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private fun overVpn(): Boolean {
        val n = networks.activeNetwork ?: return false
        return networks.getNetworkCapabilities(n)?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true
    }

    private companion object {
        const val HOUR = 3_600_000L
    }
}

/** Android 17 and up: https://developer.android.com/privacy-and-security/local-network-permission */
object LocalNetwork {
    const val PERMISSION = "android.permission.ACCESS_LOCAL_NETWORK"

    fun refused(context: Context) = Build.VERSION.SDK_INT >= 37 && context.applicationInfo.targetSdkVersion >= 37 &&
        context.checkSelfPermission(PERMISSION) != android.content.pm.PackageManager.PERMISSION_GRANTED
}
