# Coastline GT · Milestone 1

The recovery point is `a574c4d` on the original main history. The local branch `checkpoint/pre-pursuit-a574c4d` also points there.

## What changed

- The previous highway measured 3.2 km. `src/city/Network.js`, `src/world/Path.js`, the road mesh, streaming cells, map and navigation now share a 7,500 m route from station 4,850 to 12,350. Eight bends connect the interchange, freight yards, cliffs, 1,125 m tunnel, coast and interception run. The blockade is at 12,065.
- The bridge and city had different vehicle renderers. Both now use `src/vehicle/FleetModels.js` and the original Blender kit in `public/models/coast.glb`. It includes nine road vehicle types and a helicopter. Shared materials, screen-size detail selection, moving wheels, emergency lighting and damage variants support close shots. Rebuild with `blender -b -t 3 -P blender/make_coast.py`.
- `src/vehicle/Dynamics.js` and `src/config.js` handle steering, grip and suspension. The Aurex, bridge escape, ten-second grace period, alert and dispatch remain in the original mission flow.
- In `src/city`, Fleet coordinates police roles and delayed steering. CrashRig takes control of impacted vehicles so navigation cannot overwrite crash motion. It resolves swept compound contacts at 120 Hz. Incidents reserves actors and advances all five encounters by progress and contact. Earlier layouts omitted events by seed. The final gap between props now contains a movable police vehicle. Pursuit waits for the crash sequence before releasing the player into Bellavista.
- Direction controls pursuit shots, interruption, reduced motion and playback speed. Camera and MotionBlur handle cuts. Actors, Materials and `src/audio/Patrol.js` handle debris, sparks, fire, reflections and impact sounds.

## Targeted refinement after 318008d

- Crossing now passes a recovery heading to Dynamics. Landing suppresses duplicate wheel impulses and overlapping camera vibration, with progressive grip and extra damping. Tests at 210, 250 and 310 km/h across 30, 60 and 144 Hz check contact, settling and reset.
- Rebuilt the passenger fleet with spline-shaped sections, swept ends and crowned roof profiles. Reviewed 24 angles in the active renderer. Commercial vehicles retain their previous designs.
- Fleet cycles through rear, side, rear-quarter, box and rolling interceptions. Committed aim lets the driver dodge. Eight full-throttle runs reached the city in 102.31–104.51 seconds with 2–6 tactical contacts each. A full three-unit box formed in one layout. Traffic and evasion can break the formation.
- Direction now runs five beats over 4.72 seconds with an interruptible preview and peak 0.22× playback. Run `node tests/realtime.mjs` for a monotonic clock check. The five sequences measured 4.712–4.725 seconds in paced simulation. Browser frames were captured separately. The tunnel sequence emphasizes scraping along the divider.
- 42 tests and production build passed. Chromium completed the route, capture and restart. Eight retries retained the same GPU resource counts as the earlier run. SwiftShader synchronized means were 325.7 ms for city chase, 265.9 ms for highway entry, 370.2 ms for rockfall and 308.4 ms for impact. The first two were slower than previously measured. The CPU-only machine had concurrent test activity. Hardware FPS remains unverified.

## Original verification at 318008d

`npm test` passed 40 tests. `npm run build` passed with a Vite size warning for the 834 kB main chunk (244 kB gzip). Eight full-throttle fixed-clock runs finished all five encounters in 92.72–94.10 seconds of highway playback. Cutaways occupied 10.57–11.18 seconds. These times include slow motion and exclude rendering delays.

Chromium reached the bridge jump, pursuit, explosion and peaceful second city. Capture, retry and full restart passed. Eight retries held at 209 geometries, 42 textures, 116 programs and 58 scene children. The live JS heap after collection ranged from 52.55 to 52.67 MiB. The rendered checks included four vehicle angles, incident cameras and a second pass over revised truck and civilian meshes.

With Vite running on port 3000 and Python Playwright installed, repeat the browser checks with

```sh
python tests/pursuit.py --swiftshader --frames 3 --url http://localhost:3000 --screens ../profile
python tests/shots.py --swiftshader --url http://localhost:3000 --screens ../verified
```

| Chromium SwiftShader, 640 × 360, Low | Original | Milestone 1 |
| --- | ---: | ---: |
| Boot to title | 16.88 s | 18.23 s |
| First city entry draw | 1,001.9 ms | 944.1 ms |
| City chase | 302.8 ms | 290.4 ms |
| Highway entry | 276.0 ms | 234.9 ms |
| Rockfall | 433.7 ms | 448.3 ms |
| Blockade impact | 241.2 ms | 344.5 ms |

The last four rows average three synchronized draws with readback. The entry stations match. The later encounters moved and their framing changed. Reusing lighting shaders reduced an intermediate 4.9 s city entry stall. The profile preceded minor cab and hatchback mesh corrections.

## Limits and next integration

The art remains stylized. The GLB uses shared geometry without Draco or meshopt compression. The crash solver approximates body contacts and uses authored truck and rock paths, bounded stunt impulses and localized damage. Small fragments are visual. Input or danger can cancel shots. The runs cover eight layouts, not every possible player route. Hardware frame rates, listening quality and other browsers remain unverified. Profile cold loading and the more expensive blockade on a physical GPU before increasing traffic density.

Future city work can extend the Network graph and Scenery cells while preserving the pursuit handoff and crash authority. City redesign, pedestrians and on-foot gameplay remain outside this milestone.
