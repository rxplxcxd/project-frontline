# Changelog

All dates 2026-12-18 (first development run) unless noted. Newest first.

## 0.46.0 — Accounts (2026-12-30)

- **Sign in with e-mail or Google** (Settings, *Profile data*), and the progress goes along to every device. Nobody has to: without an account nothing changes and nothing of it is loaded.
- **Two devices never cost each other anything**: what was earned on each is added up, even after days without a line. If both have a past of their own, one is asked.
- Forgotten password, confirmation of the e-mail, signing out, and deleting the account with everything in it.
- **No more hitches from bots looking for a way**: a bot that chose the next lever worked out the way to every lever of the map in one step, and one that could not be reached was searched for five times over. The longest step on Skyhook under fire took 163 ms, now about 25; Cold Storage 103, now 24; Final Cut 71, now 29.
- **Bots on Cold Storage**: one beside the sample rack that had just moved looked for its way from the tunnel a storey below and stood there for the rest of the round; one at the ice drill counted as caught and gave up.
- Works on the published page once two settings are made ([ACCOUNTS](ACCOUNTS.md)).

## 0.45.0 — Consequences (2026-12-30)

- **High Stakes: the monitors in the security office are live.** Twelve cameras hang in the house; whoever stands before the wall of screens sees where people are. A camera can be shot out: its screen goes dark. The server sends an enemy to the watcher only while a camera sees them.
- **Cold Storage**: heating and frost look through a broken pane as they should; the picture asked a copy of the walls that nothing breaks.

## 0.44.0 — Living worlds (2026-12-30)

- **Every lever, wheel, button, desk and switch on the ten maps moves in the hand that works it**: hand over hand at a wheel, a finger on a button, both hands on a knife switch. Others are seen doing it, too.
- **Wind**: palms, trees, bushes and grass bend, lamps that hang swing, each map with its own wind; on Skyhook and Paper Wings it is the same gust that pushes people.
- **The ground answers**: dust from sand and gravel, powder from snow, rings on water from steps and bullets.
- **Last Train**: a second control in the signal room sends the train off early, held back or not; whoever wants to get on has at least four and a half seconds.
- **Sunfall**: a second control at the sluice opens the gates: high water goes out, low water comes in before its time.
- **Deepwater**: bots find the way out of four cabins again. Their doors were missing from the net of ways: people walked through, a bot stood before them until it was shot. A check walks through every door of all ten maps now.

## 0.43.0 — Nothing lost (2026-12-30)

- **Progress is kept twice.** A second copy lies beside the first; a save that is damaged is mended from it, and one is told. Two windows of the game no longer write over each other.
- **Bring it back**: in the settings a profile can be saved as a file (on a phone through the share sheet) and read in again, after a look at what changes. A reset or an import can be taken back.
- **When the browser keeps nothing** (private window, storage full), the game says so at once instead of losing the progress in silence.
- **Online over a bad line**: when nothing comes for a moment, the others go on the way they went instead of standing still and leaping, and one's own steps are no longer taken back up to half a second.

## 0.42.0 — Prop Hunt (2026-12-30)

- **A new mode**: one side turns into things of the map, the other has to find them. 25 seconds to hide, 150 to hunt, four rounds, sides change after each. On all ten maps, against bots and online, twelve people.
- **Whoever hides is a real thing of that map**, drawn like all other furniture: the same light, shadow and detail, nothing gives it away. Look at something and become it, or draw another; small things hop, round ones roll, tall ones shuffle, chairs slide. A thing that moves is heard.
- **Tricks**: leave a copy, let it whistle somewhere else, smoke. Everybody hidden whistles from time to time, more often towards the end.
- **Whoever hunts pays for every shot at a mere thing** and gets health back for each find. *Listen* marks what moves nearby, not what sits still.
- The server tells hunters neither who hides where nor whose whistle it was. Bots play both sides by what they see and hear.

## 0.41.0 — Doors that lead somewhere (2026-12-30)

