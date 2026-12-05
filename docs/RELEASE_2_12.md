# MK Sports 2.12: Survivor, and goals that add up

2.12 adds Survivor, a free weekly game against the AI, and makes the match page's goals outlook agree with the call
and the over/under figure beside it.

## Survivor

Each week (Monday to Sunday), pick one football team to win. A win and you survive to the next week. A draw, a defeat
or a week with no pick ends your run. You can't pick the same team twice in a run.

- **Where:** the Survivor strip on Home (when no competition filter is on) and in My game.
- **The picker** lists this week's matches from every competition with predictions, grouped by day, with each team's
  chance of winning from the model. Teams already used in your run are greyed out with the week you used them.
- **Changing your mind:** you can change or remove the week's team until its match kicks off.
- **Called off:** a match that is postponed, cancelled or moved to another week doesn't count. Pick again if there's
  time; if not, you survive that week.
- **The AI plays too.** When you make a week's pick, the AI makes its own from the same week's matches that haven't
  kicked off: the team the model rates most likely to win among those it hasn't used. Whoever lasts longer wins the
  run. The AI only knows the model's numbers, so it can be beaten: it uses up the strongest teams early.
- **Badges:** Survivor (3 weeks), Last One Standing (10 weeks) and Outlasted the AI.
- **Friends:** private-league tables show each member's run (🛡️ and the weeks survived), and the matchweek awards
  add "Last one standing" for the longest run going on (from 2 weeks). Link tables carry it in the share link; live
  leagues carry it once the server update is deployed. Older versions of the app ignore it and keep working.
- **Reminder:** with alerts on, a run that's still in without this week's team gets one reminder: Friday 16:00 UTC,
  or the next weekend morning (09:00 UTC) if that has passed.
- **No points:** Survivor has its own record (best run, runs, runs won against the AI) and doesn't change levels.
- **Backups** include Survivor.

## Goals outlook: the scores now agree with the over/under

The match page's goals outlook showed the most likely scores from the expected goals alone, while the over/under 2.5
figure next to them came from the separate goals model, and the call from the full blend. The three could disagree:
Napoli v Lecce on 5 December 2026 showed "Over 2.5 goals 51%" beside four likely scores of two goals or fewer. On its
own, the score grid put over 2.5 at 42%.

**Now** the score grid is rescaled until its home/draw/away and over/under chances equal the published ones, changing
it as little as possible. For Napoli v Lecce the likeliest scores become 1–0 13%, 2–0 12%, 3–0 11%, 2–1 10% and 0–0 9%.

**Measured before adopting it,** on the Step 13 replay of two past seasons (chosen on 2024-25, checked on the 5,779
matches of 2025-26):

| Score grid | Exact-score log loss | Top score right | Actual score in the top five |
|---|---|---|---|
| Expected goals only (before) | 2.924 | 12.4% | 50.0% |
| Matched to the over/under only | 2.908 | 12.5% | 50.5% |
| Matched to the over/under and the call (now) | 2.881 | 12.7% | 51.4% |

**What doesn't change:** low scores are still each the likeliest, even when over 2.5 is about 50%, because three or
more goals are spread over many different scores. On average 1.45 of the five likeliest scores have three or more
goals, before and after. So the card adds a **total goals** row (the chance of 0, 1, 2, 3, 4 and 5+ goals), which shows
the in-between: for Napoli v Lecce, 2 goals 23% and 3 goals 25%.

The over/under tile now shows whichever side is likelier ("Under 2.5 goals 58%" rather than "Over 2.5 goals 42%"), and
the note under the card gives the over/under call's backtest hit rate from the published track record (57% at release).

Matches without a published prediction (other sports, and leagues outside the model) keep the plain grid from the
expected goals.

Code: `mobile/src/engine/scorelines.ts` (`matchGrid`, with tests); the experiment is
`pipeline/mkmodel/scoreline_experiment.py`, results in `audit/results/scoreline_experiment.json`.

## Server

A database migration (`supabase/migrations/20261205100000_survivor_cards.sql`) adds the Survivor run to live-league
score cards. It is applied by the supabase-deploy workflow on push. Older apps send no Survivor fields and store 0.

## Also

- The built-in predictions snapshot is from 4 December 2026, 22:50 UTC.
- The browser test double of the data sources (`mobile/scripts/fake-sources-server.ts`) no longer stops on a request
  without a source host.

Free to play: no money, no prizes. Predictions are for information and entertainment only, not betting advice.
