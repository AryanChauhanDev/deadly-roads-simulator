# ASSET_LICENSES.md — Asset Provenance & Dependency Licenses

**Policy:** **DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR** ships with **100% original code, procedural geometry, procedural textures, procedural audio, and original SVG/PNG icons**. Zero third-party 3D models, zero scraped textures, zero external audio samples, and zero unauthorized OEM vehicle trademarks are used.

---

## 1. Original / Procedural Studio Assets (100% In-House)

| Asset Category | Identifier / Location | Authorship & License | Notes |
| --- | --- | --- | --- |
| **Hero Cargo Truck** | `garuda-k650` (`Garuda K-650 Expedition 6x4`, Brand: `Himalaya Heavy Motors`) — `src/schemas/data/vehicles.json`, `src/vehicles/OriginalTruckBuilder.ts` | Original studio design & procedural Babylon.js mesh assembly | Original fictional brand/model; zero OEM trademarks. |
| **Hero Mountain Coach** | `himachal-sherpa-420` (`Himachal Sherpa 420 Alpine Coach`, Brand: `Kailash Coachworks`) — `src/schemas/data/vehicles.json`, `src/vehicles/OriginalBusBuilder.ts` | Original studio design & procedural Babylon.js mesh assembly | Original fictional brand/model; zero OEM trademarks. |
| **AI Fleet Vehicles** | `ai-cargo-yak-4x2`, `ai-coach-spiti`, `ai-utility-sumo`, `ai-utility-ranger` — `src/schemas/data/ai_config.json`, `src/ai/AIMeshFactory.ts` | Original procedural Babylon.js mesh assembly | Generic regional silhouettes; zero OEM trademarks. |
| **Pedestrians & Wildlife** | `AIMeshFactory.ts` (`mountain_goat`, `yak`, `snow_dog`, villagers) | Original procedural articulated primitives | Generated at runtime. |
| **Terrain & Water Fords** | `MountainHeightField.ts`, `TerrainChunkBuilder.ts`, `ProceduralPBRMaterials.ts` | Original procedural noise (`fbm2D`, `ridgeNoise2D`) & `512×512` `DynamicTexture` PBR maps | Albedo, bump, roughness, and animated ford textures generated at runtime. |
| **Sky Dome & Weather Shaders** | `SkyAndDayNightSystem.ts` | Original GLSL vertex/fragment shaders | Rayleigh/Mie sky, procedural clouds, starfield. |
| **Windshield Crack & Gauge Textures** | `VehicleBuilderShared.ts`, `VehicleDeformationSystem.ts` | Original HTML5 Canvas 2D `DynamicTexture` generation | Generated at runtime. |
| **Audio & SFX** | `src/audio/ProceduralAudioEngine.ts` | Original Web Audio API real-time synthesis | Zero external `.wav`/`.mp3`/`.ogg` sample packs. |
| **PWA App Icons** | `public/icons/icon-192.svg`, `icon-512.svg`, `icon-192.png`, `icon-512.png` | Original studio vector artwork & raster exports | Original Himalayan peaks + winding road + cab silhouette SVG. |
| **Physics WASM Binary** | `public/wasm/HavokPhysics.wasm` | Copied from `@babylonjs/havok` (`MIT`) via `scripts/copy-havok-wasm.mjs` | Official Babylon.js Havok WASM distribution. |

---

## 2. Third-Party Open-Source npm Dependencies

Versions and licenses below were verified directly against each installed package's `node_modules/<pkg>/package.json` manifest:

### Runtime Dependencies
| Package | Installed Version | License | Purpose |
| --- | --- | --- | --- |
| `@babylonjs/core` | `9.40.0` | `Apache-2.0` | 3D WebGPU/WebGL2 rendering engine, PBR materials, shadows, math, physics v2 bindings |
| `@babylonjs/havok` | `1.3.14` | `MIT` | Deterministic Havok physics WASM runtime (`HavokPhysics.wasm`) |
| `react` | `19.3.1` | `MIT` | Declarative UI/HUD library |
| `react-dom` | `19.3.1` | `MIT` | React DOM renderer |

### Development & Testing Dependencies
| Package | Installed Version | License | Purpose |
| --- | --- | --- | --- |
| `@playwright/test` | `1.66.0` | `Apache-2.0` | Desktop & Mobile Chromium E2E test runner |
| `@types/node` | `22.20.8` | `MIT` | Node.js TypeScript definitions |
| `@types/react` | `19.3.4` | `MIT` | React TypeScript definitions |
| `@types/react-dom` | `19.3.0` | `MIT` | ReactDOM TypeScript definitions |
| `@vitejs/plugin-react` | `5.2.0` | `MIT` | React JSX transform & Fast Refresh for Vite |
| `fake-indexeddb` | `6.2.9` | `Apache-2.0` | In-memory IndexedDB polyfill for Vitest persistence tests |
| `jsdom` | `26.1.0` | `MIT` | DOM environment for Vitest unit/integration tests |
| `typescript` | `5.9.3` | `Apache-2.0` | TypeScript compiler (`tsc --noEmit`) |
| `vite` | `8.4.4` | `MIT` | Frontend bundler & preview server |
| `vite-plugin-pwa` | `2.0.0` | `MIT` | Workbox service worker & web app manifest generator |
| `vitest` | `5.1.2` | `MIT` | Unit & integration test runner |

All dependencies use permissive `MIT` or `Apache-2.0` licenses compatible with commercial web and native distribution.

## Gameplay captures

The five JPEGs under docs/gameplay were captured from this project's Chromium WebGL2 build with scripts/drive-audit.mjs. They show the original procedural truck, coach, terrain, wheels and passengers. They are review evidence. No third-party artwork or source media was imported.

FreightDetails.ts generates original cargo planks, webbing, steel bands, buckles and tailgate hardware from indexed box geometry. No external textures or models. docs/gameplay/freight-before.jpg and freight-after.jpg are browser captures of this project.

TerrainChunkBuilder.ts generates rock outcrops from displaced Babylon.js icospheres, vertex tints and deterministic thin instances. freight-bank.jpg captures the production browser scene.

The launch screen mountain mark is original inline SVG. launch-before.jpg, launch-desktop.jpg and launch-mobile.jpg show the project running in Chromium. The menu background is the live game scene.

MountainWalker.ts builds original village pedestrians from tinted, shaped ellipsoids. All clothing, backpack and facial geometry is generated in code without third-party character assets.

Original procedural coachwork in src/vehicles/Coachwork.ts uses indexed rounded panels with analytical normals. docs/gameplay/coachwork.jpg is an in-engine desktop capture.
