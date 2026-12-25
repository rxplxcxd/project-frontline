/**
 * Furnishes the two arenas with the model library, piece by piece from the lists below: an arena is
 * small and every place in it is played, so nothing here is left to chance (the island's rooms are
 * filled by furnish.ts instead).
 *
 *   npx tsx tools/world/dress.ts           writes packages/game-core/src/maps/data/arenaLibrary.ts
 *   npx tsx tools/world/dress.ts --dry     only reports
 *
 * Reported as errors, and nothing is written: solid pieces that cut into the map or each other, and
 * pieces that float. Afterwards run the flow audit (tools/map-flow/audit.ts) and the tests.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BoxFlag, type MapDef } from '../../packages/game-core/src/index.js';
import { buildBlackwater } from '../../packages/game-core/src/maps/blackwater.js';
import { buildDeadFreight } from '../../packages/game-core/src/maps/deadFreight.js';
import { loadCatalog, ROOT, type Item } from './catalog.js';
import { extent, hits, turned, type Aabb, type Placed } from './space.js';
import { encode } from './encode.js';

const DRY = process.argv.includes('--dry');
const cat = loadCatalog();

interface Opt {
  /** Stand on whatever is highest below this height: a table, a shelf, a crate. */
  under?: number;
  /** Hangs on a wall or from a ceiling: nothing below it. */
  hang?: boolean;
  /** Blocks people and bullets (default: anything taller than 30 cm that stands on a floor). */
  solid?: boolean;
  v?: number;
  lay?: 0 | 1 | 2;
  /** Cuts into something on purpose (a trailer over its tractor). */
  into?: boolean;
}
/** id, x, y of the floor, z, yaw in degrees (0 faces +z, 90 +x), options. */
type Row = [id: string, x: number, y: number, z: number, rot?: number, o?: Opt];
const list = (y: number, rows: [string, number, number, number?, Opt?][]): Row[] => rows.map(([id, x, z, rot = 0, o = {}]) => [id, x, y, z, rot, o]);

/** Tighter boxes than the measured ones, where people sit, shoot or walk past the thin parts. */
const SHAPES: Record<string, number[][]> = {
  td_mess_table_and_chairs: [[-1, 0, -0.44, 1, 0.78, 0.44], [-0.8, 0, -0.98, 0.78, 0.5, -0.57], [-0.8, 0, 0.57, 0.78, 0.5, 0.98]],
  td_table_and_chair_cluster: [[-0.42, 0, -0.42, 0.42, 0.77, 0.42], [-0.5, 0, -0.85, 0.5, 0.5, 0.85], [-0.85, 0, -0.5, 0.85, 0.5, 0.5]],
};

