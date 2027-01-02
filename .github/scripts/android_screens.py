#!/usr/bin/env python3
"""Screenshots and layout checks of the real app on an Android emulator (.github/workflows/android-screens.yml).

Usage: android_screens.py APK OUT_DIR PART   (an emulator with root, such as a google_apis image, must be running)

PART is gesture-dark, gesture-light, buttons-dark or buttons-light (the navigation mode and the theme): Home and Scores with the dock at full size, shrunk
after scrolling down and back after scrolling up; the end of each tab's list with the dock at full size; and every
part of Settings, including the rows only Android has. Or "other": what the Android-only rows open, larger text on a
narrow screen, and reduced motion.

The settings (team, competitions, theme) are written straight into the app's storage, so onboarding isn't shown.
Positions are read from Android's accessibility tree, in points (dp). Exits 1 when a check fails; report.md lists
every check. Needs uiautomator2 (pip), which brings Pillow.
"""
import functools
import json
import re
import subprocess
import sys
import time
import traceback
import xml.etree.ElementTree as ET
from pathlib import Path

import uiautomator2
from PIL import Image

PKG = "app.predictpro.mobile"
APK, OUT, PART = sys.argv[1], Path(sys.argv[2]), sys.argv[3]
OUT.mkdir(parents=True, exist_ok=True)
DB = f"/data/data/{PKG}/databases/RKStorage"
TEAM = {"id": "football:359", "name": "Arsenal", "short_name": "Arsenal", "code": "ARS", "color": "#e20520",
        "logo": "https://a.espncdn.com/i/teamlogos/soccer/500/359.png", "sport": "football", "leagues": ["eng.1"]}
ANDROID_ROWS = ["Live tracking during your matches", "New version of MK Sports", "Add the My team widget",
                "Preview the widget", "Alerts late or missing?", "Vibration", "App version"]
W, H = 1080, 2400
report, failures = [], []


def adb(*args, check=False, binary=False):
    r = subprocess.run(["adb", *args], capture_output=True, timeout=180)
    if re.search(rb"device '.*' not found|no devices/emulators found|device offline", r.stderr):
        raise SystemExit("the emulator stopped")
    if check and r.returncode:
        raise SystemExit(f"adb {' '.join(args)} failed: {r.stdout.decode()} {r.stderr.decode()}")
    return r.stdout if binary else r.stdout.decode(errors="replace").strip()


def sh(cmd):
    return adb("shell", cmd)


def check(ok, what):
    report.append(f"- {'ok' if ok else '**PROBLEM**'}: {what}")
    print(("ok       " if ok else "PROBLEM  ") + what, flush=True)
    if not ok:
        failures.append(what)


def shot(name):
    (OUT / f"{name}.png").write_bytes(adb("exec-out", "screencap", "-p", binary=True))
    print(f"shot     {name}", flush=True)


def nodes():
    """(label, left, top, right, bottom) in pixels for everything on screen with text or a label."""
    out = []
    tree = ET.fromstring(screen().dump_hierarchy(max_depth=200).encode())
    texts = {n.get("text"): n for n in tree.iter("node")}
    if "Close app" in texts and not any("MK Sports" in (x or "") and "responding" in x for x in texts):
        # the slow emulator's own launcher "isn't responding": close it, and read the app again
        print("closing:", [x for x in texts if x and "responding" in x], flush=True)
        b = [int(x) for x in re.findall(r"\d+", texts["Close app"].get("bounds"))]
        sh(f"input tap {(b[0] + b[2]) // 2} {(b[1] + b[3]) // 2}")
        time.sleep(2)
        tree = ET.fromstring(screen().dump_hierarchy(max_depth=200).encode())
    for n in tree.iter("node"):
        label = n.get("text") or n.get("content-desc") or ""
        b = [int(x) for x in re.findall(r"-?\d+", n.get("bounds", ""))]
        # icons are text in a font of their own: no letter or digit in them
        if any(c.isalnum() for c in label) and len(b) == 4 and b[3] > b[1] and n.get("package") == PKG:
            out.append((label, *b))
    return out


