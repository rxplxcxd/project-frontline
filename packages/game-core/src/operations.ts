import { hashString, rng } from './math.js';

/**
 * Operations are content packages: a narrative situation that decides which factions
 * fight where, under which atmosphere. The Scenario Director picks one per match.
 */
export type MapVariantId = 'storm_night' | 'clear_night' | 'fog_dawn' | 'clear_dusk' | 'overcast_day' | 'closed_night';

export interface OperationDef {
  id: string;
  codename: string;
  map: string;
  variant: MapVariantId;
  factions: [string, string];
  /** What each side is fighting for. */
  sideBrief: [string, string];
  briefing: string;
  modes: string[];
  /** Relative frequency inside the rotation. */
  weight: number;
  /** ISO dates; omit for evergreen. */
  activeFrom?: string;
  activeTo?: string;
  challenge: { id: string; text: string; target: number; stat: string; reward: number };
}

export const OPERATIONS: OperationDef[] = [
  {
    id: 'low_tide',
    codename: 'OPERATION LOW TIDE',
    map: 'blackwater',
    variant: 'storm_night',
    factions: ['mis', 'blackwake'],
    sideBrief: ['Board the MV Halcyon Star and seize the diverted cargo before it disappears.', 'Repel the boarders. The cargo stays aboard — whatever it costs.'],
    briefing: 'A diverted freighter, the MV Halcyon Star, ignored three hails off Cape Varden. A storm is rolling in. Maritime Interdiction has twenty minutes before the cargo goes over the side.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'training'],
    weight: 3,
    challenge: { id: 'op_low_tide', text: 'Get 15 kills aboard the Halcyon Star', target: 15, stat: 'kills', reward: 600 },
  },
  {
    id: 'iron_manifest',
    codename: 'OPERATION IRON MANIFEST',
    map: 'blackwater',
    variant: 'fog_dawn',
    factions: ['fcig', 'dockside'],
    sideBrief: ['Secure the seized freighter and the evidence in its hold.', 'Recover the ledgers before the feds read them.'],
    briefing: 'Federal agents impounded the Halcyon Star at anchor. At dawn, Dockside crews came back for the account books hidden between the containers.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 2,
    challenge: { id: 'op_iron_manifest', text: 'Land 10 headshots', target: 10, stat: 'headshots', reward: 600 },
  },
  {
    id: 'salt_line',
    codename: 'OPERATION SALT LINE',
    map: 'blackwater',
    variant: 'clear_dusk',
    factions: ['atlas', 'northstar'],
    sideBrief: ['The ship is our contract. Remove Northstar from the deck.', 'Atlas jumped our contract. Take the ship back.'],
    briefing: 'Two contractors were hired to escort the same vessel. Nobody called legal. At dusk, the rivalry turned live-fire.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 2,
    challenge: { id: 'op_salt_line', text: 'Win 2 matches', target: 2, stat: 'wins', reward: 800 },
  },
  {
    id: 'grey_ledger',
    codename: 'OPERATION GREY LEDGER',
    map: 'blackwater',
    variant: 'overcast_day',
    factions: ['hct', 'blackwake'],
    sideBrief: ['Inspect every container on deck. Contraband is aboard.', 'The inspectors are too thorough. Make the paperwork go away.'],
    briefing: 'A routine customs inspection at the outer anchorage. Then container 7-Bravo opened from the inside.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 1,
    challenge: { id: 'op_grey_ledger', text: 'Get 5 slide kills', target: 5, stat: 'slideKills', reward: 700 },
  },
  {
    id: 'dead_reckoning',
    codename: 'OPERATION DEAD RECKONING',
    map: 'blackwater',
    variant: 'clear_night',
    factions: ['fcig', 'northstar'],
    sideBrief: ['Go aboard without lights and find the logbook.', 'Nobody is meant to find this ship. Keep it that way.'],
    briefing: 'The Halcyon Star switched off her transponder and drifted north under a clear sky. Someone followed her by the stars.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'training'],
    weight: 2,
    challenge: { id: 'op_dead_reckoning', text: 'Get 12 kills in the dark aboard the Halcyon Star', target: 12, stat: 'kills', reward: 600 },
  },
  {
    id: 'harbor_lights',
    codename: 'OPERATION HARBOR LIGHTS',
    map: 'dead_freight',
    variant: 'fog_dawn',
    factions: ['pmpd', 'dockside'],
    sideBrief: ['Stop the stolen freight train before it leaves the yard.', 'The train leaves on time. Hold the yard.'],
    briefing: 'Dockside crews hijacked a freight consist at Meridian South yard. SRD has a narrow window at first light.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 2,
    challenge: { id: 'op_harbor_lights', text: 'Get 20 kills at Dead Freight', target: 20, stat: 'kills', reward: 600 },
  },
  {
    id: 'cold_front',
    codename: 'OPERATION COLD FRONT',
    map: 'dead_freight',
    variant: 'overcast_day',
    factions: ['atlas', 'northstar'],
    sideBrief: ['Secure the yard for the client\'s cargo.', 'Same client, same cargo, our contract. Push them out.'],
    briefing: 'The rivalry continues on land: competing escort contracts for a sealed rail shipment.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 1,
    challenge: { id: 'op_cold_front', text: 'Get 3 longshots (40m+)', target: 3, stat: 'longshots', reward: 700 },
  },
  {
    id: 'graveyard_shift',
    codename: 'OPERATION GRAVEYARD SHIFT',
    map: 'dead_freight',
    variant: 'clear_night',
    factions: ['aegis', 'blackwake'],
    sideBrief: ['The night train carries our client\'s property. See it off.', 'Uncouple the last wagon before the lights come back on.'],
    briefing: 'Half the lamps of Meridian South have been out for a week. Tonight it turned out why.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'training'],
    weight: 2,
    challenge: { id: 'op_graveyard_shift', text: 'Land 8 headshots at Dead Freight', target: 8, stat: 'headshots', reward: 600 },
  },
  {
    id: 'last_shift',
    codename: 'OPERATION LAST SHIFT',
    map: 'dead_freight',
    variant: 'clear_dusk',
    factions: ['pmpd', 'northstar'],
    sideBrief: ['One wagon on siding two does not belong on any list. Find out whose it is.', 'Our wagon leaves with the evening train, papers or no papers.'],
    briefing: 'The day shift of Meridian South goes home at six. Whoever is still in the yard at half past has a reason.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 2,
    challenge: { id: 'op_last_shift', text: 'Win a match at Dead Freight', target: 1, stat: 'wins', reward: 500 },
  },
  {
    id: 'red_flare',
    codename: 'OPERATION RED FLARE',
    map: 'deepwater',
    variant: 'clear_night',
    factions: ['atlas', 'northstar'],
    sideBrief: ['Cross to the south platform and get the well under control again.', 'Nobody touches well 6 before the core samples are off the platform.'],
    briefing: 'Halden Deep has been dark for eleven hours. The crew is ashore, the pressure in well 6 is not coming down, and two companies have been told they are the only ones going out there.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'training'],
    weight: 3,
    challenge: { id: 'op_red_flare', text: 'Get 15 kills at Halden Deep', target: 15, stat: 'kills', reward: 600 },
  },
  {
    id: 'dead_calm',
    codename: 'OPERATION DEAD CALM',
    map: 'deepwater',
    variant: 'fog_dawn',
    factions: ['mis', 'blackwake'],
    sideBrief: ['Board from the north and take the platforms back, deck by deck.', 'Hold Halden Deep until the buyers have made their offer.'],
    briefing: 'No wind, no swell, every lamp still burning. Blackwake took two platforms in one night without a shot, and has been on the radio ever since.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 2,
    challenge: { id: 'op_dead_calm', text: 'Land 10 headshots', target: 10, stat: 'headshots', reward: 600 },
  },
  {
    id: 'heavy_weather',
    codename: 'OPERATION HEAVY WEATHER',
    map: 'deepwater',
    variant: 'overcast_day',
    factions: ['aegis', 'northstar'],
    sideBrief: ['Get the logbooks out of the control room before the platform is given up.', 'The logbooks stay where they are. So does everybody who came for them.'],
    briefing: 'The insurers gave Halden Deep until noon. The sea gives it less. Whatever is written down about well 6 is in the control room, and nobody is flying in this wind.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 1,
    challenge: { id: 'op_heavy_weather', text: 'Get 3 longshots (40m+)', target: 3, stat: 'longshots', reward: 700 },
  },
  {
    id: 'house_edge',
    codename: 'OPERATION HOUSE EDGE',
    map: 'high_stakes',
    variant: 'clear_night',
    factions: ['fcig', 'dockside'],
    sideBrief: ['Go in by the front door and bring out the book in the vault.', 'The book stays where it is. Close the house if you have to.'],
    briefing: 'Gala night at the Meridian Crown. The count room writes down more money than the vault holds, and the ledger that proves it lies one floor below the tables.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 3,
    challenge: { id: 'op_house_edge', text: 'Get 15 kills at the Meridian Crown', target: 15, stat: 'kills', reward: 600 },
  },
  {
    id: 'last_orders',
    codename: 'OPERATION LAST ORDERS',
    map: 'high_stakes',
    variant: 'clear_dusk',
    factions: ['pmpd', 'northstar'],
    sideBrief: ['Clear the building before the guests of the evening arrive.', 'Our client opens tonight. Nobody serves papers here before that.'],
    briefing: 'Two hours before the doors open the owners of the Meridian Crown stopped answering the telephone. The orchestra is still rehearsing.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 2,
    challenge: { id: 'op_last_orders', text: 'Land 10 headshots', target: 10, stat: 'headshots', reward: 600 },
  },
  {
    id: 'marked_cards',
    codename: 'OPERATION MARKED CARDS',
    map: 'high_stakes',
    variant: 'storm_night',
    factions: ['mis', 'blackwake'],
    sideBrief: ['The buyer is in the house. So is what he came for. Find both.', 'Hold the Crown until the car is at the back door.'],
    briefing: 'Rain on the Strip, and the house is full because of it. Somewhere between the tables and the delivery yard something changes hands tonight that was never meant to be for sale.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 2,
    challenge: { id: 'op_marked_cards', text: 'Get 20 kills at the Meridian Crown', target: 20, stat: 'kills', reward: 650 },
  },
  {
    id: 'low_season',
    codename: 'OPERATION LOW SEASON',
    map: 'sunfall',
    variant: 'overcast_day',
    factions: ['atlas', 'hct'],
    sideBrief: ['Get to the tide station under the rock before somebody floods it for good.', 'Seven bungalows, one hotel, no guests. Nobody lands here today.'],
    briefing: 'The resort at Sunfall was evacuated for a storm that never came. The storm was made up. The station under the rock was not.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 3,
    challenge: { id: 'op_low_season', text: 'Get 15 kills at Sunfall', target: 15, stat: 'kills', reward: 600 },
  },
  {
    id: 'last_ferry',
    codename: 'OPERATION LAST FERRY',
    map: 'sunfall',
    variant: 'clear_dusk',
    factions: ['mis', 'dockside'],
    sideBrief: ['The paper rolls leave the island with us, on this tide.', 'Hold the marina until the boat is loaded. It sails at high water.'],
    briefing: 'Forty years of tide records, drawn by a machine that measured something else besides. Two buyers, one ferry, and the water is turning.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 2,
    challenge: { id: 'op_last_ferry', text: 'Land 10 headshots', target: 10, stat: 'headshots', reward: 600 },
  },
  {
    id: 'high_water',
    codename: 'OPERATION HIGH WATER',
    map: 'sunfall',
    variant: 'storm_night',
    factions: ['fcig', 'blackwake'],
    sideBrief: ['Bring everybody in from the bungalows. Count them twice.', 'The monsoon keeps the coast guard at home. Use it.'],
    briefing: 'Rain so loud that nobody hears a boat come in. The lamps on the jetties are on, and nobody at the hotel remembers switching them on.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'training'],
    weight: 2,
    challenge: { id: 'op_high_water', text: 'Get 20 kills at Sunfall', target: 20, stat: 'kills', reward: 650 },
  },
  {
    id: 'absolute_zero',
    codename: 'OPERATION ABSOLUTE ZERO',
    map: 'cold_storage',
    variant: 'overcast_day',
    factions: ['hct', 'atlas'],
    sideBrief: ['Bring the samples of 1958 out before the boiler gives up.', 'Whoever holds the valve board holds the station. Take the energy centre.'],
    briefing: 'Halvard keeps sixty years of ice at fifty below. One boiler, three loops, and heat for two of them. Someone has to choose what freezes.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 3,
    challenge: { id: 'op_absolute_zero', text: 'Get 15 kills at Halvard', target: 15, stat: 'kills', reward: 600 },
  },
  {
    id: 'green_sky',
    codename: 'OPERATION GREEN SKY',
    map: 'cold_storage',
    variant: 'clear_night',
    factions: ['northstar', 'mis'],
    sideBrief: ['Our people have wintered here for sixty years. Get to them.', 'Take the ice cores while the sky is busy. No lights on the way in.'],
    briefing: 'The radio at Halvard has been silent since the aurora began. The next station hears it knocking, though: long, short, long.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'training'],
    weight: 2,
    challenge: { id: 'op_green_sky', text: 'Land 10 headshots', target: 10, stat: 'headshots', reward: 600 },
  },
  {
    id: 'white_line',
    codename: 'OPERATION WHITE LINE',
    map: 'cold_storage',
    variant: 'storm_night',
    factions: ['fcig', 'blackwake'],
    sideBrief: ['Follow the rope from door to door. Bring in everyone you find.', 'No plane flies in this and no patrol goes out. Take the vehicle bay.'],
    briefing: 'Wind force ten and a hand before your eyes, if you are lucky. A rope runs from door to door. Whoever lets go of it is found in spring.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'training'],
    weight: 2,
    challenge: { id: 'op_white_line', text: 'Get 20 kills at Halvard', target: 20, stat: 'kills', reward: 650 },
  },
  {
    id: 'terminus',
    codename: 'OPERATION TERMINUS',
    map: 'last_train',
    variant: 'clear_night',
    factions: ['hct', 'atlas'],
    sideBrief: ['The line has been shut since midnight. Find out who is running a train on it.', 'The depot is ours, and the train with it. Keep the station closed.'],
    briefing: 'Kronplatz, 00:40. The grilles are down and the network is off, and still the last train comes in, opens its doors and leaves on time. Nobody is at the controls.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 3,
    challenge: { id: 'op_terminus', text: 'Get 15 kills at Kronplatz', target: 15, stat: 'kills', reward: 600 },
  },
  {
    id: 'after_hours',
    codename: 'OPERATION AFTER HOURS',
    map: 'last_train',
    variant: 'closed_night',
    factions: ['atlas', 'hct'],
    sideBrief: ['A work gang has not come back up. Go down with lamps, and keep off the track.', 'We cut the lights for a reason. Whoever stands in one of the few that are left is seen.'],
    briefing: 'Kronplatz, 03:10. A dozen work lamps are left between two platforms. The brightest thing down there comes out of the tunnel every minute and a half.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 2,
    challenge: { id: 'op_after_hours', text: 'Get 20 kills at Kronplatz', target: 20, stat: 'kills', reward: 650 },
  },
  {
    id: 'final_cut_gold',
    codename: 'OPERATION LAST TAKE',
    map: 'final_cut',
    variant: 'clear_dusk',
    factions: ['aegis', 'atlas'],
    sideBrief: ['The studio is insured for more than it is worth. Clear it before somebody burns it down.', 'The workshop builds more than scenery. Keep them out until it is packed.'],
    briefing: 'Varden Pictures, last light. The director shoots on whatever happens and calls the next take over your heads. When the bell rings the stage turns, and with it everything you hid behind.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 3,
    challenge: { id: 'op_last_take', text: 'Get 15 kills at Varden Pictures', target: 15, stat: 'kills', reward: 600 },
  },
  {
    id: 'final_cut_night',
    codename: 'OPERATION NIGHT SHOOT',
    map: 'final_cut',
    variant: 'clear_night',
    factions: ['atlas', 'aegis'],
    sideBrief: ['They work at night because nobody asks. Ask.', 'One more night and the picture is in the can. Nobody comes through the gate.'],
    briefing: 'Varden Pictures, long after midnight. The backlot is dark, the big lamps burn over the sets only. Learn which doors are real before you need one.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'training'],
    weight: 2,
    challenge: { id: 'op_night_shoot', text: 'Get 20 kills at Varden Pictures', target: 20, stat: 'kills', reward: 650 },
  },
  {
    id: 'dry_season',
    codename: 'OPERATION DRY SEASON',
    map: 'paper_wings',
    variant: 'overcast_day',
    factions: ['atlas', 'aegis'],
    sideBrief: ['The insurance wants the airframes back, all forty. Take the field.', 'Every hull here holds something nobody has declared. Keep them off it.'],
    briefing: 'Field 9, noon. Forty airliners in the sand and one engine that still runs. Whoever holds the desk in the hangar owns the lane, until the dust comes and nobody owns anything.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 3,
    challenge: { id: 'op_dry_season', text: 'Get 15 kills at Field 9', target: 15, stat: 'kills', reward: 600 },
  },
  {
    id: 'last_call',
    codename: 'OPERATION LAST CALL',
    map: 'paper_wings',
    variant: 'clear_dusk',
    factions: ['aegis', 'atlas'],
    sideBrief: ['One aircraft here can still fly. See that it does not.', 'We leave with the evening wind. Hold the field until then.'],
    briefing: 'Field 9, the sun on the horizon. The hulls glow like lanterns and everything throws a shadow as long as a wing. Watch the sky in the west: when it turns brown you have a minute.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 3,
    challenge: { id: 'op_last_call', text: 'Land 10 headshots', target: 10, stat: 'headshots', reward: 600 },
  },
  {
    id: 'blue_desert',
    codename: 'OPERATION BLUE DESERT',
    map: 'paper_wings',
    variant: 'clear_night',
    factions: ['atlas', 'aegis'],
    sideBrief: ['The generator runs only at night. Find out for whom.', 'Lights low, voices lower. The buyers come before morning.'],
    briefing: 'Field 9 under a full moon. Six masts still burn over the open ground, the hulls have a lamp here and there, the rest belongs to whoever sits still.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'training'],
    weight: 2,
    challenge: { id: 'op_blue_desert', text: 'Get 20 kills at Field 9', target: 20, stat: 'kills', reward: 650 },
  },
  {
    id: 'white_sea',
    codename: 'OPERATION WHITE SEA',
    map: 'skyhook',
    variant: 'fog_dawn',
    factions: ['aegis', 'atlas'],
    sideBrief: ['The books say these floors do not exist. Go and stand on them.', 'Nobody audits a building site at sunrise. See that it stays so.'],
    briefing: 'Meridian One, 41st floor, first light. The city lies under a white sea and only the tallest roofs look out. Mind the edges: the nets catch you once, the street does not.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 3,
    challenge: { id: 'op_white_sea', text: 'Get 15 kills at Meridian One', target: 15, stat: 'kills', reward: 600 },
  },
  {
    id: 'topping_out',
    codename: 'OPERATION TOPPING OUT',
    map: 'skyhook',
    variant: 'clear_dusk',
    factions: ['atlas', 'aegis'],
    sideBrief: ['The show flat has been sold eleven times. Find the folder.', 'The buyers come up at eight. Keep both towers until then.'],
    briefing: 'Meridian One at the blue hour. Every window of the city is lit, and so are you: work lamps on every floor. The yellow gondola is the shortest way across, and the most honest.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'ph', 'training'],
    weight: 3,
    challenge: { id: 'op_topping_out', text: 'Land 10 headshots', target: 10, stat: 'headshots', reward: 600 },
  },
  {
    id: 'dead_load',
    codename: 'OPERATION DEAD LOAD',
    map: 'skyhook',
    variant: 'storm_night',
    factions: ['aegis', 'atlas'],
    sideBrief: ['Lightning shows you everything for half a second. Use it.', 'The wind works for whoever lies flat. Hold the bridge.'],
    briefing: 'Meridian One in a thunderstorm. Rain comes in from the side, the gondolas never hang still, and every gust looks for somebody who is standing up.',
    modes: ['tdm', 'ffa', 'kc', 'dom', 'koth', 'ctf', 'sd', 'training'],
    weight: 2,
    challenge: { id: 'op_dead_load', text: 'Get 20 kills at Meridian One', target: 20, stat: 'kills', reward: 650 },
  },
  {
    id: 'night_shift',
    codename: 'OPERATION NIGHT SHIFT',
    map: 'dead_freight',
    variant: 'clear_night',
    factions: ['pmpd', 'fcig'],
    sideBrief: ['Four people, one engine shed. Nobody relieves you before morning.', 'Hold the shed until somebody answers the radio.'],
    briefing: 'The yard lost its power at eleven. Whoever worked the late shift is still out there, and they come back to the light. Board up the engine shed and see how long the night can be made to last.',
    modes: ['nw'],
    weight: 1,
    challenge: { id: 'op_night_shift', text: 'Play 3 matches in the yard', target: 3, stat: 'matches', reward: 500 },
  },
  {
    id: 'first_light',
    codename: 'OPERATION FIRST LIGHT',
    map: 'meridian_island',
    variant: 'overcast_day',
    factions: ['fcig', 'aegis'],
    sideBrief: ['Walk the ground before the drop: learn the roads, the river crossings and the high ground.', 'Scout the island ahead of the contract teams.'],
    briefing: 'Meridian Island has been empty since Vulcan Ridge woke. Before anyone drops in for real, recon walks it end to end: Harborview, the dam, the airport and the port.',
    modes: ['training', 'br'],
    weight: 1,
    challenge: { id: 'op_first_light', text: 'Get 5 kills on Meridian Island', target: 5, stat: 'kills', reward: 400 },
  },
  {
    id: 'salvage_rights',
    codename: 'OPERATION SALVAGE RIGHTS',
    map: 'meridian_island',
    variant: 'overcast_day',
    factions: ['atlas', 'northstar'],
    sideBrief: ['The boat puts you ashore and does not wait. What you carry to a landing is yours.', 'Others hold a licence for the same ground.'],
    briefing: 'Whoever left Meridian Island left in a hurry. The harbour office buys what was forgotten, and asks no questions. The coast guard clears the shore in eighteen minutes.',
    modes: ['sv'],
    weight: 1,
    challenge: { id: 'op_salvage_rights', text: 'Get 5 kills on Meridian Island', target: 5, stat: 'kills', reward: 400 },
  },
  {
    id: 'long_shadow',
    codename: 'OPERATION LONG SHADOW',
    map: 'meridian_island',
    variant: 'clear_dusk',
    factions: ['fcig', 'aegis'],
    sideBrief: ['The same roads, an hour before dark: see what the low sun hides.', 'Be back at the port before the light goes.'],
    briefing: 'The survey goes on until sunset. In the evening light one sees from the ridge which windows on the island are not empty after all.',
    modes: ['training'],
    weight: 1,
    challenge: { id: 'op_long_shadow', text: 'Get 5 kills on Meridian Island', target: 5, stat: 'kills', reward: 400 },
  },
  {
    id: 'fifty_tickets',
    codename: 'OPERATION FIFTY TICKETS',
    map: 'meridian_island',
    variant: 'clear_dusk',
    factions: ['atlas', 'northstar'],
    sideBrief: ['Fifty contracts, one payment. Be the one who collects it.', 'Nobody told you how many others signed. Count them from the air.'],
    briefing: 'Somebody has put one prize on Meridian Island and sold fifty tickets to it. One plane, no return flight until a single name is left on the list.',
    modes: ['br'],
    weight: 2,
    challenge: { id: 'op_fifty_tickets', text: 'Get 5 kills on Meridian Island', target: 5, stat: 'kills', reward: 400 },
  },
];

