/**
 * What a library model is made of when it breaks (packages/game-core/src/destruction): the
 * material that decides how it takes damage, and what goes up inside it, as 'sheet!cylinder'.
 * Read by encode.ts for every placed piece. Rules match whole words of the model's name (`*` is a
 * wildcard inside a word); the first one that matches wins, the size decides the rest.
 */
import type { MaterialId } from '../../packages/game-core/src/index.js';
import type { Item } from './catalog.js';

const words = (list: string): RegExp => new RegExp(`(^|_)(${list.trim().split(/\s+/).map((w) => w.replace(/\*/g, '[a-z0-9]*')).join('|')})(_|$)`);

/** Single models whose name says little or the wrong thing. */
const NAMED: Record<string, string> = {
  air_conditioner_outdoor_unit: 'sheet', armchair_01: 'fabric', back_bar_glass_shelf_run: 'glass', back_bar_spirit_shelf_run: 'glass', banneton_proving_rack: 'wood', barrel_stove: 'steel', barbershopchair_01: 'fabric',
  bean_to_cup_coffee_point: 'device', bell_trolley: 'sheet', boat_on_a_cradle_under_a_winter_co: 'vehicle', bottle_capping_lever: 'sheet', brake_roller_tester_plate_set: 'steel', bunsen_burner: 'sheet', camera_bag: 'fabric', cat_condo_unit: 'fabric',
  cheesebox_01: 'wood', coat_stand_with_hat: 'wood', cottage_entry_vestibule: '', crate_of_oil_bottles: 'plastic', crash_cart: 'sheet', crockery_shelf_unit: 'sheet', display_hanger_set: 'plastic', drawer_cabinet: 'wood', electronics_collection_pallet: 'device',
  evidence_board_with_pinned_photogr: 'wood', field_screen: 'fabric', fire_hydrant: 'steel', first_aid_stretcher_cabinet: 'sheet', food_court_counter_unit: 'sheet', food_court_table_and_chair_set: 'plastic', food_trolley: 'sheet', galley_unit: 'sheet', garden_gloves_01: 'fabric',
  glass_door_drinks_chiller: 'device', glazed_cash_desk_display_case: 'glass', gold_bar_pallet: 'steel', gothic_statue: 'stone', green_cabbage: 'plant', hand_pallet_truck: 'sheet', hand_truck: 'sheet', horse_head: 'wood', bull_head: 'wood', hygienic_barrier_washer: 'sheet', insulator_bank: 'ceramic',
  kite_shield: 'wood', lambis_shell: 'ceramic', lashed_double_ladder: 'wood', latrine_screen: 'fabric', lift_car_interior: '', lion_head: 'stone', long_life_food: 'cardboard', magazine_and_snack_gondola: 'sheet', magnifying_glass_01: 'glass', metal_detector: 'device', military_combat_boot: 'fabric',
  mobile_whiteboard: 'plastic', modern_tactical_vest_plate_carrier: 'fabric', modified_thermos: 'sheet', modular_street_seating: 'timber', mountainside: '', multipack_of_water: 'plastic', newspaper_and_magazine_rack: 'sheet', oil_filled_portable_radiator: 'sheet', packing_bench_with_tape_and_carton: 'timber',
  painted_wooden_chair_01: 'wood', panelled_pillar_with_brass_rail: 'timber', paper_storage_cage: 'wire', parcel_cage_loaded: 'wire', pedestal_rock_breaker: 'steel', petrol_pressure_washer: 'sheet', planter_pot_clay: 'ceramic', plunger: 'plastic', portable_radio_beacon: 'device', price_totem_sign: 'sheet',
  projector_screen: 'fabric', queue_display: 'device', radio_pouch: 'fabric', refrigerated_curved_pastry_case: 'glass', rendezvous_map_board: 'wood', rescue_tender: 'vehicle', road_cone_rack: 'plastic', round_spectacles: 'glass', rubble_pile_large: 'concrete', russian_food_cans_01: 'sheet', sample_vial_rack: 'glass', seeding_tray_01: 'plastic',
  service_drop_off_counter_1_2_m: 'wood', shop_counter_with_till: 'wood', site_mesh_fence_panel_3_m: 'wire', slatwall_panel_1_2_by_2_4_m: 'wood', snack_gondola_1_8_m: 'sheet', solvent_bottle_shelf: 'glass', spray_paint_bottles: 'sheet', spray_paint_bottles_02: 'sheet', stethoscope: 'plastic', street_rat: 'fabric',
  tactical_plate_carrier_vest_game_r: 'fabric', test_tube_rack: 'glass', truck_dump_pocket: '', typewriter: 'device', undercounter_bottle_fridge: 'device', vault_door_circular: 'steel', water_bath: 'device', wellhead_and_christmas_tree: 'steel', wheelchair_01: 'sheet', windbreak_screen: 'fabric', wine_display_cabinet: 'glass',
  kitchen_island_with_sink_1800: 'wood', kitchen_sink_base_unit_600: 'wood', bathroom_wc_unit_550: 'ceramic', vanity_trough_with_two_basins: 'ceramic', kitchen_island_1800: 'wood', kitchen_island_with_breakfast_bar: 'wood', staff_kitchenette_run: 'wood', tea_point_island: 'wood', chemistry_set: 'glass', net_pile_with_floats: 'fabric',
  bathroom_double_vanity_unit_1200: 'wood', bathroom_vanity_unit_800_in_gloss: 'wood', hotel_bathroom_vanity_unit: 'wood', kitchen_tall_pull_out_unit_300: 'wood', kitchen_double_oven_housing_600: 'wood', kitchen_microwave_and_oven_housing: 'wood', integrated_fridge_carcass_540: 'wood', acoustic_phone_booth: 'wood', '120_degree_three_wing_workstation': 'wood',
  weather_balloon_winch_trailer: 'vehicle', site_office_counter_with_screen: 'wood', supervisor_desk_with_screens: 'wood', radio_and_comms_desk: 'wood', document_desk_with_monitor: 'wood', wheeled_loader_with_tipping_bucket: 'vehicle', body_scanner: 'device', supply_drop_under_canopy: 'wood', supply_cache_under_a_tarp: 'wood', sandbag_emplacement: 'fabric',
  classicnightstand_01: 'wood', painted_wooden_nightstand: 'wood', plastic_jerrycan: 'plastic', tactical_vest10: 'fabric', spa_reception_desk: 'wood', canteen_cover: 'fabric', dutch_ship_large_01: 'timber', lateral_sea_marker: 'steel', cable_reel: 'timber',
  open_frame_generator: 'steel', portable_generator: 'steel', three_well_bain_marie: 'sheet', twin_basket_fryer: 'sheet', shopping_basket_stack: 'plastic', chinese_console_table: 'wood', classicconsole_01: 'wood', rodent_proof_chest: 'sheet', barrel_back_carrier: 'fabric',
  baseball_bat: 'wood', boot_drying_rack: 'sheet', entrance_boot_scraper: 'steel', key_cutting_booth: 'wood', passport_booth: 'wood', visitation_booth: 'wood', two_seat_gyroplane: 'vehicle', tandem_seat_jet_trainer: 'vehicle', umbrella_stand: 'sheet', water_carrier: 'plastic',
  garment_steamer_cabinet: 'sheet', upright_garment_steamer: 'sheet', rotating_garment_carousel: 'sheet', waiting_bench_five_seat: 'sheet', adhesive_strip_pack: 'cardboard', cigarette_pack: 'cardboard', pack_of_biscuits: 'cardboard', lattice_radio_mast_11_m: 'steel',
  pass_through_hatch: 'sheet', travel_boat_hoist_with_slings: 'steel', trawler_wheelhouse: 'sheet', bark_debris_01: 'wood', branch_broom: 'wood', bread_crate_stack: 'plastic', hot_food_cabinet: 'sheet', ice_core_drill_rig: 'sheet', ice_core_sample_rack: 'sheet', ice_plant_hopper: 'sheet',
  root_storage_bin: 'sheet', tracked_screening_plant: 'steel', wine_bottles_01: 'glass', wooden_bucket_01: 'wood', wooden_bucket_02: 'wood', cellar_cooler_unit: 'sheet', dry_cooler: 'sheet', oil_cooler: 'sheet', street_lamp_01: 'sheet', street_lamp_02: 'sheet', pastic_torch_6v: 'plastic',
  small_plastic_torch: 'plastic', signal_flashlight: 'device', vintage_flashlight: 'device', double_stack_well_wagon: 'steel', double_stack_well_wagon_loaded: 'steel', hot_air_balloon_and_basket: 'fabric', modular_chainlink_fence: 'wire', stock_picking_safety_ladder: 'sheet',
  stacking_cargo_trunk: 'plastic', carved_wooden_plate: 'wood', wooden_bowl_01: 'wood', wooden_bowl_02: 'wood', wine_barrel_01: 'wood', split_log_fire: 'wood', street_seating: 'timber', hull_fender_run: 'plastic', wicker_basket_01: 'wood', wicker_basket_02: 'wood', wicker_display_basket: 'wood',
  wicker_basket_display_stand: 'wood', cargo_pallet_with_crates: 'timber', gothicbed_01: 'wood', coffeecart_01: 'wood', concourse_kiosk_cart: 'wood', improvised_firebomb: 'glass!cylinder', fuel_island: 'steel', quayside_fuel_point: 'sheet!tank', fuel_pump_four_hose: 'sheet!tank', small_animal_hutch_rack: 'wood', stationery_supplies: 'plastic', tip_box_stack: 'cardboard', ticket_dispenser: 'device',
};