@functools.cache
def screen():
    """Reads the screen. Not `uiautomator dump`: that waits for a still screen, and some of Home never stops moving."""
    d = uiautomator2.connect()
    try:
        d.jsonrpc.setConfigurator({"waitForIdleTimeout": 0, "waitForSelectorTimeout": 0})
    except Exception as e:  # noqa: BLE001 - reading works without it, only slower
        print("uiautomator2 kept its own waiting times:", e, flush=True)
    return d


def dp(px):
    return round(px * 160 / density(), 1)


@functools.cache
def density():
    return int(re.findall(r"\d+", sh("wm density"))[-1])


@functools.cache
def nav_top():
    """The top of the system navigation bar in pixels."""
    m = re.findall(r"type=navigationBars frame=\[\d+,(\d+)\]\[\d+,\d+\]", sh("dumpsys window"))
    return int(m[-1]) if m else H


def dock(ns):
    """The dock's buttons by name."""
    found = {}
    for label, l, t, r, b in ns:
        name = "My Team" if label.startswith("My team:") else label
        if name in ("Home", "Scores", "News", "Stats", "My Team") and t > H * 0.8 and dp(b - t) > 30:
            found[name] = (l, t, r, b)
    return found


def dock_box(ns):
    d = dock(ns)
    if len(d) != 5:
        return None
    return min(x[0] for x in d.values()), min(x[1] for x in d.values()), max(x[2] for x in d.values()), max(x[3] for x in d.values())


def tap(label, ns=None):
    for n, l, t, r, b in ns or nodes():
        if n == label:
            sh(f"input tap {(l + r) // 2} {(t + b) // 2}")
            time.sleep(2)
            return True
    return False


def tab(name):
    l, t, r, b = dock(nodes())[name]
    sh(f"input tap {(l + r) // 2} {(t + b) // 2}")
    time.sleep(3)


def scroll(frm, to, ms=500, wait=1.5):
    sh(f"input swipe {W // 2} {frm} {W // 2} {to} {ms}")
    time.sleep(wait)


def to_end():
    """Scrolls until nothing changes any more."""
    last = None
    for _ in range(12):
        for _ in range(5):
            scroll(1800, 500, 400, 0.4)
        time.sleep(2)
        ns = nodes()
        if not dock(ns):  # the slow emulator took a swipe for a tap on a row: go back to the list
            print("a swipe opened another screen", flush=True)
            sh("input keyevent KEYCODE_BACK")
            time.sleep(3)
            ns = nodes()
            if not dock(ns):
                shot("left-the-tab")
                raise RuntimeError("scrolling left the tab")
        if ns == last:
            return
        last = ns


def set_prefs(**over):
    prefs = {"onboarded": True, "favoriteTeam": TEAM, "sports": ["football"], "leagues": ["eng.1", "esp.1", "ita.1"],
             "teams": ["football:359"], "theme": "dark", **over}
    sh(f"am force-stop {PKG}")
    sql = OUT / "prefs.sql"
    value = json.dumps(prefs).replace("'", "''")
    sql.write_text(f"INSERT OR REPLACE INTO catalystLocalStorage(key, value) VALUES('prefs:v2', '{value}');\n")
    adb("push", str(sql), "/data/local/tmp/prefs.sql", check=True)
    sql.unlink()
    err = sh(f"sqlite3 {DB} < /data/local/tmp/prefs.sql 2>&1; chown $(stat -c %u:%g /data/data/{PKG}) {DB}*; restorecon {DB}*")
    if err:
        print("sqlite:", err, flush=True)


def window_top():
    """Where the app's window starts on the screen, in pixels: 0, unless the emulator left it part of the way down."""
    tree = ET.fromstring(screen().dump_hierarchy(max_depth=200).encode())
    tops = [int(re.findall(r"-?\d+", n.get("bounds"))[1]) for n in tree.iter("node") if n.get("package") == PKG]
    return min(tops, default=0)


