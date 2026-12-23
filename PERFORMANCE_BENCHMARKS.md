# PERFORMANCE_BENCHMARKS.md — Measurements and Certification Status

**No universal 60 FPS claim.** Metrics below are tied to a named build, device class, browser, resolution, renderer, and test. A HUD's instantaneous estimate is not a benchmark. Do not raise a timeout or remove a failing test to report a green result.

## Measurement environments

| Environment | Renderer / resolution | Use | What the result can establish |
| --- | --- | --- | --- |
| GitHub Actions headless Chromium | SwiftShader WebGL2, desktop `1280×720` and Pixel 7 profile `390×844` | Software-rendered functional smoke and failure diagnosis | App/physics behavior under CPU rasterization, draw calls, vertices, chunks, JS heap, and step timing. FPS is not physical GPU performance. |
| Visible local desktop browser | WebGL2 at `1280×720` | Visual interaction and camera inspection | Renderer startup, scene visibility, UI, and camera behavior. A short HUD reading does not certify frame-time stability. |
| WebGPU diagnostic browser | WebGPU at `1280×720` | Shader and scene validation | Current run failed visually; do not use for performance comparison. |
| Physical desktop/mobile GPU | Not certified for this revision | Future performance certification | Requires controlled route, warm-up, device/driver/browser, preset, frame-time percentiles, physics time, and thermal state. |

## Telemetry source

`PerformanceGovernor.getTelemetry()` exposes:

- `rendererBackend`, rolling FPS and `frameMs`
- `physicsStepMs`, draw calls, active vertices, and active chunks
- device pixel ratio, hardware scaling, and Chromium JS heap where available

The nominal desktop frame budget at 60 FPS is `16.67 ms`. Acceptance requires mean and p95/p99 frame times over a repeatable run; it cannot be inferred from one displayed counter.

## Historical baseline on `main` (`05b724e`)

These measurements predate the current feature branch. The CI samples were captured on 2026-12-17 in headless Chromium SwiftShader. They are retained as baseline evidence, not as results for this revision.

| Device / test | Preset / renderer | Avg FPS | Mean frame (ms) | Physics (ms) | Draw calls | Active vertices | Chunks | DPR / scaling | Heap (MB) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| SwiftShader desktop `1280×720` | Low / WebGL2 | 4.6 | 219.72 | 4.0 | 940 | 61,628 | 112 | 1.0 / 1.5 | 54.2 |
| SwiftShader desktop `1280×720` | High / WebGL2 | 4.7 | 214.17 | 3.9 | 1,593 | 61,628 | 112 | 1.0 / 1.0 | 54.2 |
| SwiftShader desktop `1280×720` | Ultra / WebGL2 | 4.7 | 214.17 | 3.2 | 1,919 | 61,628 | 112 | 1.0 / 1.0 | 54.2 |
| SwiftShader Pixel 7 profile `390×844` | Low / WebGL2 | 6.9 | 145.55 | 3.0 | 918 | 53,609 | 112 | 2.625 / 1.5 | 54.2 |
| SwiftShader Pixel 7 profile `390×844` | High / WebGL2 | 6.9 | 144.16 | 3.3 | 1,571 | 53,609 | 112 | 2.625 / 1.0 | 54.2 |
| SwiftShader Pixel 7 profile `390×844` | Ultra / WebGL2 | 7.3 | 137.78 | 1.9 | 1,897 | 53,609 | 112 | 2.625 / 1.0 | 54.2 |
| Apple M3 physical desktop browser, WebGL2 | Low / High / Ultra | 56.2 / 59.0 / 58.0 | 17.78 / 16.94 / 17.23 | Not recorded | Not recorded | Not recorded | 112 | Not recorded | Not recorded |

The M3 values are short averages from the baseline build, without p95/p99 frame times. They do not certify stable 60 FPS and do not measure the current branch.

## Current verification evidence

