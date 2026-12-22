/**
 * The library's models outside the buildings: aircraft on the apron, trains in the yard, boats,
 * parked cars, plant in the quarry, camps, shop shutters, shrubs. Everything is checked against
 * slopes, water, roads, doors, loot, spawns, the map's boxes and what already stands there.
 */
import { planSites, rng, SHED_THEMES, windowSpans, type Box, type MapDef } from '../../packages/game-core/src/index.js';
import type { Catalog, Item } from './catalog.js';
import { extent, hits, type Aabb, type Placed } from './space.js';

export interface Ctx {
  map: MapDef;
  cat: Catalog;
  near: (a: Aabb) => Box[];
  loot: { x: number; y: number; z: number }[];
  used: (id: string) => number;
  note: (id: string) => void;
}

type Rect = [number, number, number, number];
interface Opt {
  /** Free space around, to other pieces and to walls. */
  gap?: number;
  /** Most the ground may rise under the piece (metres); it then sits at the lowest corner. */
  rise?: number;
  /** Distance kept from the edge of a road; null = may stand on it. */
  road?: number | null;
  solid?: boolean;
  /** Fixed height of the foot instead of the ground. */
  y?: number;
  /** Sits this much below the ground (rocks, roots). */
  sink?: number;
  /** Floats: water is what it needs. */
  float?: boolean;
  lay?: 0 | 1 | 2;
  v?: number;
  /** Fixed to a wall: touching it is right. */
  wall?: boolean;
}

const DEG = Math.PI / 180;

