package email.slim.phone

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import android.util.Base64
import java.io.File
import java.io.FileNotFoundException
import java.security.KeyStore
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.json.JSONObject

/**
 * Secrets, encrypted with a key that never leaves the phone's keystore. The file
 * is outside backups: on another phone nobody could open it.
 *
 * Nothing is remembered between calls, so reading back what was just saved
 * really tells whether it was kept.
 */
class Secrets(context: Context) {
  private val file = AtomicFile(File(context.noBackupFilesDir, "secrets.json"))

  /** There is something, but nobody will ever read it again. */
  class Lost : Exception()

  @Synchronized
  fun read(name: String): String? {
    val saved = all().optString(name).ifEmpty { return null }
    val key = key() ?: throw Lost()
    val bytes = Base64.decode(saved, Base64.NO_WRAP)
    return patiently {
      try {
        val cipher = Cipher.getInstance(KIND).apply { init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, bytes, 0, IV)) }
        cipher.updateAAD(name.toByteArray())
        String(cipher.doFinal(bytes, IV, bytes.size - IV))
      } catch (err: AEADBadTagException) {
        throw Lost()
      } catch (err: KeyPermanentlyInvalidatedException) {
        throw Lost()
      }
    }
  }

  @Synchronized
  fun save(name: String, value: String) {
    val key = key() ?: make()
    val sealed = patiently {
      val cipher = Cipher.getInstance(KIND).apply { init(Cipher.ENCRYPT_MODE, key) }
      // Bound to its name: one entry can't be passed off as another.
      cipher.updateAAD(name.toByteArray())
      cipher.iv + cipher.doFinal(value.toByteArray())
    }
    write(all().put(name, Base64.encodeToString(sealed, Base64.NO_WRAP)))
  }

  @Synchronized
  fun remove(name: String) {
    val all = all()
    if (all.remove(name) != null) write(all)
  }

  /** The key first: without it the rest is noise, whatever happens next. */
  @Synchronized
  fun clear() {
    store().deleteEntry(KEY)
    file.delete()
  }

  private fun all(): JSONObject = try {
    JSONObject(String(file.readFully()))
  } catch (err: FileNotFoundException) {
    JSONObject()
  }

  private fun write(all: JSONObject) {
    val out = file.startWrite()
    try {
      out.write(all.toString().toByteArray())
      // This also waits until it is on the disk.
      file.finishWrite(out)
    } catch (err: Exception) {
      file.failWrite(out)
      throw err
    }
  }

  private fun store() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

  private fun key(): SecretKey? = patiently { store().getKey(KEY, null) as? SecretKey }

  private fun make(): SecretKey = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
    // Not tied to the screen lock: mail syncs with the phone in a pocket, and
    // changing the lock must not cost anyone their mail.
    init(
      KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build(),
    )
    generateKey()
  }

  /** The keystore is a service of its own and is sometimes too busy to answer, just after a start above all. */
  private fun <T> patiently(work: () -> T): T {
    var wait = 100L
    while (true) {
      try {
        return work()
      } catch (err: Lost) {
        throw err
      } catch (err: Exception) {
        if (wait > 1000) throw err
        Thread.sleep(wait)
        wait *= 2
      }
    }
  }

  private companion object {
    const val KEY = "slim-email-secrets"
    const val KIND = "AES/GCM/NoPadding"
    const val IV = 12
  }
}
