# KNOWN_ISSUES.md — Technical Limitations & Open Gaps

The first fork shares a short approach with the ridge alternative. Endpoint hints now check connecting segments immediately. Steering by the current tangent alone can still select the ridge. Verify main-route steering and trailer clearance separately.

This log records observed failures and unverified acceptance criteria. A feature present in source is not treated as certified gameplay.

## Phase 01 / Milestone 2B verification gates

- The 5.1 km route has not passed complete keyboard journeys in both vehicles. Short movement and reverse checks do not certify the whole route, all wheel animations, collision continuity, suspension, loaded handling, or cliff falls.
- Vehicle meshes, passengers, terrain, and vegetation remain procedural blockouts. The current cockpit is not production-detail. There are no approved hero GLB assets in the repository. Physics uses reduced-order tire forces and has no measured vehicle calibration data.
- WebGPU initializes in the visible Chromium browser, but scene rendering fails: Babylon reports `Total fragment input variables count (17 = 16 user-defined + 1 front_facing) exceeds the maximum (16)`. The WebGPU screenshot is black. WebGL2 rendered the visible scene and is the default until this is fixed.
- The latest `main` workflow run [49970786464](https://github.com/AryanChauhan4547/deadly-roads-simulator/actions/runs/49970786464) failed on SwiftShader. At the failure point, the desktop gameplay/preset case measured about `4.2 FPS` / `240.56 ms` frame time (`7.8 ms` physics, `1,246` draw calls, `112` chunks) and timed out while waiting for render frames. The reload case later stalled at terrain/Havok initialization after a long first run. This does not establish an IndexedDB failure. Do not hide either failing case by raising timeouts or skipping it.
- Draft PR #7 workflow run [50002229051](https://github.com/AryanChauhan4547/deadly-roads-simulator/actions/runs/50002229051) reproduced the desktop failure: both desktop E2E cases timed out in `waitRenderFrames()` while awaiting six `requestAnimationFrame` callbacks; the mobile gameplay case passed and the mobile recovery case was skipped by its device guard. Unit tests and production build passed. This supports a SwiftShader render-loop starvation/performance diagnosis, not a save corruption diagnosis. The separate smoke workflow on draft PR #5 passed run [49978082272](https://github.com/AryanChauhan4547/deadly-roads-simulator/actions/runs/49978082272); it does not certify full E2E or physical GPU performance.
- A subsequent workflow run [50003992075](https://github.com/AryanChauhan4547/deadly-roads-simulator/actions/runs/50003992075) on the same gameplay code passed `3` E2E cases with `1` mobile recovery case skipped in `6.1m`. Only documentation changed between the failed and passing runs. This confirms the SwiftShader result is variable; one green run does not remove the render-starvation failure mode or certify performance.
- `node scripts/drive-audit.mjs` passed on this branch in headed Playwright Chromium: truck `19.6 km/h` and `0.282 m` reverse; bus `19.4 km/h` and `0.186 m` reverse. These are short keyboard checks, not complete-route journeys.
- A temporary keyboard path-following attempt using deterministic physics steps and no teleportation did not certify the route: it reached about `120 m` before repeated front-left collision damage reduced chassis/engine health to about `3%` and the truck stopped. The steering controller was an uncalibrated test harness, so this does not prove the route is impassable to a human driver; the collision location and cause need a controlled investigation.
- `npx playwright test --config playwright.visible.config.ts --project desktop-chromium --reporter=line` passed `2/2` desktop cases in `3.4m` on this branch, including passenger boarding, rockfall rerouting, cliff-fall recovery, and IndexedDB save/reload after recovery. This headed browser run is not confirmed to use a named physical GPU and does not certify 60 FPS.
- Cockpit framing now clears the truck's rear cab wall and exposes the road; production-level interior detail is still missing. Complete 5.1 km keyboard journeys and physical GPU 60 FPS remain uncertified.
- Storm rockfalls use two configured zones. The mobile crane moves individual Havok bodies with kinematic targets. There is no rigging simulation, road reconstruction, traffic-aware work convoy, or complete machinery roster. AI traffic follows splines and cannot yet tumble like the player.
- Riders occupy seats at timed intervals. There is no walking, detailed luggage meshes, individual injury model, conversation, or medical transport network. Relief vehicles have no traffic collision logic. Paid winch and tow reposition the vehicle. Physical cable recovery and insurance remain open.

## Renderer and test environment differences

1. **WebGPU scene validation**
   - The browser can create a `WebGPUEngine`, but `IsSupportedAsync` alone does not validate the scene's material pipelines. Visible Chromium reports 17 fragment-stage inputs against a runtime limit of 16 and shows a black 3D scene. `?renderer=webgpu` is diagnostic only; default WebGL2 remains the working path.
2. **SwiftShader software rasterization**
   - `playwright.config.ts` launches Chromium with ANGLE/SwiftShader flags. It is CPU software rendering, not a physical GPU benchmark. The latest main run measured about `4.2 FPS` and `240.56 ms` at its failure point. Keep software smoke checks separate from physical GPU certification while retaining and reporting the failing full test.
3. **Mobile Safari / iOS Web Audio and tilt permissions**
   - `InputManager.enableTiltSteering()` requires an explicit user-gesture call to `DeviceOrientationEvent.requestPermission()` on iOS Safari.
   - `ProceduralAudioEngine.unlock()` requires a `pointerdown`/`keydown`/`touchstart` gesture; automated headless tests without a user gesture leave `AudioContext` suspended.
4. **`performance.memory` availability**
   - `PerformanceGovernor.getTelemetry().jsHeapUsedMb` relies on Chromium's non-standard `performance.memory` API and returns `null` on Firefox, Safari, and strict cross-origin isolated contexts without COOP/COEP headers.

## Procedural geometry and future assets

1. **Primitive-composed vehicles and props**
   - `OriginalTruckBuilder`, `OriginalBusBuilder`, `AIMeshFactory`, and `TerrainChunkBuilder` construct vehicles, drivers, pedestrians, wildlife, pines, shrubs, and boulders from Babylon primitive builders and `512×512` `DynamicTexture` noise.
   - These are lightweight, zero-license blockouts. Replacing them with original or legally licensed glTF/GLB meshes and authored PBR texture sets remains open work; every asset needs provenance and attribution.
2. **Dynamic terrain collider cost on low-end mobile**
   - Each active chunk has a 48 × 48 base grid refined around the shelf. The physics radius defaults to 480 m plus chunk coverage. A single mesh bake can still stall the main thread.

## Deferred systems

- **Multiplayer convoys and authoritative physics sync:** Deferred to Phase 5; current simulation is single-player and local-authoritative.
- **Articulated semi-trailers and multi-corridor streaming (>5.1 km):** Deferred to Phases 3–4; `validateVehicleSpec()` currently enforces `axles.length` of `2` or `3` per single chassis, and `RoadGraphSampler` loads one `himalayan_route.json` graph.
- **Mountain operations and passenger life:** Persistent multi-cause closures, full road reconstruction, autonomous maintenance fleets, physical winch/craning, injury response, and independently running village logistics remain incomplete. See the acceptance sequence in [`ROADMAP.md`](ROADMAP.md).

## Origin crossing and route progress

With 4597798, two accelerated cargo runs failed around 522–523 m on segment 1 immediately after the first origin shift. One jumped from world elevation 2883 to 2902 m and destroyed the cargo. The next suspension queries and force applications could run before Havok received the new transforms. Synchronizing bodies during the shift cleared that crossing in both vehicles.

Run node scripts/rebase-audit.mjs against npm run preview after building. It sends synthetic keyboard events in headed Chromium with accelerated simulation. Both vehicles reached world Z 547 m without collisions at 21.9–22 km/h. This checks coordinate continuity only. The coach does not board passengers in this check. A longer exploratory cargo run stopped near 919 m on segment 1 after four collisions. Identify the contact partner and test traffic negotiation before certifying either journey.

### Traffic at the second turnout

An accelerated headed keyboard-input drive on cec271f crossed the first fork and failed at about 716 m along seg-main-02. AI-03 was waiting in bay-m2-b while AI-05 was backing toward the same bay. The mission recorded 45 collisions before cargo failure. The mission now counts one peak loss per 250 ms window, including quiet solver steps. This can group distinct impacts within that interval. Physical body damage remains independent. Recheck bay occupancy, following gaps and approach speed before claiming clearance.

The shared-bay integration test now starts with a truck and car queued at bay-m2-b, checks longitudinal separation, centreline clearance and road edges, then drives the opposing test input through and checks that both agents resume. This exercises the traffic model without Havok. The accelerated browser probe still encountered stopped traffic near the west junction on seg-main-02 and left its 4 m tracking envelope. Junction fallback turnouts and larger queues need separate validation.

The west junction now has an explicit 30 m wall-side bay. A three-agent traffic fixture reaches seg-main-03 and 60 ray samples check the mesh there. A separate full-drive attempt encountered a three-vehicle reversing queue at bay-m2-b before reaching the junction. These fixtures do not certify the whole route.

### Damage scope

Truck front and coach front/rear bumper separation uses a local contact window and a provisional 14,000 N s impulse threshold. The 38 kg box debris body inherits vehicle linear velocity. It does not remove mass from the chassis or simulate structural fracture. The Havok test injects an impact into the part system. A natural crash detachment across all models still needs visual certification.

Run 50026205956 exhausted desktop test budgets during frame sampling and the settings close action before persistence verification. Reduced CPU raster load addresses a suspected contributor. Confirm with repeated Actions runs. Renderer identification may be hidden by browser privacy settings.
