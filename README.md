# COASTLINE GT

Drive the AUREX V12 across a 3.2 km suspension bridge at sunset, explore Port Azure and follow the coast to Bellavista. Cycle through three cameras and eight seeded layouts. The notes below include spoilers.

## Bellavista free roam

Choose **Explore Bellavista** for direct access, or escape the police in the story. Stop the car and press **F** to get out. Jog with **WASD**, hold **C** to walk or **Shift** to sprint, and press **Space** to jump. Drag the mouse to look around. The camera recentres behind the moving character. Use **E** for conversations and shops, **Tab** for activities, inventory and recovery, and **M** to mark a destination. The controls table below describes story mode. Accept a job to track it, press **X** to cancel or **G** to retry a failed job. Use **B** when the recovery prompt appears. Walk onto a pier and press **F** near a speedboat or jet ski. You can board from the water too. Press **E** at a shop, choose an item and confirm the purchase. Press **Esc** to close a menu.

On foot, press **Q** to draw or holster the pistol, hold the **right mouse button** to aim, click the **left mouse button** to fire and press **R** to reload. Stop and hold **Z** to surrender when officers approach. To escape, break sight and move away from the last place police saw you.

See [Refinement and validation](REFINEMENT.md) for the current test results and limitations. [Milestone 4](DEVELOPMENT_STATUS.md) records the earlier build and driver asset sources.

## Run

Use a WebGL 2 desktop browser with hardware acceleration and a keyboard. Development requires Node 20.19+ or 22.12+ and npm. The project was tested with Node 24.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Press **W** to launch, or **Enter** to start at idle. Sound unlocks on the first interaction. Drive to the waterfront at the far end. Use Controls or the pause menu to select Reduced motion, motion blur and effects quality. These preferences are saved locally when available.

| Key | Action |
| --- | --- |
| W / ↑ | Accelerate |
| S / ↓ | Brake, then keep holding for reverse |
| A / D or ← / → | Steer |
| Space | Handbrake |
| C | Cycle chase, low sports and bonnet views |
| R | Restart the full drive, or skip a fall and retry the emergency |
| Enter after failure | Retry the emergency from the bridge checkpoint or retry the pursuit in Port Azure |
| Escape | Pause or resume |
| M | Mute or unmute |
| F3 | Show frame timing, geometry, telemetry and internal resolution |

For a lane change at motorway speed, hold a direction for around three quarters of a second, then release as the car enters the next lane. Briefly apply the handbrake while steering to break rear grip. Release it and ease the steering back to recover. In town, slow to about 40 km/h before a right-angle turn. Steer through the junction and release once the bonnet points down the new street.

## Build and test

```sh
npm test
npm run build
npm run preview
```

The build is self-contained under `dist/`. Serve that directory at the site root over HTTP. After building, you can also serve it with `python -m http.server 4173 --directory dist`. The included `firebase.json` points Firebase Hosting at the same directory. There is no Firebase project binding or deployment credential in the repository.

The optional browser suite uses Python Playwright and Chromium. With the development server listening on port 5173, run the following in a second terminal. It uses the system Chromium if installed and otherwise uses the Playwright browser.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py --screens ../captures
python tests/benchmark.py --frames 6
python tests/stages.py --frames 6
python tests/pursuit.py --frames 5 --screens ../pursuit
python tests/shots.py --screens ../shots
python tests/roam.py --screens ../roam
python tests/response.py --screens ../response
python tests/activities.py
python tests/coastal_performance.py --screens ../coast
```

Use `--swiftshader` for a CPU-only WebGL check. The integration suite runs actual key events and advances the fixed simulation between stills. Exterior shots and the bridge overview use a separate inspection camera. For real frame timing, use F3 in an ordinary tab or run `python tests/performance.py --url http://127.0.0.1:4173` against a production preview. The performance script uses regular browser timing and no game debug API.

## Measured handling

| Straight-line check | Simulation result |
| --- | ---: |
| 0–100 km/h | 3.41 s |
| 0–200 km/h | 9.18 s |
| 0–310 km/h | 24.30 s |
| 250 km/h to rest | 5.13 s over 175.90 m |
| Reverse limit | 30 km/h |

The Node suite checks repeatability at 30, 60, 90 and 144 display updates per simulated second. It also checks lateral grip, reverse engagement, impact containment, all four wheel contacts, a 20 m gap and landing, restart and the one-shot progress marker. These are fixed-step simulation measurements. They do not measure GPU throughput.

## Performance checks

All figures here are Chromium on CPU-only SwiftShader. Hardware-accelerated frame rates remain unverified.

See [milestone 2](DEVELOPMENT_STATUS.md) for the latest measurements.

