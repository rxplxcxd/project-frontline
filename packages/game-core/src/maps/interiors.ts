import { rng } from '../math.js';

/**
 * Floor plans of the island's buildings: a stair hall, rooms split off by partition walls with
 * door openings, corridors where the use asks for them. Pure geometry, deterministic from the
 * site's seed; `building()` in meridianIsland.ts turns the walls into boxes and
 * tools/world/furnish.ts puts the furniture into the rooms.
 *
 * Rules the planner keeps: a partition never meets a window, an entrance or a stair landing; every
 * room is reachable; long walls get two openings, so most floors can be crossed in a loop.
 */
export interface Rect { x0: number; z0: number; x1: number; z1: number }
export type Side = '+x' | '-x' | '+z' | '-z';

/** A partition running along `axis` with its centre line at `c`. */
export interface Partition { axis: 'x' | 'z'; c: number; a0: number; a1: number; ops: { a: number; b: number }[] }

export interface PlannedRoom extends Rect { theme: string }

/** A room of the finished map (floor height `y`, clear height `h`). */
export interface RoomDef extends PlannedRoom { y: number; h: number; site: number; floor: number }

export interface FloorUse {
  /** Room themes; the first goes to the room behind the entrance, the rest by size. */
  rooms: string[];
  /** Wanted room size in m². */
  size: number;
  layout?: 'rooms' | 'corridor' | 'open';
  /** Theme of the small room beside the stairs. */
  side?: string;
}

const use = (size: number, rooms: string, extra: Partial<FloorUse> = {}): FloorUse => ({ size, rooms: rooms.split(' '), ...extra });

