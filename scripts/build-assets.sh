#!/usr/bin/env bash
# Regenerates every 3D asset with headless Blender (pip "bpy"): procedural generators first,
# then the importers that convert licensed third-party source models from blender/vendor/.
# Setup once:  python3.13 -m venv ~/.venv-blender && ~/.venv-blender/bin/pip install bpy==5.3.1
# Usage:       npm run assets            (or BLENDER_PY=/path/to/python bash scripts/build-assets.sh)
set -euo pipefail
cd "$(dirname "$0")/.."
PY="${BLENDER_PY:-$HOME/.venv-blender/bin/python}"
if ! "$PY" -c "import bpy" 2>/dev/null; then
  echo "bpy not importable with $PY – see header of this script" >&2
  exit 1
fi
# (generators/character.py is no longer built on its own: its gear parts are fitted onto the
#  Quaternius body by importers/operator_ubc.py, which imports it as a library)
for gen in arms gear props; do
  echo "== $gen"
  "$PY" "blender/generators/$gen.py" 2>&1 | grep -v -E "Draco|meshopt|INFO|^\s*$" || true
done
# weapons and their attachments: modelled, unwrapped and baked at 2048 px (a quarter of an hour each), then packed with pictures
# in three sizes. The unpacked ones stay in the cache: packing starts from them.
W=.asset-cache/weapons; mkdir -p "$W"
for w in kv7 vx9 m12 sr3 lr50 p9; do
  echo "== $w"
  OUT="$W" SIZE=2048 SAMPLES=12 "$PY" blender/generators/guns.py "$w" 2>&1 | grep -v -E "Draco|meshopt|INFO|^\s*$" || true
done
echo "== kit"
OUT="$W" SIZE=2048 SAMPLES=20 "$PY" blender/generators/kit.py 2>&1 | grep -v -E "Draco|meshopt|INFO|^\s*$" || true
cp "$W"/{w_kv7,w_vx9,w_m12,w_sr3,w_lr50,w_p9,kit}.glb apps/game-client/public/assets/weapons/
node tools/pack-glb.mjs --weapon apps/game-client/public/assets/weapons/{w_kv7,w_vx9,w_m12,w_sr3,w_lr50,w_p9,kit}.glb
# Licensed source models (blender/vendor/*/SOURCE.md) converted into game assets
for imp in blender/importers/*.py; do
  echo "== $(basename "$imp")"
  "$PY" "$imp" 2>&1 | grep -v -E "Draco|meshopt|MeshOptimizer|INFO|WARNING|^\s*$" || true
done
# smaller files for the web (meshopt)
for f in props/props props/gear; do node tools/pack-glb.mjs "apps/game-client/public/assets/$f.glb"; done
node tools/visual-manifest.mjs
node tools/manifest-sync.mjs
# every vehicle must pass the wheel check before it ships (renders: npm run validate:wheels)
echo "== wheel validation"
"$PY" -I blender/tools/validate_wheels.py --no-render 2>&1 | grep -v -E "Draco|meshopt|MeshOptimizer|INFO|WARNING|^\s*$"
echo "done – outputs in apps/game-client/public/assets/"
