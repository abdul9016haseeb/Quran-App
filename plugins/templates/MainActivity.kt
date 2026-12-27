package com.tamilquran.app

import android.content.res.ColorStateList
import android.os.Build
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.ProgressBar
import java.lang.ref.WeakReference

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

import expo.modules.ReactActivityDelegateWrapper

class MainActivity : ReactActivity() {
  private var brandSplashOverlay: FrameLayout? = null
  private var brandSplashDismissed = false

  override fun onCreate(savedInstanceState: Bundle?) {
    // Keep Theme.App.SplashScreen's branded background visible and attach the
    // single native logo + spinner overlay until React Native's HomeScreen is ready.
    super.onCreate(null)
    attachBrandSplashOverlay()
  }

  override fun onDestroy() {
    if (activeSplashActivity?.get() === this) {
      activeSplashActivity = null
    }
    brandSplashOverlay = null
    super.onDestroy()
  }

  private fun dp(value: Int): Int =
    TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value.toFloat(),
      resources.displayMetrics
    ).toInt()

  private fun attachBrandSplashOverlay() {
    if (brandSplashOverlay != null || brandSplashDismissed) return
    val decorView = window?.decorView as? ViewGroup ?: return

    val overlay = FrameLayout(this).apply {
      setBackgroundColor(0xFF0B5D3B.toInt())
      isClickable = false
      isFocusable = false
    }

    val logoSize = dp(288)
    val logoView = ImageView(this).apply {
      setImageResource(R.drawable.splashscreen_logo)
      scaleType = ImageView.ScaleType.FIT_CENTER
    }
    overlay.addView(
      logoView,
      FrameLayout.LayoutParams(logoSize, logoSize, Gravity.CENTER)
    )

    val spinnerSize = dp(22)
    val spinner = ProgressBar(this, null, android.R.attr.progressBarStyleSmall).apply {
      isIndeterminate = true
      indeterminateTintList = ColorStateList.valueOf(0xFFC5A059.toInt())
      alpha = 0f
    }
    val spinnerParams = FrameLayout.LayoutParams(spinnerSize, spinnerSize, Gravity.CENTER).apply {
      topMargin = dp(116)
    }
    overlay.addView(spinner, spinnerParams)

    val insertIndex = if (decorView.childCount > 0) 1 else 0
    decorView.addView(
      overlay,
      insertIndex,
      ViewGroup.LayoutParams(
        ViewGroup.LayoutParams.MATCH_PARENT,
        ViewGroup.LayoutParams.MATCH_PARENT
      )
    )
    brandSplashOverlay = overlay
    activeSplashActivity = WeakReference(this)

    spinner.animate()
      .alpha(1f)
      .setStartDelay(180L)
      .setDuration(220L)
      .start()
  }

  fun hideBrandSplash() {
    if (brandSplashDismissed) return
    brandSplashDismissed = true
    if (activeSplashActivity?.get() === this) {
      activeSplashActivity = null
    }
    window?.setBackgroundDrawableResource(R.color.activityBackground)
    val overlay = brandSplashOverlay ?: return
    brandSplashOverlay = null
    overlay.animate()
      .alpha(0f)
      .setDuration(150L)
      .withEndAction {
        (overlay.parent as? ViewGroup)?.removeView(overlay)
      }
      .start()
  }

  companion object {
    @Volatile
    private var activeSplashActivity: WeakReference<MainActivity>? = null

    fun currentSplashActivity(): MainActivity? = activeSplashActivity?.get()
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "main"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate {
    return ReactActivityDelegateWrapper(
          this,
          BuildConfig.IS_NEW_ARCHITECTURE_ENABLED,
          object : DefaultReactActivityDelegate(
              this,
              mainComponentName,
              fabricEnabled
          ){})
  }

  /**
    * Align the back button behavior with Android S
    * where moving root activities to background instead of finishing activities.
    * @see <a href="https://developer.android.com/reference/android/app/Activity#onBackPressed()">onBackPressed</a>
    */
  override fun invokeDefaultOnBackPressed() {
      if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.R) {
          if (!moveTaskToBack(false)) {
              // For non-root activities, use the default implementation to finish them.
              super.invokeDefaultOnBackPressed()
          }
          return
      }

      // Use the default back button implementation on Android S
      // because it's doing more than [Activity.moveTaskToBack] in fact.
      super.invokeDefaultOnBackPressed()
  }
}
