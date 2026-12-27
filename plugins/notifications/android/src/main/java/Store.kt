package email.slim.notifications

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import android.util.Base64
import android.util.Log
import java.io.File
import java.io.FileNotFoundException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONArray
import org.json.JSONObject

/** The servers and choices of this device. A file outside backups: on another phone none of it would be true. */
class Store private constructor(context: Context) {
    private val file = AtomicFile(File(context.noBackupFilesDir, "notifications.json"))
    private var servers = LinkedHashMap<String, Server>()

    /** Hold the connection. Off: only look every 15 minutes. */
    var stay = true
        private set
    /** The language of the app, which can differ from the phone's. */
    var language: String? = null
        private set

    /** Where this device is registered, when some server goes through a relay. */
    var push: Push? = null
        private set
    private val keys = HashMap<String, Key>()
    private var recent = Recent()

    init {
        try {
            val saved = JSONObject(file.readFully().toString(Charsets.UTF_8))
            stay = saved.getBoolean("stay")
            language = if (saved.isNull("language")) null else saved.getString("language")
            val list = saved.getJSONArray("servers")
            for (i in 0 until list.length()) Server.of(list.getJSONObject(i)) { Vault.open(it) }.let { servers[it.id] = it }
            saved.optJSONObject("push")?.let { p ->
                Vault.open(p.getString("token"))?.let { push = Push(p.getString("relay"), Project.of(p.getJSONObject("project")), it) }
            }
            saved.optJSONObject("keys")?.let { all ->
                all.keys().forEach { id ->
                    val k = all.getJSONObject(id)
                    keys[id] = Key(Base64.decode(k.getString("public"), Base64.NO_WRAP), if (k.isNull("sealed")) null else k.getString("sealed"))
                }
            }
            recent = Recent.of(saved.optJSONObject("recent"))
        } catch (_: FileNotFoundException) {
            // The first start.
        } catch (error: Exception) {
            // The app subscribes again when it starts.
            Log.w(TAG, "The saved servers can't be read: ${error.javaClass.simpleName}")
            servers.clear()
            keys.clear()
            push = null
        }
    }

    @Synchronized fun all(): List<Server> = servers.values.toList()

    /** Those the service holds a stream to. */
    fun direct() = all().filter { it.relay == null }

    @Synchronized fun put(server: Server) {
        servers[server.id] = server
        save()
    }

    @Synchronized fun remove(id: String?) {
        val gone = if (id == null) servers.keys + keys.keys else setOf(id)
        gone.forEach {
            servers.remove(it)
            if (keys.remove(it) != null) Keys.forget(it)
            recent.forget(it)
        }
        save()
    }

    /** Changes a server that is still there. One removed meanwhile stays removed. */
    @Synchronized fun change(id: String, token: String, how: (Server) -> Server) {
        // A message from before a new subscription may not move its cursor.
        val old = servers[id]?.takeIf { it.token == token } ?: return
        servers[id] = how(old)
        save()
    }

    @Synchronized fun options(stay: Boolean?, language: String?) {
        this.stay = stay ?: this.stay
        this.language = language ?: this.language
        save()
    }

    // For the relay

    @Synchronized fun key(server: String): Key? = keys[server]

    @Synchronized fun put(server: String, key: Key) {
        keys[server] = key
        save()
    }

    @Synchronized fun joined(push: Push) {
        this.push = push
        save()
    }

    /** What was registered there doesn't work any more. */
    @Synchronized fun leftRelay() {
        push = null
        staleRelay()
    }

    @Synchronized fun staleRelay() {
        servers.replaceAll { _, it -> if (it.relay == null) it else it.copy(stopped = State.Subscribe) }
        save()
    }

    /** Whether this message is new. */
    @Synchronized fun fresh(server: String, message: Message.Queued): Boolean =
        recent.take(server, message, System.currentTimeMillis()).also { save() }

    private fun save() {
        val all = JSONObject().put("stay", stay).put("language", language)
            .put("servers", JSONArray().also { list -> servers.values.forEach { list.put(it.toJson { text -> Vault.seal(text) }) } })
            .put("push", push?.let { JSONObject().put("relay", it.relay).put("project", it.project.toJson()).put("token", Vault.seal(it.token)) })
            .put("keys", JSONObject().also { all ->
                keys.forEach { (id, key) -> all.put(id, JSONObject().put("public", Base64.encodeToString(key.publicKey, Base64.NO_WRAP)).put("sealed", key.sealed)) }
            })
            .put("recent", recent.toJson())
        val out = file.startWrite()
        try {
            out.write(all.toString().toByteArray())
            file.finishWrite(out)
        } catch (error: Exception) {
            file.failWrite(out)
            throw error
        }
    }

    companion object {
        @Volatile private var only: Store? = null
        fun of(context: Context): Store = only ?: synchronized(this) { only ?: Store(context.applicationContext).also { only = it } }
    }
}

/** Encrypts with a key that stays in the phone's keystore. */
internal object Vault {
    private const val NAME = "slim-email-notifications"
    private const val KIND = "AES/GCM/NoPadding"
    /** The last ones, so storing a cursor doesn't go to the keystore every time. */
    private val sealed = HashMap<String, String>()

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(NAME, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
            init(
                KeyGenParameterSpec.Builder(NAME, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .build(),
            )
            generateKey()
        }
    }

    /** Without [keep] it isn't remembered: for what is long or seldom needed. */
    @Synchronized fun seal(text: String, keep: Boolean = true): String = sealed[text] ?: run {
        val cipher = Cipher.getInstance(KIND).apply { init(Cipher.ENCRYPT_MODE, key()) }
        val done = Base64.encodeToString(cipher.iv + cipher.doFinal(text.toByteArray()), Base64.NO_WRAP)
        if (keep) {
            if (sealed.size > 8) sealed.clear()
            sealed[text] = done
        }
        done
    }

    @Synchronized fun open(text: String): String? = try {
        val all = Base64.decode(text, Base64.NO_WRAP)
        val cipher = Cipher.getInstance(KIND).apply { init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, all, 0, 12)) }
        String(cipher.doFinal(all, 12, all.size - 12)).also { if (it.length < 5000) sealed[it] = text }
    } catch (error: Exception) {
        Log.w(TAG, "It can't be decrypted: ${error.javaClass.simpleName}")
        null
    }
}

internal const val TAG = "SlimNotifications"
