# Main menu and match results

Directive of 2026-12-23 ("Cinematic 3D main menu, match results, rewards"). Part 1 is the audit it asked
for, part 2 describes the results as they are since 0.9.5, part 3 the menu hall that comes next. Status
of every single requirement: [PROJECT_REQUIREMENTS_AUDIT.md](PROJECT_REQUIREMENTS_AUDIT.md), stage M.

## 1. Audit

Read in the code and reproduced in the running game (0.9.4). "Fixed" means 0.9.5, with the test that proves it
(`R` = `tests/browser/results.mjs`, `U` = `tests/unit/results.test.ts`, `MP` = `tests/multiplayer/two-clients.ts`).

| # | Finding | Cause | State |
|---|---|---|---|
| 1 | Rewards at the end of the list were heard but never seen | the list was cut off at the panel's edge, without a scroll bar, a hint or any movement | fixed, R (each line measured frame by frame on 15 screens) |
| 2 | More than 12 medals or 4 challenges were dropped without a word | fixed row counts | fixed, R |
| 3 | Medals showed fewer points than they gave | the mode's multiplier was missing in the display | fixed, U |
| 4 | "Match finished" and the bonus for winning were hidden in "Combat" | points had no source | fixed: every point has one, U |
| 5 | Places two and three without teams got the bonus for the podium and read "Defeat" | the screen only knew the first place | fixed: outcome `podium`, U |
| 6 | The sum of the credits contained some that were listed again below | levels and challenges counted twice in the display | fixed: the lines add up to the sum, U |
| 7 | "Next weapon" mixed two levels, the bar at the highest level was undefined | text put together in the screen | fixed: `nextGoals`, U |
| 8 | A reputation level promised an insignia that does not exist | invented text | fixed |
| 9 | Points from training were shown but never saved | training had no end | fixed: "End training" books, U |
| 10 | A page that went away in the first seconds after a match lost everything | booked only when the results opened | fixed: booked before anything is shown, R |
| 11 | Nothing kept a match from being booked twice | no name for a match | fixed: every match has an id, the profile keeps the last 40, U, R, MP |
| 12 | The duration was the time of day, pauses included | – | fixed: seconds played |
| 13 | "Win 1 matches" | – | fixed |
| 14 | A finished challenge was listed twice | – | fixed |
| 15 | No player, no moment of victory, victory and defeat looked the same | – | fixed, R |
| 16 | No arrow keys or controller in menus and results | – | results: fixed, R. Menu: with the hall |
| 17 | The start page of the menu shows everything at once, seven tabs | grown | open, with the hall |
| 18 | Charms can be bought but it is unclear whether they can be seen anywhere | – | open, with the shop |
| 19 | The medal "Second Wind" was given but never shown | missing event | fixed |
| 20 | Online, hits counted twice for the accuracy | counted by both the prediction and the server | fixed: the server's account is shown, MP |
| 21 | The bonuses at the end changed the score and with it the order after the end | bonus booked as score | fixed: the result stands with the last second, U |
| 22 | Points of the end went to the weapon in the hand | – | fixed: only points from fighting train a weapon, U |
| 23 | Whoever lost the line right at the end lost the result | sent once | fixed: sent again when the player is back, MP |
| 24 | Whoever was thrown out of a match lost everything | nothing booked | fixed: "Match interrupted", credits by the minute, U |
| 25 | Figures held weapons with the wrist on the grip and open hands | – | fixed (`CHARACTER_ANIMATION_PIPELINE.md`) |

## 2. Results

### From the last second to the next match

```
Match ends ─► result fixed (Match.result) ─► booked (applyMatch) ─► report kept ─► moment ─► results ─► play again
   offline: at once                               │                                (3 s,      │            └► main menu
   online: `result` message of the server,        └ page gone, crash, dead line:   skippable) └ rewards line by line
           again after reconnecting                 it is on the books already
```

- **Who says what was earned.** `PlayerStats` in the simulation keeps every point with its source (`xpBy`: combat, medals,
  finish, win) and every weapon's share. Offline this device runs the simulation, online the server does and
  sends its account; the client's own counting is not used then.
- **`applyMatch(profile, result)`** (`game-core/src/progression.ts`) is the only place that changes a profile after
  a match. It returns the report, or `null` if this match is on the books already.