### Historical Port Azure to Bellavista results, version 0.5

Run `python tests/pursuit.py --swiftshader --frames 5` against the development server for the controlled drive. Use `--hd` for 1280 × 720 at High detail. The harness uses keyboard input on the bridge and continuous throttle after recovery. It advances the simulation independently of the browser clock, waits for each WebGL draw to complete, checks all five dispatch clips, retries the pursuit eight times, waits for a capture and exercises both restart paths. The resource check compares Three.js counts and samples live JavaScript heap after garbage collection. These figures exclude driver and GPU memory.

On a four-vCPU Linux host with Chromium and CPU-only SwiftShader, the title became ready in 31.71 s. The following 640 × 360 Low run used one initial draw at each station and five adjacent draws with a one-pixel readback fence. The table excludes the initial draw. The slowest initial draw took 3.50 s on entering free roam. The data include driver synchronization and other load on the host. These timings describe a development build during tuning, before the last patrol braking, rail damage and motion blur changes. They cannot establish frame rates on laptop or desktop GPUs.

| Stage | Mean draw (ms) | Slowest draw (ms) | Draws/s | Calls | Triangles |
| --- | ---: | ---: | ---: | ---: | ---: |
| Drift and city entry | 1045.8 | 1906.5 | 0.96 | 112 | 223,642 |
| Free roam | 958.9 | 1448.4 | 1.04 | 123 | 232,270 |
| City pursuit | 637.3 | 789 | 1.57 | 125 | 248,216 |
| Helicopter active | 563.1 | 731.9 | 1.78 | 103 | 162,008 |
| Jackknife | 820.5 | 1270.8 | 1.22 | 106 | 174,438 |
| Rockfall | 906.9 | 947.9 | 1.10 | 113 | 173,479 |
| Tunnel | 600.2 | 665.5 | 1.67 | 100 | 164,468 |
| Rollover approach | 736.6 | 784.9 | 1.36 | 106 | 174,293 |
| Blockade approach | 423.2 | 461.8 | 2.36 | 118 | 222,325 |
| Impact and barrier debris | 587.3 | 779.9 | 1.70 | 119 | 218,831 |
| Secondary fire | 450.0 | 555.8 | 2.22 | 121 | 223,121 |
| Bellavista | 581.0 | 632.7 | 1.72 | 110 | 192,580 |

Eight pursuit retries held at 112 geometries, 39 textures, 106 shader programs and 42 top-level scene objects in that run. The 30 and 60 FPS hardware targets still need testing. Vite reports a large main chunk, about 236 kB compressed, including Three.js. The roads and world use approximate reflections, simple vehicle bounds, procedural facades and cutout foliage. Bellavista and Port Azure have distinct finite grids. The city area is narrower than 1.5 km and the scene remains stylized at close range.

### Earlier bridge measurements, versions 0.3 and 0.4

Run `python tests/stages.py --swiftshader --frames 6` against the Vite development server. Each sample uses a 640 × 360 viewport, Low detail and Low motion blur. The script uses the same seeded drive, warm-up of three frames, six adjacent draws and a one-pixel readback fence. Timings include synchronization and exclude presentation. These short samples help compare workloads. Their p95 is sensitive to single stalls. The camera angles intentionally differ during the redesigned stunts. At 3,260 m the previous car was already sliding.

| Stage | Metres | 0.3 mean ms | 0.4 mean ms | 0.4 p95 ms | Calls before | Calls after | Triangles before | Triangles after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Normal | 340 | 245.1 | 149.9 | 207.0 | 137-137 | 83-92 | 344k | 173k |
| Ship strike | 910 | 208.8 | 154.1 | 216.7 | 88-89 | 89-99 | 285k | 189k |
| High speed | 1,400 | 210.9 | 123.9 | 149.2 | 82-82 | 82-91 | 260k | 161k |
| Partial collapse | 2,200 | 208.0 | 123.9 | 139.2 | 81-81 | 82-91 | 254k | 164k |
| Final approach | 3,000 | 327.3 | 166.9 | 183.0 | 82-82 | 81-92 | 228k | 182k |
| Side tracking | 3,101 | 220.9 | 150.2 | 159.8 | 78-78 | 79-79 | 227k | 196k |
| Reverse reveal | 3,143 | — | 171.5 | 181.0 | — | 78-78 | — | 199k |
| Touchdown | 3,185 | — | 250.4 | 260.2 | — | 80-90 | — | 211k |
| Deceleration | 3,260 | 297.4 | 274.1 | 298.7 | 81-81 | 84-94 | 336k | 206k |
| Peak drift | 3,436 | — | 203.6 | 220.9 | — | 83-93 | — | 178k |

