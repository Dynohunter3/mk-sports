# MK Sports 2.13: a new look

2.13 is a visual release. Every main screen has been redesigned, in dark and light mode. The predictions, the game
rules and the data sources are the same as in 2.12.1.

## Everywhere

- **Backgrounds:** soft glows in the competition's colour, the brand green and violet, instead of a flat wash.
- **Section headers:** the icon on a coloured tile, the title in the display face, the action ("More", "Full table")
  as a pill.
- **Top bar:** one shared bar on every screen, with a round back or close button. Long titles shrink to fit one line.
- **Tab bar:** the active tab is a gradient pill.
- **Loading:** the match page, Predictions, My game and Survivor show placeholders shaped like the screen instead of
  a spinner.

## Home

- **My game, Leagues and Survivor** as three bright tiles: your points, your leagues, and your Survivor run (with a
  dot when this week's team is still needed).
- **AI predictions** as a violet banner with the model's record over the last 30 days.
- **Live and strongest-call strips:** small scoreboards in the two teams' colours, with crests either side of the
  score. During a live football match, the bottom edge fills as the clock runs (half-time is halfway; extra time is
  counted out of 120 minutes).

## Scores and match cards

- A calendar strip: weekday over the date, today marked.
- Match cards show each team's colour along its half of the top edge, and the state as a pill: a red LIVE pill with
  the minute, FT, or the day.

## Predictions

- Each match is a face-off of home, draw and away with each chance large, and the model's pick in its team's colour.

## Match page

- **Live progress line:** under the score of a live football match, a line from kick-off to 90' with half-time
  marked, filled to the current minute.
- **AI prediction card:** a violet header with the predicted result and score, the call's strength, and after full
  time a "Called it" or "Missed" mark. The probability bar and the explanation follow below.

## Team hub

- The header in the team's colours shows three figures: table position, points (the win-loss record in basketball)
  and rating (the published model's rating where the league has one, else Elo), with the form beside a label.

## News

- The newest story with a picture is shown large as the top story, with the competition and the time.
- The other rows show a thumbnail, the competition in its colour and how long ago it was published.

## Tables

- Qualification and relegation places (Champions League, Europa League, Conference League, promotion, play-offs,
  relegation; NBA play-off and play-in lines) colour the position number, instead of a thin bar beside it. The legend
  under the table uses the same colours. The places themselves are worked out as before.

## My game and Profile

- **Badges** are medals: a gold disc when earned, a dashed outline with a lock when still to win.
- **You vs the AI** is a face-off of two tiles, your number of correct results against the AI's on the same matches
  ("right of 5"), with a crown on whoever is ahead.
- **Stat tiles** (streak, correct, exact scores) have a coloured top edge.

## Survivor

- Your run week by week: your team above the AI's for each week, marked won, lost, to play or called off. Long runs
  show the latest weeks and count the rest.

## How it was checked

- The app's 186 tests pass, with the type check and lint clean.
- Every redesigned screen was checked in a browser, in dark and light mode, on the project's test double of the data
  sources (no outside requests), including earned badges and settled picks seeded into the app's own storage.

Free to play: no money, no prizes. Predictions are for information and entertainment only, not betting advice.
