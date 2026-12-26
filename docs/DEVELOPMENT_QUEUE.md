# Development queue (Section 70)

One row per piece of work. Requirement detail stays in `IMPLEMENTATION_CHECKLIST.md` and
`FEATURE_TRACEABILITY_MATRIX.md`; this file only says what is done in which files and what blocks it.

2026-12-26, later: the owner cancelled parallel execution and delegation (`CLAUDE.md`). The main session now does
these tasks itself, one at a time, and checks its own diff; "Specialist" below is only the kind of work. What the
agents had written is committed on the local `feat/s70-*` branches, unreviewed.

A task is done only after its diff is checked, it is merged into the development branch and the full run passes there.
`main` is not merged.

Status words: Running, Review, Integrated, Queued, Blocked (says on what).

| Task | Requirements | Pri | Depends on | Specialist | Files | Acceptance and tests | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Q-A1 Stage A drives | P2A-04, DR-145..166 | 1 | - | Integrator | `src/physics`, `src/ai`, `src/game` | 16 held and the live drives, crash measurements, full test run, build, audit, e2e; every failure explained | Running |
| Q-E1 Caching and safe updates | R66-A..G, DR-155..158, R69-01 | 1 | - | Browser engineer (Sonnet, high) | `vite.config.ts`, `src/pwa`, `src/platform`, `src/storage`, `src/ui/storage` | A changed model reaches the player at once; no reload during a drive; offline play; saves never cleared; import refuses bad files | Integrated (parts 5 to 7 of Section 66 partly; budgets, download packages, progress, Wi-Fi-only and prefetch not built) |
| Q-D1 Upgrade foundation | G62-14, 15, 17, 18, 20, 21; Section 63 addendum | 1 | - | Garage engineer (Opus, high) | `src/upgrades`, `src/schemas/economy.ts`, `src/schemas/save.ts` | Rules, sockets, transactions, preview, old saves kept; each entry changes physics or the model, or is not listed | Integrated 2026-12-26: rules, workshop, saving, 37 parts on sale. Open: 8 parts, sockets on models, DR-172 |
| Q-F1 Trailer physics | Section 63 trailers, DR-117 | 2 | - | Trailer engineer (Opus, high) | `src/trailers` | Own body, mass, wheels, hitch, brakes, load position; swings, jackknifes and pushes downhill in Havok tests; no snap at origin shift | Running |
| Q-G1 Climate, seasons, map checks | P2-09, P2-13, P2-23, Section 60.6, 60.7 | 2 | - | World engineer (Sonnet, high) | `src/climate`, `src/world/validation` | Same seed gives same weather; season drives grip, snow line, temperature; checks run on all 100 maps | Library and checks integrated 2026-12-26, tests pass. Open: nothing in the game calls them; DR-173 |
| Q-B1 Himalayan prototypes | P2A-06, P2A-07, Section 61 §9 | 2 | - (prototype); Q-A1 (integration) | Terrain engineer (Opus, high) | `src/world/himalaya`, `prototypes/` | Rock strata, cliffs, deodar and pine without cones, scree; budgets measured; real renders | Running, prototype only |
| Q-B2 Vertical slice at the main-03 hairpin | P2A-06..10 | 1 | Q-A1, Q-B1 | Terrain engineer | `src/world` | Before and after at the same cameras; collision equals what is seen | Blocked: Stage A |
| Q-B3 Rest of the Himalayan map | Section 60, 61 | 2 | Q-B2 | World engineer | `src/world` | Both hero vehicles drive it both ways | Blocked: owner accepts Q-B2 |
| Q-C1 Professional vehicle standard | Section 63, Phase 3 | 2 | Q-D1 sockets | Vehicle engineer | `src/vehicles` | K-650 and Trishul 217 as the pattern | Queued |
| Q-C2 Fleet to 300 | Section 63 | 4 | Q-C1 | Vehicle engineer | `src/fleet` | Distinctness audit | Blocked: owner accepts Q-C1 |
| Q-D2 Catalogue to 505+ | Section 62, 63 | 3 | Q-D1, Q-C1 | Garage engineer | `src/upgrades` | Every entry has a tested effect | Blocked: Q-D1, Q-C1 |
| Q-F2 Trailers in the game, to 50+ | Section 63 | 3 | Q-F1 | Trailer engineer | `src/trailers` | Coupling, saves, missions, route drives with a trailer | Blocked: Q-F1 |
| Q-G2 100 distinct maps | Section 60, 61 §18 | 4 | Q-B3 | World engineer | `src/world` | Similarity audit and a drive on each | Blocked: owner accepts the showcase |
| Q-E2 Rendering and memory | Section 67, 68 | 3 | Q-B2 | Performance engineer | `src/engine` | Each change measured alone, on an idle machine | Queued |
| Q-H1 Three browser engines | R69-02 | 3 | Q-E1 | QA | `tests/e2e` | Firefox and WebKit runs | Blocked: owner allows the browser downloads |
| Q-H2 Real devices, gamepad, listening | R69-03, Phase 1 | 3 | - | Owner | - | Owner's report | Blocked: owner's devices |
| Q-I1 Career, economy, missions | Section 60 | 4 | Q-D1 | Gameplay engineer | `src/missions` | - | Queued |
| Q-I2 Multiplayer and convoy, native | Phase 8 | 5 | - | Architect | - | - | Blocked: owner's approval |
| Q-X1 Knowledge graph | R65-01 | 4 | - | Integrator | `graphify-out` | - | Blocked: owner allows installing the tool |
