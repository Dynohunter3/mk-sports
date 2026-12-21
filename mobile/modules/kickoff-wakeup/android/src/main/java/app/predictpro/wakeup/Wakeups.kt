package app.predictpro.wakeup

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.util.Log
import androidx.core.content.ContextCompat

/**
 * Kick-off wake-ups: an alarm shortly before each of your matches. When one goes off, Android lets an app start a
 * foreground service from the background (an exemption for exact alarms), so live tracking starts even when MK Sports
 * hasn't been opened: goal and full-time alerts then arrive within about 30 seconds instead of waiting for Android's
 * 15-minute background check.
 *
 * Since 2.23 the alarms are alarm-clock alarms (setAlarmClock) when exact alarms are allowed: Android never delays
 * those for battery saving or Doze, and phone makers' own battery managers usually leave them alone too, where they
 * held back the earlier exact alarms until the app was opened. The status bar may show an alarm icon before a match.
 *
 * The times are kept in this app's private storage, so they can be set again after a restart. What happens is
 * written to a short log on the phone (AlertLog), shown in the app under Settings › Alerts late or missing?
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
    var mode = "none"
    for (t in want) mode = set(context, am, t)
    save(context, want)
    AlertLog.add(context, "set", if (want.isEmpty()) "0" else "${want.size} next=${want.first()} $mode")
    return want.size
  }

  /** The wake-ups still to come. */
  fun current(context: Context): List<Long> {
    val now = System.currentTimeMillis()
    return load(context).filter { it > now }
  }

  /** After a restart or an update: set the future ones again. */
  fun restore(context: Context, why: String) {
    val want = current(context)
    val am = context.getSystemService(AlarmManager::class.java) ?: return
    var mode = "none"
    for (t in want) mode = set(context, am, t)
    save(context, want)
    AlertLog.add(context, "restore", "$why ${want.size} $mode")
  }

  /** One went off: forget it. */
  fun done(context: Context, time: Long) {
    save(context, load(context).filter { it != time && it > System.currentTimeMillis() - 60_000 })
  }

  fun timeOf(intent: Intent): Long? = intent.data?.host?.toLongOrNull()

  fun isTest(intent: Intent): Boolean = intent.data?.path == "/test"

  /** Settings › Alerts late or missing? › Test: a wake-up in `delayMs` that starts live tracking in test mode. */
  fun scheduleTest(context: Context, delayMs: Long): Long {
    val at = System.currentTimeMillis() + delayMs
    val am = context.getSystemService(AlarmManager::class.java) ?: return 0
    val mode = set(context, am, at, test = true)
    AlertLog.add(context, "test-set", "$at $mode")
    return at
  }

  /**
   * Start live tracking. Allowed from the background right after an exact alarm, when the user has turned off
   * battery optimisation for MK Sports, and on older Android always. Returns whether Android accepted the start.
   */
  fun startLive(context: Context, why: String, test: Boolean = false): Boolean {
    val extras = Bundle().apply {
      putString("taskName", LIVE_TASK)
      putString("taskTitle", "MK Sports live")
      putString("taskDesc", if (test) "Testing alerts with the app closed" else "Kick-off: watching for goals and full time")
      var icon = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
      if (icon == 0) icon = context.applicationInfo.icon
      putInt("iconInt", icon)
      putInt("color", Color.parseColor("#2CF59A"))
      putString("linkingURI", "mksports://")
      putStringArrayList("foregroundServiceType", arrayListOf("dataSync"))
      putBoolean("test", test)
      putString("why", why)
    }
    val intent = Intent().setClassName(context, LIVE_SERVICE).putExtras(extras)
    return try {
      ContextCompat.startForegroundService(context, intent)
      AlertLog.add(context, "live-start", why)
      true
    } catch (e: Exception) {
      // not allowed right now (e.g. the phone restricts MK Sports' battery use): the kick-off alert and the
      // background checks still run, as before
      Log.w(TAG, "Live tracking could not start: ${e.javaClass.simpleName}")
      AlertLog.add(context, "live-refused", "$why ${e.javaClass.simpleName}")
      false
    }
  }

  /** What the phone allows, for the check screen. */
  fun status(context: Context): Map<String, Any?> {
    val am = context.getSystemService(AlarmManager::class.java)
    val pm = context.getSystemService(PowerManager::class.java)
    val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am?.canScheduleExactAlarms() == true
    return mapOf(
      "exactAlarms" to exact,
      "batteryUnrestricted" to (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || pm?.isIgnoringBatteryOptimizations(context.packageName) == true),
      "powerSaver" to (pm?.isPowerSaveMode == true),
      "manufacturer" to Build.MANUFACTURER,
      "brand" to Build.BRAND,
      "model" to Build.MODEL,
      "sdk" to Build.VERSION.SDK_INT,
      "release" to Build.VERSION.RELEASE,
    )
  }

  private fun pending(context: Context, time: Long, flags: Int, test: Boolean = false): PendingIntent? {
    // one alarm per time: the time is in the intent's data, which tells them apart (a test has its own path)
    val data = Uri.parse("mkwakeup://$time${if (test) "/test" else ""}")
    val intent = Intent(context, KickoffReceiver::class.java).setAction(ACTION).setData(data)
    return PendingIntent.getBroadcast(context, 0, intent, flags or PendingIntent.FLAG_IMMUTABLE)
  }

  /** Opens MK Sports when the alarm is tapped in the status bar or the quick settings. */
  private fun showIntent(context: Context): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    return PendingIntent.getActivity(context, 1, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  /** Returns how it was set: alarm-clock, exact, inexact or failed. */
  private fun set(context: Context, am: AlarmManager, time: Long, test: Boolean = false): String {
    val pi = pending(context, time, PendingIntent.FLAG_UPDATE_CURRENT, test) ?: return "failed"
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
        // exact alarms not allowed (Android 12 with the permission turned off): roughly on time, and Android may
        // not let live tracking start from it
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, pi)
        "inexact"
      } else {
        try {
          am.setAlarmClock(AlarmManager.AlarmClockInfo(time, showIntent(context)), pi)
          "alarm-clock"
        } catch (e: RuntimeException) {
          am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, pi)
          "exact"
        }
      }
    } catch (e: SecurityException) {
      Log.w(TAG, "Wake-up not set: ${e.javaClass.simpleName}")
      "failed"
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

/**
 * A short log of what the alerts did on this phone (the last 40 lines): wake-ups set and gone off, live tracking
 * started or refused, background checks. It stays on the phone; the check screen shows it.
 */
object AlertLog {
  private const val STORE = "mk_alert_log"
  private const val KEY = "lines"
  private const val MAX = 40

  @Synchronized
  fun add(context: Context, kind: String, detail: String = "") {
    val prefs = context.getSharedPreferences(STORE, Context.MODE_PRIVATE)
    val clean = detail.replace('\n', ' ').replace('|', '/').take(120)
    val lines = (prefs.getString(KEY, "") ?: "").split('\n').filter { it.isNotEmpty() } + "${System.currentTimeMillis()}|$kind|$clean"
    prefs.edit().putString(KEY, lines.takeLast(MAX).joinToString("\n")).commit()
    // also in logcat, for checks on an emulator (times and kinds only, nothing personal)
    Log.i("MKAlerts", "$kind $clean")
  }

  fun read(context: Context): List<String> {
    val raw = context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString(KEY, "") ?: ""
    return raw.split('\n').filter { it.isNotEmpty() }
  }
}
