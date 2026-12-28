# Factions & Operations Bible

Source of truth: `packages/game-core/src/factions.ts`, `people.ts` and `operations.ts`. All factions,
people, callsigns, emblems and events are fictional. No real agency names, badges, insignia or logos;
emblems are simple generated shapes with letter glyphs.

## Design rules
- Every faction is a **profession with a personality**, never a caricature or a real group.
- Factions are cosmetic and narrative: no faction has stat advantages.
- Each faction defines: colours, three people who go in for it (name, job, a dry line; a face of their own),
  an emblem, a radio callsign, voice lines (spawn/kill/death/win/lose/reload — shown as radio subtitles in
  matches) and a music motif (root note, scale, tempo) for the score (synthesized for now).
- All three people are there from the start. Reputation counts what somebody did for a side and closes nobody out.
- One reads the side from forty metres by silhouette and colour, the person from ten by face and gear.
  Badges, names and stripes are ours (`blender/people/patches.py`), nothing real is left on the clothes.
- Reputation is earned for the faction you fight as in a match.

## Factions
### Port Meridian Police — Special Response Division (`pmpd`, PMPD SRD)
*Hold the line. Bring them home.* — police; specialty: Hostage rescue, armed robbery response, urban entries. Radio callsign **Harbor**, emblem shield "SRD", colours #1d2f4f / #3a4352 / #d8e2f0.

Founded after the 2019 harbour riots, the Special Response Division is the city's answer to anything patrol officers cannot handle: barricaded suspects, armed robberies on the Strip, hostage situations at the docks. Underfunded, overworked, fiercely proud.

| Who | Job | What one sees | Line |
|---|---|---|---|
| Tessa Brandt | Shield | navy armour with POLICE on chest and back, helmet with a clear visor, balaclava behind it | “First through the door, last to sit down.” |
| Ilan Reyes | Entry | navy assault gear, balaclava, helmet with goggles | “Nobody has seen the face. Everybody knows the walk.” |
| Owen Marsh | Detective | light blue short-sleeved shirt under a police vest, jeans, gold badge on the belt | “Came to ask two questions. Brought a vest.” |

### Dockside Syndicate (`dockside`, DOCKSIDE)
*Everything moves through the docks.* — criminal; specialty: Smuggling, heists, ambushes. Radio callsign **Crew**, emblem crown "DS", colours #7a3b1f / #2b2622 / #f0a23a.

Part union local, part family business, part something worse. The Syndicate grew rich on "lost" freight, back-room card tables and favours nobody can refuse. Its people are dock workers, drivers, bookkeepers and the occasional hired gun — loyal to each other first.

| Who | Job | What one sees | Line |
|---|---|---|---|
| Sal Moreno | Foreman, Dock 9 | red plaid shirt, turned-up jeans, black knitted cap, full beard | “Twenty years on the quay and not one lost container. Officially.” |
| Vera Lindholm | Driver | brown leather jacket with the crown of Dock 9 on its back, olive trousers, high boots, blond bun | “Knows every camera in the port by its blind spot.” |
| Gus Halloran | Bookkeeper | brown work waistcoat over a dark jumper, tan shoes, grey beard | “Two sets of books, one very good memory.” |

### Federal Critical Incident Group (`fcig`, FCIG)
*When the city calls the nation.* — federal; specialty: Critical infrastructure, national crisis response. Radio callsign **Granite**, emblem star "FC", colours #3a4234 / #1d211b / #e7e3cf.

A national-level crisis unit deployed when infrastructure itself is at stake. Methodical, quiet on the radio, and impossibly well equipped. FCIG operators rarely explain themselves to local authorities.

| Who | Job | What one sees | Line |
|---|---|---|---|
| Marcus Adeyemi | Team leader | green digital print of our own, helmet with goggles pushed up, headset, load vest with radio and antenna | “Three words an hour. All of them orders.” |
| Daniel Ferro | Night operations | the same print for the night: helmet with eyepieces, load vest | “Has not needed a torch since the academy.” |
| June Seo | Signals | the same print, helmet, load vest, hair tied back | “When the radio is quiet, it is working.” |

### Aegis Strategic Protection (`aegis`, AEGIS)
*Your assets. Our perimeter.* — private; specialty: Asset protection, offshore security. Radio callsign **Bastion**, emblem hex "Æ", colours #2a2d33 / #9aa3ad / #36c5d6.

