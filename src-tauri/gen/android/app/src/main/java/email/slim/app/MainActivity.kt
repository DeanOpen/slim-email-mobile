package email.slim.app

import android.os.Bundle
import android.view.View
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  private var web: WebView? = null

  /** Not the web view's history: it skips every step that no tap led to, so a second back would leave the app. */
  override val handleBackNavigation: Boolean = false

  private fun leave() {
    moveTaskToBack(true)
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    // The page closes what is on top. With nothing left to close, back leaves the app
    // running behind the home screen, with everything where it was.
    onBackPressedDispatcher.addCallback(object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        val page = web ?: return leave()
        page.evaluateJavascript("!!window.slimBack && window.slimBack()") { closed ->
          if (closed != "true") leave()
        }
      }
    })
    super.onCreate(savedInstanceState)
    makeRoomForKeyboard(findViewById(android.R.id.content))
  }

  /** The page lays itself out for its window. Zooming it, even by accident, only hides parts of it. */
  override fun onWebViewCreate(webView: WebView) {
    web = webView
    webView.settings.setSupportZoom(false)
  }

  /** Drawing edge to edge, Android no longer shrinks the window for the keyboard, so this does. */
  private fun makeRoomForKeyboard(content: View) {
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
      view.setPadding(0, 0, 0, keyboard)
      // Also when only the system's bar changed: the plugin that measures it looks after each layout.
      view.requestLayout()
      if (keyboard == 0) return@setOnApplyWindowInsetsListener insets
      // Already made room for: the page must not count it, or the bar behind it, again.
      val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
      WindowInsetsCompat.Builder(insets)
        .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
        .setInsets(WindowInsetsCompat.Type.systemBars(), Insets.of(bars.left, bars.top, bars.right, 0))
        .build()
    }
  }
}
