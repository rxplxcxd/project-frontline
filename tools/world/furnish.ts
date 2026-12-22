/**
 * Furnishes Meridian Island with the model library: rooms by their use, sheds, yards, streets,
 * quays, the apron, the wild. Deterministic; the result is generated game data.
 *
 *   npx tsx tools/world/furnish.ts            writes packages/game-core/src/maps/data/islandLibrary.ts
 *   npx tsx tools/world/furnish.ts --dry      only reports
 *
 * Every solid piece is checked against walls, doorways, loot and the pieces already there, and is
 * taken back if it would cut a door, a stair or a loot spot off (for people and for the bots' grid).
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildMeridianIsland, layoutHash, rng, type Box, type MapDef, type RoomDef, stairEnds } from '../../packages/game-core/src/index.js';
import { deadTokens, loadCatalog, ROOT, type Item } from './catalog.js';
import { outdoors } from './outdoors.js';
import { DEFAULT_RECIPE, RECIPES, type Recipe } from './recipes.js';
import { extent, hits, Space, turned, type Aabb, type Placed, type Wall } from './space.js';

const t0 = Date.now();
const DRY = process.argv.includes('--dry');
const map: MapDef = buildMeridianIsland({ bare: true });
const cat = loadCatalog();
const dead = deadTokens(cat);
if (dead.length) console.warn('names in the catalogue that match no model:', dead.join(' '));

const BED = /(^|_)(bed|cot|bunk|day_bed|gothicbed|old_bed_frame|king_bed|twin_bed|recovery_cot|cell_bunk)(_|$)/;
const NIGHT = /nightstand|side_table_0[12]|woodentable_02|small_wooden_table_01/;
const SOFA = /sofa|settle|collaboration_booth/;
const ARMCHAIR = /arm_?chair|lounge_chair|greenchair|rockingchair|tub_chair/;
const LOWTABLE = /coffee_?table|tea_table|gallinera_table|gothic_coffee|woodentable_01/;
const SCREEN = /television|av_trolley|projector_screen|mobile_whiteboard|modern_wooden_cabinet|drawer_cabinet|chinese_console|classicconsole|vintage_cabinet|gothiccabinet|grandfather/;
const TABLE = /^(dining_table|painted_wooden_table|woodentable_03|round_wooden_table|wooden_table_02|high_collaboration|counting_table|visitation_table|industrial_coffee_table)/;
const DESK = /(^|_)(office_desk|metal_office_desk|schooldesk|roll_top_desk|corner_desk|bench_desk|120_degree|classroom_desk|comms_desk|supervisor_desk|document_desk|control_desk|traffic_control_console|diagnostic_console|switch_panel_console|wash_up_sink_unit|biosafety_cabinet|analyser_bench|gunsmith_bench)/;
/** Furniture that carries things on its flat parts (not seats, beds and machines). */
const CARRIES = /table|desk|shel[fv]|counter|workbench|bench_1_7|feed_prep_bench|packing_bench|salvage_workbench|repair_bench|analyser_bench|cabinet|rack|console|trolley|cart|drawer|nightstand|island|buffet|gondola|shop_bay|display|cupboard|pedestal|commode|chest|locker|kitchenette|coffee_point|chiller|bain_marie|tabling|prep|sideboard|workstation|unit|crate|pallet|barrel|stand$/;
const NOT_CARRIES = /bench_five|waiting|holding|concourse_bench|visitor|weight|vehicle|engine|bed|sofa|chair|stool|wc|shower|bath|basin|dishwasher|washer|dryer|oven|freezer|fridge|trash|bin|treadmill|cable_reel|pumping|cloakroom|garment|umbrella|crutch|boot|tyre|tire|cylinder|hanging|hoist|sink/;

/** Things a room has one (or few) of, whatever the model. */
const KINDS: [RegExp, number][] = [
  [/bath_1|shower_encl/, 1], [/_wc|restroom_toilet/, 1], [/basin|vanity|bathroom_sink/, 1], [/fridge|freezer(?!_c)/, 1], [/range|cooker|oven|stove|_hob/, 2], [/washer|dryer/, 2], [/television|projector_screen/, 1], [/clock/, 1], [/grandfather/, 1],
  [/radiator/, 2], [/ottoman/, 1], [/suitcase/, 2], [/minibar/, 1], [/reception_desk/, 1], [/arcade/, 2], [/vending/, 2], [/coat_stand|umbrella/, 1], [/fire_alarm/, 1], [/extinguisher/, 1], [/masonry_heater|barrel_stove/, 1], [/mirror/, 2], [/trash|bin(_|$)/, 2],
  [/kitchen_sink|sink_unit|pot_wash/, 1], [/fan$/, 1], [/crutch|walking_stick|wheelchair/, 2], [/emergency_telephone|payphone/, 1], [/cash_machine/, 1], [/key_cabinet/, 1], [/wetfloor/, 1], [/treasure_chest/, 1], [/street_rat/, 1],
];
/** Rooms where the units stand in one run along a wall. */
const IN_LINE = /^(kitchen|pro_kitchen|laundry|server|pharmacy|lab|lab_cold|grocery|diy|stock|kiosk|bakery|evidence|larder|tool_store|gear_room|electronics|bar|housekeeping|control_room|armoury)$/;

const use = new Map<string, number>();
const used = (id: string): number => use.get(id) ?? 0;
const all: Placed[] = [];
const loot = (map.loot ?? []).map((l) => l.pos);
/** Where stairs are stepped on and off: always kept free. */
const landings = (map.stairs ?? []).flatMap((s) => { const e = stairEnds(s); return [e.bottom, e.top]; });