The baseline averaged 0.18–0.32 ms of simulation and chase tracking per sample. The browser spent most of its time completing WebGL work. The original wet-road reflection redrew the full car and nearby hardware. The bridge also streamed distant components. The renderer now caches the reflected image together with its projector, masks detail in the reflection, limits shadow work, streams nearby instance and slab ranges and cuts blur taps in slow motion. There are no bloom or depth-of-field passes. The new vehicle detailing adds draw calls in some views.

At 3,260 m, switching the skyline alone from physical to diffuse lighting changed five-frame mean draw time from 347.3 to 250.8 ms. Hiding the skyline entirely measured 174.2 ms. Restoring the original material gave 342.7 ms. Low detail uses the diffuse variant, with the same window grid, fog and building geometry. The player keeps the physical paint and glass. Under 20 FPS at the low resolution threshold, the Auto motion-blur target uses 84% of the drawing buffer dimensions until the renderer regains headroom.

The stage test records texture counts, shader program counts, heap samples and CPU submission time. Renderer counts do not measure VRAM bytes. The tests cannot separate GPU execution from driver stalls or attribute individual stalls to garbage collection. The integration test checks for growth in geometry, texture, program and scene counts across six retries.

### Production presentation

The separate production check uses ordinary animation frames, a 1,280 × 720 viewport, adaptive resolution, F3 telemetry and continuous acceleration. It ends at 67% or an earlier failure. Random traffic layouts and varying driver load affect the run. Emergency measurements include the impact interval.

| Segment | 0.3 FPS | 0.4 FPS | Frames | Mean ms | p95 ms | Draw calls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Approach | 3.30 | 4.46 | 78 | 224.35 | 460.01 | 74–95 |
| Impact | 2.90 | 4.41 | 18 | 226.84 | 335.87 | 89–99 |
| Emergency | 2.43 | 4.68 | 73 | 213.69 | 333.28 | 81–99 |

The five speed tests cleared the gap at 210, 250 and 310 km/h. The 150 and 180 km/h runs struck the far edge and fell. The eight traffic layouts passed from both starting points with digital steering. Six lateral launch positions at each successful speed completed the assisted bend without a rail collision. Fixed-step playback at 120 Hz measured 3.47–3.49 seconds in the air and 23.8° peak sideslip. The camera tests check framing with landscape and portrait aspect ratios in each camera mode.

## Incident and recovery

The 896 m marker starts the strike. Two earlier horn cues use estimated arrival time and bridge progress. Reversing holds the ship on approach. The ship has residual travel and bow deformation after contact. The deck stays driveable through the first shock. After the alert, follow **Keep left** or **Keep right** to avoid a blocked lane or a missing half-span. The amber bar measures the gap to the advancing main collapse front. Additional localized failures can occur ahead of it. A low frame rate automatically removes the live mirror.

The clock allows 60 seconds after the alert. The last 480 m before the broken span are clear. Hold the accelerator, aim along a lane and follow the speed prompt. Landing on the far deck ends the countdown. Give the car room to brake into the left bend. The assisted recovery targets 166 km/h and 24° of sideslip, with the rear stepping out to the right. Steering, braking or applying the handbrake cancels the assist. A brief **Bridge Escaped** message appears after grip returns. Take a side street to explore the market or stay on the seafront.

Missing the landing, losing the roadway or running out of time leads to a fall, water impact and a brief sink. Press R to skip the fall. Retry Emergency restores the same layout with a rolling start at 710 m. Restart Drive cycles to the next layout from the near side.

## Port Azure and Cape Highway

The **Bridge Escaped** notification marks the handoff to normal driving. After 1,200 active simulation ticks (10 seconds), dispatch identifies the car and names the current district. Pausing or hiding the tab pauses the count. Follow the gold route on the map. If you miss a turn, guidance updates from the street you took. A capture requires police ahead and behind while the car is almost stationary for four seconds. Move out of the box to clear the warning.

Each 7.5 km highway run includes a jackknifing truck, rockfall, tunnel interception, police pileup and final roadblock. Sustained steering, braking or pulling the handbrake restores the driving view. Reduced motion disables pursuit cutaways and impact slowdown. Follow the keep-left or keep-right cue. Brake or change lanes to avoid obstacles. Hit the marked centre cruiser at speed to break through the final blockade. At low speed, reverse and reposition if you hit a solid section. Police disengage at the welcome sign. Explore Bellavista at your own pace or press Escape and select **Replay pursuit** for a new layout. **Restart drive** returns to the start of the bridge.

## Engineering notes

