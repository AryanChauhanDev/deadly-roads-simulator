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

### Phase 2 implementation authorization (owner, 2026-12-25)

Work on `himalayan-pass` itself, no 101st map; no merge to main; no mass production of vehicles, upgrades or maps
in this phase; owner acceptance is asked for only with playable results. The owner is told before advanced
environment work starts.

| ID | Requirement | Status |
| --- | --- | --- |
| P2A-01 | Bends fit the real bus and truck (length, wheelbase, lock, overhang); narrow, steep and unguarded as before | Done for `himalayan-pass` (`himalayanSweptPath`) |
| P2A-02 | Both ways, empty and loaded, traffic off | Done, see `TEST_RESULTS.md` |
| P2A-03 | Traffic must not go under the bus | Done (`trafficBodyContact`) |
| P2A-04 | Both ways with traffic | Done, loaded: 5 of 5 full drives on the final code, see `TEST_RESULTS.md`. Empty with traffic: not run |
| P2A-05 | Terrain version, old positions put back on the road, rollback | Done: `geometryVersion` 3; a save from an older or newer road is re-seated |
| P2A-06 | Mountains, cliffs, valleys, rock, vegetation, rivers, waterfalls, villages, construction, landslides, surfaces | Not started |
| P2A-07 | Terrain detail near the road, material blending, chunk LOD, streaming, instancing, disposal | Partly exists; audit not started |
| P2A-08 | Day and night, rain, fog, storm, snow, wet roads, traction | Partly exists; integration not started |
| P2A-09 | Before and after: FPS, frame time, draw calls, memory, loading | Not started |
| P2A-10 | Real screenshots and recordings, compared with the approved reference | Not started |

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
| P2-04 | §7,§8 | Himalayan showcase route (truck and bus variants) | P2 build | owner authorisation; P2-02 | route metrics; drive test; review | In progress: forks rebuilt; truck reaches summit in two drives; bus blocked at DR-136 bend |
| P2-05 | §9 | Mountain terrain geometry, erosion, LOD, streaming | P2 build | P2-04 | render/collision consistency tests | Partial (procedural height field exists; not audited) |
| P2-06 | §10 | Road engineering validated against vehicle swept path | P2 build | P2-04 | swept-path tests for K-650 and Trishul 217 | Partial: both forks pass for both vehicles; other bends open (DR-136) |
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

## Section 63 — fleet, trailers, cargo (registered 2026-12-25)

Full text: `MASTER_REQUIREMENTS_SECTION_63.md`. IDs F63-nn = Section 63 §nn. Phase 2 map work comes first; fleet work
starts with the research catalogues (§36 order). Supersedes earlier fleet targets (152; the 200 and 250 revisions it
names were not received in this session). A row is done only with gameplay evidence and owner acceptance.