- **`Reward[]` is a ledger**: every line has what it alone adds. The sums of the screen are the sums of the lines,
  and those are what the profile gained. The order is `REWARD_ORDER`: match points, medals, challenges, credits,
  levels, weapon mastery, attachments, weapons, camos, cosmetics, reputation. `weight` 0 to 3 says how much of an
  entrance a line gets; only weapons, tenth levels and legendary camos get the big one.
- **`MatchReport`** (`ui/results/report.ts`) is plain data: the ranking, the account, the ledger, what comes next.
  The last ten are kept on the device and can be read again under Career → Recent matches.
- `highlights()` finds what was good: best of the match or team, personal records, most kills, damage, objectives,
  assists. True things only; a lost match has them too.

### The reward list (`ui/results/rewards.ts`)
- One line after the other, 0.34 to 1.6 s by weight, never more than 9 s for all of them.
- The list follows the newest line. Wheel, finger, arrow keys or stick take it over; the bar below then says how
  many lines wait above and below. Scrolling down to the end lets it follow again.
- A line makes its sound only while it can be seen.
- "Show all" (click, Enter, A) puts everything on the table. Reduced motion: everything is there from the start.
- Level bar, points and credits count along with the lines; the player's plate shows the same level as the bar.
- What is new can be equipped from its line.

### Moment (`moment.ts`) and outcomes
Victory: light, orange slash, the picture opens, brass; the player stands with the two best of the squad.
Defeat: the picture loses its colour, steel instead of orange, low strings; the player stands alone, and what was good is
shown just the same. Draw, training and an interrupted match have quieter versions. Skippable after 0.8 s, so that a
finger still on the trigger does not end it.

### Layout
| Fit | When | What |
|---|---|---|
| `wide` | wide windows | player on the left, page in the middle, rewards always on the right |
| `half` | phones held sideways, tablets | player on the left, one page on the right, rewards first |
| `tall` | upright | player on top, page below, buttons at the thumb |

"Main menu" and "Play again" are always on the screen. Sizes, safe areas and scale come from the measured size
(`core/viewport.ts`). The camera is told where the player has room (`Stand`), so nobody stands behind a panel.

### Keys, controller, finger (`ui/focusNav.ts`)
Screens put themselves on a stack; the uppermost gets the arrows, Enter, Escape, Q and E, on a controller d-pad or left stick,
A, B, shoulder buttons, right stick for scrolling. The nearest control in the direction gets the focus; a list
scrolls to its end before the focus leaves it. Prompts and the focus frame follow the device used last. It is made for
the whole menu, not only for this screen.

### Not there, and why
- **Report a player:** there is nobody to report to without accounts and a hosted server.
- **Save the match:** happens by itself.
- "Play again" online joins the next match of the same server; if there is none, the game says so. Nothing is
  simulated.

### Costs
The screen draws the map that is loaded already, with one to three figures; no new model is loaded. The list adds
one element per reward and stops its loop when everything is shown. Frame rate on real devices: not measured.

### Tests
`npm run test:results` (91 checks): 15 screens from 375 × 667 to 2560 × 1080 with none to 59 rewards, victory, defeat, draw,
podium, training, interrupted; every line measured frame by frame; skipping, scrolling by hand, turning the phone, keyboard,
controller, finger; the moment; two victories and a defeat in the built game including a page that goes away right after
the end. `tests/unit/results.test.ts` (16): 120 random matches whose sums, levels and unlocks have to agree.
`npm run test:mp`: five checks for the end of an online match. Pictures without a match: `node tools/hud/lab.mjs`
with `scene=end` or `scene=moment` (options in `src/dev/hudLab.ts`).

## 3. The menu hall (next, 0.10)

One dark logistics hall that stays loaded; every category is a place in it, and the camera travels between them.

- **Camera.** Key places with position, look point and field of view per aspect ratio; between them splines with one speed
  curve, 1.2 to 1.8 s, interruptible, no cut and no turn on the spot. At rest a very small hover. Reduced motion:
  a short fade instead.
- **Navigation.** Home: logo and six entries (Play, Operators, Weapons, Shop, Profile, Settings). Play leads to groups of modes, only those that
  can be played, then to the map. Challenges, career and history belong to Profile.
- **Signs in the hall, controls on the glass.** Labels sit on real signs and panels, laid out by the browser with a perspective matrix: sharp,
  focusable, readable by screen readers. On phones the controls lie flat.
- **Assets.** CC0 only, checked by the same pipeline as everything else; light baked in Blender.
- **Budget.** One draw of the hall instead of a map behind the menu; about 40 MB of graphics memory on a phone.