- Latest `main` GitHub Actions run: [49970786464](https://github.com/AryanChauhan4547/deadly-roads-simulator/actions/runs/49970786464) failed. A desktop SwiftShader snapshot near the timeout showed `4.2 FPS`, `240.56 ms` frame time, `7.8 ms` physics, `1,246` draw calls, `71,381` vertices, `112` chunks, and `61 MB` reported heap. The test timed out while waiting for real render frames after exercising presets/cameras. The other desktop case stalled at terrain/Havok startup after reload. These failures are not evidence that save data is corrupt.
- Draft PR #7 run [50002229051](https://github.com/AryanChauhan4547/deadly-roads-simulator/actions/runs/50002229051) passed unit tests and build but failed both desktop E2E cases in `waitRenderFrames()` after 150-second per-test timeouts; the mobile gameplay case passed and its recovery case was skipped by the device guard. This run reports no new FPS snapshot. Draft PR #5's isolated smoke workflow passed [49978082272](https://github.com/AryanChauhan4547/deadly-roads-simulator/actions/runs/49978082272) in 1m27s. These are distinct checks; the smoke result does not erase the full desktop E2E failure.
- A subsequent run [50003992075](https://github.com/AryanChauhan4547/deadly-roads-simulator/actions/runs/50003992075), with no gameplay-code changes since the failure above, passed `3` E2E cases and skipped `1` mobile recovery case in `6.1m`. The conflicting outcomes indicate variable SwiftShader test behavior, not a confirmed rendering optimization; the pass provides no GPU FPS or stability result.
- Visible Chromium confirmed the WebGL2 route is visible and camera controls change modes. The instantaneous HUD varied during inspection and is not used as a measured result.
- Visible Chromium with `?renderer=webgpu` selected WebGPU but produced a black 3D scene and logged a fragment-input validation failure (`17` inputs; maximum `16`). No WebGPU FPS result is valid.
- `node scripts/drive-audit.mjs` passed in headed Playwright Chromium: truck `19.6 km/h` / `0.282 m` reverse, bus `19.4 km/h` / `0.186 m` reverse. This checks brief keyboard movement only.
- A temporary no-teleport keyboard route-following attempt stopped around `120 m` after severe repeated front-left collision damage. Its steering logic was an uncalibrated harness; no full route journey has passed.
- `npx playwright test --config playwright.visible.config.ts --project desktop-chromium --reporter=line` passed `2/2` desktop cases in `3.4m`. It covers camera/weather, passenger service, rockfall rerouting, cliff-fall recovery, and IndexedDB save/reload. The environment did not identify a physical GPU or capture p95/p99 frame time; treat this as functional E2E evidence, not performance certification.
- A separate headed camera-framing capture reported one short rolling sample of `11 FPS` / `90.79 ms` while stationary in the cockpit. GPU acceleration was not confirmed and the sample is not a benchmark, but it shows this scene needs further rendering optimization.
- `npm run typecheck`, `npm run test:unit` (`31/31`), and `npm run build` all passed after the current code edits. The SwiftShader full suite remains a known timeout in the latest main CI run above; it was not weakened or skipped.

## Performance certification targets

- Desktop: High preset at `1920×1080` on a named physical GPU, stable `>=60 FPS`, `p95 frameMs <=16.67 ms`, and `p95 physicsStepMs <=4.5 ms` over a repeatable route segment.
- Mobile: test named iOS and Android devices at their native resolutions and selected 30/60 FPS cap; report sustained thermal performance and memory.
- Record browser/OS, GPU/driver, resolution, preset, render scale, warm-up period, route and camera, mean/p95/p99 frame time, physics time, and memory.
- Keep SwiftShader smoke runs separate from physical GPU certification. Do not hide slow rendering by extending Playwright timeouts or disabling gameplay assertions.

## Wheel geometry batching

Headed Chromium, Apple M3 via ANGLE Metal, WebGL2, 1280×720 viewport, 112 chunks. Fresh stationary mission starts in Chase. Sample 120 requestAnimationFrame intervals after 30 warmup frames with node scripts/frame-sample.mjs against npm run preview. Draw calls are the final telemetry sample. The new build reported High and hardware scaling 1. The baseline used fresh defaults but did not log the preset or scale.

| Mission | Build | Draw calls | Average FPS | p50 / p95 / p99 ms |
| --- | --- | ---: | ---: | --- |
| Cargo | 2d02030 | 1592 | 60.03 | 16.7 / 17.5 / 17.5 |
| Cargo | Batched | 1076 | 60.00 | 16.7 / 17.3 / 17.6 |
| Passenger | 2d02030 | 1547 | 60.00 | 16.7 / 17.4 / 17.6 |
| Passenger | Batched | 1229 | 60.00 | 16.7 / 17.3 / 17.5 |

The renderer submitted fewer draws in these samples. Frame pacing still exceeded 16.67 ms at p95. These short stationary runs cannot certify route performance or isolate small timing changes from noise. Check wheel-tread.jpg in docs/gameplay for the truck at right lock.

### Freight detail comparison

Stationary cargo Chase at 1280×720, High, scale 1, 112 chunks, Chromium WebGL2 on Apple M3 ANGLE Metal. Used the cargo portion of scripts/frame-sample.mjs with a screenshot after the 120 measured frames. Before on ae89c5d, 1076 draw calls, 60.00 FPS, p50/p95/p99 16.7/17.5/17.7 ms. With detailed crates and tailgate, 1079 draw calls, 60.00 FPS, 16.7/17.6/17.7 ms. One sample per configuration. No sustained route or mobile inference.

With instanced uphill rocks the same stationary M3 cargo sample measured 1079 draw calls and 60.00 FPS with 16.7/17.6/17.6 ms p50/p95/p99. These decorative rocks share one batch per chunk and do not change the collision mesh.

### Frame counters during streaming

Babylon may clear its active mesh list when a mesh is disposed between rendering and a UI snapshot. PerformanceGovernor now samples draw calls and vertex counts together immediately after rendering. tests/unit/frameTelemetry.test.ts reproduces the disposal interval and verifies that a subsequent empty render reports zero. The rolling frame interval retains stalls longer than 250 ms and reports zero FPS until a valid frame is measured. Compare older capped telemetry cautiously.

### Village pedestrian and menu build

node scripts/frame-sample.mjs on Apple M3 ANGLE Metal, WebGL2 High, 1280×720, hardware scaling 1 and 112 chunks. Stationary cargo averaged 59.985 FPS with 1079 draw calls. Passenger averaged 60.000 FPS with 1229 draw calls. Both had 16.7/17.6/17.7 ms p50/p95/p99 over 120 intervals. Frames exceeded 16.67 ms. This does not certify a 60 FPS lock.

### CPU renderer isolation · #1

SwiftShader and llvmpipe render at one third of each preset's linear resolution and cap shadow maps at 256 px. Chromium confirmed a 426×240 canvas backing store in a 1280×720 CSS viewport at launch. These runs check functionality only. Use playwright.visible.config.ts and inspect the device renderer before reporting GPU timing. No test timeout, physics step or assertion changed.

Local SwiftShader suite passed 3 cases in 2.3 min with the existing desktop-only recovery guard skipping its mobile duplicate. Separate stationary Apple M3 Metal WebGL2 High, 1280×720, scale 1, 120 frames per vehicle via scripts/frame-sample.mjs averaged 60 FPS each. Cargo p95 17.2 ms, 1079 draws. Passenger p95 17.3 ms, 1229 draws. Neither establishes a 16.67 ms ceiling.

After Garuda front trim batching, the same stationary M3 sample measured cargo 1076 draws at 60.03 FPS and passenger 1229 draws at 60.00 FPS. Both p95 values were 17.3 ms.
