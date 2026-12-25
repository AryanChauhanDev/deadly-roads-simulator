# Game research: 50 titles

Compiled 2026-12-25 by read-only web research agents. Nothing was played or measured; store and search text can be wrong, and entries marked UNVERIFIED stay unverified. Requirement P2-01.

Forty claims were re-checked in `GAME_RESEARCH_VERIFICATION.md` (38 confirmed, 0 wrong, 2 unverified); where it differs from an entry below, it is newer.

Count: 1-15 and 46-50 (below), 16-25 (below), 26-45 in `MOBILE_SIMULATION_RESEARCH.md`. 3R replaces Spintires, whose availability is unverified. 46-50 are environment benchmarks, not truck or bus simulators.

## Off-road and environment benchmarks: research reference

Access date: 2026-12-25.

How to read this:
- "Platforms" lists only what a page opened or a search result showed. "Android/iOS: not listed" means no listing was found, not proof that none exists.
- "Apply" lines are design proposals for our original truck/bus mountain simulator, not features of the source game.
- Pages were read through a summarising fetch tool. Check the exact wording at the URL before quoting it.
- Gameplay videos, player hands-on testing and interactive maps were not reviewed for any title.

### 1. SnowRunner
- Developer / publisher: Saber Interactive / Focus Entertainment.
- Platforms: PC, macOS, PS4, PS5, Xbox One, Xbox Series X|S, Switch. Android/iOS: not listed. Availability: on sale (Steam).
- Terrain: North American and Eurasian wilderness; mud, torrential water, snow, frozen lakes.
- Physics: terrain reacts to truck weight, speed and momentum; Havok is credited on the publisher page.
- Weather/environment: detailed weather system UNVERIFIED.
- Rendering/optimisation: not documented (claim that graphics use Saber's Swarm engine is a forum post, UNVERIFIED).
- Apply: cargo delivery as the core loop; weight-dependent sinking; surface-specific hazards; co-op convoys.
- Sources: https://store.steampowered.com/app/1465360/SnowRunner/ ; https://www.focus-entmt.com/en/games/snowrunner
- Confidence: high (identity, platforms). Unverified: weather, mobile, rendering.

### 2. MudRunner
- Developer / publisher: Saber Interactive / Focus Entertainment. PC release 30 Oct 2017.
- Platforms: PC, PS4, Xbox One, Switch, Android, iOS (as "MudRunner Mobile"), PS5, Xbox Series X|S (Wikipedia gives 26 Aug 2026 for the last two). Availability: on sale.
- Terrain: Siberian sandbox maps. Mobile page lists 15 maps and 16 vehicles.
- Physics: obstacles react to vehicle weight and movement; Havok (Wikipedia).
- Weather/environment: day-night cycle; dedicated weather system UNVERIFIED.
- Rendering/optimisation (documented): 16 m terrain blocks; heightfield textures for mud updated by GPU render targets; frustum-only drawing; simulation only near the vehicle; mud particles on a separate thread. Switch port used lower-resolution textures, less foliage, shorter draw distance, dynamic resolution.
- Apply: chunked deformation layer separate from base terrain; simulate only near vehicles; quality tiers that keep physics identical.
- Sources: https://store.steampowered.com/app/675010/MudRunner/ ; https://www.focus-entmt.com/games/mudrunner-mobile ; https://en.wikipedia.org/wiki/MudRunner ; https://www.gamedeveloper.com/programming/mud-and-water-of-spintires-mudrunner ; https://80.lv/articles/mudrunner-porting-a-successful-title-to-console
- Confidence: high. Unverified: current mobile feature parity.

### 3. Spintires  [PROBLEM: not reliably purchasable]
- Developer / publisher: Pavel Zagrebelnyy / Oovee Game Studios, IMGN (Wikipedia).
- Platforms: PC only.
- Availability: Wikipedia says it has not been sold on Steam since 2022 (copyright disputes). Other reports describe repeated removals and returns. The Steam app URL returned the store homepage. Status on 2026-12-25: UNVERIFIED.
- Terrain/physics: mud, water, terrain deformation; Havok per category tag.
- Weather/environment: day-night cycle; weather UNVERIFIED.
- Rendering/optimisation: see MudRunner (the Game Developer article covers this lineage).
- Apply: historical reference for deformable mud only.
- Sources: https://en.wikipedia.org/wiki/Spintires ; https://www.pcgamer.com/spintires-removed-from-steam-amid-allegations-of-developer-sabotage
- Confidence: medium. Replacement: see 3R.

### 3R. Offroad Truck Simulator: Heavy Duty Challenge (replacement for 3)
- Developer / publisher: Nano Games / Aerosoft. Launched 14 Sep 2023.
- Platforms: PC, PS5, Xbox Series X|S. Android/iOS: not listed.
- Also titled "Heavy Duty Challenge: The Off-Road Truck Simulator".
- Terrain: open-world off-road truck simulation. Physics, weather, rendering: UNVERIFIED (pages not opened).
- Apply: direct comparator for truck-specific off-road challenges; needs a follow-up read.
- Sources: https://store.steampowered.com/app/1165530 ; https://store.playstation.com/en-us/concept/10007555 ; https://www.gamespress.com/Heavy-Duty-Challenge-Revs-Up-for-September-14-PC-Console-Launch
- Confidence: medium (from search results only).

### 4. Expeditions: A MudRunner Game
- Developer / publisher: Saber Interactive / Focus Entertainment. Released 5 Mar 2024.
- Platforms: PC, PS4, PS5, Xbox One, Xbox Series X|S, Switch. Android/iOS: not listed. Availability: on sale.
- Terrain: Arizona and the Carpathians; deserts, forests, steep mountains.
- Physics/tools: winch, anchors, jackscrew, echo sounder, drone, metal detector; adjustable tyre pressure (preview coverage).
- Weather/environment: UNVERIFIED. Rendering: not documented.
- Apply: pre-route scouting; river depth probing; tyre-pressure control; recovery anchors where no tree exists.
- Sources: https://store.steampowered.com/app/2477340/Expeditions_A_MudRunner_Game/ ; https://www.focus-entmt.com/en/games/expeditions-a-mudrunner-game ; https://news.xbox.com/en-us/2024/03/01/expeditions-mudrunner-guide/
- Confidence: high. Unverified: weather.

### 5. RoadCraft
- Developer / publisher: Saber Interactive / Focus Entertainment. Released 20 May 2025.
- Platforms: PC (Steam, Epic), PS5, Xbox Series X|S. Android/iOS: not listed.
- Terrain: 8 maps of 4 km2 each at launch; disaster-damaged sites.
- Physics: manipulable sand, wood and asphalt; road and bridge building; up to 4-player co-op.
- Weather/environment: live weather system UNVERIFIED.
- Rendering/optimisation: not documented officially (a press article says it runs on Saber's Swarm engine).
- Apply: persistent road repair (gravel, paving, rolling) that changes later bus and truck routes.
- Sources: https://www.playstation.com/en-us/games/roadcraft/ ; https://www.gamespress.com/ITS-TIME-TO-REBUILD-ROADCRAFT-THE-NEXT-GEN-CONSTRUCTION-SIM-IS-OUT-NOW ; https://en.wikipedia.org/wiki/RoadCraft ; https://racinggames.gg/article/how-a-2009-physics-demo-survived-lawsuits-and-sabotage-rumors-to-become-roadcraft
- Confidence: high (identity); medium (engine).

### 6. BeamNG.drive
- Developer / publisher: BeamNG. Early Access on Steam since 2015.
- Platforms: PC. Consoles and mobile: not listed. Availability: on sale.
- Terrain: 12 open-world environments; Johnson Valley replica added in v0.27.
- Physics: real-time soft-body simulation with detailed damage; surface behaviour set by named "ground models".
- Weather/environment: UNVERIFIED in the pages opened.
- Rendering/optimisation (documented for level makers): LODs and impostors, shared materials, atlases, instanced vegetation tools, terrain LOD and draw distance, limited material layers, simple collision meshes.
- Apply: material name to surface-physics table; collision proxies; level optimisation checklist.
- Sources: https://store.steampowered.com/app/284160/BeamNGdrive/ ; https://documentation.beamng.com/modding/levels/level_creation/section8/ ; https://documentation.beamng.com/modding/levels/level_formats/groundmodels/ ; https://www.beamng.com/game/news/blog/beamng-drive-v0-27/
- Confidence: high. Unverified: weather controls.

### 7. OVERPASS
- Developer / publisher: Zordix Racing / Nacon (some listings say Bigben Interactive).
- Platforms: PC (Epic 27 Feb 2020; Steam later), PS4, Xbox One, Switch. PS5/Series native and mobile: not listed.
- Terrain: hill climbs and obstacle courses; scree, logs, bogs. UTV/ATV, not trucks.
- Physics: differential lock and terrain reading are central. Winch: UNVERIFIED.
- Weather/environment: UNVERIFIED. Rendering: not documented.
- Apply: differential-lock decisions; low-speed obstacle line choice as a mission type.
- Sources: https://www.gamespress.com/OVERPASS-A-LOOK-AT-ITS-UNIQUE-GAMEPLAY ; https://www.nintendo.com/en-gb/Games/Nintendo-Switch-games/OVERPASS--1718392.html
- Confidence: medium.

### 8. OVERPASS 2
- Developer / publisher: Neopica / Nacon. Released 28 Sep 2023.
- Platforms: PC, PS5, Xbox Series X|S. Android/iOS: not listed.
- Terrain: 30 routes in 5 regions (includes Baja Desert, Johnson Valley, Utah Desert, Western Europe); desert, forest, mountain, circuit.
- Physics: player manages power, motor functions and transmission; vehicle damage. Winch/differential: UNVERIFIED.
- Weather/environment: UNVERIFIED. Rendering: not documented.
- Apply: powertrain management HUD; obstacle damage feedback.
- Sources: https://store.steampowered.com/app/1830630/Overpass_2 ; https://www.playstation.com/en-us/games/overpass-2/
- Confidence: high (identity), low (mechanics detail).

### 9. Pure Rock Crawling
- Developer / publisher: Maciej Kuzianik (solo).
- Platforms: PC (Windows). Early Access 11 Apr 2018; full release 28 Oct 2024.
- Terrain: free-roam maps built with photogrammetry; marked trails and challenges.
- Physics: soft-body tyres, detailed drivetrain, physics-based suspension and articulation.
- Weather/environment: UNVERIFIED. Rendering/optimisation: photogrammetry is stated; no further detail documented.
- Apply: per-wheel articulation and tyre deformation; marked difficulty trails.
- Sources: https://store.steampowered.com/app/824720/Pure_Rock_Crawling/ ; https://steamdb.info/app/824720
- Confidence: high.

### 10. MotorM4X: Offroad Extreme  [legacy title]
- Developer / publisher: The Easy Company / City Interactive (CI Games). 2008; Steam 2010.
- Platforms: PC. Current purchase status: UNVERIFIED (app page fetch did not show the game).
- Terrain: alpine woods and meadows, rocky desert, icy Alaska.
- Physics: 4WD vehicles; axle locking and differential settings (third-party review, low reliability); dirt and damage.
- Weather/environment: varied climate and weather per location.
- Rendering/optimisation: OGRE engine (SteamDB); technique not documented.
- Apply: biome trio with distinct traction; axle-lock controls. Old benchmark: do not use for visuals.
- Sources: https://steamdb.info/app/34860/info ; https://www.gamepressure.com/games/motorm4x-offroad-extreme/zf2a8d ; https://retro-replay.com/db/windows/motorm4x
- Confidence: medium.

### 11. Offroad Mania
- Developer / publisher: Active Games. Released 10 Feb 2020.
- Platforms: PC (Windows). Android/iOS: none found from this developer; similarly named mobile apps belong to others.
- Modes: Classic (240 levels), Free Roam, Racing, Endless, Winter; snow, mud, water, rocks, logs.
- Physics: "realistic car physics"; 10+ 4x4s with different suspension and chassis setups.
- Weather/environment: dynamic weather UNVERIFIED. Rendering: not documented.
- Apply: short graded obstacle levels as a driving tutorial. Small-scope title, limited benchmark value.
- Sources: https://store.steampowered.com/app/1222040/Offroad_Mania/ ; https://activegames.itch.io/offroad-mania
- Confidence: high (identity), low (depth).

### 12. Dakar Desert Rally
- Developer / publisher: Saber Porto / Saber Interactive. Released 4 Oct 2022.
- Platforms: PC, PS4, PS5, Xbox One, Xbox Series X|S. Android/iOS: not listed. Availability: on Steam and Xbox store pages.
- Terrain: large open world; 30+ stages from the 2020-2022 rallies; trucks included.
- Physics: model not documented in pages opened.
- Weather/environment: four seasons, day-night, sandstorms, rain, snow, mud.
- Rendering/optimisation: not documented (engine UNVERIFIED).
- Apply: season and weather variants of one route; waypoint navigation without a drawn line; long-haul truck stages.
- Sources: https://store.steampowered.com/app/1839940/ ; https://www.xbox.com/en-US/games/store/dakar-desert-rally/9MSQ62J678QF ; https://www.gamedeveloper.com/press-release/dakar-desert-rally-is-out-now-on-playstation-xbox-pc
- Confidence: high.

### 13. Dakar 18
- Developer / publisher: Bigmoon Entertainment / Deep Silver (Steam lists Bigmoon and Ravenscourt).
- Platforms: PC, PS4, Xbox One. Availability: on sale on Steam.
- Terrain: over 12,000 km2 across Peru, Bolivia, Argentina, from converted satellite imagery.
- Physics: model not documented.
- Weather/environment: time and weather simulation; dry sand, rain mud, riverbeds that wash vehicles.
- Rendering/optimisation: Unreal Engine 4 (Wikipedia); satellite-derived terrain; further detail not documented.
- Apply: elevation-data terrain pipeline; roadbook navigation; dirt accumulation and river washing.
- Sources: https://store.steampowered.com/app/767390/Dakar_18/ ; https://en.wikipedia.org/wiki/Dakar_18
- Confidence: high.

### 14. EA Sports WRC
- Developer / publisher: Codemasters / Electronic Arts. Released Nov 2023.
- Platforms: PC, PS5, Xbox Series X|S. Android/iOS: not listed.
- Availability: still sold; EA announced on 30 Apr 2025 that development has ended.
- Terrain: 18 rallies, 200+ competition stages; long stages.
- Physics: multi-surface handling model derived from DiRT Rally, with surface degradation.
- Weather/environment: weather, season and time-of-day options (launch release, seen in search summary).
- Rendering/optimisation: moved from Ego to Unreal Engine (Wikipedia says UE4; some press says UE5: UNVERIFIED). Developers reportedly did not use Lumen or Nanite.
- Apply: wear that changes grip; streaming long continuous mountain stages.
- Sources: https://store.steampowered.com/app/1849250/EA_SPORTS_WRC/ ; https://www.ea.com/games/ea-sports-wrc/wrc-24/news/wrc-development-update ; https://en.wikipedia.org/wiki/EA_Sports_WRC ; Business Wire press release 20231103926857 (link omitted) ; https://wccftech.com/ea-sports-wrc-tech-q-no-plans-to-add-lumen-or-nanite/amp/
- Confidence: high (identity); medium (technology).

### 15. DiRT Rally 2.0
- Developer / publisher: Codemasters / Codemasters and Electronic Arts. Released Feb 2019.
- Platforms: PC, PS4, Xbox One, Amazon Luna. Availability: on sale on Steam; Clubs unavailable from 8 Jul 2026.
- Terrain: base locations New Zealand, Argentina, Spain, Poland, Australia, USA; more by DLC.
- Physics: tyre choice and surface degradation.
- Weather/environment: weather changes grip and visibility.
- Rendering/optimisation: Ego engine; technique not documented.
- Apply: ruts and loose gravel from repeated passes; tyre choice before departure.
- Sources: https://store.steampowered.com/app/690790/DiRT_Rally_20/ ; https://en.wikipedia.org/wiki/Dirt_Rally_2.0
- Confidence: high.

### 46. Forza Horizon 5  (environmental benchmark, not a truck/bus sim)
- Developer / publisher: Playground Games / Xbox Game Studios. Released Nov 2021.
- Platforms: PC, Xbox One, Xbox Series X|S, PS5 (29 Apr 2025). Android/iOS: not listed.
- Terrain: Mexico, 11 biomes including canyon and high-altitude volcano with snow.
- Physics: racing model; not a truck reference.
- Weather/environment: seasons that differ by biome, local storms, seasonal lake drying that opens routes, stronger canyon echoes.
- Rendering/optimisation (documented in press/artist pages): captured 12K HDR skies; photogrammetry textures; Houdini procedural terrain material placement; ForzaTech engine.
- Apply: altitude snow line; seasonal route changes; canyon reverb; captured skies.
- Sources: https://news.xbox.com/en-us/2021/07/26/exploring-the-biomes-and-seasons-of-forza-horizon-5/ ; https://www.engadget.com/gaming/forza-horizon-5-careens-onto-ps5-on-april-29-222606043.html ; https://80.lv/articles/using-proceduralism-houdini-to-create-forza-horizon-5-s-locations ; https://www.tweaktown.com/news/79986/forza-horizon-5-ray-tracing-high-end-12k-photogrammetry-textures/index.html
- Confidence: high (features); medium (technique).

### 47. Death Stranding (Director's Cut)  (environmental benchmark, not a truck/bus sim)
- Developer / publisher: Kojima Productions / Sony Interactive Entertainment (original); 505 Games (PC, Xbox, Apple).
- Platforms: PS4, PS5, PC, Xbox Series X|S, iOS/iPadOS/macOS (A17 Pro or M-series). Android: not listed.
- Terrain: rivers, snow, mountains, crevasses; player-built bridges and ramps.
- Physics: on-foot cargo traversal; balance detail UNVERIFIED in pages opened.
- Weather/environment: Timefall and environment haptics; detail UNVERIFIED.
- Rendering/optimisation (documented, Decima, SIGGRAPH 2017): height-fog atmospheric scattering, two-frame temporal AA, checkerboard rendering, improved area lights.
- Apply: route planning around terrain; built structures that open routes; height fog in valleys.
- Sources: https://apps.apple.com/app/id6449748961 ; https://www.xbox.com/en-US/games/store/-/9NQGN8TGNT8P ; https://www.playstation.com/en-gb/games/death-stranding/ ; https://www.guerrilla-games.com/read/decima-engine-advances-in-lighting-and-aa
- Confidence: high (platforms); medium (features).

### 48. Death Stranding 2: On the Beach  (environmental benchmark, not a truck/bus sim)
- Developer / publisher: Kojima Productions / Sony Interactive Entertainment (publisher not stated on the blog page opened).
- Platforms: PS5, PC (19 Mar 2026, port with Nixxes). Xbox/mobile: not listed.
- Terrain/hazards: earthquakes, flooded rivers, sandstorms, forest fires.
- Physics: traversal detail UNVERIFIED.
- Weather/environment: Timefall, sandstorms, dynamic natural disasters.
- Rendering/optimisation: PC upscaling and frame generation (NVIDIA, AMD, Intel); Decima engine per press coverage.
- Apply: hazard events that close or reshape roads (flood, quake, dust), with warnings.
- Sources: https://blog.playstation.com/2026/02/12/death-stranding-2-on-the-beach-launches-on-pc-march-19/ ; https://www.pushsquare.com/news/2026/02/heres-why-decima-engine-was-the-top-choice-for-death-stranding-and-kojima-productions
- Confidence: high (platforms, hazards).

### 49. Red Dead Redemption 2  (environmental benchmark, not a truck/bus sim)
- Developer / publisher: Rockstar Games.
- Platforms: PS4, Xbox One, PC (Stadia historically). Native PS5/Series version: not officially announced in results seen. Mobile: not listed.
- Terrain: mountain wilderness, valleys, wooded foothills, plains, bayous, desert.
- Physics: not relevant to heavy vehicles.
- Weather/environment: dynamic weather; temperature affects the player.
- Rendering/optimisation: SIGGRAPH 2019 talk by Fabian Bauer on atmosphere and clouds. The deck was NOT opened; secondary write-ups describe a world cloud map driven by weather and time.
- Apply: unified sky, fog and cloud system; weather visible on distant peaks; region-specific ambience.
- Sources: https://store.steampowered.com/app/1174180/Red_Dead_Redemption_2/ ; https://en.wikipedia.org/wiki/Red_Dead_Redemption_2 ; https://imgeself.github.io/posts/2020-06-19-graphics-study-rdr2
- Confidence: high (platforms); low (rendering detail).

### 50. Horizon Forbidden West  (environmental benchmark, not a truck/bus sim)
- Developer / publisher: Guerrilla (Nixxes for PC) / Sony Interactive Entertainment.
- Platforms: PS4, PS5, PC (21 Mar 2024, Complete Edition). Xbox/mobile: not listed.
- Terrain: large frontier with storms and hazardous areas; Burning Shores expansion.
- Physics: not a vehicle reference.
- Weather/environment: volumetric clouds and superstorms with internal lightning.
- Rendering/optimisation (documented): Nubis volumetric clouds from 2D authored data fields; temporal upscaling for fast clouds; voxel clouds in Burning Shores; deferred texturing for foliage.
- Apply: authored weather fields for mountain cloud banks; cheap distant-cloud tier for web/mobile.
- Sources: https://store.steampowered.com/app/2420110/Horizon_Forbidden_West_Complete_Edition/ ; https://www.playstation.com/en-us/games/horizon-forbidden-west/ ; https://www.guerrilla-games.com/read/nubis-evolved ; https://advances.realtimerendering.com/s2022/SIGGRAPH2022-Advances-NubisEvolved-NoVideos.pdf ; https://www.gdcvault.com/play/1027553/contactUs
- Confidence: high.

### Caveat for implementation
Rendering techniques above come from native engines. Whether any is practical in a Babylon.js browser build is untested and needs prototyping and measurement.

## Transport-simulation benchmark research: titles 16-25

Access date: 2026-12-25.

How to read this:
- Facts come from pages fetched through a summarising fetch tool, or from web search result summaries. "(search)" marks claims seen only in a search summary; re-check these before relying on them.
- "Apply" lines are design proposals for an original truck/bus mountain simulator, not features verified in the game.
- "Platforms" means what a source listed. Steam pages often show only OS requirements.
- Nothing was played or measured. Player counts, frame rates and map sizes are not asserted.

### 16. Euro Truck Simulator 2
- Dev/pub: SCS Software / SCS Software. Released 18 Oct 2012. Steam: Windows, macOS, Linux; on sale. PS5/Xbox Series announced Aug 2025, reported target 2027, no date (search).
- Official maps (Steam list): includes Road to the Black Sea, Italia, Iberia, West Balkans, Greece, Nordic Horizons, Iceland. West Balkans: mountain roads and 60+ tunnels (search). Switzerland rework in 1.50 (2024, search). Coaches bus DLC reported released 12 Nov 2026 (search).
- Community (not official): ProMods map expansion; WBPD West Balkans fan map (search).
- Physics: 2026 update 1.58 (SCS blog): throttle torque map, engine braking/coasting, hill-start assist, off-road wheel camber and caster; smoother road collision geometry noted for ATS.
- Weather: rain and wet roads exist (lighting posts, search); detail of weather system UNVERIFIED.
- Rendering: documented. 1.40 (2021) floating-point HDR, lux-based lights, inverse-square falloff, histogram auto-exposure with separate cab exposure, float cubemaps, less baked lighting. DX11-only since 1.36 (search).
- Apply: separate cab/exterior exposure for tunnels; smooth road collision mesh separate from render mesh; hill-start and engine-brake behaviour on grades.
- Sources: https://store.steampowered.com/app/227300/Euro_Truck_Simulator_2/ ; https://blog.scssoft.com/2026/01/158-update-physics-collisions-changes.html ; https://blog.scssoft.com/2021/03/under-hood-new-lighting-system.html ; https://blog.scssoft.com/2023/04/west-balkans-road-network.html ; https://promods.net/viewtopic.php?t=14418 ; https://racinggames.gg/article/euro-truck-simulator-2-coaches-dlc-launches-on-steam-breaking-all-time-player-records
- Confidence: High (identity, maps, rendering); Medium (console, Coaches).
- Unverified: console date; weather internals; which mountain passes are modelled.

### 17. American Truck Simulator
- Dev/pub: SCS Software / SCS Software. Released 2 Feb 2016. Steam: Windows 10, macOS, Linux; on sale. Console versions: same status as ETS2.
- Official hard routes: Montana DLC (2022) Lost Trail Pass (US-93), Lookout Pass (I-90), Lolo Pass (US-12, 5,242 ft) (SCS blog). Colorado DLC (Nov 2020) Million Dollar Highway (search). South Dakota scheduled 24 Sep 2026 (search; release itself not confirmed).
- Community: third-party maps exist (e.g. Reforma, search). Not SCS content.
- Physics: air brakes, retarder, Jake brake, trailer brake (Steam); 1.58 changes as for ETS2.
- Weather: system detail UNVERIFIED.
- Rendering: shares the documented SCS lighting rework (see 16).
- Apply: retarder/engine-brake and air-pressure management as the core skill on long descents; named passes with elevation and visitor landmarks as route identity.
- Sources: https://store.steampowered.com/app/270880/American_Truck_Simulator/ ; https://blog.scssoft.com/2022/05/montana-border-summit-pass.html ; https://www.pcgamer.com/american-truck-simulator-lets-you-cruise-around-colorado-in-new-dlc ; https://www.gamingonlinux.com/2020/09/get-an-early-look-at-the-million-dollar-highway-in-american-truck-simulator-colorado/page=1/ ; https://blog.scssoft.com/2026/09/south-dakota-release-date-video-trailer.html
- Confidence: High (identity, Montana); Medium (Colorado, South Dakota).
- Unverified: brake thermal/fade model; weather; console date.

### 18. Alaskan Road Truckers
- Dev: Road Studio S.A. Pub: Green Man Gaming Publishing and Feel Good Games (Steam); older coverage names Movie Games as co-publisher (search).
- Released PC 18 Oct 2023; "Highway Edition" PS5 and Xbox Series X|S 11 Jul 2024; not on Xbox One (search). On sale; Steam reviews "Mixed" at access.
- Former name: Alaskan Truck Simulator (search).
- Maps: large Alaska map; official Ice Roads add-on (free on Steam listing) with summer ferry (search). Dalton Highway / Atigun Pass modelling: UNVERIFIED.
- Physics: roadside and emergency repairs; vehicle dynamics model UNVERIFIED.
- Weather/hazards: dynamic weather, blizzards, avalanches, mudslides, fallen trees. Survival: hunger, fatigue, body temperature.
- Rendering/engine: not documented.
- Apply: route hazards that block or change a road; recovery/repair tasks; difficulty tiers (casual/standard/hardcore). Make survival meters optional.
- Sources: https://store.steampowered.com/app/849100/Alaskan_Road_Truckers/ ; https://store.steampowered.com/app/2704590 ; https://xboxera.com/2024/07/11/alaskan-road-truckers-highway-edition-now-available-on-consoles
- Confidence: High (features, PC date); Medium (console).
- Unverified: engine, grip/chain physics, real-road fidelity.

### 19. Truck Driver
- Steam lists SOEDESCO as developer and publisher; a Discord/search listing names Triangle Studios as developer (search).
- PS4 / Xbox One 2019 (19 Sep 2019, search). Steam 27 May 2021 (Windows, macOS on Apple silicon). Switch listing for Heading North DLC (2025, search). PS5 "Gold Edition" (2025, search). On sale.
- Maps: official Heading North DLC (Mangefjell, Nordic-inspired; search). PC DLC date 26 Apr 2024; console listing dates conflict (search). No community maps found.
- Physics: damage system DLC referenced in PS Store bundle (search); handling model UNVERIFIED.
- Weather: UNVERIFIED.
- Rendering: not documented. SteamDB detects Unity and Burst (search; detection, not developer statement).
- Apply: low value as a technical benchmark; useful for console-friendly job structure only.
- Sources: https://store.steampowered.com/app/768180/ ; https://store.playstation.com/en-us/product/UP1470-CUSA12235_00-0627708529443455 ; https://ec.nintendo.com/NZ/en/aocs/70050000025374 ; https://steamdb.info/app/768180
- Confidence: Medium.
- Unverified: developer attribution, weather, physics, hard routes, Xbox current listing of base game.

### 20. Truck Driver: The American Dream
- Dev: Kyodai. Pub: SOEDESCO. PS5 and Xbox Series X|S 26 Sep 2023; Steam 29 May 2026 (Windows 11 minimum). On sale.
- Map: official open world based on New York. No mountain routes verified; no community maps found.
- Physics: cargo weight affects handling; manual/automatic; towing and repair; PC wheel support. Model internals UNVERIFIED.
- Weather: changing weather, day/night cycle.
- Rendering: Steam states PC build on Unreal Engine 5.5.4; PS5 ray tracing (search). No optimisation technique documented.
- Reception caveat: PS Store about 2.3/5 and weak Steam demo reviews (search). Not a quality benchmark for driving.
- Apply: cargo-mass-dependent handling; towing as a recovery loop.
- Sources: https://store.steampowered.com/app/1925460/ ; https://www.soedesco.com/news/truck-driver-r-the-american-dream-is-now-available-on-ps5-tm-and-xbox-series-x-s ; https://store.playstation.com/en-us/concept/10007558
- Confidence: High (identity, dates); Low-medium (quality).
- Unverified: physics depth, console performance.

### 21. Bus Simulator 21 (now sold as "Bus Simulator 21 Next Stop")
- Dev: stillalive studios. Pub: astragon Entertainment.
- Windows, PS4, Xbox One 7 Sep 2021; PS5 and Xbox Series X|S 16 May 2023. Steam and Epic: Windows. On sale.
- Maps (official): Angel Shores (fictional, San Francisco Bay Area inspired) plus free north extension; revised Seaside Valley. No mountain hard route verified.
- Physics: UNVERIFIED.
- Weather: dynamic weather and day/night linked to peak hours (launch feature lists, search).
- Rendering: Unreal Engine 4. Optimisation not documented for this title; a sponsored article on Bus Simulator 18 mentions level streaming (search). Reviews noted performance problems (search).
- Apply: timetable and passenger demand tied to time of day; company/route management layer.
- Sources: https://store.steampowered.com/app/976590/Bus_Simulator_21_Next_Stop/ ; https://en.wikipedia.org/wiki/Bus_Simulator_21 ; https://pcgamesn.com/bus-simulator-18/cities-skylines-unreal-engine-4 ; https://www.thexboxhub.com/day-night-cycle-bus-swapping-and-new-united-states-map-among-the-bus-simulator-21-enhancements/
- Confidence: High (identity, platforms); Low (physics, weather detail).
- Unverified: handling model, weather frequency.

### 22. Fernbus Simulator
- Dev: TML-Studios. Pub: Aerosoft. PC 25 Aug 2016; PS5 and Xbox Series X|S 28 Feb 2023 (Wikipedia). On sale.
- Official map add-ons include Austria/Switzerland (serpentines, mountain pass roads, new tunnels; Aerosoft), Rennsteig, Rhine Gorge, and several countries. Community maps: none verified.
- Physics: "Physics" store tag only; model UNVERIFIED.
- Weather: dynamic weather, four seasons, night driving.
- Rendering: Unreal Engine 4 per Wikipedia; one search source says UE5 (conflict). Technique not documented.
- Apply: long intercity coach legs crossing an alpine region without loading breaks (seamless map link, search); seasonal variants of the same pass.
- Sources: https://store.steampowered.com/app/427100/Fernbus_Simulator/ ; https://en.wikipedia.org/wiki/Fernbus_Simulator ; https://www.aerosoft.com/en/bustruck/bus-simulation/add-ons/2377/fernbus-simulator-add-on-austria/switzerland
- Confidence: High (maps, weather); Medium (console, engine).
- Unverified: current engine version, pass names, physics.

### 23. Tourist Bus Simulator
- Dev: TML-Studios and PeDePE (Steam). Pub: Aerosoft. PC 6 Dec 2018; PS5 and Xbox Series X|S 2022 or 2023 (Wikipedia contradicts itself). Store pages live.
- Map (official): Fuerteventura with pass roads, serpentines, points of interest, three harbours. Listed add-ons are buses, not maps. Community maps: none verified.
- Physics: UNVERIFIED.
- Weather: freeplay lets player choose weather (Wikipedia); dynamic system UNVERIFIED.
- Rendering: Unreal Engine 4 per Wikipedia (another search version says UE5). Technique not documented.
- Caveat: Wikipedia reports very negative console reception (bugs, lack of updates), flagged citation-needed.
- Apply: compact island with coast-to-ridge serpentines is a good small-scope template; passenger tour stops; own-company progression.
- Sources: https://store.steampowered.com/app/953580/Tourist_Bus_Simulator/ ; https://en.wikipedia.org/wiki/Tourist_Bus_Simulator ; https://www.xbox.com/en-us/games/store/tourist-bus-simulator/9N7J727BVHXL
- Confidence: High (PC, map); Low (console date and quality).
- Unverified: console release date, physics, weather behaviour.

### 24. OMSI 2
- Dev: MR-Software GbR. Pub: Aerosoft. Released 11 Dec 2013. Windows only; Steam Edition on sale.
- Maps: official Berlin-Spandau (line 5, about 12 km, Ruhleben to Spandau clinic), 1986-1994 chronology. Many add-on and community maps exist in general, but no specific mountain map was verified here.
- Physics: articulated MAN NG272 joint kinematics; damage model with time-consuming malfunctions.
- Weather: controllable weather and seasonal effects.
- Rendering: engine not documented. Player/publisher help: tile-neighbour count setting; 32-bit executable needing a 4GB patch (community, anecdotal). Map editor supports DEM import via DLL (search).
- Apply: articulated-bus joint model; fault simulation; DEM-based terrain authoring; configurable terrain-tile load radius.
- Sources: https://store.steampowered.com/app/252530/OMSI_2_Steam_Edition/ ; https://www.aerosoft.com/en/bustruck/bustruck-simulators/1775/omsi-2 ; https://helpdesk.aerosoft.com/hc/en-gb/articles/4781398142749-Performance-issues-and-or-bus-jumping-in-OMSI-1-2
- Confidence: High (store features); Low (rendering).
- Unverified: renderer internals, mountain add-ons.

### 25. The Bus
- Dev: TML-Studios. Pub: Aerosoft. Early Access 25 Mar 2021; 1.0 on 26 Mar 2026 for Windows, PS5, Xbox Series X|S. Multiplayer and modding are PC-only (press release, search). On sale.
- Maps (official): 1:1 Berlin routes (200+ stops); Hamburg City DLC (31 Jul 2025). Urban only: no mountain routes. Community mods/maps possible on PC.
- Physics: Realistic / Arcade / Custom control modes; model UNVERIFIED.
- Weather: day/night, weather and seasons; optional matching to live Berlin weather and time.
- Rendering: Unreal Engine 5 (moved from UE4 Dec 2022) with World Partition as a performance measure (Wikipedia). Nanite/Lumen use not documented.
- Apply: optional live-weather sync; realism presets; cell-based world streaming (a browser engine needs its own equivalent).
- Sources: https://store.steampowered.com/app/491540/ ; https://en.wikipedia.org/wiki/The_Bus_(video_game) ; https://www.gamespress.com/The-Bus-Launches-Today-on-PC-PlayStation5-and-Xbox-Series-XS
- Confidence: High (identity, dates, weather); Medium (rendering).
- Unverified: physics model, console performance.

### Benchmark suitability
- No title was found to be misnamed or discontinued, so no replacements are proposed. Title 21 is now branded with the "Next Stop" suffix.
- Weak for mountain driving: 19, 20, 21, 24 and 25 (no verified mountain route). Keep them for bus/truck systems, not terrain.
- Strongest mountain references found: 17 (named passes), 16 (West Balkans), 22 (Austria/Switzerland), 23 (Fuerteventura serpentines), 18 (winter hazards).