/** What a floor is used for. Themes are the rooms of tools/world/catalog.ts. */
export const FLOOR_USES: Record<string, FloorUse> = {
  home: use(24, 'living kitchen dining study', { side: 'bath' }),
  home_up: use(22, 'bedroom bedroom study bedroom', { side: 'bath' }),
  bungalow: use(24, 'living bedroom kitchen bath study', { side: 'bath' }),
  flat: use(30, 'living bedroom kitchen bedroom study', { side: 'bath' }),
  salon: use(34, 'salon dining salon study', { side: 'larder' }),
  attic: use(30, 'hobby bedroom hobby', { side: 'janitor' }),
  cabin: use(80, 'cabin'),
  farmhouse: use(30, 'dining larder kitchen larder', { side: 'larder' }),
  clinic: use(30, 'clinic_reception treatment pharmacy treatment ward', { layout: 'corridor', side: 'janitor' }),
  wards: use(34, 'ward treatment ward ward pharmacy', { layout: 'corridor', side: 'bath' }),
  vet: use(40, 'vet vet pharmacy', { side: 'janitor' }),
  police: use(34, 'police_front cells evidence interview cells', { layout: 'corridor', side: 'janitor' }),
  police_up: use(40, 'police_front armoury gear_room interview evidence', { layout: 'corridor', side: 'bath' }),
  office: use(60, 'open_office meeting breakroom study', { side: 'janitor' }),
  office_big: use(90, 'open_office open_office meeting breakroom', { side: 'server' }),
  office_lobby: use(110, 'office_lobby meeting breakroom open_office', { side: 'janitor' }),
  servers: use(44, 'control_room server server', { side: 'janitor' }),
  hotel_ground: use(70, 'hotel_lobby breakfast bar', { side: 'housekeeping' }),
  hotel_rooms: use(26, 'hotel_room hotel_room bath hotel_room hotel_room', { layout: 'corridor', side: 'housekeeping' }),
  hotel_spa: use(60, 'gym spa gym', { side: 'housekeeping' }),
  hotel_hall: use(120, 'hotel_lobby breakfast pro_kitchen bar', { side: 'housekeeping' }),
  restaurant: use(60, 'restaurant pro_kitchen bar', { side: 'janitor' }),
  cafe: use(70, 'cafe bakery', { side: 'janitor' }),
  bakery: use(60, 'cafe bakery bakery', { side: 'stock' }),
  pub: use(60, 'bar restaurant pro_kitchen', { side: 'larder' }),
  taproom: use(60, 'bar brewery', { side: 'stock' }),
  grocery: use(90, 'grocery stock', { side: 'stock' }),
  fashion: use(90, 'fashion stock', { side: 'stock' }),
  diy: use(110, 'diy stock tool_store', { side: 'stock' }),
  electronics: use(90, 'electronics stock', { side: 'stock' }),
  garden: use(90, 'garden_shop stock', { side: 'tool_store' }),
  antiques: use(60, 'antiques antiques hobby', { side: 'stock' }),
  barber: use(60, 'barber fashion', { side: 'bath' }),
  games: use(70, 'games bar', { side: 'janitor' }),
  gun_shop: use(60, 'gun_shop armoury workshop', { side: 'stock' }),
  outfitter: use(70, 'gear_room gun_shop', { side: 'stock' }),
  laundry: use(70, 'laundry laundry', { side: 'janitor' }),
  mall: use(150, 'concourse fashion electronics grocery', { side: 'janitor' }),
  mall_up: use(120, 'concourse games cafe diy', { side: 'janitor' }),
  kiosk: use(90, 'kiosk stock'),
  school: use(56, 'classroom classroom classroom', { side: 'janitor' }),
  museum_arms: use(80, 'museum_arms salon museum_arms', { side: 'janitor' }),
  museum_sea: use(120, 'museum_sea office_lobby museum_sea', { side: 'janitor' }),
  museum_nature: use(110, 'museum_nature lab museum_nature', { side: 'janitor' }),
  bank: use(100, 'bank_hall vault meeting', { side: 'server' }),
  lab: use(50, 'lab lab_cold lab study', { side: 'janitor' }),
  control: use(60, 'control_room plant_room server', { side: 'janitor' }),
  plant: use(60, 'plant_room control_room plant_room', { side: 'tool_store' }),
  comms: use(50, 'comms control_room', { side: 'plant_room' }),
  workshop: use(120, 'workshop tool_store', { side: 'tool_store' }),
  tool_store: use(60, 'tool_store workshop', { side: 'stock' }),
  fire: use(120, 'gear_room workshop', { side: 'gear_room' }),
  barracks: use(50, 'barracks barracks breakroom gear_room', { side: 'bath' }),
  armoury: use(60, 'armoury gear_room comms', { side: 'armoury' }),
  command: use(50, 'comms meeting armoury', { side: 'gear_room' }),
  ranger: use(46, 'cabin gear_room comms', { side: 'larder' }),
  keeper: use(40, 'living museum_sea bedroom', {}),
  harbour_office: use(50, 'police_front port_store breakroom', { side: 'janitor' }),
  terminal: use(420, 'checkin lounge baggage kiosk', { side: 'janitor' }),
  terminal_up: use(420, 'lounge restaurant office_lobby fashion', { side: 'janitor' }),
  beach_bar: use(60, 'bar'),
  ship_mess: use(60, 'breakroom pro_kitchen larder', { side: 'larder' }),
  ship_cabins: use(30, 'barracks bedroom barracks bath', { side: 'bath' }),
  ship_bridge: use(120, 'control_room comms', { side: 'comms' }),
};

/** Whether a door starting at `a` has its middle within 0.2 m of a nav cell centre. */
const onGrid = (a: number): boolean => Math.abs((((a + DOOR_W / 2) % 1) + 1) % 1 - 0.5) < 0.2;
/** Moves a door start by less than a metre in one direction until its middle meets a cell centre. */
const toGrid = (a: number, dir: 1 | -1, limit: number): number => {
  for (let k = 0; k < 10; k++) {
    const q = a + dir * k * 0.1;
    if (dir > 0 ? q > limit : q < limit) break;
    if (onGrid(q)) return q;
  }
  return a;
};

const T = 0.12;
export const PARTITION_T = T;
const DOOR_W = 1.3;
export const PARTITION_DOOR_H = 2.25;

/** Window openings along an outside wall from a0 to a1 (shared by the wall and the planner). */
export function windowSpans(a0: number, a1: number, step: number, doorAt?: number): { a: number; b: number }[] {
  const out: { a: number; b: number }[] = [];
  for (let a = a0 + 1.6; a + 1.2 < a1 - 1.2; a += step) {
    if (doorAt !== undefined && Math.abs(a + 0.6 - doorAt) < 1.6) continue;
    out.push({ a, b: a + 1.2 });
  }
  return out;
}

