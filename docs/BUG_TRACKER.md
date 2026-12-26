# Bug Tracker

Severity: S1 data loss or blocked play, S2 wrong behaviour, S3 minor.
"Test" means an automated regression test. "Browser" means it was also seen working in the game.

## Fixed on `feat/region-decision-and-vehicle-condition`

| ID | Problem and how to reproduce | Sev | Root cause | Fix | Regression test | Verified |
| --- | --- | --- | --- | --- | --- | --- |
| DR-001 | Reaching the summit moved the player to the next map after a countdown | S1 | Timer in `GameplayHud` | Decision dialog, travel only on confirmation | `regionTransition` | Test, browser |
| DR-002 | A new region could start at its summit and finish at once | S2 | The old region's position was reused | Start at the depot in a new region | `regionTransition` | Test, browser |
| DR-003 | A damaged save was replaced by a new game | S1 | Load failure fell back to defaults, then saved | Damaged copy kept, backup restored, player told | `saveIntegrity` | Test |
| DR-004 | An older game version overwrote a newer save | S1 | `schemaVersion` was not checked upward | Load stops and leaves the save alone | `saveIntegrity` | Test |
| DR-005 | An old emergency copy could win over newer progress | S1 | No date comparison | Newer `savedAtIso` wins; copy removed after a good write | `saveIntegrity` | Test |
| DR-006 | Failed saves were silent | S1 | Promise results ignored | Notice in game; Save Now reports failure | `saveIntegrity` | Test |
| DR-007 | Credits earned while a save was being written were lost | S1 | The live state was replaced by the saved copy | Live object kept | `saveIntegrity` | Test |
| DR-008 | An app update reloaded the page even if the save failed | S1 | Reload did not wait for the result | Reload only after a good save | None | Code review only |
| DR-009 | "Reduced camera shake" did nothing | S2 | The setting was never read | `computeCameraShakeM` | `vehicleCondition` | Test |
| DR-010 | The cab coolant gauge showed an invented value | S2 | Computed from RPM for display | Uses the thermal model | `vehicleCondition` (telemetry, not the gauge) | Partly |
| DR-011 | Repair total shown could differ from the amount charged | S2 | Two separate calculations | One price list, `repairCosts.ts` | `vehicleCondition` | Test, browser |
| DR-012 | The winch pulled every vehicle at the same rate | S2 | Speed was added without using mass | Force divided by mass | `vehicleCondition` | Test |
| DR-013 | A waiting vehicle rolled down the depot slope (22 km/h after a few seconds) | S2 | No brake after a spawn, tow or winch recovery | Parking brake until the first pedal | `vehicleCondition` | Test; spawn in browser |
| DR-014 | Air temperature was unknown until the first weather update, so tyres started at 15 °C | S3 | Set only in `update` | Set at construction | `levels` | Test, browser |
| DR-015 | Garage details panel was cut off on windows about 760 px wide | S2 | The middle grid column could not shrink | `minmax(0, 1fr)` and a wrapping caption | None (layout) | Browser |
| DR-016 | Flat mud panels floated over the fleet truck and bus models, around the wheels | S2 | The donor vehicle's mud decals are not in `allMeshes`, so they were never hidden | Hidden with the rest of the donor | `glbDonorLeftovers` | Test, browser |
| DR-017 | All 150 fleet models: front tyres buried in the cab, windscreens leaning forward, twin tyres sticking out, stone-like paint | S2 | No wheel arches; rotation sign; tyre widths; noisy panel texture | Generator rebuilt, models regenerated. Before/after: `evidence/dr017-fleet-*.jpg` | `fleetModelGeometry` | Test (365 failures before, 0 after), contact sheet, truck/bus/tractor in game |
| DR-018 | Cinematic did not hold 60 FPS; effects were cut within seconds and Auto frame generation showed repeated frames | S2 | Loading stalls read as overload; restore attempts every 10 s; generated frames reused the old camera | Stalls ignored, supersampling shrinks first, restore backs off, frame generation is the last step | `performanceGovernor` | Test, browser on Apple M3 (`PERFORMANCE_REPORT.md`) |
| DR-019 | Fleet bodies sat low on their wheels, so tyres sank into the arches | S2 | The model is authored at ride height, but the springs settle 35 % of rest length | Body and trailer drawn lifted by that design sag | `glbDonorLeftovers` | Test, browser (bus) |
| DR-020 | Sleeper coach berths and curtains stuck out through the windows | S2 | Positioned wider than the body | Kept inside the glass | `fleetModelGeometry` | Test, browser |
| DR-021 | Turning wheels looked parked | S3 | Rim vents and treads repeat, and alias at 60 frames per second | One off-centre mark per wheel; the rotation itself was correct | `fleetModelGeometry` | Test |
| DR-138 | Vehicle bodies kept the tilt they were placed with and never followed the road; noses dug in on climbs | S1 | Inertia was passed to Babylon as a full tensor, but it wants inertia per unit mass (about 10,000x too stiff); the yaw drive also overwrote the suspension's pitch and roll | Inertia divided by mass; pitch and roll re-read before the yaw write | `havokVehicleAttitude` | Test (32 vehicles), browser |
| DR-139 | Vehicles could be thrown into the air or rolled over each time the world re-centred, every 500 m | S1 | Colliders and the vehicle body moved one physics step late, so wheel rays hit ground from 500 m back. Older than this branch's work: 21 of 32 vehicles failed on the previous physics | Havok bodies are moved in the same call as the shift | `havokVehicleAttitude` | Test (32 vehicles), browser |
| DR-140 | Automatic gearbox stayed in a high gear after a sudden stop on a climb, so the vehicle stalled | S2 | Downshift judged by slipping engine speed | Judged by road speed | `physicsAndDamage` | Test |
| DR-141 | Ground jumped about 100 m beside a fork | S2 | Terrain blended only the nearest two of three roads | Third road included | `mapRebaseStabilityV0917` | Test |
| DR-143 | An AI vehicle drove underneath the player's bus; traffic also blocked the road for good at bends, bays and junctions | S1 | Contact was judged by distance along the road, not by the bodies; parked vehicles stood crooked, too short or too tight to pass | Body boxes checked in world space; AI vehicles straighten up, close up the queue, and go further back when the player still cannot pass | `trafficBodyContact`, `trafficNegotiation`, `trafficThroughRoute` | Test, browser |
| DR-144 | Frightened animals and villagers froze on the road, and waiting traffic kept them frightened, so the road stayed blocked | S2 | Flight stopped at a fixed distance from home, even on the road | They leave the road first and do not graze or flee onto it | `aiGroundingAndPassingV0913` | Test, browser |

