/** Android widget task: render "My team" when the widget is added, resized or updated (every 30 minutes), and
 * when its clock is tapped (REFRESH). */
import { requestWidgetUpdate, type WidgetInfo, type WidgetTaskHandlerProps } from 'react-native-android-widget';

import { readJSON } from '@/lib/storage';

import { loadWidgetState } from './data';
import { MyTeamWidget, type WidgetSize } from './MyTeamWidget';

export const WIDGET_NAME = 'MyTeam';

/** The widget's size in dp, when Android reports one (it does once the widget is placed). */
const sizeOf = (info: Pick<WidgetInfo, 'width' | 'height'>): WidgetSize | null => (info.width > 0 && info.height > 0 ? { width: info.width, height: info.height } : null);

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  if (props.widgetInfo.widgetName !== WIDGET_NAME) return;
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
    await requestWidgetUpdate({
      widgetName: WIDGET_NAME,
      renderWidget: (info) => <MyTeamWidget s={s} size={sizeOf(info)} />,
      widgetNotFound: () => undefined,
    });
  } catch {
    // no widget on the home screen, or not Android: nothing to do
  }
}
