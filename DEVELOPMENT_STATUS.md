# Coastline GT · Milestone 3

This work continues main at `5ece9376c3d9e9905d134bb9aa49daec47c2615d`. The earlier milestone notes are retained below as a historical record.

## Playing Bellavista

Choose **Explore Bellavista** on the title screen for a direct start outside Veloce GT. The same world opens after the scripted pursuit. Direct access leaves the story completion flag untouched. Reloading the page shows **Continue free roam** once a profile exists. After escaping the pursuit, the title also offers bridge and pursuit replays and a two-click **New adventure** reset.

Stop the Aurex, press F, and walk toward the showroom. E opens the business or nearby conversation. An optional offer appears after about eight seconds of undisturbed exploration. Use Tab → Available jobs for an immediate choice. The starting wallet holds $750. A fare or delivery covers the difference to the $850 Pico. Use the garage to retrieve another car, preview work or repair damage.

| Input | Free roam |
| --- | --- |
| WASD or arrows | Drive or move relative to the camera. Sustained walking blends into a jog. |
| Shift / Space | Sprint or swim faster / jump on foot, brake hard in a vehicle |
| Mouse | Drag to orbit or click the scene to capture the pointer. Escape releases pointer lock. |
| F / E | Enter or exit a stopped car or boat / interact or accept an offer |
| H | Sound the horn |
| Tab | Open jobs, inventory, owned vehicles, wardrobe, recovery and controls |
| M | Select a destination on either city map. Use the sound button to mute in free roam. |
| Q / right mouse / left mouse / R | Equip the signal launcher / aim / fire / reload |
| X / G | Cancel the current activity / retry after failure |
| Escape | Close a panel or pause. Story controls still apply during the bridge drive and chase. |

The watercraft rental desk is on the waterfront. Board from the first pier. A rescue call includes access to a rescue craft. Slow down near the swimmer and again beside the return marker. F near the original berth returns the rider to the pier. Tab provides explicit recovery in an owned car when clear of activities and patrols.

## Simulation and presentation

- `Game.tick` hands control to `Roam` when the story pursuit finishes. The game retains its 120 Hz clock, interpolated view, route graph, renderer, wheels, road and audio. Movement mode, activity, police response and panel state are separate. Opening a panel suspends the world clock. Arrival, resume and impact events coordinate the systems. The Vite development object exposes `gt.roam`.
- `Terrain` and `Motion` integrate local Cartesian displacements and transport orientation across curved sections. The original road containment remains in the story. Free driving samples material, gradient and support at each wheel. A 16 m spatial grid indexes static collision boxes. The walker uses a 31 cm radius upright capsule against this height-field world, with a 37 cm step threshold. Dynamic vehicle and pedestrian tests use simplified footprints. Map recovery is manual.
- `Access` checks door anchors, alternate sides, nearby traffic and destination clearance. `View` drives a single occupant through the approach, sill and seat poses. The Aurex swaps shared vertex data between fixed and hinged index sets while opening. The other vehicles use a separate moving panel. The orbit camera probes the grid, shortens its arm near obstacles, and checks nearby vehicles on foot.
- `Driver` uses an original adult character built from CC0 MakeHuman and MPFB2 assets. See CREDITS.txt. The Meshopt GLB contains a 52-joint rig, two blink targets, textured PBR surfaces, 30,830 triangles at full detail and a 6,290-triangle cockpit mesh. Compatible parts share a skeleton. Locomotion is procedural. Distance drives gait phase, speed changes stride and support time, and two-bone IK uses sampled toe and lateral heights. A planted ankle retains its ground anchor through mid-stance. The pose adds pelvis motion, opposing shoulder swing, finger curl, breathing, head movement, jumping, landing compression and wet clothing. A contact shadow supplements the scene shadows.
- `Crowd` reuses the pavement graph, crossing phases and twelve appearance variants. Local simulation runs at 30 Hz with staggered perception and reduced distant pose updates. Reactions depend on proximity, sightlines, sound and individual delay. Short-lived relationships, shopkeeper and passenger roles, social groups, district goals and return-to-activity logic share the same population. The live pool is limited to 16 on Low and 32 otherwise.
- `Activities` schedules offers, passing vehicles, stranded drivers, roadside challenges, breakdowns and dropped cargo. It tracks fares, urgent rides, parcels, timed checkpoint races, speed gates, luxury car delivery, stunts, rescue, viewpoints and the optional bank pattern puzzle. A single job owns its timer, destination, passenger or rival, payout and cleanup. Two local reputation points unlock the priority courier job. District standing changes payouts and repeated race wins raise rival pace. `Wanted` uses five levels, last sightings, search, escalating units, a helicopter, detention and a fine. The signal launcher uses non-graphic impact particles, ammunition and reload time.
- `Panel`, `Map` and `Save` coordinate prompts, shopping, local inventory, discovery and navigation. Routes refresh at most about five times per second. The localStorage key is `coastline/bellavista/v1`. The profile records cash, savings, active and owned vehicles, modifications, clothing, passes, reputation, discoveries, completions, story completion and a safe asphalt location. Corrupt or incompatible data falls back to defaults. An issued serial and a paid serial guard job settlement. The save resumes in an owned car. Live missions, rentals, police, NPCs, positions of unattended vehicles and collision damage are session state.
- `Marina` supplies wave height, normal and velocity, and `Terrain.getWaterDepth(x,s,t)` samples the bottom in the same frame. Four immersion and relative-velocity samples drive active craft. Distant hulls use the existing lower-cost float routine. Submerged vehicles lose traction and sink. The player can escape, swim and wade back onto the beach. `Feedback` pools spray, wakes, ripples, marks, wet prints, surface debris, cones, bins, cargo, birds and sliding shop panels.

