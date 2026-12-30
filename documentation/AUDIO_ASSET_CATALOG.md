# Audio asset catalog

Written by `node tools/audio/catalog.mjs` from the files themselves; do not edit by hand.

- **In the game: 846 sounds.** Every one is cut, layered or filtered from the recordings below, except those of the interface (see
  `public/audio/ui/SOURCE.md`). Several sounds can come from one recording: the suppressed shots, for one, are the open ones filtered.
- **In the library: 1154 recordings in 93 packs**, all from OpenGameArt, all under CC0 1.0: free to use, change and sell, no credit required.
  83 packs are in use. Checksums of every download and file: `content/asset-library.json`.
- Still synthesised: the horns of ships and trains (no recording fit to use and free was found), a round that passes close, the
  ringing in the ears, the heartbeat, the tones that tell of a hit or a medal, music. Until a file is
  loaded, or if it cannot be had, synthesised stand-ins play for all the others.

## In the game
| What | Sounds | Kinds |
|---|---|---|
| World: hits, breakage, blasts, fire | 246 | hit_stone 5, hit_metal 5, ricochet 4, hit_sheet 5, hit_wood 5, hit_plaster 3, hit_ceramic 3, hit_glass 4, hit_plastic 3, hit_soft 3, hit_earth 4, hit_water 4, hit_plant 3, glass_s 4, glass_m 3, glass_l 3, glass_fall 4, ceramic_s 3, ceramic_m 3, wood_s 4, wood_m 5, wood_l 4, wood_fall 6, tree_break 2, tree_land 2, plaster_s 3, plaster_m 3, plaster_l 2, stone_s 4, stone_m 4, stone_l 3, stone_fall 6, metal_s 3, metal_m 4, metal_l 3, metal_fall 5, wood_drop 3, metal_drop 3, stone_drop 2, plastic_drop 2, plastic_s 3, plastic_m 2, plastic_fall 3, soft_m 3, wire_m 3, rope_l 2, blast 3, blast_l 2, blast_far 3, breath_in 4, own_pin 2, own_throw 2, own_can_open 1, own_gulp 3, own_cap 3, own_rattle 3, own_cloth 4, own_zip 2, own_inject 1, own_wrap 3, own_tear 2, own_pat 2, own_latch 1, own_tin 2, own_velcro 2, own_slide 2, own_plate_in 2, own_lamp_hit 2, own_lamp_cell 1, own_lamp_fault 1, own_edge 3, own_rung 4, own_heave 2, own_drag 4, own_skid 2, own_down 2, own_stow 2, own_draw 2, own_kit 4, own_wheels 2, breath_out 5, fire 1 |
| Weapons: shots near, far, suppressed; handling | 128 | shot (each weapon) 31, far (each weapon) 19, sup (each weapon) 24, magout (each weapon) 9, magin (each weapon) 9, draw (each weapon) 8, clack (each weapon) 11, shell (each weapon) 4, slip (each weapon) 7, dry (each weapon) 6 |
| Steps, landings, slide, blows, thrown things | 165 | step_concrete 6, land_concrete 2, step_asphalt 6, land_asphalt 2, step_tile 6, land_tile 2, step_metal 6, land_metal 2, step_grate 6, land_grate 2, step_wood 6, land_wood 2, step_carpet 6, land_carpet 2, step_rubber 6, land_rubber 2, step_sand 6, land_sand 2, step_gravel 6, land_gravel 2, step_snow 6, land_snow 2, step_grass 6, land_grass 2, step_mud 6, land_mud 2, step_glass 6, land_glass 2, step_water 6, land_water 2, step_wet 6, land_wet 2, slide 3, melee_swing 4, melee_hit 4, imp_flesh 4, armor_break 1, nade_bounce 3, pouch 3, smoke_hiss 2, flashbang 2, blade_hit 4, fist_hit 4, blade_draw 3 |
| From far off: gulls, a hull, metal, thunder | 19 | creak 4, clank 6, gull 6, thunder 3 |
| Trains, points, the crane | 23 | joint 6, couple 4, bell 1, creak 3, lever 1, switch 1, warn 1, start 1, down 1, loop_roll 1, loop_motor 1, loop_sing 1, loop_hoist 1 |
| A ship in a storm | 10 | bell 1, groan 3, break 1, drag 1, valve 1, loop_rush 1, loop_slosh 1, loop_pump 1 |
| A drilling platform | 19 | horn 1, tone 1, launch 1, catch 1, breaker 1, relay 2, spool 1, bolts 3, tear 1, plunge 1, stop 1, wheel 1, loop_diesel 1, loop_steam 1, loop_burn 1, loop_raft 1 |
| A house that locks down | 16 | chime 1, alarm 1, desk 1, slam 3, stopper 1, unbolt 1, dock 1, payout 1, latch 1, breaker 1, loop_shutter 1, loop_vault 1, loop_slots 1, loop_band 1 |
| A station in the ice | 20 | valve 1, knock 3, ice_crack 4, ice_grow 1, ice_fall 1, store_horn 1, gate_lever 1, gate_shut 1, gate_open 1, vent_out 1, loop_freeze 1, loop_compressor 1, loop_boiler 1, loop_gate 1, loop_drill 1 |
| An underground station and its train | 22 | metro_joint 6, metro_open 2, metro_shut 2, metro_tones 1, metro_gong 1, metro_release 1, metro_stand 1, metro_spark 2, metro_lever 1, loop_wheels 1, loop_traction 1, loop_squeal 1, loop_tunnel 1, loop_current 1 |
| A film studio and its turning stage | 13 | studio_bell 1, studio_clap 2, studio_go 1, studio_lock 1, studio_creak 4, studio_fog 1, studio_lever 1, loop_table 1, loop_fog 1 |
| A desert airfield: engine, wind, sand | 10 | jet_horn 1, jet_light 1, jet_lever 1, sand_blown 1, sheet_rattle 2, loop_jet_roar 1, loop_jet_whine 1, loop_dust 1, loop_front 1 |
| The outside of a tower: hoists, sheets, pigeons | 14 | sheet_crack 3, gate 2, button 1, hoist_bell 1, hoist_stop 1, pigeons 2, loop_gust 1, loop_flap 1, loop_rack 1, loop_winch 1 |
| Battle Royale: plane, canopy, the ring, what one takes up | 21 | leap 1, canopy_open 1, canopy_cut 1, ring_set 1, ring_warn 1, ring_close 1, crate_down 1, take_gun 2, take_ammo 3, take_part 2, take_soft 3, loop_plane 1, loop_fall 1, loop_sail 1, loop_edge 1 |
| Night Watch: the infected, boards, machines | 56 | inf_moan 12, inf_growl 5, inf_swing 6, inf_die 7, inf_hit 5, inf_rise 2, inf_bell 1, inf_burst 1, board_off 4, board_on 3, door_clear 1, pay 2, perk_out 1, chest_open 1, chest_shut 1, bench_work 1, watch_on 1, watch_off 1, loop_power 1 |
| Prop Hunt: the pipe, squeaks, things on the move | 29 | prop_whistle 5, prop_hit 4, prop_found 2, prop_turn 3, prop_hop 4, prop_shuffle 4, prop_slide 3, prop_roll 4 |
| Salvage: the boats, the safe, money | 10 | boat_horn 1, boat_off 1, safe_dial 3, safe_open 1, good_take 2, till 1, loop_boat 1 |
| Beds: loops for places and weather | 14 | wind 26 s, storm 30 s, leaves 24 s, rain 24 s, roof 22 s, sea 30 s, sea_rough 30 s, surf 34 s, birds 36 s, crickets 24 s, cicadas 20 s, jungle 28 s, yard 26 s, room 20 s |
| Interface | 11 | back, click, close, confirm, drop, error, open, select, switch, tick, toggle |

