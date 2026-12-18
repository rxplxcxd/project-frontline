/**
 * Third-party asset credits shown in Settings → Credits. Required by CC BY 4.0 and kept in sync
 * with content/ASSET_LICENSES.md and content/asset-manifest.json (same commit as the asset).
 */
export interface Credit {
  title: string;
  author: string;
  license: 'CC BY 4.0' | 'CC0 1.0';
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
];

export const LICENSE_URL: Record<Credit['license'], string> = {
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
};
