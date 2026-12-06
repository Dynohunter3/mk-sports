/**
 * Lets the home-screen widgets be made smaller.
 *
 * react-native-android-widget writes res/xml/widgetprovider_<name>.xml without android:minResizeWidth and
 * android:minResizeHeight, and Android then uses minWidth/minHeight (the size the widget is placed at on Android 11
 * and lower) as the smallest it can be resized to. In 2.14.0 that made "My team" 4×2 at the least: it couldn't be
 * made smaller, and on a 4-column home screen it couldn't be resized at all. This adds the two attributes.
 *
 * It must be listed BEFORE react-native-android-widget in app.json: Expo runs mods in reverse order of the plugin
 * list, so this one then runs after the widget plugin has written the files. If a file is missing (wrong order, or a
 * widget renamed), the build stops here instead of shipping a widget that can't be resized.
 *
 * Options: { [widgetName]: { minResizeWidth: '150dp', minResizeHeight: '50dp' } }
 */
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const DP = /^\d+dp$/;

function addMinResize(xml, { minResizeWidth, minResizeHeight }) {
  if (!DP.test(minResizeWidth) || !DP.test(minResizeHeight)) throw new Error(`withWidgetResize: sizes must be like "150dp" (got ${minResizeWidth}, ${minResizeHeight})`);
  const clean = xml.replace(/\s+android:minResize(Width|Height)="[^"]*"/g, '');
  if (!/android:minHeight="[^"]*"/.test(clean)) throw new Error('withWidgetResize: no android:minHeight in the widget provider XML');
  return clean.replace(/(android:minHeight="[^"]*")/, `$1\n    android:minResizeWidth="${minResizeWidth}"\n    android:minResizeHeight="${minResizeHeight}"`);
}

function withWidgetResize(config, widgets = {}) {
  return withDangerousMod(config, [
    'android',
    async (c) => {
      const dir = path.join(c.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      for (const [name, sizes] of Object.entries(widgets)) {
        const file = path.join(dir, `widgetprovider_${name.toLowerCase()}.xml`);
        if (!fs.existsSync(file)) throw new Error(`withWidgetResize: ${file} not found. List this plugin before react-native-android-widget in app.json, and check the widget name.`);
        fs.writeFileSync(file, addMinResize(fs.readFileSync(file, 'utf8'), sizes));
      }
      return c;
    },
  ]);
}

module.exports = withWidgetResize;
module.exports.addMinResize = addMinResize;