def start(wait=25, again=2):
    sh(f"monkey -p {PKG} -c android.intent.category.LAUNCHER 1")
    time.sleep(wait)
    for _ in range(40):
        ns = nodes()
        # the first start downloads a year of results for the predictions, which keeps the app busy for a while
        if dock_box(ns) and not any(n[0].startswith("Building predictions") for n in ns):
            if again and window_top() > 0:
                # seen once, right after the navigation mode changed: everything was 20 dp too low until a restart
                print(f"the emulator left the app's window {window_top()} px down: starting it again", flush=True)
                sh(f"am force-stop {PKG}")
                time.sleep(3)
                start(wait, again - 1)
            return
        time.sleep(3)
    if dock_box(ns):
        print("still building predictions; going on", flush=True)
        return
    shot("no-dock")
    raise RuntimeError("the app never showed the dock")


def nav_mode(mode):
    sh(f"cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.{mode}")
    time.sleep(4)
    nav_top.cache_clear()


def part(name, run, *args):
    """One part of the run; a part that breaks doesn't stop the others."""
    try:
        run(*args)
    except Exception as e:  # noqa: BLE001
        traceback.print_exc()
        check(False, f"{name}: stopped by {type(e).__name__}: {e}")
        shot(f"{name}-stopped")


def width_now(full, want):
    """The dock's width against its full width, waiting up to about 15 seconds for `want` (the emulator is slow)."""
    ratio = None
    for _ in range(6):
        box = dock_box(nodes())
        ratio = (box[2] - box[0]) / (full[2] - full[0]) if box else None
        if ratio is not None and want(ratio):
            break
        time.sleep(1.5)
    return ratio


def check_dock(where):
    box = dock_box(nodes())
    if not box:
        check(False, f"{where}: the dock isn't on screen")
        return None
    l, t, r, b = box
    gap = dp(nav_top() - b)
    check(gap >= 0, f"{where}: dock {dp(r - l)} x {dp(b - t)}, {gap} above the system bar")
    return box


def percent(ratio):
    return "nothing" if ratio is None else f"{round(ratio * 100)}%"


# what each tab's list ends with; Scores has no last line of its own
ENDINGS = {"Home": "For entertainment only", "News": "Headlines from ESPN", "Stats": "places gained or lost"}


def under_dock(ns):
    """What is behind or beside the full-size dock."""
    box = dock_box(ns)
    inside = [n for n in ns if n[2] >= box[1] - 2 and n[1] >= box[0] - 2 and n[3] <= box[2] + 2]
    below = [n for n in ns if n not in inside and n[4] > box[1] and n[2] < box[3]]
    labels = {"Home", "Scores", "News", "Stats", "ARS"}
    return [n for n in inside + below if n[0] not in labels and not n[0].startswith("My team:") and dp(n[4] - n[2]) < 300]


def at_end(screen):
    """A list can grow while the tabs are switched (Scores adds matches, Home's arrive late): then there is more to scroll."""
    ns = nodes()
    return not under_dock(ns) and (screen not in ENDINGS or any(ENDINGS[screen] in n[0] for n in ns))


