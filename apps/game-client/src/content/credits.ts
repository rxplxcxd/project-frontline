/**
 * Third-party asset credits shown in Settings → Credits. Required by CC BY 4.0 and kept in sync
 * with content/ASSET_LICENSES.md and content/asset-manifest.json (same commit as the asset).
 */
import SCANS from './scans.json';

export interface Credit {
  title: string;
  author: string;
  license: 'CC BY 4.0' | 'CC BY 3.0' | 'CC0 1.0' | 'OFL 1.1' | 'MIT';
  url: string;
  use: string;
  changes: string;
}

/** Scans, photographs and recordings (all CC0), listed by tools/visual-manifest.mjs. */
const SCANNED: Credit[] = SCANS.map((s) => ({
  title: s.title,
  author: s.author,
  license: 'CC0 1.0',
  url: s.url,
  use: s.kind === 'sky' ? 'Sky and daylight' : s.kind === 'sound' ? 'Sounds of shots, hits, breakage, blasts and fire, and of hands at work' : 'Surfaces of ships, buildings, ground and furniture',
  changes: s.kind === 'sky' ? 'Turned to the map, sun taken out, light and picture packed separately.' : s.kind === 'sound' ? 'Cut, layered, filtered and levelled into one file.' : 'Resized, levelled in brightness, maps packed; colour and wear come from the material.',
}));

