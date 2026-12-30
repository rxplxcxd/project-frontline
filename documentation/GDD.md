# Game Design Document — FRONTLINE

Status markers: ✅ implemented · 🟡 partial · ⬜ planned.

## 1. Core loop
Menu (operation of the week, mode, difficulty) → deploy → fight / die / respawn (3 s) →
match end → **end screen payout** (XP bar animating through level-ups, mastery, challenges,
credits, medals, "next goal") → play again (one click, focused) or tweak loadout.

## 2. Movement ✅ (`packages/game-core/src/movement.ts`)
| Action | Value | Notes |
|---|---|---|
| Walk / Sprint / Crouch | 5.3 / 7.7 / 2.9 m/s | ADS ×0.62; weapon `moveSpeedMult` applies |
| Jump | 7 m/s, gravity 21 | air control 2.2 |
| Slide | boost 9.8, 0.85 s, cooldown 0.55 s | needs ≥ 6 m/s; slide kills give a medal |
| Mantle / vault | auto on ledges ≤ ~2 m while moving forward | server-validated, bots use nav links |
| Step height | 0.55 m | stairs and kerbs without jumping |
| Slippery decks | wet steel flag reduces friction | storm variant feel |

## 3. Combat ✅ (see WEAPON_AND_COMBAT_BIBLE.md)
Hitscan with per-weapon spread, first-shot accuracy, recoil patterns + recovery, damage
falloff, head/leg multipliers, wall penetration by material, lag-compensated hit detection
(server rewinds ≤ 400 ms). Feedback: hit marker, kill marker, directional damage, chromatic
flash, kill feed, medal popups, killer health on death screen.

## 4. Perspective ✅
FPP default, TPP (over-the-shoulder, camera collision) selectable in settings. Fairness:
the TPP camera can see around corners, so the simulation fires from the **eye**, not the camera,
and online servers may restrict perspective per mode (`ModeDef.perspective`, currently `any`).

## 5. Modes
| Mode | State | Score limit / time |
|---|---|---|
| Team Deathmatch | ✅ | 50 / 10 min |
| Free for All (podium) | ✅ | 25 / 10 min |
| Bot Training (no limits) | ✅ | — |
| Kill Confirmed (tags) | ✅ | 40 / 10 min |
| Domination (A/B/C) | ✅ | 150 / 12 min |
| Private matches | 🟡 | own server URL in the Online dialog; no invite codes yet |
| Search and Destroy (one life a round) | ✅ | first to 4 rounds; sides change after 3 |
| King of the Hill (one zone that moves) | ✅ | 150 / 10 min |
| Capture the Flag | ✅ | 3 flags / 12 min |

### Search and Destroy (`rounds.ts`)
| | |
|---|---|
| Sides | five against five; the attackers set a charge at A or B, the defenders keep them from it |
| A round | 8 s to get ready (nobody leaves their place, nobody can be hurt), 1:45 to play, 6 s until the next one |
| The charge | one attacker carries it, visible on their back; everybody's turn comes. Whoever falls loses it, any attacker picks it up |
| Setting it | 4 s with both hands at a site, taking it apart 7 s; letting go or being hit out of it starts anew. It goes off after 40 s and beeps ever faster |
| Won by | attackers: explosion, or nobody of the others left before it is set; defenders: taken apart, time over, or nobody left before it is set |
| Out | until the next round, looking over the shoulder of one's own people; fire or "Next" for the next one |
| Knowing | the defenders learn who carries the charge and who works on it only when one of them sees it; the server sends it accordingly |
| Online | whoever comes in later plays from the next round on; people are shared out between the sides, bots fill up |
| Bots | attackers gather out of sight, go in together or as soon as they are more, two of them a little later; defenders share the sites, watch the way the others come, and help where it starts |

Bots against bots on the skill "Regular" (more than 170 rounds): the attackers win 64 % on Blackwater and 53 % on Dead Freight; the charge is set in about every fourth round.

### King of the Hill (`hill.ts`)
| | |
|---|---|
| The hill | one zone at a time, four on each map, always in the same order; it stays 60 s and the next one is named beforehand. The first opens 10 s after the start |
| Counting | a point a second for the side that is in it alone; more people in it are no faster; both sides in it count for nobody |
| Coming back | 4 s after falling, on one's own side |
| Experience | for taking a hill once per hill, for every 5 s in it, and for whoever stops somebody who holds it |

### Capture the Flag (`flags.ts`)
| | |
|---|---|
| Taking | touching theirs is enough; it is carried on the back, for everybody to see, and whoever takes it can be hurt at once |
| Counting | bringing it to one's own, and only while one's own is at home |
| Falling | it lies where its carrier fell. One of theirs goes on with it, one of its own sends it home by a touch, and after 25 s it goes home by itself |
| Knowing | where a carrier is, only those know who see them. If both flags are away for 45 s, both carriers are shown to everybody |
| Coming back | 5 s after falling, always on one's own side |
| Bots | one stays with the flag, two when the side leads; the others go for theirs, with the carrier, or after whoever has the own one |