## Rebuilding the player asset

The GLB is included. Running the game needs no asset tools or third-party service. For an offline rebuild, copy `blender/build_driver.mts` to an empty working directory and use Node 24. The HumanForge runtime package and the CC0 asset repository are separate inputs. Run the following there and copy the resulting GLB to `public/models/driver.glb`.

```sh
npm pack humanforge@0.9.0
tar -xf humanforge-0.9.0.tgz
git clone --depth 1 --branch v0.5.0 https://github.com/abdulrehman043/humanforge source
npm install --ignore-scripts tsx@4.23.18 three@0.183.2 fflate@0.8.4 @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1 meshoptimizer@1.3.0 sharp@0.35.6
node_modules/.bin/tsx build_driver.mts driver.glb
```

## Verification

Run `npm ci`, `npm test`, `npm run build` and `npm run dev`. The two browser scripts require Playwright for Python and Chromium. They use the Vite development object. Supply the actual host and port printed by Vite.

```sh
python tests/pursuit.py --url http://localhost:5173 --frames 3 --swiftshader --screens ../drive
python tests/roam.py --url http://localhost:5173 --swiftshader --screens ../roam
```

- The Node tests include simulated driving from asphalt over a kerb, across grass and back, heading continuity on bends, climbing the mountain, ramp flight, jumps, alternate doors, stepping up, water entry, walking ashore, reactions to the horn, patrol deployment, arrest and escape, challenge gates, passenger and courier settlements, repeat cancellation, corrupted saves and generated entrance clearance. Tests that isolate mission state place the vehicle at checkpoints.
- The scripted browser drive covers the bridge, Port Azure, pursuit, hazards, blockade, free roam, capture, retry and restart. The free roam harness exercises moving views, vehicle access, sprinting, jumping, map dismissal, showroom purchase, garage changes, clothing, stamina, both powered craft, swimming, rescue, submerged escape and reloading. The business and rescue checks use staged positions and test funds. This leaves continuous door-to-door travel, every patrol layout, every storefront configuration and long sessions for additional playtesting.
- Reviewed successive browser frames from behind, beside and in front of the moving driver, including a 1280 × 720 sequence and a separate 864 × 486 orbit capture. The checks led to changes in arm phasing, toe-off, ankle locking, hand curl, airborne tuck and extension, entry geometry, camera blending, HUD placement, map dismissal, shoreline stepping and the watercraft collision check. A flat straight-line sample tracked the left ankle during the middle of stance. It stayed within 1 mm of its anchor over the measured intervals. This narrow check does not cover turns, uneven surfaces or the entire stride.

The release build passed with a chunk size warning. All 74 Node tests passed. The driver test loads the shipped geometry and rig with placeholder textures, checks foot stability through walking and jogging, verifies that the knee tuck relaxes before landing and checks the seated detail switch. Playwright used the actual textures. The bank check exercised deposit, withdrawal, the pattern puzzle, alarm and cancellation. A separate simulation tested the getaway payout.

### Performance

