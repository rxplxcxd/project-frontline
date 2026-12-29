import { TMAT, type MapDef, type MapLine, type Poi } from '@frontline/game-core';
import { getFile } from '../core/files';

/** Flat map colours per terrain material (sRGB), in the style of an operational map. */
const MAP_COL: [number, number, number][] = [];
const set = (i: number, hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  MAP_COL[i] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
set(TMAT.sand, '#e2d2a2');
set(TMAT.grass, '#8db060');
set(TMAT.rock, '#a39c90');
set(TMAT.mud, '#7c6a52');
set(TMAT.road, '#8d8d8b');
set(TMAT.pad, '#b9b7af');
set(TMAT.basalt, '#5b5451');
set(TMAT.lava, '#c8471c');
set(TMAT.forest, '#527a3c');
set(TMAT.field, '#b58f5c');
set(TMAT.crop, '#d6c26c');
set(TMAT.ballast, '#8b8378');
set(TMAT.dirt, '#b39674');

const ROAD_STYLE: Record<string, { fill: string; casing: string; min: number; dash?: number[] }> = {
  highway: { fill: '#f4cf6b', casing: '#8a6d2a', min: 2.4 },
  road: { fill: '#f3f0e7', casing: '#8f897d', min: 1.8 },
  street: { fill: '#ebe7de', casing: '#8f897d', min: 1.4 },
  dirt: { fill: '#c7ac83', casing: 'rgba(0,0,0,0)', min: 1.1, dash: [4, 3] },
};

export interface MapImage {
  canvas: HTMLCanvasElement | ImageBitmap;
  /** Pixels per metre. */
  scale: number;
  /** World x, z of the canvas origin (row = (z - oz) * scale, so north is down). */
  ox: number;
  oz: number;
  /** Of a map whose floors lie over each other: the one it shows (m). */
  floor?: number;
}

/**
 * Top-down map of a terrain map (Meridian Island): shaded relief coloured by ground, water by
 * depth, buildings, roads and rail (place names: drawLabels). Same layout as the arena
 * minimaps (canvas y grows with world z) so the HUD can use it unchanged.
 */
export function renderIslandMap(map: MapDef, px: number): MapImage & { canvas: HTMLCanvasElement } {
  const T = map.terrain!;
  const [sizeX, sizeZ] = size(map);
  const scale = px / Math.max(sizeX, sizeZ);
  const W = Math.ceil(sizeX * scale), H = Math.ceil(sizeZ * scale);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(W, H);
  const d = img.data;
  const e = Math.max(2, 1 / scale);
  // light from the north-west, a little above the horizon
  const lx = -0.55, ly = 0.65, lz = 0.52;
  for (let y = 0; y < H; y++) {
    const wz = T.z0 + (y + 0.5) / scale;
    for (let x = 0; x < W; x++) {
      const wx = T.x0 + (x + 0.5) / scale;
      const h = T.heightAt(wx, wz);
      const w = T.waterAt(wx, wz);
      let r: number, g: number, b: number;
      if (h < w - 0.05) {
        const depth = w - h;
        if (w > T.seaY + 0.05) {
          r = 64;
          g = 132;
          b = 182;
        } else {
          const k = Math.min(1, depth / 18);
          r = 96 + (28 - 96) * k;
          g = 186 + (84 - 186) * k;
          b = 196 + (128 - 196) * k;
        }
      } else {
        const ix = Math.round((wx - T.x0) / T.cell), iz = Math.round((wz - T.z0) / T.cell);
        const c = MAP_COL[T.m[iz * T.nx + ix]!] ?? MAP_COL[TMAT.grass]!;
        const nx = (T.heightAt(wx - e, wz) - T.heightAt(wx + e, wz)) / (2 * e);
        const nz = (T.heightAt(wx, wz - e) - T.heightAt(wx, wz + e)) / (2 * e);
        const inv = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
        const lit = (nx * lx + ly + nz * lz) * inv;
        const shade = Math.max(0.55, Math.min(1.25, 0.45 + lit * 0.75)) * (1 + Math.min(0.12, h / 1200));
        r = c[0] * shade;
        g = c[1] * shade;
        b = c[2] * shade;
      }
      const o = (y * W + x) * 4;
      d[o] = r;
      d[o + 1] = g;
      d[o + 2] = b;
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const X = (wx: number) => (wx - T.x0) * scale, Z = (wz: number) => (wz - T.z0) * scale;

  // buildings (roofs darker the taller they are)
  const roofs = map.boxes
    .filter((bx) => bx.vis !== 'invisible' && bx.vis !== 'chainlink' && bx.vis !== 'rail' && bx.max.y - bx.min.y > 2.4 && (bx.max.x - bx.min.x) * (bx.max.z - bx.min.z) > 4)
    .sort((a, c) => a.max.y - c.max.y);
  for (const bx of roofs) {
    const ground = T.heightAt((bx.min.x + bx.max.x) / 2, (bx.min.z + bx.max.z) / 2);
    const tall = Math.max(0, Math.min(1, (bx.max.y - ground) / 60));
    const v = Math.round(120 - tall * 55);
    ctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
    ctx.fillRect(X(bx.min.x), Z(bx.min.z), Math.max(1, (bx.max.x - bx.min.x) * scale), Math.max(1, (bx.max.z - bx.min.z) * scale));
  }

  // roads (casing first, then fill, widest kinds last so junctions read cleanly) and rail
  const roads = (map.lines ?? []).filter((l) => l.kind !== 'river' && l.kind !== 'rail');
  const path = (l: MapLine) => {
    ctx.beginPath();
    l.pts.forEach(([x, z], i) => (i ? ctx.lineTo(X(x), Z(z)) : ctx.moveTo(X(x), Z(z))));
  };
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const order = ['dirt', 'street', 'road', 'highway'];
  for (const pass of ['casing', 'fill'] as const)
    for (const kind of order)
      for (const l of roads.filter((r) => r.kind === kind)) {
        const st = ROAD_STYLE[kind]!;
        const wpx = Math.max(st.min, (typeof l.width === 'number' ? l.width : 8) * scale);
        path(l);
        if (pass === 'casing') {
          ctx.setLineDash([]);
          ctx.strokeStyle = st.casing;
          ctx.lineWidth = wpx + 1.2;
        } else {
          ctx.setLineDash(st.dash ?? []);
          ctx.strokeStyle = st.fill;
          ctx.lineWidth = wpx;
        }
        ctx.stroke();
      }
  for (const l of (map.lines ?? []).filter((r) => r.kind === 'rail')) {
    path(l);
    ctx.setLineDash([]);
    ctx.strokeStyle = '#3d3d3f';
    ctx.lineWidth = Math.max(1.6, 4 * scale);
    ctx.stroke();
    path(l);
    ctx.setLineDash([Math.max(3, 12 * scale), Math.max(3, 12 * scale)]);
    ctx.strokeStyle = '#e9e9e6';
    ctx.lineWidth = Math.max(0.8, 2 * scale);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  return { canvas: cv, scale, ox: T.x0, oz: T.z0 };
}

const size = ({ terrain: T }: MapDef): [number, number] => [(T!.nx - 1) * T!.cell, (T!.nz - 1) * T!.cell];

/** The same from the file that ships with the game (tools/look/cards.mjs): drawing it takes a phone seconds. */
export async function loadIslandMap(map: MapDef, base: string): Promise<MapImage> {
  try {
    const canvas = await createImageBitmap(await getFile(`${base}assets/maps/${map.id}.plan.webp`));
    return { canvas, scale: Math.max(canvas.width, canvas.height) / Math.max(...size(map)), ox: map.terrain!.x0, oz: map.terrain!.z0 };
  } catch (e) {
    console.warn('[map] drawn here:', e);
    return renderIslandMap(map, 1720);
  }
}

/** Place names and objective markers, for a canvas the caller has already oriented north-up. */
export function drawLabels(ctx: CanvasRenderingContext2D, map: MapDef, X: (x: number) => number, Z: (z: number) => number, px: number, nameIf: (p: Poi) => boolean = () => true): void {
  const base = Math.max(9, px / 95);
  for (const p of map.pois ?? []) {
    const x = X(p.x), y = Z(p.z);
    const size = p.minor ? base * 0.78 : base;
    ctx.font = `700 ${size}px "Arial Narrow", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (p.objective) {
      ctx.fillStyle = '#ffd15a';
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y - size * 0.55);
      ctx.lineTo(x + size * 0.4, y);
      ctx.lineTo(x, y + size * 0.55);
      ctx.lineTo(x - size * 0.4, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    if (!nameIf(p)) continue;
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2.5, size * 0.28);
    ctx.strokeStyle = 'rgba(10,16,22,0.85)';
    ctx.fillStyle = p.minor ? '#e9efe9' : '#ffffff';
    const ty = y + (p.objective ? size * 1.15 : 0);
    ctx.strokeText(p.name, x, ty);
    ctx.fillText(p.name, x, ty);
  }
}