// ---- map geometry by 16 m cells, to look up what is near a room
const GRID = 16;
const grid = new Map<string, Box[]>();
for (const b of map.boxes) {
  if (b.noCollide || b.max.x - b.min.x > 900) continue;
  for (let i = Math.floor(b.min.x / GRID); i <= Math.floor(b.max.x / GRID); i++) for (let j = Math.floor(b.min.z / GRID); j <= Math.floor(b.max.z / GRID); j++) { const k = `${i}_${j}`; (grid.get(k) ?? grid.set(k, []).get(k)!).push(b); }
}
export function near(a: Aabb): Box[] {
  const out = new Set<Box>();
  for (let i = Math.floor(a.x0 / GRID); i <= Math.floor(a.x1 / GRID); i++) for (let j = Math.floor(a.z0 / GRID); j <= Math.floor(a.z1 / GRID); j++) for (const b of grid.get(`${i}_${j}`) ?? []) if (b.min.x < a.x1 && b.max.x > a.x0 && b.min.z < a.z1 && b.max.z > a.z0 && b.min.y < a.y1 && b.max.y > a.y0) out.add(b);
  return [...out];
}

// ---- one room
class Fitter {
  readonly space: Space;
  readonly pool: Item[];
  readonly r: () => number;
  readonly style: string;
  private count = new Map<string, number>();
  private kinds = new Map<number, number>();
  /** Walls in the order this room fills them. */
  private order: Wall[] = [];

  constructor(readonly room: RoomDef, readonly index: number, readonly rec: Recipe) {
    const pad = 0.6;
    this.space = new Space(room, index, near({ x0: room.x0 - pad, x1: room.x1 + pad, y0: room.y - 0.3, y1: room.y + room.h + 0.1, z0: room.z0 - pad, z1: room.z1 + pad }), loot, landings);
    this.pool = cat.byPlace.get(room.theme) ?? [];
    this.r = rng(9001 + index * 613);
    // one building leans to one source, so its furniture belongs together
    this.style = rng(77 + room.site * 31 + room.floor)() < 0.5 ? '3dassets' : 'polyhaven';
  }

  get area(): number {
    return (this.room.x1 - this.room.x0) * (this.room.z1 - this.room.z0);
  }

  /** The least used model that fits a description, with a little chance and the building's style. */
  pick(f: (it: Item) => boolean, max = 2): Item | null {
    let best: Item | null = null, bs = Infinity;
    for (const it of this.pool) {
      if ((this.count.get(it.id) ?? 0) >= max || !f(it) || this.full(it)) continue;
      const s = used(it.id) + (it.source === this.style ? 0 : 0.9) + this.r() * 1.6 + (this.count.get(it.id) ?? 0) * 2.5;
      if (s < bs) (bs = s), (best = it);
    }
    return best;
  }

  /** Whether the room already has enough things of this kind. */
  private full(it: Item): boolean {
    const big = this.area > 60 ? 2 : 1;
    return KINDS.some(([re, n], k) => re.test(it.name) && (this.kinds.get(k) ?? 0) >= n * big);
  }

  variant(it: Item): number {
    return Math.floor(this.r() * it.v.length);
  }

  add(it: Item, v: number, x: number, z: number, rot: number, o: { y?: number; lay?: 0 | 1 | 2; solid?: boolean; gap?: number; check?: boolean } = {}): Placed | null {
    const solid = o.solid ?? (it.v[v]!.d[1] > 0.3 && it.role !== 'small');
    const p = this.space.put({ it, v, x, y: o.y ?? this.room.y, z, rot: ((Math.round(rot) % 360) + 360) % 360, lay: o.lay ?? 0, solid }, o.gap, o.check);
    if (p) {
      use.set(it.id, used(it.id) + 1);
      this.count.set(it.id, (this.count.get(it.id) ?? 0) + 1);
      KINDS.forEach(([re], k) => re.test(it.name) && this.kinds.set(k, (this.kinds.get(k) ?? 0) + 1));
    }
    return p;
  }

  /** Position with the back to a wall at `a` along it. */
  against(w: Wall, a: number, d: number, off = 0.02): [number, number] {
    const s = this.space.strip(w, a, a, d / 2 + off, d / 2 + off);
    return [s.x0, s.z0];
  }

  /** Stands a model against a wall: tries places along it, windows only for low things. */
  atWall(it: Item, o: { gap?: number; wall?: Wall; at?: number; tries?: number } = {}): (Placed & { wall: Wall }) | null {
    const v = this.variant(it), [w, h, d] = it.v[v]!.d;
    const line = IN_LINE.test(this.room.theme);
    if (!this.order.length) this.order = [...this.space.walls].sort((p, q) => q.a1 - q.a0 - (p.a1 - p.a0) + (this.r() - 0.5) * 3);
    const walls = o.wall ? [o.wall] : line ? this.order : [...this.space.walls].sort(() => this.r() - 0.5);
    for (const wl of walls) {
      const spots: number[] = [];
      if (o.at !== undefined) spots.push(o.at);
      else {
        for (let a = wl.a0 + w / 2 + 0.02; a <= wl.a1 - w / 2 - 0.02 + 1e-6; a += line ? 0.05 : 0.15) spots.push(a);
        // from one end or the other, so pieces line up instead of scattering
        if (!line && this.r() < 0.5) spots.reverse();
        if (!line && this.r() < 0.3) spots.sort(() => this.r() - 0.5);
      }
      for (const a of spots) {
        if (h > 1.02 && wl.windows.some((q) => a - w / 2 < q.b - 0.05 && a + w / 2 > q.a + 0.05)) continue;
        if (wl.doors.some((q) => a - w / 2 < q.b + 0.08 && a + w / 2 > q.a - 0.08)) continue;
        const [x, z] = this.against(wl, a, d);
        const p = this.add(it, v, x, z, wl.rot, { gap: o.gap ?? (line ? 0.005 : 0.04) });
        if (p) return Object.assign(p, { wall: wl });
      }
    }
    return null;
  }