- **Deepwater, splash deck: no railing ends in a doorway any more and no door leads half onto the water.** The ladders in the legs stood where the doors were cut; each door has a landing over its whole width now, with a railing round it.
- **Every door of the ten maps is looked at by a test**: is there floor from post to post, on both sides, and is the way through free? It found a railing in a door of Cold Storage and furniture in doors of Deepwater, Skyhook and Sunfall; all of it is moved.
- **Cold Storage: a pit in the snow is closed.** Along the west wall of the bay a trench five metres deep and half a metre wide stood open, down to the outside of the stairs' ice; whoever slipped in could not get out. A test looks for such pits.
- Bots that fight at close range from one spot for nine seconds go past the other now instead of standing on (they stood for half a minute at Sunfall's pier).
- Light worked out anew for the four maps that changed.

## 0.40.0 — Fists and blades (2026-12-30)

- **Empty hands can fight.** With the weapon put away, fire strikes with the fists, left and right in turn, and the crosshair stays. Before, fire brought the weapon back; now aiming, loading, `X` or the weapon's number do.
- **Three blades**, carried in the second place instead of the pistol: the *Tarpon* field knife from the start, the quick *Gannet* claw knife from level 6, the long *Sugarline* machete from level 12. Fire strikes, held down it goes on; from behind it kills at once. Whoever holds a blade is faster than with any gun. **Every camo goes on them**, each has its own mastery.
- **Night Watch begins with a blade and nothing else** (the one from the loadout, else the field knife). In the first round one blow is enough for each of them and pays more than a shot, and the first gun is bought from it. The blade gives its place to the second gun one buys. Companions keep their pistols.
- With a blade in hand the lamp shines from the vest; with the lamp in the hand only the right fist strikes.
- The fire buttons on touch show a blow when that is what they do.
- Others are seen with blade and fists, each blow as it falls, online too.
- Fixed: a blow with the butt of a weapon was called "Knife" on the death screen.
- The blades are found models (CC BY), the sounds recordings under CC0.

## 0.39.0 — Free hands, and a lamp in one of them (2026-12-30)

- **The weapon can be put away, in every mode**: tap the weapon you hold at the bottom of the screen, or press its number again (`1`/`2`), or `X`; on a controller hold Y. One is faster with free hands than with any weapon (x 1.14, weapons 0.90 to 1.07), walking and sprinting.
- **One sees one's own empty hands**: they hang low in the picture, go with the steps and swing on the run. Others are seen without the weapon, arms swinging against the legs.
- **Whatever needs the weapon brings it back**: firing, aiming, loading, a blow, another weapon. It has to come up first. A reload that was broken off goes on.
- **On dark maps there is a second lamp, for the hand.** Never beside a weapon: either the light on the weapon, or free hands and the lamp in the left one. Hold the lamp key (`L`, the button on touch, down on the pad) and the weapon goes away and the lamp comes out; again, and back. Wider and warmer, but it does not reach as far.
- **The lamp has weight**: late at a quick turn, past it once, then still; it bobs with the steps and swings with the arm on the run.
- **Night Watch: batteries and loose contacts.** A lamp grows weak after some minutes, never quite dark. Hold the key for a fresh battery. A hard blow can put it out: press the key, and the flat of the hand strikes the housing until it shines again.
- **No other mode has any of that**: there no lamp ever runs down or fails.
- Others are seen with the lamp in their hand, and its light comes from there.
- Fixed: "next weapon" with only one weapon no longer points at a second one that is not there.
- Lamp and battery are found models (CC BY), the sounds recordings under CC0.

## 0.38.0 — The map of the island (2026-12-30)

- **A new map of Meridian Island**, seen aslant from the air: mountains and valleys, the volcano with its smoke, forests, surf, clouds over the open sea. It is computed from the island as it is in the game, so every road, house and tree lies where it lies.
- **Closer and along**: two fingers, mouse wheel or triggers; drag or right stick to move. Whoever looks closer gets finer pictures.
- **Names of all 21 places**, each with a sign of its own; compass rose, scale, legend. Where there is no room for a name its sign stays.
- **Waypoints**: a tap or click marks a place, up to four, each with number and colour. They show on the map, on the minimap (a far one at its edge), as a dot on the compass strip and as a pin in the world with the metres. A tap on one takes it away, and so does getting there.
- **Where one has to go shows the same way**: the place a Salvage task asks for, the ways out, crates on their way down, objectives.
- One can walk on while the map is open, and closing it no longer needs a click to go on. The minimap has the new picture too.

## 0.37.0 — Salvage (2026-12-30)

- **Salvage on Meridian Island: go in with what is yours, come out with what is worth something.** Play → Mode → *Salvage*. One lands alone on a shore, against seven others who search as well and 22 guards at the places worth guarding. 18 minutes, then the coast guard closes the island.
- **What one takes along is at stake.** Whoever dies, leaves or closes the page loses it. There is always something to start with: a pistol lent by the harbour.
- **A store of one's own** with guns, rounds, vests, packs, medicine and parts; a harbour office that buys and sells; three tasks at a time.
- **Seventeen things of worth**, from a test meter to gold bars, each at the places it belongs to, each with weight and size. A heavy bag makes one slower.
- **Safes** under a roof, 22 in a raid: eight seconds at the dial, and the guards hear it.
- **Three ways out**: a boat that wants nothing, a boatman who wants a share, a cutter that comes at its time and sounds its horn. The boats lie on the water, take one along and leave.
- **The quarry has a way out** through its low rim.
- **Hands that take things in passing** (touch) no longer pick up again what one has just laid down. Battle Royale too.
- 20 found models (CC BY) and recordings under CC0, named in the credits and in [ASSET_LICENSES](../content/ASSET_LICENSES.md).
- *First version, offline only, the store lives in this browser.* What is left out: [bible](EXTRACTION_MODE_BIBLE.md), section L.

## 0.36.0 — Night Watch (2026-12-29)

- **Night Watch on Dead Freight: the dead come in rounds.** Play → Mode → *Night Watch*, alone or with one to three companions. One starts with a pistol and a lamp in the engine shed, five boards at every window. They get up out of the ground, tear the boards off, climb in.
- **Six infected**: walkers, runners, crawlers, one in plates, one with a bell that calls the others, one that bursts. Made from models others have given away, with recorded movements; only the crawling is our own.
- **Marks** for hits, boards and rounds: guns off the wall, a chest with some weapon, a bench that makes a weapon better, supplies, doors, six machines that change what one can do once the power is back.
- **Down is not out**: one lies, shoots, crawls, and somebody helps one up; alone once by oneself.
- **The trains run on**, over whoever stands on the track.
- **Reward by rounds**, never by bodies. The result says which round it was.
- *First version, offline only*: no bosses, no evacuation, no quests, one map. The whole list: [bible](ZOMBIES_MODE_BIBLE.md), section O.
- 13 found models (CC BY) and 11 packs of recordings (CC0), named in the credits and in [ASSET_LICENSES](../content/ASSET_LICENSES.md).

## 0.35.0 — Hands on the machines (2026-12-29)

- **Dead Freight, the reference for living worlds.** Whoever works a machine steps up to it, both hands go to it, hold it and move with it: a frame of levers in the signal box, desks at the crane. Letting go half way lets it fall back. Others see it too.
- **The next train can be called** from the signal box, and comes 22 seconds later on the track that is set.
- **A little experience for what one sets going**: 10, 10, 5 for the same machine, then nothing; at most 120 in a match. Kept by the match, not by the picture.
- **The desks of the crane** stood at the wrong leg.

## 0.34.0 — Battle Royale (2026-12-29)

- **Battle Royale on Meridian Island, against 49 bots.** Play → Mode → *The island*. One plane on another line each time, one jumps when one likes, steers the fall, opens the canopy, lands on any ground, on roofs too. The last one alive wins; a round takes ten to twelve minutes. ([bible](BATTLE_ROYALE_BIBLE.md))
- **Loot.** About 2,000 things at 1,000 places: six weapons with parts on them, four calibres, parts, plate carriers, packs, medicine, grenades, in four rarities, each place with its own table. They lie there as models, say what they are when one looks at them, and go into a bag one can sort with fingers, keys or a controller.
- **The ring.** Seven rings with a warning, a countdown, a curtain of light in the world, both circles on the small map and on a map of the whole island. Outside it costs more health each time.
- **Supply crates** come down under a canopy with orange smoke and hold the best things on the island.
- **Forty-nine others** choose their own places to land, look for weapons and gear, go into houses, change and load, put plates in, heal, leave in time for the ring and fight each other by the same rules.
- **Result with one's place**, reward by place, statistics; whoever falls may look on. Three times as many bots to choose from: 19, 29, 39 or 49.
- *Against bots only.* Online rooms for fifty need a server that does not exist yet.
- **Found models instead of our own**: the plane, both canopies, ammunition, plate carriers, packs and the supply crate are now works others have given away (13 of them, CC BY, named in the credits and in [ASSET_LICENSES](../content/ASSET_LICENSES.md)).
- **The page of modes** fits on every phone again, with ten modes on it.
- **Fixes on the way**: the sky no longer ends in a ball round the island when one is high above it; bots walk in through doors on the island instead of only through windows; things out of reach are left alone.
- **Bots that are caught** beside furniture or under the edge of a ceiling get out again: they plan from where the way is free. Whoever has just ridden a hoist walks for a while.
- **Climbing through a hole in a wall under a low ceiling** no longer leaves one with one's head in it: one comes out crouched.
- **Cars** on every map have whole wheels again: the tread of a tyre had eaten up the triangles of the rest. Far away they now need a third of the triangles.

## 0.33.0 — Skyhook (2026-12-29)

- **The tenth map: Skyhook**, the upper four floors of two towers that are still being built, 200 m over Port Meridian: one of raw concrete, one with glass, carpets, a show flat and a garden on its roof, and sixteen metres of nothing between them.
  Seven modes, three settings: *Fog Dawn* with the town under a sea of white, *Golden Evening*, *Night Rain*.
- **Hoists and gondolas** go up and down outside by themselves, come when they are called and carry whoever stands on them, fighting; a yellow gondola crosses the gap. Their gates only open where they stand.
- **Gusts.** Sheets begin to beat, a call says where from; then it pushes whoever stands up straight outside. Crouching or a wall helps.
- **A bridge of scaffolding, a cable duct, two ropes to ride** lead across, and nets under the gap catch whoever falls there.
- **A town below** with streets, traffic, lit windows and other towers around; pigeons fly at a shot, two window cleaners duck. Nobody gets anything for them.
- Partitions, hoardings and the penthouse can be shot to pieces, storeys and columns carry the tower and stay.
- With this all ten maps of the plan can be played.

## 0.32.0 — Paper Wings (2026-12-29)

- **A ninth map to fight on: Paper Wings**, an airfield in the desert where airliners are taken apart: a long hull one goes through on two levels, a row of wings, a hangar with an engine on its stand, a control tower,
  a cockpit on stilts. Seven modes, three settings: *High Noon*, *Golden Evening*, *Full Moon*.
- **An engine one can start.** Horn, light, then ten seconds of thrust: it blows whoever stands in its lane along it, and the sand off a hatch that leads under the hull.
- **A front of dust** stands on the horizon for almost a minute, comes over the field, takes the sight and passes. It moves the sand: the open way is shut afterwards, another one is open.

## 0.31.0 — Final Cut (2026-12-29)

- **An eighth map to fight on: Final Cut**, a film studio at night: Stage 1 with a western town on it, Stage 2 with a water tank, a prop store, workshop, wardrobe, canteen, the backlot street and what lies under the stage.
  Seven modes, two settings: *Golden Evening* and *Night Shoot*.
- **The stage turns.** A bell and red lamps, then saloon, jail, bank and stable go round by a quarter in twelve seconds with everybody on them. Doors open to other rooms, lines of sight close.
  Shots hit what the sight shows while it turns, one goes on looking where one looked, bots plan their ways anew, and the walls turn on the small map, too.
- **Office walls, the fronts of the backlot street, trailers and light roofs break** like on every other map.
- **Two desks** call the next take early; a fog machine and a snow machine each hide one side of the hall for 14 seconds.

## 0.30.0 — Last Train (2026-12-29)

- **A seventh map to fight on: Last Train**, the deepest station of the Port Meridian metro, two platforms over each other. Arcade with kiosks, ticket hall, vaulted lower platform, signal room,
  substation, a maintenance tunnel. Seven modes, two settings: *Last Service* and *After Closing*, when only a lamp here and there is still lit.
- **A train one rides, fighting inside.** It stops with open doors, shuts them after three tones and runs through the tunnel to the other platform, 7 m further down, with everybody and everything in it.
  Whoever stands on the track is warned; the front of the train kills. Bots take it, too.
- **The signal** holds the train at the platform for 20 s longer.
- **Choose the setting yourself in matches against bots.** After the map the play page shows its settings, each with a picture of its own: noon, night, storm, white-out … "This week's" stays the first choice
  and is what every online match plays.
- **Bots whose goal cannot be reached for the moment** (a flag riding through the tunnel) do something else until it can, instead of standing still.

## 0.29.0 — Cold Storage (2026-12-29)

- **A sixth map to fight on: Cold Storage**, a research station above the polar circle. Laboratories, a deep store of two storeys with a ring corridor round it, control room and boiler house, a vehicle bay,
  living quarters lined with wood, roofs with a radome, and a tunnel through the ice below. Seven modes, three kinds of weather: *Polar Day*, *Aurora Night*, *White-out*.
- **The heating holds only two of three parts.** Three hand wheels in the control room decide which one goes cold: its floors ice over, its panes go blind, rime grows on its walls, hands shake. While the
  vehicle bay is cold, ice shuts both arms of the tunnel.
- **The deep store freezes** every 170 seconds: amber lamps and a horn, then the pressure doors shut and fog fills it. A lever inside opens them: nobody is locked in. Whoever stays loses health.
- **A generator** to switch off, **a drill** that opens a way through the ice once in a match, **racks** one pushes aside.
- **Snow that lies**: drifts to walk over, tracks, and in the white-out a rope from door to door. Bots see there as far as people do.
- **Distance is light instead of dark**, on every map: the engine laid a second fog of its own over ours, far too dark, so far things in thick weather turned black in place of fading into the haze.
- **The play menu, sorted anew.** It shows the match as it stands: mode, map, opponents, and the button that starts it. Each of the three opens its own choice over the whole width: modes by what decides them
  (fight, objectives, on your own), maps as pictures. The same on every screen: on a phone held sideways every mode is there without scrolling, and maps are no longer squeezed to stamps.

## 0.28.0 — Sunfall (2026-12-29)

- **A fifth map to fight on: Sunfall**, a resort on an outer island. Bungalows on stilts round a clear lagoon, a round bar in the middle, hotel with a pool, a small marina, mangroves, and a rock with
  a cave in it where somebody once measured the tides. Seven modes, three kinds of weather: *Low Season* (noon), *Last Light*, *Monsoon*.
- **The sea goes out and comes back**, once in five minutes. At low water one walks over the sand, under the jetties and into the cave; at high water one swims there, slowly and without a weapon.
  Boats lie on the sand or float. A clock with one hand on the lifeguard's tower shows how it stands.
- **The sluice** at the marina holds the water where it is for 45 seconds more.
- **Wading and swimming** for everybody: deep water slows, nobody can lie or crouch in it, and steps splash. Bots swim when they must and otherwise wait for the ebb or go round.
- Water one sees the bottom of, wet sand that dries behind the sea, thatched roofs, and trees with real twigs.
- **Bots with a flag to fetch or to bring home go on** when somebody shoots at them from afar for long, and shoot as they go. On open maps they had stood and fought instead: two or three flags taken in twelve minutes.
- A bot that thought again right at the top of a ladder no longer hangs there for the rest of the match.
- Bots that have fought from one place for a while change it instead of standing there with the rifle for the rest of the match, and come down again from heaps of rubble.
- **Haze shows at night, too**, on every map: it had stayed black, so hills and ships stood in the rain as if cut out.

## 0.27.0 — High Stakes (2026-12-29)

- **A fourth map to fight on: The Meridian Crown**, a casino on the Strip of Port Meridian. A gaming hall under a glass dome with a gallery round it, lobby, bar, pool court, hotel wing, kitchen
  and staff ways, and below it all a vault. Seven modes, three kinds of weather: *Gala Night*, *Golden Hour*, *Neon Rain*.
- **The house locks down.** After a while it grows suspicious: five shutters hang half down and one has to duck or slide under them. Then they fall, the light turns red, bells ring, and the round door of
  the vault rolls aside. A desk in the security office calls it off, or brings it on at once. Every area keeps two ways out whatever happens.
- **Three slot machines pay out** for whoever pulls them: loud enough to hide steps, and everybody hears where.
- **The chandelier** comes down on its winch and closes the view across the hall; a linen chute leads from the upper floor into the laundry.
- A piano plays in the bar until the shutters fall.
- **The small map shows the floor one is on**, on High Stakes and on Deepwater: walls, doors and stairs in place of the roof. People on other floors are drawn fainter.
- Bots duck through half-shut shutters, plan round shut ones and use desk, winch and machines.
- **In Domination bots now go for the points**, on every map: each takes on one, stays until it is theirs and then keeps an eye on it. Before, they mostly ran after the last enemy they had seen,
  and left a point half taken.
- Bots that find no way to a place no longer search for it again at every step; that could slow a whole match down.
- **Metal under a roof no longer mirrors the open sky**, on every map: cupboards in Blackwater's mess were black at night, steel close to a lamp had dark smudges.

## 0.26.0 — Deepwater (2026-12-29)

- **A third map to fight on: Halden Deep**, two drilling platforms in the black sea. Four decks, a bridge between them, and three more ways across: a duct one crouches through, a catwalk over the waves, a raft.
  Seven modes, three kinds of weather: *Flare Night*, *Calm Dawn*, *Gale*.
- **Weapon light** on every weapon, on every dark map: `L`, down on the pad held, a button on touch. Whoever shines sees, and is seen; from close by it dazzles.
- **A flare** climbs over the platforms every hundred seconds and turns the night red, with shadows that move. It can be sent up early from the control room.
- **The generator** goes out and with it every lamp; red emergency lights stay.
- **The bridge can be blown**: two keys, twelve seconds of warning, then it falls into the sea with everything on it.
- **Mist and steam** hide a hall for a while, from bots as well.
- Bots use all of it, and the duct; on Dead Freight, too, they now finish what they set out to do instead of turning round at every shot far away.
- Guards at a flag change their place instead of standing where everybody expects them.
- What lay on something that vanished no longer hangs in the air: flag, charge, gear and tags.

## 0.25.0 — Blackwater's big wave (2026-12-29)

- **Every three minutes the sea comes over the bow.** The ship's bell rings, a line warns whoever stands in the open, then a wave runs the length of the deck.
  It hurts nobody: it takes hold of whoever stands in it and washes them to the low side.
- **The ship lies over** to that side for a while: loose cargo slides across the deck and is other cover afterwards, and water stands in the hold, where one is slower and splashes.
- **The ballast pumps** in the engine control decide which side the next wave floods. Bots know the desk, too.
- **The horizon leans, the aim does not.** Sight and hit stay exactly where they were; with "steady picture" the sea rolls a third as much.
- In calm weather the wave is the wake of a passing tanker: smaller, and nothing breaks loose.
- Heard and seen by all at the same moment online, also with a slow line. Bell, breaking wave, creaking hull and sliding steel are recordings.
- On Dead Freight a bot could walk against a container for the rest of the round when the crane had just set it down beside them. They now look for a way round.

## 0.24.0 — Dead Freight works (2026-12-28)

- **Trains drive through the yard**: a bell, eight seconds, then an engine and five wagons. One can jump onto the flat wagons, ride, shoot from them and jump off again.
  Whoever stays between the rails is run over; one then looks on from beside the track.
- **The lever in the signal box** sends the next train over the other track.
- **The gantry crane** lifts a container and sets it down in the next of three gaps between the standing trains: one way closes, another opens. Two desks call it.
- All of it is announced, stands on the small map, and is heard: bell, singing rails, every axle over every joint, couplings, hoist and warning tone.
- **The same for everybody online**: whoever rides is not corrected, also with a slow line.
- Bots keep off the track when a train is due, throw the lever and call the crane.
- Whoever falls on a wagon lies on it and goes along.
- Three starting places and the hills of King of the Hill moved to where the yard is now; its light was baked anew for all four weathers.

## 0.23.0 — King of the Hill and Capture the Flag (2026-12-28)

- **King of the Hill**: one zone at a time, a point a second for the side that stands in it alone, and after a minute it moves. The next place is
  named while the old one still counts. First to 150.
- **Capture the Flag**: touch theirs, carry it on your back, bring it to your own while that is at home. Whoever falls loses it where they fall;
  a touch sends one's own back. If both sides sit on the other's flag for 45 seconds, both carriers are shown to everybody.
- **The flags are real things**: a pole with a waving cloth that bears the emblem of the side it belongs to, standing at home, on a back, or lying on the ground.
- Both on Blackwater and Dead Freight, against bots in all five difficulties and online, with keyboard, controller and touch.
- **Bots know what is wanted**: they take hills together and leave them when the next one opens; one guards the flag, the others fetch theirs, cover whoever carries it, and hunt whoever has their own.
- The line that says what to do gives way to medals and to the tip after a fall instead of lying over them.

## 0.22.0 — Search and Destroy (2026-12-28)

- **A mode in rounds, with one life each.** One side carries a charge to one of two places, the other one stops it. The round is won when the
  charge goes up or is taken apart, when nobody is left on one side, or when the time runs out. First to four rounds; after three the sides change.
- **Playable on Blackwater and Dead Freight**, against bots in all five difficulties and online, with keyboard, controller and touch.
- **The charge is a thing in the world**: on the back of whoever carries it, lying where they fell, set with a blinking lamp and a beep that
  grows quicker. Setting it takes 4 seconds on one's knees with both hands on it, taking it apart 7; the hands reach it from any side.
- **Whoever is out watches those who are not**, and changes between them. Nothing they see is known to anybody still in the round.
- **Bots play it as a side**: attackers gather out of sight and go in together, defenders watch the ways the others will come and send only
  one when there is one enemy at the other place. Over 171 rounds between equal bots the attack won 64 % on Blackwater and 53 % on Dead Freight.
- **Online, people are shared out to both sides.** Two people in one room always ended up in the same team until now.
- **All modes in view.** On a wide screen they stand two beside each other; the list had grown longer than the screen.
- Protocol version 8: client and server have to be of the same version.

## 0.21.1 — A match without a hitch (2026-12-28)

- **A broken line is said at once and mended by itself.** Until now a line that only fell silent (a tunnel, another net) left one standing in a
  frozen match. The game notices within three seconds, says so, and brings the same player back into the same match; after 25 seconds without
  an answer it ends the match, keeps what was earned, and leads to the menu, from where a match against bots starts right away.
- **Coming back works every time.** The server refused some players their own seat after a short break.
- **"Removed for inactivity" no longer appears for a line that broke**, which would have cost what was earned.
- **No error without a way out.** If a picture or a match cannot be made, the game says so, keeps the kills and experience so far, and starts again by itself.
- **Things appear when the graphics card has finished with them.** Furniture and other things with pictures of their own had their shaders built
  the first time they were seen or blown to pieces, a small stop each time. That now happens beside the game, before they are put on the map.

## 0.21.0 — Night is night (2026-12-28)

- **Night is dark.** Blackwater in the storm is nearly black now: what one sees is what a lamp, a muzzle, a fire, lightning or the moon behind the clouds lights.
- **Two new nights**: Blackwater under a clear sky, with northern lights, and Dead Freight, where the floodlights on their masts throw warm pools on the tracks
  and the town behind the fence is a few lit windows.
- **A real sky**: a moon with its seas, stars of every size, the Milky Way, now and then a falling star. In a storm they show in the gaps of the clouds.
- **Bots see badly in the dark**, by the same lamps as the picture: beyond 24 m only who stands in light, or who fires. Whoever stays in the dark is harder to find.
- **Night vision turns itself up at night**, and thermal shows people against the cold. Both are now worth their price.
- Beams of floodlights have no hard outline any more.
- **Fixed: bots got stuck in two places** and stayed there for up to a minute and a half: past the ladder of a mast in Dead Freight, and on the deck above
  their way in Blackwater. Whoever does not get on by a metre in 2.5 seconds now looks for another way, wherever it is.
- NIGHT WATCH is worked out on paper (horde, perks, story and radio, rounds, torch). Nothing of it can be played yet.

## 0.20.0 — What one walks on, what lies behind walls, and sights that see more (2026-12-28)

- **One hears what one walks on.** Recorded steps on fifteen grounds, from grating and wood to snow and puddles; wet ground sounds wet, and landing
  sounds like landing.
- **Every place has a sound of its own**: wind, rain on steel, water at the hull, machines, inside another one than outside, and now and then
  something far off: a gull, a hull that creaks, thunder that comes after the lightning by as much as it is away.
- **Sound comes the way sound comes.** Thin walls let more through than thick ones, what is round a corner is heard from the corner, distance takes
  the high notes, and the rooms at both ends answer.
- **Four new sights.** `Latch 1-3x`: a holographic sight with a glass on a hinge. `Ridge 4x + Reflex`: a dot on the roof of a scope. `Owl`: night
  vision, green or white. `Ember`: thermal, warm in white or in black. The last two are bought with credits earned by playing, once per weapon.
- **What stands in the glass can be chosen**: form of the mark, brightness, and how the special pictures look.
- **Fixed: people in a magnifying glass were thin.** Since 0.19.0 the picture behind every magnifying sight was pressed together from the sides, on a phone
  by more than half. It now has the right shape on every screen. Where a shot goes was right all along.
- Settings: "Steps" and "Surroundings" have a volume of their own.
- A catalog lists every recording with its source and licence (AUDIO_ASSET_CATALOG.md).

## 0.19.0 — The others, what one hits, real shots and real glass (2026-12-27)

- **Others move like people.** Their steps keep pace with the ground in every direction, their feet point where the body goes, and hands work before
  the chest. Climbing, ladder, zipline, sprint, plate, bandage and grenades look the same online, in the same moment.
- **They are heard when it is seen**: steps, hands on edges, cloth and gear sound where they are.
- **Online, what is under the sights is what gets hit.** Before, a line with a little jitter let almost every shot at somebody running go astray.
- **Bots fight like people.** They load and bandage behind cover and look out again, one holds the enemy in place while others go round, they stay
  with their mates, do not shoot through them, and lose somebody who turns on their heel for a moment. Five natures act differently at the same skill.
- **Every weapon sounds like one.** The shots are recordings of real weapons: hard and dry beside one, the crack first and then the roll of the
  land from far away, dull behind a suppressor. No shot sounds like the one before it. Magazines, bolts, slides, the pump, shells and the empty
  chamber are recordings, too, and every weapon has its own.
- **Only the glass magnifies.** Behind a scope the world around it stays where it is; only the picture inside comes closer. The black screen with
  the painted scope is gone, and one sees the weapon and the room beside the glass.
- **Eight new sights**: an enclosed reflex, a light 2x, a fixed 4x, 1-4x, 1-6x and 1-8x for rifles, 4-12x for the marksman rifle, 6-18x for the
  sniper. The scopes that turn do so by steps (`B`) or smoothly with the wheel, the d-pad or a finger on the button; each weapon keeps its setting.
- Changed: the Ranger 3x now magnifies three times (it was about 1.7 before). The LR-50 starts at 4x and goes up to 12x.
- **Metal and concrete stop more than wood**, and a sniper or marksman round goes on through one body.

## 0.18.0 — One's own body, steady on the phone (2026-12-26)

- **Climbing with one's hands.** Whoever goes up a wall sees both hands take the edge, the body follow and the weapon come back up. Over something low
  one hand is enough, the other keeps the weapon. Up a ladder it goes rung by rung, hand over hand, and over its top.
- **The zipline has a trolley**: one hangs on its bar, it runs along the rope on its wheels and rolls back when it is free.
- **Lying down and getting up**: a hand goes to the ground, the body comes down on its elbows, and the head follows in one movement. Crawling is
  done pull by pull, sliding leans the body over and shakes the weapon the less the slower it gets.
- **The other weapon** is put away and the new one taken from where it is carried. A light weapon is away sooner than a heavy one.
- **Looking at one's weapon** (`I`) turns its left side to the light, then its right one.
- **Sprinting costs more effort**: the body leans into it, the weapon swings with the steps, and at the end both come to rest instead of standing still at once.
- **It is heard, too**: 27 new recordings of hands on edges and rungs, cloth, knees, straps, weapons put away and drawn, and the wheels on the rope.
- Changed: one climbs ladders a little slower (2.6 m/s), and nobody shoots from a ladder.
- **Phones: no more black flashes.** The picture changes its sharpness only in the moment a new one is drawn, and settles instead of swinging.
- **Phones are held sideways**, whichever way round. Held upright they show one card; turning back goes on where one was, nothing starts again. A match
  against bots stands still meanwhile.
- **Loading tells the truth**: the last step went from 20 seconds to under one, and the bar names what is still missing.
- **A bad line is waited out**: each file is asked for up to four times with pauses, and time without network or in the background does not count.
- **Sprinting with SMG, pistol and sniper** keeps the middle of the picture free.
- The tabs of the result page are big enough for a thumb on every phone.
- Fixed: held upright, a phone showed smeared upper arms.
- Fixed: a shot in the very picture of a hard landing went up to 0.3° beside the sights; now it goes where they point, at every frame rate.
- Fixed: the rope of the zipline hung up to 60 cm below the line one rides along.
- Fixed: a jump sounded of metal on every ground.
- Fixed: after coming back to life one first saw the weapon of the last life being put away.

## 0.17.0 — Things in the hands (2026-12-25)

- **The armour plate goes into the vest.** The left hand opens the pocket of the plate carrier, the right one brings the plate from the belt, sets it
  to the pocket, pushes it down, and the flap is patted shut.
- **A bandage is wound round the arm.** The hand takes the roll from the belt and leads it round the forearm; the cloth grows with every turn, the roll
  gets thinner, the end is torn and pressed down. It lies on the sleeve or skin of the person you play.
- **Every medicine has a movement of its own.** The first-aid kit is unzipped and its injector set to the forearm. The medical case is laid down and opened,
  a compress put on the wound and bandaged over it. The can is cracked open and drunk, pills are shaken out of their bottle.
- **Grenades are armed and thrown with the whole arm**: the left hand pulls the ring, the lever flies off, and the hand lets go when the arm is stretched.
- **New models** for all of it, with real sizes, wear and labels: three grenades, can, pills, bandage, first-aid kit, medical case, plate and vest. The pouch
  of a fallen player shows what is inside. The pictures in the display are taken from the same models.
- **What counts is what the hands do.** Health and armour come in the very picture in which the hands are done. Break it off to shoot, and the thing goes
  back or falls, nothing is used up, and the weapon is there at once.
- Seventeen new families of recorded sounds: ring, lever, zip, cloth, cap, tablets, can, gulp, latches, velcro, plate and more.
- **The blow with the weapon** has its jolt and its sound in the moment it lands.
- A grenade asked for while the hands are still busy comes as soon as they are free.
- Fixed: the line one aims a grenade with was up to 12 cm off its real way. It is the same way now, corner for corner.
- Fixed: grenades in flight jerked at more than 60 pictures a second.
- Fixed: online, after a long break in the connection, the times of things in use and of the blow were off.
- Fixed: the credits did not name all sound packs in use.

## 0.16.0 — Six ways to load (2026-12-25)

- **Every weapon is loaded in its own way.** The hand leaves the weapon, takes the magazine, puts it into the pouch, brings a new one from the
  belt, sets it to the well and drives it home. The fingers hold what they hold all the way, and no hand goes through the weapon.
  With an empty weapon the empty magazine falls and something of its own follows: a slap on the bolt catch of the KV-7, the handle of the VX-9 and
  of the SR-3, the slide of the P9, the bolt of the LR-50.
- **The shotgun is loaded shell by shell**, each one seen in the fingers, the first of an empty one through the port. After every shot the hand works
  the pump, and the bolt of the LR-50, and the case flies when it is open.
- **What counts is what the hands do.** The rounds are in when the magazine is in. Whoever is interrupted carries on where it was left, and it goes
  on by itself when the hands are free again. Without a magazine nobody fires.
- **What falls lies there**: empty magazines, shells one lets go of, cases. They bounce, roll and stay for a while, also those of others.
- Others are seen to load the same way, with the magazine in their hand.
- A sound for every step: out, in, bolt back, bolt home, shells one by one, and the metal on the ground.
- A tap is enough to get a shot out of a shotgun that is being loaded; the finger left on the trigger after the last round no longer stops the loading.
- Fixed: after the last shot of the LR-50 the pump of the shotgun stayed twisted when one changed to it.
- Fixed: a pull of the trigger just before the end of loading was lost. Up to 0.15 s too early is remembered now, as everywhere else.
- Fixed: the sights came back to the eye one picture late after loading.
- Fixed: rounds picked up while the magazine was out could cost some.
- Fixed: cases fell through walls and vanished after a second and a half.

## 0.15.0 — Hands (2026-12-25)

- **Real hands.** What you see of yourself is no longer blocks: scanned hands with fingers, nails, knuckles and creases, forearms, and gloves
  and sleeves with folds and seams. They belong to the person you play. All 27 differ: field jackets in the colours of their side, snow
  camouflage, bomber jackets, checked shirts, knitwear, bare forearms, leather gloves, field gloves with a knuckle guard, gloves without
  finger tips, bare hands.
- **They hold what they hold.** Every finger lies on the weapon: round the grip, along the handguard, round the vertical and the angled
  grip, on every magazine, on shells, grenades, bandages, cans, pills, plates and first-aid kits. The trigger finger rests along the receiver
  and goes to the trigger when you aim or fire. Tests look at every person, weapon and movement: no finger in the metal, none in
  the air, and no wrist bent further than a wrist bends while you hold, aim, sprint or reload.
- **Arms with shoulder, elbow and wrist.** Sleeve and forearm follow the hand, the elbow swings along, the forearm turns with the wrist.
- **A new blow with the weapon.** A long one draws back and drives the butt forward with both hands on it, a pistol strikes from above.
- Online the server says which side you are on before the map loads, so the right sleeves are there from the first picture.
- Six models of the library whose authors do not want them used with AI ("NoAI" on Sketchfab) are out; others stand in the same places. The
  asset tool refuses such models from now on.
- The nineteen burnt-out cars on the island are two new models with a real body instead of stacked boxes.
- Fixed: while bandaging, drinking and swallowing pills the hands floated beside the thing in them.

## 0.14.0 — Out of breath, under fire, in the cold (2026-12-24)

- **The body counts.** Who sprints for long is out of breath; who is shot at, hit or stands close to a blast is shaken; who stays in
  the cold for minutes gets stiff hands. Each has its own cause and its own pace, and all three do the same small thing: the aimed sights
  wander a little more. Nobody runs slower or hits less hard. A few seconds of rest, quiet, a warm room, an energy drink or
  painkillers put it right. Opponents are subject to the same.
- **One hears and sees it.** Breath in the rhythm of the sights, the heart under heavy fire, breath in the cold air, also of others
  nearby, and three small signs above the health bar.
- **Every place has a temperature.** Weather, wind, rain, a roof over one's head and a warm room decide how cold it gets.
- **Under heavy fire a magazine can miss its well**: seldom, never with calm hands, never twice within 40 seconds. It costs half a second; one
  sees it, hears it, the ring turns orange. Another press of the reload button drives it home sooner, on a phone the button
  lights up. The weapon is always loaded in the end. Settings → Gameplay → "Reload fumbles" switches it off against bots, a server has its own word.
- **A new reload.** The weapon comes up in front of the chest and turns its well to the hand, so that one sees the magazine leave and
  arrive. With the aim button held one looks past it, and the sights return when it is loaded.
- Fixed: loading while aiming filled the picture with the back of the weapon.
- Fixed: a shotgun whose loading was cut short fired before it was back up.
- Fixed: reload sounds ran by the clock and not by the hands; an interrupted reload went on clicking.
- Fixed: after a match with very many rewards a slow device took longer than ten seconds to show them all.

## 0.13.0 — Weight in the hands (2026-12-24)

- **Every weapon has a weight.** Mass, length, balance and stock decide how it follows a turn, how it swings when one starts, stops,
  jumps or lands, and how it answers a step. A pistol snaps round, the KV-7 follows, the LR-50 with its 9.4 kg swings after. What one
  mounts counts in: a suppressor pulls the muzzle down, a short barrel makes the weapon quicker. The armoury shows weight and reload time.
- **Every shot goes where the sights on the screen point**, whatever hands, head and body are doing, first person or over the
  shoulder, at 30, 60 or 120 pictures a second. Checked in the running game, shot by shot (`npm run test:handling`).
- **Breath.** The sights rise and sink with it. Behind a magnifying sight one can hold it for 4.5 seconds: Shift, L3, on a phone by standing
  still. A line under the reticle shows the air that is left.
- **Recoil with a character of its own.** KV-7 and VX-9 climb and wander the same way in every burst, so one can learn them. What has been
  pulled down is not taken back twice.
- **Telescopes on a phone**: hold the fire button to look through the telescope and aim, let go to shoot. A short tap shoots as soon
  as the picture is there. Settings → Controls → "Scoped rifles" brings the old way back.
- The weapon gives way in front of a wall instead of reaching into it.
- Fixed: every aimed shot went to the middle of the picture instead of to where the sights stood.
- Fixed: the lit mark of red dot, holo and 3x was painted in the middle of the picture even while the weapon pointed beside it.
- Fixed: the rate of fire depended on rounding. The KV-7 now always fires 720 rounds a minute, the VX-9 900; until now it was sometimes 600
  and 720.
- Fixed: shots while crouching down or standing up went up to 0.43° too high or low.
- Fixed: a click a moment too early, during the end of a sprint or while the weapon came up, was lost. It is remembered for 0.15 s.
- Fixed: very fast mouse movements were thrown away as faulty.
- Fixed: a controller stick pushed to 33° turned the view along 19°. The curve now changes the speed, never the direction.
- Fixed: over the shoulder, close beside a wall, shots went a little beside the crosshair.
- Fixed: on a phone the shot of a telescope rifle fell before the picture in the telescope was there.
- Fixed: in the armoury on a phone the name "Optic" slid under the bar at the top.

## 0.12.0 — Twenty-seven people (2026-12-24)

- **The figures are people now.** Each of the nine sides has three, with a face, a name, a job and clothes of their own: the
  detective in shirt sleeves under a police vest, the bosun in rubber boots, the customs inspector with a yellow tie, the ranger
  in winter print. The one dressed doll in nine colours is gone. Bodies and faces come from photographed real people (Microsoft
  Rocketbox, MIT); every real flag, badge, name and brand on them was taken off, ours are sewn on.
- **They move as people do.** Standing, walking, running and kneeling are recorded movements, one set for women and one for men,
  matched to the speed over the ground.
- **They hold their weapons like shooters.** Left foot ahead, stock at the shoulder, cheek on it, both hands closed round the
  true shape of each of the six weapons, the index finger beside the trigger. Who turns on the spot takes small steps.
- **Where you see a head is where you hit it.** Whoever aims or looks down from a deck puts the hips back instead of the head
  forward, so the visible head stays inside the zone that counts as a head shot, up to 34° up or down. With the old figures it could
  be a foot beside it.
- **Faces**: eyes that look at something and blink; portraits in the menu, and on the death card of whoever it was.
- **Menu, Operators**: choose one of three people per side, each with portrait, name, job and a line of their own.
- **They stand on the ground.** Shade under feet, knees and bodies on every device; where the graphics allow a sun's shadow the
  player's own body throws one as well.
- The icons for standing, crouching, lying, jumping, sprinting and sliding show a real person of the game.
- Lighter from afar: at a distance a person is one mesh with under a third of the triangles.
- "Both teams" is a step of its own on the loading card; nobody appears in the middle of a match half dressed.

## 0.11.0 — The armoury (2026-12-24)

- **All six weapons are new**, each designed for its fictional maker and made by our own generator: KV-7, VX-9, M-12, SR-3, LR-50
  and P9. 9,000 to 27,600 triangles instead of a few hundred boxes, with bevelled and worn edges, moving triggers, bolts,
  magazines, screws, serrations, chequering, engraved names and numbers, and pictures of 2,048 pixels baked from the full model.
  The rifle that came from a free model of another maker is no longer in the game.
- **Everything one mounts can be seen.** Long and short barrels are longer and shorter, with a gas block, handguard and front
  sight that fit; vertical grip, angled grip and laser are models of their own.
- **The shop shows your own weapon.** It lies on the counter with everything that is mounted on it, in the camo one looks at; it can be
  turned and looked at from close by before anything is paid.
- **Sharper from close by, lighter from afar**: the weapon in the hands gets its finer pictures when it is taken up (2,048 pixels on
  a PC, 1,024 on a phone); what somebody carries at a distance is one mesh with a tenth of the triangles.
- The view through every sight with every attachment was measured anew for the new models: nothing stands in front of it.
- Pictures of the weapons in HUD, menu and results are traced anew from the new models.
- Fixed: a weapon was shown without any paint for a moment when another camo was chosen.
- Fixed: at one start point on Blackwater a table stood 11 cm in front of the player, seven more start points looked at something
  low within three metres. Everybody can now walk straight ahead from where a match begins; a unit test walks every start point
  of every map.

## 0.10.1 — A third less to load (2026-12-24)

- **The program itself is a third smaller**: 1.06 MB packed instead of 1.62 MB, so the first start shows something sooner, most of
  all on a phone. Nothing is missing:
  - the 36,750 placed pieces of Meridian Island (furniture, crates, plants) are a file of their own now, fetched when the island is
    opened and kept by the installed app. Until now everybody loaded them with the program, also for an arena;
  - of the engine's model loader only the ten extensions our models use are inside. A unit test reads every model we ship and fails
    as soon as one needs more.
- Tools that work with the island (light, paths, plan pictures, flow audit) read the same file.

## 0.10.0 — The hall (2026-12-24)

- **The main menu is a place.** A dark logistics hall with steel roof, crane, racks, lockers, a work bench, a truck, evening
  light in the windows and dust under the lamps. The camera hangs under the roof; the logo is bolted to the crane, and six
  signs hang from its load beam: Play, Operators, Weapons, Shop, Profile, Settings. Nothing else is on the first screen.
- **No cuts.** The camera travels through the hall to each of the six places and back, in 1.2 to 3 seconds, and changes its mind
  on the way without a jolt. The hall is loaded once.
- **Every category has its own place.** Play: planning table and big screen show the chosen map. Operators: the ready platform,
  with four stances, turning and coming closer up to the face. Weapons: the work bench, where the real weapon hangs in the light
  with its attachments; pointing at a part tries it on. Shop: the high racks. Profile: the lockers. Settings: the control room
  above the hall.
- **Camos can be seen now.** They lie on all six weapons, on the bench, in the hands and on the player's own figure. Before,
  three of the six weapons showed nothing of them. All ten patterns are drawn anew.
- **What cannot be played is not offered.** The modes stand in groups; Battle Royale is announced as being built and cannot be
  chosen. Charms, which nothing draws yet, are out of the shop; what was bought is kept.
- **Mouse, keyboard, controller and finger** reach everything. Layouts for wide screens, phones held sideways and upright, tablets.
  Reduced motion turns journeys into a short way through the dark.
- Everything in the hall is public domain (CC0) or our own: 106 sources, listed in the credits. Models from mint.gg are
  AI-generated and labelled so.
- Faster back into the next match: a computer keeps hall and map; a phone gives the hall back before a match and loads it again
  behind a card.
- New tests: `npm run test:menu`, `tests/unit/journey.test.ts`, `tests/unit/camos.test.ts`.

## 0.9.5 — What a match brought (2026-12-23)

- **No reward is out of sight any more.** After a match every reward gets its own line, in order: points, medals,
  challenges, credits, levels, weapon mastery, attachments, weapons, camos, reputation. The list follows the newest line,
  can be scrolled at any time, says how much more there is above and below, and "Show all" ends the waiting.
  Before, long lists were cut off at the edge while their sounds went on.
- **New results screen** with the player (after a victory with the two best of the squad), what was good, pages for match, scoreboard, weapons and
  challenges, what is within reach next, and "Equip" right at what is new. For desktop, ultra-wide, tablet and phones both ways,
  with mouse, finger, keyboard and controller.
- **Victory and defeat have a moment of their own**, with their own light, colour and music. Skippable.
- **The sums are right.** Every line says what it alone adds. Fixed: medals without the mode's multiplier, credits counted
  twice in the display, points from training that were never saved, places two and three without teams called a
  defeat, bonuses that changed the ranking after the end, points of the end given to the weapon in the hand, hits
  counted twice online.
- **Nothing is lost or booked twice.** A match is booked the moment it is decided. A page that goes away, a line
  that breaks at the end or a server that ends the match early keep what was earned.
- "Play again" starts the same match at once; online it joins the next one on the same server. Under Career the last ten
  matches can be read again with everything they brought.
- Figures of players hold their weapons properly: the fingers close around grip and handguard.
- New: a picture for every attachment, medal "Second Wind", numbers with separators, "End training" in the pause menu.
- New test: `npm run test:results`.

## 0.9.4 — The island fits into a phone (2026-12-23)

- **Meridian Island needs about a third less memory in the page and less than half on the graphics card.** Phones
  close a page that takes too much; that is the likely reason why the island crashed or never finished loading.
  Measured as a phone: worst moment 1,494 -> about 1,000 MB, while playing 1,090 -> about 700 MB, textures
  777 -> 230 MB. Pictures are squeezed for the graphics card while loading, walls, terrain and furniture share
  large buffers, second copies are gone, and what can be worked out beforehand comes as a file. Looks the same;
  lettering on containers is clearer.
- **New loading screen:** plan and briefing of the map, real progress, "Cancel" at any moment (button, Escape).
- **Trouble is said in plain words.** Files are asked for three times. If the connection breaks, there is a message with
  "Try again" and "Back to menu" instead of a grey world. After a crash the game says at which step it happened
  and offers lighter graphics or a small map. If the browser takes the graphics away (often after switching
  apps on an iPhone), the game starts again by itself and keeps the match's score.
- **Leak closed:** every change of map left copies of road, uniform and weapon textures behind.
- **The horizon no longer stays tilted.** After an explosion next to a player who looked up or down, turning on the
  spot showed the world up to 51 degrees askew until the next step, and for the rest of the match with
  "Reduced" camera motion.
- Menu on an upright phone is no longer cut off at the right; the island's picture fills its frame.
- New tests: `npm run test:loading`, `npm run test:pictures`, unit tests for squeezed pictures, prepared
  ways and map pictures.

## 0.9.3 — The whole display (2026-12-23)

- **No dark bar at the bottom of the installed iPhone app.** iOS lays an app started from the home screen in
  landscape out one status bar (54 to 62 px) too short. Picture, HUD, touch buttons and menus now take their size
  from one measured place (`core/viewport.ts`), which gives the full height in exactly this case and changes
  nothing in a browser, on Android, on an iPad window or on a computer. Turning the device, the keyboard and
  coming back to the app are followed.
- New browser test with an emulated iPhone app (`npm run test:viewport`), new unit test for the sizes.
- `tools/look/memory.mjs`: memory of a map (page, graphics card, by kind) from the menu to the match and back.

## 0.9.2 — A clear view through every sight (2026-12-23)

- **Aiming works with every weapon and every attachment.** Behind a red dot the folded iron sight stood in the
  way, muzzle devices and the rear of some weapons covered the target, and the sights slid apart while turning.
  All sights, optics and muzzle devices are new models (`blender/generators/kit.py`), the eye sits at the right
  distance for each of them on every screen format, and nothing of the weapon can appear inside a window.
- Lit marks lie on the line of fire like in a real collimated sight, instead of being painted on the glass.
  Their colour can be chosen: red, green, amber or cyan (Settings → HUD).
- Iron sights: ring and post for KV-7, VX-9 and SR-3, ghost ring for the M-12, notch with three dots for the P9.
- The Ranger 3x is a scope with a real tube and view; the sniper scope shows a larger circle and has ranging marks.
- Extended and quick magazines lengthen the weapon's own magazine instead of hanging loose below it.
- Other players carry the sights and muzzle devices they have mounted; weapon icons show the new sights; long
  weapons fit into the gunsmith's picture.
- New test over all combinations in three screen formats and three fields of view.

## 0.9.1 — A harbour behind the fence, half the drawing work (2026-12-23)

- Dead Freight stands in a harbour now: six container cranes, 17 halls with loading docks and offices,
  a road with kerb and markings, and a city of 19 buildings with lit windows (own Blender models,
  `blender/generators/backdrop.py`) instead of plain grey boxes. The light of the map was baked again.
- **About half the draw calls on every map.** The hidden models everything is copied from were sent to
  the graphics card whenever the middle of a map was in view, and long rows of walls counted as visible
  behind one's back. Measured at the same places: Dead Freight 500 -> 260, the island's city 680 -> 340,
  an office there 850 -> 490, with identical pictures. This helps phones and laptops most.
- Northstar's uniforms were nearly white and glowed in dark halls, which made that side an easier target.
  They are grey now.

## 0.9.0 — A world that breaks, new light and materials, new HUD (2026-12-23)

### Destruction, on every map
- One system in game-core for everything a map consists of: walls, floors, windows, railings, posts,
  furniture, crates, vehicles, trees, ropes and ziplines. 19 materials with density, hardness, strength,
  thickness, toughness, armour, elasticity, span and bearing capacity; 8 kinds of explosion. No list of
  breakable things and no code per map. See [DESTRUCTION.md](DESTRUCTION.md).
- Glass, thin boards, ropes and wire give way to small arms and the knife; sheet metal, doors and
  vehicles need many hits or an explosion; brick, concrete and steel only answer to heavy explosives.
- Breaking looks like the material: shards, splinters, torn sheet, crumbling masonry with the wall's
  thickness and bricks showing, loose rope ends, felled trees, burnt-out vehicles, chains of barrels.
  What loses its support falls. Heaps of debris stay, are solid and low enough to climb.
- Bullet marks, dust, splinters, sparks and ricochets per material, on a picture atlas of their own.
- The server decides, clients apply the same events. Who joins later sees the same ruins. Protocol 3.
- Bots know at once which way has opened or closed.
- Kills by fuel drums, gas cylinders, tanks, vehicles and falling debris count for whoever set them off,
  and have their own name, icon and tip. Two new medals: Fire Hazard and House Down.

### Light, sky and materials
- Every map and weather has its own photographed sky and light baked for that map: light through
  windows, colour thrown by walls, dark corners, lamps with a real reach. See
  [LIGHT_AND_MATERIALS.md](LIGHT_AND_MATERIALS.md).
- New surfaces from photo scans (CC0) with a wear layer: chipped edges, rust runs, grime at the foot of
  walls, wet ground in rain. Container walls are real corrugated sheet with their own lettering, stairs
  have treads and yellow edges, brick has joints.
- Rooms have lamps with a housing where light comes from. Crew quarters, stores and offices were lit and
  furnished from the asset library; decks, yard and quay got plant, cables, signs, stock and vehicles.
- Fog, haze, rain that stops under a roof, bloom and exposure belong to the weather.

### Sound of the world
- 169 recorded sounds in 50 kinds (CC0, sources in `apps/game-client/public/audio/world/SOURCE.md`):
  hits, breakage, landings, explosions near and far, fire. Weapons, steps and music are still synthesized.

### Online
- A player enters the match when the map is loaded, not while the device still builds it. A slow device
  is no longer thrown out for not answering during those seconds.
- A broken connection is mended by itself within 20 seconds: same player, same place, and what broke
  meanwhile is broken.

### Smooth from the first second
- All shaders are ready and the first place is furnished when the briefing card goes. Before, the first
  explosion could stop the picture for half a second, and furniture popped up after the start.
- Going indoors or outdoors no longer costs frames: while the eye adapts, the script's share of a frame
  is down to about a quarter. Phones count only the lights their profile allows, and about a tenth
  fewer shaders are built at all.
- Models come apart two to five times faster.

### Fixed
- Models: 46 from the library and 65 of 294 parts of our own were inside out; relief of walls inverted.
- The sea rose through the floor of the cargo hold in a storm. Rain fell inside the crew quarters.
- Black ceilings below steel decks, black rectangles under tables, black office carpet, light seams
  between wall parts and above doors, a fence that vanished at a distance, a leftover model copy in the
  corner of the picture, white glowing operators, lamps without a mount.
- Centre lines were missing on all island roads, railway sleepers lay lengthwise.
- Vehicles: the area that takes damage lay across the body.
- Death screen: a fall showed the name of the weapon in the hand, one's own grenade showed oneself as
  the killer.

### New combat HUD, touch controls and menu
- One interface for the whole game (see [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) and `documentation/hud/`):
  new typeface, cut-corner frames, the slash of the wordmark, orange only for what is selected.
- Redesigned: score, minimap, compass, kill feed, health and armour, ammunition, weapon cards,
  grenades and medicine, interaction prompts, hit markers (hit, headshot, armour, kill), damage
  arcs, kill confirmation, medals, objective messages, healing and reload progress, scoreboard, full
  map, death screen, results, pause, settings, layout editor, loading card and all menu pages.
- 26 icons traced from the game's own 3D models: every weapon, grenade, medicine and stance.
- Two independent fire buttons on touch, each with its own place, size, opacity, look speed and mode.
  Presets for 2 thumbs, 3 fingers, 4 finger claw and 5 fingers. See [CONTROLS.md](CONTROLS.md).
- Keyboard and controller get their own HUD with matching prompts; touch controls never show there.
- Settings → HUD: size, crosshair colour, minimap (size, opacity, range, rotation), compass, hit
  marker, its sound, damage direction strength.

### Gear you can see and hear
- Grenades, medicine and plates are modelled, held in the hand in first and third person, and
  animated. Aiming arc, explosions, smoke clouds, flash, dirt and debris by surface, scorch marks.
- New particle system with CC0 sprites by Kenney; fallen players leave a pouch.
- Fixed: two pairs of touch buttons overlapped on 640 × 360 screens; markers no longer cover buttons.

### Gear: grenades, medicine, armour plates, pouches (game-core)
- `packages/game-core/src/gear.ts`: frag (cooked while held), smoke (blocks what bots see) and
  flashbang; bandage, first-aid kit, medical kit, energy drink and painkillers; armour plates that
  take 40 % of body damage; three kits; a pouch where a player falls. All numbers are in tables.
- Bots throw frags and flashes at a last known position, cover a retreat with smoke, patch
  themselves up, run from grenades and are blinded by flashes.
- Online: the server decides about projectiles, health and pouches, the client predicts its own
  counts and timers. Protocol version 2.
- Fixed: the server dropped the inputs for prone and melee, so neither worked online.
- Fixed: a tap that lasted a single frame could be lost on screens faster than 60 Hz.

### Level flow, finished
- [MAP_FLOW_AUDIT.md](MAP_FLOW_AUDIT.md): the 11 points per map with before/now numbers and diagrams.
- Bots walk the island's terrain, roads and shallow water; 17 island routes from the road network;
  dam road and Highway 1 bridge repaired.
- The island's navigation grid is built in a worker. Building it on first use froze the start of an
  island match for about 7 seconds.
- Third person keeps its crosshair while aiming (it disappeared, so aiming over the shoulder was blind).
- Tests: third-person pass on a phone viewport, nav hand-over test, camera test counts simulated time.

### Meridian Island: furnished interiors and yards
- 1,614 external models (CC0 and CC BY, each with licence, author, hash and load test in
  [ASSET_REGISTRY.md](ASSET_REGISTRY.md)); 1,609 of them stand on the island at about 36,700 places:
  29,100 pieces in 1,409 rooms, the rest on the apron, quay, railway, streets, camps and in nature.
- `tools/world/furnish.ts` plans them: a recipe per kind of room, furniture against walls and never
  before doors and windows, every solid piece checked against doorways, stairs and loot for players
  and for the bots' grid. Collision comes from the models' own boxes.
- Rooms got plaster in a colour per building and use, eight floor finishes, door frames, lined window
  reveals and white ceilings.
- `engine/libraryRenderer.ts` streams the models around the camera: groups per room and size class,
  one draw call per distant group, light meshes, textures shrunk to what a profile can show, unused
  models freed, soft contact shadows under furniture.
- Shadow map: only what is inside the lit square is drawn (in a city flat 1,203 → 746 draw calls,
  before the furniture it was 993).
- Ragdolls and loose props: Havok's world is built in 32 m cells around the camera, now with the
  terrain. One body for the whole island did not finish building any more with the furniture in it.
- Removed: a transport aircraft whose skin carried another author's name and a real squadron badge;
  lettering of a real army on a helicopter is painted over.

## 0.8.0 — Level flow, camera, weapon feel, branding (2026-12-19)

### Camera (the "tilted horizon" screenshots)
- New `game/cameraMotion.ts`: head bob on the footfalls (the local footstep sounds now play on
  the same footfalls), landing dip scaled by the impact speed, stair steps eased in instead of
  snapping, follow-through on starts and stops, a small lean while strafing and sliding.
- Horizon rule: roll comes only from deliberate, short-lived motion, every source springs back
  to zero, and the total is clamped to 2.6°. Terrain, ledges and stairs never tilt the view;
  third person never rolls. Measured on Meridian Island with the strongest preset: ≤ 0.53°
  while strafing across a 40° slope, 0.000° after stopping (`npm run test:camera`, 16/16).
- Code review found no source of a permanent roll; the camera could only roll ±3.4° while
  sliding. The tilted look in the screenshots most likely comes from sloped terrain silhouettes;
  the test above now guards the camera itself.
- **Comfort settings** (Settings → Accessibility): presets Realistic / Balanced (default) /
  Reduced motion, plus head bob, movement sway, landing, camera inertia, weapon sway and camera
  shake as single sliders. Old "Reduce motion" and "Camera shake" settings are carried over.
- Fix: the landing speed was lost when several simulation ticks ran in one frame (landing
  sound, weapon dip and camera dip then did nothing). The move event now carries it.

### Weapons
- **Muzzle flash redesign** (`engine/muzzleFx.ts`): a small core in front of the muzzle plus
  flame jets along the barrel, per class (pistol → shotgun) and per muzzle device (suppressor
  almost none, flash hider shorter, compensator wider). Aiming shrinks the core to 30 %: the
  pistol flash covered about 20° of the view in the owner's screenshot, now 1.6° (test).
- Gun smoke per shot and barrel smoke wisps after long strings of fire (pooled, capped by the
  quality profile); other players' flashes sized by class.
- Weapon weight: heavier classes sway further and settle slower; the weapon bobs on the same
  footfalls as the camera.
- Pistol: held out at arm's length when aiming (0.36 m instead of 0.20 m) and a notched rear
  sight with a front dot, so the front post sits in the notch instead of behind a solid block.

### Tracers, UI state, branding
- Tracers no longer stay in the world forever (the tail never reached the impact point): new
  lifecycle with lifetime, fade, per-class look and a cap; test fires hundreds of shots and
  counts the live render objects back to zero.
- UI state manager: the scoreboard hides and releases every touch control and blocks firing
  and moving; death, pause, map and match end have their own rules.
- Official icon and banner from the owner's images in every size (PWA, iOS, favicon, banners,
  wordmark), used on the boot screen, menu and loading screen; design tokens in
  `documentation/DESIGN_SYSTEM.md`.