## Open

| ID | Problem | Sev | Notes |
| --- | --- | --- | --- |
| DR-101 | Paid winch and tow reposition the vehicle | S2 | Conflicts with "never fake vehicle recovery". Needs a cable or crane force |
| DR-102 | Yaw is set directly, not produced by tyre forces | S2 | Likely cause of the missing yaw response found 2026-12-25: wrong inertia unit (DR-138). Tyre-driven yaw can now be tried in Phase 4; the yaw drive is kept so steering is unchanged |
| DR-103 | Touch HUD does not show engine temperature or tyre pressure | S2 | Partly fixed: touch cluster now has the warning lamps (engine heat, tyre, fuel, brake, air, damage, park); numeric values still desktop only. Checked in an emulated 375 px viewport, not on a phone |
| DR-104 | Repairing a wrecked truck in Realistic costs about 11,000 credits, while a contract pays about 2,000 | S3 | Single parts can be repaired; balance needs a playtest |
| DR-105 | Fuel use ignores engine load | S3 | Uses throttle and RPM |
| DR-106 | 6 `npm audit` advisories (4 moderate, 2 high) in development dependencies | S3 | Through `vite-plugin-pwa` and `jsdom` |
| DR-107 | End-to-end tests not run on this branch | S2 | Playwright browser not installed |
| DR-108 | `FEATURE_STATUS.md` is out of date | S3 | Use the traceability matrix |
| DR-109 | A restored passenger contract takes capacity from the mission, not the vehicle | S3 | Found by reading `restoreMission`; not reproduced |
| DR-110 | The "Tractors" filter button slightly overflows the garage list at about 760 px | S3 | Seen in the browser |
| DR-111 | Cab view on High reached 60 FPS only at the lowest effect level (mirrors off) after about 45 s | S2 | Mirrors render the scene again in cab view |
| DR-112 | Changing effect level freezes the picture for 0.3 to 1 s while shaders compile | S2 | Compile once during loading |
| DR-113 | Truck and bus models average 412 and 446 KB, over the 400 KB target; all 150 total 57 MB (was 47 MB) | S3 | Arch lips, tyre blocks and window frames |
| DR-114 | A 150 s drive on Cinematic gives 41 real FPS in chase and 27 in cab view, even with all effects stepped down | S1 | `PERFORMANCE_REPORT.md`, Gate 0. Cause not yet profiled |
| DR-115 | Border Checkpoint Pass rendered 30 FPS (60 shown with generated frames) just after loading | S2 | One reading, `PERFORMANCE_REPORT.md`. Cause not profiled |
| DR-116 | With frame generation on, the shown FPS (60) can be double the real rendered FPS (30), so a headline figure can mislead | S2 | `PERFORMANCE_REPORT.md`; reconcile the HUD badge with presented and rendered frames (Section 59 item 8) |
| DR-117 | Tractor trailer is visual only: no mass, forces or collision, and it snaps straight on a floating-origin shift | S2 | `TractorTrailerBuilder.ts` `follow()`, `AI_HANDOFF.md`. Owner asked for its own movement |
| DR-118 | Owner reported non-rotating tyres and a bus sitting low at the front and high at the rear; fixes (DR-019, DR-021) have no recorded owner confirmation or per-manoeuvre check | S2 | DR-138 is a further cause of the wrong stance, now fixed. Verify per Section 38 manoeuvre list |
| DR-119 | Terrain chunk bakes run on the main thread and can stall the frame | S2 | `KNOWN_ISSUES.md`, `ENGINEERING_AUDIT.md`; not measured in isolation |
| DR-120 | `DEVELOPMENT_STATUS.md` and `AI_HANDOFF.md` mention a Hindi interface that the code no longer has | S3 | `ENGINEERING_AUDIT.md` |
| DR-121 | Normal driving HUD showed developer items (inspector button, FPS badge, version, renderer name) | S2 | Fixed: they appear only in developer mode (`?dev`, Detailed HUD profile or F9); FPS readout is off by default and stays available in Settings |
| DR-123 | Mobile portrait and landscape driving view covered by rotate banner and speed panel | S2 | Fixed 3a2e637; emulation only |
| DR-124 | Menu music ignored the master volume | S3 | Fixed ca33ac6 |
| DR-125 | `.test.tsx` files were never run by Vitest | S2 | Fixed bbbf083; they pass |
| DR-126 | Short landscape recovery dialog cut off the Tow option; portrait menu title covered the truck | S3 | Fixed bbbf083 |
| DR-127 | Over-cliff state shown twice and the Rescue button squeezed its text on phones | S3 | Fixed 0214a27 |
| DR-128 | Garage turntable was staged on the mountain road | S3 | Fixed 562a9ab |
| DR-131 | Showroom camera tilted with the road slope | S2 | Fixed 562a9ab |
| DR-132 | A phone player's High preset was reset to Low on the next load | S2 | Fixed b3aed4d |
| DR-133 | Garage visuals still read as low-poly: generated models, no authored textures, lamps emit no light | S2 | Open; owner review |
| DR-134 | Mobile e2e "renderer failure retry" exceeded 30 s once | S3 | Passed in the 2026-12-25 full rerun; cause not identified |
| DR-135 | Desktop e2e bus mission test runs at 4.5-4.8 min of its 5 min limit on software rendering and timed out once | S2 | Open; limit not raised. Traced: no single slow step; each click takes 9-23 s because a software-rendered frame takes 1-2 s. Runs: 4.8 min, over 5 min (with trace), 4.5 min pre-garage. 2026-12-25: timed out again on software rendering (5.2 min); all its checks pass on the GPU in 2.7 min. 2026-12-26: timed out again on software rendering (5.2 min); passes on the GPU in 1.1 min |
| DR-136 | Some bends are tighter than the hero vehicles can follow on the centreline (first count: Trishul 217 on 27 of 100 maps and `himalayan-pass`; K-650 on 7) | S2 | Fixed on `himalayan-pass` (`geometryVersion` 3): both vehicles drive the whole route both ways. Open: the other maps |
| DR-137 | Map blueprints listed widths (2.8 m) that were not the built widths | S3 | Fixed; built geometry unchanged (hash match) |
| DR-129 | Cockpit view p95 frame time about 33 ms on desktop and ultrawide while recording | S2 | `PERFORMANCE_REPORT.md`; see DR-111, DR-114 |
| DR-130 | Recordings removed from tracking but still present in history since 092c0bf | S3 | Open; history rewrite needs owner approval. No personal data in them |
| DR-122 | A long headless AI-traffic run logged 25 console errors that were never isolated | S3 | `TEST_RESULTS.md`, Milestone 4a. Not reproduced since |
| DR-142 | Narrow vineyard, orchard and compact tractors roll over when steered lock to lock at 30 km/h | S3 | Matches their geometry (tip at 0.46 to 0.59 g, full lock reaches 0.45 g plus lean). Not hidden with an anti-roll aid; owner may want a gentler steering limit |
| DR-145 | Resting or creeping against a rock wall keeps taking health, and one 11 km/h hit cost about 49 % | S2 | Open; seen in scripted drives, not investigated. Damage tuning belongs to the physics phase |
| DR-146 | A loaded bus once lost half its health and left the road at `seg-main-03` 0.071 going up, with no hit logged | S2 | Open; two repeats of that stretch and two later full climbs did not reproduce it. Cause unknown |