// ------------------------------------------------------------------ MV Halcyon Star
const HOLD = -6, L1 = 3.4, L2 = 6.8, FC = 2.4, HT = 0.45;
const blackwater: Row[] = [
  // ---- mess hall: galley and serving counter to starboard, two tables between the door lanes
  ...list(0, [
    ['td_galley_unit', -62.48, -5.2, 90], ['td_american_side_by_side_fridge_freez', -62.38, -8.6, 90],
    ['td_heated_servery_cabinet', -60.65, -4.02, 90], ['td_refrigerated_prep_counter', -60.65, -5.56, 90],
    ['td_mess_table_and_chairs', -57.6, 2.35], ['td_mess_table_and_chairs', -57.6, -2.35],
    ['td_table_and_chair_cluster', -56.1, 8.3, 20], ['td_canteen_bench', -54.4, 8.1, 270],
    ['td_first_aid_and_fire_point', -62.5, 3.5, 90], ['td_mop_and_wringer_bucket_set', -55, -9.2, 200],
    // left in a hurry: a chair on its side, a life jacket dropped on the way out
    ['td_canteen_stacking_chair', -56.4, 0.25, 35, { lay: 1, solid: false }], ['ph_life_jacket', -55.3, -5.2, 60, { lay: 2, solid: false }],
    ['ph_life_jacket', -59.7, 8.7, 200, { lay: 2, solid: false }],
  ]),
  ...list(0, [
    ['td_meal_tray_stack', -60.6, -5.8, 90, { under: 1.6 }], ['ph_wooden_bowl_01', -57.1, 2.5, 0, { under: 1 }], ['ph_plastic_thermos', -58.2, 2.2, 0, { under: 1 }], ['td_cracker_sleeve', -57.2, -2.2, 40, { under: 1 }],
    ['td_tiny_chess_set', -58, -2.5, 15, { under: 1 }], ['ph_croissant', -57.6, -2.05, 80, { under: 1 }], ['ph_food_apple_01', -56.2, 8.4, 0, { under: 1 }], ['ph_modified_thermos', -56, 8.1, 0, { under: 1 }], ['ph_cigarette_pack', -57.3, 2.15, 70, { under: 1 }],
  ]),
  ['td_wall_clock', -62.86, 2.35, 1.9, 90, { hang: true }], ['ph_dartboard', -54.2, 1.5, 6.6, 270, { hang: true }],
  // ---- engine control
  ...list(0, [
    ['td_curved_control_desk', -66, -8.65], ['td_supervisor_chair', -66.7, -7.15, 175], ['td_supervisor_chair', -65.2, -7.2, 200],
    ['td_backup_generator', -67.4, 1.3], ['td_backup_generator', -67.4, 2.62, 180],
    ['td_switch_panel_console', -63.55, 2.2, 270], ['td_switch_panel_console', -63.55, 3.42, 270], ['td_switch_panel_console', -63.55, 4.64, 270],
    ['td_switch_panel_console', -63.55, -2.6, 270], ['td_switch_panel_console', -63.55, -3.82, 270],
    ['td_valve_handwheel_bank', -67, 9.25, 180], ['ph_old_military_compressor', -70.7, 9.4, 90], ['ph_tool_cart', -64.2, 9.35, 180], ['ph_metal_jerrycan', -65.3, 9.6, 200],
    ['td_case_file_and_folder_stack', -64.3, -8.2, 40, { under: 1.2 }], ['ph_plastic_thermos', -65.4, -8.62, 0, { under: 1.2 }], ['ph_adjustable_wrench', -64.1, 9.35, 60, { under: 1.2 }], ['ph_pipe_wrench', -64.45, 9.3, 100, { under: 1.2 }],
  ]),
  // ---- crew deck: two shared cabins aft, the officer's cabin to port, the sick bay to starboard
  ...list(L1, [
    ['td_two_berth_cabin_unit', -64.7, 9.34, 180], ['td_bunk_double_tier', -60.5, 8.7], ['td_staff_locker_bank', -64.5, 1.76], ['td_staff_locker_bank', -65.44, 1.76],
    ['td_office_desk', -65, 5.5], ['td_canteen_stacking_chair', -65.1, 6.3, 185], ['td_duffel_bag', -62.8, 7.4, 30, { solid: false }],
    ['td_bunk_double_tier', -66.2, -9.38, 90], ['td_bunk_double_tier', -63.9, -9.38, 90], ['td_staff_locker_bank_six_door', -65, -1.76, 180], ['td_table_and_chair_cluster', -64.4, -5.6, 30],
    ['td_duffel_bag', -61, -8.9, 20], ['ph_rubber_boots', -62.4, -9.3, 170],
    ['td_bunk_double_tier', -59.45, 6.6], ['td_document_desk_with_monitor', -54.52, 5.6, 270], ['td_office_task_chair', -55.45, 5.7, 80], ['td_filing_cabinet_four_drawer', -59.55, 2.3, 90], ['ph_vintage_suitcase', -59.4, 8.4, 90, { solid: false }],
    ['td_examination_table', -59.3, -6.2, 90], ['td_instrument_cabinet', -54.42, -2.4, 270], ['td_crash_cart', -54.7, -9.2, 270], ['td_treatment_trolley', -58.9, -8.6, 90], ['td_first_aid_stretcher_cabinet', -59.6, -2.4, 90],
    ['td_duffel_bag', -66.8, 0.9, 80, { solid: false }], ['ph_life_jacket', -59.6, 0.7, 120, { lay: 2, solid: false }],
  ]),
  ...list(L1, [
    ['ph_chess_set', -64.4, -5.6, 30, { under: L1 + 1 }], ['td_gauze_stack', -58.9, -8.6, 10, { under: L1 + 1.3 }], ['ph_clipboard', -65.4, 5.4, 200, { under: L1 + 1 }], ['ph_portable_cassette_player', -64.6, 5.4, 200, { under: L1 + 1 }],
  ]),
  // ---- bridge
  ...list(L2, [
    ['td_radio_and_comms_desk', -71.45, -4.4, 90], ['td_transmitter_cabinet', -71.38, -5.75, 90], ['td_ups_cabinet', -71.38, -6.6, 90], ['td_four_leg_guest_chair', -70.5, -4.3, 250],
    ['td_supervisor_chair', -57.7, 2.7, 90], ['td_supervisor_chair', -57.7, -2.7, 80], ['td_records_shelf', -68.2, 9.6, 180], ['ph_modern_wooden_cabinet', -63, -9.58],
    ['td_two_seat_soft_sofa', -63, 9.4, 180], ['td_filing_cabinet_four_drawer', -69.2, 9.5, 180],
  ]),
  ...list(L2, [
    ['ph_binoculars', -64, -5.7, 200, { under: L2 + 1 }], ['ph_magnifying_glass_01', -65.4, -6.2, 30, { under: L2 + 1, lay: 2 }], ['ph_seadogs_compass', -65.9, -5.6, 0, { under: L2 + 1 }], ['ph_plastic_thermos', -62.4, -9.6, 0, { under: L2 + 1 }],
    ['td_desk_telephone', -63.6, -9.55, 10, { under: L2 + 1 }], ['sf_military_radio', -71.45, -4.7, 90, { under: L2 + 2.4 }], ['td_flare_pistol', -63.1, -9.6, 70, { under: L2 + 1, lay: 1 }],
  ]),
  ['td_wall_clock', -71.8, L2 + 2.2, -1, 90, { hang: true }],
  // ---- weather decks: gear where a crew keeps it, the lanes stay clear
  ...list(0, [
    ['td_mooring_rope_coil', -73.2, 12.9, 40, { solid: false }], ['td_mooring_rope_coil', -73.2, -12.8, 200, { solid: false }],
    ['td_first_aid_and_fire_point', -53.48, -2.8, 90], ['td_hose_reel', -53.45, 2.8, 90],
    ['td_ventilation_skid', -6, 13.22, 180], ['td_fuel_drums_on_a_pallet', 44, 13.12], ['td_backup_generator', -22, -13.12], ['td_gas_bottle_rack', 6, -13.2], ['td_hose_reel', 49.6, -13.3], ['td_cable_reel', 50.8, -13.3],
    ['td_mooring_rope_coil', -37.9, 13, 10, { solid: false }], ['td_mooring_rope_coil', 14.2, 13, 100, { solid: false }], ['td_mooring_rope_coil', 40, -13, 60, { solid: false }], ['td_mooring_rope_coil', -10, -13, 0, { solid: false }],
    ['ph_life_jacket', -68.6, 13.1, 20, { lay: 2, solid: false }], ['ph_life_jacket', -67.2, 12.4, 110, { lay: 2, solid: false }], ['ph_plastic_jerrycan', 45.1, 13.3, 20], ['ph_wetfloorsign_01', -51.2, -10.9, 60, { solid: false }],
  ]),
  ...list(HT, [['td_cable_reel', 5.6, -4.2, 20], ['td_hose_reel', -0.4, 4.3, 160]]),
  // ---- bosun's store and forecastle
  ...list(0, [
    ['td_workbench_with_engineer_s_vice', 69.57, -0.1, 270], ['ph_worn_metal_rack', 64.4, 5.62, 180], ['ph_worn_metal_rack', 65.4, 5.62, 180], ['td_paint_base_and_tint_shelf', 65.6, -5.74], ['td_cable_reel', 65.6, 0.2, 90], ['td_mooring_rope_coil', 66.5, 1.5, 30, { solid: false }], ['td_mooring_rope_coil', 67, -1.3, 210, { solid: false }],
    ['ph_metal_jerrycan', 63.7, 5.6, 170], ['ph_crowbar_01', 69.5, -0.7, 0, { under: 1.2, lay: 1 }], ['ph_handsaw_wood', 69.5, 0.4, 100, { under: 1.2, lay: 1 }],
  ]),
  ['ph_life_jacket', 62.45, 0.75, -1, 90, { hang: true }], ['ph_life_jacket', 62.45, 0.75, 0, 90, { hang: true }], ['ph_life_jacket', 62.45, 0.75, 1, 90, { hang: true }],
  ...list(FC, [['td_fuel_drums_on_a_pallet', 66, 9.6, 90], ['td_ventilation_skid', 66, -9.6], ['td_mooring_rope_coil', 77.2, 1.8, 60, { solid: false }], ['td_mooring_rope_coil', 77, -1.9, 160, { solid: false }]]),
  // ---- cargo hold: pump room, stores along the sides, and what the ship was really carrying
  ...list(HOLD, [
    ['td_ventilation_skid', 6.3, -2.5], ['td_valve_handwheel_bank', 6.6, 2.45, 180], ['td_switch_panel_console', 9.4, 2.2, 270], ['ph_tool_cart', -3.3, 2.1, 90], ['td_spill_kit_cart', -3.4, -2.2, 90],
    ['td_shrink_wrapped_pallet_of_cartons', -47, 9.7], ['td_cargo_pallet_with_crates', -38.8, 9.8], ['td_fuel_drums_on_a_pallet', -20.4, -9.6], ['td_hand_pallet_truck', -22.4, 9.2, 80], ['td_shrink_wrapped_pallet_of_cartons', 5, -9.7, 90], ['td_shrink_wrapped_pallet_of_cartons', 6.4, -9.7, 90],
    ['td_counterbalance_forklift_with_raisi', 11.6, 8.7, 270], ['td_stack_of_timber_pallets', 23.4, 9.7], ['td_cable_reel', 24.8, 9.8], ['td_stack_of_storage_crates', 57.6, -9.8], ['td_fuel_drums_on_a_pallet', 59.6, -9.6, 90], ['td_cement_bag_pallet', 58.6, 9.7],
    // the cache: opened weapon crates under a work lamp
    ['ph_old_military_crate', -51.2, 7.4, 90, { v: 0 }], ['td_weapon_crate', -51.6, 9.6], ['td_weapon_crate', -50.2, 9.7, 4], ['td_weapon_crate', -51.5, 9.6, 3, { under: HOLD + 0.6 }], ['ph_wooden_military_crate', -52.9, 6, 90], ['ph_wooden_military_crate', -52.9, 4.6, 86],
    ['td_ammo_crate', -49, 9.7, 10], ['td_ammo_crate', -52.7, 8.2, 80], ['td_tripod_light', -53.2, 9.7, 135], ['td_heavy_lift_quadcopter_drone', -48.8, 7.2, 30],
    ['sf_m4_carbine', -50.2, 9.7, 80, { under: HOLD + 0.6, lay: 1 }], ['sf_akm_assault_rifle_game_ready_model', -52.85, 6, 5, { under: HOLD + 0.8, lay: 1 }],
  ]),
];