- `src/config.js` stores the handling, geometry, lighting, timing and disaster constants. Distances are in metres, velocity in m/s and time in seconds. The bridge runs along negative Z. Path.js maps distance and lateral offset into world coordinates along a 36° left bend, starting at 3,380 m and spanning 124 m.
- `Game` owns phases and interpolation at 120 Hz with bounded catch-up. `Director` advances on the same ticks. It tracks independent horn, impact, shock, time, collapse, progress, failure and victory events. The original powertrain and bridge steering are retained. In town the car can rotate freely and the steering gently aligns with a street when released. A droop limit keeps the axle together when two wheels cross a torn seam. `Aurex.js` can be replaced independently of the wheel probes.
- `Structure` controls the two independently failing halves of each 20 m span including the final full-width rupture. `Road.getRoadHeight` and `Slabs` use the same displacement function. Hangers are released from registered locations. Detached sections fall at 9.81 m/s² until submerged. Local buckling, recoil and rotation are directed animations. Debris uses ballistic trajectories, pooled meshes and GPU particles. Traffic and larger obstacles have simplified collision bounds. Small fragments are visual.
- `Crossing` handles the final approach, flight, tyre contact, recovery and failure. At 3,080 m, two 20 m sections fall away. The last 32 m of the approach bend up through a 12 m easing curve into a 4° slope. The far edge is 0.16 m above the lip. The point-mass formula `v² = gL² / (2cos²(θ)(L tan(θ) − Δh))` gives 196.9 km/h. Four wheel probes, body pitch and tyre travel determine the actual outcome. The HUD recommends 210 km/h to leave a margin. The tests hold speed only on approach, then let the simulated vehicle fly freely.
- The fixed-step clock consumes wall time according to the current playback rate. Cinema predicts contact from launch velocity and height and selects a rate between 0.19× and 0.35× for the middle of the jump. The camera cuts from a 49 mm side track to a reverse view as the portal buckles. The four shots target 3.48 seconds. Peak drift eases to 0.57×. Road movement, particles, timers and wheel spin share simulation time. The camera interpolates shot progress on its real-time clock. The city, highway and second city use one continuous coordinate system. The highway has eight eased curves and a 1,125 m tunnel.
- `MotionBlur` reconstructs positions from the depth buffer and reprojects them through the previous view. The player has a sharp oriented mask. Four nearby traffic vehicles receive approximate velocity compensation. The pass uses three to nine weighted taps and skips unsupported hardware. The HUD and mirror are drawn separately. The framebuffer and mirror share integer pixel dimensions so adding guidance cannot change the viewport.
- `DisasterAudio` synthesises positioned horns, diesel, cable tension, steel, concrete and water in Web Audio. The engine bus ducks during impact. No music is loaded.
- Rebuild the original freighter and pre-fractured pier with `blender -b -t 3 -P blender/make_ship.py` from the repository root. The generated GLB is included. The hull finish, instanced freight, displacement, wake and damage are applied at runtime.
- `tests/disaster.test.js` covers both starts in every layout, low speed, stopping and reversing, the ramp, shock, failure reasons, timing at multiple refresh rates and repeated reset. The browser suite also checks the renderer's geometry, texture, program and scene counts across retries.
- `src/city/Network.js` defines 6.036 km of roads in Port Azure, 7.5 km of highway and 8.382 km in Bellavista. It supplies the street surface boundaries, the junction graph, cached A* paths, route instructions and the map. The city footprints are compact. The streets form a finite network and free driving has no timer.
- `Pursuit` owns the handoff and radio events. `Fleet` steers lane-following traffic, predicts interceptions and holds the capture timer. `Incidents` stages the five encounters and reserves units for each one. `CrashRig` resolves swept contacts and takes control of wrecks. `Direction` handles pursuit shots, cancellation and time dilation. Small debris is visual. The helicopter banks around the tunnel and its light and sound fade under cover.
- `Scenery` stores transforms in 128 m cells, batches geometry by material, simplifies distant trees and limits shadow casters. `Actors` reuses vehicle and particle buffers. The road and paint share a cached reflection. The renderer schedules city shader preparation after the title frame. Textures and models load locally. The optional rear mirror adapts to frame rate.
- Regenerate the vehicle, helicopter and vegetation kit with `blender/pack.sh` from the project root using Blender 4.3 and gltfpack 1.3. `src/audio/Patrol.js` combines the five local speech clips with Web Audio sirens, stereo movement, tunnel delay and rotor noise.
- `tests/pursuit.test.js` checks timing, alternative routes, wrong turns, police reactions, capture, the five incidents across eight seeds, tunnel behavior, blockade speeds and driving after escape.

See [CREDITS.txt](CREDITS.txt) for asset sources.
