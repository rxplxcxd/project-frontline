# Weapon & Combat Bible

All numbers live in `packages/game-core/src/weapons.ts`; this document is generated from them
(TTK = time to kill a 100 HP target with body shots, all hits, no attachments).

## 1. Principles
- **Readable lethality.** Body-shot TTK 190–400 ms in each weapon's band; headshots shorten it.
- **Every class has a home.** SMG < 15 m, AR 15–50 m, DMR 35–80 m, sniper 40 m+,
  shotgun < 8 m, pistol as a fast swap.
- **Attachments are trade-offs, never strict upgrades**, and they unlock through weapon
  mastery — not money.
- **Fictional hardware.** Invented designations and nicknames; no real manufacturers.

## 2. Arsenal
| ID | Name | Class | Unlock | RPM | Dmg (max→min) | Range (m) | Head× | Mag/Res | Reload (tac/empty) | ADS | TTK 10 m | TTK 35 m |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| kv7 | KV-7 "Kestrel" | AR, auto | L1 | 720 | 27→20 | 24–52 | 1.45 | 30/120 | 1.95/2.45 s | 0.22 s | 250 ms | 333 ms |
| vx9 | VX-9 "Vesper" | SMG, auto | L1 | 900 | 24→15 | 12–30 | 1.35 | 32/160 | 1.65/2.05 s | 0.16 s | 267 ms | 400 ms |
| m12 | M-12 "Breaker" | Shotgun, pump | L3 | 72 | 17→6 ×9 pellets | 7–18 | 1.2 | 7/28 | 0.5 s per shell | 0.24 s | 1 shot | 833 ms |
| lr50 | LR-50 "Longreach" | Sniper, bolt | L5 | 48 | 115→95 | 40–120 | 1.6 | 5/25 | 2.6/3.1 s | 0.38 s | 1 shot | 1 shot |
| sr3 | SR-3 "Sentinel" | DMR, semi | L8 | 320 | 52→44 | 35–80 | 1.7 | 15/60 | 2.2/2.7 s | 0.30 s | 188 ms | 188 ms |
| p9 | P9 "Warden" | Pistol, semi | L1 | 450 | 30→18 | 10–30 | 1.5 | 14/70 | 1.35/1.6 s | 0.14 s | 400 ms | 667 ms |

Movement multipliers: VX-9 1.04, P9 1.07, KV-7 0.96, M-12 0.97, SR-3 0.93, LR-50 0.90.
Penetration factor (0–1, scaled by surface material): LR-50 0.9, SR-3 0.75, KV-7 0.55,
VX-9 0.35, P9 0.3, M-12 0.2.

### Blades and fists (0.40.0)

Rules `packages/game-core/src/weapons.ts` (`BLADES`, `FIST`, `strikeOf`), the blow in the picture `apps/game-client/src/engine/blow.ts`. A blade takes the second place, has mastery and camos, no attachments and no rounds.
A blow is judged by the server when it is struck (reach, cone, line of sight, side of the back), seen and heard when it lands.

| | Damage | From behind | Reach | Between blows | Pace | From level |
|---|---|---|---|---|---|---|
| Fists | 34 | 60 | 1.75 m | 0.42 s | x 1.14 | 1 |
| Tarpon field knife | 75 | 150 | 1.95 m | 0.55 s | x 1.12 | 1 |
| Gannet claw knife | 58 | 140 | 1.75 m | 0.40 s | x 1.13 | 6 |
| Sugarline machete | 100 | 150 | 2.35 m | 0.80 s | x 1.10 | 12 |

## 3. Damage model
- Linear falloff from `max` at `rangeStart` to `min` at `rangeEnd`, constant beyond.
- Hit zones: head sphere (× headMult), torso box (×1), leg box (× legMult 0.8–0.9), scaled to stance height.
- Penetration: a bullet goes through one thin surface. Metal takes 1.4 times as much out of it as wood and may be that much thinner, sand 1.6 times,
  concrete 1.8 times; the M-12 goes through nothing. A kill behind it awards *Through and Through*.
