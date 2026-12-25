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

## Section 61 — Phase 2 world (reconciled 2026-12-25)

Full text: `MASTER_REQUIREMENTS_SECTION_61.md`. Acceptance for every row: its verification passes and the owner accepts the result.
Implementation beyond research and baseline waits for explicit owner authorisation (Section 61 preamble).

| ID | § | Requirement | Milestone | Depends | Verification | Status |
| --- | --- | --- | --- | --- | --- | --- |
| P2-01 | §2,§5 | 50+ verified game research entries and docs | P2 research | - | sources per entry; review | In progress |
| P2-02 | §3,§4 | Hardest-map research and difficulty matrix | P2 research | P2-01 | sources; no invented values | In progress |
| P2-03 | §6 | Geography research and dataset licences | P2 research | - | licence text linked | First pass done; SRTM and GLO-90 terms unverified |
| P2-04 | §7,§8 | Himalayan showcase route (truck and bus variants) | P2 build | owner authorisation; P2-02 | route metrics; drive test; review | Not started |
| P2-05 | §9 | Mountain terrain geometry, erosion, LOD, streaming | P2 build | P2-04 | render/collision consistency tests | Partial (procedural height field exists; not audited) |
| P2-06 | §10 | Road engineering validated against vehicle swept path | P2 build | P2-04 | swept-path tests for K-650 and Trishul 217 | Partial: measured, failures found (DR-136) |
| P2-07 | §11 | Terrain physics interfaces (friction, sink, tracks, edge collapse) | P2 interfaces; Phase 4 physics | P2-05 | unit tests; physics audit | Partial (see VEHICLE_PHYSICS_SPEC.md) |
| P2-08 | §12 | Environment rendering and asset registry | P2 build | P2-05 | comparable before/after captures | Partial |
| P2-09 | §13,§14 | Weather profiles and seasons with gameplay effects | P2 interfaces; Phase 5 | P2-07 | transition and grip tests | Partial |
| P2-10 | §15 | Hazards and recovery (winch, repair, reroute) | P2 interfaces; Phase 5 | P2-07 | recovery tests | Partial |
| P2-11 | §16 | Living regional world | Phase 5 | P2-04 | review | Partial |
| P2-12 | §17 | Truck and bus validation on showcase | P2 verify | P2-04 | drive scripts; recordings | Not started |
| P2-13 | §18,§19 | 100 genuinely different maps; similarity audit | Phase 6 | P2 acceptance | audit; manual review | Audited (`MAP_UNIQUENESS_MATRIX.md`); not met |
| P2-14 | §20,§21 | Browser feasibility and platform architecture | P2 baseline | - | measured limits in ENGINE_EVALUATION.md | Partial |
| P2-15 | §22,§23 | Performance budgets and controlled benchmarks | P2 baseline, then each step | - | rendered FPS, p95/p99, draws, memory | Partial (chase/cockpit samples only) |
| P2-16 | §24,§25 | Regression tests and real visual evidence | continuous | - | suite results; captures | Partial |
| P2-17 | §26 | IP and asset provenance | continuous | - | ASSET_LICENSES.md | In place; extend per asset |
| P2-18 | §31 | Persistent ruts, moisture, mud, road wear and repairs | Phase 4/5 | P2-07 | save/reload tests | Not started (tyre tracks are visual, not persistent) |
| P2-19 | §31 | Dynamic rivers, drainage, dust, banking validation | Phase 4/5 | P2-05 | unit tests | Not started / partial |
| P2-20 | §31 | Traffic rerouting, forecasts, road condition reports | Phase 5 | P2-10 | mission tests | Not started |
| P2-21 | §31 | Regional and spatial audio (tunnel, valley) | Phase 5 | P2-04 | listening review | Not started |
| P2-22 | §31 | Deterministic versioned world generation and save compatibility | P2 build | - | same-seed test; old-save test | Partial (seeded; not versioned) |
| P2-23 | §31 | Map authoring and validation tools; route connectivity | P2 build | P2-04 | tool run in tests | Not started |
| P2-24 | §31 | Offline play, long-duration stability, leak detection | Phase 7 | - | soak test with heap samples | Not started |

Reconciliation notes:

