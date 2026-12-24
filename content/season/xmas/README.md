# Christmas in the logistics hall: where this work stands (2026-12-24)

Put on hold on purpose: the owner's directive of 2026-12-24 ("core gameplay first") moves everything seasonal
behind the game itself (P3 in documentation/ROADMAP.md). Nothing here is switched on in the game, nothing is lost.

## Finished
- **31 models chosen, checked and fetched** (mint.gg, CC0, AI-generated and labelled so in `content/asset-library.json`):
  hats, stockings, coat, boots, sack, sleds, presents, bows, nutcracker, Advent house, wreath, biscuits, lantern, elf hat,
  jumper and more. The files themselves are in `sources.tar`, because pages on the web can disappear.
- **Fir boughs composed from scanned twigs** (Poly Haven, CC0): `blender/hall/boughs.py`, result in `sources.tar`.
- **Made for the hall** (`blender/hall/festive_own.py`): six-metre fir in an oil drum with 88 balls, 15 snowflakes cut
  from sheet metal, barrier tape as garland, a steel star round the forklift's beacon; two small trees hung with cartridges;
  wreaths, a wreath with four candles, boughs along edges, cut paper snowflakes, snow at the gate, 917 little lamps on their cables.
- **Everything placed** (`blender/hall/festive.py`, models in `festive.json`): 71 things and cables in all seven views.
  `preview.jpg` shows them, rendered with `SEASON=xmas python blender/hall/preview.py <out> 1280x720 24 home`.

## Still open, in this order
1. Bake the light with the season's lamps into a work folder of its own (about 11 minutes): `bake.py` with
   `props.dress(g)` first and `festive.dress()` after it, so that the everyday things keep their order; the lamps of
   `festive.lamps()` belong to the layer that is switched on bay by bay.
2. `export.py` and `pack.mjs`: a small package `assets/hall/xmas/` with light, air, the decorations and the light at the
   corners of the everyday things, with a stamp so that it can only be used with the `hall.bin` it was made for.
3. Loader (`engine/hall/hall.ts`): leaves with cut-out edges (`CUT`, alpha raised with the mip level, light from the
   round of the tree, not of each sheet), lamps that twinkle slowly (off with reduced motion). What hangs on the beam
   with the signs has to rise with it (`x_wire_load`, zone `load`).
4. Season calendar in `packages/game-core/src/seasons.ts`: the same instants for everybody, shown in the player's own time,
   the server's season counts online.
5. Then the shop's shelf, North Pole Command, snowballs and festive shots (documentation/ROADMAP.md, P3).

## To take it up again
```bash
tar -xf content/season/xmas/sources.tar -C .asset-cache
node blender/hall/slim.mjs                      # prepares the models of models.json and festive.json
python blender/hall/festive_own.py              # makes the own ones and the list of lamps
SEASON=xmas python blender/hall/preview.py /tmp/xmas 1280x720 24 home operators
```