| ID | Requirement | Milestone | Status |
| --- | --- | --- | --- |
| F63-01 | Existing Project Continuity | All | In place; keep |
| F63-02 | Mandatory Global Game Research | Research (after Phase 2) | Not started |
| F63-03 | Complete 300-Vehicle Distribution | Fleet | Not started |
| F63-04 | Individual Visual Catalogue of All 300 Vehicles | Research (after Phase 2) | Not started |
| F63-05 | Vehicle Uniqueness Standard | Research (after Phase 2) | Not started |
| F63-06 | Professional AAA-Inspired Vehicle Modelling | Modelling | Not started |
| F63-07 | Functional Cockpit and Interior | Modelling + physics | Not started |
| F63-08 | Realistic Vehicle Physics Architecture | Physics | Partial (shared physics exists) |
| F63-09 | Vehicle Animation | Modelling + physics | Not started |
| F63-10 | Minimum 50 Separate Trailers and Implements | Research (after Phase 2) | Not started |
| F63-11 | Extremely Long Trailer Transport | Trailer physics | Not started |
| F63-12 | Actual Trailer Coupling | Trailer physics | Not started |
| F63-13 | Real Trailer Physics | Trailer physics | Not started |
| F63-14 | Actual Visible Cargo | Cargo | Not started |
| F63-15 | Cargo Loading and Unloading | Cargo | Not started |
| F63-16 | Cargo Weight and Load Distribution | Cargo + physics | Not started |
| F63-17 | Cargo Securing and Movement | Cargo + physics | Not started |
| F63-18 | Heavy-Haul and Oversized Transport Missions | Missions | Not started |
| F63-19 | Agricultural Tractor Functionality | Agricultural | Not started |
| F63-20 | Construction Machinery Functionality | Construction | Not started |
| F63-21 | Passenger Bus Simulation | Bus | Partial |
| F63-22 | Vehicle Recovery and Rescue | Recovery | Not started |
| F63-23 | Complete Section 62 Garage Integration | Garage (Section 62) | Partial (garage exists) |
| F63-24 | Trailer Customization Workshop | Garage (Section 62) | Not started |
| F63-25 | Vehicle and Trailer Damage | Physics | Not started |
| F63-26 | Vehicle Audio | Audio | Partial (procedural audio) |
| F63-27 | Lighting and Electrical Systems | Modelling | Not started |
| F63-28 | Weather and Environmental Integration | Living world | Not started |
| F63-29 | AI Vehicles and Convoys | Living world | Not started |
| F63-30 | Vehicle and Map Compatibility | Each map | Not started |
| F63-31 | Dealership, Fleet Management and Economy | Economy | Partial (economy exists) |
| F63-32 | Save Persistence | Foundation | Partial (versioned saves) |
| F63-33 | Cameras and Controls | Each step | Not started |
| F63-34 | Performance Engineering | Each step | Not started |
| F63-35 | Browser and Native Platform Feasibility | Platforms | Not started |
| F63-36 | Quality-First Vehicle Production | All | Not started |
| F63-37 | Automated Testing | Each step | Not started |
| F63-38 | Actual Gameplay Verification | Each step | Not started |
| F63-39 | Visual Evidence | Each step | Not started |
| F63-40 | Controlled Performance Verification | Each step | Not started |
| F63-41 | Intellectual Property and Asset Licensing | All | Not started |
| F63-42 | Intelligent Model Routing | All | Not started |
| F63-43 | Persistent Documentation | All | Not started |
| F63-44 | Git and Release Discipline | All | In place; keep |
| F63-45 | Final Acceptance Criteria | Final | Not started |

### Universal customization addendum (IDs U63-nn = addendum §nn)

Raises the Section 62 catalogue floor from 150 to **505** distinct functional entries (category minimums in the addendum sum to 505).

| ID | Requirement | Status |
| --- | --- | --- |
| U63-01 | Mandatory Content Targets | Not started |
| U63-02 | Global Garage Research | Not started |
| U63-03 | Complete Upgrade Catalogue | Partly: 45 of 505 |
| U63-04 | Mandatory In-Game Visual Persistence | Not started |
| U63-05 | Functional Mechanical Upgrades | Partly: 45 parts defined, 37 on sale with a measured effect on the road; 8 wait for physics; none shown on the model |
| U63-06 | Modular Vehicle Attachment Architecture | Not started |
| U63-07 | Vehicle-Specific Customization | Not started |
| U63-08 | Professional Interactive Garage | Not started |
| U63-09 | Actual Functional Statistics | Not started |
| U63-10 | Upgrade Compatibility and Safety | Not started |
| U63-11 | Economy and Progression | Not started |
| U63-12 | Functional Test Drive | Not started |
| U63-13 | Automated and Gameplay Verification | Not started |
| U63-14 | Performance | Not started |
| U63-15 | Production Order and Documentation | Not started |

### Reconciliation with the existing 152 vehicles (needs owner decision)

Existing: 2 hand-built (truck, bus) and 150 catalogue vehicles = 30 archetypes x 5 variants.

