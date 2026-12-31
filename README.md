# COASTLINE GT

Drive the AUREX V12 across a 3.2 km coastal suspension bridge at sunset. Cycle through three cameras and eight seeded traffic layouts. The implementation notes below include spoilers.

## Run

Use a WebGL 2 desktop browser with hardware acceleration and a keyboard. Development requires Node 20.19+ or 22.12+ and npm. The project was tested with Node 24.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Press **W** to launch, or **Enter** to start at idle. Sound unlocks on the first interaction. Drive to the waterfront at the far end. Use Controls or the pause menu to select reduced camera shake, motion blur and effects quality. These preferences are saved locally when available.

| Key | Action |
| --- | --- |
| W / ↑ | Accelerate |
| S / ↓ | Brake, then keep holding for reverse |
| A / D or ← / → | Steer |
| Space | Handbrake |
| C | Cycle chase, low sports and bonnet views |
| R | Restart the full drive, or skip a fall and retry the emergency |
| Enter after failure | Retry the current layout at speed, 186 m before the incident |
| Escape | Pause or resume |
| M | Mute or unmute |
| F3 | Show frame timing, geometry, telemetry and internal resolution |

For a lane change at motorway speed, hold a direction for around three quarters of a second, then release as the car enters the next lane. Briefly apply the handbrake while steering to break rear grip. Release it and ease the steering back to recover.

## Build and test

```sh
npm test
npm run build
npm run preview
```

The build is self-contained under `dist/`. Serve that directory at the site root over HTTP. The download includes a compiled copy, which can also be served with `python -m http.server 4173 --directory dist`. The included `firebase.json` points Firebase Hosting at the same directory. There is no Firebase project binding or deployment credential in the repository.

The optional browser suite uses Python Playwright and Chromium. With the development server listening on port 5173, run the following in a second terminal. It uses the system Chromium if installed and otherwise uses the Playwright browser.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py --screens ../captures
python tests/benchmark.py --frames 6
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

For controlled comparisons run `python tests/benchmark.py --swiftshader --frames 6` against the development server. It steps through the same route, warms up each option, and forces WebGL completion via a one-pixel readback. This isolates draw time from presentation cadence. Low uses a smaller buffer without multisampling and High uses a full-size multisampled target. The comparison includes the difference in sampling cost. Development controls and the test driver are absent from production builds.

Chromium used CPU-only SwiftShader at 1,280 × 720, with an adaptive drawing buffer of 832 × 468. The production run held W from ignition. The emergency sample includes impact and ends at a lane obstruction at 52.67% progress. The hardware-accelerated laptop target remains unverified.

| Production segment | Frames | Average FPS | Mean frame time | Worst frame | Draw calls |
| --- | ---: | ---: | ---: | ---: | ---: |
| Approach | 56 | 3.30 | 302.67 ms | 850.00 ms | 81–85 |
| Ship impact | 13 | 2.90 | 344.86 ms | 933.30 ms | 82–89 |
| Emergency including impact | 95 | 2.43 | 412.09 ms | 1,050.00 ms | 78–89 |

The following controlled test used the same software renderer with an 832 × 468 viewport and Low effects. Each entry is the mean of six synchronized draws after three warm-up frames. These timings include readback and exclude browser presentation. The live mirror occasionally adds a pass.

| Sample point | Blur off | Low blur | High blur | Draw calls across modes |
| --- | ---: | ---: | ---: | ---: |
| Normal driving, 340 m | 601.3 ms | 297.6 ms | 643.5 ms | 136–137 |
| Collision, 910 m | 542.6 ms | 274.9 ms | 543.6 ms | 87–89 |
| Escape, 1,520 m | 504.2 ms | 250.8 ms | 531.6 ms | 81–105 |
| Airborne, 3,095 m | 713.4 ms | 435.2 ms | 742.3 ms | 77–80 |

High blur added 1.0–42.2 ms per draw in these short samples. Low used fewer samples and pixels than the default multisampled canvas. Auto keeps a single-sample target under load. Six browser retries repeated the same resource counts of 77 geometries, 16 textures, 63 shader programs and 40 scene children. This checks allocation growth for those resources only.

