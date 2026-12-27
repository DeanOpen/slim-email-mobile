package email.slim.codescanner

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RectF
import android.hardware.display.DisplayManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Size
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.TextView
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.LuminanceSource
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.ReaderException
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader
import java.util.concurrent.Executors

/** The camera with a window to hold a code in. Closes by itself with what it read. */
class ScannerActivity : AppCompatActivity() {
  private lateinit var picture: PreviewView
  private lateinit var light: ImageButton
  private val reading = Executors.newSingleThreadExecutor()
  private val reader = QRCodeReader()
  private var preview: Preview? = null
  private var analysis: ImageAnalysis? = null
  private var camera: Camera? = null
  private var finished = false

  /** A half turn doesn't change the window, so listen to the screen itself. Unfolding moves the app to another one. */
  private val turns = object : DisplayManager.DisplayListener {
    override fun onDisplayAdded(id: Int) = Unit
    override fun onDisplayRemoved(id: Int) = Unit
    override fun onDisplayChanged(id: Int) = followTurn()
  }

  private val ask = registerForActivityResult(ActivityResultContracts.RequestPermission()) { allowed ->
    if (allowed) start() else end("denied")
  }

  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
    build()
    getSystemService(DisplayManager::class.java).registerDisplayListener(turns, Handler(Looper.getMainLooper()))
    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) start()
    else if (state == null) ask.launch(Manifest.permission.CAMERA)
  }

  override fun onDestroy() {
    getSystemService(DisplayManager::class.java).unregisterDisplayListener(turns)
    reading.shutdown()
    super.onDestroy()
  }

  private fun followTurn() {
    val rotation = picture.display?.rotation ?: return
    preview?.targetRotation = rotation
    analysis?.targetRotation = rotation
  }

  private fun start() {
    val coming = ProcessCameraProvider.getInstance(this)
    coming.addListener({
      if (isDestroyed) return@addListener
      try {
        val cameras = coming.get()
        val side = if (cameras.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA)) CameraSelector.DEFAULT_BACK_CAMERA else CameraSelector.DEFAULT_FRONT_CAMERA
        preview = Preview.Builder().build().also { it.surfaceProvider = picture.surfaceProvider }
        analysis = ImageAnalysis.Builder()
          .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
          .setResolutionSelector(ResolutionSelector.Builder().setResolutionStrategy(ResolutionStrategy(Size(1920, 1080), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)).build())
          .build().also { it.setAnalyzer(reading, ::read) }
        cameras.unbindAll()
        camera = cameras.bindToLifecycle(this, side, preview, analysis)
        light.visibility = if (camera?.cameraInfo?.hasFlashUnit() == true) View.VISIBLE else View.GONE
        followTurn()
      } catch (err: Exception) {
        end("none")
      }
    }, mainExecutor)
  }

  /** A QR code reads the same whichever way it is turned, so the picture needs no turning here. */
  private fun read(image: ImageProxy) {
    image.use {
      if (finished) return
      val plane = it.planes[0]
      val bytes = ByteArray(plane.buffer.remaining()).also(plane.buffer::get)
      val source = PlanarYUVLuminanceSource(bytes, plane.rowStride, it.height, 0, 0, it.width, it.height, false)
      // A dark terminal shows the code light on dark.
      val text = decode(source) ?: decode(source.invert())
      if (text != null) runOnUiThread { found(text) }
    }
  }

  private fun decode(source: LuminanceSource): String? = try {
    reader.decode(BinaryBitmap(HybridBinarizer(source)), mapOf(DecodeHintType.TRY_HARDER to true)).text
  } catch (none: ReaderException) {
    null
  } finally {
    reader.reset()
  }

  private fun found(text: String) {
    if (finished) return
    picture.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK)
    finished = true
    setResult(RESULT_OK, Intent().putExtra("text", text))
    finish()
  }

  private fun end(why: String) {
    if (finished) return
    finished = true
    setResult(RESULT_CANCELED, Intent().putExtra("end", why))
    finish()
  }

  private fun build() {
    val dp = resources.displayMetrics.density
    fun px(n: Int) = (n * dp).toInt()
    picture = PreviewView(this).apply { scaleType = PreviewView.ScaleType.FILL_CENTER }
    val hint = TextView(this).apply {
      text = intent.getStringExtra("hint")
      setTextColor(Color.WHITE)
      textSize = 16f
      gravity = Gravity.CENTER
      maxWidth = px(420)
      setPadding(px(24), px(12), px(24), px(12))
    }
    fun button(picture: Int, label: String?, tap: () -> Unit) = ImageButton(this).apply {
      setImageResource(picture)
      contentDescription = label
      setBackgroundResource(R.drawable.cs_round)
      setOnClickListener { tap() }
    }
    val close = button(R.drawable.cs_close, intent.getStringExtra("close")) { end("closed") }
    light = button(R.drawable.cs_light, intent.getStringExtra("light")) {
      val on = camera?.cameraInfo?.torchState?.value == 1
      camera?.cameraControl?.enableTorch(!on)
      light.isSelected = !on
    }.apply { visibility = View.GONE }

    val controls = FrameLayout(this)
    controls.addView(close, FrameLayout.LayoutParams(px(48), px(48), Gravity.TOP or Gravity.START))
    controls.addView(light, FrameLayout.LayoutParams(px(48), px(48), Gravity.TOP or Gravity.END))
    controls.addView(hint, FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL))
    val root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
    root.addView(picture)
    root.addView(Window(this))
    root.addView(controls)
    ViewCompat.setOnApplyWindowInsetsListener(root) { _, all ->
      val edges = all.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      controls.setPadding(edges.left + px(12), edges.top + px(8), edges.right + px(12), edges.bottom + px(16))
      all
    }
    setContentView(root)
  }

  /** Everything but the middle a little darker. Sized from its own area, so it fits every screen and both ways up. */
  private class Window(context: Context) : View(context) {
    private val dp = resources.displayMetrics.density
    private val hole = Paint(Paint.ANTI_ALIAS_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR) }
    private val edge = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 3 * dp; color = Color.WHITE }

    init {
      setLayerType(LAYER_TYPE_HARDWARE, null)
      importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
    }

    override fun onDraw(canvas: Canvas) {
      val side = minOf(minOf(width, height) * .62f, 320 * dp)
      val box = RectF((width - side) / 2, (height - side) / 2, (width + side) / 2, (height + side) / 2)
      canvas.drawColor(0x99000000.toInt())
      canvas.drawRoundRect(box, 28 * dp, 28 * dp, hole)
      canvas.drawRoundRect(box, 28 * dp, 28 * dp, edge)
    }
  }
}
