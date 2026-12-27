package email.slim.phone

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import kotlin.concurrent.thread
import org.json.JSONObject

@InvokeArg
class NameArgs {
  lateinit var name: String
}

@InvokeArg
class SecretArgs {
  lateinit var name: String
  lateinit var value: String
}

@InvokeArg
class FileArgs {
  lateinit var path: String
  var mime: String? = null
}

@InvokeArg
class OutArgs {
  lateinit var path: String
  lateinit var uri: String
}

/** A class of its own, so its address can't clash with another provider's. */
class OpenedFiles : FileProvider()

@TauriPlugin
class PhonePlugin(activity: Activity) : Plugin(activity) {
  /** The one on screen. Android makes a new one for a new font size or navigation style; this plugin stays. */
  private var activity = activity
  private val context = activity.applicationContext
  private val secrets = Secrets(context)
  private var asking: Invoke? = null

  override fun load(webView: WebView) {
    // Files other apps were shown last time.
    thread { File(context.cacheDir, "open").deleteRecursively() }
  }

  override fun onResume(activity: AppCompatActivity) {
    this.activity = activity
    // The system's question lies over the app, so its answer is in when the app is back.
    asking?.resolve(JSObject().put("allowed", mayUseLocalNetwork()))
    asking = null
  }

  @Command
  fun about(invoke: Invoke) {
    val given = Settings.Global.getString(context.contentResolver, "device_name")
    val name = given?.trim().orEmpty().ifEmpty { Build.MODEL ?: "Android" }
    invoke.resolve(
      JSObject().put("name", name)
        .put("data", File(context.noBackupFilesDir, "mail").absolutePath)
        .put("cache", context.cacheDir.absolutePath),
    )
  }

  // ---------- secrets ----------

  /** Off the main thread, and without the reason: it could quote a secret. */
  private fun safely(invoke: Invoke, work: () -> JSObject): Thread = thread {
    val answer = try {
      work()
    } catch (err: Exception) {
      return@thread invoke.reject(err.javaClass.simpleName)
    }
    invoke.resolve(answer)
  }

  @Command
  fun readSecret(invoke: Invoke) {
    val name = invoke.parseArgs(NameArgs::class.java).name
    safely(invoke) {
      try {
        JSObject().put("value", secrets.read(name) ?: JSONObject.NULL)
      } catch (err: Secrets.Lost) {
        JSObject().put("value", JSONObject.NULL).put("lost", true)
      }
    }
  }

  @Command
  fun saveSecret(invoke: Invoke) {
    val args = invoke.parseArgs(SecretArgs::class.java)
    safely(invoke) {
      secrets.save(args.name, args.value)
      JSObject()
    }
  }

  @Command
  fun removeSecret(invoke: Invoke) {
    val name = invoke.parseArgs(NameArgs::class.java).name
    safely(invoke) {
      secrets.remove(name)
      JSObject()
    }
  }

  @Command
  fun clearSecrets(invoke: Invoke) {
    safely(invoke) {
      secrets.clear()
      JSObject()
    }
  }

  // ---------- files ----------

  private fun shown(path: String): Uri = FileProvider.getUriForFile(context, "${context.packageName}.opened", File(path))

  @Command
  fun openFile(invoke: Invoke) {
    val args = invoke.parseArgs(FileArgs::class.java)
    val uri = shown(args.path)
    val look = Intent(Intent.ACTION_VIEW).setDataAndType(uri, args.mime ?: context.contentResolver.getType(uri))
      .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    try {
      activity.startActivity(look)
      invoke.resolve()
    } catch (err: ActivityNotFoundException) {
      invoke.reject("no app")
    }
  }

  @Command
  fun shareFile(invoke: Invoke) {
    val args = invoke.parseArgs(FileArgs::class.java)
    val uri = shown(args.path)
    val send = Intent(Intent.ACTION_SEND).setType(args.mime ?: context.contentResolver.getType(uri) ?: "*/*")
      .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    // The permission to read goes with the clip, also through the chooser.
    send.clipData = ClipData.newRawUri(null, uri)
    activity.startActivity(Intent.createChooser(send, null))
    invoke.resolve()
  }

  @Command
  fun writeOut(invoke: Invoke) {
    val args = invoke.parseArgs(OutArgs::class.java)
    val uri = Uri.parse(args.uri)
    // Only what the system's picker gave out.
    if (uri.scheme != "content") return invoke.reject("not a picked place")
    safely(invoke) {
      val out = context.contentResolver.openOutputStream(uri, "wt") ?: throw IllegalStateException()
      out.use { to -> File(args.path).inputStream().use { it.copyTo(to) } }
      JSObject()
    }
  }

  // ---------- the home network ----------

  /** Since Android 17 a server at home can only be reached after the person agreed; before, by anyone. */
  private fun mayUseLocalNetwork() = Build.VERSION.SDK_INT < 37 ||
    context.applicationInfo.targetSdkVersion < 37 ||
    context.checkSelfPermission(LOCAL_NETWORK) == PackageManager.PERMISSION_GRANTED

  @Command
  fun localNetwork(invoke: Invoke) = invoke.resolve(JSObject().put("allowed", mayUseLocalNetwork()))

  @Command
  fun askLocalNetwork(invoke: Invoke) {
    if (mayUseLocalNetwork()) return invoke.resolve(JSObject().put("allowed", true))
    asking?.resolve(JSObject().put("allowed", false))
    asking = invoke
    activity.requestPermissions(arrayOf(LOCAL_NETWORK), 0x51)
  }

  private companion object {
    const val LOCAL_NETWORK = "android.permission.ACCESS_LOCAL_NETWORK"
  }
}
