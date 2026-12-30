# COASTLINE GT

Drive the AUREX V12 across a 3.2 km coastal suspension bridge at sunset. This first playable build covers the full crossing, three cameras and instant retry. The bridge stays intact during play. Traffic, the ship strike, collapse, scoring and the escape countdown belong to later stages.

## Run

Use a WebGL 2 desktop browser with hardware acceleration and a keyboard. Development requires Node 20.19+ or 22.12+ and npm. The project was tested with Node 24.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. Press **W** to launch, or **Enter** to start at idle. Sound unlocks on the first interaction. Drive all the way to the far shore to see the completion screen.

| Key | Action |
| --- | --- |
| W / ↑ | Accelerate |
| S / ↓ | Brake, then keep holding for reverse |
| A / D or ← / → | Steer |
| Space | Handbrake |
| C | Cycle chase, low sports and bonnet views |
| R | Restart |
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

Use `--swiftshader` for a CPU-only WebGL check. The integration suite runs actual key events and advances the fixed simulation between stills. Its bridge overview uses a separate inspection camera. For real frame timing, use F3 in an ordinary tab outside the capture suite.

## Measured handling

| Straight-line check | Simulation result |
| --- | ---: |
| 0–100 km/h | 3.41 s |
| 0–200 km/h | 9.18 s |
| 0–310 km/h | 24.30 s |
| 250 km/h to rest | 5.13 s over 175.90 m |
| Reverse limit | 30 km/h |

The Node suite checks repeatability at 30, 60, 90 and 144 display updates per simulated second. It also checks lateral grip, reverse engagement, impact containment, all four wheel contacts, a 20 m gap and landing, restart and the one-shot progress marker. These are fixed-step simulation measurements. They do not measure GPU throughput.

### Browser check

Chromium 156 on the Cloud machine used the SwiftShader CPU rasteriser. The final production run averaged **2.59 FPS** (385.82 ms per frame) over 40 presentation intervals after warm-up. The viewport was 1280 × 720, the adaptive drawing buffer was 832 × 468 and the counter reported 64 draw calls across the passes. Full-resolution development captures at 100 and 250 km/h used 104 calls. This machine has no hardware GPU, so the laptop target of 30–60 FPS remains unverified. Use a hardware-accelerated browser for play.

During visual review, the rear panel and quarter panels were joined more closely, the shoreline and skyline gained multiple depth layers, and asphalt wetness was varied by surface grain and tyre path. Shots at the two speed targets are taken by advancing the simulation to the next 120 Hz tick at or above each threshold.

## Where to extend the game

- **Tuning.** `src/config.js` contains vehicle dimensions, the tractive force table, gear limits, suspension, bridge layout, cameras and rendering limits. Distance is in metres, velocity in m/s, mass in kg and time in seconds. The driving direction is negative Z. Positive X points right and positive Y points up.
- **Simulation.** `src/gameplay/Game.js` owns the phase, fixed clock and interpolated pose. `Dynamics.js` separates the velocity heading from the body's slip angle, limits lateral force and checks the projected footprint against continuous rails. `Suspension.js` samples the surface at each wheel. A frame can catch up at most eight 120 Hz steps. At very low frame rates a timer also services the same accumulator.
- **Next vehicle.** Replace the visual factory in `src/vehicle/Aurex.js` with a GLB adapter exposing the same root and update method. Keep the root at road level between axles, the nose along negative Z, the sprung body on BodyPivot and four independent wheel pivots in front-left, front-right, rear-left, rear-right order. The physics module has no dependency on the model.
- **Road.** `src/world/Road.js` exposes position, tangent, normal, lane, height and section queries. The current centreline is straight in plan with a variable elevation. Each section has a permanent ID and a private vertex range in the shared deck mesh. Use `road.setSegmentState(id, changes)` to update collision samples and the matching deck vertices. Supported changes include drop in metres, roll and tilt in radians, an optional local height function and an intact flag. Railings, towers and cables are still fixed scenery.
- **Event.** Subscribe to `emergency-marker` on the game. It fires once per run at 28% progress, or 896 m. There is no emergency UI or forced control change. The current build completes the crossing at 3,200 m.
- **Graphics.** Three.js uses ACES filmic tone mapping, sRGB output, HDR lighting, PCF shadows and a reduced-resolution planar reflection sampled through the wet road shader. Skyline and bridge instances stream by distance. The economy mode reduces shadow and reflection costs and omits fine details from reflections. F3 includes the additional passes. Active parts count visible scene meshes and streamed instances before frustum rejection.
- **Sound.** `src/audio/Engine.js` synthesises the crank harmonics, irregular combustion pulses, transmission shifts, intake, wind, tyres and impacts through Web Audio. There is no music.

See [CREDITS.txt](CREDITS.txt) for third-party assets and licences.
