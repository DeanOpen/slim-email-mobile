package email.slim.notifications

import org.json.JSONException
import org.json.JSONObject

/** What the server says, as in its docs/notifications.md, "On the wire". */
sealed interface Message {
    /** A message of its own place in the queue, acknowledged by its cursor. */
    sealed interface Queued : Message {
        val cursor: Long
    }

    data class Show(
        override val cursor: Long,
        val key: String,
        val account: Long,
        val thread: Long,
        /** Missing when the person chose not to show it. The phone then writes its own words. */
        val title: String?,
        val body: String?,
        val at: Long,
    ) : Queued

    data class Clear(override val cursor: Long, val keys: List<String>) : Queued
    data class More(override val cursor: Long, val count: Int) : Queued
    data class Test(override val cursor: Long) : Queued

    /** From a newer server. It is acknowledged when it has a cursor, or it would come again forever. */
    data class Newer(override val cursor: Long) : Queued
    data object Pong : Message
}

object Wire {
    const val PING = """{"type":"ping"}"""
    private const val LONGEST = 64 * 1024

    fun ack(cursor: Long) = """{"type":"ack","cursor":$cursor}"""

    /** Null for what can't be read. A server is never trusted to send something well-formed. */
    fun read(text: String): Message? {
        if (text.length > LONGEST) return null
        return try {
            val m = JSONObject(text)
            when (m.optString("type")) {
                "pong" -> Message.Pong
                "show" -> Message.Show(
                    cursor = m.getLong("cursor"),
                    key = m.getString("key").take(200),
                    account = m.getLong("account"),
                    thread = m.getLong("thread"),
                    title = m.text("title", 300),
                    body = m.text("body", 1000),
                    at = m.optLong("at"),
                )
                "clear" -> m.getJSONArray("keys").let { keys ->
                    Message.Clear(m.getLong("cursor"), List(keys.length()) { keys.getString(it) })
                }
                "more" -> Message.More(m.getLong("cursor"), m.getInt("count"))
                "test" -> Message.Test(m.getLong("cursor"))
                else -> if (m.has("cursor")) Message.Newer(m.getLong("cursor")) else null
            }
        } catch (_: JSONException) {
            null
        }
    }

    private fun JSONObject.text(name: String, longest: Int): String? =
        if (isNull(name)) null else getString(name).take(longest).takeIf { it.isNotBlank() }
}