### Level flow
- Walkability audit (`tools/map-flow/audit.ts`): simulated players walk every route, stair,
  ladder and spawn with the real movement code. Blackwater 59 errors → 0, Dead Freight 0/0,
  Meridian Island stairs 125/125 and ladders 92/92 walkable.
- Movement fixes (teleports at stair tops, corner sliding, ladder release), nav and bot fixes.

## 0.7.0 — Controls for every device: Aim-on-Fire, prone, melee, layout editor (2026-12-19)

### Touch
- **Smart Aim-on-Fire** (on by default on touch): pressing fire raises the sights while the
  shots go out; letting go returns to the hip, keeps the sights up, or restores the previous
  state (setting). Sights raised by hand stay up. Scoped sniper rifles wait up to 0.45 s for the
  scope before the first shot. It never moves the view or locks onto anyone.
- New buttons: **prone**, **melee**, **inspect**, **view** (first/third person where allowed),
  **USE** (appears only at ziplines and ladders), weapon **pills** with name, fire mode and
  ammo (tap to switch); optional left fire button, swap and sprint toggle.
- Move stick: floating or fixed, size, dead zone, sensitivity; push past the ring to sprint,
  further up to lock sprint (lock icon).
- **Layout editor v2**: five named layouts, presets for 2 / 3 / 4 / 5 fingers, drag, corner
  resize, opacity, hide, spacing, reset one / reset all, safe area drawn on screen, overlap
  warnings, test mode that shows every finger, Save / Cancel. The editor's panels move away
  from the control being edited.
