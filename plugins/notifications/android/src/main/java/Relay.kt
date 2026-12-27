package email.slim.notifications

import java.io.IOException
import java.util.concurrent.TimeUnit
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONException
import org.json.JSONObject

/** [code] is for the app, which has the words for it in the person's language. */
class RelayError(val code: String, cause: Throwable? = null) : IOException(code, cause)

/** What an app needs to know of a Firebase project. All of it is public. */
data class Project(val projectId: String, val appId: String, val apiKey: String, val senderId: String) {
    fun toJson(): JSONObject = JSONObject().put("projectId", projectId).put("appId", appId).put("apiKey", apiKey).put("senderId", senderId)

    companion object {
        fun of(j: JSONObject): Project {
            fun text(name: String) = j.getString(name).also { if (it.isBlank() || it.length > 300) throw JSONException(name) }
            return Project(text("projectId"), text("appId"), text("apiKey"), text("senderId"))
        }
    }
}

/** Passes notifications on to Google without being able to read them. Anyone can run one. */
class Relay(address: String, private val client: OkHttpClient = CLIENT) {
    /** `https://host`, and the port if it is a special one. */
    val origin: String = address.trim().toHttpUrlOrNull()
        ?.takeIf { it.isHttps && it.encodedPath == "/" && it.query == null && it.fragment == null && it.username.isEmpty() && it.password.isEmpty() }
        ?.toString()?.trimEnd('/') ?: throw RelayError("relay_address")

    fun project(): Project {
        val config = ask(Request.Builder().url("$origin/v1/config"))
        return read { if (config.isNull("firebase")) throw RelayError("relay_not_offered") else Project.of(config.getJSONObject("firebase")) }
    }

    /** The token goes here and nowhere else. The answer only works for the server with this key. */
    fun register(token: String, serverKey: String): String {
        val body = JSONObject().put("platform", "fcm").put("token", token).put("serverKey", serverKey).toString()
        val answer = ask(Request.Builder().url("$origin/v1/register").post(body.toRequestBody(JSON)))
        return read { answer.getString("address").also { if (!ADDRESS.matches(it)) throw RelayError("relay_invalid") } }
    }

    private fun ask(request: Request.Builder): JSONObject {
        val (code, text) = try {
            client.newCall(request.build()).execute().use { response ->
                val source = response.body.source()
                source.request(LONGEST)
                response.code to source.buffer.readUtf8(minOf(source.buffer.size, LONGEST))
            }
        } catch (error: IOException) {
            throw RelayError("relay_unreachable", error)
        }
        when {
            code == 200 -> return read { JSONObject(text) }
            code == 429 -> throw RelayError("relay_busy")
            code >= 500 -> throw RelayError("relay_unreachable")
        }
        when (runCatching { JSONObject(text).getString("code") }.getOrNull()) {
            "not_offered" -> throw RelayError("relay_not_offered")
            "banned" -> throw RelayError("relay_banned")
            // Another site, or a redirect, which isn't followed.
            else -> throw RelayError("relay_invalid")
        }
    }

    private fun <T> read(what: () -> T): T = try {
        what()
    } catch (error: JSONException) {
        throw RelayError("relay_invalid", error)
    }

    private companion object {
        const val LONGEST = 64 * 1024L
        val JSON = "application/json".toMediaType()
        val ADDRESS = Regex("[A-Za-z0-9_-]{1,1500}")
        val CLIENT: OkHttpClient by lazy {
            OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).callTimeout(30, TimeUnit.SECONDS).build()
        }
    }
}

/**
 * What came in the last day. Through the relay the same message can come
 * twice, and "read elsewhere" can overtake the message it is about.
 */
class Recent(private val known: LinkedHashMap<String, Long> = LinkedHashMap()) {
    /** Whether there is something to do. */
    fun take(server: String, message: Message.Queued, now: Long): Boolean {
        known.values.removeAll { now - it > DAY || it > now + DAY }
        val new = when (message) {
            is Message.Clear -> {
                message.keys.forEach { put("clear/$server/$it", now) }
                true
            }
            is Message.Newer -> false
            is Message.Show -> "clear/$server/${message.key}" !in known && once(server, message, now)
            else -> once(server, message, now)
        }
        while (known.size > MOST) known.remove(known.keys.first())
        return new
    }

    private fun once(server: String, message: Message.Queued, now: Long): Boolean {
        val name = "seen/$server/${message.cursor}"
        return (name !in known).also { put(name, now) }
    }

    private fun put(name: String, now: Long) {
        known.remove(name)
        known[name] = now
    }

    fun forget(server: String) {
        known.keys.removeAll { it.startsWith("clear/$server/") || it.startsWith("seen/$server/") }
    }

    fun toJson() = JSONObject().also { all -> known.forEach { (name, at) -> all.put(name, at) } }

    companion object {
        private const val DAY = 24 * 3_600_000L
        private const val MOST = 1000
        fun of(j: JSONObject?) = Recent(LinkedHashMap<String, Long>().also { all -> if (j != null) for (name in j.keys()) all[name] = j.getLong(name) })
    }
}
