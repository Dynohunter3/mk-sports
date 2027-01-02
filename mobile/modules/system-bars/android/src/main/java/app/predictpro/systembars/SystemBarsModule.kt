package app.predictpro.systembars

import android.os.Build
import android.view.View
import android.view.Window
import android.view.WindowInsetsController
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.interfaces.ExtraWindowEventListener
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.Collections
import java.util.WeakHashMap

/**
 * For src/lib/systemBars.ts: Android's three-button bar in the app's theme; Android itself goes by the phone's.
 *
 * expo-navigation-bar doesn't manage this on Android 12 to 14: androidx.core (1.18 and later) sets the old
 * system-UI flag there, which Android ignores once React Native's StatusBar has used the newer
 * WindowInsetsController. So this asks the same way React Native's setStatusBarStyle does on each version.
 */
class SystemBarsModule : Module(), ExtraWindowEventListener {
  private val reactContext get() = appContext.reactContext as? ReactApplicationContext
  private val dialogs = Collections.newSetFromMap<Window>(WeakHashMap())
  private var light: Boolean? = null // null until the app has said

  override fun definition() = ModuleDefinition {
    Name("SystemBars")

    OnCreate { reactContext?.addExtraWindowEventListener(this@SystemBarsModule) }
    OnDestroy { reactContext?.removeExtraWindowEventListener(this@SystemBarsModule) }

    // light: a light bar with dark buttons
    AsyncFunction("setNavigationBar") { value: Boolean ->
      light = value
      setBars()
    }.runOnQueue(Queues.MAIN)

    // Android can make a new window for the app while its code keeps running
    OnActivityEntersForeground { setBars() }
  }

  private fun setBars() {
    val on = light ?: return
    appContext.currentActivity?.window?.setBar(on)
    dialogs.forEach { it.setBar(on) }
  }

  override fun onExtraWindowCreate(window: Window) {
    dialogs.add(window)
    light?.let { window.setBar(it) }
  }

  override fun onExtraWindowDestroy(window: Window) {
    dialogs.remove(window)
  }
}

@Suppress("DEPRECATION")
private fun Window.setBar(light: Boolean) {
  if (Build.VERSION.SDK_INT > Build.VERSION_CODES.R) {
    val flag = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
    insetsController?.setSystemBarsAppearance(if (light) flag else 0, flag)
  } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
    val flag = View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
    val now = decorView.systemUiVisibility
    decorView.systemUiVisibility = if (light) now or flag else now and flag.inv()
    // before Android 10 the bar's own colour is the app's to set (the see-through colours Android uses later)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) navigationBarColor = if (light) 0xE6FFFFFF.toInt() else 0x801B1B1B.toInt()
  }
}