  /** A chair for a table edge: faces the table. */
  chairs(t: Placed, max = 8): void {
    const [w, , d] = t.it.v[t.v]!.d;
    const top = Math.max(0, ...(t.it.v[t.v]!.s ?? []).map((s) => s[4]!));
    const high = top > 0.93;
    const chair = this.pick((i) => i.role === 'seat' && !/canteen_bench/.test(i.name) && (high ? i.v[0]!.d[1] >= 0.75 && i.v[0]!.d[1] < 1.02 && /stool|bar_chair/.test(i.name) : !/bar_chair|high_stool|woodenchair_01/.test(i.name)), 99);
    if (!chair) return;
    const [cw, , cd] = chair.v[0]!.d;
    const round = Math.abs(w - d) < 0.15 && w < 1.6;
    const spots: [number, number, number][] = [];
    if (round) {
      const n = w > 1.2 ? 4 : w > 0.75 ? 3 : 2, off = this.r() * 90;
      for (let k = 0; k < n; k++) { const a = off + (k * 360) / n, R = w / 2 + cd * 0.28; spots.push([Math.sin(a * Math.PI / 180) * R, Math.cos(a * Math.PI / 180) * R, a + 180]); }
    } else {
      const n = Math.max(1, Math.floor((w - 0.1) / (cw + 0.14)));
      for (let k = 0; k < n; k++) for (const s of [1, -1]) spots.push([((k + 0.5) / n - 0.5) * w, s * (d / 2 + cd * 0.24), s > 0 ? 180 : 0]);
      if (w > 1.7) for (const s of [1, -1]) spots.push([s * (w / 2 + cd * 0.24), 0, s > 0 ? 270 : 90]);
    }
    const c = Math.cos(t.rot * Math.PI / 180), s = Math.sin(t.rot * Math.PI / 180);
    let n = 0;
    for (const [lx, lz, rr] of spots) {
      if (n >= max) break;
      if (this.r() < 0.12) continue;
      const x = t.x + lx * c + lz * s, z = t.z - lx * s + lz * c;
      const turn = rr + t.rot + (this.r() - 0.5) * 16;
      const e = extent(chair, 0, turn);
      // chairs push under the table, so the table itself is not in their way
      const box: Aabb = { x0: x - e.w / 2, x1: x + e.w / 2, y0: this.room.y, y1: this.room.y + e.h, z0: z - e.d / 2, z1: z + e.d / 2 };
      const i = this.space.placed.indexOf(t);
      this.space.placed.splice(i, 1);
      const ok = this.space.free(box, false, -0.02);
      this.space.placed.splice(i, 0, t);
      if (ok && this.add(chair, 0, x, z, turn, { solid: false, check: false })) n++;
    }
  }

  /** Somewhere in the open floor, turned along the room. */
  inCentre(it: Item, o: { gap?: number; margin?: number; tries?: number; rot?: number } = {}): Placed | null {
    const v = this.variant(it), { room } = this;
    const long = room.x1 - room.x0 > room.z1 - room.z0;
    for (let k = 0; k < (o.tries ?? 40); k++) {
      const rot = o.rot ?? (this.r() < 0.75 ? (long ? 0 : 90) : long ? 90 : 0) + (this.r() < 0.5 ? 180 : 0);
      const e = extent(it, v, rot), m = o.margin ?? 0.55;
      const fx = room.x1 - room.x0 - e.w - 2 * m, fz = room.z1 - room.z0 - e.d - 2 * m;
      if (fx < 0 || fz < 0) continue;
      const x = room.x0 + m + e.w / 2 + fx * (0.5 + (this.r() - 0.5) * Math.min(1, 0.3 + k / 20)), z = room.z0 + m + e.d / 2 + fz * (0.5 + (this.r() - 0.5) * Math.min(1, 0.3 + k / 20));
      const p = this.add(it, v, x, z, rot, { gap: o.gap ?? 0.75 });
      if (p) return p;
    }
    return null;
  }

  // ---- groups
  bed(n: number | 'rows'): void {
    const beds = (i: Item) => BED.test(i.name) && i.role !== 'small';
    const max = n === 'rows' ? Math.floor(this.area / 7) : n;
    const one = n === 'rows' && this.r() < 0.8 ? this.pick(beds) : null;
    for (let k = 0; k < max; k++) {
      const it = one ?? this.pick(beds, 9);
      if (!it) return;
      const p = this.atWall(it, { gap: n === 'rows' ? 0.75 : 0.04 });
      if (!p) continue;
      if (n === 'rows' && k % 2) continue;
      const along = p.wall.side.endsWith('z') ? p.x : p.z, half = it.v[p.v]!.d[0] / 2;
      const night = this.pick((i) => NIGHT.test(i.name) && i.v[0]!.d[0] < 0.7, 4);
      if (night) for (const s of n === 'rows' ? [1] : [-1, 1]) this.atWall(night, { wall: p.wall, at: along + s * (half + night.v[0]!.d[0] / 2 + 0.06) });
    }
  }

