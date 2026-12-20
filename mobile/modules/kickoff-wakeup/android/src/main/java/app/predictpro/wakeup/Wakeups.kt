package app.predictpro.wakeup

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Log
import androidx.core.content.ContextCompat

/**
 * Kick-off wake-ups: an exact alarm shortly before each of your matches. When one goes off, Android lets an app
 * start a foreground service from the background (an exemption for exact alarms), so live tracking starts even
 * when MK Sports hasn't been opened: goal and full-time alerts then arrive within about 30 seconds instead of
 * waiting for Android's 15-minute background check.
 *
 * The times are kept in this app's private storage, so they can be set again after a restart.
 */
object Wakeups {
  private const val TAG = "MKWakeups"
  private const val STORE = "mk_kickoff_wakeups"
  private const val KEY = "times"
  const val ACTION = "app.predictpro.wakeup.KICKOFF"

  /** At most this many alarms at once (the soonest). */
  const val MAX = 24

  // the live-tracking service of react-native-background-actions, declared by plugins/withLiveTracking.js
  private const val LIVE_SERVICE = "com.asterinet.react.bgactions.RNBackgroundActionsTask"

  // the JS task registered in index.js
  private const val LIVE_TASK = "MKSportsKickoff"

  /** Replace every wake-up with these times (milliseconds since 1970). Returns how many are set. */
  fun replace(context: Context, times: List<Long>): Int {
    val now = System.currentTimeMillis()
    val want = times.filter { it > now }.distinct().sorted().take(MAX)
    val am = context.getSystemService(AlarmManager::class.java) ?: return 0
    for (t in load(context)) {
      if (t !in want) pending(context, t, PendingIntent.FLAG_NO_CREATE)?.let { am.cancel(it); it.cancel() }
    }
    for (t in want) set(context, am, t)
    save(context, want)
    return want.size
  }

  /** After a restart or an update: set the future ones again. */
  fun restore(context: Context) {
    val now = System.currentTimeMillis()
    val want = load(context).filter { it > now }
    val am = context.getSystemService(AlarmManager::class.java) ?: return
    for (t in want) set(context, am, t)
    save(context, want)
  }

  /** One went off: forget it. */
  fun done(context: Context, time: Long) {
    save(context, load(context).filter { it != time && it > System.currentTimeMillis() - 60_000 })
  }

  fun timeOf(intent: Intent): Long? = intent.data?.host?.toLongOrNull()

  /** Start live tracking. Allowed from the background right after an exact alarm; on older Android always. */
  fun startLive(context: Context) {
    val extras = Bundle().apply {
      putString("taskName", LIVE_TASK)
      putString("taskTitle", "MK Sports live")
      putString("taskDesc", "Kick-off: watching for goals and full time")
      var icon = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
      if (icon == 0) icon = context.applicationInfo.icon
      putInt("iconInt", icon)
      putInt("color", Color.parseColor("#2CF59A"))
      putString("linkingURI", "mksports://")
      putStringArrayList("foregroundServiceType", arrayListOf("dataSync"))
    }
    val intent = Intent().setClassName(context, LIVE_SERVICE).putExtras(extras)
    try {
      ContextCompat.startForegroundService(context, intent)
    } catch (e: Exception) {
      // not allowed right now (e.g. the phone restricts MK Sports' battery use): the kick-off alert and the
      // background checks still run, as before
      Log.w(TAG, "Live tracking could not start: ${e.javaClass.simpleName}")
    }
  }

  private fun pending(context: Context, time: Long, flags: Int): PendingIntent? {
    // one alarm per time: the time is in the intent's data, which tells them apart
    val intent = Intent(context, KickoffReceiver::class.java).setAction(ACTION).setData(Uri.parse("mkwakeup://$time"))
    return PendingIntent.getBroadcast(context, 0, intent, flags or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun set(context: Context, am: AlarmManager, time: Long) {
    val pi = pending(context, time, PendingIntent.FLAG_UPDATE_CURRENT) ?: return
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
        // exact alarms not allowed (Android 12 with the permission turned off): roughly on time, and Android may
        // not let live tracking start from it
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, pi)
      } else {
        am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, pi)
      }
    } catch (e: SecurityException) {
      Log.w(TAG, "Wake-up not set: ${e.javaClass.simpleName}")
    }
  }

  private fun load(context: Context): List<Long> {
    val raw = context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString(KEY, "") ?: ""
    return raw.split(',').mapNotNull { it.toLongOrNull() }
  }

  private fun save(context: Context, times: List<Long>) {
    context.getSharedPreferences(STORE, Context.MODE_PRIVATE).edit().putString(KEY, times.joinToString(",")).apply()
  }
}