export interface PlanInput {
  /** Clear inside of the outer walls. */
  inner: Rect;
  use: FloorUse;
  seed: number;
  /** Spans on each outside wall no partition may touch (windows, entrance). */
  blocked: Record<Side, { a: number; b: number }[]>;
  /** Side of the entrance on this floor. */
  door?: { side: Side; at: number };
  /** Stair flights: the lanes' strip, where the flights start and end, and whether people arrive at the low (zA) end. */
  stairs?: { side: '-x' | '+x'; width: number; zA: number; zB: number; low?: boolean };
}

export interface FloorPlan { walls: Partition[]; rooms: PlannedRoom[]; halls: Rect[] }

export function planFloor(o: PlanInput): FloorPlan {
  const r = rng(o.seed);
  const walls: Partition[] = [], halls: Rect[] = [];
  const leaves: PlannedRoom[] = [];
  const { inner, use: u } = o;
  let main: Rect = { ...inner };
  const LAND = 1.5;
  /** Spans on the main area's sides: outside walls, and the landings on the stair side. */
  const bl: Record<Side, { a: number; b: number }[]> = { ...o.blocked };
  const sideRooms: PlannedRoom[] = [];
  if (o.stairs) {
    const { side, width, zA, zB } = o.stairs;
    const edge = side === '-x' ? inner.x0 + width : inner.x1 - width;
    const strip: Rect = side === '-x' ? { x0: inner.x0, z0: inner.z0, x1: edge - T / 2, z1: inner.z1 } : { x0: edge + T / 2, z0: inner.z0, x1: inner.x1, z1: inner.z1 };
    main = side === '-x' ? { ...inner, x0: edge + T / 2 } : { ...inner, x1: edge - T / 2 };
    bl[side] = [{ a: inner.z0, b: zA }, { a: zB, b: zB + LAND }];
    walls.push({ axis: 'z', c: edge, a0: zA, a1: zB, ops: [] });
    const rest = inner.z1 - (zB + LAND);
    if (rest > 2.3 && u.side && u.layout !== 'open') {
      const c = zB + LAND + T / 2;
      const edgeWall: Partition = { axis: 'z', c: edge, a0: zB + LAND, a1: inner.z1, ops: [] };
      walls.push(edgeWall);
      const at = side === '-x' ? toGrid(strip.x0 + 0.25, 1, strip.x1 - 0.2 - DOOR_W) : toGrid(strip.x1 - 0.25 - DOOR_W, -1, strip.x0 + 0.2);
      walls.push({ axis: 'x', c, a0: strip.x0, a1: strip.x1, ops: [{ a: at, b: at + DOOR_W }] });
      // a long strip becomes a row of small rooms; the further ones open onto the main area
      let from = c + T / 2;
      const n = Math.max(1, Math.round(rest / 7));
      for (let k = 1; k <= n; k++) {
        let to = inner.z1;
        if (k < n) {
          const want = c + ((inner.z1 - c) * k) / n;
          for (let d = 0; d < 2; d += 0.1) {
            const q = [want + d, want - d].find((v) => v > from + 2.4 && v < inner.z1 - 2.4 && o.blocked[side].every((w) => v < w.a - 0.14 || v > w.b + 0.14));
            if (q !== undefined) { to = q; break; }
          }
          if (to === inner.z1) continue;
          walls.push({ axis: 'x', c: to, a0: strip.x0, a1: strip.x1, ops: [] });
        }
        sideRooms.push({ x0: strip.x0, z0: from, x1: strip.x1, z1: to === inner.z1 ? to : to - T / 2, theme: sideRooms.length % 2 ? 'bath' : u.side });
        if (sideRooms.length > 1) {
          const a = toGrid(from + 0.4, 1, to - 0.4 - DOOR_W);
          edgeWall.ops.push({ a, b: a + DOOR_W });
          bl[side].push({ a, b: a + DOOR_W });
        }
        from = to + T / 2;
      }
      halls.push({ ...strip, z1: zB + LAND });
    } else halls.push(strip);
  }
  const clearOf = (c: number, spans: { a: number; b: number }[]) => spans.every((s) => c < s.a - 0.14 || c > s.b + 0.14);
  const touches = (rect: Rect, side: Side) =>
    side === '-x' ? rect.x0 <= main.x0 + 0.01 : side === '+x' ? rect.x1 >= main.x1 - 0.01 : side === '-z' ? rect.z0 <= main.z0 + 0.01 : rect.z1 >= main.z1 - 0.01;
  const okAt = (axis: 'x' | 'z', c: number, rect: Rect) => {
    // a wall along z ends on the -z and +z sides, one along x on the -x and +x sides
    for (const side of axis === 'z' ? (['-z', '+z'] as const) : (['-x', '+x'] as const)) if (touches(rect, side) && !clearOf(c, bl[side])) return false;
    return true;
  };
  const area = (q: Rect) => (q.x1 - q.x0) * (q.z1 - q.z0);
  /** Best place for a wall across `rect` near the wanted ratio. */
  const cut = (rect: Rect, axis: 'x' | 'z', ratio: number, min: number): number | null => {
    const lo = axis === 'z' ? rect.x0 : rect.z0, hi = axis === 'z' ? rect.x1 : rect.z1;
    let best: number | null = null, score = 1e9;
    for (let c = lo + min; c <= hi - min + 1e-6; c += 0.1) {
      if (!okAt(axis, c, rect)) continue;
      const s = Math.abs((c - lo) / (hi - lo) - ratio);
      if (s < score) (score = s), (best = c);
    }
    return best;
  };
  const splitWalls: Partition[] = [];
  const split = (rect: Rect, depth: number): void => {
    const a = area(rect), min = 2.5;
    const w = rect.x1 - rect.x0, d = rect.z1 - rect.z0;
    if (a > u.size * 1.4 && depth < 7) {
      const first: 'x' | 'z' = w > d ? 'z' : 'x';
      const ratio = a > u.size * 2.6 ? 0.5 : [0.42, 0.5, 0.58][Math.floor(r() * 3)]!;
      for (const axis of [first, first === 'x' ? 'z' : 'x'] as const) {
        const c = cut(rect, axis, ratio, Math.max(min, Math.min(3.2, (axis === 'z' ? w : d) * 0.3)));
        if (c === null) continue;
        const wall: Partition = { axis, c, a0: axis === 'z' ? rect.z0 : rect.x0, a1: axis === 'z' ? rect.z1 : rect.x1, ops: [] };
        splitWalls.push(wall);
        const A: Rect = axis === 'z' ? { ...rect, x1: c - T / 2 } : { ...rect, z1: c - T / 2 };
        const B: Rect = axis === 'z' ? { ...rect, x0: c + T / 2 } : { ...rect, z0: c + T / 2 };
        split(A, depth + 1);
        split(B, depth + 1);
        return;
      }
    }
    leaves.push({ ...rect, theme: '' });
  };

  /** Door positions on a wall, clear of the walls that end on it. */
  const openings = (wall: Partition, others: Partition[], count: number): void => {
    const hits = others.filter((q) => q !== wall && q.axis !== wall.axis && q.c > wall.a0 - 0.01 && q.c < wall.a1 + 0.01 && (Math.abs(q.a0 - wall.c) < 0.1 || Math.abs(q.a1 - wall.c) < 0.1)).map((q) => q.c);
    const cand: number[] = [];
    for (let a = wall.a0 + 0.3; a + DOOR_W <= wall.a1 - 0.3 + 1e-6; a += 0.1) if (hits.every((h) => h < a - 0.12 || h > a + DOOR_W + 0.12)) cand.push(a);
    if (!cand.length) {
      // a very short wall: open it as far as it goes
      const a = Math.max(wall.a0 + 0.05, (wall.a0 + wall.a1 - DOOR_W) / 2);
      wall.ops.push({ a, b: Math.min(wall.a1 - 0.05, a + DOOR_W) });
      return;
    }
    const lowEnd = r() < 0.5;
    // door middles near a half metre sit on the cell centres of the bots' 1 m grid
    const snap = (from: number, dir: 1 | -1): number => {
      for (let k = from; k >= 0 && k < cand.length && Math.abs(cand[k]! - cand[from]!) < 1.05; k += dir) if (onGrid(cand[k]!)) return cand[k]!;
      return cand[from]!;
    };
    const first = lowEnd ? snap(0, 1) : snap(cand.length - 1, -1);
    wall.ops.push({ a: first, b: first + DOOR_W });
    if (count > 1) {
      const other = lowEnd ? snap(cand.length - 1, -1) : snap(0, 1);
      if (Math.abs(other - first) > 3.2) wall.ops.push({ a: other, b: other + DOOR_W });
    }
    wall.ops.sort((p, q) => p.a - q.a);
  };

  /** Wall line of a passage about 1.5 m wide beside the stairs, clear of the windows it would meet. */
  const cutPassage = (low: boolean): number | null => {
    for (let w = 1.4; w < 3; w += 0.1) {
      const c = low ? main.x0 + w : main.x1 - w;
      if (clearOf(c, bl['-z'])) return c;
    }
    return null;
  };

  if (u.layout === 'corridor' && Math.min(main.x1 - main.x0, main.z1 - main.z0) > 8.5) {
    // the corridor runs along x at the stairs' far landing (or through the middle)
    const cz0 = o.stairs ? o.stairs.zB : (main.z0 + main.z1) / 2 - LAND / 2, cz1 = cz0 + LAND;
    const south: Rect = { ...main, z1: cz0 - T / 2 }, north: Rect = { ...main, z0: cz1 + T / 2 };
    halls.push({ x0: main.x0, z0: cz0, x1: main.x1, z1: cz1 });
    if (o.stairs?.low) {
      // arriving at the other end: a passage along the stairs leads to the corridor
      const low = o.stairs.side === '-x';
      const c = cutPassage(low);
      if (c !== null) {
        halls.push({ x0: low ? main.x0 : c + T / 2, z0: main.z0, x1: low ? c - T / 2 : main.x1, z1: cz0 });
        walls.push({ axis: 'z', c, a0: main.z0, a1: cz0, ops: [] });
        if (low) south.x0 = c + T / 2;
        else south.x1 = c - T / 2;
      }
    }
    for (const row of [south, north]) {
      const c = row === south ? cz0 - T / 2 : cz1 + T / 2;
      const depth = row.z1 - row.z0;
      if (row === south) row.z1 = c - T / 2;
      else row.z0 = c + T / 2;
      if (depth < 2.4) { halls.push(row); continue; }
      if (depth > 11) {
        // deep wings: rooms in two rows, the back ones reached through the front ones
        const from = leaves.length, w0 = splitWalls.length;
        split(row, 1);
        const own = splitWalls.slice(w0);
        const across: Partition = { axis: 'x', c, a0: row.x0, a1: row.x1, ops: [] };
        for (const w of own) openings(w, own, w.a1 - w.a0 > 6.5 ? 2 : 1);
        for (const q of leaves.slice(from)) {
          if (row === south ? q.z1 < row.z1 - 0.01 : q.z0 > row.z0 + 0.01) continue;
          const at = r() < 0.5 ? toGrid(q.x0 + 0.25, 1, q.x1 - 0.25 - DOOR_W) : toGrid(q.x1 - 0.25 - DOOR_W, -1, q.x0 + 0.25);
          across.ops.push({ a: at, b: at + DOOR_W });
        }
        walls.push(across, ...own);
        continue;
      }
      const n = Math.max(1, Math.round((row.x1 - row.x0) / Math.max(3.4, u.size / depth)));
      const cuts: number[] = [];
      for (let k = 1; k < n; k++) {
        const lo: number = cuts.length ? cuts[cuts.length - 1]! : row.x0, want = row.x0 + ((row.x1 - row.x0) * k) / n;
        let best: number | null = null;
        for (let q = lo + 2.8; q <= row.x1 - 2.8; q += 0.1) if (okAt('z', q, row) && (best === null || Math.abs(q - want) < Math.abs(best - want))) best = q;
        if (best !== null) cuts.push(best);
      }
      const across: Partition = { axis: 'x', c, a0: row.x0, a1: row.x1, ops: [] };
      const xs = [row.x0, ...cuts, row.x1];
      for (let k = 0; k < xs.length - 1; k++) {
        const x0 = xs[k]! + (k ? T / 2 : 0), x1 = xs[k + 1]! - (k < xs.length - 2 ? T / 2 : 0);
        leaves.push({ x0, z0: row.z0, x1, z1: row.z1, theme: '' });
        const at = r() < 0.5 ? toGrid(x0 + 0.25, 1, x1 - 0.25 - DOOR_W) : toGrid(x1 - 0.25 - DOOR_W, -1, x0 + 0.25);
        across.ops.push({ a: at, b: at + DOOR_W });
        if (k < cuts.length) {
          const w: Partition = { axis: 'z', c: cuts[k]!, a0: row.z0, a1: row.z1, ops: [] };
          // connecting doors at the window end: two ways out of most rooms
          if (r() < 0.6) {
            const q = row === south ? toGrid(row.z0 + 0.3, 1, row.z1 - 1.6) : toGrid(row.z1 - 0.3 - DOOR_W, -1, row.z0 + 0.3);
            w.ops.push({ a: q, b: q + DOOR_W });
          }
          walls.push(w);
        }
      }
      walls.push(across);
    }
  } else if (u.layout === 'open') leaves.push({ ...main, theme: '' });
  else {
    split(main, 0);
    for (const w of splitWalls) openings(w, splitWalls, w.a1 - w.a0 > 6.5 ? 2 : 1);
    walls.push(...splitWalls);
  }

  // themes: the first to the room behind the entrance, the rest from large to small
  const order = [...leaves].sort((a, b) => area(b) - area(a) || a.x0 - b.x0 || a.z0 - b.z0);
  const themes = [...u.rooms];
  const d = o.door;
  const entry = d ? order.find((q) => (d.side === '-z' || d.side === '+z' ? d.at > q.x0 - 0.1 && d.at < q.x1 + 0.1 && (d.side === '-z' ? q.z0 <= main.z0 + 0.01 : q.z1 >= main.z1 - 0.01) : d.at > q.z0 - 0.1 && d.at < q.z1 + 0.1 && (d.side === '-x' ? q.x0 <= main.x0 + 0.01 : q.x1 >= main.x1 - 0.01))) : undefined;
  if (entry) {
    entry.theme = themes.shift()!;
    order.splice(order.indexOf(entry), 1);
  }
  const more = u.rooms.length > 1 ? u.rooms.slice(1) : u.rooms;
  // rooms under 9 m² are never the main thing: they take the last theme of the list
  order.forEach((q, i) => (q.theme = themes[i] ?? more[(i - themes.length) % more.length]!));
  return { walls, rooms: [...leaves, ...sideRooms], halls };
}

