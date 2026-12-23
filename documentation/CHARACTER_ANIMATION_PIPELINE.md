# Character and animation pipeline

Status: v1.1 Milestone A. Third-person operators are built from external CC0 packages
("asset first") and finished by our scripts; first-person arms and weapons are still our own
Blender generators, with one CC BY rifle. This page says where each part comes from, how it is
built, how the game drives it per frame, and what is still open.

## 1. Sources

| Part | Source | License | Where |
|---|---|---|---|
| Body + 65-bone skeleton | Quaternius **Universal Base Characters** (Standard, free edition), male body | CC0 1.0 | `blender/vendor/quaternius-ubc/` (+ `SOURCE.md` with package hash) |
| Animation clips | Quaternius **Universal Animation Library** (Standard, free edition), 43 clips on the same skeleton | CC0 1.0 | `blender/vendor/quaternius-ual/UAL1_Standard.glb` |
| Clothing shells, gear, faction looks | our scripts (`blender/importers/operator_ubc.py`, gear from `blender/generators/character.py`) | project-original | |
| First-person arms | `blender/generators/` (procedural, `arms.glb`) | project-original | |
| Weapons and attachments | 5 procedural weapons, 2 attachments and the kit of sights, optics and muzzle devices; KV-7 and vertical grip from "AR-15 3D Model" by Ace 3D | project-original / CC BY 4.0 (credited in Settings → Credits) | `blender/generators/weapons.py`, `blender/generators/kit.py`, `blender/importers/ar15.py` |

Paid editions (UBC Source, UAL Pro/Source) were not downloaded. Every package hash is in its
`SOURCE.md`; the license register is `content/ASSET_LICENSES.md`.

## 2. Build (Blender, headless `bpy`)

`python blender/importers/operator_ubc.py` → `apps/game-client/public/assets/characters/operator_ubc.glb`
(2.2 MB) and `_report_ubc.json`.

1. Import the UBC body and the UAL library. Both use the same skeleton, so **no retargeting** is
   needed for these clips.
2. Keep 14 of 43 clips: `Idle_Loop, Walk_Loop, Jog_Fwd_Loop, Sprint_Loop, Crouch_Idle_Loop,
   Crouch_Fwd_Loop, Jump_Start, Jump_Loop, Jump_Land, Death01, Hit_Chest, Hit_Head,
   Pistol_Idle_Loop, Roll`.
3. Clothing: shells copied from the body surface by skin-weight region (shirt, sleeves, trousers,
   boots, gloves), smoothed and pushed out along the normals. They keep the body's skin weights and
   deform with it; body skin under them is deleted.
4. Gear: helmets, vests, masks, headsets... from the procedural operator, fitted to this body
   (`head_fit`, `chest_fit` in the report) and parented to bones. Names `v_<kind>_<style>` let the
   client switch per faction look.
5. One shared material for clothes and gear: each kit mesh stores its colour slot in UV2
   (`u = (slot + 0.5) / 16`, 15 slots: skin, cloth, pants, vest, helmet, glove, boot, accent,
   reflect, visor, hair, detail, eye, pouch, sclera). The client paints a 16×1 palette per look.
6. Budget (from the report): 22,414 triangles in total, 15,674 for body and clothes, 6,064 for all
   gear variants together (a single look shows a fraction of them).

## 3. Runtime (client)

Loader: `apps/game-client/src/engine/skinning.ts`. Rig: `apps/game-client/src/engine/characters.ts`.

- Clips are sampled once at load (30 fps) into flat per-bone arrays. Characters do **not** use
  Babylon animation groups; each rig blends samples itself, which keeps per-character cost low and
  leaves room for the layers a shooter needs.
- Two draw calls per character: skin (head, neck, forearms) and the merged kit mesh.

### Animation graph (per frame, in order)

```
locomotion blend ─► leg yaw ─► pelvis offsets ─► spine aim ─► weapon placement ─► arm IK ─► finger pose
  idle/walk/jog/      toward      slide drop,      pitch/yaw    hip ↔ ADS anchor,   two-bone    from
  sprint/crouch/      movement;   landing dip      spread over  swap dip, recoil    IK to       Pistol_Idle
  crouch-walk/air     backpedal                    5 bones      kick                grip_R /    hand pose
                      = reverse                                                     grip_L
                      playback
death: Death01 clip, or Havok ragdoll (all six graphics profiles allow ragdolls)
```

| Layer | Rule |
|---|---|
| Locomotion | Target weights from speed and state: air if not grounded (and not mantling); crouch idle↔walk by speed / 1.2 m/s; sprint when sprinting above 3 m/s; idle below 0.35 m/s; walk↔idle up to 2.2 m/s; jog↔walk above. Weights ease at 10/s and are normalised. Clip rate follows speed against each clip's natural speed (walk 1.7, jog 4.4, sprint 7.0 m/s). |
| Leg yaw | The clips only run forwards. The lower body turns up to ±1.25 rad toward the movement direction; beyond 112° (90° when already backpedalling) the clip plays in reverse. |
| Spine aim | Aim pitch and yaw are spread over spine_01..Head with fixed shares (yaw 0.22/0.24/0.30/0.10/0.14, pitch 0.12/0.18/0.30/0.16/0.24). |
| Weapon | Placed in world space between a hip anchor and an ADS anchor by the aim amount; dips while swapping, kicks back when firing. |
| Arms | Two-bone IK (upper arm + forearm) onto the weapon's `grip_R` and `grip_L` points; the hands take the grip rotation. The target is the middle of the closed fingers (`CharacterFactory.grasp`, measured on the hand pose), not the wrist: until 0.9.4 the wrist lay on the grip and the hand stood open in front of it. |
| Carry | `RigState.carry` 0 to 1: nothing to shoot at. Long guns lie low across the body with the muzzle down, a pistol in both hands before the belt. Used in the menu and the results. |
| Death | `Death01` blended in, or a Havok ragdoll with an impulse at the hit joint (head or chest). |

