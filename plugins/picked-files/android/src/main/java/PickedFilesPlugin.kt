package email.slim.pickedfiles

import android.app.Activity
import android.net.Uri
import android.provider.OpenableColumns
import android.webkit.WebView
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import java.util.UUID
import kotlin.concurrent.thread

@InvokeArg
class CopyInArgs {
  lateinit var uri: String
}

@TauriPlugin
class PickedFilesPlugin(private val activity: Activity) : Plugin(activity) {
  private val folder get() = File(activity.cacheDir, "picked")

  /** Copies older than a day are leftovers: a draft's files are kept by the mail engine itself. */
  override fun load(webView: WebView) {
    thread {
      val old = System.currentTimeMillis() - 24 * 60 * 60 * 1000L
      folder.listFiles()?.filter { it.lastModified() < old }?.forEach { it.deleteRecursively() }
    }
  }

  @Command
  fun copyIn(invoke: Invoke) {
    val uri = Uri.parse(invoke.parseArgs(CopyInArgs::class.java).uri)
    // Only what the system's picker gives out, never a path of our own choosing.
    if (uri.scheme != "content") return invoke.reject("not a picked file")
    thread {
      val home = File(folder, UUID.randomUUID().toString())
      try {
        val name = nameOf(uri)
        home.mkdirs()
        val copy = File(home, name)
        val source = activity.contentResolver.openInputStream(uri) ?: throw IllegalStateException("the file can't be opened")
        source.use { from -> copy.outputStream().use { from.copyTo(it) } }
        invoke.resolve(JSObject().put("filePath", copy.absolutePath).put("filename", name))
      } catch (err: Exception) {
        home.deleteRecursively()
        invoke.reject(err.message ?: "the file can't be read")
      }
    }
  }

  /** The name comes from another app: it can't be allowed to point outside the folder. */
  private fun nameOf(uri: Uri): String {
    val told = activity.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
      if (it.moveToFirst() && !it.isNull(0)) it.getString(0) else null
    }
    val name = (told ?: uri.lastPathSegment ?: "").replace(Regex("[/\\\\:\\p{Cntrl}]"), "_").trim().trimStart('.').takeLast(120)
    return name.ifBlank { "file" }
  }
}