/** What each floor of a building is used for, by its number in the island's site plan (bottom up). */
export const SITE_USES: Record<number, string> = {
  // Harborview: shops, food and services at street level, flats, offices and hotels above
  0: 'grocery flat flat', 4: 'bakery flat flat', 6: 'lab lab servers', 10: 'cafe office servers', 12: 'restaurant flat attic', 16: 'fire barracks office', 18: 'pub salon flat', 22: 'laundry flat flat',
  24: 'outfitter flat', 28: 'fashion office flat', 30: 'mall mall_up', 31: 'hotel_ground hotel_rooms hotel_rooms hotel_spa', 33: 'museum_nature lab', 34: 'gun_shop outfitter flat attic', 36: 'barber flat', 40: 'games flat',
  42: 'electronics office', 46: 'vet home_up', 48: 'office_lobby office_big', 49: 'antiques salon salon attic', 51: 'museum_sea museum_arms', 52: 'diy tool_store flat flat', 54: 'school school flat', 58: 'garden home_up',
  60: 'taproom flat', 64: 'restaurant office flat', 66: 'bank servers', 67: 'hotel_ground hotel_rooms hotel_rooms hotel_rooms', 69: 'police police_up', 70: 'clinic wards wards lab', 72: 'pub home_up', 76: 'workshop tool_store flat',
  78: 'grocery flat office', 82: 'clinic wards', 83: 'office office office servers', 85: 'office_lobby hotel_spa', 86: 'cafe flat flat attic', 88: 'laundry home_up', 92: 'diy flat', 96: 'antiques salon flat', 100: 'grocery home_up', 104: 'restaurant flat attic',
  // Riverdale
  108: 'bungalow', 109: 'bungalow', 110: 'clinic', 111: 'farmhouse', 112: 'salon', 113: 'grocery', 114: 'pub', 115: 'home home_up', 116: 'home home_up', 117: 'workshop', 118: 'home attic', 119: 'bungalow', 120: 'home home_up',
  // Hillside
  121: 'bungalow', 122: 'home home_up', 123: 'cafe home_up', 124: 'antiques', 125: 'bungalow', 126: 'home home_up', 127: 'farmhouse', 128: 'garden', 129: 'salon', 130: 'bungalow', 131: 'barber', 132: 'cabin', 133: 'home attic',
  // Lakeside
  134: 'pub', 135: 'outfitter', 136: 'bungalow', 137: 'restaurant', 138: 'home home_up', 139: 'home attic', 140: 'bungalow', 141: 'salon', 142: 'cafe home_up', 143: 'home home_up', 144: 'farmhouse',
  // Pinecrest, lighthouse, radar, comms, dam, observatory
  145: 'ranger ranger', 146: 'cabin', 147: 'cabin', 148: 'cabin', 149: 'cabin', 150: 'keeper', 151: 'comms control', 152: 'comms control', 153: 'plant control', 154: 'lab',
  // freight, farmlands, checkpoint, airport, supply depot, fuel, port, resort
  157: 'office office', 158: 'farmhouse home_up', 161: 'barracks', 162: 'armoury', 163: 'command barracks', 164: 'terminal terminal_up', 170: 'command barracks', 171: 'control office', 175: 'harbour_office office control',
  176: 'hotel_hall hotel_rooms hotel_rooms hotel_rooms hotel_spa', 177: 'hotel_ground hotel_rooms hotel_rooms hotel_rooms', 178: 'hotel_hall hotel_rooms hotel_rooms hotel_spa hotel_rooms', 179: 'beach_bar', 180: 'tool_store', 181: 'armoury', 182: 'kiosk',
  // the ship's superstructure
  [-1]: 'ship_mess ship_cabins ship_cabins ship_bridge',
};