  sofa(n: number): void {
    for (let k = 0; k < n; k++) {
      const it = this.pick((i) => SOFA.test(i.name) && i.role !== 'small');
      const p = it && this.atWall(it);
      if (!p) return;
      const [, , d] = it.v[p.v]!.d;
      const f = p.rot * Math.PI / 180, fx = Math.sin(f), fz = Math.cos(f);
      const low = this.pick((i) => LOWTABLE.test(i.name));
      let reach = d / 2 + 0.4;
      if (low) {
        const lv = this.variant(low), L = low.v[lv]!.d, turn = L[2] > L[0] ? 90 : 0;
        const t = this.add(low, lv, p.x + fx * (reach + Math.min(L[0], L[2]) / 2), p.z + fz * (reach + Math.min(L[0], L[2]) / 2), p.rot + turn, { gap: 0.2 });
        if (t) reach += Math.min(L[0], L[2]);
      }
      const chair = this.pick((i) => ARMCHAIR.test(i.name));
      if (chair) for (const s of [1, -1]) {
        if (s < 0 && this.r() < 0.4) continue;
        const off = it.v[p.v]!.d[0] / 2 + chair.v[0]!.d[0] / 2 + 0.1;
        this.add(chair, 0, p.x + fz * s * off + fx * (reach * 0.6), p.z - fx * s * off + fz * (reach * 0.6), p.rot + (s > 0 ? -1 : 1) * (70 + this.r() * 30), { gap: 0.08 });
      }
      const opp = this.space.walls.find((w) => (w.rot + 180) % 360 === p.wall.rot);
      const scr = this.pick((i) => SCREEN.test(i.name) && i.role !== 'small');
      if (opp && scr) this.atWall(scr, { wall: opp, at: p.wall.side.endsWith('z') ? p.x : p.z }) ?? this.atWall(scr, { wall: opp });
    }
  }

  tables(per10: number): void {
    const n = Math.max(1, Math.round((this.area / 10) * per10));
    const set = (i: Item) => i.role === 'centre' && (TABLE.test(i.name) || /table_and_chair|mess_table|pub_booth|booth_pair|picnic|outdoor_table|club_terrace/.test(i.name));
    const main = this.pick(set);
    for (let k = 0; k < n; k++) {
      const it = main && this.r() < 0.6 ? main : this.pick(set, 9);
      const p = it && this.inCentre(it, { gap: 0.95, margin: 0.75 });
      if (p && TABLE.test(it.name)) this.chairs(p);
    }
  }

  desks(n: number | 'rows'): void {
    const is = (i: Item) => DESK.test(i.name) && i.v[0]!.d[1] < 2.6;
    const seat = this.pick((i) => i.role === 'seat' && !/bar_chair|high_stool|canteen_bench|dining|monobloc|woodenchair/.test(i.name), 99);
    const chairAt = (p: Placed) => {
      if (!seat) return;
      const f = p.rot * Math.PI / 180, off = p.it.v[p.v]!.d[2] / 2 + seat.v[0]!.d[2] * 0.3;
      const x = p.x + Math.sin(f) * off, z = p.z + Math.cos(f) * off, rot = p.rot + 180 + (this.r() - 0.5) * 50;
      const e = extent(seat, 0, rot);
      const box: Aabb = { x0: x - e.w / 2, x1: x + e.w / 2, y0: this.room.y, y1: this.room.y + e.h, z0: z - e.d / 2, z1: z + e.d / 2 };
      const i = this.space.placed.indexOf(p);
      this.space.placed.splice(i, 1);
      const ok = this.space.free(box, false, -0.02);
      this.space.placed.splice(i, 0, p);
      if (ok) this.add(seat, 0, x, z, rot, { solid: false, check: false });
    };
    if (n === 'rows') {
      const it = this.pick(is), seats = /bench_desk|120_degree|classroom_desk/;
      if (it) this.rows([it], { aisle: 1.25, side: 0.35, each: (p) => !seats.test(p.it.name) && chairAt(p), share: 0.8, depth: 0.55 });
      return;
    }
    for (let k = 0; k < n; k++) {
      const it = this.pick(is);
      const p = it && this.atWall(it, { gap: 0.1 });
      if (p) chairAt(p);
    }
  }

  /** Straight rows with aisles: gondolas, racks, desks, benches, pallets. */
  rows(items: Item[], o: { aisle: number; side: number; each?: (p: Placed) => void; share?: number; depth?: number; block?: number }): void {
    if (!items.length) return;
    const { room } = this;
    const W = room.x1 - room.x0, D = room.z1 - room.z0;
    const alongX = W >= D;
    const L = alongX ? W : D, S = alongX ? D : W;
    const m = Math.min(1.5, S * 0.22) + (o.depth ?? 0.35);
    let s = m, k = Math.floor(this.r() * items.length);
    while (s < S - m) {
      const it = items[k++ % items.length]!;
      const v = this.variant(it), [w, h, d] = it.v[v]!.d;
      void h;
      const turn = w >= d ? 0 : 90, rw = Math.max(w, d), rd = Math.min(w, d);
      if (s + rd > S - m) break;
      for (let a = 1.3; a + rw < L - 1.2; a += rw + o.side) {
        if (o.block && Math.floor((a - 1.3) / (rw + o.side)) % (o.block + 1) === o.block) continue;
        if (o.share && this.r() > o.share) continue;
        const u = a + rw / 2, q = s + rd / 2;
        const x = alongX ? room.x0 + u : room.x0 + q, z = alongX ? room.z0 + q : room.z0 + u;
        const p = this.add(it, v, x, z, (alongX ? 0 : 90) + turn + (this.r() < 0.15 && o.side > 0.2 ? 180 : 0), { gap: Math.min(0.03, o.side) });
        if (p) o.each?.(p);
      }
      s += rd + o.aisle;
    }
  }

  walls(share: number, over = 1): void {
    const len = this.space.walls.reduce((s, w) => s + (w.a1 - w.a0) - w.doors.reduce((q, d) => q + d.b - d.a + 0.2, 0), 0);
    const target = len * share * over * (this.room.h > 5 ? 1 : IN_LINE.test(this.room.theme) ? 0.75 : 0.6);
    let filled = this.space.placed.filter((p) => Math.min(p.box.x0 - this.room.x0, this.room.x1 - p.box.x1, p.box.z0 - this.room.z0, this.room.z1 - p.box.z1) < 0.1).reduce((s, p) => s + Math.max(p.box.x1 - p.box.x0, p.box.z1 - p.box.z0), 0);
    let misses = 0;
    const skip = new Set<string>();
    while (filled < target && misses < 8) {
      const it = this.pick((i) => i.role === 'wall' && !skip.has(i.id) && !BED.test(i.name) && i.v[0]!.d[1] < this.room.h - 0.05, this.rec.stock ? 3 : 2);
      if (!it) break;
      const p = this.atWall(it);
      if (p) filled += it.v[p.v]!.d[0];
      else (misses++, skip.add(it.id));
    }
  }