- Five fingers at once; pinch and page gestures blocked while playing; reload and melee
  cooldown rings; press animation (off with reduced motion); optional button vibration.
- The corner ammo readout makes way for the weapon pills on touch.

### Desktop, laptop, controller
- Input profiles: touchscreen, keyboard & mouse, **laptop touchpad** (fire on E, aim on X,
  Aim-on-Fire on, extra look speed), controller; "Auto" follows the device used last.
- **Key rebinding** (two keys per action, mouse buttons and wheel) and **controller button
  rebinding**; conflicts move the key and say so.
- Aim settings per profile: Aim-on-Fire, hold / toggle / while firing, after firing, aim
  transition (camera only; aiming time is the same for everyone).
- Sensitivity: look, horizontal, vertical, aim, scope, touch look, touchpad.
- New keys: Z prone, E melee, I inspect.

### Simulation (server-authoritative)
- **Prone**: 0.62 m tall, crawl 1.15 m/s, less spread and recoil, stays down under low
  ceilings. Prone hit boxes lie along the body (lag compensation included); bots aim at it.
- **Melee**: 2.1 m reach, 55 damage, 100 from behind, 0.85 s cooldown, needs line of sight,
  kill feed shows melee kills.

### Characters
- Third-person prone pose (lying on the front, chest up, head up, rifle forward), crawl with
  alternating knees, rifle-butt strike for melee; third-person camera rises over a prone body.
