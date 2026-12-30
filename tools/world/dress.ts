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
import { buildDeepwater } from '../../packages/game-core/src/maps/deepwater.js';
import { buildHighStakes } from '../../packages/game-core/src/maps/highStakes.js';
import { buildSunfall } from '../../packages/game-core/src/maps/sunfall.js';
import { sunfallGround } from '../../packages/game-core/src/maps/sunfallGround.js';
import { buildColdStorage } from '../../packages/game-core/src/maps/coldStorage.js';
import { coldGround } from '../../packages/game-core/src/maps/coldGround.js';
import { buildFinalCut } from '../../packages/game-core/src/maps/finalCut.js';
import { desertGround } from '../../packages/game-core/src/maps/desertGround.js';
import { buildPaperWings } from '../../packages/game-core/src/maps/paperWings.js';
import { buildSkyhook } from '../../packages/game-core/src/maps/skyhook.js';
import { buildLastTrain } from '../../packages/game-core/src/maps/lastTrain.js';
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
  /** Stands on the sand and not on a floor. */
  sand?: boolean;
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

// ------------------------------------------------------------------ Halden Deep
const DR = 4.8, DL = -4.8, DS = -9.6;
const deepwater: Row[] = [
  // ---- pipe hall: three rows of lines and valves, crossings between them
  ...list(0, [
    ['td_main_steam_pipe_run_with_valves', -43.3, 0], ['td_valve_manifold_skid', -39.3, 0], ['td_main_steam_pipe_run_with_valves', -40.4, 5.2], ['td_gas_bottle_rack', -36.9, 5.2],
    ['td_main_steam_pipe_run_with_valves', -40.4, -5.2, 180], ['td_pipe_spool_rack', -36.2, -5.2],
    ['td_switch_panel_console', -47.35, -7.2, 90], ['td_switch_panel_console', -47.35, -5.98, 90], ['td_valve_handwheel_bank', -47.2, 5.6, 90], ['td_first_aid_and_fire_point', -47.45, 9.2, 90],
    ['ph_tool_cart', -34, -1.9, 270], ['td_spill_kit_cart', -33.6, 3.2, 270], ['td_workbench_with_engineer_s_vice', -39.4, -9.9], ['ph_metal_trash_can', -44, -9.8, 20, { v: 0 }],
  ]),
  // ---- under the drill floor and under the helideck
  ...list(0, [
    ['td_blowout_preventer_stack', -24.5, -5.3], ['td_active_mud_tank_agitated', -23.4, 8.1], ['td_cooling_pump', -26.2, 1.5, 90], ['td_fuel_drums_on_a_pallet', -19.8, 2.4, 10], ['td_cargo_pallet_with_crates', -17.6, -2.6, 90],
    ['td_pipe_spool_rack', -28.6, 15.1], ['td_gas_bottle_rack', -34.7, 15.2, 180], ['td_shrink_wrapped_pallet_of_cartons', -19.4, 14.6, 5], ['td_cable_reel', -32.2, 15.2, 30],
    ['td_pallet_stack', -45, -15, 4], ['td_backup_generator', -38.4, -15.2], ['td_hose_reel', -31.6, -11.4, 90], ['td_spill_kit_cart', -20.6, -15.4, 180], ['td_mooring_rope_coil', -18.4, -13.4, 50, { solid: false }],
    ['ph_wetfloorsign_01', -30.6, 2.2, 40, { solid: false }], ['ph_tool_cart', -21.2, -9.2, 10],
  ]),
  // ---- helideck and roof of the hall
  ['td_helicopter_landing_pad', -23.9, DR - 0.22, 9.9, 0, { hang: true, into: true, solid: true }],
  ['td_light_piston_helicopter', -23.9, DR + 0.08, 9.6, 205, { hang: true, into: true, solid: true }],
  ...list(DR, [
    ['td_fuel_drums_on_a_pallet', -31.6, 17.6, 20], ['td_spill_kit_cart', -16, 17.4, 200], ['td_cargo_pallet_with_crates', -15.4, 6.4, 90],
    ['td_ventilation_skid', -44.6, -4.4], ['td_ventilation_skid', -37.6, 4.6, 180], ['td_chiller', -37, -6.4, 90], ['td_chiller', -44.8, 6.6], ['td_pallet_stack', -41, 8.6, 12], ['td_cable_reel', -41.4, 0.6, 70],
  ]),
  // ---- pump room and wells
  ...list(DL, [
    ['td_valve_manifold_skid', -43.8, -6.2], ['td_valve_manifold_skid', -38.2, -6.2, 180], ['td_cooling_pump', -44.6, 0], ['td_cooling_pump', -41.2, 0], ['td_cooling_pump', -37.8, 0],
    ['td_main_steam_pipe_run_with_valves', -40.6, 8.5], ['td_switch_panel_console', -33.65, -2.4, 270], ['td_switch_panel_console', -33.65, -1.18, 270], ['td_switch_panel_console', -33.65, 0.04, 270],
    ['td_belt_drive_air_compressor_200_litr', -47.2, -3.2, 90], ['td_spill_kit_cart', -47.4, 8.8, 90], ['ph_tool_cart', -34, 9.4, 200],
    ['td_cargo_pallet_with_crates', -30.8, -4.4, 90], ['td_core_tray_rack', -23.4, 9.8, 180],
    ['td_fuel_drums_on_a_pallet', -17, 9.6, 80], ['td_pallet_stack', -31.4, 11.6, 4], ['td_mooring_rope_coil', -46.4, 12.4, 20, { solid: false }], ['td_shrink_wrapped_pallet_of_cartons', -16.6, 3.2, 90],
  ]),
  ...[-27.4, -21.6].flatMap((x) => [-3.4, 3.4].map((z): Row => ['td_wellhead_and_christmas_tree', x, DL - 0.35, z, 90])),
  // ---- splash deck, north
  ...list(DS, [
    ['td_buoy_rack', -44, 0, 90], ['td_mooring_rope_coil', -18.6, 1.6, 0, { solid: false }], ['td_cable_reel', -19, -1.6, 40], ['td_fuel_drums_on_a_pallet', -33.4, 9.2], ['td_pallet_stack', -28.6, -9.2, 8],
    ['td_spill_kit_cart', -41.6, 14.2, 180], ['ph_life_jacket', -20, 13.8, 40, { lay: 2, solid: false }],
  ]),
  // ---- canteen: left in the middle of a meal
  ...list(0, [
    ['td_galley_unit', 26.1, -9.85], ['td_american_side_by_side_fridge_freez', 32.3, -9.7, 270], ['td_heated_servery_cabinet', 25.2, -7.9, 180], ['td_refrigerated_prep_counter', 27.1, -7.9, 180],
    ['td_mess_table_and_chairs', 22, -0.6, 90], ['td_mess_table_and_chairs', 28.4, 0.3], ['td_table_and_chair_cluster', 31.4, -7.7, 20], ['td_canteen_bench', 20, -9.4, 90], ['td_first_aid_and_fire_point', 19.65, -2.6, 90],
    ['td_canteen_stacking_chair', 24.6, -2.6, 65, { lay: 1, solid: false }], ['td_mop_and_wringer_bucket_set', 23, -9.6, 20],
  ]),
  ...list(0, [
    ['td_meal_tray_stack', 25, -7.9, 0, { under: 1.6 }], ['ph_plastic_thermos', 22, -0.2, 0, { under: 1 }], ['ph_food_apple_01', 28.8, 0.4, 0, { under: 1 }], ['ph_croissant', 27.9, 0.2, 80, { under: 1 }], ['td_tiny_chess_set', 31.4, -7.7, 15, { under: 1 }], ['ph_wooden_bowl_01', 28.2, 0.5, 0, { under: 1 }],
  ]),
  ['td_wall_clock', 28.4, 2.7, 1.5, 180, { hang: true }],
  // ---- entrance hall
  ...list(0, [
    ['td_staff_locker_bank_four_doors', 21.4, 2.05], ['td_kit_racking_with_turnout_gear', 29.4, 2.1], ['td_boot_drying_rack', 32.4, 3.4, 270], ['td_two_seat_soft_sofa', 20.1, 7.6, 90], ['td_coat_stand_with_hat', 19.6, 9.8, 40],
    ['ph_rubber_boots', 32.5, 4.6, 260, { solid: false }], ['td_duffel_bag', 24.2, 3, 30, { solid: false }], ['ph_life_jacket', 26.6, 4.6, 120, { lay: 2, solid: false }],
  ]),
  // ---- cabins: four outside, four inside; one is the sick bay, one the games room
  ...list(0, [
    ['td_bunk_double_tier', 33.7, 9.2], ['td_staff_locker_bank', 36.7, 10.05, 180], ['td_document_desk_with_monitor', 38.6, 9.95, 180], ['td_bunk_double_tier', 40.9, 9.2], ['td_staff_locker_bank_six_door', 42.4, 10.0, 180], ['td_bunk_double_tier', 45.2, 9.2],
    ['td_bunk_double_tier', 33.7, -9.2], ['td_staff_locker_bank', 36.7, -10.05], ['td_office_desk', 38.4, -9.9], ['td_office_task_chair', 38.5, -9, 170], ['td_bunk_double_tier', 40.9, -9.2], ['td_bunk_double_tier', 45.2, -9.2], ['td_staff_locker_bank_six_door', 42.5, -10.0],
    ['td_examination_table', 35.7, 4.05, 90], ['td_instrument_cabinet', 33.4, 2.4, 90], ['td_first_aid_stretcher_cabinet', 34.2, 1.8], ['td_washer_dryer_600', 40.9, 4.8, 180], ['td_washer_dryer_600', 40.2, 4.8, 180], ['td_heat_pump_tumble_dryer_600', 39.5, 4.8, 180], ['td_bunk_double_tier', 45.2, 3.6], ['td_staff_locker', 43.85, 4.7, 180],
    ['td_arcade_cabinet_pair', 36.3, -4.7, 0], ['td_two_seat_soft_sofa', 33.7, -2.6, 90], ['td_bunk_double_tier', 40.9, -3.8], ['td_staff_locker_bank', 38, -1.8, 180], ['td_records_shelf', 45, -4.8], ['td_document_desk_with_monitor', 45.2, -2.6, 270],
    ['td_duffel_bag', 34.6, 6.4, 80, { solid: false }], ['td_duffel_bag', 43, -6, 10, { solid: false }], ['ph_life_jacket', 41, 0.6, 70, { lay: 2, solid: false }],
  ]),
  // ---- outer decks, south
  ...list(0, [
    ['td_cargo_pallet_with_crates', 16.6, -7, 90], ['td_shrink_wrapped_pallet_of_cartons', 16.4, 7.4, 90], ['td_ventilation_skid', 26.4, 15], ['td_gas_bottle_rack', 40.4, 15.1, 180], ['td_fuel_drums_on_a_pallet', 30.4, -15, 8], ['td_hose_reel', 18.45, 0, 270],
    ['td_pallet_stack', 22.4, 15, 3], ['td_cable_reel', 33.2, -11.4, 20], ['td_mooring_rope_coil', 17.4, -12, 30, { solid: false }],
  ]),
  ['td_lifeboat_in_gravity_davits', 41.4, -0.3, 18.6, 0, { hang: true, into: true, solid: false }], ['td_lifeboat_in_gravity_davits', 28, -0.3, -18.6, 180, { hang: true, into: true, solid: false }],
  // ---- control room, terrace, mast
  ...list(DR, [
    ['td_curved_control_desk', 25.2, 0, 90], ['td_supervisor_chair', 26.8, -1, 270], ['td_supervisor_chair', 26.9, 1, 250], ['td_document_desk_with_monitor', 18, -4.4, 90], ['td_document_desk_with_monitor', 18, 4.4, 90], ['td_office_task_chair', 19.4, -5.7, 290], ['td_radio_and_comms_desk', 27.6, 5.8, 180],
    ['td_transmitter_cabinet', 28.4, -5.4, 270], ['td_ups_cabinet', 28.4, -4.5, 270], ['td_records_shelf', 26.4, -6.05], ['td_filing_cabinet_four_drawer', 18.4, 0, 90],
    ['td_comms_mast_with_dishes', 40, 0], ['td_ventilation_skid', 34.4, 4.8], ['td_chiller', 35.6, -5.6], ['td_chiller', 43.4, 7.4, 90], ['td_ventilation_skid', 43, -7.6, 90], ['td_cargo_pallet_with_crates', 22, -8.9], ['td_pallet_stack', 38, 9.2, 6],
  ]),
  ['ph_binoculars', 18, DR, 4.2, 100, { under: DR + 1 }], ['td_desk_telephone', 18, DR, -4.7, 90, { under: DR + 1 }], ['td_flare_pistol', 18.3, DR, 0, 70, { under: DR + 1.5, lay: 1 }], ['td_wall_clock', 28.8, DR + 2.3, 1.9, 270, { hang: true }],
  // ---- generator
  ...list(DL, [
    ['td_diesel_backup_generator', 24, -2.6], ['td_diesel_backup_generator', 24, 3, 180], ['td_switch_panel_console', 33.4, -1.83, 270], ['td_switch_panel_console', 33.4, -0.61, 270], ['td_switch_panel_console', 33.4, 0.61, 270], ['td_switch_panel_console', 33.4, 1.83, 270],
    ['td_transformer', 32.8, -9.4], ['ph_tool_cart', 20.4, 9.4, 160], ['td_fuel_drums_on_a_pallet', 24.4, 9.4, 4], ['td_fuel_drums_on_a_pallet', 25.8, 9.5, 92], ['td_battery_rack', 20, -9.9], ['td_battery_rack', 21, -9.9], ['td_spill_kit_cart', 26.6, -9.9], ['td_first_aid_and_fire_point', 33.4, 9.3, 270],
  ]),
  // ---- stores
  ...list(DL, [
    ['td_core_tray_rack', 37.7, -8], ['td_core_tray_rack', 42.8, -8, 180], ['td_stack_of_timber_pallets', 36, -3.4], ['td_shrink_wrapped_pallet_of_cartons', 37.5, -3.4], ['td_shrink_wrapped_pallet_of_cartons', 38.8, -3.4, 90], ['td_kit_racking_with_turnout_gear', 41.6, -3.4],
    ['td_kit_racking_with_turnout_gear', 39.2, 0.7], ['td_bunded_chemical_shelving', 42, 0.7], ['td_chemical_store_cabinet', 43.1, 0.7], ['td_shrink_wrapped_pallet_of_cartons', 44.4, 0.7], ['td_evidence_shelving_rack', 36.8, 4.6], ['td_evidence_shelving_rack', 38, 4.6], ['td_cargo_pallet_with_crates', 39.5, 4.6], ['td_core_tray_rack', 42.9, 4.6],
    ['td_hand_pallet_truck', 35.4, 9, 70], ['td_stack_of_storage_crates', 37.4, 9.9, 180], ['td_stack_of_storage_crates', 38.2, 9.9, 170],
  ]),
  // ---- lower deck, boat landing
  ...list(DL, [['td_shrink_wrapped_pallet_of_cartons', 16.4, -0.6, 90], ['td_cargo_pallet_with_crates', 16.4, 1, 90], ['td_pallet_stack', 38, 15, 4], ['td_cable_reel', 44.6, 14, 30], ['td_backup_generator', 32, -15.2]]),
  ...list(DS, [
    ['td_dinghy_rack', 44, 0, 90], ['td_cable_reel', 19, 2, 20], ['td_buoy_rack', 31, 9.6], ['td_fuel_drums_on_a_pallet', 33.4, -9.4], ['td_mooring_rope_coil', 24, -9, 30, { solid: false }], ['td_mooring_rope_coil', 38.6, 9.4, 70, { solid: false }],
    ['td_hull_fender_run', 32, 15.3, 0, { hang: true, solid: false, into: true }], ['td_hull_fender_run', 32, -15.3, 180, { hang: true, solid: false, into: true }],
  ]),
];

