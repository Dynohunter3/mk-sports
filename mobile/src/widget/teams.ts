/**
 * Which team each "My team" widget shows. A widget follows your team (the favourite in the app) unless it was set to
 * another team with "Configure" (hold the widget on the home screen). Stored by Android's widget id, on this phone
 * only: widget ids mean nothing on another phone, so this isn't part of a backup.
 */
import type { FavouriteTeam } from '@/state/prefs';

export const WIDGET_TEAMS_KEY = 'widget:teams:v1';
export type WidgetTeams = Record<string, FavouriteTeam>;

/** The team a widget shows: its own, else your team, else none. */
export function teamFor(teams: WidgetTeams | null | undefined, widgetId: number, fav: FavouriteTeam | null | undefined): FavouriteTeam | null {
  return teams?.[String(widgetId)] ?? fav ?? null;
}

/** Set a widget's team; null: follow your team again (and forget a removed widget). */
export function withTeam(teams: WidgetTeams | null | undefined, widgetId: number, team: FavouriteTeam | null): WidgetTeams {
  const next = { ...(teams ?? {}) };
  if (team) next[String(widgetId)] = team;
  else delete next[String(widgetId)];
  return next;
}