- First person: weapon lowered and canted while prone, butt-stroke, inspect animation.

### Interface sounds and icons
- 11 interface sounds from Kenney's CC0 packs (via OpenGameArt) replace the synthesised
  clicks; 12 more Nieobie CC0 icons; own crouch and prone icons.

### Tests
- `tests/unit/controls.test.ts` (30): Aim-on-Fire rules, stance toggles, bindings, stick,
  layouts on seven screen classes, settings migration, prone hit boxes.
- `npm run test:touch` now 36 checks (editor, Aim-on-Fire, manual aim, pills, prone, melee,
  five fingers, pinch, sounds). New `npm run test:controls` (16): key rebinding in a match,
  prone / melee / inspect keys, mouse aim, touchpad profile, emulated controller, persistence.

## 0.6.1 — Real wheels on every vehicle (2026-12-19)

- The sedan, SUV and van (3dassets.dev CC0 pack) had wheels made of a thin smooth rubber band
  and a mirror-like metal disc; in the game the disc reflected the sky and read as a flat grey
  plate. All twelve wheels are replaced by new wheel assemblies built in Blender
  (`blender/lib/wheels.py`):
  - tyre with a rounded sidewall, two tread grooves and staggered shoulder sipes, dark well
    behind the spokes, bead seated on the rim flange;
  - rim barrel with flange, five split alloy spokes (sedan), six dark spokes (SUV) or a
    pressed steel face with eight vent holes and a hub cap (van);
  - brake disc, calliper, hub, five wheel nuts, centre cap.
  Sizes come from the original tyres (radius 0.36 / 0.42 / 0.39 m); the rim is about two
  thirds of the tyre radius like a real car.