export const CREDITS: Credit[] = [
  {
    title: 'Microsoft Rocketbox Avatar Library',
    author: 'Microsoft, Copyright (c) 2020',
    license: 'MIT',
    url: 'https://github.com/microsoft/Microsoft-Rocketbox',
    use: 'The people of the game, and how they stand, walk, run and kneel (motion capture)',
    changes: 'Clothes dyed, badges and lettering replaced by those of invented sides, heads and head gear recombined, new skeleton and cutting sheets, movements fitted to weapons.',
  },
  ...([
    ['Arm', 'Just8', 'arm-76c7f128c3fd427ca939c3050ae95e26', 'slim bare hand, forearms, skin'],
    ['Hand', 'Diana Liu', 'hand-145bf7391dab43f28914215f8adf6e32', 'strong bare hand'],
    ['Leather driving gloves - 3D Scan', 'Eve Bat Studios', 'leather-driving-gloves-3d-scan-e47dd2b1c075455e85962ccc8330170e', 'leather gloves, shape of the field gloves'],
    ['REAL Army Jacket', 'csheffield', 'real-army-jacket-730e9269cdb647f1898b2b87190d6b4e', 'sleeves of field jackets, shirts and knitwear'],
    ['Man with leather jacket, jeans and salomon', 'Metazeon', 'man-with-leather-jacket-jeans-and-salomon-2388cabdbfec4c93aba0ccabd60029b1', 'sleeves of bomber jackets'],
  ] as const).map(([title, author, page, use]): Credit => ({
    title,
    author,
    license: 'CC BY 4.0',
    url: `https://sketchfab.com/3d-models/${page}`,
    use: `Your own arms and hands: ${use}`,
    changes: 'Redrawn over one common mesh with joints, marks of the original taken off, relief baked anew, dyed and painted for every person of the game.',
  })),
  ...([
    ['cargo aircraft', 'RizalHardi', 'cargo-aircraft-1706174dc8d54cccb07fe8176f9d53d3', 'the plane, with its four propellers'],
    ['Parachute - Low Poly', 'calebcram', 'parachute-low-poly-c6208b577e6b4d83a8bd5d5402ee485e', 'your own parachute'],
    ['Army Parachute', 'amaraklov', 'army-parachute-af52e08feebc4d94a244692212ac25bb', 'the parachute of a supply crate'],
    ['Ammo Box', 'murilojones', 'ammo-box-7769cee68de94d56ab1f15065091e917', 'the box of medium rounds'],
    ['Ammunition And First Aid Kit Pack', 'CGMeller', 'ammunition-and-first-aid-kit-pack-0a8390f8452646509cffddc304bc95db', 'the cartons of light rounds and shells'],
    ['Ammo Set', 'Guy in a Poncho', 'ammo-set-31b78afb6f544b0386d02be2d7aad5d8', 'loose rounds and shells beside the boxes'],
    ['FREE Old war ammo case WW1-WW2', 'remidoes3d', 'free-old-war-ammo-case-ww1-ww2-d5d50decc3464768ad979bbee29e51af', 'the wooden box of heavy rounds'],
    ['Vest Armor Holster LowPoly GameReady Pack', '00amza', 'vest-armor-holster-lowpoly-gameready-pack-7c41d35e505c4057abe60f89537408bd', 'vests of level 1 and 2'],
    ['Military Armor 3D Model', 'Exactly', 'military-armor-3d-model-7cab57de2b844a60a43af4fd8b61a4a4', 'vest of level 3'],
    ['Low Poly Game Ready Military Tactical Backpack', 'DanlyVostok', 'low-poly-game-ready-military-tactical-backpack-95a4fc7300584384b56ce3add58dbc9f', 'backpack of level 1'],
    ['Military Tactical Backpack', 'Liam3D', 'military-tactical-backpack-9fa2da2c42234b58896e8d23393cac24', 'backpack of level 2'],
    ['A.L.I.C.E Backpack with LC-2 Frame Set', 'SomeDude', 'alice-backpack-with-lc-2-frame-set-fbcbbb7fc57f47e3ac52e286fb324c37', 'backpack of level 3'],
    ['Military crate (game ready with open system)', 'Killian_Delias', 'military-crate-game-ready-with-open-system-819ffa35626044608f497dbb6e405afc', 'the supply crate, shut and open'],
  ] as const).map(([title, author, page, use]): Credit => ({
    title,
    author,
    license: 'CC BY 4.0',
    url: `https://sketchfab.com/3d-models/${page}`,
    use: `Battle Royale: ${use}`,
    changes: 'Brought to the size of the game, fewer triangles, smaller pictures, put together with others; one backpack dyed.',
  })),
  ...([
    ['Zombie', 'pxltiger', 'zombie-73ef58af341e46afba1da53366ed79cf', 'one of the infected (pale)', true],
    ['Zombie Soldier', 'Peter_D', 'zombie-soldier-176e930e63d144cc8f615b8dd3a8c74f', 'one of the infected (guard)', true],
    ['Zombie Hazmat', 'LxNazarov', 'zombie-hazmat-49b3b4307f6a4d2386fdb02354158d04', 'one of the infected (protective suit)', true],
    ['Zombie (Male 1)', 'LokitoBlu', 'zombie-male-1-f40dda49b8b94f2faedf58679f676763', 'one of the infected (man)', true],
    ['Zombie (Female 1)', 'LokitoBlu', 'zombie-female-1-ce037bf3c08e40eea92df46e4ec32b16', 'one of the infected (woman)', true],
    ['worker zombie', 'Frotaut', 'worker-zombie-5bc03acef0a84451be0b0e6f4f5c087f', 'one of the infected (docker)', true],
    ['Old Caffee Vending Machine', 'gorzi', 'old-caffee-vending-machine-eb605bea59574e43a6abc4109798d36d', 'the machines', false],
    ['Diesel Generator', 'usedm', 'diesel-generator-eeca52951b2848f79dcef7cc9854fa8f', 'the generator', false],
    ['Workbench', 'JJ Chalupnik', 'workbench-9634d6a81a494925a909512c8048f446', 'the bench', false],
    ['Old wooden chest', 'Yury Misiyuk', 'old-wooden-chest-45f93c78e5174036801bfb535c139ac7', 'the chest', false],
    ['Damaged wooden floor | Low-Poly |Game-Ready', 'kEam', 'damaged-wooden-floor-low-poly-game-ready-7ff4d3d795ab4f199d275a322f557b78', 'the boards at windows and doors', false],
    ['Brass Bell 3D Scan', 'Trey Brown', 'brass-bell-3d-scan-82a59a8d2fed401ea8a9681ce7cfc3b0', 'the bell one of the infected carries', false],
    ['Military crate (game ready with open system)', 'Killian_Delias', 'military-crate-game-ready-with-open-system-819ffa35626044608f497dbb6e405afc', 'the crate of grenades and plates', false],
  ] as const).map(([title, author, page, use, body]): Credit => ({
    title,
    author,
    license: 'CC BY 4.0',
    url: `https://sketchfab.com/3d-models/${page}`,
    use: `Night Watch: ${use}`,
    changes: body ? 'Brought to one size, fewer triangles, one picture each, joints of our own, recorded movements put on.' : 'Brought to the size of the game, fewer triangles, smaller pictures.',
  })),
  {
    title: 'Tactical FIRST AID KIT',
    author: 'Ruslan Koschey',
    license: 'CC BY 4.0',
    url: 'https://sketchfab.com/3d-models/tactical-first-aid-kit-011c33c121284bc88bb765a85511dae1',
    use: 'The first-aid pouch in your hand',
    changes: 'White cross on green in place of the red one, a front that opens, a lining and what is in it, baked anew at another size.',
  },
  {
    title: 'Medical Box',
    author: 'Ulan Cabanilla (Poly Haven)',
    license: 'CC0 1.0',
    url: 'https://polyhaven.com/a/medical_box',
    use: 'The medical box in your hand',
    changes: 'Lid and latch that open, a tray with bandage, compress and tools, own markings, baked anew.',
  },
  {
    title: 'MakeHuman base body',
    author: 'The MakeHuman team',
    license: 'CC0 1.0',
    url: 'http://www.makehumancommunity.org/',
    use: 'Your own arms and hands: the mesh beneath the scans',
    changes: 'Only hand and forearm, new joints, fitted to the scans.',
  },
  {
    title: 'Universal Animation Library (Standard)',
    author: 'Quaternius',
    license: 'CC0 1.0',
    url: 'https://quaternius.itch.io/universal-animation-library',
    use: 'Jumping, falling and the hand round a grip',
    changes: 'Three of 43 clips, carried over to the legs of our people.',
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
  ...SCANNED,
];

export const LICENSE_URL: Record<Credit['license'], string> = {
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'OFL 1.1': 'https://openfontlicense.org',
  'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  // the notice and the text have to come with the figures: they lie beside them
  MIT: `${import.meta.env.BASE_URL}assets/people/LICENSE.txt`,
};