def check_bar(where, theme, name):
    """The three-button bar has the app's colour, not the phone's (the emulator is in light mode)."""
    im = Image.open(OUT / f"{name}.png").convert("L").crop((0, nav_top(), W // 8, H))
    light = sum(im.getdata()) / (im.width * im.height) / 255
    check(light < 0.35 if theme == "dark" else light > 0.65, f"{where}: system bar brightness {light:.2f} under the {theme} app")


def page(path):
    """Opens a page from its link, over Home."""
    sh(f"am force-stop {PKG}")
    start()
    sh(f'am start -a android.intent.action.VIEW -d "mksports://{path}" {PKG}')
    time.sleep(6)


def check_page_end(where):
    """Scrolls a page without a dock to its end: its last line must be above the phone's own bar."""
    last = None
    for _ in range(25):
        ns = nodes()
        if ns == last:
            break
        last = ns
        for _ in range(3):
            scroll(1900, 700, 700, 0.4)  # not faster: the slow emulator took quick swipes for taps on a row
        time.sleep(1.5)
    bar, low = nav_top(), max(n[4] for n in last if dp(n[4] - n[2]) < 300)
    check(low <= bar - 8, f"{where}: last line {dp(bar - low)} above the system bar")


def check_end(where):
    """Nothing at the end of a list may stay behind the full-size dock."""
    ns = nodes()
    box = dock_box(ns)
    hidden = under_dock(ns)
    last = max((n[4] for n in ns if n[4] <= box[1]), default=0)
    check(not hidden, f"{where}: end of the list clear of the dock" + (f", hidden: {[n[0][:60] for n in hidden]}" if hidden else ""))
    check(dp(box[1] - last) >= 8, f"{where}: {dp(box[1] - last)} between the last line and the dock")


def tabs(name):
    for screen in ("Home", "Scores"):
        tab(screen)
        for _ in range(20):  # until the matches are there: an empty list has nothing to scroll
            if screen != "Scores" or any(n[0].endswith("crest") and not n[0].startswith("My team") for n in nodes()):
                break
            time.sleep(2)
        full = check_dock(f"{name} {screen}, full size")
        shot(f"{name}-{screen.lower()}-1-full")
        scroll(1700, 700)
        scroll(1700, 700)
        ratio = width_now(full, lambda x: 0.8 < x < 0.9)
        check(ratio is not None and 0.8 < ratio < 0.9, f"{name} {screen}, scrolled down: dock at {percent(ratio)} of its width")
        shot(f"{name}-{screen.lower()}-2-shrunk")
        before = nodes()
        for _ in range(3):  # the slow emulator sometimes drops a swipe: the list hasn't moved then
            scroll(1000, 1400)
            if nodes() != before:
                break
        ratio = width_now(full, lambda x: x > 0.98)
        check(ratio is not None and ratio > 0.98, f"{name} {screen}, scrolled up a little: dock at {percent(ratio)} of its width")
        shot(f"{name}-{screen.lower()}-3-back")
    for screen in ("Home", "Scores", "News", "Stats"):
        tab(screen)
        for _ in range(4):
            to_end()
            # switching away and back brings the dock to full size over the same place in the list
            tab("My Team")
            tab(screen)
            if at_end(screen):
                break
        check_end(f"{name} {screen}")
        shot(f"{name}-{screen.lower()}-4-end")
        if screen == "Scores":
            # the list updates every minute, and its later pages must survive that
            crests = [n for n in nodes() if n[0].endswith("crest") and not n[0].startswith("My team")]
            last = max(crests, key=lambda n: n[4])[0] if crests else None
            time.sleep(75)
            check(last is None or any(n[0] == last for n in nodes()), f"{name} Scores: the last match ({last}) is still on screen after an update")


def settings(name):
    page("settings")
    seen, last = set(), None
    for i in range(1, 12):
        ns = nodes()
        seen |= {n[0] for n in ns}
        shot(f"{name}-settings-{i}")
        if last == ns:
            (OUT / f"{name}-settings-{i}.png").unlink()
            break
        last = ns
        scroll(1900, 700, 900, 2)
    missing = [r for r in ANDROID_ROWS if not any(s.startswith(r) for s in seen)]
    check(not missing, f"{name} Settings: every Android-only row is there" + (f", missing {missing}" if missing else ""))
    check_page_end(f"{name} Settings")
    shot(f"{name}-settings-end")
    if name.startswith("buttons"):
        check_bar(f"{name} Settings", name.split("-")[1], f"{name}-settings-end")
        # a question is drawn in a window of its own; Back answers Cancel
        check(tap("Delete my data"), f"{name} Settings: the delete question opens")
        shot(f"{name}-question")
        check_bar(f"{name} question", name.split("-")[1], f"{name}-question")
        sh("input keyevent KEYCODE_BACK")


def android_rows():
    """What the Android-only rows open."""
    sh(f'am start -a android.intent.action.VIEW -d "mksports://settings" {PKG}')
    time.sleep(4)
    for row, file in (("Preview the widget", "row-widget-preview"), ("Alerts late or missing?", "row-alerts-check"), ("Add the My team widget", "row-add-widget")):
        for _ in range(4):
            if any(n[0] == row and n[4] < H * 0.85 for n in nodes()):
                break
            scroll(1700, 1200, 800)
        check(tap(row), f"Settings: '{row}' can be tapped")
        time.sleep(3)
        shot(file)
        sh("input keyevent KEYCODE_BACK")
        time.sleep(2)


def themes():
    """The theme changed while Settings is open, and the phone in dark mode under the light app."""
    nav_mode("threebutton")
    page("settings")
    for _ in range(6):
        if any(n[0] == "Light" and n[4] < H * 0.7 for n in nodes()):
            break
        scroll(1700, 1200, 800)
    tap("Light")
    shot("theme-changed-to-light")
    check_bar("Theme changed in Settings", "light", "theme-changed-to-light")
    sh("cmd uimode night yes")
    time.sleep(4)
    shot("dark-phone-light-app")
    check_bar("Phone in dark mode", "light", "dark-phone-light-app")
    sh("cmd uimode night no")


def pages():
    """Other long pages, above the three-button bar."""
    nav_mode("threebutton")
    set_prefs(theme="dark")
    for path in ("predictions", "accuracy"):
        page(path)
        check_page_end(path)
        shot(f"page-{path}-end")


def large_text():
    """A narrow screen (360 dp)."""
    set_prefs(theme="dark")
    sh("wm density 480; settings put system font_scale 1.3")
    density.cache_clear()
    nav_top.cache_clear()
    start()
    check_dock("360 dp wide, text 1.3x")
    shot("large-text-home")
    sh("wm density reset; settings put system font_scale 1.0")
    density.cache_clear()
    nav_top.cache_clear()


def reduced_motion():
    """The dock keeps its size; the intro is at its shortest, so the system bar's colour is set at another moment."""
    nav_mode("threebutton")
    for k in ("window_animation_scale", "transition_animation_scale", "animator_duration_scale"):
        sh(f"settings put global {k} 0")
    sh(f"am force-stop {PKG}")
    start()
    full = check_dock("Reduced motion, top of Home")
    scroll(1700, 700)
    scroll(1700, 700)
    time.sleep(3)
    ratio = width_now(full, lambda x: True)
    check(ratio is not None and ratio > 0.98, f"Reduced motion, scrolled down: dock at {percent(ratio)} of its width")
    shot("reduced-motion-scrolled")
    check_bar("Reduced motion", "dark", "reduced-motion-scrolled")


def main():
    print("Android", sh("getprop ro.build.version.release"), sh("wm size"), sh("wm density"), flush=True)
    adb("root")
    time.sleep(4)
    adb("wait-for-device")
    adb("install", "-r", "-g", APK, check=True)
    sh(f"monkey -p {PKG} -c android.intent.category.LAUNCHER 1")  # makes the app's storage
    time.sleep(25)
    shot("first-start")
    if PART == "other":
        set_prefs(theme="dark")
        start(60)
        part("rows", android_rows)
        part("themes", themes)
        part("pages", pages)
        nav_mode("gestural")
        part("large-text", large_text)
        part("reduced-motion", reduced_motion)
        return
    mode, theme = PART.split("-")
    on = theme == "light"  # alerts on in light mode; in dark mode off, with notifications not allowed
    nav_mode("gestural" if mode == "gesture" else "threebutton")
    set_prefs(theme=theme, notify={"matchAlerts": on, "reminders": on, "pickResults": on})
    sh(f"pm {'grant' if on else 'revoke'} {PKG} android.permission.POST_NOTIFICATIONS")
    start(60)
    report.append(f"System bar {dp(H - nav_top())} high\n")
    part(f"{PART}-tabs", tabs, PART)
    part(f"{PART}-settings", settings, PART)


try:
    main()
finally:
    title = f"# Android screens: {PART}\n\n{len(failures)} problem(s)\n\n"
    (OUT / f"report-{PART}.md").write_text(title + "\n".join(report) + "\n")
    (OUT / f"logcat-{PART}.txt").write_text(sh("logcat -d | grep -E 'ReactNativeJS|AndroidRuntime|FATAL' | tail -200"))
sys.exit(1 if failures else 0)
