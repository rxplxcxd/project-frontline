# High Stakes: the casino that never sleeps

Map 4 · ▶ built with 0.27.0; what is still open stands under "As built". Standard: [MAP_BIBLE](../MAP_BIBLE.md).

## 1. Story and identity

**The Meridian Crown**, on the Strip of Port Meridian: twelve storeys of hotel over the largest gaming hall of the coast. Behind velvet and gold a nervous
security apparatus works for an owner who trusts nobody. The word on the street: the vault holds less money than the count room writes down, and the
book that proves it. Atlas wants the book, Northstar is paid to guard it, the police want both.

**Feels like:** too beautiful, too loud, too warm. Then the music stops.
**Never:** pipes, gratings, containers, industrial alarm horns.
**From the references:** a chandelier like an upturned flower as the centre everything turns round; crimson carpet with a gold pattern leading straight to it; coffered
ceiling with hidden warm light; bar of dark wood with green lampshades and red stools; a suite of quiet beige that somebody has destroyed.

## 2. Plan

About 92 × 68 m, three levels and a roof; longest line of sight 46 m (hall, along the carpet).

```
            north: Strip, entrance, drive-up
   +-----------+--------------------------+-----------+
   | A lobby   |  B GAMING HALL (dome)    | C bar and |
   | reception |  slots - tables - slots  | lounge    |
   +-----+-----+   carpet axis N-S        +-----+-----+
   | D   | stairs, lifts                  | E pool    |
   |hotel+------+-----------+-------------+ court,    |
   |wing | F kitchen, staff | G count room| terrace   |
   |     | corridors        | H vault (-1)|           |
   +-----+------------------+-------------+-----------+
   level 1: gallery round the dome - K VIP floor - J security office (looks down into B)
   level 2: hotel floor with four suites, one joined across two rooms - P penthouse (hidden) - roof terrace
```

| Area | Light | Fight | Links |
|---|---|---|---|
| B hall | 14 m high under the dome | rows of machines as chest-high cover, tables, long axis | A, C, D, F, gallery |
| A lobby | bright marble | mid-range, columns, desk | B, D, drive-up |
| C bar | dim, green and red | close, mirrors behind the bar | B, E, kitchen hatch |
| D hotel wing | corridor lamps | doors on both sides, corners every 8 m | lobby, lifts, laundry chute |
| E pool court | open, moon or morning | longer lines, loungers, plants | C, D (balconies), terrace |
| F staff ways | plain neon | narrow, fast, loud floor | behind every public room |
| G, H count room, vault | cold white | strongest place, two ways in, three in lockdown | F, lift, money rail |
| J, K gallery, VIP | velvet, low | height over the hall | stairs, VIP lift |

Teams start in the drive-up (north) and the delivery yard behind the kitchen (south), first contact after about 5 s. Domination: lobby, hall, pool court (the kitchen lay three times as far from the one side as from the other, and that side lost six of eight rounds). Search and Destroy:
vault door and security office. King of the Hill: hall, bar, lobby, pool court, kitchen. Capture the Flag: drive-up and delivery yard.

## 3. Main mechanic: the house is in control

Four states, the same for everybody, decided by the server.

| State | Seen | Heard | Changes |
|---|---|---|---|
| **1 Open house** | guests as level 1 figures at the edges, machines blinking, lifts moving, cameras sweeping slowly | band from the ceiling, machines, murmur | all public ways open, staff doors need two seconds at the handle |
| **2 Suspicion** (20 s) | cameras turn to the noise, one lamp after another goes from gold to white, dealers leave the tables | the band plays on, a voice asks "Table seven, please" | hall–lobby and hall–bar close half way: one can slide under; staff doors open |
| **3 Lockdown** (45 s) | shutters fall, lifts stop, white and dark red emergency light along the floor | **the music breaks off in the middle of a bar**; a calm voice: "Ladies and gentlemen, please remain where you are"; three-note chime; rollers | lobby and bar cut off from the hall; **staff way, count room and vault stand open** |
| **4 All clear** (25 s) | shutters rise one by one, in the order chosen in the security office | the band starts again from the beginning | the side that holds the office decides which shutter opens first |

