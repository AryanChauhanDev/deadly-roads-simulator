# Master requirements — Section 61 (verbatim, permanent)

Received 2026-12-25. Supersedes only the earlier Section 61 research scope. Do not edit; track status in IMPLEMENTATION_CHECKLIST.md.

```text
DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR
SECTION 61 — PHASE 2: GLOBAL AAA EXTREME OFF-ROAD WORLD DEVELOPMENT
MASTER DEVELOPMENT DIRECTIVE
All previous Sections 1–60, subsequent correction directives, persistent requirements, safety rules and development continuity instructions remain mandatory.
This expanded Section 61 supersedes the earlier Section 61 research scope without deleting any previous project requirements.
Begin implementation after the current Phase 1 verification, resolution of critical blockers and explicit project-owner authorisation.
Act as a coordinated professional game development studio specialising in terrain engineering, vehicle simulation, environmental art, world design, rendering, geographic research, performance engineering and quality assurance.
1. Existing Project Continuity

* Preserve the existing Babylon.js, TypeScript, React, Vite and physics architecture.
* Preserve all existing source code, assets, saves, map IDs, vehicle IDs, missions and progression.
* Preserve the existing 100 maps and 152-vehicle fleet.
* Preserve all completed Phase 1 UI/UX improvements.
* Preserve both existing project workspaces and uncommitted user changes.
* Maintain the persistent implementation checklist.
* Do not restart the project.
* Do not merge main without approval.
* Do not migrate the production engine without approval.
* Record all unresolved requirements and dependencies.

2. Mandatory Research of 50 Games
Conduct comprehensive internet research into at least 50 relevant games across PC, PlayStation 5, Xbox, Android and iOS.
Research official websites, Steam, PlayStation Store, Xbox Store, Google Play, Apple App Store, developer documentation, technical presentations, gameplay recordings, legitimate interactive maps and credible player discussions.
Research the following titles:
Core Off-Road Simulation

1. SnowRunner
2. MudRunner
3. Spintires
4. Expeditions: A MudRunner Game
5. RoadCraft
6. BeamNG.drive
7. OVERPASS
8. OVERPASS 2
9. Pure Rock Crawling
10. MotorM4X
11. Offroad Mania
12. Dakar Desert Rally
13. Dakar 18
14. EA Sports WRC
15. DiRT Rally 2.0

PC and Console Transport Simulation

16. Euro Truck Simulator 2
17. American Truck Simulator
18. Alaskan Road Truckers
19. Truck Driver
20. Truck Driver: The American Dream
21. Bus Simulator 21
22. Fernbus Simulator
23. Tourist Bus Simulator
24. OMSI 2
25. The Bus

Android and iOS Simulation

26. Bus Simulator Indonesia
27. World Bus Driving Simulator
28. World Truck Driving Simulator
29. Truckers of Europe 3
30. The Road Driver
31. Universal Truck Simulator
32. Grand Truck Simulator 2
33. Truck Simulator: Ultimate
34. Bus Simulator: Ultimate
35. Heavy Bus Simulator
36. MudRunner Mobile
37. Offroad Outlaws
38. Off The Road (OTR)
39. Trucks Off Road
40. Truck Simulator PRO 2
41. IDBS Indonesia Truck Simulator
42. IDBS Bus Simulator
43. Truck Simulator USA Revolution
44. Construction Simulator 3
45. Rush Rally 3

AAA Environmental Art and Terrain Benchmarks

46. Forza Horizon 5
47. Death Stranding
48. Death Stranding 2
49. Red Dead Redemption 2
50. Horizon Forbidden West

Verify the exact title, developer, publisher, platform availability and relevant features.
Do not assume every mobile title supports both Android and iOS.
Where a title is unavailable, discontinued, incorrectly named or unsuitable, document the issue and replace it with an independently verified relevant title.
Maintain a minimum of 50 verified research entries.
Do not classify non-simulation environmental references as truck or bus simulators.
3. Hardest Map Research
Identify the most demanding verified maps, regions, routes or stages from each applicable game.
Prioritise research into:
SnowRunner

* Northern Aegis Installation
* Urska River
* Cosmodrome
* Chernokamensk
* Imandra
* Lake Kovd
* Flooded Foothills
* Big Salmon Peak
* Quarry
* Zimnegorsk
* Drowned Lands
* The Lowland
* Yellowrock National Forest
* Other verified high-difficulty maps

MudRunner and Spintires

* The Bog
* The Island
* The Flood
* The Ridge
* The Valley
* Other verified extreme logging and mud routes

Expeditions

* Carpathian mountain regions
* Arizona regions
* Colorado regions
* Extreme rocky routes
* Difficult water crossings
* Exploration and recovery challenges

Mobile Truck and Bus Simulators
Investigate verified official and community-created routes involving:

* Sitinjau Lauik
* Kelok 44
* Tawangmangu
* Indonesian volcanic mountain roads
* Brazilian mountain roads
* Dangerous forest routes
* Steep bus routes
* Narrow cliff roads
* Extreme hairpin networks
* Difficult cargo transport routes

Treat these names as research candidates until their availability and classification are verified.
Clearly distinguish official content from community modifications.
Do not fabricate difficulty rankings or map names.
4. Difficulty Evaluation Framework
Evaluate each relevant route using:

* Road width relative to vehicle width.
* Minimum turning radius.
* Longitudinal gradient.
* Cross-slope and road camber.
* Elevation change.
* Cliff exposure.
* Surface friction.
* Terrain roughness.
* Mud and snow depth.
* Water crossing difficulty.
* Vehicle ground clearance.
* Recovery accessibility.
* Weather exposure.
* Visibility.
* Cargo weight.
* Passenger vehicle dimensions.
* Route length.
* Fuel and repair accessibility.
* AI traffic and passing difficulty.
* Road damage and closures.
* Navigation complexity.

Separate objective measurements from subjective player difficulty opinions.
Where exact measurements are unavailable, mark them unverified instead of inventing values.
5. Research Documentation
Create or update:

* GAME_RESEARCH_50_MASTER.md
* EXTREME_OFFROAD_MAP_RESEARCH.md
* HARDEST_MAP_DIFFICULTY_MATRIX.md
* PLATFORM_FEATURE_COMPARISON.md
* AAA_ENVIRONMENT_TECHNICAL_RESEARCH.md
* MOBILE_SIMULATION_RESEARCH.md

For each title document:

* Verified platforms.
* Relevant maps and regions.
* Official or community-made status.
* Research source URLs.
* Access date.
* Relevant screenshots or footage references.
* Terrain and road design.
* Vehicle physics.
* Weather and environmental systems.
* Difficulty evidence.
* Rendering techniques where publicly documented.
* Mobile optimisation techniques.
* Features applicable to DEADLY ROADS.
* Implementation dependencies.
* Licensing restrictions.
* Confidence level.
* Unverified information.

Do not copy proprietary game maps, models, textures, source code, audio or other protected assets.
Research design principles and develop original content.
6. Real-World Geographic Research
Research extreme transport environments across:

* Indian Himalayas.
* Kinnaur.
* Spiti Valley.
* Pangi Valley.
* Sach Pass.
* Ladakh.
* Karakoram.
* Nepal.
* Bhutan.
* European Alps.
* Andes.
* Alaska.
* Siberia.
* Amazon rainforest.
* Sahara.
* Indonesian mountains.
* Australian Outback.
* Iceland.
* Scandinavian fjords.
* African highlands.
* New Zealand.

Study real terrain, geology, elevation, erosion, road engineering, vegetation, architecture, climate, hydrology and transport operations.
Evaluate licensed geographic datasets, including OpenStreetMap, NASA SRTM and Copernicus DEM.
Verify licensing, attribution, accuracy and redistribution requirements.
7. First Himalayan Showcase Map
Develop one original exceptional Himalayan showcase map before expanding production.
Provisional title: Himalayan Death Pass.
Reconcile the proposed design with existing map IDs, route scale, saves and progression.
Use geographically coherent combinations of:

* Cargo depot.
* Passenger terminal.
* Himalayan village.
* Forest ascent.
* Muddy mountain tracks.
* Gravel roads.
* Rocky slopes.
* Narrow cliff roads.
* Extreme hairpins.
* River crossings.
* Waterfalls.
* Suspension bridges.
* Overhanging rock formations.
* Tunnels where appropriate.
* Landslide zones.
* Construction and repair zones.
* Snowline.
* High-altitude summit.
* Remote delivery destinations.
* Recovery access points.

Create an intentionally designed transport route rather than a random collection of obstacles.
Preserve the existing initial route-scale requirement.
8. Extreme Difficulty Standard
All maps must remain challenging.
Difficulty must result from realistic terrain, vehicle limitations, weather, route planning and transport operations.
Do not create difficulty through:

* Artificial steering restrictions.
* Fake vehicle instability.
* Invisible walls.
* Unavoidable random failures.
* Impossible mandatory turns.
* Unreasonable collision geometry.
* Arbitrary physics penalties.
* Misleading road visuals.

Provide meaningful recovery options and geographically plausible passing locations.
Create distinct truck-only and passenger-bus routes where vehicle dimensions require them.
9. Advanced Mountain Terrain
Replace angular artificial mountains, flat placeholder rocks and simplistic terrain.
Implement:

* Detailed elevation geometry.
* Geologically plausible rock formations.
* Natural erosion.
* Mountain ridges.
* Ravines.
* Cliffs.
* Valleys.
* Sediment distribution.
* Scree slopes.
* Rock strata.
* Natural drainage.
* Distant mountain silhouettes.
* Terrain material blending.
* Scalable terrain LOD.
* Streaming and memory management.

Rendering geometry and collision geometry must remain consistent.
10. Professional Road Engineering
Implement appropriate combinations of:

* Dangerous single-lane roads.
* Extreme hairpin bends.
* Uphill and downhill gradients.
* Road camber.
* Uneven surfaces.
* Potholes.
* Broken asphalt.
* Gravel.
* Loose rocks.
* Mud.
* Ice.
* Snow.
* Damaged road edges.
* Passing bays.
* Reversing areas.
* Bridges.
* Tunnels.
* River fords.
* Construction zones.
* Collapsed road sections.

Do not add invisible barriers along cliff edges.
Use physical barriers only where geographically and operationally appropriate.
Validate road geometry using actual vehicle width, wheelbase, swept path, steering limits and ground clearance.
11. Terrain Physics
Integrate or establish verified interfaces for:

* Surface-dependent friction.
* Rolling resistance.
* Longitudinal and lateral tyre slip.
* Mud resistance.
* Tyre sinking.
* Sand resistance.
* Snow resistance.
* Ice traction.
* Water resistance.
* Suspension articulation.
* Axle movement.
* Weight transfer.
* Vehicle stability.
* Ground clearance.
* Road-edge collapse.
* Terrain deformation.
* Tyre tracks.
* Cargo weight effects.

Preserve the advanced vehicle physics milestone.
Do not claim full physics implementation when only visual effects or simplified interfaces exist.
12. Environmental Rendering
Develop the highest sustainable visual quality supported by the existing engine.
Implement or improve:

* Physically based terrain materials.
* Detailed rock materials.
* Normal and roughness maps.
* Natural texture variation.
* Regional vegetation.
* Realistic tree geometry.
* Grass and shrubs.
* Physically plausible sunlight.
* Contact shadows.
* Cascaded shadows.
* Ambient occlusion.
* Atmospheric scattering.
* Mountain fog.
* Cloud rendering.
* Water reflections.
* Waterfall animation.
* Wet surfaces.
* Snow accumulation.
* Day and night lighting.
* Environmental animation.

Avoid repetitive textures, cone-shaped trees, artificial mountain silhouettes and empty landscapes.
Use appropriately licensed professional assets or original authored assets where procedural geometry cannot achieve the required quality.
Maintain an asset registry with licensing and provenance.
13. Regional Climate and Weather
Develop geographically appropriate weather profiles.
Include:

* Clear skies.
* Cloudy conditions.
* Light and heavy rain.
* Monsoon.
* Thunderstorms.
* Mountain fog.
* Snowfall.
* Blizzard.
* Freezing rain.
* Hail.
* Sandstorms.
* Dust storms.
* Heatwaves.
* Strong winds.
* Coastal storms.
* Seasonal flooding.
* Snowmelt.

Weather must affect relevant gameplay systems, including visibility, grip, braking, temperature, terrain resistance, traffic and mission difficulty.
Preserve existing weather functionality.
Do not represent advanced physical weather effects solely through particles.
14. Seasonal Simulation
Develop geographically appropriate seasonal behaviour.
Support spring, summer, autumn and winter where appropriate.
Support wet, dry and monsoon seasons where appropriate.
Simulate or establish verified interfaces for:

* Vegetation changes.
* Snow accumulation.
* Snow melting.
* River levels.
* Mud depth.
* Road accessibility.
* Daylight duration.
* Temperature.
* Fog.
* Seasonal hazards.
* Agriculture.
* Wildlife.
* Traffic.

Do not apply identical seasons to every map.
15. Environmental Hazards and Recovery
Integrate appropriate hazards:

* Rockfalls.
* Landslides.
* Avalanches.
* Flooded roads.
* Broken bridges.
* Road-edge collapse.
* Fallen trees.
* Mud traps.
* Snow blockages.
* Ice hazards.
* Road construction.
* Severe weather.

Develop functional interfaces for road repair, debris removal, recovery vehicles, physical winches and alternative route planning.
Preserve the compact left-side notification system.
Do not obstruct the central driving viewport with unnecessary warnings.
16. Living Regional World
Develop region-specific environmental content:

* Villages.
* Houses.
* Shops.
* Farms.
* Bus stops.
* Passenger terminals.
* Fuel stations.
* Repair workshops.
* Cargo depots.
* Construction equipment.
* Road workers.
* Pedestrians.
* AI traffic.
* Wildlife.
* Emergency and recovery services.
* Regional signage.
* Local architectural details.

Use realistic regional transport conventions.
Document features scheduled for later living-world implementation rather than claiming they are already complete.
17. Truck and Bus Gameplay Validation
Use Garuda K-650 and Trishul 217 Alpine Coach as initial representative vehicles.
Validate:

* Loaded and unloaded driving.
* Uphill starts.
* Downhill braking.
* Hairpin manoeuvring.
* Reversing.
* Road-edge clearance.
* Vehicle passing.
* Suspension response.
* Ground clearance.
* Traction.
* Cargo transport.
* Passenger boarding.
* Passenger drop-off.
* Fuel management.
* Vehicle damage.
* Recovery.

Preserve the existing fleet and professional vehicle modelling milestone.
18. One Hundred Genuinely Different Maps
Preserve Section 60's global 100-map requirements.
Maintain the proposed 20 regional groups with five distinct maps per group, subject to compatibility with existing map identities.
Every map must have substantially different:

* Route geometry.
* Terrain topology.
* Elevation profile.
* Geology.
* Road network.
* Road surface.
* Vegetation.
* Architecture.
* Water systems.
* Climate.
* Seasonal behaviour.
* Hazards.
* Traffic.
* Missions.
* Landmarks.
* Environmental audio.
* Visual identity.
* Driving challenges.

Shared technical systems and appropriately reused assets are permitted.
Do not generate superficially different maps by changing only colours, textures, names, weather or procedural seeds.
Maintain a map similarity audit and manually review excessively similar maps.
19. Quality Before Quantity
Production order:

1. Complete one exceptional Himalayan showcase.
2. Validate truck and passenger bus gameplay.
3. Validate environmental rendering and performance.
4. Obtain project-owner visual acceptance.
5. Develop contrasting desert, rainforest, polar and coastal or temperate showcases.
6. Establish reusable world-production standards.
7. Expand quality across the remaining maps during the scheduled map-production milestone.

Do not immediately regenerate all 100 maps.
Do not sacrifice existing working functionality to increase content quantity.
20. Browser Engine Feasibility
Recognise the technical limitations of browser-based rendering.
Evaluate:

* WebGL2.
* WebGPU where supported.
* GPU memory constraints.
* CPU workload.
* Draw calls.
* Shader complexity.
* Texture memory.
* Asset download sizes.
* Loading times.
* Browser memory limits.
* Thermal throttling.
* Mobile rendering limitations.
* Physics simulation costs.

Preserve the existing Babylon.js production architecture.
Where fundamental limitations prevent required quality, document the evidence and propose a separate comparable Unreal Engine or Unity prototype.
Do not migrate the production engine without approval.
Do not claim native-only rendering features are available in the browser unless verified.
21. Cross-Platform Architecture
Preserve the roadmap for:

* Web browser.
* Windows PC.
* macOS.
* Android.
* iOS.
* PlayStation 5.
* Xbox.

Design reusable terrain, materials, vehicle assets, environmental assets and geographic data where practical.
Provide scalable rendering profiles.
Distinguish browser compatibility from native application support.
Document SDK, developer-access, certification, hardware and engine requirements.
Do not claim console support without actual platform verification.
22. Performance Engineering
Implement or evaluate:

* Terrain chunk streaming.
* Level of detail.
* Mesh simplification.
* GPU instancing.
* Frustum culling.
* Occlusion culling.
* Texture compression.
* Material batching.
* Shader optimisation.
* Dynamic resolution.
* Memory budgets.
* Asynchronous loading.
* Resource disposal.
* Physics workload optimisation.

Maintain the highest sustainable visual fidelity.
Do not silently disable major visual features to manufacture performance improvements.
Report all quality compromises.
23. Controlled Performance Benchmarks
Capture before-and-after measurements using comparable hardware, camera positions, weather, graphics settings and routes.
Measure:

* Actual rendered FPS.
* Presentation FPS separately.
* Average frame time.
* P95 and P99 frame times.
* 1% low FPS.
* CPU workload where measurable.
* GPU workload where measurable.
* Memory usage.
* Draw calls.
* Texture and geometry budgets.
* Asset download size.
* Initial loading time.
* Streaming interruptions.
* Thermal behaviour.
* Battery impact.

Test sustained driving in chase and cockpit views.
Target sustainable 60 FPS on supported desktop hardware and scalable 30/60 FPS mobile profiles.
Clearly distinguish physical-device testing, browser emulation and software-rendered testing.
Never fabricate metrics.
24. Functional and Regression Testing
Preserve existing passing tests and test coverage.
Investigate all applicable failures and skipped tests.
Add meaningful tests for:

* Terrain and collision consistency.
* Road geometry.
* Surface friction.
* Vehicle route compatibility.
* Cliff falls.
* Recovery.
* Weather transitions.
* Terrain streaming.
* Asset loading.
* Save compatibility.
* Region progression.
* Cargo missions.
* Passenger missions.
* Mobile rendering.
* Renderer recovery.
* Memory leaks.
* Performance regressions.

Run focused tests during development and complete regression suites at appropriate integration checkpoints.
Do not repeatedly execute expensive full suites without meaningful code changes.
25. Visual Evidence
Provide actual screenshots and gameplay recordings covering:

* Forest ascent.
* Narrow cliff roads.
* Extreme hairpins.
* River crossings.
* Rocky terrain.
* Villages.
* Bridges.
* Landslide zones.
* Snowline.
* Summit routes.
* Daytime.
* Nighttime.
* Rain.
* Fog.
* Truck driving.
* Passenger bus driving.
* Chase view.
* Cockpit view.
* Desktop.
* Mobile.

Compare equivalent before-and-after scenes.
Provide side-by-side comparisons against legitimate research references.
Clearly label reference images and actual game captures.
Do not use generated concept images as proof of implemented graphics.
26. Intellectual Property and Asset Safety
Do not copy or extract proprietary maps, models, textures, audio, shaders or source code from other games.
Use:

* Original authored assets.
* Appropriately licensed public assets.
* Verified commercial-use assets.
* Licensed geographic datasets.
* Original procedural generation where quality is sufficient.

Document source, licence, attribution, modifications and redistribution rights.
Do not expose personal information, private credentials or local machine identifiers.
27. Intelligent Model Routing
Use the lowest sufficient reasoning effort.
Sonnet Low

* Documentation.
* Git operations.
* Research formatting.
* Simple corrections.
* Checklist maintenance.

Sonnet Medium

* Research collection.
* Routine coding.
* Standard tests.
* Asset integration.
* Normal debugging.

Sonnet High

* Complex road geometry.
* Terrain integration.
* Environmental rendering implementation.
* Streaming integration.
* Complex mobile optimisation.

Opus High

* Terrain architecture.
* Advanced rendering architecture.
* Difficult geological terrain generation.
* Complex physics integration.
* Engine feasibility decisions.
* Difficult performance bottlenecks.

Opus Max
Use only for genuinely difficult unresolved technical problems after lower-effort approaches have failed.
Keep Dynamic Workflows and Ultracode OFF unless explicitly authorised.
Use independent specialist agents only when they provide meaningful benefits and do not introduce conflicting edits.
Use focused research batches, persistent research files and concise context handoffs.
Avoid unnecessary token consumption and repeated research.
28. Persistent Documentation
Create or update:

* GAME_RESEARCH_50_MASTER.md
* EXTREME_OFFROAD_MAP_RESEARCH.md
* HARDEST_MAP_DIFFICULTY_MATRIX.md
* PLATFORM_FEATURE_COMPARISON.md
* AAA_ENVIRONMENT_TECHNICAL_RESEARCH.md
* MOBILE_SIMULATION_RESEARCH.md
* REAL_WORLD_GEOGRAPHY_RESEARCH.md
* WORLD_MAP_MASTER_PLAN.md
* MAP_UNIQUENESS_MATRIX.md
* REGIONAL_CLIMATE_SYSTEM.md
* SEASONAL_SIMULATION_SPEC.md
* ENVIRONMENT_ASSET_REGISTRY.md
* MAP_QUALITY_AUDIT.md
* AAA_QUALITY_GAP_AUDIT.md
* ENGINE_EVALUATION.md
* MASTER_GAME_DESIGN_DOCUMENT.md
* IMPLEMENTATION_CHECKLIST.md
* FEATURE_TRACEABILITY_MATRIX.md
* BUG_TRACKER.md
* PRODUCTION_ROADMAP.md

Preserve previous entries and historical evidence.
Assign traceable requirement IDs.
Record implementation status, test status, evidence, dependencies, limitations and acceptance status.
29. Git and Release Discipline

* Preserve all existing branches.
* Use the existing authorised development branch.
* Maintain meaningful commits.
* Push verified changes.
* Never merge main without approval.
* Do not force-push without approval.
* Protect existing user changes.
* Keep unnecessary recordings, generated test artifacts and private local information out of Git history.
* Maintain reproducible builds.
* Report actual commit IDs and push status.

30. Final Acceptance Criteria
Phase 2 must not be declared complete merely because research documents exist or terrain generation runs.
Acceptance requires:

* At least 50 verified game research entries.
* Verified extreme map references.
* Original geographically coherent Himalayan showcase.
* Meaningfully improved mountain geometry.
* Professional environmental materials.
* Realistic vegetation.
* Challenging and physically playable roads.
* Truck and passenger bus route validation.
* Terrain and collision consistency.
* Functional integration with existing systems.
* Actual screenshots and recordings.
* Meaningful regression tests.
* Controlled performance measurements.
* Documented browser limitations.
* Explicit project-owner visual acceptance.

Report remaining gaps honestly.
Do not declare AAA quality, full physics, all-map completion or native platform readiness without evidence.
Begin with the research and baseline evaluation, then proceed into actual implementation.
Do not stop after planning or documentation.
All unfinished requirements from Sections 1–60 remain mandatory.
31. Advanced Persistent World and Terrain Simulation
Extend the existing Phase 2 requirements with the following systems:

* Persistent tyre tracks and terrain ruts.
* Soil moisture and saturation.
* Progressive mud formation.
* Dynamic road deterioration.
* Persistent road repairs and infrastructure changes.
* Dynamic river levels and water currents.
* Realistic drainage and water accumulation.
* Surface-dependent dust generation.
* Vehicle height and width restrictions.
* Road banking and cross-slope validation.
* Dynamic traffic rerouting during road closures.
* Regional weather forecasting.
* Road condition reports.
* Region-specific environmental audio.
* Spatial audio, tunnel echoes and valley acoustics.
* Persistent environmental changes across save and reload.
* Deterministic and versioned world generation.
* Seamless terrain streaming.
* Offline-compatible supported gameplay.
* Long-duration driving stability.
* Memory leak detection.
* Professional internal map-authoring and validation tools.
* Automated route connectivity and mission accessibility validation.
* Truck-specific and bus-specific route compatibility.
* Safe recovery accessibility throughout extreme routes.

Research these systems across the mandatory 50-game benchmark roster and relevant public technical documentation.
Distinguish verified game features from proposed original features.
Implement these systems during their appropriate development milestones. Do not overload the first Himalayan showcase with unrelated future-phase implementation.
Assign every requirement a unique traceability ID, implementation milestone, dependency, verification method and acceptance criterion.
Preserve all previous Sections 1–61 and subsequent correction directives.
Before starting implementation, perform a complete requirement reconciliation against the existing repository, persistent memory, implementation checklist, master game design document and feature traceability matrix.
Identify missing, duplicated, conflicting, partially implemented and unverified requirements.
Never silently remove or downgrade an existing requirement.
Continue implementation according to the approved development order.
Do not claim completion without actual evidence.
```