Bots against bots on "Regular": King of the Hill 1,543 to 1,551 points over 12 matches on both maps, first to 150 after five to seven minutes;
Capture the Flag 30 to 27 flags over 14 matches on Blackwater, 20 to 16 over ten longer ones on Dead Freight.

### Prop Hunt (`hunt.ts`, `hider.ts`)
Twelve people, four rounds, sides change after each: 25 s to hide, 150 s to hunt. Rules, numbers and what is left: [PROP_HUNT_GDD.md](PROP_HUNT_GDD.md).

## 6. Bots ✅ (`bots.ts`, `nav.ts`)
Five difficulties — Recruit, Regular, Veteran, Elite, Specialist — differ in reaction time
(0.70 → 0.19 s), aim speed and error, FOV (95° → 130°), hearing radius, headshot bias, burst
discipline, strafing, cover use, teamwork and aggression. Five natures (steady, bold, careful, sly, loyal) make people of the same skill act
differently. Hit, hurt or empty they get behind something, load or bandage there and look out again; of several who know the same enemy one keeps
them in place, one goes round left, one right. Eyes follow with a delay: whoever turns on their heel is lost for a moment. Nobody shoots through a mate. Bots perceive only via line of sight
inside their FOV, gunfire/footstep hearing and teammates' callouts; **no wallhacks**. They
navigate a generated nav grid with jump/drop/mantle links, take cover, retreat when hurt,
and play objectives (tags, capture points). Mixed difficulty spreads ±1 level across a lobby.

## 7. Progression ✅ (`progression.ts`; local profile v2)
- **Account level** 1–100 (XP curve 1,052 → 14,174 per level at 50). Unlocks weapons
  (M-12 at 3, LR-50 at 5, SR-3 at 8) and cosmetics (cards at 10/30, title at 50).
- **Weapon mastery** 1–20 per weapon: attachments unlock at mastery 2–14, camos at 3/6/10/14/20.
- **Faction reputation** for the faction you fought as; looks I–III per faction.
- **Challenges**: daily, weekly, operation and career sets, auto-refreshing.
- **Credits** from every match; spent in the shop on camos, cards and titles.
- **Medals**: 27 (first blood, multi-kills, streaks, longshot, payback, avenger, comeback,
  survivor, airborne, slide, bounty, wallbang, collateral, objective medals, "second wind").
- **Bounty**: a 5-streak marks you; ending it pays the hunter.
Online progression is currently applied to the local profile (see SECURITY.md §4).

## 8. Fun-under-failure design
- Respawn in 1.5–3.5 s; spawn protection that ends when you fire.
- Death screen: killer, weapon, distance, their remaining health, your life stats, a rotating
  tip — no long kill-cams.
- "Second wind": after a tough life (several deaths without a kill) the next kill pays double.
- Comeback / payback / avenger medals turn frustration into a goal.
- The results always show what was good, every reward and the nearest next unlock, even on a 0-kill loss; the second
  and third place without teams are a podium, not a defeat (see MENU_AND_RESULTS.md).

## 9. Factions & operations ✅ (see FACTIONS_AND_OPERATIONS_BIBLE.md)
Nine fictional factions; six operations pair two of them on a map+weather variant with a
briefing. The scenario director rotates the featured operation weekly (`weekSeed`).

## 10. UI/UX ✅
Main menu as one logistics hall the camera travels through (Play, Operators, Weapons, Shop, Profile, Settings;
MENU_AND_RESULTS.md); HUD (score bar, minimap with zone names, health, ammo, kill feed, medal toasts,
hit markers, net stats online); pause and death screens, results; first-run welcome with callsign.
Touch controls (stick + buttons, size slider) on touch devices. Accessibility: colour-blind
team colours, reduced motion, camera shake slider, HUD scale, crosshair colour, toggle ADS/crouch.

## 11. Destruction 🟡
- Tier 1 ✅: physics-reactive props (barrels, crates, bottles, chairs…) knocked by bullets and
  explosions-free impulses (client-side, cosmetic, quality ≥ Low).
- Tier 2 ⬜: breakable glass/panels with server-synced state.
- Tier 3 ⬜: scripted structural events per operation.

## 12. Audio ✅
3D positional sound: recorded clips for the weapons (near, far, suppressed, what the hands do), the world, one's own body and gear; still
synthesized until K12 and K13: footsteps by surface, beds of the maps, music (impacts are recorded), weather beds per variant, faction music motifs, radio barks.
