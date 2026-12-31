#!/bin/sh
# Run at repository root with Blender 4.3 and gltfpack 1.3 on PATH.
set -eu
blender -b -t 3 --python-exit-code 1 -P blender/make_coast.py
# FleetModels consumes mesh-local metres and looks up each part by name.
gltfpack -i public/models/coast.glb -o public/models/coast.packed.glb -kn -kv -noq -cc -ce ext
mv public/models/coast.packed.glb public/models/coast.glb
