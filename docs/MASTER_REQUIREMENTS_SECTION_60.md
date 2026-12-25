# Section 60 — Immersive warning system and global AAA map development

Part of the permanent master requirements, alongside Sections 1–59 and the later UI corrections
(owner, 2026-12-25). Progress is tracked in [IMPLEMENTATION_CHECKLIST.md](IMPLEMENTATION_CHECKLIST.md).

## Phase order (dependency aware)
1. Whole UI/UX milestone: startup, cinematics, loading, home, garage, world map, settings, pause, compact HUD, small left-side warnings.
2. One exceptional photorealistic Himalayan showcase environment.
3. One professional original truck and one passenger bus.
4. Realistic vehicle physics.
5. Weather, seasons, terrain physics, traffic, passengers, missions, recovery.
6. The verified standard across all 100 maps and the existing fleet.
7. Performance, security, regression verification.
8. Approved native platforms and multiplayer.

Rules: resolve correctness, security and architecture blockers first; no procedural quantity instead of quality;
preserve code, assets, saves, branches and user changes; meaningful commits with real visual evidence.
Models: Sonnet Medium routine, Sonnet High complex implementation, Opus High/Max only for hard problems.
Dynamic Workflows and Ultracode stay off. No phase is complete without functional tests, gameplay evidence
and owner visual acceptance.

## 1. Minimal left-side warnings
Compact notifications on the left under the mission information; no large persistent centre banners in normal
driving; small icons, short text, subtle background; classes: information, caution, warning, critical; merge
duplicates; priority, cooldown and expiry; keep safety and vehicle-condition information; audio cues and optional
haptics; rescue stays reachable through contextual controls; adjustable scale, opacity and visibility; no overlap
with minimap, mission or mobile controls; no debug telemetry in normal play; distinct chase, cockpit and mobile
layouts. Keep the central driving view clear.

## 2. Game research
At least 30 relevant AAA, AA and mobile games (PC, PS5, Xbox, Android, iOS), including SnowRunner, MudRunner,
Expeditions, RoadCraft, Forza Horizon 4/5, Euro and American Truck Simulator, BeamNG.drive, Death Stranding 1/2,
Red Dead Redemption 2, Horizon Forbidden West, Ghost of Tsushima, The Crew Motorfest, Dakar Desert Rally, EA Sports
WRC, DiRT Rally 2.0, Microsoft Flight Simulator, Kingdom Come: Deliverance II, Truckers of Europe 3, World Truck
Driving Simulator, Truck Simulator: Ultimate, Bus Simulator Indonesia, Universal Truck Simulator, Grand Truck
Simulator 2, Offroad Outlaws, MudRunner Mobile, CarX Street, Farming Simulator. Verify platforms and features,
record source URLs and lessons, fabricate nothing, copy no proprietary maps, textures, geometry, assets or code.

## 3. Geographic research
Real terrain, climate, geology, road engineering, vegetation, architecture, transport and seasons, from licensed
data (evaluate OpenStreetMap, NASA SRTM, Copernicus DEM and others). Check licence and attribution first.

## 4. One hundred distinct maps
Keep existing map IDs, progression, saves and content. Proposed plan, to be reconciled with existing maps before
any identity changes: 01–05 Indian Himalayas; 06–10 Ladakh and cold deserts; 11–15 Nepal; 16–20 Bhutan;
21–25 Karakoram; 26–30 Andes; 31–35 Alps; 36–40 Carpathians; 41–45 Alaska; 46–50 Siberia and Arctic;
51–55 North American desert canyons; 56–60 Sahara and arid; 61–65 Amazon; 66–70 South-east Asian tropical and
volcanic; 71–75 Australian Outback; 76–80 Iceland; 81–85 Scandinavia; 86–90 Japan; 91–95 African highlands;
96–100 New Zealand.

## 5. Uniqueness
Each map has its own route and road network, elevation and geology, composition, vegetation and wildlife,
architecture, surfaces, climate and seasons, weather probabilities, water, lighting, traffic, audio, hazards,
missions, landmarks, challenges and identity. Recolours, renames, reweathers or reseeds do not count.

## 6. Climate simulation
Monsoon, heavy rain, thunderstorms, fog, blizzard, snow, freezing rain, hail, sand and dust storms, heatwaves,
coastal storms, wind, flooding, snowmelt, avalanches, landslides, rockfalls, fire where plausible. Weather changes
visibility, grip, vehicle temperature, braking, road condition, terrain resistance, traffic and difficulty; it is
not only particles.

## 7. Seasons
Region-appropriate spring/summer/autumn/winter or wet/dry/monsoon, changing vegetation, snow, rivers, mud, access,
temperature, daylight, fog, wildlife, agriculture, traffic and hazards, differently per region.

## 8. Terrain and roads
One-lane mountain roads, cliffs without invisible barriers, hairpins, extreme gradients, mud, dunes, ice roads,
river crossings, rock, broken asphalt, gravel, forest tracks, suspension bridges, tunnels, construction, floods,
collapses, remote settlements. Challenging but physically plausible and playable.

## 9. Living regions
Region-specific people, traffic, wildlife, villages, farms, businesses, fuel, bus stops, depots, road works and
emergency services, with regional architecture, signs and road conventions.

## 10. Rendering
Terrain geometry, PBR, erosion, vegetation density, light, shadow, water, atmosphere, clouds, reflections,
animation; no repetitive textures, angular mountains or empty scenery; LOD, streaming, instancing, occlusion,
texture compression and per-platform settings without losing the intended quality.

## 11. Map similarity audit
Compare topology, elevation, curvature, terrain, biomes, landmarks, asset distribution, hazards, climate, missions
and screenshots; flag for manual review. No single score proves uniqueness.

## 12. Quality before quantity
One exceptional Himalayan map first, then desert, rainforest, polar and coastal/temperate showcases; verify art,
play, physics and performance before expanding. Never ship 100 weak procedural maps as done.

## 13. Cross-platform
Keep the browser architecture and the Android, iOS, PC, Mac, PS5 and Xbox requirements in view. No production
engine migration without explicit approval. Keep assets and geographic data portable.

## 14. World map and progression
Interactive regional maps with relief, roads, route planning, settlements, fuel, cargo and passenger points,
weather, hazards, closures, recovery points and exploration. Region changes are always player-confirmed.

## 15. Documentation and acceptance
AAA_GAME_WORLD_RESEARCH.md, REAL_WORLD_GEOGRAPHY_RESEARCH.md, WORLD_MAP_MASTER_PLAN.md, MAP_UNIQUENESS_MATRIX.md,
REGIONAL_CLIMATE_SYSTEM.md, SEASONAL_SIMULATION_SPEC.md, MAP_QUALITY_AUDIT.md, ENVIRONMENT_ASSET_REGISTRY.md.
Provide gameplay screenshots, recordings, comparisons, physics tests and benchmarks; verify all 100 maps one by one.
