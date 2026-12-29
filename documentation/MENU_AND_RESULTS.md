# Main menu and match results

Directive of 2026-12-23 ("Cinematic 3D main menu, match results, rewards"). Part 1 is the audit it asked
for, part 2 describes the results as they are since 0.9.5, part 3 the menu hall of 0.10. Status
of every single requirement: [PROJECT_REQUIREMENTS_AUDIT.md](PROJECT_REQUIREMENTS_AUDIT.md), stage M.

## 1. Audit

Read in the code and reproduced in the running game (0.9.4). "Fixed" means 0.9.5, with the test that proves it
(`R` = `tests/browser/results.mjs`, `U` = `tests/unit/results.test.ts`, `MP` = `tests/multiplayer/two-clients.ts`), or 0.10.0 where the
hall is named (`M` = `tests/browser/menu.mjs`).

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
| 16 | No arrow keys or controller in menus and results | – | results: fixed, R. Menu: fixed with the hall, M |
| 17 | The start page of the menu shows everything at once, seven tabs | grown | fixed with the hall: six signs, M |
| 18 | Charms can be bought but it is unclear whether they can be seen anywhere | nothing draws them | charms are not offered any more until they hang on the weapon; what was bought is kept |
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
  The last ten are kept on the device and can be read again under Profile → Matches.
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
| `tall` | narrow windows on a computer | player on top, page below, buttons at the thumb |

A phone held upright shows only the card "Turn your phone sideways" (0.18.0).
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

## 3. The menu hall (0.10)

One dark logistics hall. It is loaded once and stays; every category is a place in it and the camera travels
between them. What is on the walls, benches and shelves is CC0 or made by the project; the sources of every
model stand in `blender/hall/sources.json` and in the credits.

### Files
| Part | Where |
|---|---|
| The hall itself: structure, signs, what stands in it, light, export | `blender/hall/` (steps below) |
| Shipped | `apps/game-client/public/assets/hall/` (`half/`: for phones) |
| How it is drawn | `src/engine/hall/hall.ts`, `shaders.ts` |
| Camera, places, light on people and weapons | `src/game/hall/scene.ts`, `journey.ts` |
| Work bench, ready platform, planning table | `src/game/hall/bench.ts`, `ready.ts`, `briefing.ts` |
| Pages | `src/ui/menu/*.ts`, `menu.css` |

### Places
| Place | In the hall | What it does |
|---|---|---|
| Home | under the crane: logo on the bridge, six signs on the load beam | leads to the six others and does nothing else |
| Play | planning table and big screen: the plan of the chosen map lies on the table, a photo of it hangs behind | the match as it stands in cards: mode (in groups), map with its setting, opponents; each opens its choice over the whole width. Against bots the setting (day, night, weather) can be chosen, always with a picture (`tools/look/photos.mjs --settings`); online it is the one of the week. Only what can be played is listed; Battle Royale is announced as being built and cannot be chosen |
| Operators | ready platform in front of the gear racks | nine sides with three people each, their portraits, four stances, turning, coming closer up to the face; the same figure and movements as in a match |
| Weapons | work bench | six weapons, attachments by slot with lines to the place on the weapon, camos, field kits. The weapon is put together by the same function as the one in the player's hands (`engine/assemble.ts`), so what is seen is what is carried. Pointing at a part or a camo tries it on, pressing keeps it |
| Shop | counter in front of the high racks | camos, cards, titles; owned, affordable, too expensive and "earned, not sold" look and read differently; a purchase is confirmed first |
| Profile | lockers and the desk of the unit | overview, challenges, progress, medals, past matches with their full reward list |
| Settings | control room above the hall | everything the old menu had, plus credits |

### Camera (`journey.ts`)
- `Flight.between(places, from, to)`: a curve through both ends and one way point, travelled with one speed curve
  (1.2 to 3 s by distance; the controls appear after about half of it). The direction of view turns the short way and never faster than the way allows.
- A change of mind on the way (`divert`): the old flight slows down on its own curve within 0.9 s while the new one
  begins, and the two add up; there is no jump in place, direction or speed. All 42 journeys and 3,528 broken-off ones were checked against the geometry of the hall
  (`blender/hall/journeys.py`, `tools/look/flights.ts`): none comes closer than 38 cm to anything.
