package app.predictpro.wakeup

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** For src/notify/wakeup.ts: replace the kick-off wake-ups with a new list of times. */
class KickoffWakeupModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("KickoffWakeup")

    // times in milliseconds since 1970; returns how many are set (past times are skipped)
    Function("setWakeups") { times: List<Double> ->
      val context = appContext.reactContext ?: return@Function 0
      Wakeups.replace(context.applicationContext, times.map { it.toLong() })
    }
  }
}
