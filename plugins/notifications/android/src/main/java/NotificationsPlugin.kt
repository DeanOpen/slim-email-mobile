package email.slim.notifications

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.activity.result.ActivityResult
import androidx.appcompat.app.AppCompatActivity
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import kotlin.concurrent.thread

@InvokeArg
class NamedArgs {
    var id: Long = 0
    var name: String = ""
}

@InvokeArg
class ServerArgs {
    lateinit var id: String
    lateinit var name: String
    lateinit var url: String
    var certificate: String? = null
    lateinit var token: String
    var cursor: Long = 0
    var pingSeconds: Long = 240
    var show: String = "full"
    var announced: List<Long>? = null
    var relay: String? = null
    var scope: String = "shared"
    var tabs: List<String> = emptyList()
    var accounts: List<NamedArgs> = emptyList()
}

@InvokeArg
class JoinArgs {
    lateinit var id: String
    lateinit var relay: String
    lateinit var serverKey: String
}

@InvokeArg
class ReminderArgs {
    lateinit var key: String
    var title: String = ""
    var place: String? = null
    var start: Long = 0
    var end: Long = 0
    var at: Long = 0
}

@InvokeArg
class RemindersArgs {
    var all: List<ReminderArgs> = emptyList()
}

@InvokeArg
class IdArgs {
    /** Null: all of them. */
    var id: String? = null
}

@InvokeArg
class OptionArgs {
    var stay: Boolean? = null
    var language: String? = null
}

@InvokeArg
class ViewingArgs {
    var server: String? = null
    var thread: Long? = null
}

/** The app's side. It never asks for anything by itself: every question comes from a tap. */
@TauriPlugin(permissions = [Permission(strings = [LocalNetwork.PERMISSION], alias = "localNetwork")])
class NotificationsPlugin(private val activity: Activity) : Plugin(activity) {
    override fun onResume(activity: AppCompatActivity) {
        Keeper.visible = true
        // Notifications may have been allowed meanwhile, and in front it may always start.
        Keeper.refresh(activity.applicationContext)
        Keeper.engine?.hurry()
    }

    override fun onPause(activity: AppCompatActivity) {
        Keeper.visible = false
    }

    /** The answer to a new subscription. The same server again replaces what was known of it. */
    @Command
    fun setServer(invoke: Invoke) {
        val a = invoke.parseArgs(ServerArgs::class.java)
        if (Uri.parse(a.url).scheme != "https") return invoke.reject("Only https")
        if (a.certificate != null && !Regex("[0-9a-fA-F:]{64,95}").matches(a.certificate!!)) return invoke.reject("Not a certificate's SHA-256")
        val old = Store.of(activity).all().find { it.id == a.id }
        val server = Server(
            id = a.id, name = a.name, url = a.url, certificate = a.certificate, token = a.token, cursor = a.cursor, ping = a.pingSeconds * 1000,
            accounts = a.accounts.associate { it.id to it.name }, show = a.show, announced = a.announced, lastContact = old?.lastContact ?: 0, relay = a.relay,
            scope = a.scope, tabs = a.tabs,
        )
        Store.of(activity).put(server)
        val notices = Notices(activity)
        notices.channels(server)
        // It may still say that the app has to be opened.
        if (Keeper.engine == null) notices.connectionGone()
        Keeper.refresh(activity.applicationContext)
        tidy()
        invoke.resolve()
    }

    @Command
    fun removeServer(invoke: Invoke) {
        val id = invoke.parseArgs(IdArgs::class.java).id
        val gone = Store.of(activity).all().map { it.id }.filter { id == null || it == id }
        Store.of(activity).remove(id)
        gone.forEach { Notices(activity).forget(it) }
        if (Keeper.engine == null) Notices(activity).connectionGone()
        Keeper.refresh(activity.applicationContext)
        tidy()
        invoke.resolve()
    }

