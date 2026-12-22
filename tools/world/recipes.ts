/**
 * How each kind of room is laid out. Read by tools/world/furnish.ts, which picks the actual models
 * from the catalogue (tools/world/catalog.ts).
 */
export interface Recipe {
  /** Beds with their heads to the wall: a number, or all along the walls. */
  beds?: number | 'rows';
  /** Seating group on a wall: sofa, coffee table, armchairs, a screen or cabinet opposite. */
  sofas?: number;
  /** Tables with chairs around them, per 10 m². */
  tables?: number;
  /** Desks with a chair, against the walls; `rows` puts them in rows across the room. */
  desks?: number | 'rows';
  /** Free-standing rows with aisles between them (shop gondolas, racks, benches). */
  rows?: boolean;
  /** Free-standing single pieces per 10 m². */
  centre?: number;
  /** Share of the free wall that gets furniture. */
  wall: number;
  /** Small things on the floor along the walls, per 10 m². */
  floor: number;
  /** Things on the walls, per 10 m of wall. */
  hang: number;
  /** Distance between ceiling lamps in metres. */
  lamp: number;
  /** Things standing on furniture, relative to a normal room. */
  small: number;
  /** Shelves carry rows of the same article, as in a shop. */
  stock?: boolean;
  /** Guns on the walls. */
  guns?: boolean;
}

const R = (o: Partial<Recipe>): Recipe => ({ wall: 0.6, floor: 0.8, hang: 1.4, lamp: 4, small: 1, ...o });