  floor(per10: number): void {
    const n = Math.round((this.area / 10) * per10 + this.r() * 0.8);
    for (let k = 0; k < n; k++) {
      const it = this.pick((i) => i.role === 'floor', 3);
      if (!it) return;
      const v = this.variant(it), [w, , d] = it.v[v]!.d;
      // beside something, in a corner, or simply along the wall
      for (let t = 0; t < 14; t++) {
        const wl = this.space.walls[Math.floor(this.r() * 4)]!;
        const a = t < 6 ? (this.r() < 0.5 ? wl.a0 + w / 2 + 0.05 + this.r() * 0.2 : wl.a1 - w / 2 - 0.05 - this.r() * 0.2) : wl.a0 + w / 2 + this.r() * Math.max(0, wl.a1 - wl.a0 - w);
        if (wl.doors.some((q) => a - w / 2 < q.b + 0.1 && a + w / 2 > q.a - 0.1)) continue;
        const [x, z] = this.against(wl, a, d, 0.03 + this.r() * 0.05);
        if (this.add(it, v, x, z, wl.rot + (Math.max(w, d) < 0.6 ? 0 : 0), { gap: 0.02 })) break;
      }
    }
  }

  hang(per10: number): void {
    const len = this.space.walls.reduce((s, w) => s + w.a1 - w.a0, 0);
    const n = Math.round((len / 10) * per10 + this.r() * 0.6);
    for (let k = 0; k < n; k++) {
      const it = this.pick((i) => i.role === 'hang', 2);
      if (it) this.hangOne(it);
    }
  }

  hangOne(it: Item, at?: number): Placed | null {
    const v = this.variant(it), [w, h, d] = it.v[v]!.d;
    const y = this.room.y + (at ?? (/basin/.test(it.name) ? 0.66 : /camera|security_light/.test(it.name) ? 2.35 : /clock/.test(it.name) ? 1.95 : /sconce|wall_lamp|lamp$/.test(it.name) ? 1.7 : /fire_alarm/.test(it.name) ? 1.35 : h > 1.9 ? 0.02 : /panel|manifold|box|inverter/.test(it.name) ? 1.15 : Math.max(0.35, 1.6 - h / 2)));
    if (y + h > this.room.y + this.room.h - 0.03) return null;
    for (let t = 0; t < 24; t++) {
      const wl = this.space.walls[Math.floor(this.r() * 4)]!;
      if (wl.a1 - wl.a0 < w + 0.2) continue;
      const a = wl.a0 + w / 2 + 0.1 + this.r() * (wl.a1 - wl.a0 - w - 0.2);
      if ([...wl.doors, ...wl.windows].some((q) => a - w / 2 < q.b + 0.12 && a + w / 2 > q.a - 0.12)) continue;
      const [x, z] = this.against(wl, a, d, 0.005);
      const p = this.add(it, v, x, z, wl.rot, { y, solid: d > 0.12 && h > 0.5 && y < this.room.y + 1.4, gap: 0.05 });
      if (p) return p;
    }
    return null;
  }

  /** Guns side-on along the free walls, in up to three rows. */
  guns(n: number): void {
    const is = (i: Item) => /^(weapon|weapons)$/.test(i.group) || /^Weapons\/(Firearms|Bladed|Blunt)/.test(i.group);
    let k = 0;
    for (const wl of [...this.space.walls].sort(() => this.r() - 0.5))
      for (const row of [1.75, 1.42, 1.1]) {
        let a = wl.a0 + 0.3;
        while (a < wl.a1 - 0.3 && k < n) {
          const it = this.pick((i) => is(i) && i.role === 'small' && Math.max(...i.v[0]!.d) > 0.12 && Math.max(...i.v[0]!.d) < 1.7 && !/grenade|firebomb|mine|charge|launcher_tube/.test(i.name), 2);
          if (!it) return;
          const [w, h, d] = it.v[0]!.d, lz = d >= w, len = Math.max(w, d), th = Math.min(w, d);
          const mid = a + len / 2;
          const bad = mid + len / 2 > wl.a1 - 0.2 || [...wl.doors, ...wl.windows].some((q) => mid - len / 2 < q.b + 0.1 && mid + len / 2 > q.a - 0.1);
          if (!bad && h < 0.42) {
            const [x, z] = this.against(wl, mid, th, 0.015);
            if (this.add(it, 0, x, z, wl.rot + (lz ? (row === 1.42 ? 270 : 90) : 0), { y: this.room.y + row - h / 2, solid: false, gap: 0.03 })) k++;
            a += len + 0.12;
          } else a += 0.4;
        }
      }
  }

