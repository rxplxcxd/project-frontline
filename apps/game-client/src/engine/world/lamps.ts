/**
 * The lamps of a map: those placed by hand, and on maps with a room list (Meridian Island) the
 * ceiling lamps of every room, chosen by what the room is used for. No Babylon imports: the light
 * bake (tools/light/export.ts) uses the same list.
 */
import type { LightDef, MapDef, RoomDef } from '@frontline/game-core';

type Style = 'pendant' | 'panel' | 'tube';
interface Fit {
  style: Style;
  color: string;
  /** Share of such rooms where the light is on. */
  on: number;
  power: number;
}
const HOME: Fit = { style: 'pendant', color: '#ffc98a', on: 0.55, power: 0.55 };
const TABLE: Fit = { style: 'pendant', color: '#ffc27a', on: 0.95, power: 0.6 };
const SHOP: Fit = { style: 'panel', color: '#fff0dc', on: 0.95, power: 0.85 };
const OFFICE: Fit = { style: 'panel', color: '#f3f4ec', on: 0.85, power: 0.8 };
const CLINIC: Fit = { style: 'panel', color: '#e9f4f4', on: 0.9, power: 0.9 };
const WORK: Fit = { style: 'tube', color: '#e8f2e8', on: 0.8, power: 0.85 };
const BACK: Fit = { style: 'tube', color: '#eaf0e2', on: 0.6, power: 0.6 };
const FITS: Record<string, Fit> = {
  hall: { ...HOME, on: 0.7, power: 0.45 }, bath: { ...HOME, color: '#ffe2bd', on: 0.4 },
  restaurant: TABLE, cafe: TABLE, bar: { ...TABLE, color: '#ffb163', power: 0.45 }, breakfast: TABLE, brewery: TABLE, hotel_lobby: TABLE, lounge: TABLE, dining: TABLE, antiques: TABLE,
  janitor: BACK, stock: BACK, larder: BACK, housekeeping: BACK, laundry: WORK, workshop: WORK, tool_store: WORK, plant_room: WORK, pump_house: WORK, machine_shed: WORK, warehouse: WORK, port_store: WORK, sorting_hall: WORK, baggage: WORK, hangar: WORK, barracks: BACK, gear_room: WORK, armoury: WORK, cells: BACK, evidence: BACK, server: { ...WORK, color: '#cfe4ff', power: 0.6 }, lab_cold: { ...CLINIC, color: '#d8ecff' }, vault: WORK, kitchen: { ...HOME, color: '#ffe0b8', on: 0.65, power: 0.7 }, pro_kitchen: WORK, bakery: WORK, gym: WORK, hobby: WORK,
  ward: CLINIC, treatment: CLINIC, lab: CLINIC, pharmacy: CLINIC, vet: CLINIC, clinic_reception: CLINIC, spa: { ...TABLE, power: 0.4 },
  open_office: OFFICE, meeting: OFFICE, office_lobby: OFFICE, classroom: OFFICE, control_room: { ...OFFICE, color: '#d4e6f5', power: 0.45 }, comms: { ...OFFICE, power: 0.5 }, interview: OFFICE, breakroom: OFFICE, police_front: OFFICE, bank_hall: OFFICE, checkin: OFFICE, concourse: OFFICE,
  grocery: SHOP, fashion: SHOP, diy: SHOP, electronics: SHOP, games: SHOP, garden_shop: SHOP, kiosk: SHOP, gun_shop: SHOP, barber: SHOP, salon: SHOP, museum_arms: { ...SHOP, power: 0.5 }, museum_sea: { ...SHOP, power: 0.5 }, museum_nature: { ...SHOP, power: 0.5 },
};
const PENDANT_DROP = 0.55;

const roll = (r: RoomDef): number => Math.abs(Math.sin(r.x0 * 12.9898 + r.z0 * 78.233 + r.y * 37.719) * 43758.5453) % 1;

export interface RoomLamp extends LightDef {
  style: Style;
  room: number;
  on: boolean;
}

export function roomLamps(map: MapDef): RoomLamp[] {
  const out: RoomLamp[] = [];
  map.rooms?.forEach((r, room) => {
    const f = FITS[r.theme] ?? HOME, w = r.x1 - r.x0, d = r.z1 - r.z0, tall = r.h > 4.5;
    const step = tall ? 10 : f.style === 'pendant' ? 5.5 : 4.2;
    const nx = Math.max(1, Math.round(w / step)), nz = Math.max(1, Math.round(d / step));
    const on = roll(r) < f.on, along = w >= d ? 'x' : 'z';
    const power = f.power * (tall ? (r.h / 3) ** 1.5 : 1) * Math.min(1.25, Math.max(0.55, Math.sqrt((w * d) / (nx * nz)) / 4.2));
    const drop = tall ? 0.35 : f.style === 'pendant' ? PENDANT_DROP : 0.045;
    for (let i = 0; i < nx; i++)
      for (let k = 0; k < nz; k++)
        out.push({ kind: 'point', pos: { x: r.x0 + (w * (i + 0.5)) / nx, y: r.y + r.h - drop, z: r.z0 + (d * (k + 0.5)) / nz }, color: f.color, intensity: power, range: 10, fixture: f.style === 'pendant' ? 'hanging' : 'tube', along, style: f.style, room, on });
  });
  return out;
}