// ------------------------------------------------------------------ Meridian South freight yard
const BAL = 0.15, DK = 1.2, UP = 3.6, CAR = 1.25;
const teamShed = (s: 1 | -1): Row[] => list(BAL, [
  ['td_ventilation_skid', s * 54.8, -6.4, 0], ['td_workbench_with_engineer_s_vice', s * 50.15, -6.8, 0], ['td_collection_rack_with_tagged_tools', s * 50.15, 9.86, 180],
  ['ph_metal_trash_can', s * 51.6, 9.6, 30, { v: 0 }], ['ph_rusted_wheel_rim_01', s * 47.2, -6.7, 40, { solid: false }], ['ph_metal_jerrycan', s * 55.2, 7.2, 100],
]);
const deadFreight: Row[] = [
  // ---- engine shed: workshop along the yard wall
  ...list(BAL, [
    ['td_salvage_workbench', -6.95, 15.64], ['td_salvage_workbench', -5.1, 15.64], ['td_workbench_with_engineer_s_vice', -11.4, 15.6], ['td_rolling_tool_chest_with_seven_draw', -9.15, 15.55], ['td_consumables_wall_rack', -2, 15.42], ['td_tool_repair_bench_with_vice', 7.3, 15.76],
    ['td_staff_locker_bank_six_door', -21.5, 22.5, 90], ['td_first_aid_and_fire_point', 21.4, 22.5, 270], ['ph_portable_welding_cart', 21, 16, 300], ['td_belt_drive_air_compressor_200_litr', 13.4, 15.65],
    ['td_oil_and_grease_shelf', 10.4, 28.7, 180], ['td_collection_rack_with_tagged_tools', 12.2, 28.66, 180], ['td_engine_block', -12.6, 23, 25], ['td_oil_drum', 8.9, 28.6], ['ph_metal_stool_02', -11.2, 16.4, 40],
    ['ph_pipe_wrench', 7.7, 15.6, 60, { under: 1.6 }], ['ph_plastic_thermos', -11.9, 15.7, 0, { under: 1.6 }],
  ]),
  // ---- signal box over the crossing
  ...list(UP, [['ph_barrel_stove', -0.5, -13.45], ['ph_wooden_stool_01', 4.4, -12, 30]]),
  ['ph_wall_clock', -0.86, UP + 2.35, -12, 90, { hang: true }],
  // ---- loading dock and warehouse
  ...list(DK, [
    ['ph_industrial_storage_cart', -22.2, -18.5, 8], ['td_hand_pallet_truck', -11.6, -19.6, 100], ['td_shrink_wrapped_pallet_of_cartons', -22.2, -21.35], ['td_stack_of_timber_pallets', -18, -21.35, 90], ['td_cargo_pallet_with_crates', 3.2, -21.2], ['td_cement_bag_pallet', -32.2, -21.2],
    ['td_counterbalance_forklift_with_raisi', -10.25, -23.1, 90], ['td_packing_bench_with_tape_and_carton', -20, -29.05], ['td_site_office_counter_with_screen', -20, -22.76, 180], ['td_road_cone_rack', -31.6, -22.62, 180], ['td_forklift_charging_point', -5.1, -22.86, 180],
    ['td_stack_of_timber_pallets', -32.8, -28.7, 90], ['td_wheeled_bin_1100_litre', -5.2, -29, 0],
  ]),
  ...list(DK, [
    ['td_shrink_wrapped_pallet_of_cartons', -29.5, -27, 0, { under: DK + 2.4 }], ['td_cement_bag_pallet', -26.4, -27, 0, { under: DK + 2.4 }], ['td_shrink_wrapped_pallet_of_cartons', -23.4, -27, 180, { under: DK + 2.4 }], ['td_cargo_pallet_with_crates', -16.6, -27, 0, { under: DK + 2.4 }], ['td_shrink_wrapped_pallet_of_cartons', -10.6, -27, 0, { under: DK + 2.4 }],
    ['td_shrink_wrapped_pallet_of_cartons', -26.6, -27, 0, { under: DK + 4 }], ['td_stack_of_storage_crates', -13.9, -27, 0, { under: DK + 4 }], ['td_stack_of_storage_crates', -13.1, -27, 0, { under: DK + 4 }],
  ]),
  // ---- truck lot
  ...list(0.03, [
    ['td_long_nose_conventional_sleeper', 15.75, -26, 90, { into: true }], ['td_wheeled_bin_1100_litre', 3.4, -29.2], ['td_wheeled_bin_1100_litre', 4.9, -29.2], ['td_stack_of_five_tyres_on_a_pallet', 7, -29.2],
  ]),
  // ---- yard office
  ...list(0.2, [
    ['td_office_desk', -50.9, -21.42], ['td_office_task_chair', -50.8, -20.55, 190], ['td_filing_cabinet_four_drawer', -51.5, -18.6, 90], ['td_filing_cabinet_four_drawer', -51.5, -18.1, 90],
    ['td_office_desk', -45.5, -21.42], ['td_office_task_chair', -45.7, -20.5, 160], ['td_records_shelf', -47.68, -16.6, 90], ['td_staff_locker', -44.5, -17.4, 270],
    ['ph_plastic_thermos', -50.5, -21.5, 0, { under: 1.2 }], ['td_desk_telephone', -45.05, -21.5, 0, { under: 1.2 }], ['ph_clipboard', -45.9, -21.3, 160, { under: 1.2 }],
  ]),
  ['td_evidence_board_with_pinned_photogr', -51.82, 1.4, -16.6, 90, { hang: true }], ['td_wall_clock', -47.86, 2.35, -20.9, 90, { hang: true }],
  // ---- fuel depot and pump house
  ...list(0, [['td_twin_hose_dispenser', 39.5, -13.75, 270], ['td_first_aid_and_fire_point', 46, -19.4, 0], ['td_fuel_drums_on_a_pallet', 48.9, -14.2, 90]]),
  ...list(0.15, [['td_valve_handwheel_bank', 54.2, -17.3], ['ph_metal_jerrycan', 52.6, -13.5, 200]]),
  // ---- crew hut and foreman's cabin
  ...list(0.45, [
    ['td_bunk_double_tier', 49.48, 15.24], ['ph_wooden_table_02', 47, 15.95], ['ph_painted_wooden_chair_01', 47.1, 15.25, 0], ['ph_barrel_stove', 44.55, 15.95], ['td_staff_locker', 49.6, 12.6, 270],
    ['td_document_desk_with_monitor', -48, 15.94, 180], ['td_office_task_chair', -48.1, 15.05, 10], ['td_filing_cabinet_four_drawer', -50.6, 15.95, 180], ['ph_barrel_stove', -45.55, 15.95], ['td_staff_locker', -50.6, 12.6, 90],
    ['ph_boombox', 47.25, 16.05, 190, { under: 1.5 }], ['ph_tea_set_01', 46.75, 15.95, 0, { under: 1.5 }],
  ]),
  ...teamShed(1), ...teamShed(-1),
  // ---- the hijacked freight: opened crates in the boxcars' ends, clear of their doors
  ...list(CAR, [
    ['ph_wooden_military_crate', -29.4, 8.7], ['ph_wooden_military_crate', -29.4, 7.7, 180], ['td_weapon_crate', -28, 8.9, 5], ['td_ammo_crate', -18.2, 7.2, 80], ['ph_old_military_crate', -18.6, 8.4, 90, { v: 0 }],
    ['td_shrink_wrapped_pallet_of_cartons', -14.4, 8, 90], ['td_cargo_pallet_with_crates', -3, 8.6, 90], ['td_shrink_wrapped_pallet_of_cartons', 6.1, 7.6, 90], ['td_stack_of_timber_pallets', 17.3, 8.2, 90],
    ['sf_m4_carbine', -28, 8.9, 85, { under: 2, lay: 1 }],
  ]),
];