- At rest it hovers by a few centimetres and leans a little towards the pointer. Reduced motion: neither, and
  journeys become a short way through the dark.
- What a place is about is moved into the part of the picture that the panels leave free, by shifting the lens. The camera itself
  does not turn for that, so walls stay upright.

### Signs in the hall, controls on the glass
The six signs are models. An HTML button lies exactly over each of them (a perspective matrix from its four corners in the
picture), without a face of its own: it gives focus, a name for screen readers and a target for the finger, while the
hall shows the state by turning up the lamp of the sign. Panels are flat and lie on the glass: text stays sharp and large
enough on a phone. In narrow windows there is no room for six signs side by side: there the entries are plates under the logo.

### Layouts
| Fit | When | What |
|---|---|---|
| `wide` | desktop, large tablets | list on the left, the thing itself in the middle, details on the right |
| `low` | phones held sideways | the thing on the left, one panel on the right |
| `tall` | narrow windows on a computer | the thing above, one panel below |

Sizes come from the measured window and its safe areas (`core/viewport.ts`). Targets are at least 44 px high on touch screens.

### Input
Mouse, keys, controller and finger work everywhere (`ui/focusNav.ts`): directions, choose, back, next and
previous place (Q/E, LB/RB). Weapon and operator turn by dragging, with one finger, with the right stick or with
A and D (W and S tilt the weapon); wheel, pinch, triggers or + and − come closer; double click, double tap, R3 or R put them
back. The first three times a line says so, in the words of the device that is used.

### Light
Baked with Cycles in two layers, evening sky and lamps, so that the lamps can be switched on row by row when
the game opens. Structure has light maps, models light at their corners, the air a grid of probes: from it come the haze, the dust
in the light, and the light on weapon and operator. `blender/hall/levels.py` prints how bright every thing really is; lamps
are set by those numbers.

### Camos
One picture per pattern (`tools/materials/camos.py`), laid over receivers, stocks, handguards and magazines from the side, from
above and from the front (`engine/paint.ts`), so it runs on over every part without an unwrapped picture. Barrels,
bolts, rubber and optics stay as they are, and worn edges show the metal below. Every weapon material carries the code from the start;
a camo only changes numbers and a picture, so no shader is built when one is put on. The shop, the list of
camos and the rewards show the same picture; on the counter of the shop lies the own weapon, with all that is mounted on it, in the one that is
looked at. Other players do not see it yet: the server does not pass it on.

### Making the hall anew
`blender/hall/`, with the work directory of your choice:
`slim.mjs` (models out of the asset cache) → `bake.py light0|light1|pano` → `export.py` → `pack.mjs` → `node tools/visual-manifest.mjs`.
What stands where: `props.py`; walls, roof, signs, crane: `structure.py`; views: `views.json`; own models: `own.py`. Views, colours and
small moves need no new light, everything else does (about 11 minutes on four cores with 40 samples).
Pictures: `node tools/look/menu.mjs` (the real menu, step by step), `node tools/look/hall.mjs` (the hall alone, also single parts of its
light), `node tools/look/photos.mjs` (the photos of the maps).

### Costs
| | PC | phone |
|---|---|---|
| Files | 10.3 MB | 6.9 MB |
| Triangles of the hall | 490,000 close, 422,000 far | 338,000 close, 169,000 far |
| Drawn in one go | 26 meshes | 26 meshes |

A place that is reached is drawn every second frame on a phone. A phone gives the hall back before a match
and loads it again behind a card afterwards; a PC keeps it. Frame rates on real devices: not measured.

### Tests
`npm run test:menu` (139 checks, about 25 minutes in the software renderer; `--only=mouse,ways,guns,people,shop,profile,settings,keys,pad,phone,play`):
every place with the mouse, journeys frame by frame with a clock of their own, attachments and camos on every weapon, buying,
all settings, keyboard and controller without a mouse, four phone and tablet formats with safe areas (nothing cut off, every target
large enough), a match and back. `tests/unit/journey.test.ts`: speed, turning and change of mind of every journey.