- **Overlap, not conflict:** Section 61 pulls physics, weather and season *interfaces* into Phase 2; full systems stay in Phases 4 and 5 of the Section 60 order.
- **Map identity:** the catalogue already has `himalayan-pass` (authored route) and many Himalayan variants. "Himalayan Death Pass" is to be built on the existing ID, not added as map 101, so saves stay valid (owner to confirm).
- **Width metadata:** `ExtremeMaps100.ts` blueprints list 2.8 m; generated roads are 4.4 m or wider for all 100 maps (measured 2026-12-25), matching the 4.2 m project rule.
- **Uniqueness:** 100 distinct horizontal shapes from 12 base templates; Section 61 §18 does not accept seed variation alone.
- **Earlier open items** (Phase 1 acceptance, save slot delete/naming, studio name, physical devices, listening check) remain open.

## Section 62 — garage upgrades (registered 2026-12-25)

Full text: `MASTER_REQUIREMENTS_SECTION_62.md`. Milestones: **Foundation** = data schema, compatibility, transactions, save migration, sockets (before vehicle modelling); **Modelling** = Section 60 phase 3 and the fleet pass; **Physics** = phase 4. None of it blocks Phase 2 map work. A row is done only when it meets §29.

| ID | § | Requirement | Milestone | Status |
| --- | --- | --- | --- | --- |
| G62-01 | §1 | Research customization systems with sources | Now (research) | Not started |
| G62-02 | §2 | Data-driven upgrade catalogue, 150+ meaningful variants (target ~200) | Vehicle modelling | Not started |
| G62-03 | §3 | Engine and powertrain upgrades wired to simulation | Physics | Not started |
| G62-04 | §4 | Suspension, axles, steering | Physics + modelling | Not started |
| G62-05 | §5 | Tyres and wheels with 3D change | Physics + modelling | Not started |
| G62-06 | §6 | Brakes and safety systems | Physics | Not started |
| G62-07 | §7 | Exterior accessories on the model | Modelling | Not started |
| G62-08 | §8 | Lighting and electrical | Modelling + physics | Not started |
| G62-09 | §9 | Recovery equipment and physical winch | Physics | Not started |
| G62-10 | §10 | Truck frame add-ons | Modelling + physics | Not started |
| G62-11 | §11 | Bus customization and capacity | Modelling | Not started |
| G62-12 | §12 | Interior and cockpit | Modelling | Not started |
| G62-13 | §13 | Paint, liveries, decals | Modelling | Not audited |
| G62-14 | §14 | Attachment sockets and fitment validation | Foundation | Not started |
| G62-15 | §15 | Non-destructive live preview | Foundation | Not started |
| G62-16 | §16 | Upgrade interface in the existing garage | Foundation | Partial (garage tabs exist) |
| G62-17 | §17 | Stat comparison from real configuration | Foundation | Not started |
| G62-18 | §18 | Transactional economy and inventory | Foundation | Not audited |
| G62-19 | §19 | Repair and maintenance | Physics | Partial (condition system exists) |
| G62-20 | §20 | Compatibility validation | Foundation | Not started |
| G62-21 | §21 | Versioned persistence | Foundation | Not started |
| G62-22 | §22 | Upgrade effects per surface and route | Physics | Not started |
| G62-23 | §23 | K-650 and Trishul 217 validation first | Modelling | Not started |
| G62-24 | §24 | Performance measures | Each step | Not started |
| G62-25 | §25 | Tests and gameplay evidence | Each step | Not started |
| G62-26 | §30 | Chassis configurations and advanced tuning | Physics | Not started |
| G62-27 | §30 | Mechanical inspection, fault codes, service history | Physics | Not started |
| G62-28 | §30 | Test-driving facility and dynamometer | After physics | Not started |
| G62-29 | §30 | Livery editor, plates, installation animations, visual damage | Modelling | Not started |
| G62-30 | §30 | Accessory effects on mass, drag, clearance, wading | Physics | Not started |
| G62-31 | §30 | New, used and refurbished parts economy | Foundation | Not started |

Skipped browser test (2026-12-25): the passenger bus, rockfall, cliff fall and reload test is written for `desktop-chromium` only. On mobile those paths are not covered in the browser; reload of a setting is (`save-persistence.spec.ts`).
