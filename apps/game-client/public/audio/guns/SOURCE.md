# Sounds of the weapons

`bank.mp3` holds every shot (near, far, suppressed) and what the hands do with a weapon: magazine out and in, bolt, slide and
pump, shells, a magazine that misses the well, a trigger pulled on nothing. `src/content/gunSounds.json` says where in it each clip
lies, `audio/gunSounds.ts` plays them. Built by `tools/audio/guns.py` from the recordings below: cut, slowed down or sped up,
filtered, layered, levelled by loudness; mono, 44.1 kHz, 112 kbit/s MP3. Nothing in it is synthesised.

No recording of a suppressed weapon with a clear licence was found. The suppressed shots are the recordings of the open ones with the
hard front and the high part taken away and a recorded bolt over them.

Everything is under CC0 1.0 (public domain); no credit is required, it is given here and in Settings, Credits all the same. The
weapons of the game are invented: which recording stands for which is in the script alone. Downloads and checksums:
`content/asset-library.json`, entries `oga:*`.

| Recording | By | Licence | Used for |
|---|---|---|---|
| [The Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) | Ben Jaszczak, Brian Nelson, Kevin Heras, Matthew Nanney | CC0 1.0 | every shot: near, far and (filtered) suppressed |
| [Gun reload sounds](https://opengameart.org/content/gun-reload-sounds) | SpringySpringo | CC0 1.0 | magazines, bolts, the pump |
| [2 Gun Reloads](https://opengameart.org/content/2-gun-reloads) | StarNinjas | CC0 1.0 | magazines |
| [Shotgun Reload Sound effects](https://opengameart.org/content/shotgun-reload-sound-effects) | zer0_sol | CC0 1.0 | shells into the tube, the pump |
| [Handgun Reload Sound Effect](https://opengameart.org/content/handgun-reload-sound-effect) | zer0_sol | CC0 1.0 | the pistol: magazine and slide |
| [Gun reload, lock or click sound](https://opengameart.org/content/gun-reload-lock-or-click-sound) | pauliuw | CC0 1.0 | the trigger on an empty chamber |
| [equipment clicks III](https://opengameart.org/content/equipment-clicks-iii) | LFA | CC0 1.0 | a magazine that misses the well |
