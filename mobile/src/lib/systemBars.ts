/**
 * The colour of Android's three-button navigation bar (native part: modules/system-bars): the app's theme, not the
 * phone's. Elsewhere, and in builds without the native part, this does nothing.
 */
import { requireOptionalNativeModule } from 'expo';

const native = requireOptionalNativeModule<{ setNavigationBar(light: boolean): Promise<void> }>('SystemBars');

export function setNavigationBar(light: boolean) {
  native?.setNavigationBar(light).catch(() => undefined);
}