A global security contractor with protection deals on half the offshore platforms in the region. Clean uniforms, corporate branding, and a legal department that writes the rules of engagement after the fact.

| Who | Job | What one sees | Line |
|---|---|---|---|
| Colin Strand | Site guard | teal beret, black short-sleeved shirt, pass on a lanyard, holster | “Reads the contract before the map.” |
| Freya Nilsen | Patrol | dark company jacket, cap, ponytail | “Twelve kilometres of fence a night. On foot.” |
| Walter Penrose | Shift supervisor | blue-grey uniform shirt, dark teal tie, peaked cap, belt with radio, keys and handcuffs, grey hair | “Retires next year. Has said so for nine years.” |

### Maritime Interdiction Service (`mis`, MIS)
*No ship beyond reach.* — maritime; specialty: Vessel boarding, coastal security. Radio callsign **Trident**, emblem anchor "MIS", colours #1f3f4f / #c8562a / #f2d34a.

The coast guard's boarding specialists. They fast-rope onto rolling decks in the dark, in the rain, and they do it before the cargo goes over the side. Waterproof everything, no patience for smugglers.

| Who | Job | What one sees | Line |
|---|---|---|---|
| Kai Tanaka | Boarding officer | teal work suit with orange shoulders and reflective bands, anchor patch, dark hair tied back | “If it floats, there is a way up.” |
| Piet Vandermeer | Damage control | teal suit with orange cuffs, orange-red helmet with a clear visor and neck guard, soot on the face | “Goes in where the ship is coming out.” |
| Ana Costa | Smoke rescue | the same suit, breathing mask, harness, yellow air bottle on the back | “Forty minutes of air. Thirty-nine of them for somebody else.” |

### Blackwake Network (`blackwake`, BLACKWAKE)
*What the sea hides, we deliver.* — smuggler; specialty: Maritime smuggling, ship defence. Radio callsign **Tide**, emblem wave "BW", colours #1a1f24 / #4b5d58 / #8fd1b0.

Ship crews, forged manifests and a fleet of ghosts. Blackwake moves anything that pays — and defends its hulls like family homes. They know every ladder and hatch of the ships they run.

| Who | Job | What one sees | Line |
|---|---|---|---|
| Bram Kessler | Engine room | green hard hat, dark green work suit over a pale polo shirt, tan shoes | “The only one who knows what that noise was.” |
| Jonah Okoro | Lookout | dark hooded jacket with the hood up, dark trousers, trainers | “Sees the coast guard before the radar does.” |
| Emil Sousa | Bosun | dark green overalls with the wave on the back, dark cap, short beard, work gloves, yellow rubber boots | “Has gone down with two ships. Never with the cargo.” |

### Atlas Response Group (`atlas`, ATLAS)
*Carry the weight.* — private; specialty: Rapid intervention, contract work. Radio callsign **Titan**, emblem chevron "A", colours #5a4a2a / #2b2a26 / #f0c040.

An international intervention contractor with a reputation for doing what governments cannot be seen doing. Atlas teams train relentlessly — and their bitter rivalry with Northstar is an open secret.

| Who | Job | What one sees | Line |
|---|---|---|---|
| Cole Maddock | Point | desert digital print, helmet, dark glasses, rolled-up sleeves, load vest, knee pads | “Sunglasses at night. Nobody asks any more.” |
| Elias Boateng | Scout | the same print, patrol cap, no vest | “Leaves the helmet in the truck. Hears better without it.” |
| Rosa Delgado | Support | the same print, helmet, load vest | “Carries the weight. Yours too, if you ask nicely.” |

### Northstar Tactical Services (`northstar`, NORTHSTAR)
*True north. Every time.* — private; specialty: Cold-weather operations, rapid response. Radio callsign **Polar**, emblem compass "N", colours #d8dde3 / #24303c / #4aa3ff.

Smaller and hungrier than Atlas, Northstar wins contracts by underbidding and overperforming. Cold-weather specialists, cool heads, and a scoreboard in their break room that only tracks one rival.