The same Chromium ANGLE Vulkan SwiftShader harness ran against the original main and the updated story drive at 640 × 360 on Low. Each row averages three draws after the first at that station, with a synchronous pixel readback. These are short software-renderer samples. The timing includes browser and rendering work. The last character-only change after this comparison varies the airborne pose by vertical velocity.

| Station | Original ms | Updated ms | Original calls | Updated calls | Original triangles | Updated triangles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Bridge at 1,550 m | 141.8 | 148.5 | 86 | 86 | 156,802 | 157,790 |
| Pursuit at 4,580 m | 229.7 | 237.8 | 156 | 156 | 294,728 | 295,716 |
| Escape at 12,425 m | 229.1 | 303.2 | 143 | 160 | 280,165 | 413,217 |
| Free roam at 12,830 m | 265.8 | 268.6 | 133 | 144 | 303,816 | 330,812 |

Boot to title went from 12.35 to 14.14 seconds. The largest regression here was the handoff at 12,425 m. The first synchronized draw at that location took 1,017 ms versus 312 ms on the original. Across eight pursuit retries the updated live JS heap after GC ranged from 44.12 to 44.48 MiB, versus 40.44 to 40.70 MiB originally. Updated Three.js counters stayed at 267 geometries, 54 textures, 157 programs and 60 scene children. GPU memory was unmeasured.

Separate warmed browser loops measured roughly 0.013–0.039 ms for a driver pose plus world matrices, 0.003–0.012 ms per route computation and 0.80–1.49 ms per forced scenery refresh across changing stations. These CPU timings exclude drawing. Some motion captures ran concurrently. The 30 and 60 FPS hardware targets are unverified and were not reached with software rendering.

## Remaining limitations and priorities

1. Animation is authored in code. There are no captured motion clips or facial performance recordings. Hair uses textured cards, folds are in the clothing mesh and textures, and alternate jackets are colour treatments. Hands, seat depth, soles, ankle reach and the cockpit detail switch can still show errors, especially when pivoting quickly, crossing a high sill or boarding from the passenger side. The camera uses sampled clearance and may pop in confined spaces.
2. Free roam removes the lane correction in the city. The original road-relative world frame and finite scenery are still in use. There are hard limits at the outer extents, approximate off-road heights, simplified collision boxes, and some decorative scenery has no collision. Not all distant ground or hillside geometry matches physics. Surface marks, knocked props and water spray are temporary visual effects.
3. Crowds have a limited local horizon. Sidewalk formations, avoidance, gestures, shop visits and reactions are approximations. Pedestrians or traffic can overlap or get stuck in tight spaces. Passing incidents and challengers use short scripted routes. Passenger boarding uses an interpolated approach. The same passenger can become visible again after unloading a district. The signal launcher has no damage or injury simulation.
4. Boats use four hull samples and share a simplified near-shore depth model. Jet-ski lift is driven by buoyancy. Rough impacts, cross-dock collision and transitions at steep shorelines need more testing. Swimming is confined to the surface. There is no diving, dedicated underwater rendering pass or fluid simulation.
5. Further work should include profiling on laptop and discrete GPUs, sustained play across districts and loading tests on slower networks. The production build warns about the size of the main JavaScript bundle. The GLB loads during startup. Early movement and newly visible materials can still incur shader work.

---

# Archive · Coastline GT · Milestone 2

This pass starts at `10d008f776bae9aed77bab1e8983a7a36e58fbb7` on main. The original mission and controller still own simulation. No new input bindings, purchases, on-foot control, missions or progression states were added.

## Environment

Bellavista now has 45 connected street segments totalling 8,382 m including the approach from the border. The previous 21 segments totalled 3,768 m. The main highway still runs 7,500 m to station 12,350. New streets append to the graph to preserve signal phases. Network, minimap, road surface, crowd graph and vehicle containment use the same centre lines. The northern loop gains about 33 m over two bends. Its grade and curvature start beyond the original streets.

| Area | Road coordinates (x, s) | Landmarks |
| --- | --- | --- |
| Port Azure | 0, 3684 | Casa Limone, floating piers, palm promenade |
| Waterfront | −214, 12723 | Rental office, jetties and moored boats |
| Downtown | 0, 12792 | Clock tower, fountain, gallery, offices and hotel |
| Residential | 316, 12937 | Planted frontages, villas and apartments |
| Beach | −214, 13015 | Boardwalk, wet sand, parasols, loungers and café |
| Industrial | 496, 12595 | Gantries, container stacks, garage and freight depot |
| Mountain | 0, 13464 | Cliff edge, overlook and return loop |

