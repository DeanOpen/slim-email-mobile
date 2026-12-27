package email.slim.mailwidgets

import android.content.Context
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

class Mail(val id: Long, val from: String, val subject: String, val at: Long, val unread: Boolean)

class Event(val id: Long, val title: String, val place: String, val start: Long, val end: Long, val allDay: Boolean)

/** The last thing the app told the widgets. */
class Snapshot(private val json: JSONObject) {
    val unread: Int get() = json.optInt("unread")
    /** False when the person chose to keep names and subjects off the home screen. */
    val content: Boolean get() = json.optBoolean("content", true)
    val mails: List<Mail> get() = json.list("mails") {
        Mail(it.getLong("id"), it.optString("from"), it.optString("subject"), it.optLong("at"), it.optBoolean("unread"))
    }
    val events: List<Event> get() = json.list("events") {
        Event(it.getLong("id"), it.optString("title"), it.optString("place"), it.optLong("start"), it.optLong("end"), it.optBoolean("allDay"))
    }

    /** Words in the language chosen in the app; the system's until the app has run once. */
    fun word(context: Context, key: String, fallback: Int): String =
        json.optJSONObject("words")?.optString(key)?.takeIf { it.isNotEmpty() } ?: context.getString(fallback)

    companion object {
        /** Names and subjects: private to the app, and left out of cloud backups. */
        private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, "widgets.json"))

        fun read(context: Context): Snapshot = Snapshot(
            try {
                JSONObject(String(file(context).readFully()))
            } catch (_: Exception) {
                JSONObject()
            },
        )

        fun write(context: Context, text: String) {
            JSONObject(text)
            val file = file(context)
            val out = file.startWrite()
            try {
                out.write(text.toByteArray())
                file.finishWrite(out)
            } catch (error: Exception) {
                file.failWrite(out)
                throw error
            }
        }
    }
}

private fun <T> JSONObject.list(key: String, make: (JSONObject) -> T): List<T> {
    val all = optJSONArray(key) ?: JSONArray()
    return (0 until all.length()).mapNotNull { i -> all.optJSONObject(i)?.let { runCatching { make(it) }.getOrNull() } }
}