export function outdoors(c: Ctx): Placed[] {
  const { map } = c;
  const T = map.terrain!;
  const out: Placed[] = [];
  const r = rng(48611);
  const sites = planSites();
  const PLACE = (p: string): Item[] => c.cat.byPlace.get(p) ?? [];

  // ---- lookups
  const G = 24;
  const grid = new Map<string, Placed[]>();
  const cells = (a: Aabb, f: (k: string) => void) => {
    for (let i = Math.floor(a.x0 / G); i <= Math.floor(a.x1 / G); i++) for (let j = Math.floor(a.z0 / G); j <= Math.floor(a.z1 / G); j++) f(`${i}_${j}`);
  };
  const lines = (map.lines ?? []).filter((l) => l.kind !== 'river').map((l) => ({ kind: l.kind, hw: (l.width as number) / 2, pts: l.pts }));
  /** Distance from the edge of the nearest road (negative on it). */
  const roadGap = (x: number, z: number, rail = true): number => {
    let best = Infinity;
    for (const l of lines) {
      if (!rail && l.kind === 'rail') continue;
      for (let i = 0; i < l.pts.length - 1; i++) {
        const [ax, az] = l.pts[i]!, [bx, bz] = l.pts[i + 1]!;
        if (x < Math.min(ax, bx) - 60 || x > Math.max(ax, bx) + 60 || z < Math.min(az, bz) - 60 || z > Math.max(az, bz) + 60) continue;
        const vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
        best = Math.min(best, Math.hypot(x - ax - vx * t, z - az - vz * t) - l.hw);
      }
    }
    return best;
  };
  /** Kept clear: in front of doors and gates, at ladders, spawns and loot. */
  const keep: Aabb[] = [];
  const clear = (x0: number, z0: number, x1: number, z1: number, y0 = -50, y1 = 400) => keep.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), y0, y1 });
  for (const s of sites) {
    if (s.kind === 'block') continue;
    const shed = s.kind === 'shed', deep = shed ? 14 : 3.2;
    const zside = s.door.endsWith('z'), sg = s.door.startsWith('+') ? 1 : -1;
    const wide = shed ? (zside ? s.w : s.d) * 0.38 : 1.5;
    if (zside) clear(s.x - wide, s.z + (sg * s.d) / 2, s.x + wide, s.z + sg * (s.d / 2 + deep));
    else clear(s.x + (sg * s.w) / 2, s.z - wide, s.x + sg * (s.w / 2 + deep), s.z + wide);
    if (shed) {
      // the small doors in the other walls
      if (zside) { clear(s.x - s.w / 2 - 2.5, s.z - 1.5, s.x + s.w / 2 + 2.5, s.z + 1.5); clear(s.x - 1.5, s.z - sg * s.d / 2, s.x + 1.5, s.z - sg * (s.d / 2 + 2.5)); }
      else { clear(s.x - 1.5, s.z - s.d / 2 - 2.5, s.x + 1.5, s.z + s.d / 2 + 2.5); clear(s.x - sg * s.w / 2, s.z - 1.5, s.x - sg * (s.w / 2 + 2.5), s.z + 1.5); }
    }
  }
  for (const v of map.volumes) if (v.kind === 'ladder') clear(v.min.x - 1.3, v.min.z - 1.3, v.max.x + 1.3, v.max.z + 1.3);
  for (const s of map.stairs ?? []) { const w = s.width / 2 + 1, L = s.run + 1.6; if (s.dir.endsWith('x')) clear(s.x - (s.dir[0] === '-' ? L : 1.6), s.z - w, s.x + (s.dir[0] === '+' ? L : 1.6), s.z + w, Math.min(s.y0, s.y1) - 1, Math.max(s.y0, s.y1) + 2); else clear(s.x - w, s.z - (s.dir[0] === '-' ? L : 1.6), s.x + w, s.z + (s.dir[0] === '+' ? L : 1.6), Math.min(s.y0, s.y1) - 1, Math.max(s.y0, s.y1) + 2); }
  for (const s of map.spawns) clear(s.pos.x - 2.5, s.pos.z - 2.5, s.pos.x + 2.5, s.pos.z + 2.5);
  for (const h of map.hotspots ?? []) clear(h.x - 1.2, h.z - 1.2, h.x + 1.2, h.z + 1.2);
  for (const l of c.loot) clear(l.x - 0.7, l.z - 0.7, l.x + 0.7, l.z + 0.7, l.y - 1, l.y + 2);
  const keepGrid = new Map<string, Aabb[]>();
  for (const k of keep) cells(k, (q) => (keepGrid.get(q) ?? keepGrid.set(q, []).get(q)!).push(k));

  /** Ground including flat decks on it (apron slab, quay, plaza). */
  const ground = (x: number, z: number): number => {
    let y = T.heightAt(x, z);
    const g = y;
    for (const b of c.near({ x0: x - 0.01, x1: x + 0.01, z0: z - 0.01, z1: z + 0.01, y0: g - 0.6, y1: g + 0.7 })) if (b.max.y <= g + 0.7 && b.max.y > y && b.max.x - b.min.x > 4 && b.max.z - b.min.z > 2.5) y = b.max.y;
    return y;
  };

  const boxOf = (it: Item, v: number, x: number, y: number, z: number, rot: number, lay: 0 | 1 | 2 = 0): Aabb => {
    const e = extent(it, v, rot, lay);
    return { x0: x - e.w / 2, x1: x + e.w / 2, y0: y, y1: y + e.h, z0: z - e.d / 2, z1: z + e.d / 2 };
  };

  function put(it: Item, x: number, z: number, rot: number, o: Opt = {}): Placed | null {
    const v = o.v ?? Math.floor(r() * it.v.length), lay = o.lay ?? 0, gap = o.gap ?? 1.4;
    const solid = o.solid ?? it.v[v]!.d[1] > 0.35;
    const e = extent(it, v, rot, lay), hx = e.w / 2, hz = e.d / 2;
    const pts: [number, number][] = [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]];
    let y = o.y;
    if (y === undefined) {
      let lo = Infinity, hi = -Infinity;
      for (const [a, b] of pts) {
        const g = ground(x + a * hx * 0.9, z + b * hz * 0.9);
        lo = Math.min(lo, g);
        hi = Math.max(hi, g);
      }
      if (hi - lo > (o.rise ?? 0.22)) return null;
      y = (o.rise ?? 0) > 0.3 ? lo : (lo + hi) / 2 - 0.02;
      if (!o.float) for (const [a, b] of pts) if (T.waterAt(x + a * hx, z + b * hz) > T.heightAt(x + a * hx, z + b * hz) - 0.1) return null;
    }
    y -= o.sink ?? 0;
    if (o.road !== null) for (const [a, b] of pts) if (roadGap(x + a * hx, z + b * hz) < (o.road ?? 0.6)) return null;
    const box = boxOf(it, v, x, y, z, rot, lay);
    if (o.wall && T.heightAt(x, z) > box.y0 + 1.6) return null;
    const wide: Aabb = { x0: box.x0 - gap, x1: box.x1 + gap, y0: box.y0 + 0.12, y1: box.y1, z0: box.z0 - gap, z1: box.z1 + gap };
    let bad = false;
    cells(wide, (k) => {
      if (bad) return;
      if (solid) for (const q of keepGrid.get(k) ?? []) if (hits(box, q)) bad = true;
      for (const q of grid.get(k) ?? []) if (hits(box, q.box, gap)) bad = true;
    });
    if (bad) return null;
    const own = o.wall ? -0.006 : solid ? gap : 0.02;
    if (c.near({ ...wide, x0: box.x0 - own, x1: box.x1 + own, z0: box.z0 - own, z1: box.z1 + own }).some((b) => b.max.y > box.y0 + 0.12)) return null;
    const p: Placed = { it, v, x, y, z, rot: ((Math.round(rot) % 360) + 360) % 360, lay, solid, room: -1, box };
    out.push(p);
    cells(box, (k) => (grid.get(k) ?? grid.set(k, []).get(k)!).push(p));
    c.note(it.id);
    return p;
  }

  const size = (i: Item) => i.v[0]!.d[0] * i.v[0]!.d[2];
  const inRect = (q: Rect): [number, number] => [q[0] + r() * (q[2] - q[0]), q[1] + r() * (q[3] - q[1])];
  /** Every model of a place (big ones first) somewhere in its yards, `n` times over. */
  function yard(items: Item[], rects: Rect[], n: number | ((i: Item) => number), o: Opt & { rots?: number[]; tries?: number } = {}): Item[] {
    const left: Item[] = [];
    const area = rects.map((q) => (q[2] - q[0]) * (q[3] - q[1])), sum = area.reduce((a, b) => a + b, 0);
    for (const it of [...items].sort((a, b) => size(b) - size(a) || (a.id < b.id ? -1 : 1))) {
      const times = typeof n === 'function' ? n(it) : n;
      for (let k = 0; k < times; k++) {
        let ok = false;
        for (let t = 0; t < (o.tries ?? 260) && !ok; t++) {
          let w = r() * sum, i = 0;
          while (i < rects.length - 1 && w > area[i]!) w -= area[i++]!;
          const [x, z] = inRect(rects[i]!);
          const rots = o.rots ?? [0, 90, 180, 270];
          ok = !!put(it, x, z, rots[Math.floor(r() * rots.length)]! + (o.rots ? 0 : (r() - 0.5) * 6), o);
        }
        if (!ok && k === 0) left.push(it);
      }
    }
    return left;
  }
  const least = (items: Item[], bias = 1.2): Item => items.reduce((a, b) => (c.used(a.id) + rnd(a) * bias <= c.used(b.id) + rnd(b) * bias ? a : b));
  const rnd = (i: Item) => { void i; return r(); };
  const named = (p: string, re: RegExp) => PLACE(p).filter((i) => re.test(i.name));

  // ---- the apron: aircraft in rows, noses to the taxiway, room to taxi between them
  {
    const planes = PLACE('apron').filter((i) => size(i) > 60 && !/fuel_store|landing_pad|balloon/.test(i.name)).sort((a, b) => b.v[0]!.d[0] - a.v[0]!.d[0]);
    const X0 = 1268, X1 = 1347, Z0 = -770, Z1 = -238;
    const rows: { h: number; list: Item[] }[] = [];
    let row: Item[] = [], h = 0, len = 0;
    for (const it of planes) {
      const [w, , d] = it.v[0]!.d;
      if (row.length && len + d + 7 > X1 - X0) (rows.push({ h, list: row }), (row = []), (h = 0), (len = 0));
      row.push(it);
      h = Math.max(h, w);
      len += d + 7;
    }
    if (row.length) rows.push({ h, list: row });
    const gap = Math.min(26, (Z1 - Z0 - rows.reduce((s, q) => s + q.h, 0)) / rows.length);
    let z = Z0 + gap / 2;
    const missed: Item[] = [];
    // big rows at the far end by the hangars, small aircraft by the terminal
    for (const q of rows) {
      let x = X1;
      for (const it of q.list) {
        const d = it.v[0]!.d[2];
        if (!put(it, x - d / 2, z + q.h / 2, /^sf_helicopter$/.test(it.id) ? 0 : 90, { gap: 1.5, road: null, rise: 0.4 })) missed.push(it);
        x -= d + 7;
      }
      z += q.h + gap;
    }
    yard(missed, [[1258, Z0, 1347, Z1]], 1, { gap: 1.2, road: null, rise: 0.4, rots: [90], tries: 3000 });
    const pad = named('apron', /landing_pad/), grass: Rect[] = [[1150, -800, 1206, -240], [1455, -780, 1530, 60], [1262, -225, 1345, 30]];
    yard(pad, grass, 2, { rise: 0.6, solid: false });
    yard(named('apron', /balloon|fuel_store/), grass, 1, { rise: 0.6 });
    yard(PLACE('apron').filter((i) => size(i) <= 60 && !/landing_pad/.test(i.name)), [[1256, Z0, 1350, Z1]], (i) => (/luggage/.test(i.name) ? 6 : /ground_power|tug/.test(i.name) ? 4 : 2), { road: null, gap: 1.5 });
  }

  // ---- the freight yard: three trains and a set of stabled units, all on the rails
  {
    const L = (re: RegExp) => named('railyard', re);
    const tracks: [number, RegExp[]][] = [
      [20, [/^electric_freight/, /bogie_tank/, /bogie_tank/, /covered_hopper/, /ballast_hopper/, /ballast_hopper/, /covered_hopper/]],
      [35, [/^diesel_electric/, /double_stack_well_wagon_loaded/, /double_stack_well_wagon$/, /intermodal/, /double_stack_well_wagon_loaded/, /intermodal/]],
      [65, [/high_speed/, /commuter/, /commuter/, /tram_train/]],
      [80, [/^diesel_electric/, /autorack/, /autorack/, /bogie_tank/, /autorack/, /ballast_hopper/]],
    ];
    tracks.forEach(([z, train], k) => {
      let x = [-884, -870, -880, -866][k]!;
      train.forEach((re, i) => {
        const it = L(re)[0];
        if (!it) return;
        const d = it.v[0]!.d[2];
        for (let t = 0; t < 60; t++) {
          if (x + d > -545) return;
          const p = put(it, x + d / 2, z, i === 0 ? 270 : r() < 0.5 ? 90 : 270, { gap: 0.5, road: null, rise: 0.6, y: T.heightAt(-720, 60) + 0.3 });
          if (p && roadGap(x, z, false) > 1.5 && roadGap(x + d, z, false) > 1.5 && roadGap(x + d / 2, z, false) > 4) return void (x += d + 0.75);
          if (p) (out.pop(), cells(p.box, (q) => grid.get(q)!.pop()));
          x += 4;
        }
      });
    });
  }

  // ---- boats and seaplanes: moored at the piers, at anchor off the beaches
  {
    const sea = T.seaY;
    const DRAFT: [RegExp, number][] = [[/tug/, 2.6], [/dutch_ship/, 3.6], [/cruiser_with_fly/, 0.95], [/cabin_cruiser/, 0.6], [/fishing/, 0.55], [/wakeboard/, 0.5], [/rib/, 0.4], [/pontoon_leisure/, 0.42], [/hydroplane|sprint/, 0.3], [/floatplane/, 0.45], [/flying_boat/, 0.7], [/hovercraft/, 0.12], [/pontoon_bridge/, 0.45], [/sea_marker/, 1.6], [/buoy/, 0.9]];
    const boats = PLACE('water').filter((i) => !/pier/.test(i.name));
    const berths: [number, number, number][] = [];
    for (const px of [840, 1140]) for (const s of [-1, 1]) for (const z of [-1206, -1222, -1238, -1252]) berths.push([px + s * 9.2, z, 0]);
    for (const s of [-1, 1]) for (const z of [-1190, -1202, -1214, -1226]) berths.push([-1140 + s * 4.6, z, 180]);
    const open: Rect[] = [[-1330, -1420, -960, -1250], [640, -1420, 1260, -1290], [1180, -1320, 1320, -1190], [-420, -1420, -140, -1300], [-1700, -1100, -1400, -700], [1500, -500, 1640, 100]];
    const float = (it: Item, x: number, z: number, rot: number, gap: number, level = sea): Placed | null => {
      const dr = DRAFT.find(([re]) => re.test(it.name))?.[1] ?? 0.4, e = extent(it, 0, rot);
      for (const [a, b] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) if (T.waterAt(x + a! * e.w * 0.5, z + b! * e.d * 0.5) - T.heightAt(x + a! * e.w * 0.5, z + b! * e.d * 0.5) < dr + 0.35) return null;
      return put(it, x, z, rot, { y: level - dr, gap, float: true, road: null, solid: true });
    };
    const small = boats.filter((i) => !/dutch|marker|buoy|plane|flying|tug|pontoon_bridge/.test(i.name)).sort((a, b) => size(b) - size(a));
    berths.forEach(([x, z, rot], k) => {
      if (r() < 0.2) return;
      const it = small[k % small.length]!;
      const side = Math.sign(x - (x > 0 ? (x < 990 ? 840 : 1140) : -1140)), w = it.v[0]!.d[0];
      float(it, x + side * (w / 2 - 1.6), z, rot + (r() < 0.5 ? 180 : 0), 0.35);
    });
    for (const it of boats) for (let k = 0; k < (/buoy|marker/.test(it.name) ? 7 : /dutch|tug/.test(it.name) ? 1 : 2); k++) for (let t = 0; t < 120; t++) { const [x, z] = inRect(open[Math.floor(r() * open.length)]!); if (float(it, x, z, r() * 360, 4)) break; }
    // the pond at Lakeside
    for (let k = 0; k < 5; k++) for (let t = 0; t < 40; t++) { const x = 890 + (r() - 0.5) * 170, z = -580 + (r() - 0.5) * 120; if (float(small[small.length - 1 - (k % 3)]!, x, z, r() * 360, 3, T.waterAt(x, z))) break; }
  }

  // ---- working yards
  yard(PLACE('quay'), [[806, -1184, 1156, -955], [1156, -1130, 1240, -965]], (i) => (/crane|gantry|caisson/.test(i.name) ? 1 : 2), { gap: 1.5, rise: 0.35, tries: 900 });
  yard(PLACE('quarry_yard'), [[805, 425, 995, 615]], (i) => (size(i) > 60 ? 1 : 2), { gap: 1.8, rise: 1.0, tries: 700 });
  yard(PLACE('farmyard'), [[452, 10, 560, 84], [585, 85, 660, 150], [450, -80, 520, 0], [380, 60, 440, 110]], 1, { gap: 1.4, rise: 0.5, tries: 500 });
  yard(named('farmyard', /tract|harvester|baler|sprayer|tedder|drill|cultivator|tanker/), [[300, -150, 740, 180]], 2, { gap: 3, rise: 0.8, tries: 200, road: 3 });
  yard(PLACE('power_yard'), [[-436, -1236, -130, -1098], [330, 560, 400, 660], [-20, 640, 50, 720]], (i) => (size(i) > 25 ? 1 : 3), { gap: 1.6, rise: 0.6, tries: 600 });
  yard(PLACE('petrol').filter((i) => !/pump_four|twin_hose/.test(i.name)), [[-160, 268, -62, 345]], (i) => (size(i) > 60 ? 1 : 2), { gap: 1.6, rise: 0.8, tries: 700 });
  for (const [i, dx] of [[0, -5], [1, 5], [0, -5], [1, 5]].entries()) { const it = named('petrol', /pump_four|twin_hose/)[dx[0]! % 2]; if (it) put(it, -110 + dx[1]!, i < 2 ? 298.6 : 301.4, 90, { gap: 0.2, rise: 0.5 }); }
  const depots: Rect[] = [[-1346, -391, -1194, -269], [-900, 90, -560, 128], [810, -1035, 1010, -962], [-430, -1110, -200, -1075], [-880, 88, -540, 92]];
  yard(PLACE('depot_yard').filter((i) => !/chainlink|mesh_fence/.test(i.name)), depots, (i) => (size(i) > 30 ? 1 : 2), { gap: 1.6, rise: 0.4, tries: 600 });

  // ---- emergency services beside their buildings
  const beside = (site: number, items: Item[], n: number) => {
    const s = sites[site];
    if (s) yard(items, [[s.x - s.w / 2 - 14, s.z - s.d / 2 - 14, s.x + s.w / 2 + 14, s.z + s.d / 2 + 14]], n, { gap: 1, rise: 0.6, road: 0.1, tries: 400 });
  };
  beside(16, PLACE('fire_station'), 1);
  beside(82, PLACE('clinic_yard'), 1);
  beside(70, PLACE('clinic_yard'), 1);
  beside(69, PLACE('police_yard'), 2);

  // ---- military posts
  {
    const posts: Rect[] = [[1084, -6, 1256, 126], [-668, 1073, -532, 1187], [-130, 945, -30, 1040], [524, -1112, 556, -1058]];
    const kit = PLACE('military_yard').filter((i) => !/modular_fort/.test(i.name));
    yard(kit, posts, (i) => (/sandbag|pallet|fence_panel/.test(i.name) ? 8 : size(i) > 30 ? 1 : 2), { gap: 1.5, rise: 0.6, tries: 500 });
    yard(named('highway', /concrete_road_barrier/), [[1040, 40, 1300, 80]], 10, { gap: 1.4, rise: 0.4, rots: [80, 90, 100], road: null, tries: 80 });
  }

  // ---- parked cars at the kerbs, wrecks, street furniture
  const streets = lines.filter((l) => l.kind === 'street');
  const cars = PLACE('street').filter((i) => /car|saloon|coupe|hatch|mpv|suv|crossover|pickup|rancher|conquer|lightbody|van|racer|cruiser|sidecar|sports/.test(i.name) && !/crashed|burn|burned|kiosk|coffeecart/.test(i.name) && size(i) > 0.8);
  const wrecks = PLACE('street').filter((i) => /crashed|burn/.test(i.name));
  const furniture = PLACE('street').filter((i) => size(i) < 9 && !cars.includes(i) && !/lamp|manhole|barrier|crashed|burn|ev_charging/.test(i.name));
  const lamps = named('street', /^street_lamp_01$/);
  const alongLine = (pts: [number, number][], step: number, f: (x: number, z: number, dx: number, dz: number, s: number) => void) => {
    let s0 = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i]!, [bx, bz] = pts[i + 1]!, L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
      for (let s = step - (s0 % step); s < L; s += step) f(ax + dx * s, az + dz * s, dx, dz, s0 + s);
      s0 += L;
    }
  };
  /** Distance to the nearest other street's middle line: parked cars stay out of crossings. */
  const crossing = (x: number, z: number, own: (typeof lines)[0]): number => {
    let best = Infinity;
    for (const l of lines) {
      if (l === own) continue;
      for (let i = 0; i < l.pts.length - 1; i++) {
        const [ax, az] = l.pts[i]!, [bx, bz] = l.pts[i + 1]!, vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
        best = Math.min(best, Math.hypot(x - ax - vx * t, z - az - vz * t) - l.hw);
      }
    }
    return best;
  };
  const yawOf = (dx: number, dz: number) => Math.atan2(dx, dz) / DEG;
  for (const l of streets) {
    alongLine(l.pts, 6.6, (x, z, dx, dz) => {
      for (const s of [1, -1]) {
        if (crossing(x, z, l) < 7) continue;
        const roll = r();
        // right-hand traffic: the car on each side points with its lane
        const px = dz * s, pz = -dx * s, rot = yawOf(dx * s, dz * s);
        if (roll < 0.17) { const it = least(cars), w = it.v[0]!.d[0]; put(it, x + px * (l.hw - 0.25 - w / 2), z + pz * (l.hw - 0.25 - w / 2), rot, { road: null, gap: 0.55, rise: 0.35 }); }
        else if (roll < 0.182) { const it = least(wrecks); put(it, x + px * (l.hw - 2), z + pz * (l.hw - 2), rot + (r() - 0.5) * 80, { road: null, gap: 0.8, rise: 0.4 }); }
      }
    });
    alongLine(l.pts, 30, (x, z, dx, dz, s) => {
      const side = Math.round(s / 30) % 2 ? 1 : -1;
      if (lamps[0] && crossing(x, z, l) > 3) put(lamps[0], x + dz * side * (l.hw + 0.9), z - dx * side * (l.hw + 0.9), yawOf(-dz * side, dx * side) + 90, { gap: 0.4, rise: 0.4, road: null });
    });
    alongLine(l.pts, 11, (x, z, dx, dz) => {
      for (const s of [1, -1]) {
        if (r() > 0.34 || crossing(x, z, l) < 3) continue;
        const it = least(furniture), d = it.v[0]!.d[2];
        put(it, x + dz * s * (l.hw + 0.7 + d / 2), z - dx * s * (l.hw + 0.7 + d / 2), yawOf(-dz * s, dx * s), { gap: 0.7, rise: 0.35, road: 0.25 });
      }
    });
    const hole = named('street', /manhole/)[0];
    if (hole) alongLine(l.pts, 47, (x, z, dx, dz) => void put(hole, x + dz * 1.6, z - dx * 1.6, 0, { road: null, gap: 0.2, rise: 0.4, solid: false, sink: 0.055 }));
  }
  yard(PLACE('street').filter((i) => size(i) < 40), [[-195, -398, -132, -322], [40, -290, 110, -212], [210, -530, 270, -430]], (i) => (cars.includes(i) || wrecks.includes(i) ? 0 : 1), { gap: 1.3, rise: 0.4, tries: 160 });
  // a car by every other house in the villages and at the outlying buildings
  for (const [i, s] of sites.entries()) {
    if (s.kind === 'block' || s.kind === 'tower' || (s.x > -330 && s.x < 310 && s.z > -690 && s.z < -180) || SHED_THEMES[i] === 'hangar') continue;
    if (r() < 0.55) yard([least(cars)], [[s.x - s.w / 2 - 9, s.z - s.d / 2 - 9, s.x + s.w / 2 + 9, s.z + s.d / 2 + 9]], 1, { gap: 0.9, rise: 0.4, tries: 80 });
  }

  // ---- along the highways and country roads
  {
    const wreck = named('highway', /truck|sedan|pickup|car_shell/), phone = named('highway', /emergency_telephone/)[0], barrier = named('highway', /road_barrier/), pole = named('highway', /electricity_poles/)[0];
    const gantry = named('highway', /gantry/)[0];
    for (const l of lines.filter((q) => q.kind === 'highway' || q.kind === 'road')) {
      const hi = l.kind === 'highway';
      alongLine(l.pts, hi ? 85 : 130, (x, z, dx, dz) => {
        if (crossing(x, z, l) < 12) return;
        const s = r() < 0.5 ? 1 : -1, it = least(wreck), w = it.v[0]!.d[0];
        if (r() < 0.7) put(it, x + dz * s * (l.hw + w / 2 - (hi ? 1.2 : -0.6)), z - dx * s * (l.hw + w / 2 - (hi ? 1.2 : -0.6)), yawOf(dx * s, dz * s) + (r() - 0.5) * 50, { road: null, gap: 1, rise: 0.6 });
      });
      if (pole) alongLine(l.pts, 46, (x, z, dx, dz) => { if (crossing(x, z, l) > 10) put(pole, x + dz * (l.hw + 5), z - dx * (l.hw + 5), yawOf(dx, dz), { v: 1, gap: 0.8, rise: 1.4, road: 2 }); });
      if (hi && phone) alongLine(l.pts, 290, (x, z, dx, dz) => void put(phone, x - dz * (l.hw + 1), z + dx * (l.hw + 1), yawOf(dz, -dx), { gap: 0.6, rise: 0.6, road: 0.5 }));
      if (hi) alongLine(l.pts, 330, (x, z, dx, dz) => { for (let k = 0; k < 4; k++) { const it = least(barrier); put(it, x + dx * k * 2.4 + dz * (l.hw - 0.9 - k * 0.5), z + dz * k * 2.4 - dx * (l.hw - 0.9 - k * 0.5), yawOf(dx, dz) + 90 + (r() - 0.5) * 16, { road: null, gap: 0.2, rise: 0.5 }); } });
      if (hi && gantry) alongLine(l.pts, 620, (x, z, dx, dz) => void put(gantry, x + dz * (l.hw - 2.6), z - dx * (l.hw - 2.6), yawOf(-dx, -dz), { road: null, gap: 0.5, rise: 1.2 }));
    }
    yard(named('highway', /canopy|picnic|weather/), [[-1420, 262, -700, 300], [320, 262, 560, 300], [820, 70, 1060, 140], [-1180, 380, -1000, 620]], 2, { gap: 2, rise: 0.9, tries: 500 });
  }

  // ---- the outside walls: shutters and boarded shop fronts on the closed blocks, coolers, lamps
  {
    const F = (re: RegExp) => named('facade', re);
    const shutters = F(/rollershutter_window/), gates = F(/rollershutter_door|large_iron_gate/), cool = F(/aircon|air_conditioner/), lamp = F(/wall_lamp|security_light/), stairs = F(/fire_escape/), gutter = F(/gutter/), rest = F(/hose|latch|cables|airduct|pipes/);
    /** Hangs a model on a wall: `u` along it from the middle, `h` above the ground. */
    const wall = (s: (typeof sites)[0], side: string, it: Item, u: number, h: number, v = 0, solid = false): Placed | null => {
      const [, , d] = it.v[v]!.d, z = side.endsWith('z'), sg = side.startsWith('+') ? 1 : -1;
      const out2 = (z ? s.d : s.w) / 2 + d / 2 + 0.01;
      const x = s.x + (z ? u : sg * out2), zz = s.z + (z ? sg * out2 : u);
      return put(it, x, zz, z ? (sg > 0 ? 0 : 180) : sg > 0 ? 90 : 270, { y: T.heightAt(s.x, s.z) + 0.15 + h, gap: 0.02, road: null, v, solid, wall: true });
    };
    for (const s of sites) {
      if (s.kind === 'shed' || s.kind === 'hall') continue;
      const block = s.kind === 'block', wst = 4.2;
      for (const side of ['-z', '+z', '-x', '+x']) {
        const L = side.endsWith('z') ? s.w : s.d, door = side === s.door;
        if (block) {
          // closed buildings: doors and shutters at street level, windows above are the facade's own
          for (let u = -L / 2 + 2; u < L / 2 - 1.6; u += 3.4) {
            const roll = r();
            if (roll < 0.34) wall(s, side, least(shutters), u, 0.9, r() < 0.5 ? 0 : 1);
            else if (roll < 0.52) wall(s, side, least(gates), u, 0, 0, true);
            else if (roll < 0.6) wall(s, side, least(rest), u, 0.6 + r(), 0);
          }
          if (stairs[0] && L > 12 && (s.h ?? 0) > 9 && r() < 0.35) wall(s, side, stairs[0], (r() - 0.5) * (L - 6), 2.7, 0);
        } else {
          const base = side.endsWith('z') ? s.x : s.z, at = door ? base : undefined;
          const spans = windowSpans(base - L / 2, base + L / 2, wst, at).map((q) => (q.a + q.b) / 2 - base);
          const floors = Math.max(1, s.floors);
          for (const u of spans) for (let f = 0; f < floors; f++) if (r() < 0.09) wall(s, side, least(cool), u + (r() < 0.5 ? 1.6 : -1.6), f * 3.2 + 0.75);
          if (door && r() < 0.8) wall(s, side, least(lamp), 1.15, 2.05);
        }
        if (gutter[0] && r() < 0.3) for (let h = 0.4; h < Math.min(12, (s.h ?? s.floors * 3.2)) - 1.2; h += 1.0) wall(s, side, gutter[0], -L / 2 + 0.35, h, 2);
      }
    }
    // porches in front of houses that have the room
    const porch = PLACE('facade').filter((i) => /vestibule/.test(i.name))[0];
    void porch;
  }

  // ---- camps: a fire, tents and gear around it
  {
    const kit = PLACE('survivor_camp'), fires = kit.filter((i) => /fire_pit|split_log_fire|barrel_stove/.test(i.name)), tents = kit.filter((i) => /tent|lean_to|ridge_tarp/.test(i.name)), gear = kit.filter((i) => !fires.includes(i) && !tents.includes(i));
    const woods: [number, number, number][] = [[-1040, 690, 260], [-1000, 900, 200], [-300, 780, 160], [600, 760, 160], [1180, 420, 200], [-1100, -560, 200], [420, -760, 180], [-640, 500, 220], [-1400, 850, 160], [500, 980, 200]];
    for (let n = 0; n < 16; n++) {
      const [cx, cz, R] = woods[n % woods.length]!;
      for (let t = 0; t < 200; t++) {
        const a = r() * 6.283, q = Math.sqrt(r()) * R, x = cx + Math.cos(a) * q, z = cz + Math.sin(a) * q;
        const f = put(least(fires), x, z, r() * 360, { gap: 1.8, rise: 0.35, road: 8 });
        if (!f) continue;
        const ring = (items: Item[], k: number, R0: number) => {
          for (let i = 0; i < k; i++) for (let u = 0; u < 24; u++) {
            const it = least(items), b = r() * 6.283, d = R0 + Math.max(it.v[0]!.d[0], it.v[0]!.d[2]) / 2 + r() * 3.5;
            const px = x + Math.sin(b) * d, pz = z + Math.cos(b) * d;
            if (put(it, px, pz, b / DEG + 180 + (r() - 0.5) * 20, { gap: 0.8, rise: 0.7, road: 3 })) break;
          }
        };
        ring(tents, 3, 2.4);
        ring(gear, 8, 2.2);
        break;
      }
    }
  }

  // ---- site fences round the quarry plant, and a timber pier on the east beach
  {
    const panel = named('depot_yard', /site_mesh_fence/)[0], pier = named('water', /wooden_pier/)[0];
    if (panel) for (const [x0, z0, dx, dz] of [[806, 420, 1, 0], [-1340, -330, 0, 1], [1010, -1000, 1, 0]] as const) for (let k = 0; k < 9; k++) put(panel, x0 + dx * k * 3.02, z0 + dz * k * 3.02, dx ? 0 : 90, { gap: 0, rise: 0.4, road: 0.3 });
    if (pier) {
      const deck = pier.v[0]!.c[0]![4]!;
      for (const [x, z] of [[-985, -1122], [-1000, -1124], [-965, -1120], [-1020, -1126]] as const) if (put(pier, x, z, 0, { y: 1.5 - deck, gap: 1, road: null, float: true })) break;
    }
  }

  // ---- an old coastal fort: the keep, a curtain wall broken at one end, a corner turret
  {
    const fort = named('military_yard', /modular_fort/)[0];
    if (fort) {
      const parts: [number, number, number, number][] = [[0, 0, 0, 0], [1, 14.6, 0, 90], [6, 36, 0, 90], [5, 50.6, 0, 90], [8, 0, 17.5, 0], [3, 0, 28.6, 0]];
      let best: { x: number; z: number; rise: number; lo: number } | null = null;
      for (const [cx, cz] of [[-1400, 1040], [-1450, 940], [-1520, 760]] as const)
        for (let k = 0; k < 900; k++) {
          const x = cx + (r() - 0.5) * 420, z = cz + (r() - 0.5) * 420;
          let lo = Infinity, hi = -Infinity;
          for (const [dx, dz] of [[-8, -8], [8, -8], [-8, 8], [15, 0], [36, 2], [50, -2], [58, 0], [0, 18], [2, 36], [25, 15]] as const) { const y = T.heightAt(x + dx, z + dz); lo = Math.min(lo, y); hi = Math.max(hi, y); if (roadGap(x + dx, z + dz) < 12 || T.waterAt(x + dx, z + dz) > y) hi = 1e9; }
          if (lo > 4 && hi - lo < (best?.rise ?? 7)) best = { x, z, rise: hi - lo, lo };
        }
      if (best) {
        // whatever grows in its footprint is a tree: the walls stand between them
        for (const [v, dx, dz, rot] of parts) put(fort, best.x + dx, best.z + dz, rot, { v, y: best.lo - 0.3, gap: 0, road: null, wall: true });
        console.log(`fort at ${best.x.toFixed(0)}, ${best.z.toFixed(0)}: ground varies ${best.rise.toFixed(1)} m`);
      }
    }
  }

  // ---- the beach and the hotel terraces
  yard(PLACE('beach').filter((i) => !/lounger|shell/.test(i.name)), [[-1205, -1108, -945, -1062], [-1100, -1062, -1000, -1015]], (i) => (/chair|table/.test(i.name) ? 6 : /yacht|mast|rack/.test(i.name) ? 2 : 3), { gap: 1.1, rise: 0.6, rots: [180, 170, 190], tries: 200 });
  {
    const bed = named('beach', /lounger/)[0], shell = named('beach', /shell/)[0];
    if (bed) {
      for (let x = -1195; x < -950; x += 2.3) for (const z of [-1078, -1084]) if (r() < 0.55) put(bed, x + (r() - 0.5) * 0.3, z, 180 + (r() - 0.5) * 12, { gap: 0.35, rise: 0.5 });
      for (let x = -1083; x < -1057; x += 2) for (const z of [-1022.5, -1041.5]) if (r() < 0.8) put(bed, x, z, z > -1032 ? 180 : 0, { gap: 0.4, rise: 0.5 });
    }
    if (shell) for (let k = 0; k < 60; k++) put(shell, -1210 + r() * 280, -1112 + r() * 22, r() * 360, { gap: 0.1, rise: 0.4, solid: false });
  }

  // ---- the wild: boulders and dead wood on slopes and in the woods, plants in patches
  {
    const N = PLACE('nature');
    const big = N.filter((i) => /boulder|namaqualand_cliff|rock_face|rock_moss/.test(i.name) && !/coastal/.test(i.name)), wood = N.filter((i) => /trunk|stump|root|dry_branches|bark/.test(i.name));
    const plants = N.filter((i) => /flower|grass|nettle|weed|dandelion|fern|periwinkle|shrub|bush|sorrel|iceplant|cheiridopsis|gazania|moss_01|anthurium|calathea/.test(i.name)), trees = N.filter((i) => /jacaranda|quiver_tree/.test(i.name)), bits = N.filter((i) => /rocks_01|stones_01|moon_rock|rock_0|stone_01|dead_quiver|quiver_leaf|single_root/.test(i.name));
    const mat = (x: number, z: number) => T.m[Math.round((z - T.z0) / T.cell) * T.nx + Math.round((x - T.x0) / T.cell)] ?? 0;
    const any = (): [number, number] => {
      // most of it where people go: around the places and along the roads
      const p = map.pois![Math.floor(r() * map.pois!.length)]!;
      const a = r() * 6.283, R = p.r * 0.5 + r() * 260;
      return r() < 0.75 ? [p.x + Math.cos(a) * R, p.z + Math.sin(a) * R] : [-1500 + r() * 2900, -1150 + r() * 2350];
    };
    const wild = (items: Item[], n: number, ok: (m: number, y: number) => boolean, o: Opt, scale = 1) => {
      let k = 0;
      for (let t = 0; t < n * 60 * scale && k < n; t++) {
        const [x, z] = any(), y = T.heightAt(x, z);
        if (y < 1 || !ok(mat(x, z), y)) continue;
        if (put(least(items, 2.5), x, z, r() * 360, o)) k++;
      }
    };
    const rock = (m: number, y: number) => m === 2 || m === 6 || (m === 1 && y > 30);
    const green = (m: number) => m === 1 || m === 8 || m === 9;
    wild(big, 150, rock, { gap: 1.6, rise: 4.5, road: 3, sink: 0.25 });
    wild(big.filter((i) => size(i) < 14), 60, green, { gap: 1.6, rise: 1.2, road: 3, sink: 0.15 });
    wild(wood, 220, (m) => m === 8, { gap: 0.5, rise: 0.5, road: 2, sink: 0.04 });
    wild(trees, 36, green, { gap: 2, rise: 1.2, road: 4, sink: 0.1 });
    // patches of one or two kinds of plant
    for (let n = 0; n < 620; n++) {
      const [x, z] = any(), m = mat(x, z);
      if (T.heightAt(x, z) < 1.5 || !green(m)) continue;
      const a = least(plants, 3), b = least(plants, 3), k = 4 + Math.floor(r() * 7), R = 1 + r() * 3;
      for (let i = 0; i < k; i++) { const q = r() * 6.283, d = Math.sqrt(r()) * R; put(r() < 0.7 ? a : b, x + Math.cos(q) * d, z + Math.sin(q) * d, r() * 360, { gap: 0.02, rise: 0.35, road: 0.6, solid: false, sink: 0.02 }); }
    }
    for (let n = 0; n < 160; n++) {
      const [x, z] = any();
      if (T.heightAt(x, z) < 0.6) continue;
      const a = least(bits, 3), k = 3 + Math.floor(r() * 5);
      for (let i = 0; i < k; i++) put(r() < 0.6 ? a : least(bits, 3), x + (r() - 0.5) * 3, z + (r() - 0.5) * 3, r() * 360, { gap: 0.02, rise: 0.4, road: 0.4, solid: false, sink: 0.01 });
    }
  }
  return out;
}