- A round of the SR-3 or LR-50 goes on through **one body** with 65 % of what it had; two kills with one round are a *Collateral*.
- Every weapon is fired against this table in a real match (`tests/unit/weapon-numbers.test.ts`): damage by distance and zone, shots and time to
  kill, rate, magazine, attachments.
- Fall damage: none (arcade movement pillar). Going overboard kills ("overboard" in the feed).

## 4. Accuracy & recoil
- Spread (radians) = base (hip or ADS, blended by ADS progress) + movement + airborne
  + per-shot bloom (capped), recovering over time. First shot uses `firstShot` multiplier.
- Recoil (`recoil.ts`): every shot throws the view up and to the side. Automatic weapons follow a path of their own that is the
  same in every burst, with a little scatter; the first shot jumps, then the shoulder takes the weight. Off the trigger about half
  of the climb comes back, never what the player has already pulled down.
- The shot goes where the sights on the screen point, in every movement and at every frame rate. How a weapon moves in the hands
  and how that is checked: [WEAPON_HANDLING.md](WEAPON_HANDLING.md).
- Crouching reduces recoil; ADS reduces it slightly (×0.85 vertical).

## 5. Attachments (unlock by weapon mastery)
| ID | Name | Slot | Mastery | Effect |
|---|---|---|---|---|
| reddot | Pinpoint Reflex | optic | 2 | ADS time ×0.95 (KV-7, VX-9, M-12, SR-3, P9) |
| comp | Tidewater Compensator | muzzle | 3 | vertical recoil ×0.85, horizontal ×1.05 |
| vgrip | Vertical Grip | underbarrel | 4 | vertical recoil ×0.88, ADS ×1.03 |
| closed | Porthole Enclosed | optic | 4 | ADS time ×0.98 (KV-7, VX-9, M-12, SR-3) |
| flashhider | Gale Flash Hider | muzzle | 5 | horizontal recoil ×0.8 |
| holo | Halo Holographic | optic | 6 | ADS time ×0.97, zoom ×0.98 (KV-7, VX-9, M-12, SR-3) |
| longbarrel | Extended Barrel | barrel | 7 | damage range ×1.25, ADS ×1.08, move ×0.98 |
| agrip | Angled Grip | underbarrel | 8 | ADS ×0.9, vertical recoil ×0.97 |
| skiff2x | Skiff 2x | optic | 8 | 2× in the glass, ADS time ×1.08, move ×0.99 (KV-7, VX-9, SR-3) |
| suppressor | Hush-9 Suppressor | muzzle | 9 | no minimap ping or muzzle light, bots hear it at 30 % range; range ×0.92, ADS ×1.04 |
| shortbarrel | CQB Barrel | barrel | 10 | range ×0.85, ADS ×0.9, move ×1.02, sprint-to-fire ×0.85 |
| latch3x | Latch 1-3x | optic | 10 | open at 1×, a glass on a hinge for 3×, ADS time ×1.14, move ×0.98 (KV-7, VX-9) |
| horizon | Horizon 6-18x | optic | 10 | 6, 12, 18× in the glass, ADS time ×1.12, move ×0.98 (LR-50) |
| extmag | Extended Mag | magazine | 11 | mag ×1.34, reload ×1.12, ADS ×1.03 |
| ranger3x | Ranger 3x | optic | 12 | 3× in the glass, ADS time ×1.15, move ×0.98 (KV-7, SR-3) |
| laser | Tac Laser | laser | 13 | hip spread ×0.72, visible beam |
| tideline | Tideline 1-4x | optic | 13 | 1, 2, 4× in the glass, ADS time ×1.18, move ×0.98 (KV-7, SR-3) |
| fastmag | Quickdraw Mag | magazine | 14 | reload ×0.82 |
| owl | Owl Night Vision | optic | 14, 9,000 credits | 3× in the glass, lifts the dark, ADS time ×1.26, move ×0.97 (KV-7, VX-9, SR-3) |
| bastion4x | Bastion 4x | optic | 15 | 4× in the glass, ADS time ×1.2, move ×0.98 (KV-7, SR-3) |
| meridian | Meridian 1-6x | optic | 16 | 1, 3, 6× in the glass, ADS time ×1.24, move ×0.975 (KV-7, SR-3) |
| longwatch | Longwatch 4-12x | optic | 17 | 4, 8, 12× in the glass, ADS time ×1.32, move ×0.96 (SR-3) |
| ridge4x | Ridge 4x + Reflex | optic | 18 | 4× in the glass, a dot at 1× on its roof, ADS time ×1.22, move ×0.98 (KV-7, SR-3) |
| pilot | Pilot 1-8x | optic | 19 | 1, 4, 8× in the glass, ADS time ×1.3, move ×0.97 (KV-7, SR-3) |
| ember | Ember Thermal | optic | 20, 15,000 credits | 2, 4× in the glass, shows what is warm but not through smoke, ADS time ×1.34, move ×0.96 (KV-7, SR-3) |
Slots per weapon: KV-7/VX-9 all six; SR-3 no laser; M-12 optic/muzzle/barrel/laser;
LR-50 optic/muzzle/barrel/magazine (its own telescope: 4 to 12×); P9 optic/muzzle/magazine/laser.
A sight magnifies inside its glass alone, the picture around it stays as it is. Sights with several steps turn from step to step, or smoothly.
Attachments are separate meshes mounted at named sockets on the weapon; long and short barrels come with the weapon, with the
handguard and front sight that fit them (`fitBarrels`, `fitIrons` in `engine/assets.ts`).

