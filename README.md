# COASTLINE GT

Drive the AUREX V12 across a 3.2 km coastal suspension bridge at sunset. Cycle through three cameras and eight seeded traffic layouts. The implementation notes below include spoilers.

## Run

Use a WebGL 2 desktop browser with hardware acceleration and a keyboard. Development requires Node 20.19+ or 22.12+ and npm. The project was tested with Node 24.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Press **W** to launch, or **Enter** to start at idle. Sound unlocks on the first interaction. Drive to the waterfront at the far end. Use the pause menu or Controls to reduce camera shake. This preference and your personal best are stored locally when available.

| Key | Action |
| --- | --- |
| W / ↑ | Accelerate |
| S / ↓ | Brake, then keep holding for reverse |
| A / D or ← / → | Steer |
| Space | Handbrake |
| C | Cycle chase, low sports and bonnet views |
| R | Restart the full drive with the next layout |
| Enter on a result | Retry the current layout at speed, 186 m before the incident |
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

## Production timing

Chromium with CPU-based SwiftShader, a 1,280 × 720 viewport and an 832 × 468 adaptive drawing buffer. Each run used the same timing script and ten warm-up frames, with W held and the F3 counter visible. The capture harness was disabled. The mirror switches off automatically at this frame rate.

| Build and portion of crossing | Frames | FPS | Mean ms per frame | Draw calls |
| --- | ---: | ---: | ---: | ---: |
| Original ca5ccb6, approach | 34 | 2.19 | 456.84 | 64 |
| Updated, approach | 33 | 1.89 | 529.27 | 76–80 |
| Updated, impact from 28% to 37% | 10 | 1.82 | 549.98 | 79–89 |
| Original ca5ccb6, roughly 28% to 67% | 33 | 2.16 | 463.12 | 64 |
| Updated, roughly 28% to 67% including impact | 34 | 2.02 | 494.59 | 75–89 |

These are software rasterizer results. The 30–60 FPS laptop targets require a separate hardware-accelerated test. F3 counts all passes, including shadows and the deck reflection.

## Incident and recovery

The 896 m marker starts the strike. Two earlier horn cues use estimated arrival time and bridge progress. Reversing holds the ship on approach. The ship has residual travel and bow deformation after contact. The deck stays driveable through the first shock. After the alert, follow **Keep left** or **Keep right** to avoid a blocked lane or a missing half-span. The amber bar measures the gap to the advancing main collapse front. Additional localized failures can occur ahead of it. A low frame rate automatically removes the live mirror.

The clock allows 60 seconds after the alert. Cross onto the waterfront with wheel contact to stop it. The best score is the largest time remaining. The two finish actions work without a page reload. Retry uses the same layout with fresh traffic staged for the rolling start. Restart cycles to the next layout and starts on the near side.

## Engineering notes

- `src/config.js` stores the handling, geometry, lighting, timing and disaster constants. Distances are in metres, velocity in m/s and time in seconds. Forward is negative Z, right is positive X and up is positive Y.
- `Game` owns phases and interpolation at 120 Hz with bounded catch-up. `Director` advances on the same ticks. It tracks independent horn, impact, shock, time, collapse, progress, failure and victory events. The original steering and powertrain are unchanged. A droop limit keeps the axle together when two wheels cross a torn seam. `Aurex.js` can be replaced independently of the wheel probes.
- `Structure` controls the two independently failing halves of each 20 m span and the separate expansion joint. `Road.getRoadHeight` and `Slabs` use the same displacement function. Hangers are released from registered locations. Detached sections fall at 9.81 m/s² until submerged. Local buckling, recoil and rotation are directed animations. Debris uses ballistic trajectories, pooled meshes and GPU particles. Traffic and larger obstacles have simplified collision bounds. Small fragments are visual.
- The jump at 2,820 m has a 14 m approach that rises 0.67 m, a 2.74° grade and a 6 m gap. A point travelling horizontally at speed v clears the far lip when `rise + gap × tan(angle) ≥ 9.81 × gap² / (2v²)`. This gives 48.9 km/h before allowing for tyre travel, curvature, pitch and braking. The HUD recommends 80 km/h. Tests drive the four wheel probes over the actual jump.
- `DisasterAudio` synthesises positioned horns, diesel, cable tension, steel, concrete and water in Web Audio. The engine bus ducks during impact. No music is loaded.
- Rebuild the original freighter and pre-fractured pier with `blender -b -t 3 -P blender/make_ship.py` from the repository root. The generated GLB is included. The hull finish, instanced freight, displacement, wake and damage are applied at runtime.
- `tests/disaster.test.js` covers both starts in every layout, low speed, stopping and reversing, the ramp, shock, failure reasons, timing at multiple refresh rates and repeated reset. The browser suite also checks the renderer's geometry, texture, program and scene counts across retries.

See [CREDITS.txt](CREDITS.txt) for asset sources.