  lamps(step: number): void {
    const { room } = this;
    // one kind per room; the lamp hangs clear of the tallest player
    const it = this.pick((i) => i.role === 'ceiling' && !/airduct|canopy/.test(i.name) && i.v[0]!.d[1] < room.h - (this.area < 12 ? 2.05 : 1.75), 99);
    if (!it) return;
    const v = this.variant(it), h = it.v[v]!.d[1];
    const nx = Math.max(1, Math.round((room.x1 - room.x0) / step)), nz = Math.max(1, Math.round((room.z1 - room.z0) / step));
    const rot = room.x1 - room.x0 > room.z1 - room.z0 ? 0 : 90;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const x = room.x0 + ((i + 0.5) / nx) * (room.x1 - room.x0), z = room.z0 + ((j + 0.5) / nz) * (room.z1 - room.z0);
        this.add(it, v, x, z, rot, { y: room.y + room.h - h - 0.021, solid: false, gap: 0.02 });
      }
    const duct = this.pick((i) => /airduct|canopy/.test(i.name));
    if (duct && this.r() < 0.6 && this.area > 25) this.inAir(duct);
  }

  inAir(it: Item): Placed | null {
    const { room } = this;
    const v = this.variant(it);
    for (let t = 0; t < 20; t++) {
      const rot = this.r() < 0.5 ? 0 : 90, e = extent(it, v, rot);
      const x = room.x0 + e.w / 2 + 0.1 + this.r() * Math.max(0, room.x1 - room.x0 - e.w - 0.2), z = room.z0 + e.d / 2 + 0.1 + this.r() * Math.max(0, room.z1 - room.z0 - e.d - 0.2);
      const p = this.add(it, v, x, z, rot, { y: room.y + room.h - e.h - 0.021, solid: false });
      if (p) return p;
    }
    return null;
  }

  /** Things on tables, shelves and cabinets. */
  dress(k: number): void {
    const { room } = this;
    let left = Math.round((5 + this.area * 0.32) * k);
    const parents = [...this.space.placed].filter((p) => p.lay === 0 && p.y < room.y + 0.3 && CARRIES.test(p.it.name) && !NOT_CARRIES.test(p.it.name)).sort(() => this.r() - 0.5);
    for (const p of parents) {
      const surf = (p.it.v[p.v]!.s ?? []).filter((s) => s[4]! < 1.72 && s[4]! > 0.22).sort((a, b) => (b[2]! - b[0]!) * (b[3]! - b[1]!) - (a[2]! - a[0]!) * (a[3]! - a[1]!));
      let here = this.rec.stock ? 26 : 9;
      for (const s of surf) {
        if (left <= 0 || here <= 0) break;
        const n = this.surface(p, s, Math.min(left, here));
        left -= n;
        here -= n;
      }
    }
  }

  /** Fills one flat area; returns how many things stand on it. */
  surface(p: Placed, s: number[], max: number): number {
    const [ax, az, bx, bz, y, head] = s as [number, number, number, number, number, number];
    const alongX = bx - ax >= bz - az;
    const L = alongX ? bx - ax : bz - az, D = alongX ? bz - az : bx - ax;
    const shelf = head < 1;
    let a = 0.03 + this.r() * 0.08, n = 0;
    const c = Math.cos(p.rot * Math.PI / 180), sn = Math.sin(p.rot * Math.PI / 180);
    while (a < L - 0.05 && n < max) {
      const it = this.pick((i) => i.role === 'small' && fit(i, L - a, D, head) !== null, this.rec.stock ? 14 : 2);
      if (!it) break;
      const f = fit(it, L - a, D, head)!, v = f.v;
      const run = this.rec.stock ? Math.min(max - n, 1 + Math.floor(this.r() * 5), Math.max(1, Math.floor((L - a) / (f.l + 0.02)))) : 1;
      for (let q = 0; q < run; q++) {
        const u = a + f.l / 2, w = D / 2 + (this.r() - 0.5) * Math.max(0, D - f.d) * (this.rec.stock ? 0.15 : 0.7);
        const lx = alongX ? ax + u : ax + w, lz = alongX ? az + w : az + u;
        const x = p.x + lx * c + lz * sn, z = p.z - lx * sn + lz * c;
        const jitter = this.rec.stock ? (this.r() - 0.5) * 6 : (this.r() - 0.5) * (Math.max(f.l, f.d) < 0.3 ? 50 : 14);
        const rot = p.rot + (alongX ? 0 : 90) + f.turn + jitter;
        // the piece it stands on is not in the way
        const pl = { it, v, x, y: p.y + y + 0.002, z, rot: ((Math.round(rot) % 360) + 360) % 360, lay: f.lay, solid: false };
        const e = extent(it, v, rot, f.lay);
        const box: Aabb = { x0: x - e.w * 0.46, x1: x + e.w * 0.46, y0: pl.y + 0.01, y1: pl.y + e.h, z0: z - e.d * 0.46, z1: z + e.d * 0.46 };
        if (!this.space.placed.some((o) => o !== p && o.it.role === 'small' && hits(box, o.box)) && !this.space.placed.some((o) => o !== p && o.it.role !== 'small' && hits(box, o.box, -0.02))) {
          if (this.add(it, v, x, z, rot, { y: pl.y, lay: f.lay, solid: false, check: false })) n++;
        }
        a += f.l + (this.rec.stock ? 0.015 : 0.05);
      }
      a += this.rec.stock ? 0.04 : shelf ? 0.08 + this.r() * 0.15 : 0.12 + this.r() * 0.5;
    }
    return n;
  }

  /** A single model anywhere its role allows (used for the ones no recipe picked). */
  force(it: Item): boolean {
    if (it.role === 'wall' || BED.test(it.name)) return !!this.atWall(it) || !!this.inCentre(it, { gap: 0.6, tries: 30 });
    if (it.role === 'centre' || it.role === 'yard') return !!this.inCentre(it, { gap: 0.6, tries: 60 });
    if (it.role === 'seat') return !!this.atWall(it);
    if (it.role === 'hang') return !!this.hangOne(it);
    if (it.role === 'ceiling') return !!this.inAir(it);
    if (it.role === 'floor') return !!this.atWall(it);
    for (const p of [...this.space.placed]) {
      if (p.lay || p.y > this.room.y + 0.3 || !CARRIES.test(p.it.name) || NOT_CARRIES.test(p.it.name)) continue;
      for (const s of p.it.v[p.v]!.s ?? []) {
        if (s[4]! > 1.75) continue;
        const L = Math.max(s[2]! - s[0]!, s[3]! - s[1]!), D = Math.min(s[2]! - s[0]!, s[3]! - s[1]!);
        const keep = this.pool.slice();
        const f = fit(it, L, D, s[5]!);
        if (!f) continue;
        (this.pool as Item[]).splice(0, this.pool.length, it);
        const before = this.space.placed.length;
        for (let t = 0; t < 6 && this.space.placed.length === before; t++) this.surface(p, s, 1);
        (this.pool as Item[]).splice(0, this.pool.length, ...keep);
        if (this.space.placed.length > before) return true;
      }
    }
    return !!this.atWall(it);
  }

  furnish(): void {
    const c = this.rec;
    if (c.beds) this.bed(c.beds);
    if (c.sofas && this.area > 13) this.sofa(c.sofas);
    if (c.desks) this.desks(c.desks);
    if (c.rows) this.rackRows();
    if (c.tables) this.tables(c.tables);
    if (c.centre) for (let k = Math.max(1, Math.round((this.area / 10) * c.centre)); k > 0; k--) { const it = this.pick((i) => i.role === 'centre' && !TABLE.test(i.name) && !DESK.test(i.name) && i.v[0]!.d[1] < this.room.h - 0.05); if (it) this.inCentre(it); }
    if (c.guns) this.guns(Math.round(this.area * 0.42));
    if (c.wall) this.walls(c.wall);
    if (c.floor) this.floor(c.floor);
    if (c.hang) this.hang(c.hang);
    this.lamps(c.lamp);
    if (c.small) this.dress(c.small);
  }

  rackRows(): void {
    const t = this.room.theme;
    const re = /lounge|checkin/.test(t) ? /bench|seating|sofa|speedgate|passport|queue/ : /server/.test(t) ? /rack|cabinet|cooling/ : /pro_kitchen/.test(t) ? /counter|tabling|range|bain|prep|sink/ : /baggage/.test(t) ? /conveyor|sort_tray|cage|cart/ : /shel[fv]|gondola|bay|rack|stand|pallet|crates|cage|stack|drawer|produce|locker/;
    const list = this.pool.filter((i) => (i.role === 'wall' || i.role === 'centre' || i.role === 'yard') && re.test(i.name) && i.v[0]!.d[1] < this.room.h - 0.05 && Math.max(i.v[0]!.d[0], i.v[0]!.d[2]) < 5).sort((a, b) => used(a.id) - used(b.id) || (a.id < b.id ? -1 : 1));
    if (!list.length || this.area < 24) return;
    this.rows(list.slice(0, 4), { aisle: 1.7, side: 0.02, block: 3 });
  }
}

