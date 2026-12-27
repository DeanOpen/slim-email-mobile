package email.slim.notifications

import android.content.Context
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailabilityLight
import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.installations.FirebaseInstallations
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import java.util.concurrent.TimeUnit

/**
 * Everything that needs Google's libraries. `src/nogoogle` has the same names
 * without them; build.gradle.kts picks one. Nothing here runs until the person
 * has chosen a relay, and the project comes from that relay, not from the build.
 */
object Google {
    fun available(context: Context) =
        GoogleApiAvailabilityLight.getInstance().isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS

    /** The default app, because only that one receives messages. */
    @Synchronized fun start(context: Context, project: Project) {
        val wanted = FirebaseOptions.Builder().setProjectId(project.projectId).setApplicationId(project.appId)
            .setApiKey(project.apiKey).setGcmSenderId(project.senderId).build()
        running(context)?.let {
            if (it.options == wanted) return
            it.delete()
        }
        FirebaseApp.initializeApp(context.applicationContext, wanted)
    }

    /** Not on the main thread. */
    fun token(): String = Tasks.await(FirebaseMessaging.getInstance().token, WAIT, TimeUnit.SECONDS)

    /** Google forgets this device: its token first, then the number it knew the installation by. */
    fun forget(context: Context, project: Project) {
        start(context, project)
        Tasks.await(FirebaseMessaging.getInstance().deleteToken(), WAIT, TimeUnit.SECONDS)
        Tasks.await(FirebaseInstallations.getInstance().delete(), WAIT, TimeUnit.SECONDS)
        synchronized(this) { running(context)?.delete() }
    }

    private fun running(context: Context) = FirebaseApp.getApps(context).find { it.name == FirebaseApp.DEFAULT_APP_NAME }

    private const val WAIT = 30L
}

/** Started by Android for each message, also when the app is closed. */
class PushService : FirebaseMessagingService() {
    override fun onCreate() {
        super.onCreate()
        Relays.wake(this)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        message.data["c"]?.let { Relays.took(applicationContext, it) }
    }

    /** More than a hundred waited, and Firebase dropped them all. */
    override fun onDeletedMessages() = Relays.dropped(applicationContext)

    // Google moves to installation ids, but supports tokens beside them. The relay takes tokens.
    @Deprecated("Deprecated in Java")
    override fun onNewToken(token: String) = Relays.renewed(applicationContext, token)
}
