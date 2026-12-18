# Universal Animation Library (Standard, free)

| Field | Value |
|---|---|
| Author | Quaternius (quaternius.com) |
| Source | https://quaternius.itch.io/universal-animation-library (free "Standard" upload; the paid Pro and Source editions were not downloaded) |
| License | CC0 1.0 Universal (public domain dedication), see `License.txt` from the package |
| Downloaded | 2026-12-18 via the itch.io "download for free" flow |
| Package | `Universal Animation Library[Standard].zip`, sha256 `cc73fc4e495b82958207316596317a3f40b9fa38065bde1027937452da537724` |
| File | `UAL1_Standard.glb` (from `Unreal-Godot/`, unchanged), sha256 `69591853d817488edaa8fd9bf8fc1d821eaeaf789f8627b3cd23b41c4ed67997` |

43 in-place clips on the same 65-bone skeleton as the Universal Base Characters. The build keeps
the locomotion, crouch, jump, hit and death clips and the pistol clips (for the hand pose); see
`blender/importers/operator_ubc.py`. There are no rifle, strafe or backpedal clips in the free
edition: the client turns the lower body toward the movement direction, plays clips in reverse
for backpedal and drives the arms to the weapon with IK.