- Searched 3dassets.dev for CC0 wheels and tyres first: the only candidate, a spare wheel from
  the Road Car Showroom pack, has the same smooth band and plain rim, so it was rejected
  (recorded in `content/asset-library.json`).
- New gate `npm run validate:wheels`: checks every vehicle in `props_ext.glb` (tyre and rim
  present, rim/tyre ratio, width, axle direction, ground contact, fit in the body, matching
  left/right pairs) and renders seven views per vehicle into
  `documentation/quality/vehicles/<vehicle>-sheet.jpg`. `npm run assets` runs the checks
  (without renders) after every rebuild and fails on a bad wheel. The old wheels fail it.

## 0.6.0 — Meridian Island in the client (2026-12-19)

### Explore the island
- Play → **Meridian Island** → **Explore island**: offline free roam on the full island (no bots
  yet). Online stays on the arena maps.
- Ground in three streamed levels of detail with four blended Poly Haven scans (grass, rock,
  sand, forest ground), procedural paving in the city and the port, glowing lava cracks.
- Open sea to the horizon with turquoise shallows and a thin surf line; river, lakes and pool
  with their own calmer water.
- Roads, highways, gravel tracks and the railway drawn on their stored profiles (dashes, edge
  lines, sleepers, rails).
- About 4,200 trees, rocks and bushes from a CC0 3dassets.dev pack, drawn as thin instances.
- Waterfall and spray at the dam, lava pool and smoke at the volcano, blinking beacons.
- Hill-shaded minimap and menu thumbnail; brighter, bluer day sky on the island.
- Fix found on the way: vegetation buckets shared one geometry, and Babylon keeps thin-instance
  matrices on the geometry, so every bucket drew with the last bucket's matrices (no trees where
  they belong). Each bucket now owns its vertex data.
