package app.predictpro.wakeup

import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** For src/notify/wakeup.ts: the kick-off wake-ups, the closed-app test, what the phone allows, and the log. */
class KickoffWakeupModule : Module() {
  private val context get() = appContext.reactContext?.applicationContext

  override fun definition() = ModuleDefinition {
    Name("KickoffWakeup")

    // times in milliseconds since 1970; returns how many are set (past times are skipped)
    Function("setWakeups") { times: List<Double> ->
      val c = context ?: return@Function 0
      Wakeups.replace(c, times.map { it.toLong() })
    }

    // the wake-ups still to come
    Function("getWakeups") {
      val c = context ?: return@Function emptyList<Double>()
      Wakeups.current(c).map { it.toDouble() }
    }

    // a test wake-up in delayMs; returns when it goes off (0 if it couldn't be set)
    Function("scheduleTest") { delayMs: Double ->
      val c = context ?: return@Function 0.0
      Wakeups.scheduleTest(c, delayMs.toLong()).toDouble()
    }

    // start live tracking now (from the background check); false when Android refuses
    Function("startLive") { why: String ->
      val c = context ?: return@Function false
      Wakeups.startLive(c, why)
    }

    Function("status") {
      val c = context ?: return@Function emptyMap<String, Any?>()
      Wakeups.status(c)
    }

    Function("getLog") {
      val c = context ?: return@Function emptyList<String>()
      AlertLog.read(c)
    }

    Function("log") { kind: String, detail: String ->
      context?.let { AlertLog.add(it, kind, detail) }
      Unit
    }

    // the phone maker's auto-start or background settings where we know them, else MK Sports' app settings;
    // returns which opened: "autostart", "manager" (the maker's phone manager app) or "app"
    Function("openAutoStart") {
      val c = context ?: return@Function "none"
      val brand = "${android.os.Build.MANUFACTURER} ${android.os.Build.BRAND}".lowercase()
      fun tryStart(intent: Intent): Boolean = try {
        val activity = appContext.currentActivity
        if (activity != null) activity.startActivity(intent) else c.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
      } catch (e: Exception) {
        false
      }
      val known = AUTOSTART.filter { (maker, _) -> brand.contains(maker) }.flatMap { it.second }
      for ((pkg, cls) in known) {
        if (tryStart(Intent().setComponent(ComponentName(pkg, cls)))) return@Function "autostart"
      }
      for (pkg in known.map { it.first }.distinct()) {
        val launch = c.packageManager.getLaunchIntentForPackage(pkg) ?: continue
        if (tryStart(launch)) return@Function "manager"
      }
      if (tryStart(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${c.packageName}")))) "app" else "none"
    }
  }

  companion object {
    // where phone makers keep "auto-start" / background launch settings (screens differ between versions; the
    // first that opens wins, and the app's own settings are the fallback)
    private val AUTOSTART: List<Pair<String, List<Pair<String, String>>>> = listOf(
      "tecno" to TRANSSION, "infinix" to TRANSSION, "itel" to TRANSSION, "transsion" to TRANSSION,
      "xiaomi" to listOf("com.miui.securitycenter" to "com.miui.permcenter.autostart.AutoStartManagementActivity"),
      "redmi" to listOf("com.miui.securitycenter" to "com.miui.permcenter.autostart.AutoStartManagementActivity"),
      "poco" to listOf("com.miui.securitycenter" to "com.miui.permcenter.autostart.AutoStartManagementActivity"),
      "huawei" to HUAWEI, "honor" to HUAWEI,
      "oppo" to OPPO, "realme" to OPPO, "oneplus" to OPPO + listOf("com.oneplus.security" to "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"),
      "vivo" to listOf(
        "com.vivo.permissionmanager" to "com.vivo.permissionmanager.activity.BgStartUpManagerActivity",
        "com.iqoo.secure" to "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager",
        "com.iqoo.secure" to "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity",
      ),
      "samsung" to listOf(
        "com.samsung.android.lool" to "com.samsung.android.sm.battery.ui.BatteryActivity",
        "com.samsung.android.lool" to "com.samsung.android.sm.ui.battery.BatteryActivity",
      ),
      "asus" to listOf("com.asus.mobilemanager" to "com.asus.mobilemanager.autostart.AutoStartActivity"),
      "nokia" to listOf("com.evenwell.powersaving.g3" to "com.evenwell.powersaving.g3.exception.PowerSaverExceptionActivity"),
    )
    private val TRANSSION get() = listOf(
      "com.transsion.phonemaster" to "com.cyin.himgr.autostart.AutoStartActivity",
      "com.transsion.phonemanager" to "com.itel.autobootmanager.activity.AutoBootMgrActivity",
    )
    private val HUAWEI get() = listOf(
      "com.huawei.systemmanager" to "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
      "com.huawei.systemmanager" to "com.huawei.systemmanager.optimize.process.ProtectActivity",
      "com.hihonor.systemmanager" to "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
    )
    private val OPPO get() = listOf(
      "com.coloros.safecenter" to "com.coloros.safecenter.permission.startup.StartupAppListActivity",
      "com.coloros.safecenter" to "com.coloros.safecenter.startupapp.StartupAppListActivity",
      "com.oplus.safecenter" to "com.oplus.safecenter.permission.startup.StartupAppListActivity",
      "com.oppo.safe" to "com.oppo.safe.permission.startup.StartupAppListActivity",
    )
  }
}
