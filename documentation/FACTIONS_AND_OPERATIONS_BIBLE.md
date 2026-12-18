# Factions & Operations Bible

Source of truth: `packages/game-core/src/factions.ts` and `operations.ts`. All factions,
callsigns, emblems and events are fictional. No real agency names, badges, insignia or logos;
emblems are simple generated shapes with letter glyphs.

## Design rules
- Every faction is a **profession with a personality**, never a caricature or a real group.
- Factions are cosmetic and narrative: no faction has stat advantages.
- Each faction defines: colours, gear set (helmet/top/vest/mask/reflective strips) used by the
  procedural operator, three looks (I–III) unlocked by reputation, an emblem, a radio callsign,
  voice lines (spawn/kill/death/win/lose/reload — shown as radio subtitles in matches) and a
  music motif (root note, scale, tempo) for the synthesized score.
- Reputation is earned for the faction you fight as in a match.

## Factions
### Port Meridian Police — Special Response Division (`pmpd`, PMPD SRD)
*Hold the line. Bring them home.* — police; specialty: Hostage rescue, armed robbery response, urban entries. Radio callsign **Harbor**, emblem shield "SRD", colours #1d2f4f / #3a4352 / #d8e2f0. Gear: {helmet:[ballistic,cap],top:uniform,vest:plate,mask:false,reflective:true}.

Founded after the 2019 harbour riots, the Special Response Division is the city's answer to anything patrol officers cannot handle: barricaded suspects, armed robberies on the Strip, hostage situations at the docks. Underfunded, overworked, fiercely proud.

### Dockside Syndicate (`dockside`, DOCKSIDE)
*Everything moves through the docks.* — criminal; specialty: Smuggling, heists, ambushes. Radio callsign **Crew**, emblem crown "DS", colours #7a3b1f / #2b2622 / #f0a23a. Gear: {helmet:[beanie,cap,hood],top:jacket,vest:chestrig,mask:true,reflective:false}.

Part union local, part family business, part something worse. The Syndicate grew rich on "lost" freight, back-room card tables and favours nobody can refuse. Its people are dock workers, drivers, bookkeepers and the occasional hired gun — loyal to each other first.

### Federal Critical Incident Group (`fcig`, FCIG)
*When the city calls the nation.* — federal; specialty: Critical infrastructure, national crisis response. Radio callsign **Granite**, emblem star "FC", colours #3a4234 / #1d211b / #e7e3cf. Gear: {helmet:[ballistic],top:uniform,vest:plate,mask:true,reflective:false}.

A national-level crisis unit deployed when infrastructure itself is at stake. Methodical, quiet on the radio, and impossibly well equipped. FCIG operators rarely explain themselves to local authorities.

### Aegis Strategic Protection (`aegis`, AEGIS)
*Your assets. Our perimeter.* — private; specialty: Asset protection, offshore security. Radio callsign **Bastion**, emblem hex "Æ", colours #2a2d33 / #9aa3ad / #36c5d6. Gear: {helmet:[bump,ballistic],top:polo,vest:plate,mask:false,reflective:false}.

A global security contractor with protection deals on half the offshore platforms in the region. Clean uniforms, corporate branding, and a legal department that writes the rules of engagement after the fact.

### Maritime Interdiction Service (`mis`, MIS)
*No ship beyond reach.* — maritime; specialty: Vessel boarding, coastal security. Radio callsign **Trident**, emblem anchor "MIS", colours #1f3f4f / #c8562a / #f2d34a. Gear: {helmet:[maritime],top:drysuit,vest:float,mask:false,reflective:true}.

The coast guard's boarding specialists. They fast-rope onto rolling decks in the dark, in the rain, and they do it before the cargo goes over the side. Waterproof everything, no patience for smugglers.

### Blackwake Network (`blackwake`, BLACKWAKE)
*What the sea hides, we deliver.* — smuggler; specialty: Maritime smuggling, ship defence. Radio callsign **Tide**, emblem wave "BW", colours #1a1f24 / #4b5d58 / #8fd1b0. Gear: {helmet:[beanie,hood],top:coverall,vest:chestrig,mask:true,reflective:false}.

Ship crews, forged manifests and a fleet of ghosts. Blackwake moves anything that pays — and defends its hulls like family homes. They know every ladder and hatch of the ships they run.

### Atlas Response Group (`atlas`, ATLAS)
*Carry the weight.* — private; specialty: Rapid intervention, contract work. Radio callsign **Titan**, emblem chevron "A", colours #5a4a2a / #2b2a26 / #f0c040. Gear: {helmet:[ballistic,cap],top:uniform,vest:plate,mask:false,reflective:false}.

An international intervention contractor with a reputation for doing what governments cannot be seen doing. Atlas teams train relentlessly — and their bitter rivalry with Northstar is an open secret.

### Northstar Tactical Services (`northstar`, NORTHSTAR)
*True north. Every time.* — private; specialty: Cold-weather operations, rapid response. Radio callsign **Polar**, emblem compass "N", colours #d8dde3 / #24303c / #4aa3ff. Gear: {helmet:[ballistic,beanie],top:jacket,vest:plate,mask:true,reflective:false}.

Smaller and hungrier than Atlas, Northstar wins contracts by underbidding and overperforming. Cold-weather specialists, cool heads, and a scoreboard in their break room that only tracks one rival.

### Harbour Customs Tactical (`hct`, CUSTOMS)
*Declare everything.* — police; specialty: Contraband interdiction, port inspections. Radio callsign **Ledger**, emblem diamond "HC", colours #3b4a5c / #e2e2dc / #ffb000. Gear: {helmet:[cap,ballistic],top:uniform,vest:light,mask:false,reflective:true}.

The armed branch of Meridian Customs. Their inspectors know every container code by heart and every smuggler by name. Low profile, long memory.


## Operations

| Operation | Map · variant | Sides | Modes | Briefing |
|---|---|---|---|---|
| OPERATION LOW TIDE | blackwater · storm_night | MIS vs BLACKWAKE | tdm, ffa, kc, dom, training | A diverted freighter, the MV Halcyon Star, ignored three hails off Cape Varden. A storm is rolling in. Maritime Interdiction has twenty minutes before the cargo goes over the side. |
| OPERATION IRON MANIFEST | blackwater · fog_dawn | FCIG vs DOCKSIDE | tdm, ffa, kc, dom, training | Federal agents impounded the Halcyon Star at anchor. At dawn, Dockside crews came back for the account books hidden between the containers. |
| OPERATION SALT LINE | blackwater · clear_dusk | ATLAS vs NORTHSTAR | tdm, ffa, kc, dom, training | Two contractors were hired to escort the same vessel. Nobody called legal. At dusk, the rivalry turned live-fire. |
| OPERATION GREY LEDGER | blackwater · overcast_day | CUSTOMS vs BLACKWAKE | tdm, ffa, kc, dom, training | A routine customs inspection at the outer anchorage. Then container 7-Bravo opened from the inside. |
| OPERATION HARBOR LIGHTS | dead_freight · fog_dawn | PMPD SRD vs DOCKSIDE | tdm, ffa, kc, dom, training | Dockside crews hijacked a freight consist at Meridian South yard. SRD has a narrow window at first light. |
| OPERATION COLD FRONT | dead_freight · overcast_day | ATLAS vs NORTHSTAR | tdm, ffa, kc, dom, training | The rivalry continues on land: competing escort contracts for a sealed rail shipment. |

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