/** Sheds are one open hall each. */
export const SHED_THEMES: Record<number, string> = {
  155: 'warehouse', 156: 'sorting_hall', 159: 'machine_shed', 160: 'machine_shed', 165: 'hangar', 166: 'hangar', 167: 'hangar', 168: 'warehouse', 169: 'warehouse', 172: 'pump_house', 173: 'port_store', 174: 'port_store',
};

export type FloorFinish = 'floor_wood' | 'floor_parquet' | 'floor_tile' | 'floor_checker' | 'floor_white' | 'floor_lino' | 'floor_carpet';

/** Floor covering per room theme; the colour applies to lino and carpet. Rooms left out keep the screed. */
export const FLOOR_FINISH: Record<string, [FloorFinish, string?]> = {
  living: ['floor_wood'], dining: ['floor_wood'], bedroom: ['floor_wood'], study: ['floor_wood'], cabin: ['floor_wood'], hobby: ['floor_wood'], games: ['floor_carpet', '#5a3a52'],
  salon: ['floor_parquet'], antiques: ['floor_parquet'], museum_arms: ['floor_parquet'], museum_sea: ['floor_parquet'], museum_nature: ['floor_parquet'], fashion: ['floor_parquet'], barber: ['floor_checker'],
  kitchen: ['floor_tile'], bath: ['floor_white'], spa: ['floor_white'], pro_kitchen: ['floor_white'], laundry: ['floor_white'], bakery: ['floor_tile'], cafe: ['floor_checker'], restaurant: ['floor_parquet'], bar: ['floor_wood'], breakfast: ['floor_parquet'],
  clinic_reception: ['floor_lino', '#a9bfb9'], treatment: ['floor_lino', '#a9bfb9'], ward: ['floor_lino', '#b8c4b4'], pharmacy: ['floor_lino', '#a9bfb9'], vet: ['floor_lino', '#a8b8c4'], lab: ['floor_lino', '#b9bec2'], lab_cold: ['floor_lino', '#a8b4bf'], classroom: ['floor_lino', '#a78f6c'], gym: ['floor_lino', '#4a4f55'],
  police_front: ['floor_lino', '#7f8a93'], cells: ['floor_lino', '#8a8c86'], evidence: ['floor_lino', '#7f8a93'], interview: ['floor_lino', '#6f777d'], server: ['floor_lino', '#8d9499'], control_room: ['floor_lino', '#6d7a80'], comms: ['floor_lino', '#6d766c'], barracks: ['floor_lino', '#75785f'], gear_room: ['floor_lino', '#6e7263'], armoury: ['floor_lino', '#62665c'], gun_shop: ['floor_wood'],
  open_office: ['floor_carpet', '#5d6b78'], meeting: ['floor_carpet', '#4f5a70'], breakroom: ['floor_lino', '#a39a86'], office_lobby: ['floor_checker'], bank_hall: ['floor_checker'], checkin: ['floor_checker'], lounge: ['floor_carpet', '#4d6072'], hotel_lobby: ['floor_checker'], hotel_room: ['floor_carpet', '#7a4b3e'],
  grocery: ['floor_lino', '#c2bba8'], electronics: ['floor_lino', '#a4abb3'], diy: ['floor_lino', '#8f8d86'], garden_shop: ['floor_tile'], kiosk: ['floor_tile'], concourse: ['floor_checker'], housekeeping: ['floor_lino', '#a39a86'], corridor: ['floor_carpet', '#6b5a4c'],
};