`Architecture.js` builds villa, pension, loggia, hotel, office, spire, gallery, loft, café and depot variants. Ground floors, balcony rails, downpipes, overhangs, roof decks, plant and shop fittings are instanced. `Materials.js` bakes a repeating window reveal occlusion, roughness and metalness texture. Upper rooms use a view-ray intersection with a unit box. The scan textures and two HDR skies are the existing CC0 sources in CREDITS.txt. The renderer uses ACES, Three's environment prefilter, a snapped shadow projection and a reduced, layer-filtered road reflection pass. The HDR motion-blur pass adds a small highlight halo.

The STRADA recording was a visual reference only. The first twelve seconds informed the broken-up asphalt sheen, tyre lanes, leaf edges and rock planting. The 15–21 s sequence informed the haze and warm light. Bridge edges and surface wear were reviewed against 22–30 s. The 38–59 s section informed the fan housings, service bands, lighting rhythm and town frontage. The reference retains finer canopy silhouettes, stronger light shafts and more photographic surface breakup.

## Milestone 3 integration

The world is built by `src/world/World.js`. In Vite development inspect `gt.world.kit`. All coordinates use metres. `place(out, x, elevation, s)` converts lateral offset and road station to Three world coordinates. World Y is elevation and `heading(s)` is the road frame yaw. Avoid treating station as negative world Z after the bridge.

- `kit.locations` holds 11 fitted ground floors and two viewpoints. Use `id` for saves. Each record has `type`, world `position`, `entrance`, `interactionRadius`, `npcSpawns`, `vehicleSpawns`, `recovery` and a nullable `interior`. Storefronts add `shopkeeper` and an ordered `approach` from the pavement. Each transform contains x, s, a world XYZ array and yaw. Vehicle spawns are road positions. Check occupancy before spawning.
- `Places.interiorContains(location, x, s, radius)` checks clearance for a circular walker in the ground-floor rectangle against walls, glazing, counters and fitted obstacles. Call it only for locations with an interior. Access uses a 2.9 m clear opening. Upper floors are visual. The existing driving controller keeps cars on streets. Free pedestrian collision and a player controller remain separate work.
- `vehicleAnchors(name)` in `FleetModels.js` returns driver, hinge, entry, seat and recovery offsets. Apply the vehicle root matrix, with local −Z forward. The doors remain part of the shell. Animating them will require separate panels. The player car uses the name `aurex`. Both traffic renderers use the same factory, with ten body variants across the kit. Parked vehicles use its LOD path. `blender/pack.sh` requires Blender 4.3 and gltfpack 1.3 on PATH and must run from the project root. The output retains named parts, local metres and vertex colours.
- `Humanoid.character()` constructs the detailed male base. `body(i, detailed)` selects six adult profiles and a second outfit palette for indices 6–11. Each has the same 17 joints, including hips, spine, chest, neck, head, paired legs, feet, upper arms, forearms and hands. Local +Z faces forward. Call `pose(mesh, {state, distance, time, blend, look, progress})` with travelled metres, seconds, blend weight, head turn and normalized action progress. Walk and run use two-link leg IK. Jump, turn, sit and entry are procedural poses. The controller must own root motion and synchronize entry with the vehicle.
- `kit.population.graph` contains one connected pavement graph per city. The two are separated by the motorway. The renderer pools 32 skinned actors, limited to 13 on Low. Navigation uses 128 m spawn cells, local neighbour buckets, signal phases, predicted traffic, perception delays and temporary reactions. Actor state resets outside the local simulation area. Use `kit.population.pedestrians` for active agents. Patrol.js drives the traffic horn flag, passes, breeze, surf, gulls and synthesized distant voices.
- `Marina.waterHeight(x, s, seconds)` shares the vertical wave phases with the bay shader. Use director clock time. `beachHeight(road, x, s)` samples the sand. `kit.boats` entries include type, mesh, x, s and a dock-side `boarding` transform. Four samples drive pitch, roll and vertical movement. Horizontal Gerstner displacement is visual. The original bridge sea retains the disaster wake shader.

## Checks and limitations