| Who | Job | What one sees | Line |
|---|---|---|---|
| Sixten Rask | Entry | pale grey assault suit, dark vest, balaclava, helmet with goggles | “Has not taken the mask off since the company was founded.” |
| Mikael Aho | Ranger | grey-white digital winter print, helmet with an eyepiece, vest | “Counts distance in heartbeats.” |
| Hanna Virta | Medic | pale blue-grey jacket in two tones, hair tied back | “Keeps the scoreboard in the break room. And the bandages.” |

### Harbour Customs Tactical (`hct`, CUSTOMS)
*Declare everything.* — police; specialty: Contraband interdiction, port inspections. Radio callsign **Ledger**, emblem diamond "HC", colours #3b4a5c / #e2e2dc / #ffb000.

The armed branch of Meridian Customs. Their inspectors know every container code by heart and every smuggler by name. Low profile, long memory.

| Who | Job | What one sees | Line |
|---|---|---|---|
| Rafi Haddad | Customs officer | blue uniform shirt with gold shoulder marks and a round customs badge, cap, belt pouches | “Knocks on the floor and hears what is under it.” |
| Theo Lambert | Inspector | white shirt, yellow tie, navy customs vest, badge on the belt | “Every seal number tells a story. Most of them lie.” |
| Ingrid Moen | Quay inspection | white hard hat, orange hi-vis vest over blue-grey overalls, radio | “Eleven thousand containers opened. Remembers each one.” |

## Operations

| Operation | Map · variant | Sides | Modes | Briefing |
|---|---|---|---|---|
| OPERATION LOW TIDE | blackwater · storm_night | MIS vs BLACKWAKE | tdm, ffa, kc, dom, training | A diverted freighter, the MV Halcyon Star, ignored three hails off Cape Varden. A storm is rolling in. Maritime Interdiction has twenty minutes before the cargo goes over the side. |
| OPERATION IRON MANIFEST | blackwater · fog_dawn | FCIG vs DOCKSIDE | tdm, ffa, kc, dom, training | Federal agents impounded the Halcyon Star at anchor. At dawn, Dockside crews came back for the account books hidden between the containers. |
| OPERATION SALT LINE | blackwater · clear_dusk | ATLAS vs NORTHSTAR | tdm, ffa, kc, dom, training | Two contractors were hired to escort the same vessel. Nobody called legal. At dusk, the rivalry turned live-fire. |
| OPERATION GREY LEDGER | blackwater · overcast_day | CUSTOMS vs BLACKWAKE | tdm, ffa, kc, dom, training | A routine customs inspection at the outer anchorage. Then container 7-Bravo opened from the inside. |
| OPERATION DEAD RECKONING | blackwater · clear_night | FCIG vs NORTHSTAR | tdm, ffa, kc, dom, training | The Halcyon Star switched off her transponder and drifted north under a clear sky. Someone followed her by the stars. |
| OPERATION HARBOR LIGHTS | dead_freight · fog_dawn | PMPD SRD vs DOCKSIDE | tdm, ffa, kc, dom, training | Dockside crews hijacked a freight consist at Meridian South yard. SRD has a narrow window at first light. |
| OPERATION COLD FRONT | dead_freight · overcast_day | ATLAS vs NORTHSTAR | tdm, ffa, kc, dom, training | The rivalry continues on land: competing escort contracts for a sealed rail shipment. |
| OPERATION GRAVEYARD SHIFT | dead_freight · clear_night | AEGIS vs BLACKWAKE | tdm, ffa, kc, dom, training | Half the lamps of Meridian South have been out for a week. Tonight it turned out why. |

## Scenario Director
`selectScenario(map, mode, seed = weekSeed())` deterministically picks an operation for the
map and mode, weighted by `weight`, honouring optional `activeFrom`/`activeTo` dates (for timed
events). The rotation seed is the ISO week, so the featured operation changes weekly and every
client and the server agree without extra messages. Sides swap every other rotation so nobody
is locked to one faction. Operations carry their own challenge set and side briefings, shown
on the Play screen.

## Content update path (no client redeploy of code needed for data, but a rebuild is)
1. Add a faction or operation entry (data only) and, for a new map, a map builder.
2. `npm test` validates referential integrity (operation factions/maps exist).
3. Push to `main` → Pages deploys; service worker versioning makes clients pick it up.
A server-driven content manifest (JSON fetched at boot) is planned so operations can rotate
without a client build — see ROADMAP.md.
