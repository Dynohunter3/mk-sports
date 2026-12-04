# MK Sports 2.10: profile pictures, shirts and a roomier match page

2.10 is about how the app looks and feels: your own profile picture, every player shown the same way, more space on
the match page, and a Quick Picks game that no longer changes cards under your finger. The iPhone web app has had
all of it since 4 December 2026.

## Your profile picture

- **Adding one:** tap your avatar on the Profile screen (or **Add a photo** in the profile editor) and choose a
  photo. **Change photo** and **Remove** are in the same place.
- **Where it shows:** your profile and the Home screen header.
- **What's kept:** a 256 by 256 pixel square from the middle of the photo (or the part you crop on Android), saved
  as a small JPEG in your game profile on this phone. It's included in the backups you make.
- **Never uploaded:** league tables, live or shared by link, show your emoji avatar to friends, as before.
- **Permissions:** none added. Android's own photo picker gives the app only the photo you choose. The camera and
  microphone permissions are blocked, as is storage access.

## Players as shirts

Only some players had a photo, so line-ups and squads mixed photos with plain shirts and looked unfinished. Every
player is now a shirt in their team's colours, with the shirt number where it's known:

- line-ups (the pitch and the substitutes);
- team squads;
- leader lists;
- player pages.

The player photo credits page is no longer linked from Settings, since no photos are shown. The pipeline still
builds the photo index, because it links players to Wikidata for the facts on player pages.

## The match page

- **Overview in separate cards:** the prediction, **The calls**, **Key factors** and **Sources**, with more space
  between and inside them.
- **Plain words:** each call shows what its number means, for example how often calls like it were right in
  backtests.
- **Key factors** use the two teams' colours, with a legend.
- **Tab bar:** once you scroll down, the Overview (Preview before kick-off), Lineups and other tabs stay at the top below the status bar,
  instead of sliding under it.

## Quick Picks

The match list first loads from the copy saved on the phone and then from the internet, and matches lock as they
kick off. Each of those updates used to rebuild the stack of cards, so the card on screen could change mid-swipe,
a swipe could count for a different match, or a new set appeared before you finished.

- **Cards keep their place:** the stack is dealt once, by match, and a refresh only removes cards that kicked off
  or were picked elsewhere, and adds new matches at the back.
- **A swipe counts for the card you swiped.** A second swipe during the animation is ignored.
- **Undo** brings that card back to the top.
- **Progress:** "3 of 25" under the title. At the end, **Deal more matches** adds more cards if there are any.
- **Offline:** "Can't load matches" with a **Try again** button, instead of an empty screen.

## Smaller fixes

- The Private leagues buttons (Save, Create, Join) and the search boxes fit narrow phones.
- Long calls and team names in Predictions, Accuracy and on match cards wrap onto a second line instead of being
  cut off.
- In the web app, the opening animation and a decorative circle no longer make pages slightly wider than the
  screen.

Free to play: no money, no prizes. Predictions are for information and entertainment only, not betting advice.