The production build passed. Vite reports a 931.88 kB main bundle, 280.85 kB compressed, above the default 500 kB warning threshold. The checked-in fleet kit shrank from 3,304,524 to 1,922,312 bytes. All 52 Node tests passed. They include both bridge starts, eight pursuit layouts, the five incidents, signal phases, the two pavement components, sight and sound responses, escape routing, skin weights, stance motion, shop approach clearances, 2,506 streaming updates in both directions and the actual compressed fleet with near, medium, far and damaged variants.

The browser drive used the development build, the original input harness and a fixed simulation clock. Chromium reached second-city free roam, passed capture, retry and full restart, and loaded the five dispatch clips. The separate camera inspection placed the driving rig in all six districts and inspected streets, the tunnel, piers, beaches and storefronts at walking height. It also tested the entrance and counter clearances on all 11 generated shop interiors. These are sampled views. Visual inspection led to changes to the fitted ground floors, tree and ridgeline placement, road sheen, commercial vehicles, shoulder seams and reflection breakup around the pontoons.

### Reproduction

Run `npm ci`, `npm test`, `npm run build`, then `npm run dev -- --port 5173`. With Python Playwright installed and Chromium on PATH, use a second terminal.

```sh
python tests/pursuit.py --swiftshader --frames 3 --url http://localhost:5173 --screens ../profile
python tests/environment.py --swiftshader --url http://localhost:5173 --screens ../districts
python tests/shots.py --swiftshader --url http://localhost:5173 --screens ../fleet
```

### Profile

Baseline and milestone measurements used Chromium ANGLE on CPU-only SwiftShader at 640 × 360, Low. Each station has a first draw followed by three timed draws with a blocking WebGL pixel readback. Calls and triangles are the renderer counters for the first of those three. These small samples include shader and software rasterization costs. They do not establish real-time GPU frame rates.

| Station | Baseline ms | M2 ms | Baseline calls | M2 calls | M2 triangles |
| --- | ---: | ---: | ---: | ---: | ---: |
| Bridge escape | 243.6 | 396.9 | 87 | 86 | 156,802 |
| Recovery | 451.6 | 788.6 | 114 | 116 | 214,290 |
| Port Azure | 491.2 | 1016.4 | 151 | 164 | 296,228 |
| City pursuit | 360.7 | 549.1 | 141 | 156 | 294,728 |
| Cliffs | 485.2 | 824.3 | 130 | 130 | 249,819 |
| Tunnel | 237.8 | 456.7 | 118 | 119 | 206,380 |
| Blockade | 239.2 | 511.3 | 115 | 112 | 194,625 |
| Bellavista | 433.3 | 613.5 | 105 | 133 | 303,816 |

Boot to title took 19.71 s before and 26.82 s after. The first recovery draw took 1057.7 ms before and 1363.8 ms after. Across eight retries the live JS heap after forced GC went from 52.53–52.78 MiB to 40.46–40.72 MiB. The final retry had 255 geometries, 44 textures, 135 programs and 58 scene children. Resource counts were stable from the third retry onward. This heap metric excludes GPU allocations and backing storage for typed arrays.

A Chromium sweep sampled 581 updates at 40 m intervals with rear coverage, across 256 populated 128 m cells. The instance records occupy 20.12 MiB. Stream updates alone took 1.3 ms at the median and 2.0 ms at the 95th percentile, peaking at 16.6 ms. The busiest pool reached 88.5% of capacity. The sweep excludes drawing, shader compilation and GPU buffer uploads.

### Remaining limits

- The denser scene takes longer to render on this software backend. The 30 and 60 FPS targets, VRAM usage, sustained driving performance, cold loads over the network, other browsers and audio mix still require hardware testing.
- Buildings use repeated panels and some shops share fittings. Upper-floor occlusion is baked per module. There is no full-scene light bake. The new assets use Meshopt geometry and a mipmapped sign atlas. Existing JPEG and HDR textures have not been transcoded to KTX2. Cells reuse instance buffers while keeping source transforms in memory. Long sightlines can still expose detail transitions.
- The people are stylized procedural meshes with shared poses. Close faces, fingers and hair are simpler than a scanned model. Sight tests approximate intervening buildings with road clearance. NPCs can clip props or each other, and foot planting is approximate during turns, height changes and transitions.
- Interior and approach data cover selected ground floors. Vehicle spawns need occupancy checks, and the future on-foot controller will need to resolve kerbs, scenery, stairs and moving actors. The car remains road-bound. There is no player boarding, buying or on-foot mode in this build.

---

# Milestone 1 archive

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
