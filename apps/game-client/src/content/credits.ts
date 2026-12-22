/**
 * Third-party asset credits shown in Settings → Credits. Required by CC BY 4.0 and kept in sync
 * with content/ASSET_LICENSES.md and content/asset-manifest.json (same commit as the asset).
 */
export interface Credit {
  title: string;
  author: string;
  license: 'CC BY 4.0' | 'CC BY 3.0' | 'CC0 1.0' | 'OFL 1.1';
  url: string;
  use: string;
  changes: string;
}

export const CREDITS: Credit[] = [
  {
    title: 'AR-15 3D Model – Game-Ready Rifle Asset',
    author: 'Ace 3D',
    license: 'CC BY 4.0',
    url: 'https://sketchfab.com/3d-models/ar-15-3d-model-game-ready-rifle-asset-4b6a99c4b3fb4c6fa551f78d9cfce5d8',
    use: 'KV-7 Kestrel rifle, 4× Ranger scope, vertical grip and suppressor',
    changes: 'Rescaled to real dimensions, split into rifle and attachments, rear sight and flash hider added, re-anchored.',
  },
  {
    title: 'Universal Base Characters (Standard)',
    author: 'Quaternius',
    license: 'CC0 1.0',
    url: 'https://quaternius.itch.io/universal-base-characters',
    use: 'Body and skeleton of every operator in third person',
    changes: 'Clothing shells, boots, gloves, hair and all faction gear modelled on top; covered skin removed; textures resized.',
  },
  {
    title: 'Universal Animation Library (Standard)',
    author: 'Quaternius',
    license: 'CC0 1.0',
    url: 'https://quaternius.itch.io/universal-animation-library',
    use: 'Idle, walk, jog, sprint, crouch, jump, death and hand-pose clips',
    changes: '14 of 43 clips kept; aiming, weapon grip, backpedal and lean are layered on in code (IK).',
  },
  {
    title: 'Concrete Floor 02',
    author: 'Rob Tuytel (Poly Haven)',
    license: 'CC0 1.0',
    url: 'https://polyhaven.com/a/concrete_floor_02',
    use: 'Concrete surfaces and the mineral detail map',
    changes: 'Resized to 1024/512 px, roughness/AO/metal packed into one map, tinted in the material.',
  },
  {
    title: 'Red Brick 03',
    author: 'Rob Tuytel (Poly Haven)',
    license: 'CC0 1.0',
    url: 'https://polyhaven.com/a/red_brick_03',
    use: 'Brick walls on Dead Freight',
    changes: 'Resized to 1024/512 px, roughness/AO/metal packed into one map, tinted in the material.',
  },
  {
    title: 'Corrugated Iron 02',
    author: 'Jenelle van Heerden, Sergej Majboroda (Poly Haven)',
    license: 'CC0 1.0',
    url: 'https://polyhaven.com/a/corrugated_iron_02',
    use: 'Corrugated roofs and sheds',
    changes: 'Resized to 1024/512 px, roughness/AO/metal packed into one map, tinted in the material.',
  },
  {
    title: 'Asphalt 02',
    author: 'Rob Tuytel (Poly Haven)',
    license: 'CC0 1.0',
    url: 'https://polyhaven.com/a/asphalt_02',
    use: 'Road surfaces',
    changes: 'Resized to 1024/512 px, roughness/AO/metal packed into one map, tinted in the material.',
  },
  {
    title: 'Rocks Ground 02',
    author: 'Rob Tuytel (Poly Haven)',
    license: 'CC0 1.0',
    url: 'https://polyhaven.com/a/rocks_ground_02',
    use: 'Yard ground',
    changes: 'Resized to 1024/512 px, roughness/AO/metal packed into one map, tinted in the material.',
  },
  {
    title: 'Weathered Brown Planks',
    author: 'Dimitrios Savva, Rico Cilliers (Poly Haven)',
    license: 'CC0 1.0',
    url: 'https://polyhaven.com/a/weathered_brown_planks',
    use: 'Crates and wooden trim',
    changes: 'Resized to 1024/512 px, roughness/AO/metal packed into one map, tinted in the material.',
  },
  {
    title: 'Rusty Metal 02',
    author: 'Rob Tuytel (Poly Haven)',
    license: 'CC0 1.0',
    url: 'https://polyhaven.com/a/rusty_metal_02',
    use: 'Close-up detail on painted steel (hulls, decks, wagons)',
    changes: 'Resized to 1024/512 px, roughness/AO/metal packed into one map, tinted in the material.',
  },
  {
    title: 'Vehicle Collection HD; FPS Guns and Shooting Range (selected models)',
    author: '3dassets.dev (AI-generated)',
    license: 'CC0 1.0',
    url: 'https://3dassets.dev/packs/transport-collection-hd',
    use: 'Parked sedan, SUV and van on Dead Freight; gun case, ammo boxes, helmet, plate carrier and backpack as set dressing',
    changes: 'Reoriented, vertices welded, body paint recoloured, animations removed; car wheels replaced by our own tyre and rim models.',
  },
  {
    title: 'Wipe Day Survival Island (10 models)',
    author: '3dassets.dev (AI-generated)',
    license: 'CC0 1.0',
    url: 'https://3dassets.dev/packs/wipe-day-survival-island',
    use: 'Pine, birch and dead trees, rocks, bushes, grass clumps, logs and stumps on Meridian Island',
    changes: 'Reoriented, vertices welded, recoloured, drawn as instanced vegetation.',
  },
  ...([
    ['Leafy Grass', 'Charlotte Baglioni', 'leafy_grass', 'Meadows'],
    ['Aerial Rocks 02', 'Rob Tuytel', 'aerial_rocks_02', 'Cliffs, mountain rock and the volcano'],
    ['Coast Sand 01', 'Rob Tuytel', 'coast_sand_01', 'Beaches and paving grit'],
    ['Forest Ground 01', 'Rob Tuytel', 'forrest_ground_01', 'Mud, forest floor and fields'],
  ] as const).map(([title, author, slug, use]): Credit => ({
    title,
    author: `${author} (Poly Haven)`,
    license: 'CC0 1.0',
    url: `https://polyhaven.com/a/${slug}`,
    use: `Meridian Island terrain: ${use.toLowerCase()}`,
    changes: 'Diffuse map only, resized to 1024/512 px, blended with the other layers in the terrain shader.',
  })),
  {
    title: 'Game Icon Pack',
    author: 'Nieobie',
    license: 'CC0 1.0',
    url: 'https://github.com/Nieobie/game-icon-pack',
    use: 'Touch button icons (fire, aim, jump, reload, swap, melee, inspect, use, view, sprint lock), layout editor and menu icons',
    changes: 'None; coloured by the interface theme. Crouch and prone icons are our own.',
  },
  {
    title: 'Game-icons.net: Headshot, Death Skull, Swap Bag, Ladder, Hand',
    author: 'Lorc, Delapouite & contributors',
    license: 'CC BY 3.0',
    url: 'https://game-icons.net',
    use: 'Kill feed, kill confirmation and interaction prompts',
    changes: 'Background removed, coloured by the interface theme.',
  },
  {
    title: 'Input Prompts',
    author: 'Kenney',
    license: 'CC0 1.0',
    url: 'https://kenney.nl/assets/input-prompts',
    use: 'Controller and mouse prompts',
    changes: 'Minified, coloured by the interface theme. The PlayStation shapes are our own.',
  },
  {
    title: 'Barlow Semi Condensed',
    author: 'The Barlow Project Authors',
    license: 'OFL 1.1',
    url: 'https://github.com/jpt/barlow',
    use: 'Interface typeface',
    changes: 'None.',
  },
  {
    title: 'Interface Sounds',
    author: 'Kenney',
    license: 'CC0 1.0',
    url: 'https://opengameart.org/content/interface-sounds',
    use: 'Interface sounds: clicks, toggles, confirm, back, layout editor',
    changes: 'Converted from Ogg to mono 22 kHz WAV.',
  },
  {
    title: '51 UI Sound Effects (Buttons, Switches and Clicks)',
    author: 'Kenney Vleugels',
    license: 'CC0 1.0',
    url: 'https://opengameart.org/content/51-ui-sound-effects-buttons-switches-and-clicks',
    use: 'Interface sound: preset switch',
    changes: 'Converted from Ogg to mono 22 kHz WAV.',
  },
  {
    title: 'Particle Pack (80 sprites)',
    author: 'Kenney',
    license: 'CC0 1.0',
    url: 'https://opengameart.org/content/particle-pack-80-sprites',
    use: 'Smoke, fire, dirt and scorch marks of grenades and impacts',
    changes: 'Nine sprites resized and packed into one atlas.',
  },
  {
    title: 'Smoke Particle Assets',
    author: 'Kenney',
    license: 'CC0 1.0',
    url: 'https://opengameart.org/content/smoke-particle-assets',
    use: 'Explosions and smoke clouds',
    changes: 'Six sprites resized and packed into one atlas.',
  },
];

export const LICENSE_URL: Record<Credit['license'], string> = {
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'OFL 1.1': 'https://openfontlicense.org',
  'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
};
