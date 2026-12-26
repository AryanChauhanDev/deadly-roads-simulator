# Engineering Audit (2026-12-25)

Base: `muse/graphics-ui-overhaul` at `1b8bf69` (v0.9.39).
Work branch: `feat/region-decision-and-vehicle-condition`.
Method: source inspection, keyword search, the unit and integration suite, and a run in a
visible browser on an Apple M3. Anything not run is marked unverified. Per-feature status is
in `FEATURE_TRACEABILITY_MATRIX.md`; defects are in `BUG_TRACKER.md`.

## Repository

- Canonical: `AryanChauhanDev/deadly-roads-simulator`. The old `AryanChauhan4547` address redirects to it.
- The repository is public. `AGENTS.md` on `main` still calls it private.
- `main` is far behind: 28 tests, no fleet, no 100 maps. Current work is on `muse/graphics-ui-overhaul`.

## Classification

| Class | Areas |
| --- | --- |
| Implemented and verified (this audit) | Fixed 120 Hz step, floating origin, road graph, Havok driving on Himalayan Pass, region decision, save recovery (tests), tyre, coolant and mechanical damage, garage repair |
| Implemented, not verified here | 99 of 100 maps, rockfall and road crew, passengers, AI traffic depth, photo mode, gamepad, PWA update, most of the 152 vehicles |
| Partial | Terrain interaction (friction and drag, no deformation), winch (force along a cable direction, no rope), trailers (visual loads only), weather (four presets), accessibility, localisation (English only) |
| Missing | ABS and traction control, clutch and stall, cargo shift, sinkage, snow depth, buoyancy, engine water intake, weather forecast, spare wheel, tyre pressure adjustment, trailer joints, replay, haptics, music, achievements, multiplayer, native platforms |
| Technically inadequate | Yaw is set from a bicycle model because Havok did not respond to yaw torque; fuel burn ignores load; paid recovery repositions the vehicle |
| Stale | `FEATURE_STATUS.md` (2026-12-17 snapshot). `DEVELOPMENT_STATUS.md` and `AI_HANDOFF.md` mention Hindi, but only English is in the code |

## Risks

| Risk | Evidence | Direction |
| --- | --- | --- |
| Very large controller | `GameController.ts`, about 3,400 lines, owns spawn, step, camera, saves and UI state | Move new logic to small modules, as done here; split spawn and persistence next |
| Large main bundle | 3,888 kB (1,001 kB gzip) in one chunk | Load garage, map and photo mode on demand |
| Main-thread terrain builds | `ChunkStreamer` builds one chunk at a time on the main thread | Measure the hitches, then move height sampling to a worker |
| Dev dependency advisories | `npm audit`: 4 moderate, 2 high, through `vite-plugin-pwa` and `jsdom` | Upgrade in a separate, tested change |
| End-to-end tests | Not run in this session: the Playwright browser is not installed | Install with the owner's approval and run |

## Engine and platform decision

| Option | For | Against |
| --- | --- | --- |
| Stay on Babylon.js, Havok and TypeScript | Works today, 1,407 tests, instant web delivery, one codebase | No soft terrain or rope solver, one main thread, browser memory limits, no console route |
| Unreal Engine 5 | Landscape and World Partition, Chaos vehicles, console toolchains | A rewrite: only data and pure logic carry over. Needs C++ and art staff, licences, console agreements and devices |
| Unity or Godot | Easier native builds than the web stack | Also a rewrite, with less benefit than UE5 for this scope |

**Decision: stay on the current stack.** An engine change is irreversible in practice and needs the
owner's approval. Schemas, JSON data, the road graph, the tyre model and the thermal model have no
Babylon or DOM imports, so they remain portable.

What this stack cannot honestly deliver: PS5 builds, a persistent deformable terrain at simulation
grade, and photogrammetry-scale worlds. No PS5, Android or iOS build exists, and none is claimed.

## Next milestones, in order

1. Install the Playwright browser, run the end-to-end suite and update it for the new region dialog.
2. Isolate why Havok ignores yaw torque, then remove the kinematic yaw.
3. Physical recovery: a cable force from the crane or winch in place of repositioning.
4. Sinkage and rolling resistance by surface and tyre pressure, with pressure adjustment.
5. Load-dependent fuel use, then clutch and stall.
6. Tyre and engine warnings in the touch HUD.

## Caching audit (Section 66, 2026-12-26)

Read from the source and the production build. Offline play, load times and cache hits are not measured yet.

What exists and stays:
- Service worker (Workbox, `vite.config.ts`): 183 list entries, 11.4 MB, stored at install. Built scripts and styles have content hashes.
- The 150 vehicle models (58 MB) are fetched on use and then cached (`dr-fleet-assets-v1`, 200 entries, 30 days). Nothing downloads the whole fleet.
- Parsed models are kept in memory, 6 at most, least recently used out first (`GlbVehicleLoader`).
- The 100 maps are generated in code, so there are no map files to cache.
- Saves are in IndexedDB, apart from the asset caches. Clearing an asset cache cannot remove them.
- A page reload for an update waits until the player is in a menu or paused.

What is wrong or missing:

| Finding | Effect | Defect |
| --- | --- | --- |
| Model files have fixed names and are served from the cache for 30 days | After an update a player can see old models with new code | DR-155 |
| Terrain textures (`textures/cc0`, jpg) and garage pictures (webp) are in no cache rule | Not available offline | DR-156 |
| A new worker takes over at once and deletes the old files, while only the reload waits | Until the reload, a part of the old build not loaded yet can be missing | DR-157 |
| `HavokPhysics.wasm` ships twice (hashed copy and `wasm/`) and both are stored; the game loads the second | 2.1 MB stored for nothing | DR-158 |
| No storage estimate, persistence request, budget, clear button, package download or save export | Section 66 parts 4, 5 and 7 are open | |
