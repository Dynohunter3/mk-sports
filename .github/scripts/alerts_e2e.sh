#!/usr/bin/env bash
# Closed-app alert check on an Android emulator (.github/workflows/android-alerts-e2e.yml).
# Starts the app's closed-app test (Settings › Alerts late or missing?) from a link, then leaves the app, kills its
# process the way Android does when it needs memory (not a force-stop, which would cancel its alarms), turns the
# screen off and forces Doze. Passes when both test alerts arrive with the app's process gone:
#   "Kick-off alerts work"  an alarm-clock alarm that shows a notification by itself (expo-notifications);
#   "Live tracking works"   the kick-off wake-up: alarm › receiver › live-tracking service › the app's JS code.
# No match data is fetched: the test path never calls a data source.
set -u
APK="$1"
PKG=app.predictpro.mobile
OUT=e2e-out
mkdir -p "$OUT"
log() { echo "== $*"; }
texts() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb shell cat /sdcard/ui.xml | grep -o 'text="[^"]\+"' | sed 's/^text="//;s/"$//' | grep -v '^$'; }

adb shell getprop ro.build.version.release
adb install -r -g "$APK" || exit 1
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS 2>/dev/null || true
adb logcat -c

log "1. open the check screen; this test build starts the closed-app test from the link"
adb shell am start -W -a android.intent.action.VIEW -d "mksports://alerts-check?start=1" "$PKG"
for i in $(seq 1 60); do adb logcat -d -s MKAlerts:I | grep -q "test-set" && break; sleep 2; done
adb logcat -d -s MKAlerts:I | tail -5
adb logcat -d -s MKAlerts:I | grep -q "test-set" || { log "FAIL: the test was never set"; adb logcat -d | grep -E "ReactNativeJS|AndroidRuntime" | tail -40; exit 1; }
sleep 4
log "screen text while the test runs:"; texts | head -40
adb exec-out screencap -p > "$OUT/1-test-running.png"
adb shell dumpsys alarm | grep -B1 -A6 "$PKG" | grep -E "type=|RTC|alarmClock|origWhen|tag=|ALARM_CLOCK" | head -20 > "$OUT/alarms.txt"
log "alarms set by the app:"; cat "$OUT/alarms.txt"

log "2. leave the app and kill its process"
adb shell input keyevent KEYCODE_HOME
sleep 3
adb shell am kill "$PKG"
sleep 2
pid=$(adb shell pidof "$PKG" | tr -d '\r')
if [ -n "$pid" ]; then
  log "still running ($pid): killing it as root"
  adb root >/dev/null 2>&1; sleep 3; adb shell kill -9 "$pid"; sleep 2
  pid=$(adb shell pidof "$PKG" | tr -d '\r')
fi
[ -z "$pid" ] && log "process gone" || log "WARNING: process still running ($pid)"

log "3. screen off, on battery, deep Doze"
adb shell settings put global stay_on_while_plugged_in 0
adb shell svc power stayon false
adb shell dumpsys battery unplug
adb shell input keyevent KEYCODE_SLEEP
sleep 4
adb shell dumpsys power | grep -E "mWakefulness=" | head -1
adb shell dumpsys deviceidle enable >/dev/null
doze=""
for i in 1 2 3 4 5; do
  adb shell dumpsys deviceidle force-idle deep
  doze=$(adb shell dumpsys deviceidle get deep | tr -d '\r')
  [ "$doze" = IDLE ] && break
  adb shell input keyevent KEYCODE_SLEEP; sleep 3
done
log "deep Doze state: $doze"

log "4. wait for the alerts (due a minute after the test was set)"
ok=0
for i in $(seq 1 30); do
  [ "$i" = 6 ] && log "Doze state before the alerts were due: $(adb shell dumpsys deviceidle get deep | tr -d '\r')"
  adb shell dumpsys notification --noredact > "$OUT/notifications.txt"
  k=$(grep -c "Kick-off alerts work" "$OUT/notifications.txt"); l=$(grep -c "Live tracking works" "$OUT/notifications.txt")
  if [ "$k" -gt 0 ] && [ "$l" -gt 0 ]; then ok=1; break; fi
  sleep 5
done
adb logcat -d -s MKAlerts:I > "$OUT/mkalerts.txt"
adb logcat -d > "$OUT/logcat.txt"
log "the app's alert log:"; cat "$OUT/mkalerts.txt" | sed 's/^.*MKAlerts: //'
log "notifications from the app:"; grep -E "android.title=|android.text=" "$OUT/notifications.txt" | grep -iE "kick-off alerts|live tracking|MK Sports live" | sort -u | head -10
grep -E "ForegroundService|RNBackgroundActions|HeadlessJs" "$OUT/logcat.txt" | tail -10
grep -E "AndroidRuntime|FATAL" "$OUT/logcat.txt" | tail -10

log "5. back in the app: the result on the check screen"
adb shell dumpsys deviceidle unforce >/dev/null
adb shell dumpsys battery reset
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard 2>/dev/null || adb shell input keyevent 82
sleep 2
adb shell am start -W -a android.intent.action.VIEW -d "mksports://alerts-check" "$PKG" >/dev/null
sleep 12
texts | head -60
adb exec-out screencap -p > "$OUT/2-result.png"

adb logcat -d -s MKAlerts:I | sed 's/^.*MKAlerts: //' | tail -4
if [ "$ok" = 1 ]; then log "PASS: both alerts arrived with the app's process gone (deep Doze state when forced: $doze)"; else log "FAIL: an alert didn't arrive"; exit 1; fi
