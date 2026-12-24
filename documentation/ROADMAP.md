# Development roadmap

No dates: a stage ends when everything in it is verified in the running game. What each requirement is,
how far it is and how that was checked stands in
[PROJECT_REQUIREMENTS_AUDIT.md](PROJECT_REQUIREMENTS_AUDIT.md); the maps have their own page,
[MAP_PRODUCTION_TRACKER.md](MAP_PRODUCTION_TRACKER.md). Nothing is taken off this list without being done or
without the owner's word.

## Order of work

| Stage | What | Depends on | State |
|---|---|---|---|
| **A** | Finish what was begun: free view through every sight (0.9.2) | – | done |
| **B** | Stability: the large island loads without crashing, loading in parts, loading screen, the whole display on the iPhone | – | done (0.9.3, 0.9.4); the owner's iPhone has the last word |
| **M1** | Match results: no reward out of sight, one after the other, true sums, victory and defeat with faces of their own, every device ([MENU_AND_RESULTS.md](MENU_AND_RESULTS.md)) | – | done (0.9.5) |
| **M2** | Main menu as one dark logistics hall from CC0 scans: camera journeys, a place for every category, navigation by touch, keys and controller | M1 | done (0.10.0); a real controller and the owner's iPhone have the last word |
| **M3** | What the hall shows up: finer models of all weapons, visible barrels, the chosen camo on the real weapon in the shop (0.11.0, done); believable people as operators | M2 | weapons done, people in progress |
| **C** | Weapon handling: one model for weight, movement, breath, recoil, cold, stress, exhaustion; reloads that go wrong under stress | – | after M3 |
| **D** | Animations: real hands, reloads per weapon, melee strike, armour plate, bandage and medicine, grenades; for others to see as well. With it the **rocket launcher, grenade launcher and breaching charge** (rest of phase 1), whose reloads need these hands | C | |
| **E** | Sound: 500 to 1,000 licensed recordings, events, steps by surface and wetness, layered shots, walls that muffle, rooms that answer, a sound of its own for every map | D (times of the reloads) | |
| **F** | Optics: magnification only inside the glass, eye relief, variable zoom, thermal and night vision, attachment screen | C | |
| **G** | Maps: machinery for map mechanics, then ten different maps in about four versions each | E (sound identity), phase 1 | |
| **H** | Accounts: Google and e-mail login, profiles that follow the player, rules, identity in matches | – | needs settings made by the owner |
| **I** | The original roadmap, below | | |

Maps do not wait for the last detail of the other stages: the shared machinery and the first new map may
start as soon as stage D is through.

## Stage I: the original roadmap

### Phase 1, universal destruction
Done except the explosive weapons (stage D).

### Phase 2, Battle Royale on Meridian Island
Playable alone against up to 49 bots, testable without a server for fifty people.
1. Plane with a random course, jump when the player decides, parachute with steering, landing, cutting the
   chute; touch, keyboard, controller.
2. Loot and inventory: all weapon classes, attachments, medicine, ammunition by calibre, backpacks, gear,
   as visible 3D models, with rarities and tables per place.
3. Zone: random circles, phases, warnings, rising damage, minimap and world map.
4. Bots that land, choose places, loot, change weapons, search buildings, use cover, heal, use plates, follow
   the zone and fight each other, in several difficulties.
5. Lobby → plane → jump → landing → loot → fights → zones → last survivor → result screen with statistics.

### Phase 3, maps
Merged with stage G. Every map gets a complete walk through all places in every version.

### Phase 4, hosting
Free tiers, VPS, game hosting and serverless compared for up to 50 players per match: monthly cost,
processor, memory, traffic, latency, matches, availability. A concrete, cheap proposal. **Nothing is booked
or set up without the owner's approval.** After that: `wss://` address, region tag, health page.

### Graphics follow-up
1. Interiors with light and character of their own, enemies recognisable in the dark, no unexplained black.
2. Outdoors with more detail and individual objects; island facades, roofs, trees, ground, sky.
3. First-person arms, weapons and operators at the level of the maps.
4. The same quality on every map; the look of the arenas since 0.9 is the minimum.

### Modes and systems still open
- **Extraction** and **Prop Hunt**; Search & Destroy, King of the Hill, Capture the Flag.
- Vehicles with controls for touch, keyboard and controller.
- Weapons: burst rifle, light machine gun, second sidearm, more attachments, camouflages that must be earned.
- Doors with server state; more to use and to discover.
- Clips for prone, vault, climb and slide in third person.
- Accounts beyond stage H: rewards given by the server, private lobbies with invite code, parties, statistical
  aim analysis, reports. Ranked play only after that.
- Live operation: a content list from the server (operations, challenges, offers without a new build),
  seasonal sets with dates.

### Technical
- Measurements on real phones and weak PCs, profiles tuned to them.
- Smaller first download: the program went from 1.62 to 1.06 MB in 0.10.1; what is left is the menu apart from the match code. (Compressed textures are done since 0.9.4: squeezed in the browser, see DECISION_LOG 15.)
- Network tests with delay and loss, tuning of the interpolation delay.
- Automated controller test; import of an exported profile.

### Own ideas, named to the owner, not promised
Replay of the shot after a death, performance test in the menu, a visibility check for every map, a guided
first round.

## Done so far
- **Phase 0**: feasibility, engine decision (Babylon.js), monorepo, documentation, CI/CD to Pages.
- **Phase 1 of the first plan** (vertical slice): Blackwater, TDM, FFA, Kill Confirmed, Domination, training, six
  weapons with attachments, bots in five difficulties, progression, offline play, authoritative online
  prototype, PWA, automated tests.
- Dead Freight; Meridian Island as a landscape to roam; 1,614 checked models; new HUD and touch controls; new
  light and materials on both arenas; destruction on every map; relevance culling, reconnecting, touch,
  control, camera, tracer, sound, brand and island tests.
