package email.slim.notifications

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.util.AtomicFile
import android.util.Log
import java.io.File
import java.io.FileNotFoundException
import org.json.JSONArray
import org.json.JSONObject

/** One meeting, or one time of a repeating one. Times are moments, so they hold in any time zone. */
data class Reminder(val key: String, val title: String, val place: String?, val start: Long, val end: Long, /** When to say so. */ val at: Long) {
    fun toJson(): JSONObject = JSONObject().put("key", key).put("title", title).put("place", place).put("start", start).put("end", end).put("at", at)

    companion object {
        fun of(j: JSONObject) = Reminder(
            j.getString("key"), j.getString("title"), if (j.isNull("place")) null else j.getString("place"), j.getLong("start"), j.getLong("end"), j.getLong("at"),
        )
    }
}

/** Which are due and when to look next. Without a clock, so it can be tested. */
object Agenda {
    /** An alarm this close is at most two and a quarter minutes late, unless the phone sleeps deeply. */
    const val NEAR = 3 * 60_000L
    /** A little after the start it still helps, later it doesn't. */
    const val LATE = 10 * 60_000L

    private fun open(all: List<Reminder>, done: Set<String>, now: Long) = all.filter { it.key !in done && now < it.start + LATE }

    fun due(all: List<Reminder>, done: Set<String>, now: Long) = open(all, done, now).filter { it.at <= now }.sortedBy { it.start }

    fun next(all: List<Reminder>, done: Set<String>, now: Long): Long? = open(all, done, now).minOfOrNull { it.at }?.let { aim(now, it) }

    /**
     * An inexact alarm comes up to three quarters of its waiting time late. So a
     * far one is set for a moment that is early even when it is late, and there
     * the next is set, closer. A month takes about a dozen.
     */
    fun aim(now: Long, at: Long): Long = if (at - now <= NEAR) maxOf(at, now) else now + (at - now) * 4 / 7
}

/** Meeting reminders, set by the phone from its own copy of the calendar. No server is involved. */
object Reminders {
    private var all = emptyList<Reminder>()
    private var done = LinkedHashSet<String>()
    private var loaded = false

    private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, "reminders"))

    private fun load(context: Context) {
        if (loaded) return
        loaded = true
        try {
            val saved = JSONObject(Vault.open(file(context).readFully().toString(Charsets.UTF_8)) ?: return)
            all = saved.getJSONArray("all").let { a -> List(a.length()) { Reminder.of(a.getJSONObject(it)) } }
            saved.getJSONArray("done").let { a -> repeat(a.length()) { done += a.getString(it) } }
        } catch (_: FileNotFoundException) {
            // None yet.
        } catch (error: Exception) {
            // The app sends them again when it opens.
            Log.w(TAG, "The reminders can't be read: ${error.javaClass.simpleName}")
        }
    }

    private fun save(context: Context) {
        val text = JSONObject().put("all", JSONArray().also { a -> all.forEach { a.put(it.toJson()) } }).put("done", JSONArray(done)).toString()
        val file = file(context)
        val out = file.startWrite()
        try {
            out.write(Vault.seal(text, keep = false).toByteArray())
            file.finishWrite(out)
        } catch (error: Exception) {
            file.failWrite(out)
            throw error
        }
    }

    /** All there are. What isn't among them any more is taken back, also from the screen. */
    @Synchronized fun set(context: Context, wanted: List<Reminder>) {
        load(context)
        val keys = wanted.map { it.key }.toSet()
        val now = System.currentTimeMillis()
        val notices = Notices(context)
        // One that has begun isn't in the new list either, and stays.
        all.filter { it.key !in keys && it.key in done && it.start > now }.forEach { notices.unmeet(it.key) }
        all = wanted
        done.retainAll(keys)
        ring(context)
    }

    /** After an alarm, a restart, an update or a changed clock or time zone: says what is due, and sets the next alarm. */
    @Synchronized fun ring(context: Context) {
        load(context)
        val now = System.currentTimeMillis()
        for (one in Agenda.due(all, done, now)) {
            // Also when notifications are off, or it would stay due.
            done += one.key
            Notices(context).meet(one)
        }
        all = all.filter { now < it.start + Agenda.LATE }
        done.retainAll(all.map { it.key }.toSet())
        save(context)
        val alarms = context.getSystemService(AlarmManager::class.java)
        val alarm = PendingIntent.getBroadcast(
            context, 1, Intent(context, Starter::class.java).setAction(Starter.RING), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        // Not an exact one: that needs a permission of its own, meant for clocks and calendars.
        Agenda.next(all, done, now)?.let { alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, it, alarm) } ?: alarms.cancel(alarm)
    }
}