// ------------------------------------------------------------------ Meridian South freight yard
const BAL = 0.15, DK = 1.2, UP = 3.6, CAR = 1.25;
const teamShed = (s: 1 | -1): Row[] => list(BAL, [
  ['td_ventilation_skid', s * 54.8, -5.9, 0], ['td_workbench_with_engineer_s_vice', s * 50.15, -6.3, 0], ['td_collection_rack_with_tagged_tools', s * 50.15, 9.86, 180],
  ['ph_metal_trash_can', s * 51.6, 9.6, 30, { v: 0 }], ['ph_rusted_wheel_rim_01', s * 47.2, -6.2, 40, { solid: false }], ['ph_metal_jerrycan', s * 55.2, 7.2, 100],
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
  ...list(UP, [['ph_barrel_stove', -0.5, -14.15], ['ph_wooden_stool_01', 4.4, -12.7, 30]]),
  ['ph_wall_clock', -0.86, UP + 2.35, -12.7, 90, { hang: true }],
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
  ...list(0, [['td_twin_hose_dispenser', 39.5, -16.65, 270], ['td_first_aid_and_fire_point', 46, -22.3, 0], ['td_fuel_drums_on_a_pallet', 48.9, -17.1, 90]]),
  ...list(0.15, [['td_valve_handwheel_bank', 54.2, -17.3], ['ph_metal_jerrycan', 52.6, -13.5, 200]]),
  // ---- crew hut and foreman's cabin
  ...list(0.45, [
    ['td_bunk_double_tier', 49.48, 17.64], ['ph_wooden_table_02', 47, 18.35], ['ph_painted_wooden_chair_01', 47.1, 17.65, 0], ['ph_barrel_stove', 44.55, 18.35], ['td_staff_locker', 49.6, 15, 270],
    ['td_document_desk_with_monitor', -48, 18.34, 180], ['td_office_task_chair', -48.1, 17.45, 10], ['td_filing_cabinet_four_drawer', -50.6, 18.35, 180], ['ph_barrel_stove', -45.55, 18.35], ['td_staff_locker', -50.6, 15, 90],
    ['ph_boombox', 47.25, 18.45, 190, { under: 1.5 }], ['ph_tea_set_01', 46.75, 18.35, 0, { under: 1.5 }],
  ]),
  ...teamShed(1), ...teamShed(-1),
  // ---- the hijacked freight: opened crates in the boxcars' ends, clear of their doors
  ...list(CAR, [
    ['ph_wooden_military_crate', -29.4, 8.7], ['ph_wooden_military_crate', -29.4, 7.7, 180], ['td_weapon_crate', -28, 8.9, 5], ['td_ammo_crate', -18.2, 7.2, 80], ['ph_old_military_crate', -18.6, 8.4, 90, { v: 0 }],
    ['td_shrink_wrapped_pallet_of_cartons', -14.4, 8, 90], ['td_cargo_pallet_with_crates', -3, 8.6, 90], ['td_shrink_wrapped_pallet_of_cartons', 6.1, 7.6, 90], ['td_stack_of_timber_pallets', 17.3, 8.2, 90],
    ['sf_m4_carbine', -28, 8.9, 85, { under: 2, lay: 1 }],
  ]),
];

// ------------------------------------------------------------------ The Meridian Crown
const HU = 4.8, HV = -4.8;
/** One room of the hotel wing at z (middle of its bed), its bathroom behind the wall at x −35.4. */
const hotelRoom = (y: number, z: number, bed: string, bath: number | null): Row[] => [
  ...list(y, [
    [bed, -42.72, z, 90], ['ph_classicnightstand_01', -43.62, z + 1.42, 90], ['ph_classicnightstand_01', -43.62, z - 1.42, 90],
    ['td_lounge_armchair', -37.2, z + 0.9, 215],
  ]),
  ...(bath === null ? [] : list(y, [
    ['td_p_shape_shower_bath_1700', -32.72, bath + 0.6], ['td_bathroom_wc_unit_550', -34.8, bath + 0.6], ['td_hotel_bathroom_vanity_unit', -32.02, bath + 2.1, 270],
  ])),
];
const highStakes: Row[] = [
  // ---- the hall: chairs at the tables, flowers and a whale under the chandelier
  ...list(0, [
    ['ph_bar_chair_round_01', -5.4, -1.86, 180], ['ph_bar_chair_round_01', -4.2, -4.2, 0], ['ph_bar_chair_round_01', 4.1, -1.8, 190], ['ph_bar_chair_round_01', 5.2, -1.76, 170],
    ['ph_bar_chair_round_01', 5, 1.4, 0], ['ph_bar_chair_round_01', 5.9, 3.76, 180], ['ph_bar_chair_round_01', -5.9, 1.4, 10], ['ph_bar_chair_round_01', -4.9, 1.36, 350],
    ['ph_potted_plant_01', -15.5, 16.4], ['ph_potted_plant_01', 15.5, 16.4, 90], ['ph_potted_plant_01', -15.4, -9.4, 40], ['ph_potted_plant_01', 15.4, -9.4, 200],
    ['td_arcade_cabinet_pair', -12.2, 16.35, 180], ['td_arcade_cabinet_pair', 12.2, 16.35, 180], ['td_shop_cash_machine', 11.8, -9.6], ['td_shop_cash_machine', 10.9, -9.6], ['td_waste_bin_set', -9.4, -9.62],
    ['ph_security_camera_01', -15.6, 15, 90, { hang: true, solid: false }],
  ]),
  ['ph_bronze_whale_statue', 0, 0, 3.6, 25, { under: 0.7, solid: true }],
  ...list(0, [['ph_flower_heliophila', -0.6, 4.7, 10, { under: 0.7 }], ['ph_flower_heliophila', 0.6, 2.5, 190, { under: 0.7 }], ['ph_flower_heliophila', 1.05, 4.1, 100, { under: 0.7 }], ['ph_flower_heliophila', -1.05, 3, 280, { under: 0.7 }]]),
  // ---- entrance, cloakroom, gift shop
  ...list(0, [
    ['ph_potted_plant_01', -5.4, 21.4], ['ph_potted_plant_01', 5.4, 21.4, 120],
    ['td_mobile_cloakroom_rail', -9.4, 17.7], ['td_mobile_cloakroom_rail', -11.4, 17.7], ['td_rolling_garment_rail', -13.6, 17.72, 0], ['td_service_drop_off_counter_1_2_m', -7.6, 21.3, 180], ['td_umbrella_stand', -14.8, 21.5], ['td_coat_stand_with_hat', -15.5, 21.5, 30],
    ['td_magazine_and_snack_gondola', 11, 19.6, 90], ['td_shop_counter_with_till', 8.4, 17.75], ['td_wicker_basket_display_stand', 13.6, 17.6], ['td_counter_back_shelving_unit', 11.2, 17.5], ['ph_wooden_display_shelves_01', 15.68, 21.2, 0],
  ]),
  // ---- lobby
  ...list(0, [
    ['td_curved_reception_desk', -21.9, 14.85, 270], ['td_curved_reception_desk', -21.9, 17.95, 270], ['ph_chinese_cabinet', -16.42, 20.9, 270], ['td_executive_chair_with_headrest', -20, 15, 260], ['td_executive_chair_with_headrest', -19.8, 17.4, 285],
    ['td_lobby_sofa', -30.6, 12.55, 180], ['td_lobby_sofa', -30.6, 13.45, 0], ['ph_modern_coffee_table_02', -30.6, 11.15], ['ph_modern_coffee_table_01', -30.6, 14.85, 90],
    ['ph_sofa_03', -43.3, 18.4, 90], ['ph_coffee_table_round_01', -41, 18.4], ['ph_modern_arm_chair_01', -41, 20.4, 185], ['ph_modern_arm_chair_01', -40.7, 16.6, 340],
    ['td_luggage_cart', -25.6, 20.6, 80], ['td_luggage_cart', -20.2, 4.8], ['ph_vintage_suitcase', -23.4, 13.2, 70], ['ph_vintage_grandfather_clock_01', -36.6, 4.4], ['ph_marble_bust_01', -30.6, 13, 0, { under: 1 }],
    ['ph_potted_plant_01', -43.4, 21.4], ['ph_potted_plant_01', -35.4, 21.4, 60], ['ph_potted_plant_01', -26.6, 21.4, 130], ['ph_potted_plant_01', -43.4, 4.8, 200], ['ph_planter_box_03', -33.6, 4.5], ['ph_planter_box_03', -26, 4.5],
    ['ph_vintage_suitcase', -25.7, 20.4, 20, { under: 0.6 }],
  ]),
  // ---- lifts, back stairs, laundry
  ...list(0, [
    ['td_lift_car_interior', -22.55, -3.1, 0, { into: true }], ['td_lift_car_interior', -20.45, -3.1, 0, { into: true }], ['ph_potted_plant_01', -27.8, 3.4], ['ph_chinese_console_table', -18.2, 3.6, 180],
    ['td_janitorial_trolley', -23.4, -12.6, 90], ['td_staff_locker_bank_six_door', -27.98, -6.2, 90], ['td_minibar_restock_trolley', -24.6, -5.2, 5], ['td_linen_trolley_with_lid', -24.2, -8.2, 95],
    ['td_commercial_front_load_washer_900', -27.6, -21.2], ['td_commercial_front_load_washer_900', -26.6, -21.2], ['td_stacked_commercial_tumble_dryer_pa', -25.4, -21.3], ['td_stacked_commercial_tumble_dryer_pa', -24.5, -21.3], ['td_hygienic_barrier_washer', -21.6, -21],
    ['td_laundry_roll_cage', -22.4, -13.9, 180], ['td_laundry_roll_cage', -21.4, -13.9, 175], ['td_covered_linen_trolley', -23.6, -17.4, 90], ['td_linen_shelf_trolley', -20.6, -17.2, 80], ['td_wheeled_laundry_hamper', -19.6, -18.3, 20],
    ['td_linen_store_shelving', -16.42, -17, 270], ['td_linen_store_shelving', -16.42, -18.1, 270], ['td_folding_island_table_1_8_m', -24.6, -14.4, 0],
  ]),
  // ---- rooms
  ...hotelRoom(0, 1.2, 'td_king_bed_with_upholstered_headboar', -4.45), ...hotelRoom(0, -8.4, 'td_king_bed_with_upholstered_headboar', -13.0), ...hotelRoom(HU, 1.2, 'ph_gothicbed_01', -4.45), ...hotelRoom(HU, -8.4, 'td_king_bed_with_upholstered_headboar', -13.0),
  ...list(0, [
    ['td_twin_bed_with_upholstered_headboar', -42.72, -16.2, 90], ['td_twin_bed_with_upholstered_headboar', -42.72, -18.8, 90], ['ph_classicnightstand_01', -43.62, -17.5, 90], ['ph_classicconsole_01', -36.8, -21.5], ['ph_television_01', -36.8, -21.5, 0, { under: 1.2 }],
    ['td_lounge_armchair', -34, -21.2, 330], ['ph_classicconsole_01', -40.6, -4.1], ['ph_television_01', -40.6, -4.15, 0, { under: 1.2 }], ['ph_vintage_suitcase', -39.4, -14.2, 100],
  ]),
  ...list(HU, [
    ['ph_sofa_02', -43.4, -16.4, 90], ['ph_gothic_coffee_table', -41.5, -16.4], ['ph_armchair_01', -41.4, -18.6, 5], ['ph_classicconsole_01', -36.4, -21.5], ['ph_television_01', -36.4, -21.5, 0, { under: 6.2 }], ['ph_vintage_day_bed', -34.4, -14.1, 180],
    ['ph_wooden_bookshelf_worn', -43.55, -20.6, 90], ['ph_classicconsole_01', -40.4, -4.1], ['ph_brass_vase_01', -40.4, -4.15, 0, { under: 6.2, solid: false }], ['td_minibar_restock_trolley', -31.05, -13, 90], ['ph_potted_plant_01', -31, 3.4], ['ph_potted_plant_01', -28.9, -21.4],
    ['ph_vintage_suitcase', -38.4, 0, 60], ['td_freestanding_bath_1720', -38.4, -12.6, 0],
  ]),
  // ---- bar
  ...list(0, [
    ...[10.2, 11.6, 12.6, 14.4, 16].map((z, i): [string, number, number, number] => ['ph_bar_chair_round_01', 29.05, z, i * 40]),
    ['td_back_bar_spirit_shelf_run', 32.4, 12.1, 270], ['td_back_bar_glass_shelf_run', 32.4, 13.3, 270], ['td_back_bar_spirit_shelf_run', 32.4, 14.5, 270], ['td_undercounter_bottle_fridge', 32.3, 15.9, 270],
    ['td_six_tap_t_bar_font', 30, 12, 270, { under: 1.2 }], ['td_eight_tap_keg_font', 30, 15, 270, { under: 1.2 }], ['ph_cashregister_01', 34, 9.6, 180, { under: 1.2 }], ['ph_wine_bottles_01', 30, 13.4, 0, { under: 1.2 }], ['ph_wine_bottles_01', 32.2, 9.6, 0, { under: 1.2 }],
    ['td_pub_booth_four_cover', 43, 17.2, 270], ['td_pub_booth_four_cover', 43, 20.2, 270], ['td_pub_booth_four_cover', 37.3, 20.8, 0],
    ['td_upholstered_tub_chair', 20.4, 9.3, 60], ['td_upholstered_tub_chair', 22.6, 9.6, 280], ['ph_round_wooden_table_02', 21.5, 9.4], ['td_upholstered_tub_chair', 23.7, 16.4, 100], ['td_upholstered_tub_chair', 25.7, 16.9, 260], ['ph_round_wooden_table_02', 24.7, 16.7],
    ['ph_chess_set', 21.5, 9.4, 20, { under: 0.9 }], ['td_power_amplifier_rack', 17.4, 17.4, 90], ['ph_dartboard', 43.82, 6.8, 270, { hang: true, solid: false }], ['ph_potted_plant_01', 16.6, 4.7], ['ph_potted_plant_01', 43.4, 4.8, 90], ['ph_sofa_01', 40, 4.6],
  ]),
  ['ph_dartboard', 43.8, 1.5, 6.9, 270, { hang: true, solid: false }],
  // ---- kitchen: the hot line under its hoods, the pass, ovens along the wall to the count room
  ...list(0, [
    ['td_six_burner_range_with_oven', -8.2, -16.2], ['td_twin_wok_range', -7.2, -16.2], ['td_twin_basket_fryer', -6.45, -16.2], ['td_twin_basket_fryer', -5.98, -16.2], ['td_six_burner_range_with_oven', -5.25, -16.2], ['td_four_burner_range_with_oven', -4.45, -16.2],
    ['td_hot_pass_with_lamp_gantry', -6.5, -19], ['td_hot_pass_with_lamp_gantry', -4.6, -19], ['td_refrigerated_prep_counter', -2.95, -19],
    ['td_combi_oven_ten_grid', 1.36, -16.4, 270], ['td_convection_oven_on_stand', 1.38, -17.35, 270], ['td_kitchen_double_oven_housing_600', 1.5, -18.2, 270],
    ['td_double_pot_wash_sink', -4.5, -21.45], ['td_american_side_by_side_fridge_freez', -11.4, -18, 90], ['td_american_side_by_side_fridge_freez', -11.4, -19, 90], ['td_sheet_pan_rack', -11.5, -16.4, 90], ['td_bread_crate_stack', -11.4, -21.4], ['td_wheeled_bin_1100_litre', 1.1, -21.2, 270],
    ['td_wetfloor', 0, 0],
  ].filter((r) => r[0] !== 'td_wetfloor') as [string, number, number, number?, Opt?][]),
  ['td_island_extraction_canopy', -7.35, 2.75, -16.2, 0, { hang: true }], ['td_island_extraction_canopy', -5.1, 2.75, -16.2, 0, { hang: true }],
  ...list(0, [['ph_wetfloorsign_01', -9.6, -14, 40, { solid: false }], ['td_staff_locker', -10.6, -12.35], ['td_mop_and_wringer_bucket_set', -9.8, -12.4], ['td_banquet_chair_trolley', -6.6, -10.7, 90, { into: true }]].slice(0, 3) as [string, number, number, number?, Opt?][]),
  // ---- count room
  ...list(0, [
    ['td_counting_table', 6.1, -15.6], ['td_counting_table', 7.95, -15.6], ['td_task_chair_with_mesh_back', 6, -14.7, 190], ['td_task_chair_with_mesh_back', 8.2, -16.6, 10],
    ['td_cash_rack', 5, -21.6], ['td_cash_rack', 6.3, -21.6], ['td_cash_rack', 7.6, -21.6], ['td_safe_large', 9.1, -21.4], ['td_cash_trolley', 3.2, -18.6, 90], ['td_cash_trolley', 10.4, -21.4, 0], ['td_safe_large', 2.62, -15.6, 90],
    ['ph_cashregister_01', 5.2, -10.6, 180, { under: 1.2 }], ['ph_cashregister_01', 8, -10.6, 180, { under: 1.2 }], ['td_high_stool_for_touchdown_bars', 5.2, -11.6], ['td_high_stool_for_touchdown_bars', 8.1, -11.7, 30],
  ]),
  // ---- wine cellar with the hole, the vault, the strongroom
  ...list(HV, [
    ['ph_wine_barrel_01', -12.2, -10.6], ['ph_wine_barrel_01', -11.4, -10.6, 90], ['ph_wine_barrel_01', -10.6, -10.6, 30], ['td_wine_display_cabinet', -15.6, -14, 90], ['td_wine_display_cabinet', -15.6, -13.2, 90], ['ph_wooden_barrels_01', -11.9, -21.4], ['ph_wooden_barrels_01', -11.1, -21.4, 40],
    ['td_freight_sample_shelving', -9.2, -21.5], ['td_drill_rig', -9.1, -14.6, 90], ['ph_wooden_bucket_02', -9, -10.6], ['ph_portable_searchlight', -9.4, -15.6, 60],
    ['td_gold_bar_pallet', -3.2, -18.6], ['td_gold_bar_pallet', -1.98, -18.6, 180], ['td_gold_bar_pallet', -3.6, -14.5, 90], ['td_gold_bar_pallet', -3.6, -13.26, 90],
    ['td_cash_cage', -6.55, -20.6], ['td_parcel_locker_bank', -6.6, -10.4, 180], ['td_parcel_locker_bank', -5, -10.4, 180], ['td_parcel_locker_bank', -3.4, -10.4, 180], ['td_parcel_locker_bank', -1.8, -10.4, 180], ['td_parcel_locker_bank', -0.2, -10.4, 180],
    ['td_cash_rack', -7.35, -16.4, 90], ['td_cash_rack', -7.35, -17.7, 90], ['td_safe_large', -3.9, -21.4], ['td_safe_large', -2.8, -21.4],
    ['td_cash_trolley', 7.9, -13.4, 90], ['td_cash_trolley', 8.7, -13.5, 95], ['td_cash_rack', 8.6, -21.6], ['td_cash_rack', 9.9, -21.6], ['td_evidence_shelving_rack', 7, -10.42, 180], ['td_evidence_shelving_rack', 8.3, -10.42, 180], ['td_evidence_shelving_rack', 9.6, -10.42, 180], ['td_shrink_wrapped_pallet_of_cartons', 11.4, -13.6, 5],
  ]),
  ...[1, 2].flatMap((k) => list(HV + k * 0.335, ([[-3.2, -18.6, 0], [-1.98, -18.6, 180], [-3.6, -14.5, 90], [-3.6, -13.26, 90]] as const).slice(0, 5 - k).map(([x, z, t]): [string, number, number, number, Opt] => ['td_gold_bar_pallet', x, z, t, { hang: true, solid: true }]))),
  // ---- gallery and salon over the entrance
  ...list(HU, [
    ['ph_sofa_02', -15.45, 0.6, 90], ['ph_sofa_02', 15.45, 0.4, 270], ['ph_potted_plant_01', -15.5, -9.4], ['ph_potted_plant_01', 15.5, -9.4, 90], ['ph_chinese_console_table', 15.7, 10.2, 270], ['ph_chinese_console_table', -15.7, 10.6, 90], ['ph_brass_vase_02', 15.7, 10.2, 0, { under: 6 }], ['ph_brass_vase_02', -15.7, 10.6, 0, { under: 6 }],
    ['ph_chinese_armchair', -1.3, 18.5, 20], ['ph_chinese_armchair', 1.3, 18.5, 340], ['ph_chinese_sofa', -13.4, 21.2, 180], ['ph_chinese_tea_table', -13.4, 19.6], ['ph_chinese_cabinet', -15.65, 18.6, 90], ['ph_chinese_commode', 13.6, 17.4], ['ph_chinese_sofa', 13.4, 21.2, 180], ['ph_chinese_stool', 11.6, 19.2, 40],
    ['ph_antique_ceramic_vase_01', 13.2, 17.4, 0, { under: 6 }], ['ph_antique_ceramic_vase_01', 14, 17.4, 60, { under: 6 }], ['ph_potted_plant_01', 5.6, 21.4], ['ph_potted_plant_01', -5.6, 21.4, 70],
  ]),
  ['ph_chinese_chandelier', -13.4, 9.2 - 0.76, 19.6, 0, { hang: true }], ['ph_chinese_chandelier', 0, 9.2 - 0.76, 19.6, 0, { hang: true }], ['ph_chinese_chandelier', 13.4, 9.2 - 0.76, 19.6, 0, { hang: true }],
  // ---- mezzanine
  ...list(HU, [['td_soft_lounge_armchair', -34.6, 5, 0], ['td_soft_lounge_armchair', -32.8, 5, 0], ['ph_side_table_tall_01', -33.7, 4.6], ['ph_potted_plant_01', -43.5, 4.6], ['ph_potted_plant_01', -16.6, 9.2, 90], ['td_waiting_bench_five_seat', -25.2, 4.5]]),
  // ---- VIP floor, cigar lounge, balcony
  ...list(HU, [
    ['ph_bar_chair_round_01', 24, 14.1, 180], ['ph_bar_chair_round_01', 25, 11.9, 0], ['ph_bar_chair_round_01', 27.5, 8.2, 90], ['ph_bar_chair_round_01', 27.5, 9.2, 80], ['ph_bar_chair_round_01', 18.3, 15.9, 90], ['ph_bar_chair_round_01', 18.3, 17, 80], ['ph_bar_chair_round_01', 28.1, 16.4, 90], ['ph_bar_chair_round_01', 30.3, 17.4, 270],
    ['td_two_seat_soft_sofa', 21.4, 21.3, 180], ['td_two_seat_soft_sofa', 29.4, 21.3, 180], ['ph_modern_coffee_table_02', 21.4, 19.8], ['ph_modern_coffee_table_02', 29.4, 19.8], ['td_wine_display_cabinet', 33.1, 14.6, 270], ['td_wine_display_cabinet', 33.1, 13.8, 270], ['ph_potted_plant_01', 16.6, 21.4], ['ph_potted_plant_01', 33, 21.4], ['ph_potted_plant_01', 16.6, 4.6],
    ['td_back_bar_spirit_shelf_run', 16.45, 10.2, 90], ['ph_marble_bust_01', 25.4, 21.4],
    ['ph_sofa_03', 36.4, 21.3, 180], ['ph_gothic_coffee_table', 36.4, 19.4], ['ph_armchair_01', 38.7, 19.6, 260], ['ph_armchair_01', 34.7, 13.2, 80], ['ph_armchair_01', 37.6, 13.2, 280], ['ph_coffeetable_01', 36.2, 13.2, 90], ['ph_wooden_bookshelf_worn', 43.55, 18.4, 270], ['ph_wooden_bookshelf_worn', 43.55, 19.8, 270], ['ph_vintage_grandfather_clock_01', 43.55, 16.6, 270], ['ph_potted_plant_01', 43.4, 21.4],
    ['ph_outdoor_table_chair_set_01', 26, 2.4, 90], ['ph_outdoor_table_chair_set_01', 34.2, 2.4, 90], ['ph_planter_box_03', 42.8, 3.5], ['ph_planter_box_03', 23.2, 3.5],
  ]),
  ['ph_chandelier_03', 24.4, 9.2 - 1.05, 11.2, 0, { hang: true }], ['ph_chandelier_03', 28.6, 9.2 - 1.05, 16.4, 0, { hang: true }], ['ph_chandelier_03', 20, 9.2 - 1.05, 17, 0, { hang: true }], ['ph_chandelier_02', 36.4, 9.2 - 0.86, 16.4, 0, { hang: true }], ['ph_chandelier_02', 36.4, 9.2 - 0.86, 9.6, 0, { hang: true }],
  // ---- security and staff floor
  ...list(HU, [
    ['td_supervisor_desk_with_screens', -1.6, -13.9, 0], ['td_supervisor_desk_with_screens', 1.6, -13.9, 0], ['td_supervisor_chair', -1.6, -12.5, 185], ['td_supervisor_chair', 1.7, -12.4, 170], ['td_42u_server_rack_with_mesh_doors', -6.3, -15.7, 90], ['td_42u_server_rack_with_mesh_doors', 6.3, -15.7, 270], ['td_filing_cabinet_four_drawer', 6.6, -10.7, 270], ['td_staff_locker', -6.6, -10.7, 90],
    ['td_desk_telephone', 1.2, -10.5, 180, { under: 5.9 }], ['td_diagnostic_console', -12.4, -21.6], ['td_staff_locker_bank_six_door', -8.2, -21.58], ['td_staff_locker_bank_six_door', -6.9, -21.58], ['td_table_and_chair_cluster', -2.4, -19.4, 15], ['td_table_and_chair_cluster', 3.4, -19.2, 40], ['td_bean_to_cup_coffee_point', 3, -21.5], ['td_glass_door_drinks_chiller', 4.8, -21.42],
    ['td_canteen_bench', -7.5, -20.6], ['td_42u_server_rack_with_mesh_doors', 15.3, -15.6, 270], ['td_records_shelf', 15.6, -11.4, 270], ['td_office_desk', -14.4, -15.9], ['td_office_task_chair', -14.4, -15, 170], ['td_filing_cabinet_four_drawer', -15.5, -12.4, 90],
  ]),
  // ---- pool court
  ...list(0, [
    ['td_poolside_sun_lounger', 26.4, -4, 350], ['td_poolside_sun_lounger', 28.2, -4, 0], ['td_poolside_sun_lounger', 33.8, -4, 10], ['td_poolside_sun_lounger', 42.4, -7.5, 270], ['td_poolside_sun_lounger', 42.4, -12.1, 268], ['td_poolside_sun_lounger', 42.4, -16.7, 270],
    ['td_club_terrace_table_and_chairs', 34, -20.4], ['td_club_terrace_table_and_chairs', 34, -0.6, 20], ['td_poolside_towel_station', 16.6, -14.6, 90], ['td_undercounter_bottle_fridge', 26.8, -21.48], ['td_undercounter_bottle_fridge', 27.75, -21.48], ['td_back_bar_glass_shelf_run', 29, -21.6], ['ph_bar_chair_round_01', 27, -19, 180], ['ph_bar_chair_round_01', 28.4, -19.05, 200],
    ['ph_planter_box_03', 43.3, -21.4], ['ph_planter_box_03', 18, 3.4], ['ph_planter_box_03', 29.8, 3.4], ['ph_potted_plant_01', 43.4, 3.2],
  ]),
  ...list(0, [['ph_quiver_tree_02', 21, -13, 30, { under: 0.9 }], ['ph_quiver_tree_02', 30.6, -3.4, 100, { under: 0.9 }], ['ph_flower_heliophila', 21, -13, 0, { under: 0.9 }]]),
  // ---- the drive-up: guests' cars, beds with trees
  ...list(0, [
    ['td_executive_saloon', -24, 28, 90], ['td_grand_touring_coupe', -14, 31.4, 270], ['td_mid_engine_sports_car', 15, 27, 90], ['td_mid_size_suv', 26, 31, 270], ['td_classic_saloon', 38, 27.4, 90],
    ['ph_quiver_tree_01', -36, 25.8, 0, { under: 1 }], ['ph_quiver_tree_01', -36, 28.3, 120, { under: 1 }], ['ph_quiver_tree_01', 31.6, 32, 60, { under: 1 }], ['ph_quiver_tree_01', 34.4, 32, 200, { under: 1 }], ['ph_shrub_02', -36, 27, 0, { under: 1, v: 0 }],
    ['ph_flower_heliophila', 33, 32, 0, { under: 1 }], ['ph_quiver_tree_02', -3, 26, 0, { under: 1.1 }], ['ph_quiver_tree_02', 3, 26, 90, { under: 1.1 }], ['td_luggage_cart', -10.6, 24, 30], ['ph_vintage_suitcase', -9.6, 24.4, 60],
  ]),
  // ---- the yard: deliveries, bins
  ...list(0, [
    ['td_parcel_delivery_van_blue_livery', -40, -28, 90], ['td_box_van_with_rear_doors', -20, -30.6, 0], ['td_refrigerated_rigid_truck', 16, -28, 90], ['td_waste_skip', 28, -31], ['td_wheeled_bin_1100_litre', 38, -27.6, 270], ['td_wheeled_bin_1100_litre', 38, -29.1, 270], ['td_wheeled_bin_1100_litre', -7, -26.4, 90], ['td_wheeled_bin_1100_litre', -7, -27.8, 90],
    ['td_cargo_pallet_with_crates', -31, -26.4], ['td_shrink_wrapped_pallet_of_cartons', 5.4, -30.4], ['td_shrink_wrapped_pallet_of_cartons', 6.8, -30.4, 180], ['td_hand_pallet_truck', 8.4, -31, 20], ['td_bread_crate_stack', -4.6, -22.8, 0], ['td_laundry_roll_cage', -27.4, -23, 0],
  ]),
];

// ------------------------------------------------------------------ the resort of Sunfall
const SD = 2, SU = 5.4;
const sand = (rows: [string, number, number, number?, Opt?][]): Row[] => rows.map(([id, x, z, rot = 0, o = {}]) => [id, x, Math.round(sunfallGround(x, z).h * 100) / 100 - 0.03, z, rot, { ...o, sand: true }]);
/** A bungalow's furniture: u along its front, v from the front to the back, as in sunfall.ts; 0 degrees look out of its door. `k`: which of three rooms. */
const hut = (x: number, z: number, f: '+x' | '-x' | '+z' | '-z', k: number, y = SD): Row[] => {
  const turn = { '+x': 90, '-x': 270, '+z': 0, '-z': 180 }[f];
  const at = (u: number, v: number): [number, number] => (f === '+x' ? [x - v, z + u] : f === '-x' ? [x + v, z - u] : f === '+z' ? [x - u, z - v] : [x + u, z + v]);
  const put = (id: string, u: number, v: number, rot = 0, o: Opt = {}): Row => [id, ...((q) => [q[0], y, q[1]] as const)(at(u, v)), (turn + rot + 360) % 360, o] as unknown as Row;
  // (u runs to the left of somebody looking out of the door)
  const rooms: Row[][] = [
    [put('td_king_bed_with_upholstered_headboar', 1.66, 1.6), put('ph_classicnightstand_01', -2.4, 2.4), put('ph_painted_wooden_cabinet_02', -2.4, -1.9, 270), put('td_pedestal_fan', 2.4, -2.3, 30), put('ph_vintage_suitcase', -2.3, 1.5, 80)],
    [put('td_king_bed_with_upholstered_headboar', 1.66, 1.6), put('ph_chinese_cabinet', -2.4, 1.9, 270), put('ph_modern_arm_chair_01', -2.1, -1.7, 320), put('ph_potted_plant_01', 2.4, -2.4)],
    [put('ph_vintage_day_bed', 1.6, 2.3), put('ph_round_wooden_table_02', -2.1, 0.1), put('ph_painted_wooden_stool', -1.3, 0.2), put('ph_painted_wooden_cabinet_02', -2.4, 2.3, 270), put('ph_barrel_02', 2.4, -2.4), put('td_mooring_rope_coil', 2.1, -1.4, 30, { solid: false })],
  ];
  return [...rooms[k]!, put(k === 1 ? 'ph_wooden_stool_01' : 'ph_painted_wooden_bench', k === 1 ? 1.9 : 1.7, -3.25), put('ph_planter_pot_clay', -2.4, -4.0, 0, { solid: false })];
};
const IN = 18 + 1.3 + 1.6 + 2.8, OUT = 11 + 1.3 + 1.6 + 2.8;
const sunfall: Row[] = [
  // ---- lobby
  ...list(SD, [
    ['td_lobby_sofa', -3.9, -39.2], ['td_lobby_sofa', -3.9, -36.4, 180], ['ph_modern_coffee_table_02', -3.9, -37.8], ['ph_modern_arm_chair_01', -1.6, -37.8, 275], ['td_luggage_cart', -9.3, -33, 5], ['td_bell_trolley', 3.4, -31.2, 90],
    ['ph_potted_plant_01', -9.5, -30.9], ['ph_potted_plant_01', -0.4, -30.9, 90], ['ph_potted_plant_01', -9.5, -40.5, 40], ['ph_potted_plant_01', -1.4, -40.5, 200], ['ph_vintage_suitcase', -8.4, -35.4, 100], ['ph_wicker_basket_01', -3.9, -37.8, 30, { under: 2.6 }],
    ['td_desk_telephone', -8.65, -38.4, 90, { under: 3.2 }], ['ph_vintage_cabinet_01', 2.9, -40.5, 0],
  ]),
  ['ph_ceiling_fan', -4.2, SU - 0.84, -35.4, 0, { hang: true }], ['ph_ceiling_fan', 11.4, SU - 0.84, -33.6, 0, { hang: true }], ['ph_ceiling_fan', 16, SU - 0.84, -33.6, 40, { hang: true }],
  // ---- restaurant and its bar
  ...list(SD, [
    ['td_table_and_chair_cluster', 6.6, -35.2, 20], ['td_table_and_chair_cluster', 10.2, -32.6, 8], ['td_table_and_chair_cluster', 13.4, -32.7, 50], ['td_table_and_chair_cluster', 11.8, -35, 30], ['td_table_and_chair_cluster', 15.4, -34.9, 80],
    ['td_breakfast_buffet_counter_hot', 5.7, -38.4], ['td_breakfast_buffet_counter_hot', 6.32, -38.4], ['td_breakfast_buffet_counter_hot', 6.94, -38.4], ['td_breakfast_buffet_counter_hot', 7.56, -38.4],
    ['ph_bar_chair_round_01', 11.2, -38.2, 170], ['ph_bar_chair_round_01', 12.5, -38.25, 200], ['ph_bar_chair_round_01', 14, -38.2, 160], ['ph_bar_chair_round_01', 15.6, -38.2, 185],
    ['td_back_bar_spirit_shelf_run', 13.4, -40.66], ['td_back_bar_glass_shelf_run', 14.6, -40.66], ['td_back_bar_spirit_shelf_run', 15.8, -40.66], ['td_undercounter_bottle_fridge', 10.1, -40.56],
    ['td_six_tap_t_bar_font', 12, -39.25, 0, { under: 3.2 }], ['ph_wine_bottles_01', 14.8, -39.25, 0, { under: 3.2 }], ['ph_cashregister_01', 9.7, -38.3, 90, { under: 3.2 }],
    ['ph_potted_plant_01', 18.5, -30.9], ['ph_potted_plant_01', 4.5, -40.5, 90], ['ph_potted_plant_01', 8.2, -30.85, 30], ['ph_potted_plant_01', 18.5, -40.5, 50],
  ]),
  // ---- kitchen
  ...list(SD, [
    ['td_six_burner_range_with_oven', 21.9, -35], ['td_four_burner_range_with_oven', 22.7, -35], ['td_twin_basket_fryer', 23.3, -35], ['td_twin_wok_range', 24.1, -35], ['td_hot_pass_with_lamp_gantry', 22.8, -37.4],
    ['td_double_pot_wash_sink', 22.2, -31.05, 180], ['td_refrigerated_prep_counter', 29.4, -35.4, 270], ['td_combi_oven_ten_grid', 29.2, -39.4, 270], ['td_american_side_by_side_fridge_freez', 27.6, -40.4], ['td_american_side_by_side_fridge_freez', 26.6, -40.4], ['td_sheet_pan_rack', 21, -40.45],
    ['td_dish_rack_trolley', 24.6, -31.1, 90], ['td_bread_crate_stack', 29.4, -31, 84],
  ]),
  ['td_island_extraction_canopy', 22.9, SU - 0.3 - 0.75, -35, 0, { hang: true }],
  // ---- lounge upstairs
  ...list(SU, [
    ['ph_sofa_03', -9.2, -33.6, 90], ['ph_coffee_table_round_01', -7.3, -33.6], ['ph_modern_arm_chair_01', -5.4, -34.4, 280], ['ph_wooden_bookshelf_worn', -9.6, -39.4, 90], ['ph_vintage_day_bed', -3.6, -40.4], ['ph_round_wooden_table_02', -3.4, -37.4], ['ph_chess_set', -3.4, -37.4, 20, { under: 6.4 }],
    ['ph_armchair_01', -4.8, -37.4, 90], ['ph_armchair_01', -2, -37.4, 270], ['ph_potted_plant_01', -9.5, -31], ['ph_potted_plant_01', 3.4, -31, 90], ['ph_chinese_console_table', -1.6, -30.9, 180], ['ph_lambis_shell', -1.6, -30.9, 30, { under: 6.6 }], ['ph_potted_plant_01', -1, -40.5, 90],
  ]),
  // ---- three suites
  ...[4, 12.6, 21.2].flatMap((x, i) => list(SU, [
    ['td_king_bed_with_upholstered_headboar', x + 7.3, -33.4, 270], ['ph_classicnightstand_01', x + 8.2, -31.8, 270], ['ph_sofa_02', x + 4.2, i === 1 ? -36.8 : -36.4], ['ph_potted_plant_01', x + 0.5, -30.9, i * 90],
    [i === 1 ? 'ph_painted_wooden_cabinet_02' : 'ph_gothiccabinet_01', x + 0.62, -34.4, 90], ['ph_modern_coffee_table_01', x + 4.2, -35.2], ['ph_vintage_suitcase', x + 5, -32.2, 60 + i * 40],
  ])),
  ...list(SU, [['td_freestanding_bath_1720', 27.6, -37.4], ['td_linen_trolley_with_lid', 7.2, -38.75, 90], ['td_housekeeping_trolley', 19.2, -40.45], ['ph_potted_plant_01', 25, -40.5], ['ph_potted_plant_01', 5.4, -40.5]]),
  // ---- terrace
  ...list(SU, [['ph_outdoor_table_chair_set_01', -5.6, -28.7, 90], ['ph_outdoor_table_chair_set_01', 10.4, -28.7, 80], ['td_poolside_sun_lounger', 19.4, -28.6, 90], ['ph_planter_box_03', 3.6, -27.6], ['ph_planter_box_03', 14.2, -27.6], ['ph_planter_box_03', 28.6, -27.6]]),
  // ---- the pool and its deck, the arcade
  ...list(SD, [
    ['td_poolside_sun_lounger', 5, -26.5, 90], ['td_poolside_sun_lounger', 8.2, -26.5, 90], ['td_poolside_sun_lounger', 11.6, -26.5, 90], ['td_poolside_sun_lounger', 16.2, -26.5, 90],
    ['td_poolside_sun_lounger', -4.6, -24.6, 40], ['td_poolside_sun_lounger', -2.8, -25.2, 40], ['td_poolside_sun_lounger', 21, -24, 270], ['td_poolside_towel_station', 1.6, -26.6], ['ph_planter_box_03', -8.3, -19], ['ph_planter_box_03', 1.6, -19], ['ph_planter_box_03', 16.4, -19], ['ph_planter_box_03', 26.4, -19],
    ['ph_outdoor_table_chair_set_01', -7.4, -21.8, 90], ['ph_outdoor_table_chair_set_01', 23, -19.9, 90], ['ph_potted_plant_01', -9.5, -29.8], ['ph_potted_plant_01', 8.2, -29.9, 50], ['ph_potted_plant_01', 19.6, -29.9, 110], ['td_club_terrace_table_and_chairs', 11.4, -29.1, 0],
  ]),
  // ---- the beach bar
  ...list(SD, [
    ['td_six_tap_t_bar_font', -22.5, -25.3, 0, { under: 3.2 }], ['ph_wine_bottles_01', -24.4, -25.3, 0, { under: 3.2 }], ['ph_wine_bottles_01', -20.6, -25.3, 60, { under: 3.2 }], ['ph_cashregister_01', -25.1, -23.6, 270, { under: 3.2 }],
    ['ph_bar_chair_round_01', -26, -24.4, 90], ['ph_bar_chair_round_01', -26, -23.2, 80], ['ph_bar_chair_round_01', -19, -24.4, 270], ['ph_bar_chair_round_01', -19, -23.2, 250], ['td_table_and_chair_cluster', -24.6, -20.7, 30], ['td_table_and_chair_cluster', -20.2, -20.7, 10], ['td_undercounter_bottle_fridge', -18.9, -26.3],
    ['ph_barrel_01', -27.6, -25.6], ['td_bread_crate_stack', -26.2, -26.3, 5],
  ]),
  // ---- beach and garden
  ...sand([
    ['td_poolside_sun_lounger', -22.6, -16.8, 10], ['td_poolside_sun_lounger', -20.4, -16.7, 350], ['td_poolside_sun_lounger', 6, -15.3, 5], ['td_poolside_sun_lounger', 7.8, -15.8, 355], ['td_poolside_sun_lounger', 17, -15.1, 8], ['td_poolside_sun_lounger', 25.6, -16.2, 340],
    ['ph_lifebuoy', -29.4, -12.6, 40, { lay: 2, solid: false }], ['ph_lambis_shell', -24, -13.4, 60, { solid: false }], ['ph_lambis_shell', 5, -13.6, 200, { solid: false }], ['td_dinghy_rack', -44, -15.6, 80], ['ph_painted_wooden_bench', -26.8, -32.4, 160], ['ph_painted_wooden_bench', -34.4, -25.6, 270],
    ['td_net_pile_with_floats', 27.4, -13.6, 30], ['ph_ocean_buoy', 29.2, -9.6, 40, { lay: 1 }], ['td_bait_barrel', 29.4, -11.8],
  ]),
  // ---- what the sea leaves behind at low water
  ...sand([['ph_barrel_03', -8.4, 6.4, 30, { lay: 1 }], ['td_mooring_rope_coil', 9.4, 3.4, 0, { solid: false }], ['ph_ocean_buoy', 12.6, -7.2, 70, { lay: 1 }], ['ph_lambis_shell', 5, 8.6, 10, { solid: false }], ['td_bait_barrel', -12.6, -7.8, 40]]),
  // ---- the round bar on the platform
  ...list(SD, [
    ['ph_bar_chair_round_01', -2.7, -0.9, 90], ['ph_bar_chair_round_01', -2.7, 0.7, 80], ['ph_bar_chair_round_01', 2.7, -0.6, 270], ['ph_bar_chair_round_01', 2.7, 0.9, 260], ['ph_bar_chair_round_01', -0.9, -2.7, 0], ['ph_bar_chair_round_01', 0.7, -2.7, 10],
    ['td_six_tap_t_bar_font', -1.2, -1.8, 180, { under: 3.2 }], ['ph_wine_bottles_01', 1.2, -1.8, 0, { under: 3.2 }], ['ph_cashregister_01', 1.8, 0.4, 90, { under: 3.2 }], ['td_undercounter_bottle_fridge', 0, 0.42, 0],
    ['td_table_and_chair_cluster', -2.6, 5.4, 20], ['td_table_and_chair_cluster', 3.3, -4.6, 60],
  ]),
  // ---- bungalows
  ...hut(-IN, 6.4, '+x', 0), ...hut(-IN, -6.4, '+x', 1), ...hut(IN, -6.4, '-x', 0), ...hut(IN, 6.4, '-x', 1), ...hut(-6.1, OUT, '-z', 1), ...hut(6.6, OUT, '-z', 0), ...hut(14.4 + 1.3 + 1.6 + 2.8, 21.4, '-x', 2), ...hut(-40, 21, '-z', 2), ...hut(-41, -25, '+x', 0), ...hut(-37, -35.4, '+x', 1),
  // ---- the tide station in the cave
  ...list(SD, [
    ['td_curved_control_desk', -18, 38.7, 180], ['td_cooling_pump', -13.4, 38.6], ['td_cooling_pump', -11.6, 38.6], ['td_dry_cooler', -23.2, 39.2], ['td_staff_locker_bank_six_door', -8.6, 39.7, 180], ['td_filing_cabinet_four_drawer', -7, 38.4, 270], ['td_workbench_with_engineer_s_vice', -29.5, 36.6, 90],
    ['td_cargo_pallet_with_crates', -13.8, 35.4], ['ph_barrel_03', -29.4, 39.4], ['ph_barrel_01', -7.1, 35.2], ['ph_life_jacket', -20.6, 35.6, 40, { lay: 2, solid: false }],
  ]),
  // ---- the quay
  ...list(SD, [
    ['td_bowrider_on_single_axle_trailer', 16.8, 38.6], ['td_dinghy_rack', 43.6, 40.2], ['td_net_pile_with_floats', 38.6, 36.4, 90], ['td_buoy_rack', 18.2, 44.6], ['td_fish_barrow', 33.4, 33, 70], ['td_bait_barrel', 12.4, 32.4], ['td_bait_barrel', 13.7, 33.3, 50], ['td_mooring_rope_coil', 7.6, 32.4, 20, { solid: false }], ['td_mooring_rope_coil', 27, 32.3, 0, { solid: false }],
    ['td_fuel_pump_four_hose', 24.2, 32.4], ['td_net_pile_with_floats', 1, 41, 90], ['td_bread_crate_stack', 34.8, 33.4, 12], ['td_stack_of_storage_crates', 5.2, 36.6], ['td_flatbed_warehouse_trolley', 10.4, 35.4, 30], ['ph_ocean_buoy', 45.6, 33, 0], ['ph_barrel_01', 21.9, 36.4], ['ph_barrel_03', 22.2, 40.6], ['td_cargo_pallet_with_crates', 30, 32.6, 90], ['td_cargo_pallet_with_crates', 39.4, 33.8, 20],
  ]),
  // ---- harbour office
  ...list(SD, [
    ['td_radio_and_comms_desk', 7.4, 42.9, 180], ['td_office_task_chair', 7.4, 42, 10], ['td_records_shelf', 4.4, 42.6, 90], ['td_filing_cabinet_four_drawer', 9.4, 42.9, 180], ['td_filing_cabinet_four_drawer', 9.9, 42.9, 180], ['td_desk_telephone', 8, 40.1, 0, { under: 3.2 }], ['td_waiting_bench_five_seat', 10.2, 37.9, 0], ['ph_potted_plant_01', 12.9, 37.9], ['td_document_desk', 12.7, 41.8, 270],
  ]),
  // ---- boathouse
  ...list(SD, [
    ['td_compact_jet_sprint_boat', 29.6, 38.4, 90], ['td_workbench_with_engineer_s_vice', 23.6, 41.6, 90], ['td_two_shelf_tool_trolley', 24.4, 39, 20], ['td_folding_engine_hoist_2_tonne', 31.6, 42.4, 90], ['ph_barrel_03', 35.5, 36.2], ['ph_barrel_01', 34.8, 36.1], ['td_mooring_rope_coil', 25.4, 36.5, 40, { solid: false }],
  ]),
  ...list(5, [['td_stack_of_storage_crates', 24, 42.9], ['td_cargo_pallet_with_crates', 26.6, 42.8, 5], ['td_mooring_rope_coil', 29.6, 42.4, 0, { solid: false }], ['ph_barrel_03', 35.4, 43], ['ph_life_jacket', 31.4, 42.6, 70, { lay: 2, solid: false }]]),
  // ---- the service yard
  ...sand([['td_wheeled_bin_1100_litre', 33.6, -40.4], ['td_wheeled_bin_1100_litre', 35.2, -40.4], ['td_three_axle_flatbed_truck', 44.6, -37.2, 0], ['td_bread_crate_stack', 34.6, -35, 80], ['td_laundry_roll_cage', 30.8, -31.6, 90], ['td_cargo_pallet_with_crates', 36.8, -34.6, 10]]),
];

// ------------------------------------------------------------------ checks
// ------------------------------------------------------------------ Station Halvard
/**
 * A piece with its back to a wall: `side` is the way it faces, `c` the wall's inner face, `a` where along it. The boxes of
 * the model decide how far its middle stands off.
 */
const back = (side: '+x' | '-x' | '+z' | '-z', c: number, y: number, rows: [string, number, Opt?][]): Row[] => rows.map(([id, a, o = {}]) => {
  const rot = { '+z': 0, '+x': 90, '-z': 180, '-x': 270 }[side], it = cat.items.get(id);
  if (!it) throw new Error('no such model: ' + id);
  const b = it.v[o.v ?? 0]!.c.map((q) => turned(q, 0, 0, 0, rot)), g = 0.015;
  const x0 = Math.min(...b.map((q) => q.x0)), x1 = Math.max(...b.map((q) => q.x1)), z0 = Math.min(...b.map((q) => q.z0)), z1 = Math.max(...b.map((q) => q.z1));
  const r = (n: number) => Math.round(n * 1000) / 1000;
  return side === '+z' ? [id, a, y, r(c - z0 + g), rot, o] : side === '-z' ? [id, a, y, r(c - z1 - g), rot, o] : side === '+x' ? [id, r(c - x0 + g), y, a, rot, o] : [id, r(c - x1 - g), y, a, rot, o];
});
const snow = (rows: [string, number, number, number?, Opt?][]): Row[] => rows.map(([id, x, z, rot = 0, o = {}]) => [id, x, Math.round(coldGround(x, z).h * 100) / 100 - 0.03, z, rot, { ...o, sand: true }]);
const PW = 0.07, OW = 0.15; // half the thickness of partitions and of the outer walls
const station: Row[] = [
  // ---- main lab: fume cupboards and freezers along the walls, two islands one shoots over
  ...back('-z', 5 - PW, 0, [['td_biosafety_cabinet', -16.4], ['td_fume_cupboard', -24.8, { solid: true }]]),
  ...back('+z', -5 + PW, 0, [['td_minus_eighty_freezer', -25.3], ['td_instrument_cabinet', -20.6], ['td_instrument_cabinet', -19.6], ['td_minus_eighty_freezer', -15.0]]),
  ...back('-x', -14.2 - PW, 0, [['td_centrifuge_and_analyser_bench', -0.6]]),
  ...list(0, [
    ['td_kitchen_island_1800', -22.6, 1.7, 90], ['td_high_collaboration_table', -20.4, -1.2, 90], ['td_saddle_stool', -21.7, -0.9], ['td_saddle_stool', -23.7, 2.0, 60], ['td_liquid_nitrogen_dewar', -15.0, -2.4],
    ['ph_industrial_microscope', -22.6, 2.1, 90, { under: 1.3 }], ['td_petri_dish_stack', -22.6, 1.3, 40, { under: 1.3 }], ['ph_vintage_microscope', -20.4, -0.7, 270, { under: 1.4 }], ['td_ampoule_rack', -20.4, -1.7, 15, { under: 1.4 }],
  ]),
  // ---- gear room: between the snow and the lab
  ...back('+z', -5 + PW, 0, [['td_staff_locker_bank_six_door', -27.6], ['td_boot_drying_rack', -33.2]]),
  ...back('-z', 5 - PW, 0, [['td_staff_locker_bank_six_door', -32.8], ['td_locker_bank_twelve_door', -31.6], ['td_coat_stand_with_hat', -27.4]]),
  ...back('-x', -26 - PW, 0, [['td_visitor_bench', 4.0]]),
  ...list(0, [['td_canteen_bench', -30, 1.4, 90], ['ph_rubber_boots', -33.4, -1.6, 90, { solid: false }], ['td_duffel_bag', -30.1, 2.0, 80, { under: 0.7 }], ['ph_rubber_boots', -29.2, 3.6, 200, { solid: false }]]),
  // ---- microscopy, bomb site A
  ...back('-z', 13 - OW, 0, [['td_centrifuge_and_analyser_bench', -20.2], ['td_minus_eighty_freezer', -15.0], ['td_incubator', -24.2]]),
  ...back('+z', 5 + PW, 0, [['td_document_desk', -16.2], ['td_records_shelf', -22.6]]),
  ...list(0, [['td_bench_desk_back_to_back_pair', -21.6, 8.7, 0], ['ph_industrial_microscope', -21.6, 9.0, 0, { under: 1 }], ['ph_industrial_microscope', -21.2, 8.3, 180, { under: 1 }], ['td_meeting_chair_on_castors', -21.9, 10.1, 170], ['td_saddle_stool', -16.6, 10.6]]),
  // ---- cold lab in the north-west: cores are cut here
  ...back('-z', 13 - OW, 0, [['td_double_scrub_sink', -26.4], ['td_minus_eighty_freezer', -31.6], ['td_minus_eighty_freezer', -32.5]]),
  ...back('+x', -34 + OW, 0, [['td_warehouse_shelf_trolley', 6.4]]),
  ...list(0, [['td_kitchen_island_1800', -28.6, 10.2, 0], ['td_petri_dish_stack', -28.2, 10.2, 0, { under: 1.3 }], ['ph_vintage_microscope', -29.1, 10.2, 180, { under: 1.3 }], ['td_oxygen_cylinder_trolley', -25.6, 6, 270]]),
  // ---- the locked test room
  ...back('+z', -13 + OW, 0, [['td_small_animal_hutch_rack', -28.6]]),
  ...back('-z', -5 - PW, 0, [['td_fume_cupboard', -28.0], ['td_records_shelf', -33.0]]),
  ...list(0, [['td_examination_table', -29.6, -8.4, 90], ['td_saddle_stool', -30.6, -7.6]]),
  // ---- sample prep
  ...back('+z', -13 + OW, 0, [['td_double_scrub_sink', -23.4]]),
  ...back('-z', -5 - PW, 0, [['td_benchtop_autoclave', -15.0, { solid: true }], ['td_sort_tray_rack', -20.4]]),
  ...list(0, [['td_linen_shelf_trolley', -15.6, -11.6, 90], ['td_minus_eighty_freezer', -24.34, -6, 90]]),
  // ---- mess: tables, a shelf of books, the chess set nobody finishes
  ...list(0, [
    ['td_mess_table_and_chairs', 0.7, 15.2, 0], ['td_mess_table_and_chairs', 3.0, 18.4, 90], ['ph_chess_set', 3.0, 18.4, 20, { under: 1.1 }], ['td_two_seat_soft_sofa', -5.4, 18.6, 90], ['ph_modern_coffee_table_01', -4.1, 18.6, 0],
    ['ph_book_encyclopedia_set_01', -4.1, 18.4, 60, { under: 0.8 }],
  ]),
  ...back('-x', 6 - PW, 0, [['td_records_shelf', 19.6]]),
  ...back('+x', -6 + PW, 0, [['ph_wooden_bookshelf_worn', 13.2]]),
  // ---- kitchen
  ...back('-x', 14.2 - OW, 0, [['td_american_side_by_side_fridge_freez', 19.8]]),
  ...back('-z', 20.5 - PW, 0, [['td_crockery_shelf_unit', 7.2]]),
  ...back('+x', 6 + PW, 0, [['td_freestanding_range_cooker_900', 15.4]]),
  ...list(0, [['td_kitchen_island_with_sink_1800', 9.4, 17.2, 90], ['td_filter_coffee_machine', 9.4, 17.8, 90, { under: 1.3 }], ['ph_vintage_electric_kettle', 9.4, 16.6, 200, { under: 1.3 }]]),
  // ---- radio room
  ...back('-x', 14.2 - OW, 0, [['td_corner_desk_with_left_return', 22.2]]),
  ...back('+z', 20.5 + PW, 0, [['td_records_shelf', 11.6], ['td_rack_shelf_and_console_unit', 6.6]]),
  ...list(0, [['sf_old_style_military_radio', 13.6, 22.0, 270, { under: 1.0 }], ['td_office_task_chair', 12.4, 22.4, 80], ['sf_radio_receiver_an_grr_5', 6.6, 20.9, 0, { under: 1.2 }]]),
  // ---- coat hall
  ...back('+z', 20.5 + PW, 0, [['td_boot_drying_rack', -4.6], ['td_locker_bank_twelve_door', -0.6]]),
  ...back('-z', 26 - OW, 0, [['td_visitor_bench', -5.0], ['td_coat_stand_with_hat', 5.6]]),
  // ---- bunks
  ...back('+x', -14.2 + OW, 0, [['td_bunk_double_tier', 13.6], ['td_bunk_double_tier', 19.0]]),
  ...back('-x', -6 - PW, 0, [['td_bunk_double_tier', 18.4], ['ph_painted_wooden_cabinet_02', 13.2]]),
  // ---- day room beside them
  ...back('+z', 20.5 + PW, 0, [['td_visitor_sofa_three_seat', -7.6]]),
  ...back('-z', 26 - OW, 0, [['ph_modern_wooden_cabinet', -12.4]]),
  ...list(0, [['ph_television_01', -12.4, 25.5, 180, { under: 1.0 }], ['ph_modern_coffee_table_02', -8.2, 22.6, 0], ['ph_chess_set', -8.2, 22.6, 10, { under: 0.7 }]]),
  // ---- ring corridor: thin things along the walls
  ...back('+z', 20.5 + PW, 0, [['td_first_aid_and_fire_point', -12.7]]),
  ...back('-z', -9 - OW, 0, [['td_flatbed_platform_trolley', 8.2]]),
  // ---- control room
  ...list(0, [['td_curved_control_desk', 31.5, 1.4, 0], ['td_office_task_chair', 30.9, 0.2, 10], ['td_office_task_chair', 32.7, 0.1, 340]]),
  ...back('+z', -7 + PW, 0, [['td_switchgear', 28.4]]),
  ...back('-x', 34 - OW, 0, [['td_records_shelf', -5.4]]),
  // ---- pump room
  ...back('+z', 7 + 0.1, 0, [['td_cooling_pump', 15.1]]),
  // ---- generator hall
  ...back('+z', 7 + 0.1, 0, [['td_battery_rack', 23.0], ['td_two_shelf_tool_trolley', 22.0]]),
  ...back('-x', 34 - OW, 0, [['td_belt_drive_air_compressor_200_litr', 9.6]]),
  ...list(0, [['td_oil_drum', 33.3, 12.2], ['td_oil_drum', 32.6, 12.4, 40]]),
  // ---- fuel store and switch room
  ...back('+z', -13 + OW, 0, [['td_fuel_drums_on_a_pallet', 21.4], ['td_switchgear', 24.6], ['td_switchgear', 26.0], ['td_transformer', 32.4]]),
  ...back('-z', -7 - 0.1, 0, [['td_battery_rack', 20.8], ['td_battery_rack', 27.4]]),
  ...list(0, [['td_oil_drum', 15.0, -7.7], ['td_oil_drum', 15.7, -7.7, 70], ['ph_metal_jerrycan', 16.2, -7.5, 20, { solid: false }]]),
  // ---- boiler house
  ...list(0, [['td_two_shelf_tool_trolley', 26.8, 6.2, 90], ['td_cooling_pump', 15.6, -4.4, 0]]),
  // ---- vehicle bay: the snowcat over its pit, a snowmobile, sledges
  ...list(0, [['td_snowcat_tracked_vehicle', 9.4, -17.8, 0, { solid: true }], ['td_skidoo_snowmobile', 11.6, -26.6, 200], ['td_stack_of_five_tyres_on_a_pallet', -5.6, -27.6, 0], ['td_rolling_tool_chest_with_seven_draw', 5.4, -13.1, 0], ['td_oil_drum', 13.6, -13.2], ['td_oil_drum', 12.9, -13.0]]),
  ...back('-x', 14.2 - OW, 0, [['td_workbench_with_engineer_s_vice', -21.9]]),
  // ---- workshop under the office
  ...back('+x', -14.2 + OW, 0, [['td_workbench_with_engineer_s_vice', -27.4], ['td_salvage_workbench', -22.6]]),
  ...back('-x', -7 - PW, 0, [['td_component_drawer_cabinet', -18.4]]),
  // ---- the foreman's office over it
  ...back('+x', -14.2 + OW, 3.3, [['td_document_desk', -16.6]]),
  // ---- outside: what drives, what is towed
  ...snow([['td_skidoo_snowmobile', -26.4, -20.4, 60], ['td_cargo_sled', -29.0, -22.5, 90], ['td_skidoo_snowmobile', 21.6, -16.8, 100], ['td_snowcat_tracked_vehicle', 40.2, 6.4, 90], ['td_cargo_sled', 12.6, -34.6, 0], ['td_skidoo_snowmobile', -22.4, 31.4, 250]]),
];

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
      const ok = boxes.some((b) => x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && Math.abs(b.max.y - y) < 0.03) || (y === 0 && !!map.terrain) || !!o.sand;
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

// ------------------------------------------------------------------ Kronplatz
const LO = -7.2, TKT = 3.8;
const F9G = 0.08, F9H = 0.45, F9T = 0.62;
const desert = (rows: [string, number, number, number?][]): Row[] => rows.map(([id, x, z, rot = 0]) => [id, x, Math.round(desertGround(x, z).h * 100) / 100 - 0.02, z, rot, { sand: true }]);
/** Beyond the last dune: what nobody walks to stands half in the sand. */
const parked = (id: string, x: number, y: number, z: number, rot: number): Row => [id, x, y, z, rot, { hang: true, solid: false }];
const paperWings: Row[] = [
  // ---- out there, row upon row
  parked('td_regional_jet_airliner', -67, 0.6, 26, 62), parked('td_regional_jet_airliner', -68, 0.4, -6, 58), parked('td_midsize_business_jet', -66, 0.6, -34, 74),
  parked('td_regional_jet_airliner', 67, 0.4, 24, 298), parked('td_regional_jet_airliner', 68, 0.6, -8, 303), parked('td_twin_engine_business_jet', 65, 0.6, -38, 285),
  parked('td_regional_jet_airliner', -14, 0.6, 56, 172), parked('td_regional_jet_airliner', 18, 0.8, 57, 186), parked('td_tiltrotor_transport_aircraft', 46, 0.8, 55, 200),
  parked('td_regional_jet_airliner', 4, 0.6, -57, 8), parked('td_regional_jet_airliner', -26, 0.8, -57, 352), parked('td_midsize_business_jet', 34, 0.6, -56, 14),
  // ---- the apron: what still has its wings
  ...desert([['td_very_light_personal_jet', -10.4, -4.6, 200], ['td_radial_engine_biplane', 9.0, 5.6, 90], ['td_ground_power_unit_cart', -7.2, 11.6, 15], ['td_aircraft_tug_with_tow_bar', -22.4, 7.8, 172]]),
  ...desert([['td_site_fuel_bowser', 9.6, -11.2, 65], ['td_fuel_drums_on_a_pallet', -8.4, -13.8, 20], ['td_luggage_cart', -23.6, 11.0, 70], ['td_luggage_cart', -24.0, -10.8, 110]]),
  // ---- behind the big hull
  ...desert([['td_aviation_fuel_bowser', -44.6, 14.6, 8], ['td_stack_of_five_tyres_on_a_pallet', -38.2, 5.0, 0], ['td_tyre_stack', -38.0, -4.4, 30], ['td_cargo_pallet_with_crates', -45.6, -15.6, 12]]),
  ...desert([['td_expedition_camper_van', -36.4, -31.6, 40], ['td_towable_fuel_bowser', -42.4, 25.4, 330]]),
  // ---- the wing field
  ...desert([['td_stack_of_timber_pallets', 18.0, -12.8, 5], ['td_light_piston_helicopter', 28.6, -29.6, 35], ['td_aviation_fuel_bowser', 30.0, 23.0, 82]]),
  ...desert([['td_ground_power_unit_cart', 39.6, 5.6, 0], ['td_flatbed_platform_trolley', 39.4, -7.4, 80], ['td_step_ladder', 21.8, 9.0, 200]]),
  // ---- the hangar: engines come here to be mended, or to be sold
  ...back('-z', 37.4, F9G, [['td_tool_repair_bench_with_vice', -8.2], ['td_tool_pegboard_panel', -5.6], ['td_workbench_with_engineer_s_vice', 8.2], ['td_oil_and_grease_shelf', 5.4], ['td_staff_locker_bank_four_doors', -17.4], ['td_paint_base_and_tint_shelf', 17.6]]),
  ...back('+x', -20, F9G, [['td_belt_drive_air_compressor_200_litr', 34.8], ['td_gas_bottle_rack', 26.4]]),
  ...back('-x', 20, F9G, [['td_collection_rack_with_tagged_tools', 34.6], ['td_oil_and_additive_shelf_unit', 26.6]]),
  ...list(F9G, [['td_folding_engine_hoist_2_tonne', 3.6, 31.0, 90], ['td_rolling_tool_chest_with_seven_draw', -3.4, 32.8, 200], ['ph_tool_cart', 13.2, 30.6, 20], ['td_engine_block', 13.6, 33.2, 0], ['td_fuel_drums_on_a_pallet', -13.4, 32.6, 0], ['td_hand_pallet_truck', -8.4, 27.6, 60]]),
  ...list(F9G, [['td_stock_picking_safety_ladder', 6.6, 27.4, 180], ['ph_old_military_compressor', -18.4, 28.2, 0]]),
  // its control room
  ...back('-x', 4.1, F9G, [['td_switch_panel_console', 24.0]]),
  ...list(F9G, [['td_office_task_chair', -2.6, 25.9, 200]]),
  // ---- the tower
  ...back('-x', -12.3, F9G, [['td_staff_kitchenette_run', -35.4]]),
  ...back('+z', -37, F9G, [['td_filing_cabinet_four_drawer', -15.0]]),
  ...list(F9G, [['td_document_desk', -16.0, -32.6, 90], ['td_office_task_chair', -14.8, -32.4, 270]]),
  ...back('-z', -29, 3.7, [['td_radio_and_comms_desk', -13.0]]),
  ...list(3.7, [['td_supervisor_chair', -13.2, -30.9, 10], ['td_document_desk', -15.6, -34.0, 0], ['ph_vintage_radio_transceiver', -15.4, -34.0, 0, { under: 5 }], ['td_supervisor_chair', -15.8, -35.2, 190]]),
  // ---- the hut of whoever stayed
  ...back('+x', 12, F9G, [['ph_barrel_stove', -35.8]]),
  ...back('-x', 16.92, F9G, [['ph_wooden_bookshelf_worn', -31.6]]),
  ...list(F9G, [['ph_rockingchair_01', 14.2, -35.6, 60], ['ph_vintage_suitcase', 13.0, -31.4, 90]]),
  ...back('-x', 22, F9G, [['ph_vintage_day_bed', -31.4]]),
  ...back('+z', -37, F9G, [['ph_electric_stove', 21.4], ['ph_shelf_01', 17.9]]),
  ...list(F9G, [['ph_painted_wooden_stool', 20.2, -33.4, 0], ['ph_chess_set', 20.2, -33.4, 10, { under: 1 }], ['ph_wine_barrel_01', 21.4, -34.2, 0], ['ph_vintage_oil_lamp', 21.4, -34.2, 0, { under: 2 }]]),
  // behind it, his garden
  ...desert([['ph_barrel_03', 23.4, -36.0, 0], ['td_solar_dryer', 24.6, -33.6, 270]]),
  // ---- what people left in the hold and in the hulls
  ...list(F9H, [['td_luggage_cart', -31.0, 16.6, 4], ['ph_vintage_suitcase', -28.7, 13.8, 80], ['ph_vintage_suitcase', -28.7, 12.9, 95], ['td_cargo_pallet_with_crates', -30.9, -17.0, 90], ['ph_vintage_suitcase', -28.7, -14.0, 85], ['td_crate_of_oil_bottles', -28.6, -7.4, 90]]),
  ...list(F9T, [['ph_vintage_suitcase', 24.0, 16.1, 178], ['td_canteen_stacking_chair', 33.6, 14.2, 20], ['ph_vintage_suitcase', 22.6, -16.1, 2], ['ph_metal_toolbox', 32.8, -14.0, 40], ['ph_vintage_suitcase', 46.3, 3.8, 92], ['td_oil_drum', 46.2, -5.2, 0]]),
];
const finalCut: Row[] = [
  // ---- gate yard: what brought everybody here
  ...list(0, [['td_classic_saloon', -36.4, 30.6, 90], ['td_executive_saloon', -29.6, 30.8, 84]]),
  ...list(0, [['td_waste_bin_set', -36.6, 5.0, 0], ['td_road_cone_rack', -25.0, 19.6, 0]]),
  ...list(0, [['ph_wooden_picnic_table', -27.0, 6.4, 90], ['td_110_v_site_transformer_with_festoo', -26.4, 15.4, 0], ['ph_portable_generator', -34.4, 20.6, 60]]),
  // ---- backlot
  ...list(0, [['ph_painted_wooden_bench', -12.6, 28.0, 180], ['ph_painted_wooden_bench', 12.6, 22.2, 0], ['td_four_door_saloon', 7.6, 23.4, 92]]),
  ...list(0.14, [['ph_wine_barrel_01', -20.4, 21.2, 0], ['td_plastic_produce_crate', -18.4, 29.6, 10], ['td_newspaper_and_magazine_rack', -8.4, 29.6, 180]]),
  // the café, the cutting room, the wardrobe
  ...list(0, [['td_club_terrace_table_and_chairs', -16.2, 32.2, 20], ['td_shop_counter_with_till', -12.8, 32.0, 90]]),
  ...back('-z', 36, 0, [['td_back_bar_glass_shelf_run', -12.6], ['td_coffee_machine_station', -14.6]]),
  ...back('-z', 36, 0, [['td_records_shelf', -1.6], ['td_records_shelf', 3.4]]),
  ...list(0, [['td_document_desk', 0.8, 32.0, 180], ['td_office_task_chair', 0.8, 33.2, 0]]),
  ...list(0, [['td_rolling_garment_rail', 13.8, 32.0, 90], ['td_rolling_garment_rail', 16.4, 32.4, 90], ['td_rolling_garment_rail', 19.2, 32.0, 90], ['td_garment_steamer_cabinet', 20.3, 35.4, 180]]),
  // ---- canteen: hot food behind the hatch, tables in the room
  ...back('+x', -44.9, 0, [['td_convection_bakery_oven', -4.0], ['td_freestanding_fridge_freezer_600', -5.4], ['td_crockery_shelf_unit', -8.0], ['td_sheet_pan_rack', -10.4]]),
  ...back('-x', -39.5, 0, [['td_undercounter_bottle_fridge', -2.6]]),
  ...back('+x', -39.3, 0, [['td_heated_servery_cabinet', -6.6]]),
  ...list(0, [['td_mess_table_and_chairs', -36.8, -15.4, 90], ['td_mess_table_and_chairs', -36.6, -10.4, 90], ['td_food_court_table_and_chair_set', -29.0, 0.6, 0], ['td_food_court_table_and_chair_set', -26.6, -2.2, 40], ['td_food_court_table_and_chair_set', -27.4, -13.6, 0]]),
  ...back('-x', -22.4, 0, [['td_drinks_vending_machine', -5.2], ['td_snack_vending_machine', -6.3], ['td_drinks_vending_machine', -14.8]]),
  ...back('+x', -44.9, 0, [['td_staff_locker_bank_six_door', -15.4], ['td_staff_locker_bank_six_door', -16.7], ['td_cleaning_trolley', 1.6]]),
  ...list(0, [['td_mess_table_and_chairs', -24.8, -10.0, 0], ['ph_potted_plant_02', -44.2, -19.2, 40], ['td_waste_bin_set', -39.0, -19.4, 0]]),
  // ---- make-up and dressing rooms
  ...list(0, [['td_rolling_garment_rail', -38.6, -30.6, 90], ['td_rolling_garment_rail', -36.6, -31.0, 90], ['td_garment_steamer_cabinet', -41.4, -30.4, 0], ['td_two_seat_soft_sofa', -34.4, -27.8, 0], ['td_supervisor_chair', -43.4, -24.4, 90]]),
  ...back('+x', -44.9, 0, [['td_bathroom_double_vanity_unit_1200', -22.4], ['td_bathroom_double_vanity_unit_1200', -24.4]]),
  ...back('-z', -20.4, 0, [['td_rolling_garment_rail', -43.0], ['td_vanity_trough_with_two_basins', -34.6]]),
  ...list(0, [['td_supervisor_chair', -43.4, -22.4, 90], ['td_lobby_sofa', -31.0, -21.2, 180], ['ph_potted_plant_01', -29.6, -25.8, 0]]),
  ...back('+z', -36, 0, [['td_bathroom_double_vanity_unit_1200', -43.0], ['td_two_seat_soft_sofa', -39.6], ['td_rolling_garment_rail', -33.4], ['td_wrapped_garment_a_frame', -31.0]]),
  ...back('+z', -36, 0, [['td_heated_waiting_bench', -25.4]]),
  ...back('-x', -22.4, 0, [['td_visitor_bench', -30.8]]),
  // ---- prop store: what does not fit on shelves
  ...back('+z', -36, 0, [['ph_painted_wooden_cabinet', -20.6], ['ph_gothic_statue', -11.0], ['ph_horse_statue_01', 5.0], ['td_arcade_cabinet_pair', 12.8]]),
  ...list(0, [['ph_chinese_sofa', -11.0, -24.0, 90], ['ph_wine_barrel_01', -1.8, -23.6, 0], ['ph_wine_barrel_01', -2.0, -32.4, 30], ['td_flatbed_warehouse_trolley', 12.9, -30.8, 90], ['ph_old_military_crate', 20.8, -31.4, 90], ['ph_wooden_crate_01', 20.6, -24.4, 10]]),
  // ---- workshop
  ...list(0, [['td_salvage_workbench', 35.4, -13.6, 90]]),
  ...back('-x', 44.9, 0, [['td_tool_repair_bench_with_vice', -8.4], ['td_paint_base_and_tint_shelf', -23.0], ['td_paint_tinting_dispenser', -25.2], ['td_component_drawer_cabinet', -29.6]]),
  ...back('+z', -36, 0, [['td_sticker_timber_stack', 27.0], ['td_tool_pegboard_panel', 33.0], ['td_workbench_with_engineer_s_vice', 35.4]]),
  ...list(0, [['td_banded_timber_bundle', 34.0, -28.4, 90], ['td_offcut_bin', 27.4, -20.4, 0], ['td_airless_paint_spray_rig', 36.6, -22.4, 30], ['td_stack_of_timber_pallets', 25.0, -18.4, 0]]),
  ...list(0, [['td_salvage_workbench', 30.6, -19.4, 0], ['td_banded_timber_bundle', 40.2, -31.4, 0], ['td_stack_of_timber_pallets', 38.6, -12.6, 20], ['td_two_shelf_tool_trolley', 33.4, -10.2, 90], ['td_sticker_timber_stack', 30.2, -24.4, 90], ['td_goods_trolley', 38.0, -26.6, 0]]),
  // ---- tank stage
  ...list(0, [['td_cable_reel', 41.6, 18.6, 40], ['td_shrink_wrapped_pallet_of_cartons', 34.6, 20.2, 0], ['td_goods_trolley', 28.6, -1.6, 90]]),
  ...list(0, [['ph_portable_searchlight', 32.0, 19.8, 200], ['td_tripod_light', 43.8, 1.4, 320]]),
  ...back('+z', -3.7, 0, [['td_cooling_pump', 41.2], ['td_warehouse_shelf_trolley', 30.6]]),
  ...back('+x', 22.4, 0, [['td_staff_locker_bank_six_door', 2.4], ['td_stack_of_storage_crates', 15.6]]),
  // ---- old sets
  ...list(0, [['td_stack_of_storage_crates', 33.6, 34.6, 0], ['ph_barrel_stove', 24.2, 24.0, 0], ['td_floodlight_mast', 43.0, 34.4, 30], ['td_cargo_pallet_with_crates', 34.6, 24.4, 20]]),
  // ---- the two rooms behind glass, and under the stage
  ...back('+z', -17, 5.4, [['td_lobby_sofa', -26.6]]),
  ...list(5.4, [['td_document_desk', -24.4, -10.2, 270], ['td_office_task_chair', -25.4, -10.2, 90], ['ph_television_01', -28.6, -4.0, 180, { solid: false }]]),
  ...back('-z', 17, 5.4, [['td_records_shelf', 26.6]]),
  ...list(5.4, [['td_radio_and_comms_desk', 24.2, 10.2, 90], ['td_office_task_chair', 25.6, 10.2, 270]]),
  ...list(-3.4, [['td_cable_reel', -5.2, 5.2, 20], ['td_component_drawer_cabinet', 5.6, -5.9, 0], ['ph_barrel_03', 5.8, 5.6, 0]]),
];

const lastTrain: Row[] = [
  // ---- upper platforms: what people wait on, along the walls between the arches
  ...back('-z', 8.75, 0, [['td_heated_waiting_bench', -20], ['td_heated_waiting_bench', -12], ['td_heated_waiting_bench', 3.8], ['td_drinks_vending_machine', 11.4], ['td_snack_vending_machine', 12.5], ['td_waste_bin_set', -5.0]]),
  ...back('+z', -8.75, 0, [['td_heated_waiting_bench', -20], ['td_snack_vending_machine', -12.6], ['td_drinks_vending_machine', -11.6], ['td_waste_bin_set', 2.5]]),
  ...list(0, [['td_duffel_bag', -20.6, 8.0, 30, { solid: false }], ['ph_vintage_suitcase', 4.9, 7.7, 200, { solid: false }]]),
  // ---- arcade: a kiosk on wheels in the middle, benches back to back
  ...list(0, [['td_concourse_kiosk_cart', -12, 12.5, 180], ['td_back_to_back_concourse_bench', -22.4, 12.4, 0], ['td_back_to_back_concourse_bench', -4.6, 11.7, 90], ['td_newspaper_and_magazine_rack', -14.2, 12.6, 200], ['td_coffee_stand', 22.4, 12.2, 180],
    ['td_food_court_table_and_chair_set', 25.6, 12.0, 0], ['ph_potted_plant_01', -27.6, 14.9, 40], ['ph_potted_plant_01', 18.2, 14.9, 100], ['td_concourse_cleaning_trolley', 9.0, 10.3, 90]]),
  ...back('-z', 15.48, 0, [['td_concourse_cash_machine', -17.7], ['td_concourse_cash_machine', -6.6], ['td_drinks_vending_machine', 3.4], ['td_heated_waiting_bench', 7.2], ['td_heated_waiting_bench', 11.4], ['td_snack_vending_machine', 14.8]]),
  // the baker's
  ...back('-z', 20, 0, [['td_convection_bakery_oven', -28.6], ['td_banneton_proving_rack', -27.4], ['td_cooling_rack_trolley', -26.3], ['td_crockery_shelf_unit', -22.4], ['td_sheet_pan_rack', -19.4]]),
  ...list(0, [['td_shop_counter_with_till', -24.6, 17.3, 180], ['td_heated_servery_cabinet', -22.2, 17.3, 180], ['td_wicker_basket_display_stand', -19.0, 16.6, 270], ['td_bread_crate_stack', -29.2, 16.8, 80]]),
  // papers and books
  ...back('-z', 20, 0, [['td_records_shelf', -16.6], ['td_records_shelf', -15.0], ['td_magazine_and_snack_gondola', -9.2]]),
  ...list(0, [['td_magazine_and_snack_gondola', -14.4, 17.6, 90], ['td_shop_counter_with_till', -10.4, 17.4, 180], ['td_accessory_spinner_rack', -7.0, 16.6, 30], ['td_newspaper_and_magazine_rack', -17.4, 17.4, 90]]),
  // lost property
  ...back('-z', 20, 0, [['td_parcel_locker_bank', -2.4], ['td_click_and_collect_locker_bank', 0.4]]),
  ...list(0, [['td_shop_counter_with_till', 0.9, 17.4, 180], ['ph_vintage_suitcase', 2.6, 18.6, 80, { solid: false }], ['td_umbrella_stand', 2.7, 19.5, 0, { solid: false }], ['td_duffel_bag', -4.8, 16.4, 60, { solid: false }], ['ph_wheelchair_01', -4.5, 17.4, 60]]),
  // coffee
  ...back('-z', 20, 0, [['td_back_bar_glass_shelf_run', 19.4], ['td_undercounter_bottle_fridge', 20.8], ['td_coffee_machine_station', 24.6], ['td_undercounter_bottle_fridge', 26.0]]),
  ...list(0, [['td_bar_counter_till_position', 19.6, 17.6, 180], ['td_glazed_cash_desk_display_case', 21.0, 17.6, 180], ['td_food_court_table_and_chair_set', 27.6, 17.6, 0]]),
  // ---- signal room, bomb site A
  ...back('+z', -14.9, 0, [['td_compute_rack', 5.8], ['td_telephone_rack', 6.9], ['td_rod_position_display', 8.4], ['td_transmitter_cabinet', 10.0]]),
  ...back('+x', 2.1, 0, [['td_filing_cabinet_four_drawer', -10.6]]),
  ...back('-x', 13.9, 0, [['td_radio_and_comms_desk', -10.6]]),
  ...list(0, [['td_supervisor_chair', 6.7, -10.9, 20], ['td_supervisor_chair', 9.4, -11.0, 340]]),
  // ---- the passage behind it, the switch room, the store
  ...back('+z', -20, 0, [['td_staff_locker_bank_six_door', 2.4], ['td_staff_locker_bank_six_door', 3.7], ['td_visitor_bench', 6.2], ['td_first_aid_and_fire_point', 12.6], ['td_cleaning_trolley', -3.2], ['td_mop_and_wringer_bucket_set', -4.2], ['td_ladder_rack_with_step_and_extensio', -12.6]]),
  ...back('-x', 30, 0, [['td_switchgear', -12.4], ['td_switchgear', -13.9], ['td_switchgear', -15.4], ['td_battery_rack', -17.2]]),
  ...back('+z', -20, 0, [['td_switch_panel_console', 24.0], ['td_switch_panel_console', 25.3], ['td_ups_cabinet', 27.0]]),
  ...back('+z', -20, 0, [['td_warehouse_shelf_trolley', -28.6], ['td_road_cone_rack', -26.8], ['td_paint_base_and_tint_shelf', -24.2]]),
  ...back('+x', -30, 0, [['td_workbench_with_engineer_s_vice', -16.6]]),
  // ---- staff rooms at the ends of the upper level
  ...back('+x', -44, 0, [['td_staff_locker_bank_six_door', 4.4], ['td_staff_locker_bank_six_door', 5.7], ['td_records_shelf', 12.6]]),
  ...back('-z', 16, 0, [['td_crockery_shelf_unit', -41.6], ['td_freestanding_fridge_freezer_600', -40.4]]),
  ...list(0, [['td_mess_table_and_chairs', -40.2, 12.0, 90], ['td_key_cabinet', -30.6, 12, 270, { hang: true, solid: false }]]),
  ...back('-x', 44, 0, [['td_switchgear', -4.4], ['td_switchgear', -5.9], ['td_records_shelf', -12.6]]),
  ...back('+z', -16, 0, [['td_document_desk', 40.6]]),
  ...list(0, [['td_office_task_chair', 40.7, -14.6, 170], ['td_goods_trolley', 41.6, -8.4, 90]]),
  // ---- ticket hall
  ...list(TKT, [['td_back_to_back_concourse_bench', -39.4, 6.0, 90], ['td_back_to_back_concourse_bench', -39.4, -6.0, 90], ['ph_potted_plant_01', -43.3, 0.0, 0], ['ph_potted_plant_02', -31.2, 12.3, 30], ['ph_potted_plant_02', -31.2, -12.3, 70], ['ph_wetfloorsign_01', -33.0, -7.8, 30, { solid: false }]]),
  ...back('-x', -35.6, TKT, [['td_concourse_charging_bench', 1.8], ['td_queue_display', -1.6]]),
  ...back('+x', -34.2, TKT, [['td_heated_waiting_bench', 0.0]]),
  // ---- lower platforms
  ...back('-z', 7.7, LO, [['td_curved_concourse_bench', 12], ['td_curved_concourse_bench', 4], ['td_curved_concourse_bench', 20], ['td_waste_bin_set', -7.0]]),
  ...back('+z', -7.7, LO, [['td_curved_concourse_bench', -12], ['td_curved_concourse_bench', -4], ['td_waste_bin_set', 7.0], ['td_curved_concourse_bench', 22.8]]),
  ...back('-z', 7.7, LO, [['td_drinks_vending_machine', -11.4]]),
  ...back('+z', -7.7, LO, [['td_snack_vending_machine', 12.6]]),
  // ---- the siding, bomb site B
  ...back('-z', 17, LO, [['td_workbench_with_engineer_s_vice', -20.6], ['td_tool_pegboard_panel', -18.4], ['td_component_drawer_cabinet', -17.0], ['td_belt_drive_air_compressor_200_litr', -9.4], ['td_core_tray_rack', -1.6]]),
  ...list(LO, [['td_cable_reel', -4.6, 15.4, 0], ['td_stack_of_timber_pallets', 0.4, 12.4, 0], ['td_two_shelf_tool_trolley', -11.0, 10.4, 90], ['ph_metal_toolbox', -12.0, 10.3, 40, { solid: false }], ['td_step_ladder', -19.6, 10.4, 90], ['td_oil_drum', -28.8, 10.2], ['td_oil_drum', -28.9, 11.0, 60]]),
  // ---- landings of the escalators
  ...back('-z', 17, LO, [['td_heated_waiting_bench', 6.0], ['td_drinks_vending_machine', 9.0], ['td_heated_waiting_bench', 21.6], ['td_concourse_cash_machine', 25.0]]),
  ...back('+z', -17, LO, [['td_heated_waiting_bench', -6.0], ['td_snack_vending_machine', -9.0], ['td_heated_waiting_bench', -21.6], ['td_ticket_dispenser', -25.0]]),
  ...list(LO, [['td_back_to_back_concourse_bench', 23.6, 12.6, 90], ['td_back_to_back_concourse_bench', -23.6, -12.6, 90]]),
  // ---- substation between its transformers
  ...back('+z', -17, LO, [['td_breaker_and_rotary_drill_rack', 0.4], ['td_battery_rack', 13.2], ['td_battery_rack', 14.2], ['td_battery_rack', 15.2]]),
  ...back('-x', 30, LO, [['td_switchgear', -10.6], ['td_switchgear', -12.1]]),
  ...list(LO, [['td_cable_reel', 1.4, -13.4, 40]]),
  // ---- depot and old depot, pump room and cable room
  ...back('-x', 44, LO, [['td_pipe_spool_rack', 8.4]]),
  ...back('-z', 17, LO, [['td_tool_repair_bench_with_vice', 33.4], ['td_staff_locker_bank_six_door', 36.6]]),
  ...list(LO, [['td_flatbed_warehouse_trolley', 33.4, 8.0, 0], ['td_cable_reel', 40.0, 3.4, 90]]),
  ...back('-x', 44, LO, [['td_warehouse_shelf_trolley', 5.4], ['td_component_drawer_cabinet', 11.6], ['td_tool_pegboard_panel', 13.4]]),
  ...back('-z', 17, LO, [['td_belt_drive_air_compressor_200_litr', 40.6], ['td_oil_drum', 42.6], ['td_oil_drum', 43.4]]),
  ...list(LO, [['td_stack_of_timber_pallets', 36.4, 5.0, 10], ['td_two_shelf_tool_trolley', 34.6, 13.6, 70], ['td_road_cone_rack', 30.9, 9.6, 90]]),
  ...back('+x', -44, LO, [['td_records_shelf', -5.0], ['td_heated_waiting_bench', -12.6]]),
  ...back('+z', -17, LO, [['td_goods_trolley', -40.8], ['td_stack_of_timber_pallets', -33.6]]),
  ...list(LO, [['td_shrink_wrapped_pallet_of_cartons', -38.6, -9.8, 0], ['td_cable_reel', -34.0, -9.2, 30]]),
  ...back('+x', -44, LO, [['td_warehouse_shelf_trolley', -8.2], ['td_paint_base_and_tint_shelf', -15.0]]),
  ...list(LO, [['td_oil_drum', -43.3, -3.2, 0], ['td_oil_drum', -42.5, -3.1, 40], ['td_cleaning_trolley', -36.4, -14.6, 60], ['td_two_shelf_tool_trolley', -40.6, -6.6, 20]]),
  ...back('+z', -17, LO, [['td_valve_handwheel_bank', 41.0], ['td_battery_rack', 38.8]]),
  ...back('-x', 44, LO, [['td_main_steam_pipe_run_with_valves', -10.0], ['td_switch_panel_console', -4.6]]),
  ...list(LO, [['td_cooling_pump', 39.4, -8.6, 0]]),
  ...back('+x', -44, LO, [['td_compute_rack', 6.4], ['td_compute_rack', 7.3], ['td_ups_cabinet', 8.4], ['td_telephone_rack', 10.6]]),
  ...back('-z', 17, LO, [['td_ladder_rack_with_step_and_extensio', -40.4]]),
  ...list(LO, [['td_cable_reel', -39.4, 12.0, 70]]),
];

// ------------------------------------------------------------------ Meridian One: a tower of raw concrete, and one with carpets
const F41 = 0, F42 = 3.8, F43 = 7.6, F44 = 11.4;
const skyhook: Row[] = [
  // ==== west, 41: where the hoist lands
  ...back('-x', -8.2, F41, [['td_cement_bag_pallet', -2.6], ['td_facing_brick_pack', 0.4], ['td_110_v_site_transformer_with_festoo', 3.4]]),
  ...back('-x', -17.25, F41, [['td_breaker_and_rotary_drill_rack', -2.5]]),
  ...list(F41, [['td_waste_skip', -21, 11.3, 0], ['td_salvaged_brick_stack_on_pallets', -20.4, -11.9, 4], ['td_shrink_wrapped_pallet_of_cartons', -23.6, -11.8, 12], ['td_cable_reel', -17.4, 11.6, 70], ['td_hand_pallet_truck', -15.2, -11.2, 200], ['ph_portable_generator', -9.4, 11.6, 90]]),
  ...list(F41, [['ph_cement_bag', -10.1, -4.2, 40, { solid: false }], ['ph_metal_toolbox', -17.9, 3.9, 80], ['ph_plastic_jerrycan', -9.3, 10.6, 20]]),
  // the site office and the two huts of the gangs
  ...back('+z', 5.02, F41, [['td_site_office_counter_with_screen', -28], ['td_staff_locker_bank_six_door', -34.6]]),
  ...back('-z', -5.02, F41, [['td_workbench_with_engineer_s_vice', -28], ['td_staff_locker_bank_six_door', -34.6]]),
  ...back('-x', -25.12, F41, [['td_staff_kitchenette_run', 3.2]]),
  // (in the rooms beside the shaft everything stands along the outer wall: their doors and the hatch stay free)
  ...back('+x', -26.75, F41, [['td_large_format_printer', -2.52]]),
  ...list(F41, [['td_table_and_chair_cluster', -28.9, 3.0, 15], ['ph_metal_stool_01', -30.4, -3.6, 0], ['td_packing_bench_with_tape_and_carton', -33.8, -4.2, 0]]),
  ...list(F41, [['ph_vintage_microwave', -28.6, 3.0, 40, { under: 1.2 }], ['ph_plastic_thermos', -29.1, 2.8, 0, { under: 1.2 }]]),
  // ==== west, 42: formwork, bars, what one bends and ties them with
  ...list(F42, [['td_open_frame_generator', -9.6, 11.4, 90], ['td_welding_set_with_torch_and_leads', -17.8, 11.8, 180], ['td_stack_of_timber_pallets', -21, 11.9, 3], ['td_cement_bag_pallet', -24, 11.8, 90]]),
  ...list(F42, [['td_ladder_rack_with_step_and_extensio', -21, -12.0, 0], ['td_cable_reel', -17.2, -11.6, 30], ['td_salvage_workbench', -33.6, -12.1, 0], ['td_facing_brick_pack', -34.4, 11.6, 80], ['td_belt_drive_air_compressor_200_litr', -26.4, -11.9, 0]]),
  ...back('+x', -26.75, F42, [['td_rolling_tool_chest_with_seven_draw', -2.4]]),
  ...back('+x', -18.88, F42, [['td_gas_bottle_rack', 2.4]]),
  ...list(F42, [['ph_metal_toolbox', -10.2, -10.6, 30], ['ph_cement_bag', -33.2, 10.4, 65, { solid: false }], ['ph_wooden_bucket_01', -15.5, 11.5, 0]]),
  // ==== west, 43: bare, but for the corner behind the boards
  ...list(F43, [['td_step_ladder', -16.6, 11.4, 200], ['td_stack_of_timber_pallets', -22.4, 11.9, 0], ['td_cement_bag_pallet', -21.4, -11.9, 90], ['td_drill_rig', -17.4, -11.6, 30], ['td_airless_paint_spray_rig', -34.2, 11.4, 90]]),
  ...back('-x', -25.12, F43, [['td_road_cone_rack', 2.6]]),
  ...list(F43, [['ph_wooden_stool_01', -30.6, -8.4, 10], ['ph_wooden_stool_01', -33.2, -9.0, 60], ['ph_metal_stool_01', -31.2, -10.9, 0], ['ph_boombox', -34.6, -6.4, 220, { solid: false }], ['ph_trashbag', -34.7, -12.0, 30]]),
  // ==== west, 44: open sky, and a penthouse nobody was to know of
  ...list(F44, [['td_shrink_wrapped_pallet_of_cartons', -20.8, 10.8, 8], ['td_facing_brick_pack', -17.0, -9.4, 15], ['td_stack_of_timber_pallets', -12.6, 6.8, 80], ['td_cable_reel', -13.4, -6.4, 40], ['td_belt_drive_air_compressor_200_litr', -26.6, 8.8, 90], ['ph_portable_generator', -31.4, 9.6, 30]]),
  ...back('-x', -28.3, F44, [['ph_sofa_02', -6.4]]),
  ...list(F44, [['ph_modern_coffee_table_01', -30.2, -6.4, 0], ['ph_mid_century_lounge_chair', -33.8, -6.2, 300], ['ph_potted_plant_01', -31.2, -5.0, 0], ['ph_ceramic_vase_01', -30.2, -6.5, 0, { under: F44 + 1 }]]),
  // ==== east, 41: the lobby
  ...list(F41, [['td_curved_reception_desk', 15.9, 2.2, 270], ['ph_bronze_whale_statue', 21.6, 9.2, 60], ['ph_pachira_aquatica_01', 12.5, 11.9, 0], ['ph_pachira_aquatica_01', 17.6, 11.9, 40], ['ph_pachira_aquatica_01', 9.7, -11.7, 80]]),
  ...back('+x', 11.7, F41, [['td_lobby_sofa', 2.5]]),
  ...back('+z', -12.8, F41, [['td_visitor_bench', 19.4], ['td_visitor_bench', 22.8]]),
  ...back('+x', 17.25, F41, [['ph_potted_plant_01', -2.1]]),
  ...back('-z', -5.12, F41, [['td_parcel_locker_bank', 23.9]]),
  ...back('+x', 25.12, F41, [['td_snack_vending_machine', 3.4]]),
  ...back('-x', 26.75, F41, [['td_drinks_vending_machine', -2.2]]),
  ...list(F41, [['td_curved_concourse_bench', 29.8, 3.2, 180], ['ph_potted_plant_02', 34.9, 3.9, 0], ['ph_potted_plant_02', 34.9, -3.9, 90]]),
  ...back('+z', 5.02, F41, [['td_locker_bank_twelve_door', 27.6], ['td_locker_bank_twelve_door', 28.7], ['td_shrink_wrapped_pallet_of_cartons', 34.6]]),
  ...back('-z', -5.02, F41, [['td_three_stream_recycling_station', 27.6], ['td_janitorial_trolley', 34.8]]),
  // ==== east, 42: offices nobody has moved into yet
  ...list(F42, [['td_bench_desk_six_positions_with_cabl', 12.7, -9.4, 90], ['td_task_chair_with_mesh_back', 11.3, -10.6, 80], ['td_task_chair_with_mesh_back', 11.2, -8.2, 110]]),
  ...list(F42, [['td_laptop_and_docking_station', 12.4, -10.0, 90, { under: F42 + 1 }], ['td_desk_telephone', 13.0, -8.6, 270, { under: F42 + 1 }], ['ph_office_notepads', 13.0, -10.3, 250, { under: F42 + 1 }]]),
  ...back('-x', 18.88, F42, [['td_tambour_storage_cupboard', 3.0]]),
  ...back('+x', 17.25, F42, [['ph_potted_plant_01', -2.1]]),
  ...back('-z', 5.08, F42, [['td_multifunction_printer', 14.1]]),
  ...list(F42, [['ph_dining_table', 20.8, 11.0, 0], ['td_cantilever_meeting_chair', 20.2, 9.95, 0], ['td_cantilever_meeting_chair', 21.4, 9.95, 10], ['td_cantilever_meeting_chair', 20.2, 12.1, 180], ['td_cantilever_meeting_chair', 21.5, 12.1, 200], ['td_mobile_whiteboard', 18.0, 11.9, 180], ['ph_pachira_aquatica_01', 24.4, 12.0, 0]]),
  ...back('+z', 5.12, F42, [['td_tambour_storage_cupboard', 21.0], ['td_tambour_storage_cupboard', 22.1]]),
  ...back('-z', -5.12, F42, [['td_bean_to_cup_coffee_point', 20.2], ['td_two_seat_soft_sofa', 22.2]]),
  ...list(F42, [['td_120_degree_three_wing_workstation', 31.6, 10.2, 20], ['td_task_chair_with_mesh_back', 30.6, 11.4, 140], ['td_corner_desk_with_left_return', 28.8, -11.6, 0], ['td_executive_chair_with_headrest', 28.8, -10.4, 190], ['td_acoustic_phone_booth', 34.4, -12.0, 0], ['td_lobby_armchair', 34.6, -7.0, 250]]),
  ...list(F42, [['td_tea_point_island', 29.4, -2.4, 90], ['td_locker_bank_twelve_door', 34.5, 4.9, 180]]),
  // ==== east, 43: how one could live here
  ...back('-x', 13.3, F43, [['td_king_bed_with_upholstered_headboar', -5.5]]),
  ...list(F43, [['ph_painted_wooden_nightstand', 12.9, -4.0, 270], ['ph_ceramic_vase_02', 12.9, -4.0, 0, { under: F43 + 1 }], ['ph_potted_plant_01', 9.5, -12.0, 0]]),
  ...back('+x', 13.5, F43, [['ph_modern_wooden_cabinet', -5.6]]),
  ...back('+x', 17.25, F43, [['td_american_side_by_side_fridge_freez', -3.2], ['td_kitchen_tall_pull_out_unit_300', -2.58], ['td_kitchen_double_oven_housing_600', -2.08]]),
  ...list(F43, [['ph_sofa_03', 22.0, 5.65, 0], ['ph_modern_coffee_table_02', 22.0, 7.3, 0], ['ph_mid_century_lounge_chair', 24.2, 7.2, 260], ['ph_modern_arm_chair_01', 19.7, 7.0, 95], ['ph_ceramic_vase_03', 21.6, 7.7, 0, { under: F43 + 0.8 }], ['ph_pachira_aquatica_01', 24.3, 12.0, 0], ['ph_potted_plant_01', 9.6, 12.0, 0]]),
  ...back('-z', -5.12, F43, [['ph_wooden_bookshelf_worn', 20.0]]),
  ...list(F43, [['ph_round_wooden_table_02', 16.2, -11.6, 0], ['ph_modern_arm_chair_01', 17.6, -11.8, 280], ['ph_food_pomegranate_01', 16.2, -11.6, 0, { under: F43 + 1 }], ['ph_wicker_basket_01', 12.2, 4.6, 20, { under: F43 + 1.3 }], ['ph_food_lime_01', 12.2, 4.6, 0, { under: F43 + 1.4 }]]),
  ...back('+z', 5.3, F43, [['td_twin_bed_with_upholstered_headboar', 28.4], ['ph_modern_wooden_cabinet', 34.2]]),
  ...list(F43, [['td_freestanding_bath_1720', 29.6, -11.9, 90], ['td_close_coupled_wc', 26.2, -12.4, 0], ['ph_potted_plant_02', 34.9, -12.0, 0], ['ph_ottoman_01', 33.6, -8.0, 30], ['td_lobby_armchair', 29.6, 3.6, 200], ['ph_potted_plant_01', 34.9, 4.2, 0]]),
  // ==== east, 44: a garden over the town
  ...list(F44, [['td_poolside_sun_lounger', 15.6, 3.4, 270], ['td_poolside_sun_lounger', 15.6, 5.0, 270], ['ph_outdoor_table_chair_set_01', 15.4, -4.4, 20], ['ph_outdoor_table_chair_set_01', 30.2, 3.2, 80], ['td_air_conditioner_outdoor_unit', 27.4, -3.6, 90], ['td_air_conditioner_outdoor_unit', 27.4, -2.6, 90]]),
];

const ARENAS: [name: string, map: MapDef, rows: Row[]][] = [
  ['blackwater', buildBlackwater({ bare: true }), blackwater], ['dead_freight', buildDeadFreight({ bare: true }), deadFreight], ['deepwater', buildDeepwater({ bare: true }), deepwater],
  ['high_stakes', buildHighStakes({ bare: true }), highStakes], ['sunfall', buildSunfall({ bare: true }), sunfall], ['cold_storage', buildColdStorage({ bare: true }), station], ['last_train', buildLastTrain({ bare: true }), lastTrain], ['final_cut', buildFinalCut({ bare: true }), finalCut], ['paper_wings', buildPaperWings({ bare: true }), paperWings], ['skyhook', buildSkyhook({ bare: true }), skyhook],
];
const done = ARENAS.map(([name, map, rows]) => [name, map, dress(name, map, rows)] as const);
if (!DRY && !process.exitCode) {
  const out = "// Generated by tools/world/dress.ts. Do not edit; run the tool again after an arena changed.\nimport type { LibraryData } from '../library.js';\n" +
    done.map(([name, map, placed]) => `\nexport const ${name.toUpperCase()}_LIBRARY = JSON.parse(\n  '${JSON.stringify(encode(map, placed))}',\n) as LibraryData;\n`).join('');
  mkdirSync(join(ROOT, 'packages/game-core/src/maps/data'), { recursive: true });
  writeFileSync(join(ROOT, 'packages/game-core/src/maps/data/arenaLibrary.ts'), out);
  console.log(`written: ${(out.length / 1024).toFixed(0)} KB`);
}
