# AAA Quality Gap Audit (2026-12-25)

Method: the owner's messages and pasted prompts, repository documents, file listing and keyword
search of `src/`. No test, build, browser or benchmark was run for this audit; results quoted come
from `TEST_RESULTS.md` and `PERFORMANCE_REPORT.md`. A keyword search that finds nothing is weak
evidence of absence. `src/ui` was being edited by another worker, so UI rows describe the state
read at audit time and need re-checking. HUD rows were re-checked after the driving cluster redesign.

## Result

The game is not AAA-ready. Of 492 requirements, 72 (14.6 %) are tested, gameplay
verified or hardware verified; 0 are accepted. That figure counts matrix rows, unweighted by size, and
tested does not mean finished quality.

| Status | Count |
| --- | --- |
| NOT STARTED | 171 |
| PARTIALLY IMPLEMENTED | 176 |
| IMPLEMENTED BUT UNVERIFIED | 25 |
| TESTED | 49 |
| GAMEPLAY VERIFIED | 22 |
| HARDWARE VERIFIED | 1 |
| BROKEN | 11 |
| BELOW REQUIRED QUALITY | 33 |
| BLOCKED | 4 |
| DEFERRED WITH APPROVAL | 0 |
| ACCEPTED | 0 |

## Critical gaps

| # | Gap | IDs | Evidence |
| --- | --- | --- | --- |
| 1 | Cinematic fails the frame gate: 41 real FPS chase, 27 cab | PRF-01, PERF-01, PRF-03 | DR-114 |
| 2 | No startup experience: studio intro, logo, cinematic, music, skip; no New or Load Game | UIS-01..05, UIM-03 | `bootStages.ts`, `MainMenu.tsx` |
| 3 | Menus and driving HUD read as a web dashboard | HUD-01..06, HUD-21, UIX-03 | DR-121; owner, Section 59 |
| 4 | Environment is procedural and far from a photorealistic showcase | ENV-01..09 | `KNOWN_ISSUES.md`, screenshots |
| 5 | No professional truck or bus asset; 150 generated models | VIS-02..04 | `generate_fleet.py` |
| 6 | Yaw is kinematic; no clutch, ABS, trailer joints, cargo shift, sinkage | VEH-06, VEH-07, VEH-13, VEH-27, TER-02 | DR-102 |
| 7 | Recovery repositions the vehicle; no cable, tow or crane physics | NOW-03, REC-02, TRL-04..07 | DR-101 |
| 8 | Verification gaps: e2e not run, no physical phone or gamepad, no recordings | TST-03, TST-09, PLT-11 | DR-107 |
| 9 | Audio is synthesised with no music or voice | AUD-02, AUD-14, AUD-15 | `ProceduralAudioEngine.ts` |
| 10 | Career, story, economy and tutorial are thin or absent | MIS-02..15, NAR | `MissionManager.ts` |

## Discipline audit (expansion section 33)

Required features are the listed ID groups; dependencies and acceptance are in `PRODUCTION_ROADMAP.md`;
defects are in `BUG_TRACKER.md`. Platform for all current work is the web build. Performance impact is
unmeasured unless `PERFORMANCE_REPORT.md` says otherwise.

