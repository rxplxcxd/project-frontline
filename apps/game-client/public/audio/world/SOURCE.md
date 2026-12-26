# Sounds of the world

`bank.mp3` holds every sound of bullets striking, things breaking and coming down, blasts, fire, one's own breath,
what one's own hands do with grenades, medicine and armour, and one's own body climbing, lying down and sliding;
`src/content/worldSounds.json` says where in it each clip lies, `audio/worldSounds.ts` plays them. It is
built by `tools/audio/bank.py`: each clip is layered from several of the recordings below (cut, slowed
down or sped up, filtered, mixed), levelled by loudness, mono, 44.1 kHz, 96 kbit/s MP3 (Ogg does not
decode on every iPhone). The deep thump of heavy things and the whine of ricochets are synthesised in
the same script. Until the file is decoded, or if it fails, stand-ins from `audio/synth.ts` play.

All recordings come from OpenGameArt and are under CC0 1.0 (public domain); no credit is required, it is
given here and in Settings, Credits all the same. Downloads and checksums: `content/asset-library.json`,
entries `oga:*`.

| Recording | By | Licence | Used for |
|---|---|---|---|
| [75 CC0 breaking / falling / hit sfx](https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx) | rubberduck | CC0 1.0 | breaking, falling and hits of every kind |
| [100 CC0 metal and wood SFX](https://opengameart.org/content/100-cc0-metal-and-wood-sfx) | rubberduck | CC0 1.0 | metal and wood: hits, cracks, sheet, springs |
| [100 CC0 SFX #2](https://opengameart.org/content/100-cc0-sfx-2) | rubberduck | CC0 1.0 | glass, wood hits |
| [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | rubberduck | CC0 1.0 | glass, metal |
| [35 wooden cracks/hits/destructions](https://opengameart.org/content/35-wooden-crackshitsdestructions) | Independent.nu | CC0 1.0 | wood cracking and breaking |
| [5 break, crunch impacts](https://opengameart.org/content/5-break-crunch-impacts) | Independent.nu | CC0 1.0 | crunching plaster and plastic |
| [Wood and Metal Sound Effects: Volume 2](https://opengameart.org/content/wood-and-metal-sound-effects-volume-2) | Ogrebane | CC0 1.0 | metal and hollow plastic |
| [Metal Impact Sounds](https://opengameart.org/content/metal-impact-sounds) | BMacZero | CC0 1.0 | metal ringing |
| [Impact](https://opengameart.org/content/impact) | qubodup | CC0 1.0 | heavy blows on stone, wood, metal, soft |
| [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) | rubberduck | CC0 1.0 | the hard front of blasts |
| [40 CC0 water / splash / slime SFX](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | rubberduck | CC0 1.0 | bullets into water |
| [20 Rustles of dry leaves](https://opengameart.org/content/20-rustles-dry-leaves) | qubodup | CC0 1.0 | leaves: hits and tree crowns |
| [50 RPG sound effects](https://opengameart.org/content/50-rpg-sound-effects) | Kenney | CC0 1.0 | cloth, leather, belts |
| [Different steps on wood, stone, leaves, gravel and mud](https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud) | TinyWorlds | CC0 1.0 | gravel |
| [Breaking Rock](https://opengameart.org/content/breaking-rock) | themightyglider | CC0 1.0 | masonry breaking |
| [Cave In](https://opengameart.org/content/cave-in) | StarNinjas | CC0 1.0 | collapse |
| [tree chop fall thud](https://opengameart.org/content/tree-chop-fall-thud) | kheetor | CC0 1.0 | trees falling |
| [Glass Break](https://opengameart.org/content/glass-break) | Till Behrend | CC0 1.0 | large panes |
| [Explosion](https://opengameart.org/content/explosion-0) | TinyWorlds | CC0 1.0 | body of blasts |
| [Chunky Explosion](https://opengameart.org/content/chunky-explosion) | Joth | CC0 1.0 | roll of blasts |
| [Explosion somewhere far](https://opengameart.org/content/explosion-somewhere-far) | pauliuw | CC0 1.0 | far blasts |
| [Muffled Distant Explosion](https://opengameart.org/content/muffled-distant-explosion) | NenadSimic | CC0 1.0 | far blasts |
| [Dull explosion](https://opengameart.org/content/dull-explosion) | qubodup | CC0 1.0 | body of blasts |
| [Fireplace Sound loop](https://opengameart.org/content/fireplace-sound-loop) | PagDev | CC0 1.0 | burning wrecks |
| [Sound Effects Pack](https://opengameart.org/content/sound-effects-pack) | OwlishMedia | CC0 1.0 | one's own breath: single breaths of somebody who has just run |
| [Zipper](https://opengameart.org/content/zipper) | AntumDeluge | CC0 1.0 | the zip of the first-aid pouch |
| [Liquid Bottle Drink Set](https://opengameart.org/content/liquid-bottle-drink-set) | qubodup | CC0 1.0 | opening a can, drinking, the cap of a jar |
| [small metal clasp (open, close, switching)](https://opengameart.org/content/small-metal-clasp-open-close-switching) | sinny | CC0 1.0 | the latch and the lid of the medical box |
| [Fabric Rustling](https://opengameart.org/content/fabric-rustling) | Iochi Glaucus | CC0 1.0 | reaching into pouches |
| [Chips Bag Sounds](https://opengameart.org/content/chips-bag-sounds) | JumboSizedFish | CC0 1.0 | tearing and opening wrappers |
| [Various Paper Sound Effects](https://opengameart.org/content/various-paper-sound-effects) | Luckius | CC0 1.0 | winding and tearing a bandage |
| [Equipment Click](https://opengameart.org/content/equipment-click) | LFA | CC0 1.0 | pin and lever of a grenade, clicks of gear |
| [Tape Recorder Opening and Closing Sound Effects](https://opengameart.org/content/tape-recorder-opening-and-closing-sound-effects) | Spring Spring | CC0 1.0 | an auto-injector, latches |
