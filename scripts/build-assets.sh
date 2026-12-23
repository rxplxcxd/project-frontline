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
for gen in weapons kit gear props; do
  echo "== $gen"
  "$PY" "blender/generators/$gen.py" 2>&1 | grep -v -E "Draco|meshopt|INFO|^\s*$" || true
done
# Licensed source models (blender/vendor/*/SOURCE.md) converted into game assets
for imp in blender/importers/*.py; do
  echo "== $(basename "$imp")"
  "$PY" "$imp" 2>&1 | grep -v -E "Draco|meshopt|MeshOptimizer|INFO|WARNING|^\s*$" || true
done
# smaller files for the web (meshopt; the kit's baked surfaces as WebP)
for f in props/props props/gear; do node tools/pack-glb.mjs "apps/game-client/public/assets/$f.glb"; done
node tools/pack-glb.mjs --textures apps/game-client/public/assets/weapons/kit.glb
node tools/manifest-sync.mjs
# every vehicle must pass the wheel check before it ships (renders: npm run validate:wheels)
echo "== wheel validation"
"$PY" -I blender/tools/validate_wheels.py --no-render 2>&1 | grep -v -E "Draco|meshopt|MeshOptimizer|INFO|WARNING|^\s*$"
echo "done – outputs in apps/game-client/public/assets/"
