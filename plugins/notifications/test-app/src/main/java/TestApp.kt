package email.slim.notifications

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.util.Log
import android.widget.TextView
import org.json.JSONObject

/** Stands in for the app: in front or not, and shows what a tap brought. */
class TestActivity : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        take(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        take(intent)
    }

    private fun take(intent: Intent) {
        Log.i("SlimTest", "opened ${intent.data}")
        setContentView(TextView(this).apply { text = intent.data?.toString() ?: "Notifications test"; textSize = 20f; setPadding(48, 160, 48, 48) })
    }

    override fun onResume() {
        super.onResume()
        Keeper.visible = true
        Keeper.refresh(applicationContext)
        Keeper.engine?.hurry()
    }

    override fun onPause() {
        super.onPause()
        Keeper.visible = false
    }
}

/** The plugin's commands, for adb: `am broadcast -n …/.TestReceiver --es do server --es json '…'`. */
class TestReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val store = Store.of(context)
        val j = JSONObject(intent.getStringExtra("json") ?: "{}")
        when (intent.getStringExtra("do")) {
            "server" -> {
                val names = j.optJSONObject("accounts") ?: JSONObject()
                store.put(
                    Server(
                        j.getString("id"), j.getString("name"), j.getString("url"), j.optString("certificate").ifEmpty { null }, j.getString("token"),
                        j.getLong("cursor"), j.getLong("pingSeconds") * 1000, names.keys().asSequence().associate { it.toLong() to names.getString(it) },
                        relay = j.optString("relay").ifEmpty { null },
                    ),
                )
                store.all().forEach { Notices(context).channels(it) }
                if (Keeper.engine == null) Notices(context).connectionGone()
            }
            "remove" -> {
                store.all().filter { j.isNull("id") || it.id == j.getString("id") }.forEach { Notices(context).forget(it.id) }
                store.remove(j.optString("id").ifEmpty { null })
            }
            "options" -> store.options(if (j.has("stay")) j.getBoolean("stay") else null, j.optString("language").ifEmpty { null })
            // The key a server would get, and what Firebase would bring: neither needs Google.
            "key" -> Log.i("SlimTest", "key ${Keys.publicKey(store, j.getString("id"))} inKeystore=${store.key(j.getString("id"))?.sealed == null}")
            "push" -> Relays.took(context.applicationContext, j.getString("c"))
            "google" -> Log.i("SlimTest", "google ${Google.available(context)}")
            "meet" -> Reminders.set(context.applicationContext, j.getJSONArray("all").let { a -> List(a.length()) { Reminder.of(a.getJSONObject(it)) } })
            "viewing" -> {
                Keeper.viewing = if (j.has("thread")) j.getString("server") to j.getLong("thread") else null
                Keeper.viewing?.let { Notices(context).opened(it.first, it.second) }
            }
        }
        Keeper.refresh(context.applicationContext)
        Log.i("SlimTest", "state " + store.all().joinToString { "${it.id}=${(it.stopped ?: Keeper.states[it.id])?.word ?: "resting"}@${it.cursor}" } + " running=${Keeper.engine != null}")
    }
}