## The library
| Pack | By | Licence | Credit required | Recordings | Format | Used for |
|---|---|---|---|---|---|---|
| [100 CC0 metal and wood SFX](https://opengameart.org/content/100-cc0-metal-and-wood-sfx) | rubberduck | CC0 1.0 | no | 100 | ogg | world; sheet metal, planks; rail joints, couplings, levers; plates that bend, cargo that slides, the valve; steel that gives way, breaker, relays, valve; slats, bolts, the desk; valves, levers, doors; doors, the lever; the clapper, boards and locks; levers, loose sheet metal; gates of mesh, buttons, a loose board; buckles, weapons taken up, the crate; locks, machines, the bench; a drum that rolls; lock and door of the safe |
| [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | rubberduck | CC0 1.0 | no | 100 | ogg | world; the bell of the signal box; the ship's bell; the alarm bells; the bell of a hoist; the bell of a Bellwether, the bell of the watch |
| [100 CC0 SFX #2](https://opengameart.org/content/100-cc0-sfx-2) | rubberduck | CC0 1.0 | no | 100 | ogg | world; thunder nearer by; machines, the horn of the crane; the blow of the wave, water in the hold; the bridge as it strikes the water; motors |
| [16 Monster Growls](https://opengameart.org/content/16-monster-growls) | StarNinjas | CC0 1.0 | no | 16 | ogg | growls of those that run |
| [2 Gun Reloads](https://opengameart.org/content/2-gun-reloads) | StarNinjas | CC0 1.0 | no | 2 | ogg | weapons |
| [2 wooden squish splatter sequences](https://opengameart.org/content/2-wooden-squish-splatter-sequences) | Independent.nu | CC0 1.0 | no | 2 | flac | boards torn off; a thing bursts |
| [20 Rustles of dry leaves](https://opengameart.org/content/20-rustles-dry-leaves) | qubodup | CC0 1.0 | no | 20 | flac | world; grass |
| [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) | rubberduck | CC0 1.0 | no | 25 | ogg | world; the flash grenade; the flare, bolts |
| [30 CC0 SFX loops](https://opengameart.org/content/30-cc0-sfx-loops) | rubberduck | CC0 1.0 | no | 30 | ogg | machines behind the walls of a room; steel wheels rolling, a motor under load; the ballast pumps, cargo that slides; the generator; motors; compressors, fans, boiler; wheels, motors, the wind in the tunnel; the turntable and its motor; the core of the engine; the engines |
| [35 wooden cracks/hits/destructions](https://opengameart.org/content/35-wooden-crackshitsdestructions) | Independent.nu | CC0 1.0 | no | 35 | flac | world |
| [37 hits/punches](https://opengameart.org/content/37-hitspunches) | Independent.nu | CC0 1.0 | no | 37 | flac | blows that land |
| [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | rubberduck | CC0 1.0 | no | 40 | ogg | world; water, wet ground; splashes, water in the hold; splashes, water under the raft; water along the hull |
| [42 Snow and Gravel Footsteps](https://opengameart.org/content/42-snow-and-gravel-footsteps) | Corsica_S | CC0 1.0 | no | 42 | flac | snow, gravel |
| [5 break, crunch impacts](https://opengameart.org/content/5-break-crunch-impacts) | Independent.nu | CC0 1.0 | no | 5 | flac | world |
| [50 RPG sound effects](https://opengameart.org/content/50-rpg-sound-effects) | Kenney | CC0 1.0 | no | 47 | ogg | world; steps on hard ground; a ship's hull that creaks; wagons that creak; the hull that groans; steel that bends; steel under load; ice and steel under strain; coaches that creak; sets that creak; boards that give way; creaks |
| [54 Casino sound effects (cards, dice, chips)](https://opengameart.org/content/54-casino-sound-effects-cards-dice-chips) | Kenney | CC0 1.0 | no | 55 | ogg | slot machines |
| [68 Workshop Sounds](https://opengameart.org/content/68-workshop-sounds) | bart | CC0 1.0 | no | 66 | wav | drill, knocking pipes |
| [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | rubberduck | CC0 1.0 | no | 75 | ogg | world |
| [AMB Morning Sounds (Perfect Loop)](https://opengameart.org/content/amb-morning-sounds-perfect-loop) | Kresiek The Furry | CC0 1.0 | no | 1 | wav, ogg | birds |
| [AMB Outside 1](https://opengameart.org/content/amb-outside-1) | Kresiek The Furry | CC0 1.0 | no | 1 | ogg, wav, mp3 | the yard: a town far off |
| [AMB Rain Loop 1](https://opengameart.org/content/amb-rain-loop-1) | Kresiek The Furry | CC0 1.0 | no | 2 | ogg, wav, mp3 | rain |
| [Ambient Bird Sounds](https://opengameart.org/content/ambient-bird-sounds) | isaiah658 | CC0 1.0 | no | 1 | ogg | in reserve |
| [Battle at sea](https://opengameart.org/content/battle-at-sea) | Thimras | CC0 1.0 | no | 11 | ogg | in reserve |
| [Beach Ocean Waves](https://opengameart.org/content/beach-ocean-waves) | jasinski | CC0 1.0 | no | 4 | flac | the wave; the bridge as it strikes the water |
| [Bell dings/chimes](https://opengameart.org/content/bell-dingschimes) | PWL | CC0 1.0 | no | 4 | wav | the chime, slot machines; the gong, the tones of the doors; the bell |
| [Breaking Rock](https://opengameart.org/content/breaking-rock) | themightyglider | CC0 1.0 | no | 1 | ogg | world |
| [Cave In](https://opengameart.org/content/cave-in) | StarNinjas | CC0 1.0 | no | 1 | ogg | world |
| [CC0 Deep Monster Roar](https://opengameart.org/content/cc0-deep-monster-roar) | trazzz123 | CC0 1.0 | no | 1 | wav | the call of a Bellwether, a round begins |
| [CC0 Nature, Rain & Water Ambiences (11 Long Field Recordings · 52 min)](https://opengameart.org/content/cc0-nature-rain-water-ambiences-11-long-field-recordings-%C2%B7-52-min) | yorgen | CC0 1.0 | no | 11 | mp3 | surf, water at the quay, wind in the trees, crickets by the river, the night of a rain forest |
| [Chain winch sounds](https://opengameart.org/content/chain-winch-sounds) | bart | CC0 1.0 | no | 9 | wav | the hoist of the crane; the raft's winch; shutters; motors of the pressure doors; the leaves in their rails; the gear under the stage; winches of the gondolas, the rack of the hoists |
| [Chips Bag Sounds](https://opengameart.org/content/chips-bag-sounds) | JumboSizedFish | CC0 1.0 | no | 6 | wav | world |
| [Chunky Explosion](https://opengameart.org/content/chunky-explosion) | Joth | CC0 1.0 | no | 1 | mp3 | world |
| [cicada sounds](https://opengameart.org/content/cicada-sounds) | syncopika | CC0 1.0 | no | 2 | ogg | cicadas in the heat |
| [Coin Splash](https://opengameart.org/content/coin-splash) | LordTomorrow | CC0 1.0 | no | 1 | ogg | slot machines; the machines take a mark; money |
| [Crickets Ambient Noise - loopable](https://opengameart.org/content/crickets-ambient-noise-loopable) | Wolfgang_ | CC0 1.0 | no | 1 | mp3 | in reserve |
| [Different steps on wood, stone, leaves, gravel and mud](https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud) | TinyWorlds | CC0 1.0 | no | 8 | ogg | world; wood, mud, gravel |
| [Door Lock Sounds](https://opengameart.org/content/door-lock-sounds) | Cough-E | CC0 1.0 | no | 4 | ogg, wav | the dial |
| [Dull explosion](https://opengameart.org/content/dull-explosion) | qubodup | CC0 1.0 | no | 1 | flac | world |
| [Electricity Sound Effects](https://opengameart.org/content/electricity-sound-effects-0) | BMacZero | CC0 1.0 | no | 2 | wav | breaker, relays; the light as it changes; sparks at the third rail; the lamps as the power comes |
| [Equipment Click](https://opengameart.org/content/equipment-click) | LFA | CC0 1.0 | no | 1 | wav | world |
| [Equipment Clicks II](https://opengameart.org/content/equipment-clicks-ii) | LFA | CC0 1.0 | no | 1 | wav | set aside |
| [equipment clicks III](https://opengameart.org/content/equipment-clicks-iii) | LFA | CC0 1.0 | no | 1 | wav | weapons |
| [Explosion](https://opengameart.org/content/explosion-0) | TinyWorlds | CC0 1.0 | no | 1 | wav | world |
| [Explosion somewhere far](https://opengameart.org/content/explosion-somewhere-far) | pauliuw | CC0 1.0 | no | 1 | mp3 | world |
| [Fabric Rustling](https://opengameart.org/content/fabric-rustling) | Iochi Glaucus | CC0 1.0 | no | 1 | ogg | world; carpet, clothes in a slide; sheets in the wind; the canopy, packs and carriers; cloth of what stirs in the ground; a change of shape, dragging |
| [Fantozzi's Footsteps (Grass/Sand & Stone)](https://opengameart.org/content/fantozzis-footsteps-grasssand-stone) | Fantozzi | CC0 1.0 | no | 12 | flac, ogg | grass, sand, stone; sand that runs and flies |
| [Fireplace Sound loop](https://opengameart.org/content/fireplace-sound-loop) | PagDev | CC0 1.0 | no | 1 | wav | world |
| [Flare ignition](https://opengameart.org/content/flare-ignition) | qubodup | CC0 1.0 | no | 1 | flac | the flare as it catches and burns; flame in the boiler; the flame; the ring starts to move |
| [Foghorn Kinda Gross](https://opengameart.org/content/foghorn-kinda-gross) | Musheran | CC0 1.0 | no | 1 | mp3 | in reserve |
| [Footsteps](https://opengameart.org/content/footsteps-0) | GboxMikeFozzy | CC0 1.0 | no | 6 | ogg | in reserve |
| [Glass Break](https://opengameart.org/content/glass-break) | Till Behrend | CC0 1.0 | no | 1 | wav | world; splinters under the sole |
| [Gun reload sounds](https://opengameart.org/content/gun-reload-sounds) | SpringySpringo | CC0 1.0 | no | 3 | wav | weapons |
| [Gun reload, lock or click sound](https://opengameart.org/content/gun-reload-lock-or-click-sound) | pauliuw | CC0 1.0 | no | 1 | mp3 | weapons |
| [Handgun Reload Sound Effect](https://opengameart.org/content/handgun-reload-sound-effect) | zer0_sol | CC0 1.0 | no | 1 | wav | weapons |
| [Hungry ghoul](https://opengameart.org/content/hungry-ghoul) | Darsycho | CC0 1.0 | no | 1 | ogg | the Swollen |
| [Ice breaking/shattering](https://opengameart.org/content/ice-breakingshattering) | IgnasD | CC0 1.0 | no | 5 | ogg | ice that cracks, grows and falls |
| [Impact](https://opengameart.org/content/impact) | qubodup | CC0 1.0 | no | 5 | flac, ogg | world; bullets on bodies, a plate that breaks |
| [Item Shortcut Sound Pack](https://opengameart.org/content/item-shortcut-sound-pack) | qubodup | CC0 1.0 | no | 3 | flac | set aside |
| [Liquid Bottle Drink Set](https://opengameart.org/content/liquid-bottle-drink-set) | qubodup | CC0 1.0 | no | 28 | flac | world |
| [Metal footsteps on concrete](https://opengameart.org/content/metal-footsteps-on-concrete) | Thimras | CC0 1.0 | no | 25 | wav | boots on concrete |
| [Metal Impact Sounds](https://opengameart.org/content/metal-impact-sounds) | BMacZero | CC0 1.0 | no | 7 | wav | world; gratings; metal on metal, far off; couplings; the blow of the wave, the hull; blows; weight of the doors; rails, doors; the stage falls into its lock; the engine lights; a lift that arrives; what lands; blows on wood, what falls; thuds of things that hop and shuffle; the weight of its door |
| [Metal Interactions](https://opengameart.org/content/metal-interactions) | qubodup | CC0 1.0 | no | 5 | wav | the dial, the handle |
| [Muffled Distant Explosion](https://opengameart.org/content/muffled-distant-explosion) | NenadSimic | CC0 1.0 | no | 1 | wav | world |
| [Opening lock and door](https://opengameart.org/content/opening-lock-and-door) | RPG | CC0 1.0 | no | 1 | mp3 | set aside |
| [Rain + Long Thunder](https://opengameart.org/content/rain-long-thunder) | WuxiaScrub | CC0 1.0 | no | 1 | ogg | thunder that rolls away |
| [Rain in the Gutter Loop](https://opengameart.org/content/rain-gutter-loop) | Ogrebane | CC0 1.0 | no | 1 | mp3 | rain on a roof |
| [Red Heels (piano ver)](https://opengameart.org/content/red-heels-piano-ver) | TAD | CC0 1.0 | no | 1 | wav, mp3 | the piano on the stage of the bar |
| [Shotgun Reload Sound effects](https://opengameart.org/content/shotgun-reload-sound-effects) | zer0_sol | CC0 1.0 | no | 6 | mp3 | weapons |
| [Slimy monster or murder sounds(9)](https://opengameart.org/content/slimy-monster-or-murder-sounds9) | pauliuw | CC0 1.0 | no | 1 | mp3 | hits, a Swollen that bursts |
| [small metal clasp (open, close, switching)](https://opengameart.org/content/small-metal-clasp-open-close-switching) | sinny | CC0 1.0 | no | 1 | mp3 | world |
| [Solo Seagull Sound Effects](https://opengameart.org/content/solo-seagull-sound-effects) | Rango Mango | CC0 1.0 | no | 7 | wav | gulls |
| [Sound Effect Large Fan Loop](https://opengameart.org/content/sound-effect-large-fan-loop) | Kresiek The Furry | CC0 1.0 | no | 1 | wav | the fan of the engine; the motor of a hoist; the turbines of the plane |
| [Sound Effects Pack](https://opengameart.org/content/sound-effects-pack) | OwlishMedia | CC0 1.0 | no | 3 | wav | world |
| [Squeak toy sounds](https://opengameart.org/content/squeak-toy-sounds) | bart | CC0 1.0 | no | 4 | wav | a thing that is hit, or found |
| [Steam release sounds](https://opengameart.org/content/steam-release-sounds) | bart | CC0 1.0 | no | 5 | wav | the smoke can; steam, the flare on its way up; the store as it freezes and lets go; compressed air; fog machines; the roar of the exhaust; air rushing past |
| [Steam whistle](https://opengameart.org/content/steam-whistle) | bart | CC0 1.0 | no | 2 | wav | the horn; the horn over the doors; the horns before it runs; the warning before the ring moves; the bosun's pipe of whoever hides; the horn of the ferry |
| [Steamboat Engine Sound](https://opengameart.org/content/steamboat-engine-sound) | Spring Spring | CC0 1.0 | no | 1 | wav | the engine of the locomotive; the generator; burner of the boiler; the engine of the boat |
| [Storm Arwen 2022](https://opengameart.org/content/storm-arwen-2022) | Tsorthan Grove | CC0 1.0 | no | 1 | flac | wind and storm; the storm of dust; gusts; the wind of the fall, the hum of the ring; the wind over the yard at night |
| [Swishes Sound Pack](https://opengameart.org/content/swishes-sound-pack) | artisticdude | CC0 1.0 | no | 26 | wav | a blow with the weapon |
| [Tape Recorder Opening and Closing Sound Effects](https://opengameart.org/content/tape-recorder-opening-and-closing-sound-effects) | Spring Spring | CC0 1.0 | no | 2 | wav | world |
| [The Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) | Ben Jaszczak, Brian Nelson, Kevin Heras, Matthew Nanney | CC0 1.0 | no | 23 | wav | weapons |
| [tree chop fall thud](https://opengameart.org/content/tree-chop-fall-thud) | kheetor | CC0 1.0 | no | 1 | ogg | world |
| [Undead Moans](https://opengameart.org/content/undead-moans) | AntumDeluge | CC0 1.0 | no | 4 | ogg | moans |
| [Various Paper Sound Effects](https://opengameart.org/content/various-paper-sound-effects) | Luckius | CC0 1.0 | no | 10 | mp3, wav | world; wings of pigeons, sheets that crack; cartons of rounds |
| [Water Splash and sand footsteps](https://opengameart.org/content/water-splash-and-sand-footsteps) | Peludo | CC0 1.0 | no | 4 | wav, mp3 | in reserve |
| [windy ambient noise](https://opengameart.org/content/windy-ambient-noise) | Some Weirdo | CC0 1.0 | no | 1 | ogg | in reserve |
| [Wood and Metal Sound Effects: Volume 2](https://opengameart.org/content/wood-and-metal-sound-effects-volume-2) | Ogrebane | CC0 1.0 | no | 0 |  | world; sleepers, wagons; the hull; slats; sleepers; planks |
| [Zipper](https://opengameart.org/content/zipper) | AntumDeluge | CC0 1.0 | no | 1 | wav, ogg | world |
| [Zombie moans](https://opengameart.org/content/zombie-moans) | Darsycho | CC0 1.0 | no | 1 | ogg | moans |
| [Zombie Moans 01 - By EmoPreben](https://opengameart.org/content/zombie-moans-01-by-emopreben) | EmoPreben | CC0 1.0 | no | 4 | mp3, wav | moans |
| [Zombie noises and moans](https://opengameart.org/content/zombie-noises-and-moans) | ianzazz | CC0 1.0 | no | 4 | ogg | moans |
| [Zombies Sound Pack](https://opengameart.org/content/zombies-sound-pack) | artisticdude | CC0 1.0 | no | 48 | wav | growls, blows, deaths |
| [Zomby sfx pack](https://opengameart.org/content/zomby-sfx-pack) | saturn91 | CC0 1.0 | no | 6 | mp3 | moans |
