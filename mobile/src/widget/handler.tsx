/** Android widget task: render "My team" when the widget is added, resized or updated (every 30 minutes), and
 * when its clock is tapped (REFRESH). The widget is offered in three starting sizes in the widget picker (the
 * card, a one-row strip and a small square); all three are the same widget and can be resized into each other.
 * Each widget shows your team, or the team chosen for it with "Configure" (teams.ts). */
import { requestWidgetUpdate, type WidgetInfo, type WidgetTaskHandlerProps } from 'react-native-android-widget';

import { readJSON, writeJSON } from '@/lib/storage';
import type { FavouriteTeam } from '@/state/prefs';

import { loadWidgetState, type WidgetState } from './data';
import { WIDGET_NAMES } from './layout';
import { MyTeamWidget, type WidgetSize } from './MyTeamWidget';
import { teamFor, WIDGET_TEAMS_KEY, withTeam, type WidgetTeams } from './teams';

const isOurs = (name: string) => (WIDGET_NAMES as readonly string[]).includes(name);

/** The widget's size in dp, when Android reports one (it does once the widget is placed), and the phone's font size. */
export const sizeOf = (info: Pick<WidgetInfo, 'width' | 'height' | 'screenInfo'>): WidgetSize | null =>
  info.width > 0 && info.height > 0 ? { width: info.width, height: info.height, scale: info.screenInfo?.fontScale ?? 1 } : null;

export const readWidgetTeams = async () => (await readJSON<WidgetTeams>(WIDGET_TEAMS_KEY)) ?? {};

/** Set the team of one widget (null: follow your team) and redraw it. */
export async function setWidgetTeam(info: WidgetInfo, team: FavouriteTeam | null, render: (w: React.JSX.Element) => void) {
  const teams = withTeam(await readWidgetTeams(), info.widgetId, team);
  await writeJSON(WIDGET_TEAMS_KEY, teams);
  const prefs = await readJSON<any>('prefs:v2');
  render(<MyTeamWidget s={await loadWidgetState(prefs, new Date(), teamFor(teams, info.widgetId, prefs?.favoriteTeam))} size={sizeOf(info)} />);
}

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  if (!isOurs(props.widgetInfo.widgetName)) return;
  if (props.widgetAction === 'WIDGET_DELETED') {
    await writeJSON(WIDGET_TEAMS_KEY, withTeam(await readWidgetTeams(), props.widgetInfo.widgetId, null));
    return;
  }
  // a tap on the match opens it (OPEN_URI, handled by Android); only the refresh button comes here to redraw
  if (props.widgetAction === 'WIDGET_CLICK' && props.clickAction !== 'REFRESH') return;
  const prefs = await readJSON<any>('prefs:v2');
  const team = teamFor(await readWidgetTeams(), props.widgetInfo.widgetId, prefs?.favoriteTeam);
  props.renderWidget(<MyTeamWidget s={await loadWidgetState(prefs, new Date(), team)} size={sizeOf(props.widgetInfo)} />);
}

/** Refresh every widget from inside the app (on launch, when the team changes, and during live tracking). Widgets
 * showing the same team share one download. */
export async function updateMyTeamWidget() {
  try {
    const prefs = await readJSON<any>('prefs:v2');
    const teams = await readWidgetTeams();
    const loads = new Map<string, Promise<WidgetState>>();
    const stateFor = (team: FavouriteTeam | null) => {
      const key = team?.id ?? '';
      if (!loads.has(key)) loads.set(key, loadWidgetState(prefs, new Date(), team));
      return loads.get(key)!;
    };
    for (const widgetName of WIDGET_NAMES) {
      await requestWidgetUpdate({
        widgetName,
        renderWidget: async (info) => <MyTeamWidget s={await stateFor(teamFor(teams, info.widgetId, prefs?.favoriteTeam))} size={sizeOf(info)} />,
        widgetNotFound: () => undefined,
      }).catch(() => undefined);
    }
  } catch {
    // no widget on the home screen, or not Android: nothing to do
  }
}