The five speed tests cleared the gap at 210, 250 and 310 km/h. The 150 and 180 km/h runs struck the far edge and fell. The eight traffic layouts passed from both starting points with digital steering. The camera tests check framing with landscape and portrait aspect ratios in each camera mode.

## Incident and recovery

The 896 m marker starts the strike. Two earlier horn cues use estimated arrival time and bridge progress. Reversing holds the ship on approach. The ship has residual travel and bow deformation after contact. The deck stays driveable through the first shock. After the alert, follow **Keep left** or **Keep right** to avoid a blocked lane or a missing half-span. The amber bar measures the gap to the advancing main collapse front. Additional localized failures can occur ahead of it. A low frame rate automatically removes the live mirror.

The clock allows 60 seconds after the alert. The last 480 m before the broken span are clear. Hold the accelerator, aim along a lane and follow the speed prompt. Landing on the far deck ends the countdown and starts a short countersteered slide. Steering, braking or applying the handbrake cancels the assist. The road continues into Port Azure with full driving controls. There is no finish menu.

Missing the landing, losing the roadway or running out of time leads to a fall, water impact and a brief sink. Press R to skip the fall. Retry Emergency restores the same layout with a rolling start at 710 m. Restart Drive cycles to the next layout from the near side.

## Engineering notes

- `src/config.js` stores the handling, geometry, lighting, timing and disaster constants. Distances are in metres, velocity in m/s and time in seconds. Forward is negative Z, right is positive X and up is positive Y.
- `Game` owns phases and interpolation at 120 Hz with bounded catch-up. `Director` advances on the same ticks. It tracks independent horn, impact, shock, time, collapse, progress, failure and victory events. The original steering and powertrain are unchanged. A droop limit keeps the axle together when two wheels cross a torn seam. `Aurex.js` can be replaced independently of the wheel probes.
- `Structure` controls the two independently failing halves of each 20 m span including the final full-width rupture. `Road.getRoadHeight` and `Slabs` use the same displacement function. Hangers are released from registered locations. Detached sections fall at 9.81 m/s² until submerged. Local buckling, recoil and rotation are directed animations. Debris uses ballistic trajectories, pooled meshes and GPU particles. Traffic and larger obstacles have simplified collision bounds. Small fragments are visual.
- `Crossing` handles the final approach, flight, tyre contact, recovery and failure. At 3,080 m, two 20 m sections fall away. The last 32 m of the approach bend up through a 12 m easing curve into a 4° slope. The far edge is 0.16 m above the lip. The point-mass formula `v² = gL² / (2cos²(θ)(L tan(θ) − Δh))` gives 196.9 km/h. Four wheel probes, body pitch and tyre travel determine the actual outcome. The HUD recommends 210 km/h to leave a margin. The tests hold speed only on approach, then let the simulated vehicle fly freely.
- The fixed-step clock consumes wall time according to the current playback rate. Flight eases to 0.38× and recovers before touchdown. Road movement, particles, timers and wheel spin share simulation time. The camera orbit uses elapsed wall time. Beyond 5,720 m only the rendered pose wraps into a repeated 1,320 m waterfront district. The simulated odometer continues increasing.
- `MotionBlur` reconstructs positions from the depth buffer and reprojects them through the previous view. The player has a sharp oriented mask. Four nearby traffic vehicles receive approximate velocity compensation. The pass uses five to nine weighted taps and skips unsupported hardware. The HUD and mirror are drawn separately. The framebuffer and mirror share integer pixel dimensions so adding guidance cannot change the viewport.
- `DisasterAudio` synthesises positioned horns, diesel, cable tension, steel, concrete and water in Web Audio. The engine bus ducks during impact. No music is loaded.
- Rebuild the original freighter and pre-fractured pier with `blender -b -t 3 -P blender/make_ship.py` from the repository root. The generated GLB is included. The hull finish, instanced freight, displacement, wake and damage are applied at runtime.
- `tests/disaster.test.js` covers both starts in every layout, low speed, stopping and reversing, the ramp, shock, failure reasons, timing at multiple refresh rates and repeated reset. The browser suite also checks the renderer's geometry, texture, program and scene counts across retries.

See [CREDITS.txt](CREDITS.txt) for asset sources.
