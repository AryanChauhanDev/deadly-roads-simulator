# Implementation checklist (keep current every session)

`[x]` built and checked, not yet owner-accepted · `[ ]` open. Per-requirement detail: FEATURE_TRACEABILITY_MATRIX.md.
Nothing here is accepted until the owner says so.

## Phase 1 — UI/UX (in progress)
- [x] Startup intro, loading scene, home screen, New/Load Game slots, pause label
- [x] Garage, world map, settings: full-screen restyle
- [ ] Garage and settings content restructured, not only restyled; save delete/naming
- [x] Compact HUD, gamepad functions menu
- [x] Left-side warning system (Section 60.1)
- [ ] Portrait phone HUD: rotate banner and speed panel cover the truck
- [ ] Reference comparison (owner screenshots needed)
- [ ] Menu music reviewed by ear
- [x] Desktop and mobile gameplay recordings (evidence/recordings, before the warning change)
- [ ] Physical phone and gamepad checks
- [x] Playwright suite, desktop and mobile emulation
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
- [ ] 60 FPS on named hardware  - [ ] Dependabot alerts on main  - [ ] Purge of old commit on GitHub

## Phase 8 — Native platforms and multiplayer (needs approval)
