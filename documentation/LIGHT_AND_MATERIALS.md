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

## Night

Decided by the owner on 28 December: at night it is nearly black, and only the lamps of the map, torches, fire and explosions give light.
Rule 3 above is for days and for lit rooms; a picture of a night is allowed to be dark, as long as the lit places in it can be read.

1. **The sky is a photograph of a night**, never a day turned down. `night` in `tools/sky/skies.json` says how little light it gives: a few
   hundredths of a day. The bake (`pack.py`) and the sky in the game (`look.ts`) take the same number, so ground and sky stay a pair.
2. **What no photograph shows sharply is worked out for every pixel** (`src/engine/world/nightSky.ts`): stars, the moon with its glow and its trail on
   the water, now and then a falling star, northern lights where the place lies far enough north. `night: {…}` of a look switches them on.
   Behind thick cloud there are only a few stars in the gaps, in clear nights all of them.
3. **The lamps keep their full strength.** A pool of light under each, and black between them. Floodlights on masts get more than
   by day (`floods` in `tools/light/look.json`, a bake of its own: `bake.py <dir> floods …`), because they stand 10 to 15 m up. What is painted for
   daylight, such as the town behind a fence, is turned down (`stage.ts`), otherwise it stands chalk white under the moon.
4. **Bots are in the dark as well.** `packages/game-core/src/dark.ts` works out how much light falls on a figure; far from a lamp a bot sees it
   only near by, unless it shoots, runs through light or stands near an explosion. A shot-out lamp makes a dark place for everybody.
5. **Night vision and thermal sights are worth their price here**, and by day they are not.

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
- Steel walls close to a lamp had black smudges at night, and a door in a cellar mirrored the sunset (0.27.0): how much of the sky a surface mirrors was judged by how bright it is there, and a lamp close by is as bright as a sky. The map of the roofs decides now, in every weather and for models, too (`WL_ROOF`; not on weak GPUs, which have no such map in their shaders).
- Haze stayed black at night (0.28.0): it asks the light around a thing whether that stands in the open, and by night no place seemed to. The limits now follow how much the sky gives (`open` in `look.ts`); the same goes for wet floors on weak GPUs.
- Far things black in thick weather (0.29.0): Babylon laid its own fog after ours, in a colour squared twice. `worldLight.ts` now does the haze alone (`WL_HAZE`) and switches the engine's off for every material it lights. Never set `applyFog` expecting the engine's fog on a world material.
- Rooms were black at noon beside white sand (0.28.0): `fill` in `tools/light/look.json` lifts the darkest places (how many times, and up to which light). Only for bright days.
- Pale stone showed pink and green patches: the light picture's format saves on colour. `quality` in `tools/light/look.json` sets it for each weather (High Stakes 92 in place of 86; 0.17 MB more for each).
- Lines of light between wall parts and above doors; shadows under tables were black rectangles.
- In a storm the sea rose through the floor of the hold.
- Sleepers lay along the track; the centre lines of the island's roads were never drawn.
- White uniforms and lettering glowed: only light sources do now.
