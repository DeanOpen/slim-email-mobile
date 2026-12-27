package email.slim.mailwidgets

import android.app.Activity
import android.content.Intent
import android.webkit.WebView
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import org.json.JSONObject

@InvokeArg
class UpdateArgs {
    lateinit var snapshot: String
}

@TauriPlugin
class MailWidgetsPlugin(private val activity: Activity) : Plugin(activity) {
    /** What was tapped, until the page asks for it. */
    private var tapped: String? = null

    override fun load(webView: WebView) = remember(activity.intent)

    override fun onNewIntent(intent: Intent) = remember(intent)

    private fun remember(intent: Intent?) {
        val address = intent?.data?.takeIf { it.scheme == SCHEME } ?: return
        tapped = address.toString()
        // Rotating or reopening from the recent apps must not open it a second time.
        intent.data = null
    }

    @Command
    fun take(invoke: Invoke) {
        val answer = JSObject()
        answer.put("open", tapped ?: JSONObject.NULL)
        tapped = null
        invoke.resolve(answer)
    }

    @Command
    fun update(invoke: Invoke) {
        val snapshot = invoke.parseArgs(UpdateArgs::class.java).snapshot
        try {
            Snapshot.write(activity, snapshot)
            Widgets.refresh(activity)
            invoke.resolve()
        } catch (error: Exception) {
            invoke.reject(error.message ?: "The widgets could not be updated")
        }
    }
}