/** Wall paint per use of a floor; what is left out is warm white. */
const PAINT: Record<string, string> = {
  home: '#d8c9ae', home_up: '#c9cfc4', bungalow: '#d5cfb8', flat: '#cfc6b8', salon: '#9fae9a', attic: '#c8b698', cabin: '#b8936a', farmhouse: '#d6c49a', clinic: '#c4d6d0', wards: '#cbd8c8', vet: '#c2d2dc', police: '#a9b4bd', police_up: '#a9b4bd',
  office: '#d3d3cd', office_big: '#cfd3d6', office_lobby: '#d6d2c8', servers: '#b9c1c6', hotel_ground: '#cdb58d', hotel_rooms: '#d2bfa3', hotel_spa: '#b5cbc6', hotel_hall: '#d3bd92', restaurant: '#a8624c', cafe: '#8fa08c', bakery: '#dcc79c', pub: '#7f5c43', taproom: '#8c8478',
  grocery: '#d9d8c8', fashion: '#d8cdc8', diy: '#d3b98c', electronics: '#b7c0cc', garden: '#b4c49a', antiques: '#8e6f5c', barber: '#a5bcc4', games: '#6e6590', gun_shop: '#9a8f78', outfitter: '#a2a184', laundry: '#bcd3da', mall: '#dad6cc', mall_up: '#dad6cc', kiosk: '#d6d2c0', school: '#d9cd9c',
  museum_arms: '#8f5a50', museum_sea: '#7f9cab', museum_nature: '#9aaa86', bank: '#c8b88f', lab: '#ccd4d6', control: '#a7b2b0', comms: '#a4ab9b', plant: '#b0b3a8', workshop: '#bdb6a4', tool_store: '#bdb6a4', fire: '#b9a49a', barracks: '#a5a88f', armoury: '#969b8c', command: '#9da38f', ranger: '#b3a27c',
  keeper: '#b9c8cf', harbour_office: '#b3c0c6', terminal: '#d3d8da', terminal_up: '#d3d8da', beach_bar: '#d9bd86', ship_mess: '#c6cdc6', ship_cabins: '#c9c4b2', ship_bridge: '#aebabd',
};
export const paintOf = (use: string): string => PAINT[use] ?? '#d6d0c4';

/** Colour of door frames: painted white at home, brown in old houses and pubs, grey where people work. */
export const trimOf = (use: string): string =>
  /^(home|home_up|flat|bungalow|salon|clinic|wards|vet|mall|mall_up|fashion|bakery|hotel_rooms|hotel_spa|beach_bar|school|cafe|laundry|barber)$/.test(use) ? '#f1ede4' : /^(attic|cabin|farmhouse|pub|taproom|antiques|museum|hotel|restaurant|ranger|bank|gun_shop|keeper|ship_cabins)/.test(use) ? '#5d4230' : '#5a6068';

/** The uses of a building's floors; the top one repeats if the list is short. */
export function usesOf(site: number, floors: number): string[] {
  const list = (SITE_USES[site] ?? 'flat').split(' ');
  return Array.from({ length: floors }, (_, i) => list[Math.min(i, list.length - 1)]!);
}
