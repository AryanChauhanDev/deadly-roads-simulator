# AAA environment technical research (first pass)

2026-12-25. Public statements as summarised in `GAME_RESEARCH_50_MASTER.md`; original talks and documentation were mostly not opened.

## Publicly stated rendering and optimisation points

- **1. SnowRunner:** not documented (claim that graphics use Saber's Swarm engine is a forum post, UNVERIFIED).
- **2. MudRunner:** 16 m terrain blocks; heightfield textures for mud updated by GPU render targets; frustum-only drawing; simulation only near the vehicle; mud particles on a separate thread. Switch port used lower-resolution textures, less foliage, shorter draw distance, dynamic resolution.
- **3. Spintires  [PROBLEM: not reliably purchasable]:** see MudRunner (the Game Developer article covers this lineage).
- **5. RoadCraft:** not documented officially (a press article says it runs on Saber's Swarm engine).
- **6. BeamNG.drive:** LODs and impostors, shared materials, atlases, instanced vegetation tools, terrain LOD and draw distance, limited material layers, simple collision meshes.
- **12. Dakar Desert Rally:** not documented (engine UNVERIFIED).
- **14. EA Sports WRC:** moved from Ego to Unreal Engine (Wikipedia says UE4; some press says UE5: UNVERIFIED). Developers reportedly did not use Lumen or Nanite.
- **46. Forza Horizon 5  (environmental benchmark, not a truck/bus sim):** captured 12K HDR skies; photogrammetry textures; Houdini procedural terrain material placement; ForzaTech engine.
- **47. Death Stranding (Director's Cut)  (environmental benchmark, not a truck/bus sim):** height-fog atmospheric scattering, two-frame temporal AA, checkerboard rendering, improved area lights.
- **48. Death Stranding 2: On the Beach  (environmental benchmark, not a truck/bus sim):** PC upscaling and frame generation (NVIDIA, AMD, Intel); Decima engine per press coverage.
- **49. Red Dead Redemption 2  (environmental benchmark, not a truck/bus sim):** SIGGRAPH 2019 talk by Fabian Bauer on atmosphere and clouds. The deck was NOT opened; secondary write-ups describe a world cloud map driven by weather and time.
- **50. Horizon Forbidden West  (environmental benchmark, not a truck/bus sim):** Nubis volumetric clouds from 2D authored data fields; temporal upscaling for fast clouds; voxel clouds in Burning Shores; deferred texturing for foliage.
- **16. Euro Truck Simulator 2:** documented. 1.40 (2021) floating-point HDR, lux-based lights, inverse-square falloff, histogram auto-exposure with separate cab exposure, float cubemaps, less baked lighting. DX11-only since 1.36 (search).
- **17. American Truck Simulator:** shares the documented SCS lighting rework (see 16).
- **19. Truck Driver:** not documented. SteamDB detects Unity and Burst (search; detection, not developer statement).
- **20. Truck Driver: The American Dream:** Steam states PC build on Unreal Engine 5.5.4; PS5 ray tracing (search). No optimisation technique documented.
- **21. Bus Simulator 21 (now sold as "Bus Simulator 21 Next Stop"):** Unreal Engine 4. Optimisation not documented for this title; a sponsored article on Bus Simulator 18 mentions level streaming (search). Reviews noted performance problems (search).
- **24. OMSI 2:** engine not documented. Player/publisher help: tile-neighbour count setting; 32-bit executable needing a 4GB patch (community, anecdotal). Map editor supports DEM import via DLL (search).

## What the showcase needs, mapped to this engine (proposals, not verified features)

| Need | Babylon.js 9 route | State in repo |
| --- | --- | --- |
| Geological terrain with LOD and streaming | chunked height field, geometric LOD | `MountainHeightField.ts`, `ChunkStreamer.ts` exist; quality not audited |
| Terrain material blending | PBR with splat/vertex weights | procedural PBR materials exist |
| Vegetation at distance | thin instances, impostors | thin instances used; no impostors |
| Cascaded shadows | `CascadedShadowGenerator` | not checked in this pass |
| Ambient occlusion | `SSAO2RenderingPipeline` on high presets | depends on preset; cost not measured here |
| Fog and scattering | height fog shader, sky model | basic fog and sky exist |

Next: measure the existing showcase route per feature before changing it.