- Generator: river and creek banks are mud and grass instead of sand; Harborview's blocks are paved.
- `npm run test:island`: 18 checks, 8 screenshots (`tests/browser/out/island-*.jpg`).

## 0.5.0 — Meridian Island after the owner's map, audio at the device rate (2026-12-19)

### Audio: no more silent game on 48 kHz devices
- Cause: reverb impulse responses were generated at a fixed 44.1 kHz. On a device whose audio
  runs at 48 kHz (most phones and Macs) Chrome refuses such a buffer on a `ConvolverNode`
  ("The buffer sample rate of 44100 does not match the context rate of 48000 Hz"); the
  exception aborted audio start-up, so there was no sound at all.
- Fix: every sound is generated at the AudioContext's own rate (`setSampleRate` at unlock), so
  no buffer is resampled and the reverb buffers always match. If a browser still refused a
  reverb, the game now plays dry and logs a warning instead of going silent.
- `npm run test:audio`: starts the game with the context forced to 44.1 kHz and to 48 kHz
  (passes both; with the old code it fails at 48 kHz with the exact error above). Unit tests
  check the impulse responses keep their length and decay in seconds at both rates.

### Meridian Island rebuilt after the owner's operational map
- 21 places in the render's positions; volcano, dam lake, river through the city, highways
  with an interchange, railway, 17 bridges; 7.8 km² of land. See `MERIDIAN_ISLAND_MAP_BIBLE.md`.
- Terrain carries water levels above the sea (lake, river, creek, pond, pool) for swimming.

## 0.4.0 — asset manager, scanned materials, inside-out fix

### Mobile UI/UX (v1.1 A9)
- Touch layout editor (Settings → Controls → Touch layout → Customize): drag buttons, resize each
  from 60 to 180 %, reset, cancel, save. Saved per browser; nothing ever smaller than 44 px.
- Touch button opacity setting; touch buttons show CC0 icons (Nieobie Game Icon Pack) above full
  labels (CROUCH, RELOAD, SPRINT instead of CRCH, RLD, RUN); pause and scoreboard are 44 px icons.
- Every tappable element on every menu screen is at least 44 × 44 px on touch screens (was 7–26
  undersized elements per screen at 844 × 390); toggles and sliders keep their look with a larger
  hit box.
- Vibration on hit, kill and damage taken (Android; setting "Vibration"). iPhones have no
  vibration API in the browser.
- "Turn your phone sideways" hint in a match held upright. Headshot markers are longer, not only gold.
- `MOBILE_UI_UX_AUDIT.md` (before/after per screen), `CHARACTER_ANIMATION_PIPELINE.md` (sources,
  build, animation graph, weapon sockets, Mixamo status).
- `test:touch`: 24 checks (editor drag/resize/save, custom layout applied in match, 44 px minimum,
  rotate hint).

### Graphics profiles and mobile settings (v1.1 A1)
- Six graphics profiles: Mobile Balanced, Mobile High, PC Performance, Competitive, PC High, PC Ultra.
  Each has a `fallback` the frame-rate governor steps down to; old saved ids migrate by device type.
  Auto picks Mobile High on Apple GPUs (86 % of native on an iPhone 15, floor 67 %).
- Settings on phones: tabs become a left rail in landscape and a scrolling row in portrait; every
  segmented button is at least 44 px tall on touch screens; the portrait header no longer overflows.
- `MOBILE_RENDERING_AUDIT.md` with computed render sizes per device and profile.
- Multiplayer test: walks four directions so a wall at the spawn cannot fail it (CI flake on 5b0d972).

