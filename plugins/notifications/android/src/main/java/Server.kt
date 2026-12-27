package email.slim.notifications

import org.json.JSONArray
import org.json.JSONObject

/** One server this device is subscribed to, all of it learned when the phone connected. */
data class Server(
    val id: String,
    val name: String,
    /** https only. */
    val url: String,
    /** SHA-256 of its certificate, when it was paired by code. Then no other is accepted. */
    val certificate: String?,
    /** Opens the stream and nothing else. On disk it is encrypted. */
    val token: String,
    /** The last message dealt with. */
    val cursor: Long,
    /** Milliseconds of silence the server suggests to start with. */
    val ping: Long,
    /** Names for the channels, by account id. */
    val accounts: Map<Long, String> = emptyMap(),
    /** As the app asked the server for; kept here for the settings page only. */
    val show: String = "full",
    val announced: List<Long>? = null,
    /** Why the service gave up, until the app subscribes again. */
    val stopped: State? = null,
    /** Wall clock. */
    val lastContact: Long = 0,
    /** Its messages come through this relay, and no stream is held. */
    val relay: String? = null,
    /** Which mail, kept for renewing the subscription. The server does the choosing. */
    val scope: String = "shared",
    val tabs: List<String> = emptyList(),
) {
    /** Never in a log. */
    override fun toString() = "Server($id)"

    fun toJson(seal: (String) -> String): JSONObject = JSONObject()
        .put("id", id).put("name", name).put("url", url).put("certificate", certificate)
        .put("token", seal(token)).put("cursor", cursor).put("ping", ping)
        .put("accounts", JSONObject().also { all -> accounts.forEach { (id, name) -> all.put(id.toString(), name) } })
        .put("show", show).put("announced", announced?.let(::JSONArray))
        .put("stopped", stopped?.word).put("lastContact", lastContact).put("relay", relay)
        .put("scope", scope).put("tabs", JSONArray(tabs))

    companion object {
        /** [open] gives null for a token that can't be read any more, as when the key is gone. */
        fun of(j: JSONObject, open: (String) -> String?): Server {
            val token = open(j.getString("token"))
            val names = j.getJSONObject("accounts")
            return Server(
                id = j.getString("id"),
                name = j.getString("name"),
                url = j.getString("url"),
                certificate = if (j.isNull("certificate")) null else j.getString("certificate"),
                token = token ?: "",
                cursor = j.getLong("cursor"),
                ping = j.getLong("ping"),
                accounts = names.keys().asSequence().associate { it.toLong() to names.getString(it) },
                show = j.getString("show"),
                announced = j.optJSONArray("announced")?.let { a -> List(a.length()) { a.getLong(it) } },
                stopped = if (token == null) State.Subscribe else State.of(if (j.isNull("stopped")) null else j.getString("stopped")),
                lastContact = j.getLong("lastContact"),
                relay = if (j.isNull("relay")) null else j.getString("relay"),
                scope = j.optString("scope", "shared"),
                tabs = j.optJSONArray("tabs")?.let { a -> List(a.length()) { a.getString(it) } } ?: emptyList(),
            )
        }
    }
}