| # | Discipline | ID groups | Implementation state | Main limit |
| --- | --- | --- | --- | --- |
| 1 | Game vision and creative direction | PRC, TRU | 40 rows: 1 tested or verified, 28 partial or unverified, 11 not started, 0 below quality, broken or blocked | Documented; presentation far from benchmark |
| 2 | Narrative and world building | NAR | 5 rows: 0 tested or verified, 2 partial or unverified, 3 not started, 0 below quality, broken or blocked | No story |
| 3 | Gameplay systems | MIS, LOG | 24 rows: 2 tested or verified, 11 partial or unverified, 10 not started, 1 below quality, broken or blocked | Contracts only |
| 4 | Vehicle simulation | VEH, TYR | 39 rows: 9 tested or verified, 16 partial or unverified, 12 not started, 2 below quality, broken or blocked | Kinematic yaw, no clutch, ABS, trailers |
| 5 | Terrain simulation | TER | 18 rows: 3 tested or verified, 8 partial or unverified, 7 not started, 0 below quality, broken or blocked | Friction and drag only |
| 6 | Environmental simulation | WEA | 13 rows: 3 tested or verified, 6 partial or unverified, 4 not started, 0 below quality, broken or blocked | Presets, no accumulation |
| 7 | AI and traffic | AI | 11 rows: 2 tested or verified, 7 partial or unverified, 2 not started, 0 below quality, broken or blocked | Spline agents |
| 8 | Maps and infrastructure | WLD, HAZ | 24 rows: 7 tested or verified, 11 partial or unverified, 5 not started, 1 below quality, broken or blocked | Generated routes, scenery |
| 9 | Mission design | MIS | 15 rows: 1 tested or verified, 6 partial or unverified, 8 not started, 0 below quality, broken or blocked | Two contract types and free roam |
| 10 | Career and economy | MIS | 15 rows: 1 tested or verified, 6 partial or unverified, 8 not started, 0 below quality, broken or blocked | XP and credits only |
| 11 | Vehicles and equipment | VIS, FLT | 13 rows: 1 tested or verified, 6 partial or unverified, 2 not started, 4 below quality, broken or blocked | Generated art; no authored hero assets |
| 12 | Cargo and logistics | LOG | 9 rows: 1 tested or verified, 5 partial or unverified, 2 not started, 1 below quality, broken or blocked | Static mass |
| 13 | Damage and recovery | DMG, REC, TRL, NOW | 21 rows: 5 tested or verified, 6 partial or unverified, 9 not started, 1 below quality, broken or blocked | Recovery repositions |
| 14 | Animation | ANM | 8 rows: 1 tested or verified, 4 partial or unverified, 3 not started, 0 below quality, broken or blocked | Vehicle basics; no characters |
| 15 | Visual effects | VFX | 3 rows: 0 tested or verified, 2 partial or unverified, 1 not started, 0 below quality, broken or blocked | Particles only |
| 16 | Graphics and rendering | RND, ENV | 20 rows: 1 tested or verified, 8 partial or unverified, 2 not started, 9 below quality, broken or blocked | Below required quality |
| 17 | Audio and music | AUD | 16 rows: 0 tested or verified, 7 partial or unverified, 8 not started, 1 below quality, broken or blocked | Synthesised; no music or voice |
| 18 | Cinematics | CIN, UIS | 16 rows: 2 tested or verified, 1 partial or unverified, 11 not started, 2 below quality, broken or blocked | None |
| 19 | UI and UX | UIS, UIM, UIX, HUD, UI | 74 rows: 12 tested or verified, 23 partial or unverified, 17 not started, 22 below quality, broken or blocked | Functional, web-like |
| 20 | Accessibility | ACC | 12 rows: 4 tested or verified, 4 partial or unverified, 4 not started, 0 below quality, broken or blocked | No assistive-technology test |
| 21 | Navigation | NAV | 9 rows: 2 tested or verified, 1 partial or unverified, 4 not started, 2 below quality, broken or blocked | Map and minimap; no routing |
| 22 | Camera and replay | CAM | 7 rows: 2 tested or verified, 2 partial or unverified, 2 not started, 1 below quality, broken or blocked | No replay |
| 23 | Save systems | SAV | 8 rows: 3 tested or verified, 2 partial or unverified, 3 not started, 0 below quality, broken or blocked | One slot, local |
| 24 | Multiplayer | MP | 11 rows: 0 tested or verified, 0 partial or unverified, 11 not started, 0 below quality, broken or blocked | None |
| 25 | Backend | BAK | 5 rows: 0 tested or verified, 0 partial or unverified, 5 not started, 0 below quality, broken or blocked | None |
| 26 | Platform integration | PLT | 12 rows: 0 tested or verified, 4 partial or unverified, 7 not started, 1 below quality, broken or blocked | Web only |
| 27 | PC optimisation | PRF | 16 rows: 1 tested or verified, 5 partial or unverified, 5 not started, 5 below quality, broken or blocked | Cinematic fails on M3; other PCs untested |
| 28 | Console optimisation | PLT | 12 rows: 0 tested or verified, 4 partial or unverified, 7 not started, 1 below quality, broken or blocked | Blocked |
| 29 | Mobile optimisation | PLT, PRF | 28 rows: 1 tested or verified, 9 partial or unverified, 12 not started, 6 below quality, broken or blocked | No physical device run |
| 30 | Cloud and account systems | SAV, BAK | 13 rows: 3 tested or verified, 2 partial or unverified, 8 not started, 0 below quality, broken or blocked | None |
| 31 | Security | SEC | 6 rows: 0 tested or verified, 3 partial or unverified, 2 not started, 1 below quality, broken or blocked | 6 dev advisories |
| 32 | Privacy | SEC, BAK | 11 rows: 0 tested or verified, 3 partial or unverified, 7 not started, 1 below quality, broken or blocked | No network telemetry; no policy |
| 33 | Analytics | BAK | 5 rows: 0 tested or verified, 0 partial or unverified, 5 not started, 0 below quality, broken or blocked | None |
| 34 | Modding and community | BIZ | 6 rows: 0 tested or verified, 1 partial or unverified, 5 not started, 0 below quality, broken or blocked | None |
| 35 | Content authoring | TLS | 5 rows: 0 tested or verified, 2 partial or unverified, 3 not started, 0 below quality, broken or blocked | JSON data only |
| 36 | Asset pipeline | TLS, VIS | 14 rows: 0 tested or verified, 5 partial or unverified, 5 not started, 4 below quality, broken or blocked | Generator and validator |
| 37 | Localisation | LAN | 3 rows: 0 tested or verified, 0 partial or unverified, 3 not started, 0 below quality, broken or blocked | English only |
| 38 | Automated testing | TST | 11 rows: 2 tested or verified, 5 partial or unverified, 3 not started, 1 below quality, broken or blocked | Unit and integration pass; e2e not run on branch |
| 39 | Manual QA | TST | 11 rows: 2 tested or verified, 5 partial or unverified, 3 not started, 1 below quality, broken or blocked | Spot checks, no recordings |
| 40 | Performance profiling | PRF | 16 rows: 1 tested or verified, 5 partial or unverified, 5 not started, 5 below quality, broken or blocked | Gate 0 fails; cause unprofiled |
| 41 | Release engineering | REL | 6 rows: 0 tested or verified, 3 partial or unverified, 3 not started, 0 below quality, broken or blocked | CI file only |
| 42 | Certification | PLT, BIZ | 18 rows: 0 tested or verified, 5 partial or unverified, 12 not started, 1 below quality, broken or blocked | Not started |
| 43 | Customer support | BAK | 5 rows: 0 tested or verified, 0 partial or unverified, 5 not started, 0 below quality, broken or blocked | None |
| 44 | Live operations | BIZ, REL | 12 rows: 0 tested or verified, 4 partial or unverified, 8 not started, 0 below quality, broken or blocked | None |
| 45 | Long-term compatibility | REL, SAV | 14 rows: 3 tested or verified, 5 partial or unverified, 6 not started, 0 below quality, broken or blocked | Save versioning only |

