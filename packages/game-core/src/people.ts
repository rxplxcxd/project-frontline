/**
 * The people of Port Meridian: three for every side, each with a face, a job and a line. All of them are invented. Who somebody
 * is has no effect on the match; the figures themselves are made by blender/people/.
 */
export interface Person {
  name: string;
  /** What they do for their side. */
  role: string;
  line: string;
  /** How high the voice lies against a deep one (1). */
  voice: number;
}

const HIGH = 1.2;
const who = (name: string, role: string, line: string, voice = 1): Person => ({ name, role, line, voice });

export const PEOPLE: Record<string, readonly [Person, Person, Person]> = {
  pmpd: [
    who('Tessa Brandt', 'Shield', 'First through the door, last to sit down.', HIGH),
    who('Ilan Reyes', 'Entry', 'Nobody has seen the face. Everybody knows the walk.'),
    who('Owen Marsh', 'Detective', 'Came to ask two questions. Brought a vest.'),
  ],
  dockside: [
    who('Sal Moreno', 'Foreman, Dock 9', 'Twenty years on the quay and not one lost container. Officially.'),
    who('Vera Lindholm', 'Driver', 'Knows every camera in the port by its blind spot.', HIGH),
    who('Gus Halloran', 'Bookkeeper', 'Two sets of books, one very good memory.'),
  ],
  fcig: [
    who('Marcus Adeyemi', 'Team leader', 'Three words an hour. All of them orders.'),
    who('Daniel Ferro', 'Night operations', 'Has not needed a torch since the academy.'),
    who('June Seo', 'Signals', 'When the radio is quiet, it is working.', HIGH),
  ],
  aegis: [
    who('Colin Strand', 'Site guard', 'Reads the contract before the map.'),
    who('Freya Nilsen', 'Patrol', 'Twelve kilometres of fence a night. On foot.', HIGH),
    who('Walter Penrose', 'Shift supervisor', 'Retires next year. Has said so for nine years.'),
  ],
  mis: [
    who('Kai Tanaka', 'Boarding officer', 'If it floats, there is a way up.'),
    who('Piet Vandermeer', 'Damage control', 'Goes in where the ship is coming out.'),
    who('Ana Costa', 'Smoke rescue', 'Forty minutes of air. Thirty-nine of them for somebody else.', HIGH),
  ],
  blackwake: [
    who('Bram Kessler', 'Engine room', 'The only one who knows what that noise was.'),
    who('Jonah Okoro', 'Lookout', 'Sees the coast guard before the radar does.'),
    who('Emil Sousa', 'Bosun', 'Has gone down with two ships. Never with the cargo.'),
  ],
  atlas: [
    who('Cole Maddock', 'Point', 'Sunglasses at night. Nobody asks any more.'),
    who('Elias Boateng', 'Scout', 'Leaves the helmet in the truck. Hears better without it.'),
    who('Rosa Delgado', 'Support', 'Carries the weight. Yours too, if you ask nicely.', HIGH),
  ],
  northstar: [
    who('Sixten Rask', 'Entry', 'Has not taken the mask off since the company was founded.'),
    who('Mikael Aho', 'Ranger', 'Counts distance in heartbeats.'),
    who('Hanna Virta', 'Medic', 'Keeps the scoreboard in the break room. And the bandages.', HIGH),
  ],
  hct: [
    who('Rafi Haddad', 'Customs officer', 'Knocks on the floor and hears what is under it.'),
    who('Theo Lambert', 'Inspector', 'Every seal number tells a story. Most of them lie.'),
    who('Ingrid Moen', 'Quay inspection', 'Eleven thousand containers opened. Remembers each one.', HIGH),
  ],
};

/** How many people a side has. */
export const CREW = 3;
/** The name of somebody's files: side and number. A side or a look the game does not know is counted round. */
export const personOf = (faction: string, look: number): string => `${PEOPLE[faction] ? faction : Object.keys(PEOPLE)[0]!}_${(((look | 0) % CREW) + CREW) % CREW}`;
/** Everybody a side can send into a match. */
export const crewOf = (faction: string): string[] => PEOPLE[faction] ? PEOPLE[faction].map((_, i) => personOf(faction, i)) : [];
/** Who that is, by the name `personOf` gives. */
export function personBy(key: string): Person {
  const [side, i] = key.split('_');
  return PEOPLE[side!]![Number(i)]!;
}