- **Timetable:** 1 lasts 95 s, so one round takes about 3 minutes. Explosives, a jackpot or shooting out four cameras bring state 2 forward, at most once in each round.
- **In the security office** (hold 2 s): cancel suspicion, or start lockdown at once; 90 s before it can be used again. Whoever does it is shown on the cameras.
- **Never trapped:** each area keeps at least two ways in every state (hall: stairs, kitchen, money rail; bar: pool, kitchen hatch; lobby: hotel wing, drive-up). A shutter stops on a person and
  goes back up 60 cm.
- **By modes:** Search and Destroy starts in state 1 and locks down once, when the bomb is planted. Free for All: all states. Can be switched off for private matches.

### As built (0.27.0)
Rules in `packages/game-core/src/house.ts` (a machine of the map kit, `machines` in `maps/highStakes.ts`), picture in `engine/world/houseView.ts` and `poolView.ts`, sound and words in `game/houseWorks.ts`,
models in `blender/generators/casino.py`, furniture in `tools/world/dress.ts`.

| What | How it is |
|---|---|
| **Building** | ground floor, upper floor and vault level; hall under a glass dome, lobby, bar, pool court, hotel rooms, kitchen and staff ways, count room, vault, wine cellar, gallery, security office, VIP salon, baccarat salon. The hotel's tower above it is scenery |
| **Open house** | 95 s. The piano on the bar's stage plays, over loudspeakers in hall, lobby and court as well |
| **Suspicion** | 20 s. Five shutters between lobby, hall, bar and entrance come down to 1.42 m in 4 s: one ducks or slides through. The staff door of the count room opens |
| **Lockdown** | 45 s. The shutters fall in 1.5 s, the round door of the vault rolls aside, the light of hall, gallery, staff ways and vault turns red, the piano breaks off, three notes, then bells. Hotel, bar and court keep their own light |
| **All clear** | 25 s. The shutters rise one after the other, the vault closes, the piano begins again |
| **Desk of the security office** | 2 s: calls a suspicion off, or locks the house down at once; then 90 s of rest |
| **Jackpot** | three marked slot machines, 1.5 s: 6 s of bells and coins, letters over it alight; every opponent near enough hears where it is; 60 s of rest |
| **Chandelier** | winch on the west gallery, 1.5 s: sinks 4.3 m in 4 s and closes the view across the hall, rises by itself after 40 s; it stops for whoever is in its way |
| **Linen chute** | from the upper hotel floor into the laundry, one way down, onto a heap of linen |
| **Never trapped** | in every state every area keeps at least two ways out, checked by `house.test.ts` for all four |
| **Bots** | duck through half-shut shutters, plan round shut ones, use desk, winch and machines |
| **Search and Destroy** | the house stays open until the charge is set, then it locks down once |

**Changed against the plan**
- Two floors and a cellar instead of three and a roof terrace; no hotel floor above, no penthouse. The balconies over the pool court are there.
- An air duct between vault and strongroom is new: without it the vault had one way out while the house was open.
- A shutter does not stop on a person and go up again, it pushes them aside: nobody can hold it open for the others.
- The desk calms or locks down; the order in which shutters rise is fixed.
- Weathers: *Gala Night*, *Golden Hour*, *Neon Rain*. *Morning After*, *1962* and *Masquerade* are versions of their own and come later (S10 of the roadmap).
- Bells instead of a voice: a calm voice that says it needs somebody to record it. The lifts stand still, the money rail, kitchen lift, monitors to switch and every secret of section 5 are not built.
- No guests, dealers or pianist yet (section 6).
- **Twelve cameras hang in the house and the twelve monitors in the security office show what they see**, live (since 0.45.0). A camera breaks after three rounds of 34 and leaves its screen dark for the rest of the round. Whoever stands within 5.6 m of the wall and faces it is told by the server of every enemy a whole camera has in clear line; nobody else is. The monitors mark nobody. The cameras do not turn.
- Online, state and clock of the house go over the line, the way of its doors does not.

