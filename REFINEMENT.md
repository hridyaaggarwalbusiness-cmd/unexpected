# Coastline GT refinement

The starting point is [53e13af](https://github.com/hridyaaggarwalbusiness-cmd/unexpected/commit/53e13af2ee20676152aca2977a2ddc78c1ea1b34). The bridge, ship, collapse sequence, driving simulation, highway incidents and city road network still use the existing game systems. See the [controls](README.md#bellavista-free-roam) and [asset credits](CREDITS.txt).

## Changes

**Water and shoreline**

The active harbour uses a camera-centred grid. Six travelling waves share parameters with the four-point buoyancy solver. Surface normals account for horizontal displacement. Ripples use three scales of a locally generated mipmapped wind texture. The depth pass samples a resolved colour and depth copy to refract submerged objects. The fallback uses shoreline bathymetry, transparency and sky reflections. The bridge has a separate sea level and retains the ship wake and impact rings.

A pool of 192 impulses writes displacement and foam into a 160 or 256 pixel square render target. Hulls, swimmers, tyres and impacts feed the pool. Wet sand has a varying roughness boundary and fading tread impressions. The planar capture uses a reduced layer set with a half-resolution cap. Large movements and camera cuts can force a refresh.

**Movement and police**

The existing 120 Hz simulation and interpolated poses now support obstacle probes on both shoulders, camera arm shortening, alternate door checks and a two-handed grip solver. A camera ray selects the aim point. Checks from the body to the muzzle and from the muzzle to the aim point account for cover. Officers use traffic lanes, the last sighting, doorway approaches, cover and controlled shooting intervals. Arrest needs an officer within reach and a slow, unarmed target.

**Places and equipment**

The map uses plain location labels. Boats and jet skis are available at their berths. Food and first aid can be used immediately or saved. Try on individual jackets, trousers, outfits and accessories before paying. At the bank, walk up to the lit terminal to begin the challenge. Collect the cash, escape the police and reach the depot. Existing version 1 browser saves are supported.

The shipped compressed fleet models have extra close-up trim. Scenery, interiors and crowd props share instanced geometry or pooled rigs. The scene adds contact shade, surface wear, illuminated fixtures and crowd reactions. Gunshots, the alarm and interior effects use the existing Web Audio mixer.

## Validation

The Playwright runs used system Chromium with WebGL 2 through ANGLE SwiftShader in a CPU-only Linux workspace. The staged suites use the development build, fixed simulation steps and rendered frames. They can set positions, mission goals and balances to isolate behaviours. The route checks do not establish that every journey was manually driven.

| Check | Observed result |
| --- | --- |
| Node | The 88-test suite passed during development. A later run exposed a non-finite pose when the tilt was initially undefined. The default tilt fix passed the isolated driver regression. The final full rerun was interrupted by loss of the workspace. |
| Bridge and highway | The drive reached Bellavista after the ship impact, collapse, jump, landing, five pursuit incidents and evasion. Separate checks covered slow launches, falling, timeout, capture, retries and restart. A monotonic clock measured 4.716–4.727 s for each of the five highway sequences, with five beats apiece. |
| Driving and movement | A thin wall stopped the car from 80 m/s with one impact. Reverse and the alternate door both worked. Checks also covered walking, sprinting, jumping, manual camera input and repeated entry and exit. |
| Police | Equip, aim, fire and reload used browser inputs. Responders left cars, approached and fired. Health went from 100 through 87, 74, 61, 48, 35, 22 and 9 to 0, then recovered to 100. A separate surrender produced one $120 fine. |
| Shops and activities | All 11 staffed locations were visited. Checks covered representative purchases, clothing previews, vehicle retrieval, bank deposits and withdrawals, the terminal challenge, all 12 activity types, failure, retry, cancellation and persistence after refresh. |
| Waterfront | Both craft accelerated, a swimmer boarded from the water, rescue paid out and a car sank after crossing the sand. After fixing the shared clock order, a GPU wake readback contained both displacement and foam with no WebGL error. The depth pass also ran with motion blur set to High and Off. |

## Performance

The comparison used Chromium, SwiftShader and a 640 × 360 viewport. The production run held W in free roam. After 14 warm-up callbacks, the next 32 requestAnimationFrame intervals averaged 538.0 ms before and 557.8 ms after, or 1.86 and 1.79 callbacks per second. GPU backpressure can skip a draw. A single short run cannot establish a hardware frame rate.

The table reports median milliseconds per synchronized draw. Each Low-detail viewpoint had four warm-up draws and eight samples. The harness read one pixel after each frame to wait for outstanding WebGL work. Counts include auxiliary passes.

| View | Before, ms | After, ms | Before, triangles | After, triangles |
| --- | ---: | ---: | ---: | ---: |
| Downtown | 1,015.5 | 991 | 277,186 | 298,578 |
| Beach | 389 | 342 | 293,348 | 227,550 |
| Shoreline | 332.5 | 314 | 278,664 | 220,352 |

These measurements compare the starting revision and [the tested refinement](https://github.com/hridyaaggarwalbusiness-cmd/unexpected/commit/e4abc8a0a08c515e6b37972942af6bfcba9ba549). The subsequent adjustment reduces distant water geometry, drops shadow resolution under sustained load and skips planar capture on the most constrained tier. Its quality selection logic was checked separately. The cloud environment failed before a fresh browser run could verify its visual effect and performance.

Run `python tests/free_performance.py --url http://127.0.0.1:4173` against a production preview and `python tests/coastal_performance.py` against the development server on port 5173. Pass `--swiftshader` to reproduce the software path. See [build and test](README.md#build-and-test) for prerequisites.

## Limits

Hardware GPU performance, the 30 and 60 FPS targets, long sessions and subjective audio balance remain unverified. The water approximates seabed depth outside the detailed beach and local wakes do not feed back into the hull solver. Shop mirrors use environment lighting. Clothing uses the existing rig and garment silhouettes. Officers can hesitate around tightly packed obstacles. The production JavaScript bundle still exceeds Vite’s size warning threshold.
