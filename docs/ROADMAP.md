# DEADLY ROADS — Master Requirements Checklist

Every major and minor requirement from the AAA graphics, SnowRunner visual
fidelity, complete UI/UX and persistent-handoff directives. Items are never
silently removed; deferred/infeasible items stay listed with a reason.
Statuses: Not Started / In Progress / Implemented / Tested / Verified.
Evidence must be honest (screenshots, tests, measurements) — no fake claims.
Root `../ROADMAP.md` remains the long-term product roadmap; this file is the
requirements tracker. Last updated: 2026-12-18, Milestone 3 fleet/UI/environment/AAA components.

## Rendering engine
- [Tested] WebGL2 rendering with fallback preserved (default backend)
- [In Progress] WebGPU rendering where practical (opt-in; WGSL sky pending)
- [Tested] Physically based rendering materials
- [Implemented] Image-based lighting (procedural sky-derived IBL)
- [Implemented] HDR environment lighting intensity per preset
- [Implemented] Physically plausible sunlight / day-night sun
- [Implemented] Cascaded shadow maps with per-preset filtering
- [Implemented] Ambient occlusion (SSAO2 High+, preset-scaled; physical-GPU QA pending)
- [Implemented] Screen-space reflections (Cinematic preset, support-probed)
- [In Progress] Atmospheric scattering (procedural sky + fog; no volumetrics)
- [In Progress] Volumetric fog approximation (exp2 fog, smoothed transitions)
- [Implemented] Physically plausible exposure per preset
- [Tested] Cinematic tone mapping (ACES pinned)
- [Implemented] Anti-aliasing (canvas MSAA + preset FXAA)
- [Implemented] Dynamic resolution scaling (governor, preset-bounded)
- [Implemented] High-quality texture filtering (anisotropy 16 on procedural PBR sets)
- [Tested] GPU instancing (thin-instance vegetation/boulders, pre-existing)
- [Tested] Level-of-detail systems (terrain chunk LOD, pre-existing)
- [In Progress] Frustum/occlusion culling (Babylon frustum culling; occlusion pending)
- [Implemented] Asynchronous asset loading (chunk streaming + lazy GLB fleet loading, LRU cache)
- [Implemented] Graphics presets Low/Medium/High/Ultra/Cinematic
- [Implemented] Configurable shadow/vegetation/reflection/draw-distance/post settings via presets
- [In Progress] 60 FPS on suitable hardware (unverified on physical GPU)

## Vehicles (visual; physics owned by Codex branch)
- [In Progress] Accurate real-world proportions (procedural models)
- [Implemented] Detailed chassis and bodywork (profile-prism cab/hood, C-channel frame, axles/diffs/propshafts; procedural, not GLB)
- [Implemented] Realistic tyre geometry and tread (lathe profile + geometric chevron/shoulder lugs)
- [Implemented] PBR rubber and metallic materials
- [Implemented] Detailed headlights/taillights (twin-round, fog, tail clusters, emissive lenses)
- [In Progress] Functional indicators
- [Implemented] Windshield reflections (glass PBR + environment intensity)
- [Tested] Side mirrors (RTT, pre-existing)
- [Implemented] Detailed cabin interiors (dash, seats, headliner, bus 36 seats/passengers; cab camera framing QA pending on GPU)
- [Tested] Dashboard instruments (pre-existing)
- [Tested] Steering wheel animation (pre-existing)
- [Implemented] Suspension visual articulation (leaf/coil springs, shocks, radius rods; pivots unchanged)
- [Tested] Wheel rotation synchronized with physics (pre-existing)
- [In Progress] Brake/reverse lights
- [Implemented] Dirt, dust, mud and wetness effects on vehicles (dust-wash paint, mud splatter decals, wetness response)
- [Implemented] Authored original GLB truck/bus assets — M3: 150 parametric GLB fleet (50/50/50), Blender rebuild script; hand-authored refinement pending
- [In Progress] No simple rectangular boxes as final models — improved (beveled/profile geometry, merged detail) but still procedural primitive-composed; authored GLB remains the end state