/** The weather a match on `map` is played in: that of its operation; another map's operation says nothing about this one. */
export const weatherFor = (o: OperationDef | undefined, map: string): MapVariantId => (o?.map === map ? o.variant : 'storm_night');

export interface Scenario {
  operation: OperationDef;
  /** Which faction the local player / team 0 represents. */
  teamFactions: [string, string];
}

/**
 * Scenario Director: deterministic for a given (map, mode, rotation seed) so every
 * client of an online match and the server agree without extra messages.
 * The rotation seed defaults to the ISO week so the featured operation changes weekly
 * but never forces new content.
 */
export function selectScenario(mapId: string, modeId: string, seed: number = weekSeed(), now = new Date()): Scenario {
  const iso = now.toISOString().slice(0, 10);
  const pool = OPERATIONS.filter(
    (o) => o.map === mapId && o.modes.includes(modeId) && (!o.activeFrom || o.activeFrom <= iso) && (!o.activeTo || o.activeTo >= iso),
  );
  const list = pool.length ? pool : OPERATIONS.filter((o) => o.map === mapId);
  if (!list.length) throw new Error('No operation for map ' + mapId);
  const r = rng(seed ^ hashString(mapId + ':' + modeId))();
  const total = list.reduce((a, o) => a + o.weight, 0);
  let acc = 0;
  let pick = list[0]!;
  for (const o of list) {
    acc += o.weight / total;
    if (r <= acc) {
      pick = o;
      break;
    }
  }
  // Sides swap every other rotation so nobody is stuck with one faction forever.
  const swap = ((seed >>> 3) & 1) === 1;
  return { operation: pick, teamFactions: swap ? [pick.factions[1], pick.factions[0]] : [pick.factions[0], pick.factions[1]] };
}

