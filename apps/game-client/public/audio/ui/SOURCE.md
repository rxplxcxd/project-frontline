# Interface sounds

Loaded at start (`audio/audio.ts → loadSamples`) and played on the interface bus; the synthesised
stand-ins in `audio/synth.ts` play until they are decoded or if a file fails to load.

| File | Source file | Pack | Used for |
|---|---|---|---|
| `click.wav` | `click_002.ogg` | Kenney Interface Sounds | buttons, segmented controls |
| `tick.wav` | `tick_002.ogg` | Kenney Interface Sounds | touch toggles, editor selection, sliders |
| `select.wav` | `select_002.ogg` | Kenney Interface Sounds | weapon slot change, layout slot, key capture start |
| `confirm.wav` | `confirmation_002.ogg` | Kenney Interface Sounds | Save, key bound |
| `back.wav` | `back_002.ogg` | Kenney Interface Sounds | Cancel, resets |
| `drop.wav` | `drop_002.ogg` | Kenney Interface Sounds | editor: control dropped / resized |
| `toggle.wav` | `toggle_002.ogg` | Kenney Interface Sounds | editor: visibility, hidden-button chips |
| `open.wav` | `open_002.ogg` | Kenney Interface Sounds | editor / test mode open |
| `close.wav` | `close_002.ogg` | Kenney Interface Sounds | editor / test mode close |
| `error.wav` | `error_004.ogg` | Kenney Interface Sounds | refused actions |
| `switch.wav` | `switch3.ogg` | Kenney 51 UI Sound Effects | preset applied |

**Kenney Interface Sounds** — Kenney (kenney.nl), CC0 1.0 (`License.txt` in the archive), taken from
the OpenGameArt mirror https://opengameart.org/content/interface-sounds (kenney.nl itself refused the
download from this build machine).
**Kenney 51 UI Sound Effects (Buttons, Switches and Clicks)** — Kenney Vleugels, CC0 1.0 (OpenGameArt
page https://opengameart.org/content/51-ui-sound-effects-buttons-switches-and-clicks; readme: free for
personal and commercial use).

Changes: converted from Ogg Vorbis to mono 16-bit 22.05 kHz WAV with ffmpeg (decodes everywhere,
including iOS Safari, which cannot decode Ogg); no other edits. Archives and checksums: asset manager
cache, entries `url:kenney-interface-sounds` and `url:kenney-ui-sfx-51` in `content/asset-library.json`.
