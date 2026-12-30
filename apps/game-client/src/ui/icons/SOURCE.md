# UI icons

Pack icons are from **Nieobie "Game Icon Pack"**, https://github.com/Nieobie/game-icon-pack (commit `b1a5fec`),
`svg/no-padding/`. License: **CC0 1.0 Universal** (LICENSE file in that repository); no attribution
required, credited anyway in Settings → Credits. Not AI-generated. Copied unchanged; the files use
`fill="currentColor"` so CSS sets their colour. Checked: no scripts, event handlers, links or
embedded styles (they are inlined into the DOM by `ui/icons.ts`).

| File | Pack path | Used for |
|---|---|---|
| `bullet.svg` | `3-gear/bullet.svg` | touch FIRE |
| `target.svg` | `6-buildings/target.svg` | touch AIM |
| `arrow-up.svg` | `8-ui/arrow-up.svg` | touch JUMP |
| `arrow-down.svg` | `8-ui/arrow-down.svg` | touch CROUCH |
| `refresh.svg` | `8-ui/refresh.svg` | touch RELOAD |
| `switch.svg` | `8-ui/switch.svg` | touch SWAP weapon |
| `warrior-boots-lv1.svg` | `3-gear/warrior-boots-lv1.svg` | touch SPRINT |
| `pause.svg` | `9-media/pause.svg` | touch pause |
| `menu.svg` | `8-ui/menu.svg` | touch scoreboard |
| `mobile-phone.svg` | `9-media/mobile-phone.svg` | rotate-to-landscape hint |
| `p-pick.svg` | `2-items/pickaxe.svg` | map: quarry |
| `map.svg` | `2-items/map.svg` | touch MAP (full-screen map on large maps) |
| `knife.svg` | `5-food/knife.svg` | touch MELEE |
| `open-the-door.svg` | `6-buildings/open-the-door.svg` | touch USE (context button) |
| `search.svg` | `8-ui/search.svg` | touch INSPECT |
| `user.svg` | `8-ui/user.svg` | touch VIEW (first / third person) |
| `lock.svg` | `8-ui/lock.svg` | move-stick sprint lock |
| `controller.svg` | `1-game/controller.svg` | layout editor: test mode |
| `settings-02.svg` | `8-ui/settings-02.svg` | layout editor: layout options |
| `cursor-move.svg` | `10-editing/cursor-move.svg` | layout editor: move stick, "Edit layout" |
| `expand.svg` | `8-ui/expand.svg` | layout editor: resize handle |
| `save.svg` | `8-ui/save.svg` | layout editor: Save |
| `undo.svg` | `10-editing/undo.svg` | reset buttons (layout editor, key bindings) |

| `trophy.svg`, `location.svg`, `flag.svg`, `shield.svg` | same folders, unchanged names | results, map pings, objectives |
| `visible.svg`, `invisible.svg`, `volume.svg` | `8-ui/`, `9-media/` | layout editor (hide / show a control), settings |

## Icons rendered from this project's models

`blender/generators/hud_icons.py` renders the listed models (normals, depth, parts, occlusion),
turns them into a three-tone relief with engraved gaps and traces that to a compact SVG
(`currentColor` only). Re-create: `blender/generators/hud_icons.py [--only w-kv7,g-frag]`.

