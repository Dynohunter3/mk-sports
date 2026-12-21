package app.predictpro.wakeup

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** After a restart, an update or a change to the exact-alarm permission: set the wake-ups again. */
class RestoreReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED -> Wakeups.restore(context, "restart")
      Intent.ACTION_MY_PACKAGE_REPLACED -> Wakeups.restore(context, "update")
      "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED" -> Wakeups.restore(context, "permission")
    }
  }
}
