/** Android widget task: render "My team" when the widget is added, resized or updated (every 30 minutes), and
 * when its clock is tapped (REFRESH). The widget is offered in three starting sizes in the widget picker (the
 * card, a one-row strip and a small square); all three are the same widget and can be resized into each other. */
import { requestWidgetUpdate, type WidgetInfo, type WidgetTaskHandlerProps } from 'react-native-android-widget';

import { readJSON } from '@/lib/storage';

import { loadWidgetState } from './data';
import { WIDGET_NAMES } from './layout';
import { MyTeamWidget, type WidgetSize } from './MyTeamWidget';

const isOurs = (name: string) => (WIDGET_NAMES as readonly string[]).includes(name);

/** The widget's size in dp, when Android reports one (it does once the widget is placed). */
const sizeOf = (info: Pick<WidgetInfo, 'width' | 'height'>): WidgetSize | null => (info.width > 0 && info.height > 0 ? { width: info.width, height: info.height } : null);

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  if (!isOurs(props.widgetInfo.widgetName)) return;
  if (props.widgetAction === 'WIDGET_DELETED') return;
  // a tap on the match opens it (OPEN_URI, handled by Android); only the refresh button comes here to redraw
  if (props.widgetAction === 'WIDGET_CLICK' && props.clickAction !== 'REFRESH') return;
  const s = await loadWidgetState(await readJSON('prefs:v2'));
  props.renderWidget(<MyTeamWidget s={s} size={sizeOf(props.widgetInfo)} />);
}

/** Refresh the widget from inside the app (on launch, when the team changes, and during live tracking). */
export async function updateMyTeamWidget() {
  try {
    const prefs = await readJSON('prefs:v2');
    const s = await loadWidgetState(prefs);
    for (const widgetName of WIDGET_NAMES) {
      await requestWidgetUpdate({ widgetName, renderWidget: (info) => <MyTeamWidget s={s} size={sizeOf(info)} />, widgetNotFound: () => undefined }).catch(() => undefined);
    }
  } catch {
    // no widget on the home screen, or not Android: nothing to do
  }
}