| Section 63 group | Target | Existing that would map | New needed |
| --- | --- | --- | --- |
| A cargo trucks | 80 | 36 | 44 |
| B buses | 70 | 51 | 19 |
| C tractor units | 40 | 0 | 40 |
| D agricultural tractors | 35 | 45 | 0 (10 over) |
| E construction | 30 | 15 (5 crane, 5 mixer, 5 construction tractor) | 15 |
| F recovery and service | 25 | 0 | 25 |
| G scouts and support | 20 | 5 (pickups) | 15 |

Keeping every existing vehicle gives about 310, not 300. Section 63 §3 requires approval before removing or
reclassifying. Separately, how many of the five variants per archetype count as distinct under §5 is not audited;
it may be far fewer than 150, which would raise the number to build.

## Sections 66, 67, 69 — caching, engine, platforms (registered 2026-12-26)

Only the caching audit is done. Nothing else below is implemented or measured under these sections yet. Full text in
`MASTER_REQUIREMENTS_SECTION_66.md`, `_67.md`, `_69.md`. Order set by the owner: Stage A physics, then notice before the environment stage; caching fixes go into the Phase 2 architecture.

- [x] R66-01 Audit existing caching: `ENGINEERING_AUDIT.md`, caching audit. By reading code and build; measurements are R66-08
- [ ] R66-02..07 Asset caching, on-demand loading, offline packages, storage controls, safe updates, save protection
- [ ] R66-08 Before and after measurements on real browsers
- [ ] R67-01 Audit existing rendering, CPU and memory optimisations
- [ ] R67-02..05 GPU, CPU/memory, browser features, graphics presets, each benchmarked separately
- [ ] R69-01 Capability detection and graceful fallbacks
- [ ] R69-02 Playwright Chromium, Firefox and WebKit runs
- [ ] R69-03 Real Windows, Mac, Android, iPhone and iPad hardware (needs the owner's devices)
- [ ] R69-04 Compatibility matrix, feature support, device profiles and test report documents

- [x] R66-A Versioned model files (DR-155): content-hash cache keys; tested in Node, model cache not exercised in a browser
- [ ] R66-B On-demand caching of textures and thumbnails (DR-156): cached on first use; no packages or prefetch, offline drive untested
- [x] R66-C Updates wait for Update Now or the next start (DR-157): tests, and one Chrome run of install, update and offline reload; several tabs tested only with fake locks
- [x] R66-D One copy of the physics file (DR-158): build total 2,056,032 bytes smaller
- [x] R66-E Storage screen in Settings: tests; layout not reviewed by the owner
- [x] R66-F Save export and import with refusal of bad files and undo: tests; download and upload not tried in a browser
- [ ] R66-G Tests: cold, update and offline reload done in Chrome; interrupted update, update while driving, real tabs, full storage and other browsers not done in a browser

## Sections 64, 65, 68 (registered 2026-12-26)

- Section 64, AI orchestration: suspended by the owner. Claude Code only; no Codex, workflows or Ultracode without authorization for the task.
- [ ] R65-01 Graphify knowledge graph kept up to date. No graph exists in this repository and the tool is not installed; installing it needs the owner's approval
- [ ] R68-01 Evaluate SIMD, SharedArrayBuffer and threaded physics; check hosting before cross-origin isolation
- [ ] R68-02 Frame pacing, input latency, GPU-driven rendering, hierarchical LOD, mip streaming, progressive loading
- [ ] R68-03 CDN, Brotli, HTTP/3 (depends on hosting)
- [ ] R68-04 Background tabs, memory budget, device detection, adaptive audio
- [ ] R68-05 WebTransport and WebRTC evaluation for later multiplayer
- [ ] R68-06 Automated performance regression tests

## Section 70 — parallel development (registered 2026-12-26)

Full text: `MASTER_REQUIREMENTS_SECTION_70.md`. It allowed Dynamic Workflows and Ultracode; the owner cancelled all delegation on 2026-12-26 (`CLAUDE.md`), and its other requirements stand. Codex stays suspended. Tasks, owners and blockers: `DEVELOPMENT_QUEUE.md`.