/** How a small thing goes onto a strip of length L and depth D under `head` metres of free height. */
function fit(it: Item, L: number, D: number, head: number): { v: number; l: number; d: number; turn: number; lay: 0 | 1 | 2 } | null {
  const [w, h, d] = it.v[0]!.d;
  const arm = /^(weapon|weapons)$/.test(it.group) || /^Weapons\//.test(it.group) || /hatchet|_axe|wooden_axe|handsaw|hacksaw|pistol/.test(it.name);
  const lay = arm && Math.min(w, d) < h * 0.6 && Math.max(w, d) > h * 1.15 ? (d >= w ? 1 : 2) : 0;
  const [W, H, Z] = lay === 1 ? [h, w, d] : lay === 2 ? [w, d, h] : [w, h, d];
  if (H > head - 0.015) return null;
  if (W <= L && Z <= D) return { v: 0, l: W, d: Z, turn: 0, lay };
  if (Z <= L && W <= D) return { v: 0, l: Z, d: W, turn: 90, lay };
  return null;
}

// ---- rooms
const rooms = map.rooms ?? [];
const fitters: Fitter[] = [];
const SHEDS = /^(hangar|warehouse|sorting_hall|machine_shed|port_store|pump_house)$/;
rooms.forEach((room, i) => {
  const shed = room.h > 5 && SHEDS.test(room.theme);
  const f = new Fitter(room, i, shed ? { ...DEFAULT_RECIPE, wall: 0.5, floor: 0.35, hang: 0.4, small: 1.2, lamp: 99 } : RECIPES[room.theme] ?? DEFAULT_RECIPE);
  if (shed) hall(f);
  else f.furnish();
  fitters.push(f);
});

/** A shed: the big things in rows with wide aisles, small ones stacked in blocks between them. */
function hall(f: Fitter): void {
  const { room } = f;
  const big = f.pool.filter((i) => (i.role === 'yard' || (i.role !== 'small' && i.role !== 'hang' && i.role !== 'ceiling' && i.role !== 'seat' && Math.max(i.v[0]!.d[0], i.v[0]!.d[2]) > 1.1)) && i.v[0]!.d[1] < room.h - 0.3)
    .sort((a, b) => used(a.id) - used(b.id) || b.v[0]!.d[0] * b.v[0]!.d[2] - a.v[0]!.d[0] * a.v[0]!.d[2]);
  let k = 0;
  const alongX = room.x1 - room.x0 >= room.z1 - room.z0;
  const L = alongX ? room.x1 - room.x0 : room.z1 - room.z0, S = alongX ? room.z1 - room.z0 : room.x1 - room.x0;
  let s = 2.4;
  while (s < S - 3 && k < big.length * 3) {
    let depth = 0, a = 2.6;
    while (a < L - 3 && k < big.length * 3) {
      const it = big[k++ % big.length]!;
      const v = f.variant(it), [w, , d] = it.v[v]!.d;
      const rw = Math.max(w, d), rd = Math.min(w, d), turn = w >= d ? 0 : 90;
      if (s + rd > S - 1.6 || a + rw > L - 1.8) continue;
      const stack = rw < 2.6 && /pallet|crate|barrel|drum|bale|cage|cylinder|stack|timber|tyre/.test(it.name) ? 1 + Math.floor(f.r() * 3) : 1;
      for (let q = 0; q < stack && a + rw < L - 1.8; q++) {
        const u = a + rw / 2, t = s + rd / 2;
        const x = alongX ? room.x0 + u : room.x0 + t, z = alongX ? room.z0 + t : room.z0 + u;
        const p = f.add(it, v, x, z, (alongX ? 0 : 90) + turn + (f.r() < 0.5 && stack === 1 ? 180 : 0), { gap: stack > 1 ? 0.1 : 0.8 });
        if (p) depth = Math.max(depth, rd);
        a += rw + (stack > 1 ? 0.2 : 0);
      }
      a += 1.7 + f.r() * 1.2;
    }
    s += (depth || 1.5) + 2.6;
  }
  f.walls(0.45);
  f.floor(0.35);
  f.hang(0.4);
  f.dress(1.2);
}

