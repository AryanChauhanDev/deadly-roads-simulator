# Production Roadmap (2026-12-25)

Ordered by dependency under the Section 59 priorities. IDs refer to `FEATURE_TRACEABILITY_MATRIX.md`.
The long-term seven-phase plan stays in `../ROADMAP.md`; the earlier checklist stays in `ROADMAP.md`.
A phase ends only when its exit evidence exists. Status for each row lives in the matrix, not here.

## Phase 0: protect and unblock (first)

| Work | IDs | Depends | Exit evidence |
| --- | --- | --- | --- |
| Preserve both clones, branches and uncommitted work; commit and push verified changes | PRC-03..07 | none | `git status` and remote SHA recorded |
| Install the Playwright browser (owner approval) and run e2e | TST-03, TST-04 | approval | e2e log |
| Make FPS reporting honest; profile cinematic, cab, load stalls | PRF-04, PRF-06, PRF-09, PRF-11, PRF-01 | none | profile and DR-112, DR-114, DR-115, DR-116 root causes |
| Confirm owner-reported vehicle defects per manoeuvre | DEF-02, DEF-10, DEF-13 | none | recording per manoeuvre |

## Phase 1: startup, UI/UX and driving HUD (next major milestone)

| Order | Work | IDs | Depends | Exit evidence |
| --- | --- | --- | --- | --- |
| 1.1 | Design system and developer mode split | UIX-01..03, HUD-21, TLS-04 | none | before/after captures |
| 1.2 | Studio intro, logo, cinematic, music, skip, real loading | UIS-01..12, AUD-14 | 1.1 | recording of launch to menu |
| 1.3 | Menu journey: New, Load, Continue, Exit, save slots | UIM-01..11, SAV-05 | 1.1 | e2e of every button |
| 1.4 | Driving HUD, warnings, touch layout | HUD-01..24, WRN-01..03 | 1.1 | chase, cab, desktop, mobile captures and play test |
| 1.5 | Map, garage, selection, customisation, pause, recovery, settings, accessibility | NAV-01..09, GAR-01..08, UIX-04..21, ACC-01..12 | 1.1 | per-screen captures and tests |

Screens for systems that do not exist yet (winch rope, trailer status, diagnostics, multiplayer) show only real data and wait for their system.

Status 2026-12-25: 1.1 to 1.5 implemented and tested in desktop and phone emulation; indoor garage added.
Not accepted: waiting for the owner's visual review. Open: save delete and naming, studio name, authored art,
physical-device and listening checks (`IMPLEMENTATION_CHECKLIST.md`). Phase 2 started 2026-12-25 (forks, `BUG_TRACKER.md` DR-136 to DR-141).

Approved order 2026-12-25 (Section 62 message): finish Section 61 planning, register Section 62, fix the slow and
skipped tests and road widths, then build the showcase on the existing `himalayan-pass` ID with versioned terrain
and save migration. Section 62: foundation before vehicle modelling; mechanics with the physics phase.

Section 63 (2026-12-25): Phase 2 stays first. Then vehicle, trailer and implement research catalogues; then one
representative of each class (K-650, Trishul 217, tractor unit, long trailer, heavy-haul set, farm tractor,
construction machine, recovery vehicle, scout); owner acceptance; only then fleet production.

## Phase 2: Himalayan showcase route

| Work | IDs | Depends | Exit evidence |
| --- | --- | --- | --- |
| Frame and memory budgets per tier | PRF-10 | Phase 0 | written budgets |
| Art slice comparison and engine gates 0 to 1 | ENG-02..04 | budgets; installs need approval | owner side-by-side verdict |
| Terrain, cliffs, road, vegetation, water, village, bridge, tunnel, light, weather | ENV-01..12, WEA-05..13, RND-02..07, VFX-01..03 | budgets, art slice | captures, owner acceptance, budget held |
| Background loading off the main thread | WLD-09, WLD-10, DR-119 | profile | no hitch over 50 ms |

Do not begin engine migration without written approval (ENG-06).

## Phase 3: one professional truck and one bus

| Work | IDs | Depends | Exit evidence |
| --- | --- | --- | --- |
| Asset standard and pipeline | VIS-09, TLS-05 | Phase 2 art slice | validator passes |
| Authored or licensed truck and bus with interiors and animated parts (owner decides source and spend) | VIS-02..04, VIS-08, ANM-02..05, CAM-01 | standard | captures, wheel and suspension recording |
| Extend quality and audit to the fleet | VIS-05..07 | hero assets | fleet audit report |

## Phase 4: physics

Order: yaw from tyre forces (VEH-22, VEH-27, DR-102); tyre categories and slip (TYR-01..06);
powertrain (VEH-06, VEH-15..21); mud, snow, water (TER-02, TER-05..18); cargo shift and trailer
joints (VEH-13, VEH-14, VEH-25, TRL-01..03); winch, tow, crane, physical recovery (NOW-03, REC-02,
TRL-04..07, DR-101); damage and repair (DMG-01..08); ABS and assists (VEH-07, VEH-29).
Exit: tests for each model and recorded manoeuvres in Havok.

## Phase 5: integrated playable experience

Career, missions, economy (MIS), cargo and passengers (LOG), AI and hazards (AI, HAZ), audio (AUD),
cinematics (CIN), tutorial and narrative (NAR), saves (SAV). Depends on Phases 1 to 4.
Exit: the full journey of TST-04 played and recorded.

## Phase 6: validation

PRF-01..17, TST-06..11, INP-03..10 on real devices, SEC, REL. Exit: hardware reports, no open S1,
visual acceptance by the owner.

## Phase 7: expansion (after a stable single player)

MP, BAK, PLT-03..12, WLD-04..08, LAN, BIZ, mods and DLC. PlayStation 5 is blocked until there is a
Sony agreement, a dev kit and a suitable engine.

## Needs the owner

Playwright download; tool installs for engine gates; art source and spend for hero vehicles; push and
merge approval; Realistic as default; the missing Section 58; any account or licence acceptance.
