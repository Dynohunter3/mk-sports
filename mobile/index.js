// Entry point: register the background tasks before the app (expo-router) starts.
import { Platform } from 'react-native';

import { installCrashReporter } from './src/lib/crashReports';
import './src/notify/task';

// crash and error reports (Settings › Privacy; release builds with the server set up only)
installCrashReporter();

if (Platform.OS === 'android') {
  // the "My team" home-screen widget (rendered by Android without the app open)
  const { registerWidgetConfigurationScreen, registerWidgetTaskHandler } = require('react-native-android-widget');
  const { widgetTaskHandler } = require('./src/widget/handler');
  registerWidgetTaskHandler(widgetTaskHandler);
  // "Configure" on a widget: choose the team it shows (its own Android activity)
  registerWidgetConfigurationScreen(require('./src/widget/ConfigureScreen').ConfigureScreen);
}

require('expo-router/entry');