Hit names: the game's hit and ragdoll joints (`j_head`, `j_chest`, `j_hand_R`, ...) map to UBC bones
in `JOINT_BONE`, so game-core hit zones did not change when the body did.

Exported but not used yet: `Jump_Start`, `Jump_Land`, `Hit_Chest`, `Hit_Head`, `Roll` (planned:
landing and flinch additives, parachute landing roll for Battle Royale).

## 4. Attachment sockets (weapons)

Every weapon GLB carries empties the client reads as points (`t.points.*`); the gunsmith mounts
attachments on them and the rigs put the hands on them.

| Socket | Used for |
|---|---|
| `optic_mount` | red dot, holo and Ranger 3x; the LR-50 carries its scope there from the start |
| `iron_rear`, `iron_front` | folding, ghost ring and notched iron sights (`IRONS` in `engine/sightLine.ts` says which weapon wears which). An optic replaces them |
| `muzzle_mount` | compensator, suppressor, flash hider. Every device brings its own `muzzle` point, where flash and tracer start; a weapon's own `tip` is hidden under it |
| `under_mount` | vertical / angled grip; the left hand moves to it |
| `laser_mount` | laser module |
| `mag` (node), `mag_end` | magazine, animated on reload; extended and quick magazines lengthen the weapon's own one at `mag_end` |
| `grip_R`, `grip_L` | right and left hand targets (viewmodel and third-person IK) |
| `muzzle`, `eject`, `sight` | muzzle flash and tracer start, shell ejection, the point the eye looks through |

### Sight picture

Sights, optics and muzzle devices are one kit with one texture set (`blender/generators/kit.py` →
`assets/weapons/kit.glb`). Three rules keep the target visible with any combination:

1. **The eye sits where the glass has the right size.** `SIGHTS` (`engine/sightLine.ts`) gives every sight a
   share of the picture's height; `eyeDistance` turns that and the field of view into the distance from the
   eye. The raised weapon turns around the eye, not around the hand, so sway, recoil and quick turns move
   the picture as a whole and never pull front and rear sight apart.
2. **The window is kept free.** `SightGlass` (`engine/optics.ts`) first draws an invisible pane into the depth
   buffer: no part of the weapon can appear inside the glass, whatever is mounted in front of it.
3. **The lit mark has no place on the glass.** It is drawn by viewing direction, along the barrel, like a real
   collimated sight: it always shows where the bullet goes. Its colour is a setting (Settings → HUD).

`tests/unit/sights.test.ts` draws every weapon with every optic and muzzle device from the player's eye in three
screen formats and at three fields of view and fails if anything covers the window or the space above the front
post. Pictures from the running game: `node tools/look/sights.mjs`.

Convention in Blender: forward −Y, up +Z, optic rail at the origin; the glTF export converts to the
game's axes. New weapons from external packs need these empties added by an importer, as
`blender/importers/ar15.py` does for the KV-7.

Character sockets: gear is parented to UBC bones (`Head`, `spine_03`, `pelvis`, ...) in the build
script; the weapon is not parented to a hand bone but placed in world space and the hands follow it
(IK), which keeps first and third person consistent.

## 5. Mixamo (terms check)

Not used. Downloading needs an Adobe ID, which only the owner can create and sign in with; nothing
here stores or asks for credentials. The Adobe Mixamo FAQ (helpx.adobe.com/creative-cloud/faq/mixamo-faq.html)
could not be read: after the host was allowed in the network policy, Adobe's CDN answered
`403 Access Denied` to the download client (2026-12-18). Its terms are therefore **not checked**
in this session, and the block is not worked around. Until they are, no Mixamo file goes into the repository. If the owner
wants Mixamo clips later: they download them with their own account, we read the FAQ terms first,
and the clips are retargeted to the UBC skeleton (bone-name map + rest-pose correction in Blender).

## 6. Open items

1. First-person arms are still procedural: the UBC arms (sleeve shell + glove) cut at the shoulder
   would match the third-person look.
2. No rifle-specific clips in the free UAL edition: aiming poses come from IK; strafing is leg yaw
   on forward clips. A rifle strafe set would look better at walking speed.
3. Female body (UBC has one) and more heads for faction variety.
4. Landing, flinch and roll clips (exported, not used).
5. Weapon pack from external sources: the 3dassets.dev FPS pack weapons were judged a small step
   up only (blocky receivers, see `content/ASSET_LICENSES.md`); still looking for better CC0 guns.