// ---- what no room picked by itself still gets its place
const indoor = [...cat.items.values()].filter((i) => !used(i.id) && [...i.places].some((p) => rooms.some((r) => r.theme === p)));
for (const it of indoor) {
  const fit = fitters.filter((f) => it.places.has(f.room.theme)).sort((a, b) => b.space.walkable() - a.space.walkable());
  for (const f of fit.slice(0, 24)) if (f.force(it)) break;
}
for (const f of fitters) all.push(...f.space.placed);
const inside = all.length;

// ---- outside
all.push(...outdoors({ map, cat, near, loot, used, note: (id) => use.set(id, used(id) + 1) }));

// ---- report
const missing = [...cat.items.values()].filter((i) => !used(i.id));
const byRole: Record<string, number> = {};
for (const p of all) byRole[p.it.role] = (byRole[p.it.role] ?? 0) + 1;
console.log(`${all.length} pieces (${inside} indoors), ${use.size} of ${cat.items.size} models, ${all.filter((p) => p.solid).length} solid, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
console.log(byRole);
if (missing.length) console.log(`not placed (${missing.length}):`, missing.map((i) => `${i.name}[${i.role}: ${[...i.places].join('/')}]`).join(' '));

if (!DRY) {
  const ids = [...new Set(all.map((p) => p.it.id))].sort(), index = new Map(ids.map((id, i) => [id, i]));
  const sha = ids.map((id) => createHash('sha256').update(readFileSync(join(ROOT, `apps/game-client/public/assets/lib/${id}.glb`))).digest('hex').slice(0, 8));
  const solids: Record<string, number[][][]> = {};
  for (const p of all) if (p.solid) solids[index.get(p.it.id)!] ??= p.it.v.map((v) => v.c.map((b) => b.map((x) => Math.round(x * 100))));
  const mats = ids.map((id) => surfaceOf(cat.items.get(id)!));
  all.sort((a, b) => a.room - b.room || index.get(a.it.id)! - index.get(b.it.id)! || a.x - b.x || a.z - b.z);
  const cm = (v: number) => Math.round(v * 100);
  const items: number[] = [];
  let lx = 0, ly = 0, lz = 0;
  for (const p of all) {
    // positions as differences: the file stays small
    const x = cm(p.x), y = cm(p.y), z = cm(p.z);
    items.push(index.get(p.it.id)!, p.v + (p.lay << 5) + (p.solid ? 128 : 0), x - lx, y - ly, z - lz, p.rot, p.room);
    [lx, ly, lz] = [x, y, z];
  }
  const data = { map: 'meridian_island', layout: layoutHash(map), ids, sha, mats, size: ids.map((id) => cm(Math.max(...cat.items.get(id)!.v.flatMap((v) => v.d)))), solids, items };
  const out = `// Generated by tools/world/furnish.ts. Do not edit; run the tool again after the island changed.\nimport type { LibraryData } from '../library.js';\n\nexport const ISLAND_LIBRARY = JSON.parse(\n  '${JSON.stringify(data)}',\n) as LibraryData;\n`;
  mkdirSync(join(ROOT, 'packages/game-core/src/maps/data'), { recursive: true });
  writeFileSync(join(ROOT, 'packages/game-core/src/maps/data/islandLibrary.ts'), out);
  console.log(`written: ${(out.length / 1024).toFixed(0)} KB`);
}

/** What a piece sounds and splinters like when it is hit. */
function surfaceOf(i: Item): string {
  const n = i.name, g = i.group;
  if (/^Nature\/(?!Rocks)|tree|shrub|stump|timber|log_|wooden|wood_|barrel_0|crate|bookshelf|desk|cabinet|dining|table|sofa|chair|bed/.test(`${n} ${g}`) && !/metal|steel|boulder/.test(n)) return 'wood';
  if (/rock|boulder|cliff|stone|concrete|rubble|brick|statue|statue|cement/.test(n)) return 'concrete';
  if (/sofa|chair|bed|mattress|cushion|curtain|bag|pack|tent|tarp|sandbag/.test(n)) return 'carpet';
  if (/wc|basin|bath|sink|shower/.test(n)) return 'tile';
  if (/ph_/.test(i.id) && /Furniture/.test(g)) return 'wood';
  return 'metal';
}

export { turned };

if (process.env.PLAN_JSON) writeFileSync(process.env.PLAN_JSON, JSON.stringify({ rooms, items: all.map((p) => [p.it.name, p.it.role, p.box.x0, p.box.y0, p.box.z0, p.box.x1, p.box.y1, p.box.z1, p.rot, p.solid ? 1 : 0, p.room]) }));