// ------------------------------------------------------------------ checks
function dress(name: string, map: MapDef, rows: Row[]): Placed[] {
  const placed: Placed[] = [];
  const errors: string[] = [];
  const err = (r: Row, t: string) => errors.push(`${r[0]} at ${r[1]}, ${r[2].toFixed(2)}, ${r[3]}: ${t}`);
  const boxes = map.boxes.filter((b) => !b.noCollide);
  for (const r of rows) {
    const [id, x, y0, z, rot = 0, o = {}] = r;
    const base = cat.items.get(id);
    if (!base) { err(r, 'no such model'); continue; }
    const it: Item = SHAPES[id] ? { ...base, v: base.v.map((v) => ({ ...v, c: SHAPES[id]! })) } : base;
    const v = o.v ?? 0, lay = o.lay ?? 0;
    if (!it.v[v]) { err(r, `no variant ${v}`); continue; }
    const e = extent(it, v, rot, lay);
    let y = y0;
    if (o.under !== undefined) {
      // the highest support under its middle
      let top = -1e9;
      for (const b of boxes) if (x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && b.max.y <= o.under + 1e-6) top = Math.max(top, b.max.y);
      for (const p of placed) {
        const ss = p.it.v[p.v]!.s ?? [];
        const c = Math.cos((p.rot * Math.PI) / 180), s = Math.sin((p.rot * Math.PI) / 180), dx = x - p.x, dz = z - p.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (!p.lay) for (const q of ss) if (lx > q[0]! - 0.05 && lx < q[2]! + 0.05 && lz > q[1]! - 0.05 && lz < q[3]! + 0.05 && p.y + q[4]! <= o.under) top = Math.max(top, p.y + q[4]!);
        if (!p.lay && p.solid) for (const b of p.it.v[p.v]!.c) { const w = turned(b, p.x, p.y, p.z, p.rot); if (!ss.length && x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1 && w.y1 <= o.under) top = Math.max(top, w.y1); }
      }
      if (top < y0 + 0.05) { err(r, 'nothing to stand on'); continue; }
      y = top;
    }
    const solid = o.solid ?? (!o.hang && !lay && e.h > 0.3 && (o.under === undefined || e.h > 0.6));
    const box: Aabb = { x0: x - e.w / 2, x1: x + e.w / 2, y0: y, y1: y + e.h, z0: z - e.d / 2, z1: z + e.d / 2 };
    const p: Placed = { it, v, x, y, z, rot: ((Math.round(rot) % 360) + 360) % 360, lay, solid, room: -1, box };
    if (!o.hang && o.under === undefined) {
      const ok = boxes.some((b) => x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && Math.abs(b.max.y - y) < 0.03) || (y === 0 && !!map.terrain);
      if (!ok) err(r, 'floats: no floor under its middle');
    }
    if (solid && !o.into) {
      const mine = it.v[v]!.c.map((b) => turned(b, x, y, z, rot));
      for (const a of mine) {
        for (const b of boxes) {
          if (b.flags & BoxFlag.SHOOT_THROUGH && b.vis === 'invisible' && b.max.y - b.min.y > 3) continue;
          const over = Math.min(a.x1 - b.min.x, b.max.x - a.x0, a.y1 - b.min.y, b.max.y - a.y0, a.z1 - b.min.z, b.max.z - a.z0);
          if (over > 0.035) err(r, `${(over * 100).toFixed(0)} cm into ${b.vis} [${[b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map((n) => n.toFixed(2)).join(' ')}]`);
        }
        for (const q of placed) if (q.solid) for (const c of q.it.v[q.v]!.c) if (hits(a, turned(c, q.x, q.y, q.z, q.rot), -0.03)) err(r, `into ${q.it.id}`);
      }
    }
    placed.push(p);
  }
  console.log(`${name}: ${placed.length} pieces, ${new Set(placed.map((p) => p.it.id)).size} models, ${placed.filter((p) => p.solid).length} solid`);
  for (const t of [...new Set(errors)]) console.error('  ! ' + t);
  if (errors.length) process.exitCode = 1;
  return placed;
}

const bw = buildBlackwater({ bare: true }), df = buildDeadFreight({ bare: true });
const a = dress('blackwater', bw, blackwater), b = dress('dead_freight', df, deadFreight);
if (!DRY && !process.exitCode) {
  const out = `// Generated by tools/world/dress.ts. Do not edit; run the tool again after an arena changed.\nimport type { LibraryData } from '../library.js';\n\nexport const BLACKWATER_LIBRARY = JSON.parse(\n  '${JSON.stringify(encode(bw, a))}',\n) as LibraryData;\n\nexport const DEAD_FREIGHT_LIBRARY = JSON.parse(\n  '${JSON.stringify(encode(df, b))}',\n) as LibraryData;\n`;
  mkdirSync(join(ROOT, 'packages/game-core/src/maps/data'), { recursive: true });
  writeFileSync(join(ROOT, 'packages/game-core/src/maps/data/arenaLibrary.ts'), out);
  console.log(`written: ${(out.length / 1024).toFixed(0)} KB`);
}
