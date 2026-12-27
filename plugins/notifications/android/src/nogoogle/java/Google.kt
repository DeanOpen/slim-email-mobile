package email.slim.notifications

import android.app.Service
import android.content.Context
import android.content.Intent

/** For a build without Google's libraries: the relay is never offered. */
object Google {
    fun available(@Suppress("UNUSED_PARAMETER") context: Context) = false
    fun start(@Suppress("UNUSED_PARAMETER") context: Context, @Suppress("UNUSED_PARAMETER") project: Project) = Unit
    fun token(): String = throw RelayError("relay_no_google")
    fun forget(@Suppress("UNUSED_PARAMETER") context: Context, @Suppress("UNUSED_PARAMETER") project: Project) = Unit
}

class PushService : Service() {
    override fun onBind(intent: Intent?) = null
}