const RULES: [RegExp, string][] = [
  // burnt out or taken apart already: hulks that stay where they are
  [/burn(t|ed)_|crashed|derelict|abandoned|_shell(_|$)|battered_|facade|modular_fort|landing_pad|runway|mountain(?!_weather)/, 'steel'],
  // ---- goes up when it is hit hard enough
  [words('bowser bowsers'), 'sheet!tank'],
  [/(gas|oxygen|propane|acetylene|co2|nitrogen|lpg).*(cylinder|bottle|tank|dewar)|gas_bottle_rack|propane|welding_(cart|set)/, 'sheet!cylinder'],
  [/fuel_(tank|drum|cube)|petrol|diesel_tank|metal_jerrycan|oil_drum|barrel_0[13]$|chemical_drum/, 'sheet!barrel'],
  [/ammunition|ammo_(crate|box|pallet)|shell_crate|pressure_mine|demolition_charge/, 'sheet!frag'],
  // ---- vehicles, aircraft, boats
  [words(`car cars sedan suv van truck lorry pickup jeep taxi bus coach ambulance hatchback hatch coupe limousine saloon mpv hearse tractor tract trac forklift telehandler excavator bulldozer loader quad atv buggy motorcycle scooter
    moped cruiser racer sidecar sidecar_outfit camper motorhome estate crossover minibus snowmobile snowcat bowser_truck harvester tender appliance uaz helicopter helicopters hawk gyroplane biplane monoplane aircraft floatplane glider jet
    airliner plane freighter commuter boat hovercraft hydroplane yacht tug trawler rib flying rancher tedder baler sprayer sleeper`), 'vehicle'],
  // ---- masonry and rock
  [words('bollard kerb concrete manhole barrier_concrete cement_unit planter gabion tetrapod'), 'concrete'],
  [words('boulder boulders rock rocks cliff cairn stone stones coral'), 'stone'],
  [words('brick bricks masonry chimney'), 'brick'],
  // ---- lamps and glass
  [words('lamp lamps light lights lightbulb bulb sconce lantern chandelier chandeliers floodlight searchlight torch flashlight mirror glass goblet goblets jar vial ampoule beaker flask carafe'), 'glass'],
  // ---- electronics
  [words(`monitor monitors television tv laptop computer keyboard server compute console radio radiostation transceiver telephone phone printer copier camera cameras scanner projector boombox cassette gaming gamepad circuit processor data_recorder
    ultrasound ecg x_ray analyser analyzer cashregister till cash_machine arcade vending payphone amplifier speaker tablet patch_panel sensor detector drone clock watch microscope centrifuge multimeter espresso coffee_machine microwave spectrum
    megaphone recorder meter`), 'device'],
  [/x_ray|data_recorder|cash_machine|patch_panel|coffee_machine|vital_signs|night_vision/, 'device'],
  // ---- soft things
  [words(`sofa couch armchair lounger mattress cushion cushions pillow pillows bed cot bunk curtain drape carpet rug bag bags backpack rucksack daypack duffel satchel pack sack sandbag sandbags tent tarp hammock blanket towel garment garments clothes
    hat boot boots gloves vest jacket sling harness pouch parachute parasol umbrella awning flag flags settle booth ottoman stretcher football baseball rope net balaclava tactical_gear turnout hamper carrier tub_chair seat hop_sack`), 'fabric'],
  [/tub_chair|lounge_chair|executive_chair|supervisor_chair|chair_with_mesh|task_chair|meeting_chair|ballis?tic_vest|life_jacket|armor(?!y)/, 'fabric'],
  [words('cardboard carton cartons magazine newspaper book books notepads notebook folder clipboard paper poster postcard wallpaper map'), 'cardboard'],
  // ---- plants and food
  [words(`potted plant shrub bush hedge fern grass flower flowers tree palm ivy reed calathea anthurium pachira cactus succulent iceplant leaf leaves moss branch branches driftwood root roots log logs trunk stump bark dandelion punnet lettuce cabbage
    broccoli cauliflower kale onion potatoes potato carrot radish asparagus sweetcorn pineapple melon grape lemon lime banana bananas apple kiwi tomato basil food croissant buns cake bread mince biscuits hay straw wicker ice_core`), 'plant'],
  // ---- ceramics
  [words('ceramic vase porcelain tea_set mug cup plate bowl basin basins toilet wc urinal bath bathtub sink sinks tile tiles gnome jug pot bust statue marble crockery'), 'ceramic'],
  // ---- plastics
  [words(`plastic water_butt cooler cone cones bin bins recycling trash trashbag hamper monobloc playground kayak canoe lifebuoy buoy dustpan rubber tyre tyres tire tires toy toolbox tool_case petri helmet mannequin cleaner bleach bottle bottles saline
    iv_bag mask masks thermos container case mop hose sprinkler bucket`), 'plastic'],
  [/waiting_chair|stacking_chair|chair_run|water_filled/, 'plastic'],
  // ---- wood
  [words(`wood wooden woodentable* woodenchair* timber plywood pallet pallets crate crates barrel barrels cask desk *desk table *table bookshelf bookcase shelf shelves cabinet *cabinet cupboard commode *commode *nightstand nightstand *console dresser wardrobe
    drawer drawers sideboard chair *chair stool stools bench pew counter reception door fence_panel fence decking shed stile picnic gazebo pergola trellis workbench easel chalkboard board *board boards picture painting frame piano guitar ukulele violin
    chess sungka spinning ladder broom spoon bat crutch crutches stick axe hammer mallet chest carved furniture gothic antique classic dartboard bait creel basket divider sentry well pier lookout`), 'wood'],
  // ---- heavy metal
  [words(`girder beam anvil safe vault engine_block bulkhead winch capstan mooring anchor transformer turbine generator compressor lathe milling press_brake hydraulic forge furnace kiln boiler locomotive bogie skip hydrant mill crusher grinding bronze
    engine reactor penstock caisson prop hoist lift jack bow_thruster blowout`), 'steel'],
];

