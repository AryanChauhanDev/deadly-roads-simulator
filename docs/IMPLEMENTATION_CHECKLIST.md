# Implementation checklist (keep current every session)

`[x]` built and checked, not yet owner-accepted · `[ ]` open. Per-requirement detail: FEATURE_TRACEABILITY_MATRIX.md.
Nothing here is accepted until the owner says so.

## Phase 1 — UI/UX (in progress, NOT accepted)
- [x] Studio card and animated logo, startup, loading scene, home screen, New/Load Game slots, pause menu
- [x] Exit flow (save, then close), Recovery & Rescue from pause
- [x] World map full screen
- [x] Garage restructured: Vehicles, Inspect, Customise, Upgrades, Condition
- [x] Settings restructured: seven categories, menu music volume, persisted
- [x] Compact HUD, gamepad functions menu, left-side warnings (Section 60.1)
- [x] Portrait and landscape phone HUD clear of vehicle and road (emulation only)
- [x] Off-cliff warning, Rescue action and fall recovery checked in the browser
- [x] Desktop, ultrawide, portrait and landscape recordings, chase and cockpit (local, not in Git)
- [x] SnowRunner reference notes (UI_REFERENCE_SNOWRUNNER.md); several screens not observed
- [x] Playwright suite, desktop and mobile emulation
- [x] Indoor workshop: level camera, PBR surfaces, soft shadows, reflections, vehicle thumbnails, inspection controls
- [ ] Garage visual quality accepted by the owner (hero truck Garuda K-650, hero bus Trishul 217)
- [ ] Authored vehicle and prop models and textures (needs an artist or licensed assets)
- [ ] Save slot delete and naming
- [ ] Studio name (placeholder "Deadly Roads Studio")
- [ ] Menu music and game audio reviewed by ear (signal level measured only)
- [ ] Physical phone and gamepad checks
- [ ] Owner visual acceptance

## Phase 2 — Himalayan showcase map
- [ ] Geographic and licence research (60.3)  - [ ] Game research, 30 titles (60.2)
- [ ] Terrain, materials, vegetation, lighting, atmosphere (60.8, 60.10)  - [ ] Owner acceptance

## Phase 3 — One truck and one bus
- [ ] Production-quality truck  - [ ] Production-quality passenger bus  - [ ] Owner acceptance

## Phase 4 — Vehicle physics
- [ ] Gap list from VEHICLE_PHYSICS_SPEC.md closed and tested

## Phase 5 — Living world
- [ ] Weather with physical effects (60.6)  - [ ] Seasons (60.7)  - [ ] Traffic, passengers, missions, recovery (60.9)

## Phase 6 — 100 maps and fleet
- [ ] Contrast showcases: desert, rainforest, polar, coastal  - [ ] Similarity audit (60.11)
- [ ] 100 maps verified one by one (60.4, 60.5)  - [ ] World map progression (60.14)  - [ ] Fleet quality pass

## Phase 7 — Performance, security, regression
- [ ] 60 FPS on named hardware  - [ ] Dependabot alerts on main (fixed on the feature branch, needs merge)  - [ ] Purge of old commit on GitHub

## Phase 8 — Native platforms and multiplayer (needs approval)
