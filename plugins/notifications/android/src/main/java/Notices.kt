package email.slim.notifications

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationChannelGroup
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.content.res.Configuration
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.format.DateUtils
import androidx.core.app.NotificationCompat
import java.util.Locale

/** What is on the screen: one line about the connection, and the mail. */
class Notices(private val context: Context) {
    private val manager = context.getSystemService(NotificationManager::class.java)
    private val words: Context = Store.of(context).language?.let { tag ->
        context.createConfigurationContext(Configuration(context.resources.configuration).apply { setLocale(Locale.forLanguageTag(tag)) })
    } ?: context

    // The connection

    fun sentence(all: List<Pair<Server, State>>): String {
        // What needs the person comes first, then what is wrong, then what is fine.
        for (state in listOf(State.Subscribe, State.Other, State.Certificate, State.Local, State.Retrying, State.Offline, State.Connecting)) {
            val name = all.find { it.second == state }?.first?.name ?: continue
            return when (state) {
                State.Subscribe -> words.getString(R.string.sn_subscribe)
                State.Other -> words.getString(R.string.sn_other, name)
                State.Certificate -> words.getString(R.string.sn_certificate, name)
                State.Local -> words.getString(R.string.sn_local)
                State.Retrying -> words.getString(R.string.sn_retry, name)
                State.Offline -> words.getString(R.string.sn_offline)
                else -> words.getString(R.string.sn_connecting, name)
            }
        }
        val names = all.map { it.first.name }.reduceOrNull { a, b -> words.getString(R.string.sn_and, a, b) } ?: "Slim Email"
        return words.getString(R.string.sn_connected, names)
    }

