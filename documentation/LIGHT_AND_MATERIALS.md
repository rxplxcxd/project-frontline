# Light, sky and materials

How the picture is made, where its numbers live and how to check it. This look is the lowest standard
for every map from now on (owner's decision, 2026-12-22).

## One light for everything

Light is measured in one unit: **open, level, white ground under this sky = 1**. A weather is therefore
as dark as its *exposure* says, and the same paint looks the same on every map.

| Part | Where | What it does |
|---|---|---|
| Sky | `tools/sky/build.py`, `prefilter.mjs`, `src/content/skies.json` | Photographed CC0 skies (Poly Haven), turned so that the sun stands where the map wants it. Sun, haze colours all around the compass and reflections come from the same picture. |
| Baked light | `tools/light/export.ts` → `bake.py` (Cycles) → `pack.py`, `public/assets/light/` | Sky, lamps and every bounce between surfaces, once per weather. The sun's own light stays out: the game adds it with real shadows. |
| Light of moving things | probes in a 3D texture (arenas), ground picture plus rooms (island) | Players, weapons, furniture, debris and smoke stand in the light of their place. |
| Lamps | `MapBuilder.light(...)`, `tools/light/lamps.ts` (suggestions), `look.json` (strength per weather) | Steady lamps are baked, flickering ones are worked out while playing. Every lamp has a housing and something it is fastened to. |
| Exposure, contrast, colour, haze | `src/engine/world/look.ts` | One entry per map and weather. The eye adapts a little between bright and dark places. |
| Surfaces | `src/engine/world/materialTable.ts`, `tools/materials/` | Photo-scanned CC0 surfaces at real size. Paint is a layer of its own: chipped edges, dirt near the ground, a painted base strip in rooms, rain and puddles. |
| Rain, roofs, haze | `src/engine/world/{rain,roof,haze}.ts` | Rain stops at every roof and starts to fall in when a roof is blown open. |
| Contact shade | `src/engine/world/{layout,footShade}.ts` | Corners darken; furniture shades the floor by its real shape. |

A phone runs the same materials with fewer steps (`WL_LITE`), smaller textures and without shadow maps;
it gets the sun's shadow from the baked picture.

## Rules for new maps

1. Give rooms lamps a person can see and light a room so that an opponent stands out in every corner.
2. `npx tsx tools/light/export.ts <map>`, then bake every weather and `lamps`, then pack.
3. Set the exposure so that the median brightness of a picture lies at 0.28–0.38 outdoors by day and
   0.18–0.28 in rooms, with less than about 5 % of a picture below 0.08.
4. Walk the whole map (below), in at least two weathers.

## Checking a map

```bash
node tools/look/shots.mjs blackwater --port 4191 --out /tmp/a --variant storm_night      # named places
node tools/look/walk.mjs blackwater --port 4191 --out /tmp/b --variant storm_night       # everywhere
```
`walk.mjs` stands at places all over the reachable floor, looks into four directions, puts an opponent
in front of the camera and measures every picture: share of black and burnt-out area, how empty it is,
how well the opponent stands out. It fails when more than 2 % of the views are faulty.

| Walk (2026-12-22) | Places | Views | too black | burnt out | empty | opponent not visible |
|---|---|---|---|---|---|---|
| Blackwater, storm | 76 | 291 | 0 % | 0 % | 0 % | 0 % |
| Blackwater, clear dusk | 76 | 291 | 0 % | 0 % | 0 % | 1.3 % |
| Dead Freight, clear dusk | 61 | 227 | 0 % | 0 % | 0 % | 0 % |
| Dead Freight, overcast | 61 | 227 | 0 % | 0 % | 0 % | 0 % |

The numbers do not replace looking at the pictures: the storm walk passed all of them and still showed
the sea washing through the floor of the hold.

## Faults found and removed this way

- Library furniture was drawn inside out, 65 of 294 parts of our own models too, 46 models had wrong
  faces; the relief of wall textures was inverted.
- Undersides of steel decks and the inner side of the ship's plates were black: ceilings are painted
  light now, outer walls are lined.
- Every picture was about 0.7 stops too dark because of the tone curve.
- Rain fell inside cabins; wet floors indoors mirrored the open sky.
- Lines of light between wall parts and above doors; shadows under tables were black rectangles.
- In a storm the sea rose through the floor of the hold.
- Sleepers lay along the track; the centre lines of the island's roads were never drawn.
- White uniforms and lettering glowed: only light sources do now.
