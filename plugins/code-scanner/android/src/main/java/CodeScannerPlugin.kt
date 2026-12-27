package email.slim.codescanner

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.activity.result.ActivityResult
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@InvokeArg
class ScanArgs {
  var hint: String = ""
  var close: String = ""
  var light: String = ""
}

@TauriPlugin
class CodeScannerPlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun camera(invoke: Invoke) {
    val state = when {
      !activity.packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY) -> "none"
      activity.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED -> "allowed"
      // Android doesn't say whether it will still ask; `scan` finds out.
      else -> "ask"
    }
    invoke.resolve(JSObject().put("state", state))
  }

  @Command
  fun scan(invoke: Invoke) {
    val args = invoke.parseArgs(ScanArgs::class.java)
    val intent = Intent(activity, ScannerActivity::class.java)
      .putExtra("hint", args.hint).putExtra("close", args.close).putExtra("light", args.light)
    startActivityForResult(invoke, intent, "scanned")
  }

  @ActivityCallback
  fun scanned(invoke: Invoke, result: ActivityResult) {
    val text = result.data?.getStringExtra("text")
    val end = result.data?.getStringExtra("end") ?: if (text == null) "closed" else "read"
    invoke.resolve(JSObject().put("end", end).put("text", text))
  }

  @Command
  fun settings(invoke: Invoke) {
    activity.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", activity.packageName, null)))
    invoke.resolve()
  }
}
