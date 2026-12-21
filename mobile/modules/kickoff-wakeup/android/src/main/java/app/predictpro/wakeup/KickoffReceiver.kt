package app.predictpro.wakeup

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** A kick-off wake-up went off: start live tracking (it stops by itself once nothing of yours is live). */
class KickoffReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Wakeups.ACTION) return
    val test = Wakeups.isTest(intent)
    AlertLog.add(context, "fired", if (test) "test" else "kick-off")
    if (!test) Wakeups.timeOf(intent)?.let { Wakeups.done(context, it) }
    Wakeups.startLive(context, if (test) "test" else "wake-up", test)
  }
}