### Collision profiles, container archetypes, ladders, ziplines, destructibles, map validation (v1.1 A3/A4)
- Ten collision profiles as data (`COLLISION_PROFILES`): static, walkable, movable prop, vehicle,
  character, destructible, trigger, climbable, ladder, zipline. Non-solid volumes and a dynamic-box
  list (for vehicles) in `CollisionWorld`.
- Movement: ladders (toward the wall climbs, away descends, jump lets go), ziplines (jump under the
  cable, ride toward the end you face, crouch drops), climbable surfaces (mantle to 3.2 m).
  Snapshots carry ladder/zipline state; client reconciliation tolerates it like a mantle.
- Destructible boxes with hit points: shots damage them, `destroy` events hide them for everyone,
  late joiners get the destroyed list in `welcome`. Destruction lives in the world, not on the
  shared cached map.
- Container archetypes closed / tunnel / room (+ `containerStack`); new Blender models
  `c20_room`, `c40_room`.
- `validateMap()`: 18 checks (floating/intersecting containers, blocked spawns, floating props,
  ladder and zipline reach, profile flags, z-fighting...). Zero errors required on every map.
- Dead Freight: water-tower ladder, fuel-tank ladder, signal-box roof ladder, a 49 m zipline from
  the water tower to the signal box, six destructible plank crates, a room container in the truck
  lot. Context prompts in the HUD for ladders and ziplines.
- Open grating stairs no longer draw a tread flush with the floor below (z-fighting).
- `tools/manifest-sync.mjs` recomputes asset hashes after a generator run.
- Tests: `tests/unit/world-features.test.ts` (11 tests).
### Added
- Asset manager (`tools/asset-manager/am.mjs`): search, fetch, unpack (path-traversal guarded),
  inventory with SHA-256, glTF analysis (triangles, bounds, textures, skins, warnings), Blender
  preview renders, duplicate detection, license gate (nothing is accepted without a recorded
  license; NC/ND/SA Sketchfab licenses are refused), and a generated report table. Database:
  `content/asset-library.json`. Adapters: Poly Haven, ambientCG, Sketchfab (token as network
  secret, never in the repo), direct URL with manual license fields; 3dassets.dev pending network
  access.
- Six CC0 Poly Haven scans replace the procedural concrete, brick, corrugated iron, asphalt, gravel
  and crate wood (1024 px; 512 px on the Performance and Competitive profiles). The procedural
  painter stays as fallback if a file fails to load.
- Scan-derived detail maps (Babylon detail-map layout) on painted-steel and mineral procedural
  materials, so hulls, decks, wagons and interiors stay crisp up close.
- Unit test now holds every shipped texture to its manifest hash and size, not only models.
- `props_ext.glb` (1.2 MB): parked sedan, SUV and van (with collision, low cover) in the Dead
  Freight truck lot, gun case, ammo boxes, helmet, plate carrier and backpack as set dressing.
  CC0 models from 3dassets.dev (AI-generated), converted by `blender/importers/ext_props.py`.
- Asset manager adapters for 3dassets.dev (asset and pack manifests), mint.gg (license read from
  the page metadata) and itch.io; glTF analysis understands quantized meshes.
- Downloaded and reviewed for the Battle Royale work: 3dassets.dev vehicle, FPS and survival
  packs, six mint.gg models (cargo planes, parachutes, helicopters), Nieobie icon pack.
### Fixed
- Every map box rendered inside-out: the quad winding in `mapRenderer` made back-face culling
  drop the outward faces. The Dead Freight yard floor showed as a flat colour, crates looked like
  open boxes, decks and walls were lit from the wrong side (QUALITY_AUDIT #18).

## 0.3.0 — skeletal characters
### Changed
- Third-person operators are now a skinned 65-bone body (Quaternius Universal Base Characters,
  CC0) animated with Universal Animation Library clips (CC0): idle, walk, jog, sprint, crouch
  idle/walk, jump, death. Clips blend on a shared phase and play at the speed the player really
  moves (no foot sliding from a fixed clip rate); the legs turn toward the movement direction
  and play in reverse for backpedal. Upper body: spine/neck/head twist toward the aim, two-bone
  IK puts both hands on the weapon (grip and handguard points of each weapon), clavicles help
  reach long handguards, fingers take a grip pose. Clothing shells, boots, gloves, hair and all
  faction gear (helmets, vests, masks, glasses, backpacks, pads) are fitted to the body by
  `blender/importers/operator_ubc.py`; one kit mesh and a 16-colour palette per faction look.
- Ragdolls follow the new skeleton (11 Havok bodies); the root and culling bounds travel with the
  pelvis, corpses keep 70 % of the run-up instead of 100 % (they slid 4–5 m).
- Asset build no longer ships the procedural `characters/operator.glb`.
### Fixed
- Characters that moved away from where they first appeared were culled while their weapon
  stayed visible (`doNotSyncBoundingInfo` froze the world bounding box at the spawn point).
- Corpses kept the red hit flash for as long as they lay there.
- Browser tests killed only the `npx` wrapper, so `vite preview` servers kept running; a later
  run on the same port silently tested whatever build the old server held. Tests now start vite
  directly (`tests/browser/preview.mjs`) and refuse a port that already answers.
### Added
- Unit test: every shipped GLB is in `content/asset-manifest.json` with matching SHA-256 and
  size, every manifest path exists, every third-party entry has source, license and attribution.

## 0.2.0 — quality pass (CRITICAL QUALITY directive)
Full defect list with causes and evidence: `documentation/QUALITY_AUDIT.md`.
### Changed
- Rendering: adaptive resolution from a pixel budget per profile with a sharpness floor on
  high-DPI screens (iPhone landscape, Performance profile: 26.7 % → 58.1 % of native linear
  resolution; High: 50 % → 97 %). Profiles are now Performance, Competitive, High, Ultra (old
  settings migrate). MSAA 4× on WebGL2, light sharpen on all profiles, film grain removed,
  512 px minimum texture size, anisotropic filtering 4–16×. The governor lowers resolution only
  down to the floor, then steps the Auto profile down instead of blurring.
- KV-7 rifle, Ranger scope, vertical grip and suppressor rebuilt from "AR-15 3D Model –
  Game-Ready Rifle Asset" by Ace 3D (CC BY 4.0) via `blender/importers/ar15.py`.
- Blackwater: hold stairwells S2–S5 open toward the cross-aisle (a container row blocked the
  old entries); 16 spawns on both maps that faced a wall now face open space.
- Stairs: grating treads between steel stringers (open stairs) or filled steps (solid stairs)
  instead of floating slabs; railings drawn as posts and bars instead of solid slabs.
- Container brand decals only on exposed sides (they showed through open containers).
- Floodlight beams fade with daylight and toward their far end (no more hard dome in daylight).
- Landscape phones: compact Play screen (two columns, slim header, Deploy pinned in view);
  map thumbnail and HUD minimap drawn at the screen's pixel density.
### Added
- Render & performance overlay (F3, `?debug`, or Settings): render vs. CSS resolution, DPR,
  scaling, fps, frame times, draw calls, triangles, texture memory.
- Settings → Credits with third-party attributions.
- Second map **Dead Freight** (rail yard at first light) with map picker.
- Unit tests: adaptive resolution, spawn open view on every map, all hold stairwells walkable
  both ways (42 total). Smoke test covers Dead Freight, the overlay and leaving a match.
- External asset register in `content/ASSET_LICENSES.md` (accepted, rejected and deferred
  downloads with reasons).

## 0.1.0 — vertical slice
### Changed
- Touch HUD layout: ammo and health between the thumb zones, pause/scoreboard buttons in the
  top-right corner, kill feed beside them, radio subtitles above the readouts; the ammo offset
  follows the touch-layout size setting.
- Server sends per-client snapshots with relevance culling (anti-ESP): out-of-sight enemies
  and their positional events are withheld; clients hide withheld players.
- Babylon imported via deep paths through `engine/babylon.ts`: main chunk 8.06 MB → 3.34 MB
  (gzip 1.83 → 0.85 MB), shaders on demand.
- Play screen: map card keeps its width on small screens; Blackwater plan drawn bow-right
  instead of as a rotated sliver.

### Added
- `npm run test:touch`: emulated phone with real multi-touch (stick, look, fire while moving,
  crouch/jump, reload, pause, layout and overlay checks).
- `QUALITY=ultra npm run test:browser` exercises shadows, SSAO, bloom, physics and ragdolls.
- Faction radio chatter: voice lines as subtitles with a synthesized radio chirp (spawn, kill,
  empty-mag reload, win/lose; occasional teammate chatter).
- Online browser test (two Chromium clients + real server) and offline smoke test.
- Content-integrity and bot-callsign unit tests; multiplayer test in CI.
- Documentation set: bibles, architecture, security, ADRs, reports, asset license database.
- Colyseus server (`@colyseus/core` + ws transport): 60 Hz authoritative match, 20 Hz
  snapshots, bot fill to 8, input budgets, protocol versioning, health route.
- Game client: Babylon renderer with quality profiles, Blackwater in four weather variants,
  FPP/TPP, HUD, menus (Play, Gunsmith, Operators, Challenges, Armory, Career, Settings),
  pause/death/end screens, synthesized audio and music, touch/gamepad input, PWA.
- Blender pipeline: procedural weapons, attachments, FP arms, operator and props as GLB.
- game-core: deterministic simulation (movement, collision, weapons, combat, bots + nav,
  modes, factions, operations, progression, net protocol), Blackwater map as code.

### Fixed
- Touch controls did nothing in a match: the HUD layer caught every touch (CSS specificity of
  `#ui > *` beat `.hud { pointer-events: none }`); also stopped desktop clicks from
  re-capturing the mouse. Toasts no longer block taps either.
- Missing physics scene component in the deep-import build blocked boot at quality ≥ Low
  (found by the Ultra run); physics init now degrades instead of breaking boot.
- Pointer lock refused after an online join produced an unhandled rejection; now a click hint.
- Viewmodel/camera springs diverged at low frame rates (now sub-stepped).
- End screen header scrolled out of view on focus.
- Only four distinct bot names appeared (stride shared a factor with the name list).
- Ping stayed inflated after a single long frame (median filter).
- Leave dialog claimed online XP is kept by the server (it is not).
- Suppressed shots by humans still pinged the minimap.
- World name tags now escape player-provided text.
- Characters rendered white (instanced colour buffer replaced vertex colours) → palette texture.
- Server matchmaking 404 (custom HTTP handler) → routes via the transport's Express app.