export const RECIPES: Record<string, Recipe> = {
  living: R({ sofas: 1, wall: 0.55, floor: 1 }), salon: R({ sofas: 1, wall: 0.6, floor: 1, hang: 2.6 }), dining: R({ tables: 0.5, wall: 0.5 }), kitchen: R({ tables: 0.35, wall: 0.85, floor: 0.6, hang: 0.8, small: 1.4 }),
  bath: R({ wall: 0.75, floor: 0.7, hang: 1.2, small: 0.8 }), bedroom: R({ beds: 1, wall: 0.45, floor: 0.7 }), study: R({ desks: 1, wall: 0.55, small: 1.3 }), hobby: R({ centre: 0.15, wall: 0.6, floor: 2.4, small: 1.4 }), larder: R({ wall: 0.8, floor: 2.2, hang: 0.5, small: 1.6 }),
  cabin: R({ beds: 1, tables: 0.25, wall: 0.45, floor: 1.6, hang: 1.6, small: 1.3 }),
  clinic_reception: R({ centre: 0.25, wall: 0.7 }), treatment: R({ centre: 0.3, wall: 0.6, hang: 1, small: 1.4 }), ward: R({ beds: 'rows', wall: 0.35, hang: 1 }), pharmacy: R({ wall: 0.85, floor: 0.4, small: 1.8, stock: true }), vet: R({ centre: 0.25, wall: 0.7, small: 1.2 }),
  police_front: R({ desks: 3, wall: 0.55, hang: 1.8, small: 1.3 }), cells: R({ beds: 2, centre: 0.2, wall: 0.4, floor: 0.3, hang: 0.6, small: 0.6 }), evidence: R({ rows: true, wall: 0.7, floor: 1.2, small: 1.8 }), interview: R({ tables: 0.25, wall: 0.3, floor: 0.2, hang: 1, small: 1 }),
  open_office: R({ desks: 'rows', wall: 0.5, small: 1.4, floor: 0.4 }), meeting: R({ tables: 0.22, wall: 0.4, hang: 1.4 }), breakroom: R({ tables: 0.4, sofas: 1, wall: 0.6 }), server: R({ rows: true, wall: 0.7, floor: 0.3, hang: 1, small: 0.6 }), office_lobby: R({ sofas: 1, centre: 0.2, wall: 0.4, floor: 0.6 }),
  hotel_lobby: R({ sofas: 1, centre: 0.2, wall: 0.55, floor: 0.8, hang: 1.8 }), hotel_room: R({ beds: 1, desks: 1, wall: 0.4, floor: 0.6, hang: 1.6 }), gym: R({ centre: 0.8, wall: 0.4, floor: 0.4, hang: 1 }), spa: R({ centre: 0.5, wall: 0.45, floor: 0.8 }), housekeeping: R({ wall: 0.75, floor: 1, hang: 0.4, small: 1.4 }),
  breakfast: R({ tables: 0.55, wall: 0.5, small: 1.4 }), restaurant: R({ tables: 0.55, centre: 0.15, wall: 0.45, hang: 1.8 }), pro_kitchen: R({ rows: true, wall: 0.85, floor: 0.3, hang: 0.6, small: 1.4 }), bar: R({ tables: 0.35, wall: 0.7, hang: 1.8, small: 1.5 }), bakery: R({ tables: 0.15, wall: 0.8, small: 1.8, stock: true }),
  brewery: R({ wall: 0.8, floor: 1.6 }), cafe: R({ tables: 0.5, wall: 0.6, small: 1.4 }),
  grocery: R({ rows: true, wall: 0.8, floor: 0.6, hang: 0.5, small: 2.6, stock: true }), fashion: R({ centre: 0.6, wall: 0.7, small: 1.4, stock: true }), diy: R({ rows: true, wall: 0.85, floor: 1.4, small: 2.4, stock: true }), stock: R({ rows: true, wall: 0.7, floor: 2, hang: 0.4, small: 1.6 }),
  concourse: R({ centre: 0.45, wall: 0.45, floor: 0.6 }), kiosk: R({ rows: true, wall: 0.7, floor: 0.5, small: 2.2, stock: true }), lab: R({ desks: 2, wall: 0.8, hang: 1, small: 1.8 }), lab_cold: R({ wall: 0.8, small: 1.2 }), control_room: R({ desks: 'rows', centre: 0.12, wall: 0.65, small: 1.3 }),
  plant_room: R({ centre: 0.3, wall: 0.65, floor: 0.8, small: 0.8 }), comms: R({ desks: 3, wall: 0.65, floor: 0.6, small: 1.8 }), workshop: R({ centre: 0.25, wall: 0.7, floor: 1.4, small: 1.8 }), tool_store: R({ rows: true, wall: 0.75, floor: 1.2, small: 2 }),
  bank_hall: R({ sofas: 1, centre: 0.25, wall: 0.55 }), vault: R({ centre: 0.4, wall: 0.6, floor: 0.6, hang: 0.8 }), armoury: R({ tables: 0.15, wall: 0.55, floor: 1.2, hang: 0.4, small: 1.6, guns: true }), gun_shop: R({ centre: 0.35, wall: 0.45, floor: 0.6, hang: 0.4, small: 2, guns: true, stock: true }),
  gear_room: R({ rows: true, wall: 0.65, floor: 1.8, small: 2 }), barracks: R({ beds: 'rows', wall: 0.35, floor: 1.2 }), museum_arms: R({ centre: 0.5, wall: 0.4, floor: 0.6, hang: 1.2, guns: true, small: 1.6 }), museum_sea: R({ centre: 0.5, wall: 0.45, floor: 0.8, hang: 1.4, small: 1.6 }), museum_nature: R({ centre: 0.6, wall: 0.45, floor: 1, small: 2 }),
  laundry: R({ centre: 0.2, wall: 0.85, floor: 0.5, small: 1.2 }), classroom: R({ desks: 'rows', wall: 0.45, small: 1.2 }), games: R({ tables: 0.25, centre: 0.2, wall: 0.55, hang: 1.6 }), garden_shop: R({ rows: true, wall: 0.7, floor: 3, small: 2.4, stock: true }), electronics: R({ rows: true, wall: 0.7, small: 2.6, stock: true }),
  antiques: R({ centre: 0.5, wall: 0.8, floor: 1.4, hang: 3, small: 2.4 }), barber: R({ centre: 0.35, wall: 0.55, hang: 2.4 }), janitor: R({ wall: 0.7, floor: 1.8, hang: 0.4, small: 1.6 }),
  checkin: R({ rows: true, centre: 0.2, wall: 0.4, lamp: 6 }), lounge: R({ rows: true, centre: 0.1, wall: 0.45, lamp: 6 }), baggage: R({ rows: true, wall: 0.4, floor: 0.8, lamp: 6, small: 1.4 }),
  hall: R({ wall: 0, floor: 0.35, hang: 1, lamp: 4.5, small: 0 }),
};

export const DEFAULT_RECIPE = R({});