## 4. Things to use and other ways

| What | How | Effect |
|---|---|---|
| **Jackpot** | one of three marked machines, 1.5 s | 6 s of bells, coins and light: covers steps, draws bots, lights the row up; 60 s pause |
| **Cameras and monitors** | in the office, or shooting cameras | shows one area on the wall of monitors, without marking anybody; every camera shot is one less |
| **Money rail** | count room ↔ cashier's cage in the hall | one person lies on the cash sledge: 9 m in 3 s, lying, visible through two slots |
| **Calling a lift** | button on any floor | it comes with light and bell, empty or not |
| **Kitchen lift** | food lift kitchen ↔ VIP floor | one person crouching, 5 s, clatters |
| **Laundry chute** | hotel level 2 → laundry | one way down, soft landing, no fall damage |
| **Chandelier** | its winch on the gallery | sinks 5 m in 4 s and rises again: cover in the middle, or in the way; never falls on anybody's head without 2 s of ropes groaning |
| **Balconies** | hotel ↔ pool court | jump over the rail, 3 m |

Bottles, glasses, mirrors, slot screens, tables and plaster break as everywhere ([DESTRUCTION](../DESTRUCTION.md)). The dome has twelve panes that can be shot out one by one: rain or light falls in.

## 5. Secrets

- **Karaoke room** behind the mirror of the bar: the third bottle from the left is a handle. A stage, a microphone, a song in our own words; a quiet place with a second way into the kitchen.
- **Penthouse**: the VIP lift goes there with the key of the manager (in the drawer of room 214). Two ways out: terrace, stairs. A television with an endless test card.
- **Staff cinema**: a gap between the back walls of the machines, 40 cm, sideways only.
- **The tiger** (Morning After): in the bathroom of the joined suite a life-size tiger sleeps on the bath mat, in front of it a trail of ruined furniture. An animatronic from the magician's show: breathes, a paw twitches, a sticker
  "Property of the Great Orlando" under the tail. Cannot be hurt, hurts nobody. Finding it gives the hidden medal *Room Service*.
- **The honest machine**: one machine pays out exactly what was put in. Its serial number is the code of the drawer in the count room, with the second ledger (lore, and one step of the zombie quest).
- **Room 13** is missing from the plan of the corridor. The wall between 12 and 14 sounds hollow.

## 6. People, animals, vehicles

Level 1, never targets, no points, gone at the first shots (they duck and leave through doors that are not for players): guests at machines and bar, dealers, two waiters, a pianist, room service. Outside: traffic on the Strip, taxis at the drive-up, a drunk who waves.
Level 2: cameras that follow noise. Morning After: a cleaning robot that bumps into feet, pigeons at the buffet.

## 7. Sound

Room answers: hall long and soft (carpet, 1.4 s), marble lobby hard (1.9 s), corridors dead (0.4 s), vault steel (2.4 s), pool open.

| Sound | Source |
|---|---|
| band: trio with brushes, three pieces that can break off anywhere | **find** CC0 jazz recordings (OpenGameArt, pages under CC0 alone) |
| machines, coins, wheel, ball, cards, chips, shuffling | **find**, CC0; casino packs exist on Kenney (chips, cards, dice) |
| shutters, vault wheel and bolts, lift bell, cash sledge | **have** (metal, chains, doors), layered in the bank |
| murmur, glasses, laughter, applause | **find** CC0 crowd |
| security voice, calm, a woman's and a man's | own text; a recorded or CC0 voice, not a robot's |
| steps on carpet, marble, tiles, plush | K12 of the roadmap |

## 8. Versions