    /** Registers this device at a relay. The app gives the answer to its server, and then calls [setServer]. */
    @Command
    fun joinRelay(invoke: Invoke) {
        val a = invoke.parseArgs(JoinArgs::class.java)
        thread {
            try {
                val joined = Relays.join(activity.applicationContext, a.id, a.relay, a.serverKey)
                invoke.resolve(JSObject().put("relay", joined.relay).put("relayAddress", joined.address).put("publicKey", joined.publicKey))
            } catch (error: Exception) {
                invoke.reject(JSObject().put("code", (error as? RelayError)?.code ?: "relay_google").put("message", "The relay can't be used").toString())
            }
        }
    }

    /** After a [joinRelay] that came to nothing. Does nothing while a server uses it. */
    @Command
    fun leaveRelay(invoke: Invoke) {
        tidy()
        invoke.resolve()
    }

    private fun tidy() {
        if (Store.of(activity).push != null) thread { Relays.leave(activity.applicationContext) }
    }

    @Command
    fun setReminders(invoke: Invoke) {
        val all = invoke.parseArgs(RemindersArgs::class.java).all
        Reminders.set(activity.applicationContext, all.map { Reminder(it.key, it.title, it.place, it.start, it.end, it.at) })
        invoke.resolve()
    }

    @Command
    fun setOptions(invoke: Invoke) {
        val a = invoke.parseArgs(OptionArgs::class.java)
        Store.of(activity).options(a.stay, a.language)
        if (a.language != null) Store.of(activity).all().forEach { Notices(activity).channels(it) }
        Keeper.refresh(activity.applicationContext)
        invoke.resolve()
    }

    @Command
    fun viewing(invoke: Invoke) {
        val a = invoke.parseArgs(ViewingArgs::class.java)
        val server = a.server
        val thread = a.thread
        Keeper.viewing = if (server != null && thread != null) server to thread else null
        if (server != null && thread != null) Notices(activity).opened(server, thread)
        invoke.resolve()
    }

    @Command
    fun status(invoke: Invoke) {
        val store = Store.of(activity)
        val servers = JSArray()
        for (s in store.all()) {
            val state = s.stopped ?: Keeper.states[s.id]
            servers.put(
                JSObject().put("id", s.id).put("name", s.name).put("state", state?.word ?: if (s.relay != null) "relayed" else "resting").put("lastContact", s.lastContact)
                    .put("show", s.show).put("announced", s.announced?.let { JSArray(it) } ?: org.json.JSONObject.NULL)
                    .put("relay", s.relay ?: org.json.JSONObject.NULL).put("scope", s.scope).put("tabs", JSArray(s.tabs)),
            )
        }
        invoke.resolve(
            JSObject().put("allowed", Keeper.allowed(activity)).put("stay", store.stay).put("running", Keeper.engine != null)
                .put("battery", exempt()).put("google", Google.available(activity)).put("servers", servers),
        )
    }

    private fun exempt() = activity.getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(activity.packageName)

    // Allowed for apps that can't use Google's push service: docs/notifications-android.md.
    @SuppressLint("BatteryLife")
    @Command
    fun askBattery(invoke: Invoke) {
        if (exempt()) return invoke.resolve(JSObject().put("battery", true))
        try {
            startActivityForResult(invoke, Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.fromParts("package", activity.packageName, null)), "batteryAsked")
        } catch (_: ActivityNotFoundException) {
            invoke.reject("This device has no such setting")
        }
    }

    @ActivityCallback
    fun batteryAsked(invoke: Invoke, result: ActivityResult) = invoke.resolve(JSObject().put("battery", exempt()))

    @Command
    fun askLocalNetwork(invoke: Invoke) {
        if (!LocalNetwork.refused(activity)) return invoke.resolve(JSObject().put("allowed", true))
        requestPermissionForAlias("localNetwork", invoke, "localNetworkAsked")
    }

    @PermissionCallback
    fun localNetworkAsked(invoke: Invoke) {
        Keeper.engine?.hurry()
        invoke.resolve(JSObject().put("allowed", !LocalNetwork.refused(activity)))
    }

    /** Sounds, channels and the switch for all of them are the system's. */
    @Command
    fun openSettings(invoke: Invoke) {
        val intent = if (Build.VERSION.SDK_INT >= 26) Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
        else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", activity.packageName, null))
        activity.startActivity(intent)
        invoke.resolve()
    }
}