## Missing or unconfirmed inputs

- Section 58 was not found in the session transcript. Sections 37 to 57 and 59 were found, plus the
  core prompt and both addenda. Nothing was inferred for Section 58.
- The second clone and `muse/*` branches were not inspected for this audit.
- The latest commits and regenerated fleet were not re-verified by running them.
- Whether all commits are pushed was not checked.

## Owner review, 2026-12-25

The previous HUD (dial cluster) and the previous home screen are **NOT ACCEPTED**. A second redesign of both
is in `docs/evidence/redesign/`; it is **not yet reviewed by the owner** and no milestone is complete.

### Environment and vehicle deficiencies (owned by the environment and asset milestones)

- Mountains are low-detail smooth surfaces; cliff faces show stretched, streaked textures.
- Road texture repeats; no ruts, water or deforming mud visible.
- Vehicle, trailer and cargo geometry is basic; materials lack wear and dirt.
- Lighting is flat and very dark in shade (the menu only brightens the finished image); weak atmosphere.

### UI work still open

- Startup intro, loading, garage, world map, settings and pause screens are not redesigned.
- No side-by-side comparison with the reference game: no in-game HUD reference image was obtained.
- No gameplay recordings. Not measured at 1440p 16:9, on a real phone or with a physical gamepad.
- HUD Functions menu has no gamepad navigation. No Multiplayer entry (the feature does not exist).
- "New Expedition" picks a route and mode; a save-resetting New Game and Load Game do not exist.
- Menu music is a synthesized placeholder, not a composed score.

### Skipped tests

All 150 are `it.runIf` cases in `tests/unit/fleetModelGeometry.test.ts` that do not apply to the vehicle:
100 (curtain check, buses only, 150 minus 50) and 50 (tyre-inside-body check, skipped for tractors).
No test was disabled to get a pass.

## UI status after the second pass (2026-12-25, awaiting owner review; not accepted)

Done: lit and fully framed menu shot, portrait and short-landscape layouts, startup intro, loading scene,
full-screen garage/map/settings, save slots, gamepad functions menu, extended menu score.

Open: visual comparison with the reference game (no reference screenshots received); real device and gamepad checks; music not reviewed by ear; no save deletion or slot naming; settings/garage
content is the old component layout restyled, not restructured; garage turntable can pass behind a roadside post;
a grey triangular prop shows under the parked tipper.

Warnings (Section 60.1): left stack done. Portrait phone is still not compact: the rotate banner and speed panel
cover the truck. No controller vibration (only the browser vibrate call). Critical off-cliff notice not captured
in a screenshot. Environment: angular mountains, cone-shaped trees and flat rock textures are far from the
showcase quality Phase 2 requires.

## 2026-12-25 — garage

Workshop, level camera, soft shadows and thumbnails are in. Gap to AAA remains large: generated low-poly
vehicles and props, canvas-painted textures, one shadowed light, no SSAO or screen-space reflections specific
to the showroom. Browser budget allows more; authored assets are the limiting factor. Not claimed as AAA.

