package com.deanoss.slimmail

import android.os.Bundle
import android.view.View
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    // Added before the app's own, so it is asked last: with nothing left to close, back
    // leaves the app running behind the home screen, with everything where it was.
    onBackPressedDispatcher.addCallback(object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        moveTaskToBack(true)
      }
    })
    super.onCreate(savedInstanceState)
    makeRoomForKeyboard(findViewById(android.R.id.content))
  }

  /** The page lays itself out for its window. Zooming it, even by accident, only hides parts of it. */
  override fun onWebViewCreate(webView: WebView) {
    webView.settings.setSupportZoom(false)
  }

  /** Drawing edge to edge, Android no longer shrinks the window for the keyboard, so this does. */
  private fun makeRoomForKeyboard(content: View) {
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
      view.setPadding(0, 0, 0, keyboard)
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
