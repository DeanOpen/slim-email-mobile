package email.slim.windowfold

import android.app.Activity
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Rect
import android.os.Build
import android.view.Display
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.window.WindowSdkExtensions
import androidx.window.layout.FoldingFeature
import androidx.window.layout.WindowInfoTracker
import androidx.window.layout.WindowLayoutInfo
import androidx.window.layout.WindowMetricsCalculator
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import kotlinx.coroutines.launch
import org.json.JSONObject

/**
 * Says what the system knows about the window and leaves the conclusion to the
 * web side (src/layout/screen.ts). Everything here runs on the main thread.
 */
@TauriPlugin
class WindowFoldPlugin(activity: Activity) : Plugin(activity) {
  /** The one on screen. Android makes a new one for a new font size or navigation style; this plugin stays. */
  private var activity = activity
  private var web: WebView? = null
  private var layout: WindowLayoutInfo? = null
  private var seq = 0
  private var last = ""

  override fun load(webView: WebView) {
    web = webView
    follow()
  }

  override fun onResume(activity: AppCompatActivity) {
    if (activity === this.activity) return
    this.activity = activity
    web = null
    layout = null
    follow()
  }

  private fun follow() {
    // After every layout, so also when only the system's bars changed. Not an insets
    // listener: on the web view it would replace the one that tells the page about the top.
    activity.window.decorView.viewTreeObserver.addOnGlobalLayoutListener { report() }
    val owner = activity as? AppCompatActivity ?: return
    owner.lifecycleScope.launch {
      owner.repeatOnLifecycle(Lifecycle.State.STARTED) {
        WindowInfoTracker.getOrCreate(owner).windowLayoutInfo(owner).collect {
          if (owner !== activity) return@collect
          layout = it
          report()
        }
      }
    }
  }

  /** A new activity brings its own web view, some time after it has started. */
  private fun page(): WebView? = web ?: find(activity.window.decorView)?.also { web = it }

  private fun find(view: View): WebView? = when (view) {
    is WebView -> view
    is ViewGroup -> (0 until view.childCount).firstNotNullOfOrNull { find(view.getChildAt(it)) }
    else -> null
  }

  /** The activity isn't recreated for these, so density and display changes arrive here. */
  override fun onConfigurationChanged(newConfig: Configuration) {
    // After the views have been laid out for it.
    web?.post { report() }
  }

  @Command
  fun current(invoke: Invoke) {
    report()
    invoke.resolve(JSObject(last).put("seq", seq))
  }

  /** Every state gets a number, so the web side can drop one that arrives late. */
  private fun report() {
    val now = facts().toString()
    if (now == last) return
    last = now
    seq += 1
    trigger("change", JSObject(now).put("seq", seq))
  }

  private fun facts(): JSObject {
    val view = page()
    val extensions = WindowSdkExtensions.getInstance().extensionVersion
    // The newest answer where the device can give it: just after a fold, the last one
    // collected can still be about the other screen.
    val info = if (extensions >= 9) WindowInfoTracker.getOrCreate(activity).getCurrentWindowLayoutInfo(activity) else layout
    val density = (view?.resources ?: activity.resources).displayMetrics.density
    val calculator = WindowMetricsCalculator.getOrCreate()

    val folds = JSArray()
    info?.displayFeatures?.filterIsInstance<FoldingFeature>()?.forEach { folds.put(fold(it, view, density)) }

    val out = JSObject()
    // Until the first answer, "no fold" means nothing.
    out.put("ready", layout != null)
    out.put("folds", folds)
    // Without the window extensions folds are never reported, so a hinge would prove nothing.
    out.put("hinge", extensions > 0 && hasHinge())
    out.put("closed", JSONObject.NULL)
    out.put("builtIn", display()?.displayId == Display.DEFAULT_DISPLAY)
    out.put("bottom", (bottomBar(view) / density).toDouble())
    out.put("view", size((view?.width ?: 0) / density, (view?.height ?: 0) / density))
    out.put("window", size(calculator.computeCurrentWindowMetrics(activity).bounds))
    out.put("screen", size(calculator.computeMaximumWindowMetrics(activity).bounds))
    return out
  }

  /** Bounds come in window pixels. The page counts in CSS pixels from its own corner. */
  private fun fold(feature: FoldingFeature, view: View?, density: Float): JSObject {
    val corner = IntArray(2)
    view?.getLocationInWindow(corner)
    val bounds = feature.bounds
    val out = JSObject()
    out.put("vertical", feature.orientation == FoldingFeature.Orientation.VERTICAL)
    out.put("half", feature.state == FoldingFeature.State.HALF_OPENED)
    out.put("separating", feature.isSeparating)
    out.put("covers", feature.occlusionType == FoldingFeature.OcclusionType.FULL)
    out.put("x", ((bounds.left - corner[0]) / density).toDouble())
    out.put("y", ((bounds.top - corner[1]) / density).toDouble())
    out.put("width", (bounds.width() / density).toDouble())
    out.put("height", (bounds.height() / density).toDouble())
    return out
  }

  /** In window pixels. With the keyboard open the bar is under it, and the page ends above both. */
  private fun bottomBar(view: View?): Int {
    val insets = view?.let { ViewCompat.getRootWindowInsets(it) } ?: return 0
    if (insets.getInsets(WindowInsetsCompat.Type.ime()).bottom > 0) return 0
    return insets.getInsets(WindowInsetsCompat.Type.systemBars()).bottom
  }

  private fun hasHinge() =
    Build.VERSION.SDK_INT >= Build.VERSION_CODES.R &&
      activity.packageManager.hasSystemFeature(PackageManager.FEATURE_SENSOR_HINGE_ANGLE)

  @Suppress("DEPRECATION")
  private fun display(): Display? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) activity.display else activity.windowManager.defaultDisplay

  private fun size(bounds: Rect) = size(bounds.width().toFloat(), bounds.height().toFloat())

  private fun size(width: Float, height: Float): JSObject {
    val out = JSObject()
    out.put("width", width.toDouble())
    out.put("height", height.toDouble())
    return out
  }
}