    fun connection(text: String, over: Boolean = false): Notification {
        settle.removeCallbacksAndMessages(null)
        val channel = if (over) ATTENTION else CHANNEL
        manager.createNotificationChannel(
            NotificationChannel(channel, words.getString(if (over) R.string.sn_attention else R.string.sn_connection), NotificationManager.IMPORTANCE_LOW).apply {
                setShowBadge(false)
                setSound(null, null)
            },
        )
        val builder = NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.sn_mail)
            .setContentTitle(text)
            .setContentIntent(open("slimemail://notifications"))
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setSilent(true)
            .setShowWhen(false)
            .setAutoCancel(over)
        if (!over) {
            // Swiped away, it stays away until the service starts again. Android wants one at every start.
            val hidden = Intent(context, Starter::class.java).setAction(Starter.HIDDEN)
            builder.setDeleteIntent(PendingIntent.getBroadcast(context, 0, hidden, PendingIntent.FLAG_IMMUTABLE))
            // Only the person can turn it off for good, on this page.
            val page = Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName).putExtra(Settings.EXTRA_CHANNEL_ID, CHANNEL)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            builder.addAction(0, words.getString(R.string.sn_hide), PendingIntent.getActivity(context, 1, page, PendingIntent.FLAG_IMMUTABLE))
            val off = Intent(context, StreamService::class.java).setAction(StreamService.OFF)
            builder.addAction(0, words.getString(R.string.sn_off), PendingIntent.getService(context, 0, off, PendingIntent.FLAG_IMMUTABLE))
        }
        return builder.build()
    }

    fun update(text: String, over: Boolean = false) {
        manager.notify(CONNECTION, connection(text, over))
        // Android drops changes that come too quickly, and the last one is the one that counts.
        settle.postDelayed({
            val shown = manager.activeNotifications.find { it.id == CONNECTION }?.notification ?: return@postDelayed
            val same = shown.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() == text && (shown.flags and Notification.FLAG_AUTO_CANCEL != 0) == over
            if (!same) update(text, over)
        }, 1500)
    }

    fun connectionGone() = manager.cancel(CONNECTION)

    // Mail

    fun show(server: Server, message: Message.Queued) {
        when (message) {
            is Message.Show -> mail(server, message)
            is Message.Clear -> clear(server, message.keys.map { tag(server.id, it) }.toSet())
            is Message.More -> post(server, tag(server.id, "more"), channel(server, null), null) {
                // One can come for each account, and they share a notification.
                val before = manager.activeNotifications.find { it.tag == tag(server.id, "more") }?.notification?.extras
                // The same one again isn't more mail.
                val count = (before?.getInt(COUNT) ?: 0) + if (before != null && before.getLong(CURSOR) >= message.cursor) 0 else message.count
                setContentTitle(words.resources.getQuantityString(R.plurals.sn_more, count, count))
                addExtras(android.os.Bundle().apply { putInt(COUNT, count); putLong(CURSOR, message.cursor) })
                setContentIntent(open("slimemail://inbox"))
            }
            is Message.Test -> post(server, tag(server.id, "test"), channel(server, null), null) {
                setContentTitle(words.getString(R.string.sn_test_title))
                setContentText(words.getString(R.string.sn_test, server.name))
                setContentIntent(open("slimemail://notifications"))
            }
            is Message.Newer -> Unit
        }
    }

    /** Nobody knows how many. */
    fun many(server: Server) = post(server, tag(server.id, "more"), channel(server, null), null) {
        setContentTitle(words.getString(R.string.sn_many))
        setContentIntent(open("slimemail://inbox"))
    }

    // Meetings

    fun meet(r: Reminder) {
        val now = System.currentTimeMillis()
        manager.createNotificationChannel(NotificationChannel(MEETINGS, words.getString(R.string.sn_meetings), NotificationManager.IMPORTANCE_HIGH))
        // Written now, so it is right in the time zone the phone is in now.
        val day = if (DateUtils.isToday(r.start)) 0 else DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_SHOW_WEEKDAY
        val time = DateUtils.formatDateTime(words, r.start, DateUtils.FORMAT_SHOW_TIME or day)
        fun base() = NotificationCompat.Builder(context, MEETINGS).setSmallIcon(R.drawable.sn_mail).setCategory(NotificationCompat.CATEGORY_EVENT).setContentText(time)
        manager.notify(
            r.key, MEETING,
            base().setContentTitle(r.title).setContentText(listOfNotNull(time, r.place).joinToString(", "))
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setPublicVersion(base().setContentTitle(words.getString(R.string.sn_meeting)).build())
                .setPriority(NotificationCompat.PRIORITY_HIGH).setAutoCancel(true)
                .setTimeoutAfter((r.end - now).coerceAtLeast(5 * 60_000L))
                .setContentIntent(open("slimemail://calendar/${r.start}")).build(),
        )
    }

    fun unmeet(key: String) = manager.cancel(key, MEETING)

    private fun mail(server: Server, m: Message.Show) {
        if (Keeper.visible && Keeper.viewing == server.id to m.thread) return
        val group = "${server.id}/${m.account}"
        val account = server.accounts[m.account]
        post(server, tag(server.id, m.key), channel(server, m.account), group) {
            setContentTitle(m.title ?: words.getString(R.string.sn_mail))
            m.body?.let {
                setContentText(it.lineSequence().first())
                setStyle(NotificationCompat.BigTextStyle().bigText(it))
            }
            account?.let(::setSubText)
            if (m.at > 0) setWhen(m.at).setShowWhen(true)
            setContentIntent(open("slimemail://thread/${m.thread}?server=${Uri.encode(server.id)}"))
            addExtras(android.os.Bundle().apply { putLong(THREAD, m.thread) })
            setPublicVersion(base(channel(server, m.account)).setContentTitle(words.getString(R.string.sn_mail)).apply { account?.let(::setSubText) }.build())
        }
        // It never changes, and Android counts every update.
        if (manager.activeNotifications.none { it.tag == "$group/all" }) manager.notify(
            "$group/all", SUMMARY,
            base(channel(server, m.account)).setGroup(group).setGroupSummary(true).setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
                .setContentTitle(words.getString(R.string.sn_mail)).apply { account?.let(::setSubText) }
                .setContentIntent(open("slimemail://inbox")).build(),
        )
    }

    private fun post(server: Server, tag: String, channel: String, group: String?, fill: NotificationCompat.Builder.() -> Unit) {
        // Android takes no more than 50 from one app, and drops the newest.
        val shown = manager.activeNotifications.filter { it.id == MAIL }
        if (shown.none { it.tag == tag }) shown.sortedBy { it.notification.`when` }.dropLast(MOST - 1).forEach { manager.cancel(it.tag, it.id) }
        // After a day without network they come all at once: one sound is enough.
        val now = SystemClock.elapsedRealtime()
        val burst = now - lastSound < 5_000
        if (!burst) lastSound = now
        manager.notify(tag, MAIL, base(channel).setGroup(group).setSilent(burst).apply(fill).build())
    }

    private fun base(channel: String) = NotificationCompat.Builder(context, channel)
        .setSmallIcon(R.drawable.sn_mail)
        .setCategory(NotificationCompat.CATEGORY_EMAIL)
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setAutoCancel(true)
        // The same message again replaces itself without a sound.
        .setOnlyAlertOnce(true)

    private fun clear(server: Server, tags: Set<String>) = remove { it.tag in tags && it.tag.startsWith("${server.id}/") }

    /** It was opened here, so there is nothing to announce any more. */
    fun opened(server: String, thread: Long) = remove { it.tag.startsWith("$server/") && it.notification.extras.getLong(THREAD, -1) == thread }

    /** A server left: its mail and its channels go too. */
    fun forget(server: String) {
        remove { it.tag.startsWith("$server/") }
        manager.notificationChannels.filter { it.id.startsWith("$server/") }.forEach { manager.deleteNotificationChannel(it.id) }
        manager.deleteNotificationChannelGroup(server)
    }

    private fun remove(which: (android.service.notification.StatusBarNotification) -> Boolean) {
        val shown = manager.activeNotifications.filter { it.id == MAIL && it.tag != null }
        val (gone, left) = shown.partition(which)
        gone.forEach { manager.cancel(it.tag, it.id) }
        // A group's heading would stay behind alone.
        val groups = left.map { it.notification.group }.toSet()
        gone.map { it.notification.group }.filter { it != null && it !in groups }.toSet().forEach { manager.cancel("$it/all", SUMMARY) }
    }

    /** One per account, so each can be silenced or have its own sound in the system's settings. */
    private fun channel(server: Server, account: Long?): String {
        val name = account?.let { server.accounts[it] }
        val id = "${server.id}/${if (name == null) "others" else account}"
        manager.createNotificationChannelGroup(NotificationChannelGroup(server.id, server.name))
        manager.createNotificationChannel(
            NotificationChannel(id, name ?: words.getString(R.string.sn_others), NotificationManager.IMPORTANCE_DEFAULT).apply { group = server.id },
        )
        return id
    }

    /** At once, so they can be found in the system's settings before the first mail. */
    fun channels(server: Server) {
        server.accounts.keys.forEach { channel(server, it) }
        manager.notificationChannels.filter { it.group == server.id && it.id != "${server.id}/others" && it.id.substringAfterLast('/').toLongOrNull() !in server.accounts }
            .forEach { manager.deleteNotificationChannel(it.id) }
    }

    /** To the app itself, by name: no other app can take it. */
    private fun open(address: String): PendingIntent? {
        val app = context.packageManager.getLaunchIntentForPackage(context.packageName)?.component ?: return null
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(address)).setComponent(app).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    private fun tag(server: String, key: String) = "$server/$key"

    companion object {
        const val CONNECTION = 0x5114
        private const val CHANNEL = "connection"
        /** What needs the person has its own, so hiding the lasting one doesn't hide it. */
        private const val ATTENTION = "connection-attention"
        private const val MAIL = 0x5115
        private const val SUMMARY = 0x5116
        private const val MEETING = 0x5117
        private const val MEETINGS = "meetings"
        private const val MOST = 40
        private const val THREAD = "slim.thread"
        private const val COUNT = "slim.count"
        private const val CURSOR = "slim.cursor"
        @Volatile private var lastSound = -10_000L
        private val settle = Handler(Looper.getMainLooper())
    }
}