## Environment / SnowRunner-fidelity world
- [Tested] Dangerous mountain passes, narrow cliffside roads (pre-existing)
- [Tested] Realistic road elevation/gradients (pre-existing)
- [Tested] Deep valleys and ravines (pre-existing)
- [Implemented] Natural rock formations (displaced icosphere boulders/erratics/talus, strata vertex color)
- [Implemented] Mountain vegetation / pine forests (road-biased clustered pines/shrubs/tufts, treeline gating)
- [Tested] Rivers and water crossings (fords + M11 animated cliffside waterfalls on `monsoon-valley`/`himalayan-pass`)
- [Implemented] Roadside villages / settlements (M3 stone houses, tea stall, chorten, prayer wheels)
- [Tested] Bridges and tunnels (M11 `BridgesAndTunnelsSystem`: timber/Bailey gorge bridges with `<= 0.22 m` wheel curbs & zero cliff guardrails + cantilevered rock-cut half-tunnels `>= 5.2 m` clearance)
- [In Progress] Construction zones / road crew
- [Implemented] Damaged road surfaces (rut bands, edge breakup, mud/asphalt splat layers)
- [Tested] Landslide environments (rockfall zones, pre-existing)
- [Implemented] Snow-covered peaks / snow surfaces (patchy snowline vertex color + snow PBR splat layer)
- [Implemented] Mud/gravel/wet road surface visuals (9 procedural PBR sets + terrain splat shader, puddle wetness)
- [Implemented] Persistent tyre tracks (M3 decal ribbons, slip/wetness-aware); mud height deformation still pending
- [Implemented] Natural roadside debris (talus, fallen debris, retaining walls, milestones, signage, prayer flags)
- [In Progress] Non-repetitive terrain, no visibly tiled textures (leopard mottling killed, macro breakup; close-up tiling still visible in places)
- [In Progress] One visually exceptional playable mountain route (hero route detailed; not yet SnowRunner-grade, GPU QA pending)

## Weather and atmosphere
- [Tested] Dynamic day/night, sunrise/sunset (pre-existing)
- [In Progress] Realistic cloud coverage
- [Tested] Rainfall (pre-existing; preset particle scaling now wired)
- [Tested] Snowfall (M11 `SnowfallSystem`: camera-anchored preset-scaled primary flakes + blowing spindrift, eye-level volume + prewarm, verified on `snow-summit`)
- [Tested] Mountain fog (pre-existing; transitions smoothed)
- [In Progress] Thunderstorms (lightning in sky shader)
- [Implemented] Wet roads / wetness material response
- [Implemented] Water puddles (wetness-driven reflective patches in terrain splat shader)
- [Implemented] Headlight illumination (detailed housings + existing spot lights repositioned)
- [Implemented] Dust particles (M3 pooled dust/spray system)
- [Implemented] Wind-driven vegetation (M3 wind-sway shader, weather-coupled)
- [Implemented] Atmospheric mountain haze (fog tracks horizon)

