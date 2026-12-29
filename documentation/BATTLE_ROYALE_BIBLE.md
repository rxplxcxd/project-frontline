# Battle Royale on Meridian Island

Fifty people, one plane, one island. The last one alive wins. This document says how it works, why, and what is not there yet. The rules live in `packages/game-core/src/royale.ts` and `loot.ts`
(tables), the picture in `apps/game-client/src/engine/world/royaleView.ts`, the player's side in `apps/game-client/src/game/royale.ts`. Everything that counts is decided by the simulation, nothing by the picture.

## 1. What it is to feel like
- **Quiet, then very loud.** On an island 3.4 km wide one hears a fight long before one sees it. Weapons, steps and engines keep their real distances.
- **What one carries is a story.** Everybody jumps with a pistol and two bandages. The rest lies where it belongs: a shotgun over a farm's door, plates in a barracks, pills in a resort.
- **Health does not come back by itself.** Bandage, first-aid kit, medical kit, drink, pills. Everything lost in a fight stays lost until somebody has a moment and the medicine for it.
- **No place is safe for long**, and the ring says so early enough: warned 20 s before, drawn on both maps, a line to the next circle, the distance by the compass.

## 2. A round
| Moment | At about | What happens |
|---|---|---|
| Aboard | 0:00 | Transport at 430 m and 295 km/h on a straight line over the island, another one each round. Everybody is in it. Seen from outside; the big map shows the line |
| Doors open | over the coast | Jump whenever one likes. Whoever does not is put out at the far coast |
| Fall | | 46 m/s flat, 68 m/s head down; steered by where one looks and leans |
| Canopy | | Opened by hand down to 24 m, by itself at 85 m. Forward steeper and faster, back brakes. Can be cut loose |
| Landing | 1:00 to 1:35 | On any ground, roofs and stairs too; into water is swimming. Nobody is hurt by it |
| Rings | from 0:35 | Seven, below |
| Supply crates | with some rings | Fall under a canopy, a pillar of smoke; an assault carrier, plates, the best weapons |
| End | 10 to 12 min | Result with place, reward by place, statistics |

| Ring | Waits s | Closes in s | Radius m | Outside costs a second |
|---|---|---|---|---|
| 1 | 105 | 170 | 980 | 0.5 |
| 2 | 80 | 105 | 540 | 1 |
| 3 | 70 | 65 | 280 | 2.5 |
| 4 | 55 | 45 | 140 | 5 |
| 5 | 40 | 35 | 60 | 8 |
| 6 | 25 | 30 | 20 | 12 |
| 7 | 15 | 25 | 0 | 18 |

Each next circle lies inside the last one and mostly on land. The wall is a curtain of light one sees through, more solid close to it.

## 3. What lies about
About 2,000 things at 1,000 places of the island's map data, drawn anew each round. A place decides three things: **what** (table by kind of place), **how many** and **how good** (tier 1 to 3).

| Kind | |
|---|---|
| Weapons | P9, VX-9, M-12, KV-7, SR-3, LR-50, with up to four parts on them, half a magazine to a full one, rounds beside them |
| Calibres | 9 mm (P9, VX-9), 5.56 (KV-7), 7.62 (SR-3, LR-50), 12 gauge (M-12). Rounds of the wrong calibre are of no use |
| Parts | sights, muzzles, barrels, grips, magazines, laser. Fit themselves when they are better than what is there; what does not fit goes into the bag |
| Carriers | none 25, light 50, field 75, assault 100 armour: how many plates hold |
| Packs | pockets 1, day pack 1.5, field pack 2, expedition pack 3 times as much |
| Medicine | bandage, first-aid kit, medical kit, energy drink, painkillers |
| Grenades | frag, smoke, flash |

Common, uncommon, rare, epic: grey, green, blue, violet, on the ground, in the prompt and in the bag. Rare things throw a thin beam of light; common ones do not. Whoever falls leaves everything in a circle round them.
**Nothing one owns outside the round comes in**, no weapon, no part, no perk: fair, and nobody pays for an advantage. Camos do.

## 4. Hands
| | Keys | Controller | Phone |
|---|---|---|---|
| Jump, open, cut loose | Space | A | button |
| Take | F | X | button; small things that fit come along by themselves |
| Bag | Tab | View | bag beside pause |
| Island map | M | D-pad up, held | map beside the bag |

What one looks straight at comes first, then what one has a use for. In the bag every press fits, uses or lays down; it works with keys and a controller alone.

## 5. The other forty-nine
Everybody chooses a place before the doors open: near the line or far from it, rich or quiet, by character, and away from places many have chosen. On the ground they look for a weapon first, then a second one,
a carrier, a pack, medicine; go upstairs only where a way leads up; fit parts, change to the better weapon, load, put plates in, heal in cover. In the ring's time they leave as early as they are careful.
They fight each other by the same rules as everybody, see no farther than the weather lets them and hear shots. Whoever has all they need rests at a place for a while and moves on.

Measured in whole rounds without a picture (2026-12-29, three seeds): 18 to 28 left at 2:30, winner after 10:30 to 11:40, 0.1 to 1.5 ms a step.

## 6. Reward
Experience by place: 10 for the fiftieth, 350 for the first, on top of what fights bring; the fixed credits of a match are scaled in the same way. Jumping and dying at once is worth next to nothing. The first
three stand on the podium. Nobody shoots their way back in: one life.

## 7. Settings
Day (*First Light*, overcast) and evening (*Fifty Tickets*, clear dusk). Night needs the torch for everybody first (V32).

## 8. Not there yet
- **Online.** The mode is offered against bots only. Fifty people need rooms on a server with that many; what that costs is V22, and nothing is booked without the owner. The menu does not offer it.
- No light machine gun exists in the game yet (P2, weapons). No vehicles to drive (P2).
- Parts on weapons lying on the ground are named, not seen.
- No teams of two or four.
- Falling costs no health anywhere in the game, so neither does a hard landing.
- The sounds of plane, wind and canopy are layered from CC0 recordings and measured; nobody has listened to them yet.
- No measurement on a real phone.
