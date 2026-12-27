package email.slim.notifications

import android.content.Context
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Log
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.PublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.PKCS8EncodedKeySpec
import java.util.Base64
import javax.crypto.KeyAgreement
import org.json.JSONObject

/** The relay this device is registered at. One at a time: an app can only listen to one Firebase project. */
data class Push(val relay: String, val project: Project, val token: String) {
    /** Never in a log. */
    override fun toString() = "Push($relay)"
}

/** The other way to be told: no connection of our own, Google wakes the app. */
object Relays {
    class Joined(val relay: String, val address: String, val publicKey: String)

    @Volatile private var joining = false

    /**
     * Registers this device. The app then hands the answer to the person's server.
     * Not on the main thread.
     */
    @Synchronized fun join(context: Context, server: String, address: String, serverKey: String): Joined {
        val relay = Relay(address)
        if (!Google.available(context)) throw RelayError("relay_no_google")
        // Asked before anything is given up: a wrong address changes nothing.
        val project = relay.project()
        val store = Store.of(context)
        joining = true
        try {
            store.push?.let { old ->
                if (old.relay == relay.origin && old.project == project) return@let
                google { Google.forget(context, old.project) }
                store.leftRelay()
            }
            val token = google { Google.start(context, project); Google.token() }
            store.joined(Push(relay.origin, project, token))
            return Joined(relay.origin, relay.register(token, serverKey), Keys.publicKey(store, server))
        } finally {
            joining = false
        }
    }

    private fun <T> google(what: () -> T): T = try {
        what()
    } catch (error: Exception) {
        Log.w(TAG, "Google's part failed: ${error.cause?.javaClass?.simpleName ?: error.javaClass.simpleName}")
        throw RelayError("relay_google", error)
    }

    /** Google forgets this device once no server uses the relay any more. Not on the main thread. */
    @Synchronized fun leave(context: Context) {
        val store = Store.of(context)
        val push = store.push ?: return
        if (store.all().any { it.relay != null }) return
        // Without a network it stays known there, but nobody sends to it.
        runCatching { google { Google.forget(context, push.project) } }
        store.leftRelay()
    }

    /** Before the first message of a new process. */
    fun wake(context: Context) {
        Store.of(context).push?.let { Google.start(context, it.project) }
    }

    fun took(context: Context, text: String) {
        try {
            find(context, text)
        } catch (error: Exception) {
            Log.w(TAG, "A message can't be read: ${error.javaClass.simpleName}")
        }
    }

    private fun find(context: Context, text: String) {
        val store = Store.of(context)
        for (server in store.all()) {
            val key = store.key(server.id) ?: continue
            val opened = Letter.open(text, key.publicKey) { Keys.agree(server.id, key, it) } ?: continue
            val letter = JSONObject(opened)
            val message = Wire.read(letter.getJSONObject("message").toString())
            if (letter.getString("server") != server.id || message !is Message.Queued) return
            if (store.fresh(server.id, message)) Notices(context).show(server, message)
            store.change(server.id, server.token) { it.copy(lastContact = System.currentTimeMillis()) }
            return
        }
    }

    fun dropped(context: Context) = Store.of(context).all().filter { it.relay != null }.forEach { Notices(context).many(it) }

    /** Google gave this device a new token. Only the app can tell the server, because only it is signed in there. */
    fun renewed(context: Context, token: String) {
        val store = Store.of(context)
        val push = store.push ?: return
        if (joining || push.token == token) return
        store.staleRelay()
        val server = store.all().firstOrNull { it.relay != null } ?: return
        val notices = Notices(context)
        notices.update(notices.sentence(listOf(server to State.Subscribe)), over = true)
    }
}

/** This phone's half of a key pair for one server. [sealed] is null when the private key is in the keystore itself. */
class Key(val publicKey: ByteArray, val sealed: String?)

object Keys {
    private const val PROVIDER = "AndroidKeyStore"

    private fun alias(server: String) =
        "slim-email-relay-" + MessageDigest.getInstance("SHA-256").digest(server.toByteArray()).take(12).joinToString("") { "%02x".format(it) }

    /** Made once for each server, as base64url. */
    fun publicKey(store: Store, server: String): String {
        // A key the phone can't use any more, as after a changed screen lock on some phones, is replaced.
        val key = store.key(server)?.takeIf { runCatching { agree(server, it, Letter.point(it.publicKey)) }.isSuccess } ?: make(server).also { store.put(server, it) }
        return Base64.getUrlEncoder().withoutPadding().encodeToString(key.publicKey)
    }

    /** From Android 12 the private key never leaves the keystore. Before, and where the keystore can't, it is encrypted by it. */
    private fun make(server: String): Key {
        if (Build.VERSION.SDK_INT >= 31) {
            try {
                val pair = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, PROVIDER).run {
                    initialize(
                        KeyGenParameterSpec.Builder(alias(server), KeyProperties.PURPOSE_AGREE_KEY)
                            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1")).build(),
                    )
                    generateKeyPair()
                }
                val key = Key(Letter.bytes(pair.public), null)
                // Some phones make the key and then can't use it.
                agree(server, key, pair.public)
                return key
            } catch (error: Exception) {
                Log.i(TAG, "The keystore can't hold this key: ${error.javaClass.simpleName}")
                forget(server)
            }
        }
        val pair = KeyPairGenerator.getInstance("EC").run { initialize(ECGenParameterSpec("secp256r1")); generateKeyPair() }
        return Key(Letter.bytes(pair.public), Vault.seal(Base64.getEncoder().encodeToString(pair.private.encoded)))
    }

    fun agree(server: String, key: Key, with: PublicKey): ByteArray {
        val agreement = if (key.sealed == null) {
            val mine = KeyStore.getInstance(PROVIDER).apply { load(null) }.getKey(alias(server), null) as? PrivateKey
                ?: throw java.security.InvalidKeyException("Gone")
            KeyAgreement.getInstance("ECDH", PROVIDER).apply { init(mine) }
        } else {
            val raw = Vault.open(key.sealed) ?: throw java.security.InvalidKeyException("Gone")
            KeyAgreement.getInstance("ECDH").apply { init(KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(Base64.getDecoder().decode(raw)))) }
        }
        return agreement.run { doPhase(with, true); generateSecret() }
    }

    fun forget(server: String) {
        runCatching { KeyStore.getInstance(PROVIDER).apply { load(null) }.deleteEntry(alias(server)) }
    }
}