## UI/UX system
- [Tested] Design system: semantic tokens (§25.2 slate-charcoal/sandstone/ivory/alpine-blue, WCAG AA contrast tests)
- [Tested] Icon system (original 24×24 stroke SVG library in `src/ui/Icons.tsx`, zero emoji icons)
- [Tested] Responsive breakpoints + reduced-motion + colorblind-safe + high-contrast support
- [Tested] Accessibility: contrast/focus (automated token contrast assertions, `useModalFocusTrap`, root text scale presets 100/125/150% up to 150%; physical screen-reader & glare contrast audit pending)
- [Implemented] Startup/loading screen with real init-stage progress (M3)
- [Tested] Cinematic main menu (real controls only)
- [In Progress] Continue/new journey, free drive (exist); career mode (pending)
- [Tested] Garage with real customization (pre-existing; visual polish pending)
- [Implemented] Interactive 3D garage inspection (M3 fleet showroom, live-scene preview + turntable)
- [Tested] World map and navigation UI (M3 minimap + contracts board; M13 interactive `WorldMapModal` with real road graph, elevation profile, rockfall status, pan/zoom & custom waypoints)
- [Tested] Driving HUD with real telemetry only
- [In Progress] HUD navigation/route objectives/warnings completeness
- [Tested] Pause/settings with persistence (pre-existing)
- [In Progress] Graphics/controls/audio/accessibility settings completeness
- [Tested] Mission selection, recovery interface (pre-existing) — recovery dialog DEFERRED TO END 2026-12-18 per Aryan, gated off via RECOVERY_DIALOG_ENABLED, systems retained in code
- [In Progress] Career progression / trip completion / accident reporting UI
- [In Progress] Dynamic event warnings
- [Implemented] Motion design with reduced-motion respect
- [Tested] UI audio (M13 procedural Web Audio `UiAudioSystem`: click/confirm/back/focus synced with mute/volume)
- [Tested] Keyboard navigation + gamepad driving/prompts + menu gamepad navigation (`Start`/`B`/`D-pad`/`A` verified in unit tests; physical controller playtest pending)
- [Tested] Multiple viewports (1280×720, 390×844 screenshots)
- [Verified] Every implemented button works — menu/HUD controls wired to real
  functionality; unavailable systems documented, not faked

## QA, performance, handoff
- [Tested] Before/after screenshots at desktop + mobile viewports
- [In Progress] Screenshot comparison automation
- [Not Started] Gameplay recording capture
- [Implemented] Frame time / draw call / vertex measurement (telemetry)
- [In Progress] GPU usage and asset-loading measurement
- [Verified] No fabricated FPS/quality claims (SwiftShader labeled as CPU raster)
- [Implemented] Persistent handoff docs (AGENTS, AI_HANDOFF, DEVELOPMENT_STATUS,
  ROADMAP checklist, TEST_RESULTS, PERFORMANCE_REPORT; root ARCHITECTURE/
  KNOWN_ISSUES canonical)
- [Implemented] Isolated branch/worktree; physics branch untouched
- [In Progress] Meaningful commits + push of validated branch (this milestone)
- [Verified] No merge to main without approval; no secrets/unlicensed assets
- [Tested] Full Playwright e2e green run (`expedition-boot.spec.ts` 2/2 + `deadly-roads.spec.ts` 2/2 = **4/4 PASS** in M14 `v0.9.6`; see `TEST_RESULTS.md`)

## Milestone 3 additions (2026-12-18)
- [Implemented] 50 trucks + 50 buses + 50 tractors, every model different (parametric GLB, catalog, validation 150/150)
- [Implemented] Fleet garage showroom: category tabs, search/sort, spec sheets, 3D preview, select & drive any vehicle incl. tractors
- [Implemented] Photo mode (orbit/FOV/hide HUD/PNG capture), minimap, contracts board, progression XP/level from real stats
- [Implemented] Accessibility: colorblind-safe palette, reduced motion, HUD scale, high contrast (persisted)
- [Implemented] AAA component matrix (docs/AAA_COMPONENT_MATRIX.md) + 200-entry S/S+ skills/repos registry (docs/OPEN_SOURCE_REFERENCES.md)
- [Implemented] Ambient birds, distant snow-ridge haze, settlements, landslide closure signage, ford foam
- [In Progress] Replay system, fatigue/rest, UI audio, multiplayer, mod loader, structured tutorial (see AAA matrix)
- [Not Started] Bridges and tunnels; snowfall (unchanged from above)

- [Tested] M4b steering yaw drive + speed-sensitive lock (heading-change regression test, browser evidence m4b-steering-turn.png)
- [Tested] 60 FPS render lock default desktop+mobile (frame-pacing tests 60/75/120/144 Hz; Mac GPU FPS unverified)

