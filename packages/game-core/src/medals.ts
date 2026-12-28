/** Medals celebrate good moments – and soften bad ones (Comeback, Payback, Second Wind). */
export interface MedalDef {
  id: string;
  name: string;
  desc: string;
  xp: number;
  tier: 1 | 2 | 3;
}

export const MEDALS: Record<string, MedalDef> = {
  first_blood: { id: 'first_blood', name: 'First Blood', desc: 'First kill of the match', xp: 100, tier: 2 },
  headshot: { id: 'headshot', name: 'Headshot', desc: 'Kill with a shot to the head', xp: 50, tier: 1 },
  double: { id: 'double', name: 'Double Kill', desc: 'Two kills in quick succession', xp: 75, tier: 1 },
  triple: { id: 'triple', name: 'Triple Kill', desc: 'Three kills in quick succession', xp: 150, tier: 2 },
  fury: { id: 'fury', name: 'Fury Kill', desc: 'Four kills in quick succession', xp: 250, tier: 3 },
  frenzy: { id: 'frenzy', name: 'Frenzy', desc: 'Five or more kills in quick succession', xp: 400, tier: 3 },
  streak3: { id: 'streak3', name: 'On a Roll', desc: '3 kills without dying', xp: 75, tier: 1 },
  streak5: { id: 'streak5', name: 'Unstoppable', desc: '5 kills without dying – you now carry a bounty', xp: 150, tier: 2 },
  streak10: { id: 'streak10', name: 'Legend of the Deck', desc: '10 kills without dying', xp: 500, tier: 3 },
  longshot: { id: 'longshot', name: 'Longshot', desc: 'Kill from 40 m or further', xp: 75, tier: 1 },
  point_blank: { id: 'point_blank', name: 'Point Blank', desc: 'Kill from under 3 m', xp: 30, tier: 1 },
  payback: { id: 'payback', name: 'Payback', desc: 'Kill the player who last killed you', xp: 75, tier: 1 },
  avenger: { id: 'avenger', name: 'Avenger', desc: 'Kill an enemy who just killed a teammate', xp: 50, tier: 1 },
  comeback: { id: 'comeback', name: 'Comeback', desc: 'Get a kill after 3+ deaths in a row', xp: 100, tier: 2 },
  survivor: { id: 'survivor', name: 'Survivor', desc: 'Kill while below 25 health', xp: 60, tier: 1 },
  airborne: { id: 'airborne', name: 'Airborne', desc: 'Kill while in the air', xp: 60, tier: 1 },
  slide: { id: 'slide', name: 'Slide Kill', desc: 'Kill while sliding', xp: 50, tier: 1 },
  bounty: { id: 'bounty', name: 'Bounty Hunter', desc: 'End an enemy\'s 5+ kill streak', xp: 200, tier: 2 },
  buzzkill: { id: 'buzzkill', name: 'Buzzkill', desc: 'End an enemy\'s 3+ kill streak', xp: 75, tier: 1 },
  wallbang: { id: 'wallbang', name: 'Through and Through', desc: 'Kill through a surface', xp: 75, tier: 2 },
  collateral: { id: 'collateral', name: 'Collateral', desc: 'Two kills with one bullet', xp: 200, tier: 3 },
  pistol: { id: 'pistol', name: 'Sidearm Specialist', desc: 'Kill with your sidearm', xp: 30, tier: 1 },
  confirm: { id: 'confirm', name: 'Kill Confirmed', desc: 'Collect an enemy tag', xp: 50, tier: 1 },
  deny: { id: 'deny', name: 'Kill Denied', desc: 'Collect a friendly tag', xp: 40, tier: 1 },
  capture: { id: 'capture', name: 'Captured', desc: 'Capture a point', xp: 150, tier: 2 },
  hill: { id: 'hill', name: 'King of the Hill', desc: 'Take the hill', xp: 75, tier: 1 },
  flag_home: { id: 'flag_home', name: 'Flag Runner', desc: 'Bring their flag home', xp: 300, tier: 3 },
  flag_back: { id: 'flag_back', name: 'Colours Recovered', desc: 'Bring your own flag back', xp: 75, tier: 2 },
  flag_stop: { id: 'flag_stop', name: 'Not With That', desc: 'Kill whoever carries your flag', xp: 75, tier: 2 },
  defender: { id: 'defender', name: 'Defender', desc: 'Kill an enemy near a point your team holds', xp: 50, tier: 1 },
  charge_set: { id: 'charge_set', name: 'Charge Set', desc: 'Set the charge', xp: 150, tier: 2 },
  charge_cut: { id: 'charge_cut', name: 'Cold Hands', desc: 'Take the charge apart', xp: 200, tier: 3 },
  last_stand: { id: 'last_stand', name: 'Last One Standing', desc: 'Win a round as the only one of your side left', xp: 200, tier: 3 },
  frag_out: { id: 'frag_out', name: 'Frag Out', desc: 'Kill with a grenade', xp: 50, tier: 1 },
  fire_hazard: { id: 'fire_hazard', name: 'Fire Hazard', desc: 'Kill with a drum, cylinder, tank or vehicle that blows up', xp: 100, tier: 2 },
  house_down: { id: 'house_down', name: 'House Down', desc: 'Kill with what you brought down', xp: 200, tier: 3 },
  second_wind: { id: 'second_wind', name: 'Second Wind', desc: 'Tough life – your next kill pays double XP', xp: 0, tier: 1 },
};
