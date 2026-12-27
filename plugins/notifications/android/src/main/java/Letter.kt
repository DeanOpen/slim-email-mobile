package email.slim.notifications

import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.PublicKey
import java.security.interfaces.ECPublicKey
import java.security.spec.ECFieldFp
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * What comes through the relay, readable by this phone only: the server's
 * docs/notifications.md, "Relay on the wire", 5. The sender needs the phone's
 * public key, which only its own server has, so nobody else can write one.
 */
object Letter {
    private const val POINT = 65
    private const val TAG_BYTES = 16
    private const val LONGEST = 8192
    private val INFO = "slim-notification-1".toByteArray()

    /** Null when it isn't for this key, or was changed on the way. [agree] does the part that needs the private key. */
    fun open(text: String, publicKey: ByteArray, agree: (PublicKey) -> ByteArray): String? {
        if (text.length > LONGEST) return null
        return try {
            val all = Base64.getUrlDecoder().decode(text)
            if (all.size < POINT + TAG_BYTES) return null
            val once = all.copyOf(POINT)
            val key = derive(agree(point(once)), once + publicKey)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            // Each key opens one letter, so the nonce can stay the same.
            cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG_BYTES * 8, ByteArray(12)))
            String(cipher.doFinal(all, POINT, all.size - POINT), Charsets.UTF_8)
        } catch (_: java.security.GeneralSecurityException) {
            null
        } catch (_: IllegalArgumentException) {
            null
        } catch (_: java.security.ProviderException) {
            // The keystore has its own way to fail.
            null
        }
    }

    /** HKDF-SHA-256, one block. */
    private fun derive(secret: ByteArray, salt: ByteArray): ByteArray {
        fun mac(key: ByteArray, data: ByteArray) = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(key, "HmacSHA256")); doFinal(data) }
        return mac(mac(salt, secret), INFO + 1.toByte())
    }

    val curve: ECParameterSpec by lazy {
        AlgorithmParameters.getInstance("EC").run { init(ECGenParameterSpec("secp256r1")); getParameterSpec(ECParameterSpec::class.java) }
    }

    /** From 65 bytes. A point beside the curve could give the private key away, so it is refused. */
    fun point(bytes: ByteArray): PublicKey {
        require(bytes.size == POINT && bytes[0].toInt() == 4)
        val x = BigInteger(1, bytes.copyOfRange(1, 33))
        val y = BigInteger(1, bytes.copyOfRange(33, 65))
        val p = (curve.curve.field as ECFieldFp).p
        require(x < p && y < p && (y * y - (x * x * x + curve.curve.a * x + curve.curve.b)).mod(p).signum() == 0)
        return KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(ECPoint(x, y), curve))
    }

    fun bytes(key: PublicKey): ByteArray {
        val w = (key as ECPublicKey).w
        return byteArrayOf(4) + fixed(w.affineX) + fixed(w.affineY)
    }

    private fun fixed(n: BigInteger): ByteArray {
        val b = n.toByteArray()
        return if (b.size >= 32) b.copyOfRange(b.size - 32, b.size) else ByteArray(32 - b.size) + b
    }
}
