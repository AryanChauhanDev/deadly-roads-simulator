# AAA-Inspired Graphics, Physics, and Browser Engineering Research

Research notes for Phase 01, checked on 2026-12-17. These notes translate public material into browser-game priorities; they do not claim access to proprietary engines, source code, vehicle data, or asset files. The named commercial games are visual and design references, not implementation templates.

## Public references and verified findings

| Reference | Publicly documented finding | Browser-game application |
| --- | --- | --- |
| [Gran Turismo 7 display settings](https://www.gran-turismo.com/us/gt7/manual/tips/01) and [online manual](https://www.gran-turismo.com/us/gt7/manual/option/01) | GT7 exposes display adjustments and lets PS5 players prioritize frame rate or ray-tracing/resolution. At 120 Hz some effects and resolution change. | Offer measured quality tiers and keep a frame-time budget. Effects that exceed the budget must scale down. This is a product-design lesson, not evidence about GT7's renderer internals. |
| [GT7 graphics and weather overview](https://www.gran-turismo.com/gb/news/00_1796083.html) | Polyphony Digital describes graphics-mode tradeoffs and weather effects on tire temperature, grip, and engine power. Public pages do not disclose its tire equations or cockpit renderer. | Keep quality modes explicit; model temperature and traction changes as validated gameplay systems. Treat cockpit, lighting, and tire visuals as reference observations only. |
| [SnowRunner official page](https://www.focus-entmt.com/en/games/snowrunner) and [FAQ](https://community.focus-entmt.com/focus-entertainment/snowrunner/blogs/275-snowrunner-faq) | The publisher describes driving heavy loads over mud, water, snow and ice, and vehicle changes such as tire chains and ride-height upgrades. The FAQ identifies its proprietary Swarm engine and terrain simulation. | Prioritize axle load, usable drive torque, surface grip and loaded-vs-empty behavior. The public sources do not disclose SnowRunner's tire equations. |
| [Death Stranding 2 official PlayStation page](https://www.playstation.com/en-us/games/death-stranding-2-on-the-beach/) | The public product description highlights connected open-world terrain, changing time and weather, and varied environments. It does not publish renderer or streaming internals. | Use as a composition and environmental variety reference only; do not infer its engine implementation. |
| [Horizon Forbidden West: deferred texturing](https://www.guerrilla-games.com/read/adventures-with-deferred-texturing-in-horizon-forbidden-west) | Guerrilla describes a visibility pre-pass, tiled deferred texturing, compute shading and foliage/alpha geometry work in Decima. | Keep foliage GPU work and overdraw measurable; Babylon/WebGPU's capabilities are not a drop-in copy of Decima's pipeline. |
| [RoadCraft engine devblog](https://community.focus-entmt.com/focus-entertainment/roadcraft/blogs/195-roadcraft-devblog-building-the-engine) | Focus describes limits around terrain materials, memory and physicalizing only nearby trees when interaction matters. | Stream detail and collision by relevance; keep distant scenery light and make debris/reconstruction persistent state rather than simulating every prop at full fidelity. |
| [BeamNG soft-body physics overview](https://www.beamng.com/game/about/physics/) | BeamNG documents a deformable node-and-beam vehicle structure, distinct from a single rigid chassis. | Treat it as a reference for visible damage and component coupling. Its model is not an appropriate claim for this browser build; start with Havok rigid bodies and validated custom wheel states. |
| [Babylon WebGPU guide](https://doc.babylonjs.com/setup/support/webGPU/) and [WGSL guide](https://doc.babylonjs.com/setup/support/webGPU/webGPUWGSL) | Babylon supports WebGPU and WebGL side by side. WGSL is WebGPU's shader language; Babylon can convert GLSL, but documents a WASM download/startup cost for conversion. | Prefer native WGSL for custom shaders, choose the renderer before scene creation, and retain a tested WebGL2 path. Verify startup and output on actual browsers. |
| [Babylon Physics V2](https://doc.babylonjs.com/features/featuresDeepDive/physics) and [Havok plugin](https://doc.babylonjs.com/features/featuresDeepDive/physics/havokPlugin/) | Babylon recommends Physics V2; its Havok integration runs a WASM engine through a Babylon plugin. | Use Havok for chassis/body collision and ray casts; keep custom tire forces bounded and observable. Physics V2 availability does not itself make a vehicle model realistic. |
| [Babylon scene optimization](https://doc.babylonjs.com/features/featuresDeepDive/scene/optimize_your_scene/), [instances](https://doc.babylonjs.com/features/featuresDeepDive/mesh/copies/instances), and [LOD](https://doc.babylonjs.com/features/featuresDeepDive/mesh/LOD) | Babylon documents draw-call reduction, instancing and mesh LOD as supported optimization tools. | Reuse meshes/materials for repeated scenery; profile before adding quality effects. Validate both GPU time and CPU scene work. |

## Driving HUD and cross-platform interaction research

These are design observations from publicly available documentation and official game listings, not claims about private engine implementation.

| Reference | Verified finding | Design direction for DEADLY ROADS |
| --- | --- | --- |
| [GT7 race views](https://www.gran-turismo.com/us/gt7/manual/race/03), [camera settings](https://www.gran-turismo.com/us/gt7/manual/drivingoption/05), and [MFD](https://www.gran-turismo.com/us/gt7/manual/race/04) | GT7 has distinct cockpit, hood, chase and other driving views, adjustable camera behavior, and a context-sensitive in-race display for vehicle controls and information. | Keep explicit camera choices and predictable controls. Put tuning and infrequent systems behind a compact contextual surface; leave road-critical cues available in motion. |
| [Euro Truck Simulator 2 Route Advisor redesign](https://blog.scssoft.com/2026/02/the-new-route-advisor-why-and-how-its.html) and [MFD design update](https://blog.scssoft.com/2026/06/introducing-multi-function-display.html) | SCS describes moving from one dense panel to optional single-purpose widgets; detailed job, vehicle-adjustment and service information moved to a separate Quick Info/MFD surface. SCS also reports feedback that some frequently used damage and finance data needed quick-access widgets again. | Separate the driving overlay from deeper systems, while retaining a clear way back to important status. Do not hide recovery, low fuel, brake heat or mission progress so deeply that a driver cannot act on them. |
| [Truckers of Europe 3 official Google Play listing](https://play.google.com/store/apps/details?id=com.WandaSoftware.TruckersofEurope3) | The listing offers tilt, buttons and a touch steering wheel as mobile input options, and separately lists weather, day/night, damage and fuel. These are publisher claims, not independent quality or physics measurements. | Preserve touch-safe steering/pedals and make camera and parking access practical on small screens. Avoid shrinking the desktop HUD into a phone-sized control grid. |
| [SnowRunner official game page](https://www.focus-entmt.com/en/games/snowrunner) | Focus describes heavy loads through mud, water and snow, plus vehicle upgrades and recovery-oriented off-road play. The page does not disclose the simulation equations. | Frame cameras to show wheel placement and the terrain ahead; validate contact and recovery behavior in this project rather than claiming parity. |

## Browser engine choice for this milestone

| Candidate | Current documented browser path | Fit and limitation |
| --- | --- | --- |
| Babylon.js + Havok WASM | Direct browser rendering with WebGPU and WebGL2 paths; this repository already has a runnable PWA, terrain, vehicles, save flow and tests. | Retain for the web client. The active scene currently renders in WebGL2; WebGPU still fails scene validation in the observed browser. The present blockout art is not evidence that Babylon cannot reach the desired visual bar. |
| Unreal Engine 5.9 | Epic now documents an **experimental** WebAssembly + WebGPU web target, with desktop “mobile deferred” and mobile “mobile forward” rendering tiers. Epic says the target currently accepts code-based projects; full desktop deferred support remains under investigation. [UE 5.9 release notes](https://dev.epicgames.com/documentation/unreal-engine/unreal-engine-5-9-release-notes?application_version=5.9) | This is a credible future prototype, but not yet a measured reason to replace the shipping browser client. Test a representative route, asset load, physics and browser memory before any migration decision. The existing native-client worktree is separate and has not built a playable Unreal project. |
| Unreal Pixel Streaming | Epic describes rendering and simulation on a remote Unreal host, then streaming interactive video/audio to web and mobile browsers. [Pixel Streaming overview](https://dev.epicgames.com/documentation/unreal-engine/overview-of-pixel-streaming-in-unreal-engine?lang=en-US) | Does not meet the requirement for direct local browser execution without mandatory cloud GPU hosting. Keep it optional only if hosted streaming is later accepted. |
| Unity 6.7 Web | Unity's current browser compatibility page lists WebGL 2/WebAssembly desktop browsers and support for some mobile browsers. [Unity Web browser compatibility](https://docs.unity3d.com/Manual/webgl-browsercompatibility.html) | It remains a viable WebGL-based option, but migration would still require rebuilding the current game systems and validating mobile memory/frame time. This evidence alone does not make a switch worthwhile. |

**Decision for this milestone:** keep Babylon.js + Havok for the direct-browser game. The observed problems are source-level HUD crowding, blockout vehicle/environment art, uncalibrated aggregate tire forces, and a broken WebGPU material path; none yet demonstrates that the runtime engine prevents the requested result. UE 5.9 Web should be reconsidered only after a version-pinned prototype passes browser startup, representative route rendering, interactive vehicle physics, memory/load, and repeatable device profiling. Native UE work remains isolated; do not treat its route-export tools as playable parity.

## Visible gameplay audit on 2026-12-17

- In the visible local browser at a `709 × 827` CSS-pixel viewport, the drive screen showed seven always-on top telemetry groups, eight text action buttons, a four-gauge cluster, and nine drivetrain/cabin buttons. The route, destination, status and controls occupied most of the upper and lower edges of the screen.
- The scene showed procedural low-detail truck and terrain blockouts. The HUD displayed an instantaneous `60 FPS · WebGL2` value on that capture; it was not a timed benchmark and does not establish steady 60 FPS.
- The user's reference images were used as composition direction only. They do not grant permission to reuse commercial models, textures, logos, UI artwork, maps or audio.
- Proposed interaction: keep a small route/destination card, speed/gear and immediate danger cues visible; group infrequent vehicle actions and detailed telemetry into labelled expandable surfaces. Keep keyboard, controller and mobile actions available, preserve focus/ARIA states, and respect reduced-motion preferences.

## Project audit and current evidence

- The checked-in project is a browser-native Babylon.js/React/TypeScript game. It already has WebGL2, opt-in WebGPU, Havok WASM, a 120 Hz fixed-step loop, procedural terrain and two original procedural vehicle builders. There is no licensed production truck GLB in the current asset manifest.
- `OriginalTruckBuilder` and `OriginalBusBuilder` compose the vehicles from generated box, cylinder and wheel meshes. They are useful blockout vehicles, but are not production-detail vehicle models. A new hero model requires original work or a traceable license and attribution.
- Vehicle body paint uses PBR parameter values, while environment illumination/reflection and authored normal/roughness texture sets are not yet a complete automotive material pipeline. A material shader cannot supply missing geometry or art direction.
- `HeavyVehiclePhysics` creates a Havok chassis body and raycast suspension, but engine force and tire friction are currently aggregated at chassis level. Wheel angular speed is derived from vehicle motion, yaw and aggregate slip rather than a separate wheel-inertia/drive-torque integration. The pre-change 6x4 truck configuration also treated its front axle as AWD in wheel-slip presentation despite that axle being marked non-driven.
- Front-wheel animation previously applied the same steering angle to the inside and outside tire. This phase adds Ackermann angles to steering presentation and per-wheel diagnostics; it does not yet replace the bicycle-style aggregate lateral tire model with independently solved tire contact forces.
- `BabylonEngineManager` now selects WebGL2 by default. A visible Chromium run initialized WebGPU but logged a fragment-stage input validation error (`17` fragment inputs against a `16` limit) and produced a black scene. WebGPU is retained behind `?renderer=webgpu` for diagnosis, not advertised as a working default.
- Baseline browser automation on `05b724e` passed 2/2 desktop Chromium end-to-end specs before these changes. The separate SwiftShader configuration is a software-rendered smoke test, not a GPU certification.
- Existing 60-frame telemetry samples on an Apple M3 desktop browser with WebGL2 reported Low: 56.2 FPS / 17.78 ms, High: 59.0 FPS / 16.94 ms, and Ultra: 58.0 FPS / 17.23 ms. These short averages include 112 active terrain chunks and do not contain p95 frame times. They do not establish a stable 60 FPS target across hardware, screen sizes, browsers, or thermal states.
- In the visible 1280×720 browser, the WebGL2 route and camera controls loaded. The instantaneous HUD varied during inspection and is not a controlled benchmark. A WebGPU capture showed a black scene with an uncaptured Babylon validation warning; this is a visual failure, not a performance result.

## Browser constraints and engineering assumptions

### Documented constraints

- WebGPU support depends on the browser, OS, GPU/driver and page security context. Babylon cannot convert an existing WebGPU scene into WebGL2 in place; backend selection has to happen before scene creation.
- 60 FPS allows about 16.67 ms for an entire displayed frame, including rendering, JavaScript, UI, physics and browser/compositor work. A desktop target is measurable, not universally guaranteeable.
- WebAssembly SIMD availability varies across browser/device versions; the Havok documentation calls out older iOS releases as unsupported.
- High-density screens can multiply pixel work. Texture quality, shadow maps, mirror render targets, post-processing and vegetation need resolution-aware budgets.
- Babylon capability checks do not certify that this project's full material/shader set will compile on a particular WebGPU adapter. The observed 16-input validation limit is adapter/runtime-specific evidence from the test browser, not a universal WebGPU limit.

### Project engineering assumptions to validate

- A single rigid chassis with raycast suspension and lightweight per-wheel state is a practical first browser vehicle model. It will not reproduce a commercial soft-body simulator.
- Native WGSL should reduce custom-shader conversion work at startup; actual compile time and frame time must still be measured on target browsers.
- Scene instancing, LOD, fewer mirror pixels and adaptive render scale can protect frame time, but quality settings must be tested on representative integrated and discrete GPUs.
- No available tire calibration data is assumed. Any grip curve is an authored approximation until checked against measured vehicle specifications and stopping/turning scenarios.

## Implementation priorities

1. Keep Babylon.js and the WebGPU target; use WebGL2 as the verified default until the current WebGPU scene pipeline passes real browser rendering tests. Add a renderer smoke check that asserts visible scene output, not only successful engine initialization.
2. Add per-wheel telemetry and correct driven-axle/Ackermann behavior without claiming independent tire physics.
3. Improve cockpit framing and steering/wheel visual synchronization, then certify actual in-game camera views.
4. Replace blockout assets incrementally with original or licensed hero meshes; maintain `ASSET_LICENSES.md` before adding external files.
5. Add a proper HDR/IBL and automotive texture pipeline only with measurable visual and frame-time comparisons.
6. Expand from aggregate forces toward per-wheel torque, brake, slip and suspension contact, using repeatable loaded/unloaded, low-grip, incline, braking and turning tests. Preserve fallback and Havok regression coverage.
7. Record hardware, browser, renderer, resolution, preset, warm-up period, p50/p95 frame times and physics time before calling a performance target certified.

## Custom engineering required

- The game's heavy-vehicle model, torque and gear behavior, per-wheel tire forces, suspension contacts, load transfer, collision and recovery must be authored and calibrated for this project's vehicles. No source-game equations are assumed.
- A real-world visual upgrade needs original or licensed truck, bus, passenger, terrain, vegetation, material, and sound assets. The references above do not grant reuse rights.
- Persistent road reconstruction, connected AI detours, emergency logistics, route-long certification, and resolution-aware performance budgeting are project systems, not features supplied by Babylon.js or Havok.

## Hardware and browser limits

- Desktop and mobile GPUs vary in WebGPU support, shader limits, memory, thermal headroom, and pixel throughput. WebGL2 is retained for compatibility, but neither backend guarantees 60 FPS at every resolution.
- SwiftShader is CPU software rasterization. Its 4–7 FPS measurements in this project are useful for smoke-test diagnosis only and must not be compared with physical GPU performance.
- The 60 FPS desktop goal means a mean frame budget of 16.67 ms; acceptance also needs p95/p99 frame-time captures, physics time, device model, resolution, preset, and a repeatable route/camera.
- For current measured values and unresolved CI timeouts, see [`PERFORMANCE_BENCHMARKS.md`](../PERFORMANCE_BENCHMARKS.md) and [`KNOWN_ISSUES.md`](../KNOWN_ISSUES.md).

## Driving, damage and recovery references

Ten PC and console references selected for relevance. This is a review of published material, not a sales ranking or instrumented tests of the games. The right column contains design proposals for this browser project.

| Reference | Published focus | Application to DEADLY ROADS |
|---|---|---|
| [SnowRunner](https://www.playstation.com/en-us/games/snowrunner/) | Hazardous freight routes through mud, snow and water | Keep load loss separate from driving. Let the driver select recovery. |
| [MudRunner](https://store.steampowered.com/app/675010/MudRunner?l=english) | Terrain reacts to weight and movement | Drive rut depth from load and slip, with bounded per-chunk storage. |
| [BeamNG.drive](https://www.beamng.com/game/about/physics/) | Structural node and beam simulation | Use breakable rigid components with local impact thresholds. Full soft bodies require a separate validated solver. |
| [Gran Turismo 7](https://eu.gran-turismo.com/gb/gt7/news/00_1462138.html) | Suspension and tyre simulation changes | Test contact forces and steering response independently of mesh animation. |
| [Euro Truck Simulator 2](https://eurotrucksimulator2.com/about.php) | Vehicle-specific truck recreation | Author different cab sightlines and steering travel for truck and coach. |
| [American Truck Simulator](https://americantrucksimulator.com/) | Garages and fleet careers | Preserve damaged rigs across saves, with explicit repair costs. |
| [Bus Simulator](https://www.bussimulator.com/en/) | Multiple bus types and passenger service | Check door operation and boarding against the selected vehicle. |
| [RoadCraft](https://www.focus-entmt.com/en/games/roadcraft) | Debris removal and infrastructure repair | Give roadside debris physical occupancy until cleared. |
| [Expeditions](https://www.focus-entmt.com/en/games/expeditions-a-mudrunner-game) | Off-road scouting tools | Make recovery selection accessible while inspecting the stranded vehicle. |
| [Horizon Forbidden West PC](https://www.guerrilla-games.com/horizon-forbidden-west-complete-edition-pc-request-support) | Hardware-dependent PC requirements | Benchmark resolution and foliage density separately on each device. |

The supplied visual references show subdued ground colours, haze separating mountain layers, framed windscreens and compact corner instruments. Use original geometry, materials and sound. Do not treat promotional screenshots as performance evidence.