| Version | Time and place | What is different |
|---|---|---|
| **Gala Night** (first) | 22:40, everything lit | as above |
| **Morning After** | 9:15, low sun through dust | the greatest party of the decade has got out of hand: confetti and streamers on the chandelier, bottles, cushions, a grand piano in the pool, flamingos and swans one can burst with a shot (loud), a toppled cake three tiers high that closes half of the restaurant door, a disco ball still turning without music, room service trolleys, a horse's costume in the lift. No guests: snoring behind doors, a hoover, a telephone nobody answers. Lockdown is started by a hung-over night porter: the voice is hoarse. Lines of sight lower (furniture in the way), pool court is the centre |
| **Grand Opening 1962** | evening of the opening | mechanical slot machines with levers, wooden roulette tables, cash registers with keys, key cabinet at the reception, switchboard with cables, neon tubes, tail-finned cars, waiters in white. **No screens, no LEDs, no cameras**: security are men with telephones; lockdown is folding grilles, hand bell and a voice through a megaphone. A big band instead of the trio |
| **Masquerade** (Halloween) | midnight | guests in masks who all turn their heads when one passes, candles instead of lamps, a clock that strikes thirteen: lockdown without light |

Solid cover stands in the same place in all four; what is different in the way is soft or can be broken.

## 9. Zombies: "Last Call"

Very good. **Loop:** hall → gallery stairs → VIP → hotel corridor → lifts' stairwell → lobby → hall (118 m); inner loop round the machines (64 m); staff ring kitchen–count room–bar (72 m).
Start in the lobby. Doors to buy: bar, hotel, kitchen, VIP, count room. Power: three breakers (kitchen, laundry, roof) bring machines, lifts and stations back. Spawns: drive-up windows, kitchen drains, ceiling of the hotel corridor, pool pump house, lift shafts.
**Lockdown** splits the horde and the players alike, 30 s, by timetable or for 1,000 points. **Trap:** the chandelier (sweeps the middle), the jackpot (gathers them for 8 s). **Mystery crate:** a slot machine. **Boss:** the Croupier. **Way out:** a helicopter on the roof terrace.
Details: [ZOMBIES_MODE_BIBLE](../ZOMBIES_MODE_BIBLE.md) I.4. Extraction: not planned as a raid of its own; the Strip on the island has a small casino with the same rules for its safe.

## 10. Assets

| Need | State |
|---|---|
| vault door, large safe, cash cage, cash racks and trolleys, glazed cash desk | **have** (3dassets, CC0) |
| chandeliers (4 kinds), armchairs, sofas, gothic and classic furniture, mirrors, clocks, wall telephones | **have** (Poly Haven, CC0) |
| curved reception desk, key cabinet, breakfast counter, bar counter, hotel and kitchen equipment, cakes, wine bottles, vending machines, arcade cabinets | **have** |
| slot machines modern and with lever, roulette, card and dice tables, chips | **find** (Poly Haven, mint.gg, 3dassets.dev, Kenney), else **build**: three bodies, screens of our own design |
| inflatable flamingo and swan, confetti, balloons, grand piano, disco ball | **find**, else **build** |
| tiger | **find** CC0; fur texture and breathing are our own work |
| 1962: cars, switchboard, neon | **find**; cash register and telephone **have** |
| carpet, marble, damask, brass, veneer | Poly Haven, ambientCG; the pattern of the carpet is our own |

Every sign, game title and logo is ours. No scene, figure or prop from a film: the reference of the ruined suite shows a mood, not a set to copy.

## 11. Performance and online

- Hall: machines as instances of three bodies with one sheet of screens; blinking in the shader, no lights. Real lights: chandelier, bar, two emergency.
- Mirrors: baked pictures, no second drawing. Dome glass without refraction on phones.
- State, its starting time and the order of shutters: 6 bytes, on change. Late joiners get it with the first snapshot. Shutters and lifts are functions of time.
- Guests are level 1: seeded, at most 8 on a phone, removed at the first shot on each device alike (the shot is known to all).
- Navigation: eight links that open and close (shutters, staff doors); the graph is worked out once for all four states.

## 12. Finished when

Common list of the [map bible](../MAP_BIBLE.md), and:
- [ ] In no state and no version is anybody without two ways out (checked by the flow tool for all four states)
- [ ] The band breaks off within one picture of the lockdown on all clients
- [ ] A lockdown is recognised with the sound alone, and with the picture alone
- [ ] Nothing in *Grand Opening 1962* is younger than 1962 (list of every model with its date)
- [ ] The tiger was found by a tester who was told nothing but "look round the suites"
