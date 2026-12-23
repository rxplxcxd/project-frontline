# Destruction

One system for every map. There is no list of breakable things and no map of its own code: whatever
a map consists of (walls, floors, windows, railings, posts, furniture, vehicles, trees, ropes) gets
its behaviour from what it is made of. A map added later takes part without a line of extra code.

## The parts

| Where | What it does |
|---|---|
| `packages/game-core/src/destruction/materials.ts` | The table of 19 materials and the 8 kinds of explosion. Every number that matters is here. |
| `packages/game-core/src/destruction/structure.ts` | Reads a map and makes "things" of it: which boxes form one wall, how it is divided into cells, what rests on what, how a piece lies when it has fallen. |
| `packages/game-core/src/destruction/system.ts` | Runs in the match: takes damage, breaks cells, lets go what lost its hold, throws and topples pieces, leaves heaps, starts chain reactions. |
| `apps/game-client/src/engine/wreck/` | Shows it: torn panels, shards, splinters, bent sheet, falling trees, snapped cables, fires, wrecks, heaps, cracks. |
| `apps/game-client/src/engine/{impacts,bulletMarks,sparks,blasts,debris,puffs}.ts` | Bullet hits per material, marks, sparks, explosions, loose bits, smoke and dust. |
| `apps/game-client/src/audio/worldSounds.ts` | What hits, breakage, landings, blasts and fire sound like. |

## Materials

A material says how heavy, hard, strong, thick, tough and springy it is, how far it reaches out
over nothing before it falls, how much it carries, how strongly it slows bullets, how it fails
(shatter, splinter, crumble, tear, burst, snap), and which share of a shot, a blade, a collision and
a blast acts on it.

| Tier | Materials | What it takes |
|---|---|---|
| light | glass, ceramics, plastic, electronics, cardboard, upholstery, plants, ropes, wire mesh, drywall, wood | any weapon, the knife, some of it a running player |
| medium | heavy timber, railings, sheet metal, vehicle bodies | many hits, or one explosion |
| heavy | brickwork, concrete, stone, structural steel | bullets only chip it. Brick: a launcher grenade. 0.3 m of concrete: two rockets. Steel: charges |

These statements are tests (`tests/unit/destruction.test.ts`), not intentions: a magazine that saws
through a plank wall leaves concrete standing, a hand grenade opens light walls only, and so on.

## How damage works

- Walls, floors and panes are divided into cells of about half a metre. A hit loses the material's
  toughness (blasts: its armour) first; the rest takes hit points off the cell. Thick parts hold more.
- A crate, chair or barrel is one piece. Below its breaking point a blast throws it: how far depends
  on its weight.
- Cells hang on their neighbours. What reaches out too far over nothing, or has lost the wall under
  it, falls a moment later. So a collapse runs through a building instead of happening at once.
- An explosion is shielded by what stands in between. Its shock wave breaks windows much farther out.
- Barrels, gas cylinders, tanks and vehicles go up themselves, with a short delay: chains are possible.
- What comes down hurts whoever stands below. A collapse belongs to whoever took the support away: the
  kill counts for that player, with a medal of its own, and there is no friendly fire. Names, icons and
  tips for kills of this kind are in `apps/game-client/src/ui/causes.ts`.
- Vehicles do not vanish. They burn out and stay in the way as wrecks.
- Heaps of debris are solid and low enough to climb. On a main route a heap is never higher than a
  step, so no route is lost for good.
- Bots learn of every change: the navigation grid is opened and closed around it.

## Online

The server alone works out damage. It sends only outcomes: which cells of which thing are gone, where
a piece came to rest, where a heap lies. Every client applies the same events to the same map and
arrives at exactly the same solid world. Who joins later gets the whole state with the welcome message
(`NetWelcome.broken`). Protocol version 3.

## Performance

- Solid parts are merged boxes, never triangles. A broken wall costs a handful of boxes.
- Loose bits are pooled and have an age. How many there are, how far away breakage is still worked
  out in detail and how large torn panels may be depends on the quality profile.
- Panels are cut in the order of their distance within a few milliseconds per frame.
- The map's own mesh is not rebuilt. The box that broke is taken out of the vertex buffer in place.
- Everything that can come out of a broken thing has its shader ready before the match (`prime()` in
  `wreck/view.ts`, `heaps.ts`, `pieces.ts`, `marks.ts`, `trees.ts`).
- Measured with nine rockets in two seconds on Dead Freight, phone profile: 21 things broken, 239 instead
  of 183 draw calls, 16,000 triangles more, 199 draw calls after the loose bits are gone. The numbers and
  how they were taken are in [TEST_REPORT.md](TEST_REPORT.md); measure again with
  `node tools/look/load.mjs dead_freight --quality mobile-balanced` (add `--profile` to see what a slow
  frame was busy with).

## Seeing it without playing

```bash
node tools/look/break.mjs dead_freight scenes.json --variant overcast_day --out /tmp/pictures
```
A scene is a camera place and what happens there (`fire(point, shots)`, `D.burst('rocket', at, '')`).
`"again": "sync"` draws the map as somebody sees it who joins at that moment.

## Limits, known and accepted

- Things larger than 34 m³ in one piece (tank wagons, large rocks, the crane) do not break.
- Loose bits and fine cracks are not sent to players who join later. Everything solid is.
- One breaching charge does not fell the thick steel column in Blackwater's hold.
- Weapons that open heavy walls (rocket launcher, grenade launcher, breaching charge) are defined as
  explosions but cannot be carried yet.