**Looks.** Every weapon was designed for its maker: Halden Arms (KV-7, SR-3) builds angular receivers with milled ribs, Corvane
Defense (VX-9, P9) polymer and slim lines, Stroud & Vale (M-12) wood and blued steel, Aurland Precision (LR-50) a chassis of
plates around a heavy barrel. Names, numbers and proof marks on them are part of the fiction. Two materials per weapon,
`wpn_body_<id>` and `wpn_metal_<id>`: camos lie on the first.

**What the player sees while aiming** (CHARACTER_ANIMATION_PIPELINE.md, "Sight picture"): KV-7, VX-9 and SR-3
have a ring and a post that fold away, the M-12 a ghost ring, the P9 a notch with three dots; an optic takes
their place. The window of an optic is always free of weapon parts, its lit mark lies on the line of fire, and
its colour can be chosen (red, green, amber, cyan). The LR-50 fills the picture with its scope once raised.

## 6. Hit registration & fairness
- The server is authoritative. Shots are traced from the shooter's **eye**, never from the
  third-person camera.
- **What is under the sights is what gets hit.** With the trigger pulled the client sends the moment of the match its picture shows; the server holds
  the shot (and the blow in melee) against where everybody was then, at most 400 ms back, never in the future, never behind what was already shown.
  Measured on two clients and the real room up to 200 ms ± 40 ms: over 90 % of the shots at a running, weaving, jumping or ducking head hit
  (`tests/unit/hits-online.test.ts`).
- Spawn protection (1.6 s) blocks damage *to* a fresh spawn and ends the moment they fire.
- The client predicts its own shots (muzzle flash, tracer, ammo, sound) for zero-latency feel,
  but damage, hit markers on others, kills and XP come only from server events.

## 7. Feedback
Hit marker (body/head variants), kill marker + "ding", directional damage indicator, red
vignette + chromatic flash on damage, low-health heartbeat, kill feed with headshot glyph,
medal toasts with sound tiers, XP lines, streak and bounty callouts, faction radio chatter,
death screen with killer weapon/distance/remaining HP.

## 8. Balance backlog
- Measure real time-on-target with bots per difficulty and tune Specialist headshot bias.
- Add a burst rifle and an LMG once a second map exists.
- Validate shotgun pellet consistency under lag compensation in a 150 ms RTT test.