## Milestone 9 — V2.2 Cross-Platform Input & AAA UI Overhaul (2026-12-20, `v0.9.5`)
- [Tested] `M9-24.1` Authoritative `InputActionRegistry` (24 actions, capability predicates across all 152 vehicles, conflict-detecting live keyboard remapper + per-action unbind + locked `F9`/`Escape` protection + live HUD/Photo-Mode sync + persistence)
- [Tested] `M9-24.2` Input context isolation (`driving`/`menu`/`modal`), editable-target + OS modifier chord + `Shift+H` guards, `blur` + `visibilitychange` keyboard+touch clear, brake-priority arbitration, multi-slot gamepad disconnect cleanup + menu-context gamepad navigation
- [Tested] `M9-24.3` Mobile touch ergonomics: neutral-start rotating circular SVG wheel with `±180°` unwrap & hub-crossing guard, PointerEvent/TouchEvent double-fire suppression, multi-touch `onPointerDown` discrete controls, top-right `CAM`+`MENU`, expandable `VEH` drawer, centered speed/gear cluster, landscape & portrait left-handed mirror, `>= 44×44px` targets, 0 overlaps across 844×390 & 390×844
- [Tested] `M9-25.1` Unified §25.2 design tokens + root `--dr-ui-scale` (`100/125/150%`) + `useModalFocusTrap` + split-rail open 3D Garage Showroom (`44.5%` open center, non-clipped `TRACTORS 50`) + first-paint lit 3D Main Menu + non-clipped Minimap labels + single-row desktop toolbar (`18.7%` 720p HUD footprint) + narrow desktop HUD preservation + level-accurate mission/stop copy (zero raw `node-*` IDs)
- [Tested] `M9-25.2` Safe service-worker checkpoint reload gating (never reloads mid-drive; defers to pause/menu) + 60 Hz `visualTick` offload & memoized HUD/Minimap
- [Implemented] `M9-25.3` Full §25.10 UI documentation suite (`docs/UI_ART_DIRECTION.md`, `UI_SCREEN_REGISTRY.md`, `UI_LAYOUT_SPEC.md`, `UI_COMPONENT_STATE_MATRIX.md`, `UI_VERIFICATION.md`, `M9_V22_UI_INPUT_REPORT.md`)
- [In Progress] `M9-DEV.1` Physical Mac & iPhone 17 hardware 60 FPS + physical touch ergonomics verification (pending owner playtest)

## Milestones 10–14 — World Realism, AI Cliff-Tumble/GLB, Full UI Suite & E2E Green (2026-12-20, `v0.9.6`)
- [Tested] `M11-WORLD` `SnowfallSystem` (preset-scaled primary + spindrift flakes, floating-origin rebase, `snow-summit` verified), `BridgesAndTunnelsSystem` (timber/Bailey bridges w/ zero cliff guardrails + rock-cut half-tunnels `>= 5.2 m` clearance), `WaterfallsAndMudSystem` (cliffside waterfalls + mud/snow-rut zones + `getMudDragAt()`), and layered foliage silhouette pass (`HeroRouteDetail`, `OpeningPineCanopy`, `LevelProps`)
- [Tested] `M10/M12-AI` Bounded `AiCliffTumble` physics (`TrafficAISystem` + `MountainHeightField` bounce/water settle/recycle) and pooled `AiGlbAdapter` for fleet GLB AI meshes with procedural fallback
- [Tested] `M13-UI` Interactive `WorldMapModal` (real road graph, elevation strip, passing bays, rockfalls, custom waypoints), `TouchLayoutEditorModal` (per-orientation drag/snap/scale/opacity/presets/undo-redo), 4-step `TutorialModal` with live keybindings, English/Hindi (`हिन्दी`) `i18n` with verified `150%` UI text scale (`21 px` body, `0 px` overflow), procedural `UiAudioSystem`, dedicated 3/4 Hero Main Menu camera, and dirty-only modal redraw gating
- [Tested] `M14-QA` Modernized `tests/e2e/deadly-roads.spec.ts` (**4/4 E2E PASS** across `expedition-boot` + `deadly-roads`), `scripts/v23-full-qa.mjs` 7-capture visual sweep (**0 console/page errors**), `31/31` unit/integration suites (**1,149/1,149 PASS**), `150/150` fleet GLBs valid
- [In Progress] `M14-HW` Physical Mac & iPhone 17 GPU FPS, real USB/Bluetooth gamepad play, and VoiceOver/NVDA accessibility audit (pending owner hardware test)