/** The scenario of a match against bots: with the operation (and so the light and the weather) that was asked for, or that of the week. */
export function scenarioOf(mapId: string, modeId: string, operation = ''): Scenario {
  const op = getOperation(operation);
  return op?.map === mapId ? { operation: op, teamFactions: op.factions } : selectScenario(mapId, modeId);
}

/** What a map can be played in, from day to night: one operation for each of its weathers, one made for the mode first. */
export function settingsOf(mapId: string, modeId = ''): OperationDef[] {
  const order = ['overcast_day', 'fog_dawn', 'clear_dusk', 'clear_night', 'storm_night'], at = (o: OperationDef): number => (order.indexOf(o.variant) + 9) % 9;
  const here = OPERATIONS.filter((o) => o.map === mapId).sort((a, b) => Number(b.modes.includes(modeId as never)) - Number(a.modes.includes(modeId as never)));
  return here.filter((o, i) => here.findIndex((q) => q.variant === o.variant) === i).sort((a, b) => at(a) - at(b));
}

export function weekSeed(d = new Date()): number {
  const start = Date.UTC(2026, 0, 5);
  return Math.floor((d.getTime() - start) / (7 * 86400000)) + 1000;
}

export function getOperation(id: string): OperationDef | undefined {
  return OPERATIONS.find((o) => o.id === id);
}