const METAL = /metal|steel|iron|aluminium|brass|bronze|copper|enamel|tin(_|$)|can(_|$)|cans(_|$)/;
/** Metal furniture and catering, medical or workshop equipment that carries the name of a wooden thing. */
const FITTED = /prep_|scrub_|pot_wash|wash_up|plate_(dispenser|warmer)|filing_|instrument_|transmitter|ups_|chemical|biosafety|rescue_|refrigerated|heated|hot_food|curing|proofing|garment_steamer|pet_dryer|key_cabinet|locker|dental|examination|suction|component_drawer|small_parts|tool_chest|rollershutter|weight_bench|spill_kit|tool_cart|luggage_cart|mail_sorting|lab_|fume_|gowning|visitation|cage|rack(_|$)|stand(_|$)|spa_|canteen_bench|waiting_bench|holding_cell|ground_power|storage_cart|sorting/;

/** Material code of a model, or '' for something that never breaks. */
export function breaksOf(i: Item): string {
  const n = i.name, g = i.group, [w, h, d] = i.v[0]?.d ?? [1, 1, 1], V = w * h * d;
  if (n in NAMED) return NAMED[n]!;
  // guns, sights, blades and hand tools: pushed about, not destroyed
  if (/^(weapon|weapons|optic|muzzle)$|^Weapons\//i.test(g) && !/crate|box|rack|case/.test(n)) return 'steel';
  if (V < 0.06 && words('*wrench pliers screwdriver screwdrivers spanner drill saw *saw chisel crowbar *cutters vice sledgehammer hammer hatchet spade shovel trowel machete knife sword sledgehammer_01').test(n)) return 'steel';
  for (const [re, code] of RULES) {
    if (!re.test(n)) continue;
    if (code === 'vehicle') {
      if (V < 1.2 || words('toy part parts tyre seat cable wash charging trailer_part lift jack conveyor washer rack').test(n)) continue;
      // airliners and ships: too big for what a soldier carries
      return Math.max(w, d) > 15 ? 'steel' : code;
    }
    if (code === 'glass' && (V > 1.6 || (METAL.test(n) && !/lamp|light|lantern/.test(n)))) continue;
    if ((code === 'ceramic' || code === 'plant' || code === 'plastic') && METAL.test(n)) continue;
    if (code === 'ceramic' && FITTED.test(n)) continue;
    if (code === 'plant' && words('tree').test(n) && h > 3) return 'timber';
    if (code === 'plant' && words('log logs driftwood stump trunk').test(n)) return V > 0.15 ? 'timber' : 'wood';
    if (code === 'plastic' && V > 12) continue;
    if (code === 'wood' && (METAL.test(n) || FITTED.test(n))) return 'sheet';
    if (code === 'wood' && V > 2.2 && !/table|desk|cabinet|shel|counter|chair|sofa/.test(n)) return 'timber';
    return code;
  }
  if (/Nature|Vegetation|Food/.test(g)) return METAL.test(n) ? 'sheet' : 'plant';
  if (/Furniture/.test(g) && !METAL.test(n)) return 'wood';
  return 'sheet' satisfies MaterialId;
}