| File | Shows | Model |
|---|---|---|
| `w-kv7`, `w-vx9`, `w-m12`, `w-lr50`, `w-sr3`, `w-p9` | the six weapons with their iron sights or scope, muzzle to the right | the game's own weapon GLBs and the kit (`public/assets/weapons`). |
| `w-field`, `w-claw`, `w-cane` | the three blades, tip to the right | the found models in `public/assets/weapons/blades.glb` (CC BY, authors in `content/ASSET_LICENSES.md`) |
| `g-frag`, `g-smoke`, `g-flash`, `m-drink` | grenades, energy drink | what the player holds in the match (`blender/generators/items.py`) |
| `m-bandage`, `m-pills`, `plate` | medicine and armour plate | modelled in the generator |
| `m-firstaid` | soft first-aid kit | what the player holds in the match (`blender/generators/bags.py`; "Tactical FIRST AID KIT" by Ruslan Koschey, CC BY 4.0, https://sketchfab.com/3d-models/011c33c121284bc88bb765a85511dae1) |
| `m-medkit` | medical box | "First Aid Case", 3dassets.dev, CC0 1.0 |
| `c-barrel`, `c-vehicle` | fuel drum, burning vehicle (kill feed, death screen, medal) | the game's own props `barrel` and `car_sedan` (`public/assets/props`), flames drawn in the generator |
| `c-cylinder`, `c-tank`, `c-debris` | gas cylinder, fuel tank, falling debris | modelled in the generator |
| `x-reddot`, `x-holo`, `x-ranger3x`, `x-comp`, `x-flashhider`, `x-suppressor`, `x-longbarrel`, `x-shortbarrel`, `x-vgrip`, `x-agrip`, `x-extmag`, `x-fastmag`, `x-laser` | the attachments (rewards, gunsmith) | the game's own kit and weapon GLBs (`public/assets/weapons`); magazines and barrels modelled in the generator |
| `x-lamp` | the light on the weapon | drawn for the game |
| `vest` | plate carrier | "Tactical Plate Carrier Vest - Game Ready" by Exactly, CC BY 4.0, https://sketchfab.com/3d-models/tactical-plate-carrier-vest-game-ready-3b51e6329dbb4b0aa14e43f12eb6c42a |
| `a-fire`, `a-aim`, `a-reload` | cartridge, sight picture, magazine | modelled in the generator |
| `a-melee` | combat knife | "Combat Knife", 3dassets.dev, CC0 1.0 |
| `s-stand`, `s-crouch`, `s-prone`, `s-jump`, `s-sprint`, `s-slide` | operator poses | one of the game's people (built from the Microsoft Rocketbox Avatar Library, MIT, Copyright (c) 2020 Microsoft; `blender/people/SOURCE.md`) with the KV-7, posed by the game's own code (`tools/look/posed.ts`) |

## game-icons.net (CC BY 3.0, attribution required)

Icons by **Lorc, Delapouite & contributors**, https://game-icons.net, taken from the npm package
`@iconify-json/game-icons`. License: https://creativecommons.org/licenses/by/3.0/. Changes: background
square removed (as in the package), colour set by the interface theme. Credited in Settings → Credits.

| File | Name in the set | Used for |
|---|---|---|
| `p-light.svg` | `lighthouse` | map: lighthouse |
| `p-radar.svg` | `radar-dish` | map: radar station |
| `p-mast.svg` | `radio-tower` | map: comms tower |
| `p-dam.svg` | `dam` | map: dam |
| `p-volcano.svg` | `smoking-volcano` | map: volcano |
| `p-wood.svg` | `pine-tree` | map: forest |
| `p-village.svg` | `huts-village` | map: villages |
| `p-rail.svg` | `railway` | map: freight depot |
| `p-cross.svg` | `crossroad` | map: interchange |
| `p-farm.svg` | `wheat` | map: farmland |
| `p-guard.svg` | `barrier` | map: checkpoint |
| `p-air.svg` | `commercial-airplane` | map: airport |
| `p-store.svg` | `wooden-crate` | map: supply depot |
| `p-city.svg` | `modern-city` | map: city |
| `p-fuel.svg` | `fuel-tank` | map: fuel terminal |
| `p-port.svg` | `anchor` | map: port |
| `p-palm.svg` | `palm-tree` | map: resort |
| `p-bunker.svg` | `bunker` | map: bunker |
| `k-headshot.svg` | `headshot` | headshot in the kill feed and kill confirmation |
| `k-skull.svg` | `death-skull` | kill confirmation, deaths |
| `x-pouch.svg` | `swap-bag` | pick up a pouch |
| `x-parachute.svg`, `x-pack.svg`, `x-ring.svg` | drawn for FRONTLINE (CC0) | the canopy, the packs and the ring of Battle Royale |
| `x-ladder.svg` | `ladder` | climb |
| `x-hand.svg` | `hand` | interact |
| `b-breath.svg` | `lungs` | out of breath (health display) |
| `b-heart.svg` | `heart-beats` | under pressure (health display) |
| `b-cold.svg` | `snowflake-1` | cold (health display) |

## Own icons (this project, CC0 like the rest of the project's original art)

| File | Used for |
|---|---|
| `mode-tdm.svg` | Team Deathmatch in the menu: two crossed KV-7 silhouettes (from our own `w-kv7.svg`) |
| `mode-kc.svg` | Kill Confirmed in the menu: dog tags |
| `x-cancel.svg` | cancel a throw |
| `mode-koth.svg`, `mode-ctf.svg` | the two modes in the menu, made for this project |
| `c-charge.svg` | Search and Destroy: the charge (menu, site, bar, whoever carries it) |
| `c-cut.svg` | Search and Destroy: taking the charge apart |
| `c-train.svg`, `c-lever.svg`, `c-crane.svg` | what drives on a map: the train (kill feed, death screen), its points, the crane |
