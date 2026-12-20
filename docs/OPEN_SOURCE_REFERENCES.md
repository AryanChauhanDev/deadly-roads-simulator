# Open Source References — Skills & Repos Registry (201 original + 50 Milestone 8 + 2 blur/smooth + 9 steering physics)

Aryan: "in sabko meri game development me use karo, kuch bhi miss mat karna" — every one of the
201 original entries appears below with status + evidence. Zero skipped. USED = actually in
repo/applied (never merely planned); REFERENCE = studied, technique/pattern reimplemented
originally; ROADMAP = named future use; REJECTED = license/engine/genre/bloat reason.
GPL/no-license = reference/tool only, code never in game. Game not bloated with dependencies
to inflate USED. Original stars/license verified 2026-12-18; Milestone 8 entries (202–251)
live-verified 2026-12-19 via GitHub API (`gh api repos/<owner>/<repo>`) unless marked
site-license. See `docs/graphics-overhaul/M8_RESEARCH.md` for the AAA comparison behind Part 3.

**Counts (sum=262): USED 54 · REFERENCE 103 · ROADMAP 35 · REJECTED 70**
(Original 201: USED 50 · REFERENCE 69 · ROADMAP 20 · REJECTED 62.
Milestone 8 new 50: USED 3 · REFERENCE 23 · ROADMAP 16 · REJECTED 8.
Blur/smooth 2026-12-19 new 2: REFERENCE 2 — CAS/FSR technique studied, no code copied;
sharpen/unsharp reimplemented originally in Babylon pipeline + frame-gen shader.)

## Part 1 — 100 Skills
| # | Tier | Skill | Source | Status | Evidence / reason |
| --- | --- | --- | --- | --- | --- |
| Skill 1 | S+ | ai-behavior-trees-utility-ai | awesome-gamedev-agent-skills/disciplines ★16,267 Apache-2.0 | USED | AI traffic/pedestrian decision patterns in living-world AI (existing systems reviewed against it) |
| Skill 2 | S+ | audio-design | awesome-gamedev-agent-skills/disciplines ★16,267 Apache-2.0 | USED | Procedural engine/weather/UI audio layering design |
| Skill 3 | S+ | camera-systems | awesome-gamedev-agent-skills/disciplines ★16,267 Apache-2.0 | USED | Cinematic chase/cab/photo-mode camera design M2/M3 |
| Skill 4 | S+ | create-game-assets | awesome-gamedev-agent-skills/disciplines ★16,267 Apache-2.0 | USED | 150 original GLB fleet asset pipeline |
| Skill 5 | S+ | dialogue-systems | awesome-gamedev-agent-skills/disciplines ★16,267 Apache-2.0 | USED | Dispatcher/co-driver message patterns (existing scripted dispatcher) |
| Skill 6 | S+ | game-ai | awesome-gamedev-agent-skills/disciplines ★16,267 Apache-2.0 | USED | Living-world traffic/passing-bay/wildlife AI design |
| Skill 7 | S+ | game-feel | awesome-gamedev-agent-skills/disciplines ★16,267 Apache-2.0 | USED | Camera shake, impact, dust/spray, tyre-track feedback M3 |
| Skill 8 | S+ | game-ui-ux | awesome-gamedev-agent-skills/disciplines ★16,267 Apache-2.0 | USED | Garage showroom/HUD/menu/contracts/photo UI M3 |
| Skill 9 | S+ | game-visuals | awesome-gamedev-agent-skills/disciplines ★16,267 Apache-2.0 | USED | Hero-route environment + SSAO/SSR/PBR fidelity M2/M3 |
| Skill 10 | S+ | input-systems | awesome-gamedev-agent-skills/disciplines ★16,267 Apache-2.0 | USED | Keyboard/gamepad/touch input + prompts M3 |
| Skill 11 | S+ | level-design | awesome-gamedev-agent-skills/disciplines ★16,267 Apache-2.0 | USED | Hero mountain route layout, settlements, vista points M3 |
| Skill 12 | S+ | performance-optimization | awesome-gamedev-agent-skills/disciplines ★16,267 Apache-2.0 | USED | Draw-call reduction, lazy GLB loading, instancing, dynamic resolution |
| Skill 13 | S+ | physics-tuning | awesome-gamedev-agent-skills/disciplines ★16,267 Apache-2.0 | USED | Fleet spec conversion: gearing/springs/dampers per vehicle M3 |
| Skill 14 | S+ | procedural-gen | awesome-gamedev-agent-skills/disciplines ★16,267 Apache-2.0 | USED | Parametric fleet + terrain/vegetation generation |
| Skill 15 | S+ | save-systems | awesome-gamedev-agent-skills/disciplines ★16,267 Apache-2.0 | USED | IndexedDB save, fleet selection persistence |
| Skill 16 | S+ | shader-programming | awesome-gamedev-agent-skills/disciplines ★16,267 Apache-2.0 | USED | Terrain splat, wind-sway, dust point shaders M3 |
| Skill 17 | S+ | card-game | awesome-gamedev-agent-skills/genres ★16,267 Apache-2.0 | REJECTED | Genre not applicable to truck/bus simulator |
| Skill 18 | S+ | fps-shooter | awesome-gamedev-agent-skills/genres ★16,267 Apache-2.0 | REFERENCE | First-person cab camera/aim-feel patterns only |
| Skill 19 | S+ | platformer | awesome-gamedev-agent-skills/genres ★16,267 Apache-2.0 | REFERENCE | Traversal/checkpoint pacing patterns for route design |
| Skill 20 | S+ | puzzle | awesome-gamedev-agent-skills/genres ★16,267 Apache-2.0 | REJECTED | Genre not applicable to truck/bus simulator |
| Skill 21 | S+ | roguelike | awesome-gamedev-agent-skills/genres ★16,267 Apache-2.0 | REFERENCE | Procedural variation/replayability patterns |
| Skill 22 | S+ | rpg | awesome-gamedev-agent-skills/genres ★16,267 Apache-2.0 | USED | Progression XP/level + contracts economy patterns M3 |
| Skill 23 | S+ | survival-crafting | awesome-gamedev-agent-skills/genres ★16,267 Apache-2.0 | USED | Resource economy (fuel/repair/credits) patterns |
| Skill 24 | S+ | tower-defense | awesome-gamedev-agent-skills/genres ★16,267 Apache-2.0 | REJECTED | Genre not applicable to truck/bus simulator |
| Skill 25 | S+ | visual-novel | awesome-gamedev-agent-skills/genres ★16,267 Apache-2.0 | REJECTED | Genre not applicable to truck/bus simulator |
| Skill 26 | S+ | godot-2d-movement | awesome-gamedev-agent-skills/godot ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 27 | S+ | godot-3d-essentials | awesome-gamedev-agent-skills/godot ★16,267 Apache-2.0 | REFERENCE | 3D scene organization patterns |
| Skill 28 | S+ | godot-animation | awesome-gamedev-agent-skills/godot ★16,267 Apache-2.0 | REFERENCE | Vehicle animation hook patterns |
| Skill 29 | S+ | godot-audio | awesome-gamedev-agent-skills/godot ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 30 | S+ | godot-csharp | awesome-gamedev-agent-skills/godot ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 31 | S+ | godot-export | awesome-gamedev-agent-skills/godot ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 32 | S+ | godot-gdscript-headless-testing | awesome-gamedev-agent-skills/godot ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 33 | S+ | godot-gdscript | awesome-gamedev-agent-skills/godot ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 34 | S+ | godot-multiplayer | awesome-gamedev-agent-skills/godot ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 35 | S+ | godot-nodes-scenes | awesome-gamedev-agent-skills/godot ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 36 | S+ | godot-physics | awesome-gamedev-agent-skills/godot ★16,267 Apache-2.0 | REFERENCE | Vehicle physics tuning patterns |
| Skill 37 | S+ | godot-resources | awesome-gamedev-agent-skills/godot ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 38 | S+ | godot-shaders | awesome-gamedev-agent-skills/godot ★16,267 Apache-2.0 | REFERENCE | Shader patterns reimplemented in Babylon GLSL |
| Skill 39 | S+ | godot-signals-groups | awesome-gamedev-agent-skills/godot ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 40 | S+ | godot-tilemap | awesome-gamedev-agent-skills/godot ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 41 | S+ | godot-ui-control | awesome-gamedev-agent-skills/godot ★16,267 Apache-2.0 | REFERENCE | UI layout/focus patterns |
| Skill 42 | S+ | unity-animation | awesome-gamedev-agent-skills/unity ★16,267 Apache-2.0 | REFERENCE | Animation state patterns |
| Skill 43 | S+ | unity-build-pipeline | awesome-gamedev-agent-skills/unity ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 44 | S+ | unity-build-size | awesome-gamedev-agent-skills/unity ★16,267 Apache-2.0 | REFERENCE | Bundle/asset size budgeting (lazy GLB, precache exclusion) |
| Skill 45 | S+ | unity-csharp-scripting | awesome-gamedev-agent-skills/unity ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 46 | S+ | unity-input-system | awesome-gamedev-agent-skills/unity ★16,267 Apache-2.0 | REFERENCE | Input action mapping patterns |
| Skill 47 | S+ | unity-navmesh | awesome-gamedev-agent-skills/unity ★16,267 Apache-2.0 | REFERENCE | AI traffic pathing patterns |
| Skill 48 | S+ | unity-physics | awesome-gamedev-agent-skills/unity ★16,267 Apache-2.0 | REFERENCE | Raycast suspension patterns |
| Skill 49 | S+ | unity-scriptableobjects | awesome-gamedev-agent-skills/unity ★16,267 Apache-2.0 | REFERENCE | Data-driven catalog/spec design |
| Skill 50 | S+ | unity-tilemap-2d | awesome-gamedev-agent-skills/unity ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 51 | S+ | unreal-behavior-trees | awesome-gamedev-agent-skills/unreal ★16,267 Apache-2.0 | REFERENCE | AI decision-tree patterns |
| Skill 52 | S+ | unreal-blueprints | awesome-gamedev-agent-skills/unreal ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 53 | S+ | unreal-cpp-gameplay | awesome-gamedev-agent-skills/unreal ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 54 | S+ | unreal-enhanced-input | awesome-gamedev-agent-skills/unreal ★16,267 Apache-2.0 | REFERENCE | Input mapping/prompts patterns |
| Skill 55 | S+ | unreal-niagara | awesome-gamedev-agent-skills/unreal ★16,267 Apache-2.0 | REFERENCE | Particle system design for dust/spray |
| Skill 56 | S+ | unreal-packaging | awesome-gamedev-agent-skills/unreal ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 57 | S+ | phaser-arcade-physics | awesome-gamedev-agent-skills/web-engines ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 58 | S+ | phaser-core | awesome-gamedev-agent-skills/web-engines ★16,267 Apache-2.0 | REFERENCE | Web game loop/scene patterns |
| Skill 59 | S+ | pixijs-rendering | awesome-gamedev-agent-skills/web-engines ★16,267 Apache-2.0 | REFERENCE | 2D HUD/minimap rendering patterns |
| Skill 60 | S+ | threejs-gltf-loading | awesome-gamedev-agent-skills/web-engines ★16,267 Apache-2.0 | USED | GLB loading patterns reimplemented in Babylon custom parser |
| Skill 61 | S+ | threejs-materials-lighting | awesome-gamedev-agent-skills/web-engines ★16,267 Apache-2.0 | USED | PBR/IBL/lighting patterns reimplemented in Babylon |
| Skill 62 | S+ | threejs-scene-setup | awesome-gamedev-agent-skills/web-engines ★16,267 Apache-2.0 | USED | Scene/camera/renderer setup patterns in Babylon |
| Skill 63 | S+ | web-game-playtest | awesome-gamedev-agent-skills/web-engines ★16,267 Apache-2.0 | USED | Browser screenshot playtest loop (headless QA) |
| Skill 64 | S+ | game-docs | awesome-gamedev-agent-skills/workflows ★16,267 Apache-2.0 | USED | Handoff/matrix/report documentation system |
| Skill 65 | S+ | game-jam | awesome-gamedev-agent-skills/workflows ★16,267 Apache-2.0 | ROADMAP | Publishing workflow for a future release milestone |
| Skill 66 | S+ | game-loop | awesome-gamedev-agent-skills/workflows ★16,267 Apache-2.0 | USED | Fixed-timestep loop discipline (120Hz physics) |
| Skill 67 | S+ | itch-publish | awesome-gamedev-agent-skills/workflows ★16,267 Apache-2.0 | ROADMAP | Publishing workflow for a future release milestone |
| Skill 68 | S+ | prototype-fast | awesome-gamedev-agent-skills/workflows ★16,267 Apache-2.0 | REFERENCE | Playable-slice-first milestone approach |
| Skill 69 | S+ | steam-publish | awesome-gamedev-agent-skills/workflows ★16,267 Apache-2.0 | ROADMAP | Publishing workflow for a future release milestone |
| Skill 70 | S+ | bevy-ecs | awesome-gamedev-agent-skills/other-engines ★16,267 Apache-2.0 | REFERENCE | ECS architecture study |
| Skill 71 | S+ | defold-core | awesome-gamedev-agent-skills/other-engines ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 72 | S+ | love2d-core | awesome-gamedev-agent-skills/other-engines ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 73 | S+ | pygame-core | awesome-gamedev-agent-skills/other-engines ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 74 | S+ | roblox-characters | awesome-gamedev-agent-skills/other-engines ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 75 | S+ | roblox-datastores | awesome-gamedev-agent-skills/other-engines ★16,267 Apache-2.0 | REFERENCE | Save persistence patterns |
| Skill 76 | S+ | roblox-luau | awesome-gamedev-agent-skills/other-engines ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 77 | S+ | roblox-networking | awesome-gamedev-agent-skills/other-engines ★16,267 Apache-2.0 | REFERENCE | Multiplayer architecture study (future) |
| Skill 78 | S+ | roblox-physics | awesome-gamedev-agent-skills/other-engines ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 79 | S+ | roblox-simulator-economy | awesome-gamedev-agent-skills/other-engines ★16,267 Apache-2.0 | REFERENCE | Progression economy patterns M3 |
| Skill 80 | S+ | roblox-studio-workflow | awesome-gamedev-agent-skills/other-engines ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 81 | S+ | roblox-ui | awesome-gamedev-agent-skills/other-engines ★16,267 Apache-2.0 | REFERENCE | Mobile-first UI patterns |
| Skill 82 | S+ | ebitengine-game | awesome-gamedev-agent-skills/ebitengine ★16,267 Apache-2.0 | REJECTED | Engine/platform-specific (not Babylon/web); transferable patterns covered by discipline skills |
| Skill 83 | S+ | brainstorming | obra/superpowers ★340,092 MIT | USED | Milestone scoping with Aryan directives |
| Skill 84 | S+ | diagnosing-superpowers | obra/superpowers ★340,092 MIT | REFERENCE | Workflow diagnostics |
| Skill 85 | S+ | dispatching-parallel-agents | obra/superpowers ★340,092 MIT | USED | Fleet/UI/environment parallel tracks M3 |
| Skill 86 | S+ | executing-plans | obra/superpowers ★340,092 MIT | USED | Milestone plan execution |
| Skill 87 | S+ | finishing-a-development-branch | obra/superpowers ★340,092 MIT | REFERENCE | Branch finish/push discipline |
| Skill 88 | S+ | receiving-code-review | obra/superpowers ★340,092 MIT | REFERENCE | Review feedback handling |
| Skill 89 | S+ | requesting-code-review | obra/superpowers ★340,092 MIT | REFERENCE | Coordinator review of track outputs |
| Skill 90 | S+ | subagent-driven-development | obra/superpowers ★340,092 MIT | USED | Coordinator + track subagents M3 |
| Skill 91 | S+ | systematic-debugging | obra/superpowers ★340,092 MIT | USED | Screenshot-defect debugging loop |
| Skill 92 | S+ | test-driven-development | obra/superpowers ★340,092 MIT | USED | fleetSpec/glbLoader unit tests with implementation |
| Skill 93 | S+ | using-git-worktrees | obra/superpowers ★340,092 MIT | USED | Isolated graphics worktree vs physics branch |
| Skill 94 | S+ | using-superpowers | obra/superpowers ★340,092 MIT | REFERENCE | Skill-first workflow |
| Skill 95 | S+ | verification-before-completion | obra/superpowers ★340,092 MIT | USED | Typecheck/unit/build/validation before commit |
| Skill 96 | S+ | writing-plans | obra/superpowers ★340,092 MIT | USED | Track briefs/contracts before parallel work |
| Skill 97 | S+ | writing-skills | obra/superpowers ★340,092 MIT | USED | Custom skills created (fleet generation, AAA matrix) |
| Skill 98 | S | browser_game_visual_milestones | custom | USED | Screenshot-loop QA throughout |
| Skill 99 | S | fleet-glb-generation | custom, to create | USED | Created as parametric_fleet_generation custom skill; used for 150 GLBs |
| Skill 100 | S | aaa-component-matrix | custom, to create | USED | Created custom skill; used for AAA_COMPONENT_MATRIX.md |

## Part 2 — 100 Repos
| # | Tier | Repo | Stars · License | Status | Evidence / reason |
| --- | --- | --- | --- | --- | --- |
| Repo 1 | S+ | [react/react](https://github.com/react/react) | ★251,500 · MIT | USED | UI dependency |
| Repo 2 | S+ | [shadcn-ui/ui](https://github.com/shadcn-ui/ui) | ★130,935 · MIT | REFERENCE | Component composition patterns |
| Repo 3 | S+ | [react/react-native](https://github.com/react/react-native) | ★127,156 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 4 | S+ | [electron/electron](https://github.com/electron/electron) | ★124,399 · MIT | ROADMAP | Desktop wrapper option |
| Repo 5 | S+ | [nodejs/node](https://github.com/nodejs/node) | ★122,580 · NOASSERTION | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 6 | S+ | [godotengine/godot](https://github.com/godotengine/godot) | ★122,402 · MIT | REFERENCE | Engine architecture study |
| Repo 7 | S+ | [mrdoob/three.js](https://github.com/mrdoob/three.js) | ★121,565 · MIT | REFERENCE | Techniques reimplemented in Babylon |
| Repo 8 | S+ | [openai/whisper](https://github.com/openai/whisper) | ★115,032 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 9 | S+ | [d3/d3](https://github.com/d3/d3) | ★114,156 · ISC | REFERENCE | Minimap/data-viz patterns |
| Repo 10 | S+ | [tauri-apps/tauri](https://github.com/tauri-apps/tauri) | ★113,811 · Apache-2.0 | ROADMAP | Desktop wrapper option (lighter) |
| Repo 11 | S+ | [microsoft/TypeScript](https://github.com/microsoft/TypeScript) | ★112,083 · Apache-2.0 | USED | Typecheck/build gate |
| Repo 12 | S+ | [axios/axios](https://github.com/axios/axios) | ★109,474 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 13 | S+ | [denoland/deno](https://github.com/denoland/deno) | ★109,145 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 14 | S+ | [pytorch/pytorch](https://github.com/pytorch/pytorch) | ★106,134 · NOASSERTION | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 15 | S+ | [microsoft/playwright](https://github.com/microsoft/playwright) | ★102,813 · Apache-2.0 | USED | E2E framework configured; screenshot QA attempted (VM browser limits reported) |
| Repo 16 | S+ | [angular/angular](https://github.com/angular/angular) | ★101,591 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 17 | S+ | [tailwindlabs/tailwindcss](https://github.com/tailwindlabs/tailwindcss) | ★99,221 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 18 | S+ | [oven-sh/bun](https://github.com/oven-sh/bun) | ★97,353 · NOASSERTION | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 19 | S+ | [opencv/opencv](https://github.com/opencv/opencv) | ★92,093 · Apache-2.0 | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 20 | S+ | [storybookjs/storybook](https://github.com/storybookjs/storybook) | ★91,993 · MIT | ROADMAP | UI component workshop — future UI milestone |
| Repo 21 | S+ | [sveltejs/svelte](https://github.com/sveltejs/svelte) | ★90,227 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 22 | S+ | [vitejs/vite](https://github.com/vitejs/vite) | ★84,539 · MIT | USED | Build/dev tooling |
| Repo 23 | S+ | [obsproject/obs-studio](https://github.com/obsproject/obs-studio) | ★81,150 · GPL-2.0 | REFERENCE | Gameplay capture workflow reference (GPL: tool only) |
| Repo 24 | S+ | [FFmpeg/FFmpeg](https://github.com/FFmpeg/FFmpeg) | ★69,796 · NOASSERTION | REFERENCE | Video capture/encode workflow reference (tool only) |
| Repo 25 | S+ | [chartjs/Chart.js](https://github.com/chartjs/Chart.js) | ★67,867 · MIT | REFERENCE | Telemetry chart patterns |
| Repo 26 | S+ | [webpack/webpack](https://github.com/webpack/webpack) | ★66,008 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 27 | S+ | [socketio/socket.io](https://github.com/socketio/socket.io) | ★63,287 · MIT | REFERENCE | Multiplayer architecture study |
| Repo 28 | S+ | [lodash/lodash](https://github.com/lodash/lodash) | ★61,339 · NOASSERTION | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 29 | S+ | [nuxt/nuxt](https://github.com/nuxt/nuxt) | ★61,134 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 30 | S+ | [pmndrs/zustand](https://github.com/pmndrs/zustand) | ★59,135 · MIT | ROADMAP | State store if snapshot flow outgrows |
| Repo 31 | S+ | [facebookresearch/segment-anything](https://github.com/facebookresearch/segment-anything) | ★55,258 · Apache-2.0 | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 32 | S+ | [vuejs/core](https://github.com/vuejs/core) | ★55,241 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 33 | S+ | [expo/expo](https://github.com/expo/expo) | ★54,150 · MIT | ROADMAP | Mobile wrapper study |
| Repo 34 | S+ | [prettier/prettier](https://github.com/prettier/prettier) | ★52,817 · MIT | ROADMAP | Formatting adoption |
| Repo 35 | S+ | [bevyengine/bevy](https://github.com/bevyengine/bevy) | ★50,566 · Apache-2.0 | REFERENCE | ECS study |
| Repo 36 | S+ | [pixijs/pixijs](https://github.com/pixijs/pixijs) | ★49,163 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 37 | S+ | [Leaflet/Leaflet](https://github.com/Leaflet/Leaflet) | ★46,084 · BSD-2-Clause | REFERENCE | Map/minimap UX |
| Repo 38 | S+ | [colinhacks/zod](https://github.com/colinhacks/zod) | ★44,592 · MIT | REFERENCE | Schema validation patterns |
| Repo 39 | S+ | [babel/babel](https://github.com/babel/babel) | ★44,088 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 40 | S+ | [aseprite/aseprite](https://github.com/aseprite/aseprite) | ★41,649 · none | REFERENCE | Sprite art workflow reference (no license: tool only) |
| Repo 41 | S+ | [phaserjs/phaser](https://github.com/phaserjs/phaser) | ★41,091 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 42 | S+ | [evanw/esbuild](https://github.com/evanw/esbuild) | ★40,269 · MIT | USED | Inside Vite toolchain |
| Repo 43 | S+ | [google-ai-edge/mediapipe](https://github.com/google-ai-edge/mediapipe) | ★38,223 · Apache-2.0 | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 44 | S+ | [motiondivision/motion](https://github.com/motiondivision/motion) | ★36,885 · MIT | REFERENCE | UI motion patterns (CSS transitions used) |
| Repo 45 | S+ | [pmndrs/react-three-fiber](https://github.com/pmndrs/react-three-fiber) | ★34,486 · MIT | REFERENCE | Declarative 3D patterns (no migration) |
| Repo 46 | S+ | [swc-project/swc](https://github.com/swc-project/swc) | ★34,228 · Apache-2.0 | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 47 | S+ | [greensock/GSAP](https://github.com/greensock/GSAP) | ★32,475 · none | REFERENCE | Animation patterns (no license: reference only) |
| Repo 48 | S+ | [GoogleChrome/lighthouse](https://github.com/GoogleChrome/lighthouse) | ★31,391 · Apache-2.0 | ROADMAP | Loading/PWA audit — run at release hardening |
| Repo 49 | S+ | [eslint/eslint](https://github.com/eslint/eslint) | ★27,707 · MIT | ROADMAP | Lint gate adoption |
| Repo 50 | S+ | [BabylonJS/Babylon.js](https://github.com/BabylonJS/Babylon.js) | ★26,702 · Apache-2.0 | USED | OUR ENGINE dependency |
| Repo 51 | S+ | [pascalorg/editor](https://github.com/pascalorg/editor) | ★26,321 · MIT | REFERENCE | 3D editor UX |
| Repo 52 | S+ | [rollup/rollup](https://github.com/rollup/rollup) | ★26,309 · NOASSERTION | USED | Inside Vite build |
| Repo 53 | S+ | [goldfire/howler.js](https://github.com/goldfire/howler.js) | ★25,491 · MIT | ROADMAP | Sample audio candidate if recorded sounds added |
| Repo 54 | S+ | [blender/blender](https://github.com/blender/blender) | ★23,919 · NOASSERTION | REFERENCE | Tool only; rebuild script targets it (GPL code never in repo) |
| Repo 55 | S+ | [img2threejs/img2threejs](https://github.com/img2threejs/img2threejs) | ★23,384 · Apache-2.0 | REFERENCE | Image-to-3D pipeline study |
| Repo 56 | S+ | [websockets/ws](https://github.com/websockets/ws) | ★22,857 · MIT | REFERENCE | Multiplayer transport study |
| Repo 57 | S+ | [google/filament](https://github.com/google/filament) | ★20,904 · Apache-2.0 | REFERENCE | PBR material/lighting reference |
| Repo 58 | S+ | [audacity/audacity](https://github.com/audacity/audacity) | ★19,365 · NOASSERTION | REFERENCE | Audio editing workflow reference (tool only) |
| Repo 59 | S+ | [ImageMagick/ImageMagick](https://github.com/ImageMagick/ImageMagick) | ★18,109 · NOASSERTION | REFERENCE | Image pipeline reference (tool only) |
| Repo 60 | S+ | [aframevr/aframe](https://github.com/aframevr/aframe) | ★17,749 · MIT | REFERENCE | WebXR scene patterns |
| Repo 61 | S+ | [vitest-dev/vitest](https://github.com/vitest-dev/vitest) | ★17,630 · MIT | USED | Unit tests 37/37 |
| Repo 62 | S+ | [playcanvas/engine](https://github.com/playcanvas/engine) | ★17,516 · MIT | REFERENCE | WebGL engine comparison |
| Repo 63 | S+ | [ionic-team/capacitor](https://github.com/ionic-team/capacitor) | ★17,311 · MIT | ROADMAP | Mobile wrapper option |
| Repo 64 | S+ | [CesiumGS/cesium](https://github.com/CesiumGS/cesium) | ★16,065 · Apache-2.0 | REFERENCE | Terrain streaming/LOD techniques |
| Repo 65 | S+ | [Tonejs/Tone.js](https://github.com/Tonejs/Tone.js) | ★15,085 · MIT | ROADMAP | Audio framework candidate |
| Repo 66 | S | [visgl/deck.gl](https://github.com/visgl/deck.gl) | ★14,901 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 67 | S | [assimp/assimp](https://github.com/assimp/assimp) | ★13,392 · NOASSERTION | REFERENCE | Asset import pipeline reference |
| Repo 68 | S | [theatre-js/theatre](https://github.com/theatre-js/theatre) | ★13,335 · Apache-2.0 | REFERENCE | Cinematic camera sequencing patterns |
| Repo 69 | S | [piskelapp/piskel](https://github.com/piskelapp/piskel) | ★13,077 · Apache-2.0 | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 70 | S | [openlayers/openlayers](https://github.com/openlayers/openlayers) | ★12,708 · BSD-2-Clause | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 71 | S | [maplibre/maplibre-gl-js](https://github.com/maplibre/maplibre-gl-js) | ★12,352 · NOASSERTION | REFERENCE | World-map rendering patterns |
| Repo 72 | S | [LMMS/lmms](https://github.com/LMMS/lmms) | ★10,845 · GPL-2.0 | REFERENCE | Music production reference (GPL: tool only) |
| Repo 73 | S | [Turfjs/turf](https://github.com/Turfjs/turf) | ★10,579 · MIT | REFERENCE | Geospatial math for route/minimap |
| Repo 74 | S | [domlysz/BlenderGIS](https://github.com/domlysz/BlenderGIS) | ★9,883 · GPL-3.0 | REFERENCE | GIS terrain study (GPL: reference only) |
| Repo 75 | S | [zeux/meshoptimizer](https://github.com/zeux/meshoptimizer) | ★9,548 · MIT | USED | Meshopt optimize actually run on sample (286->59KB); shipping deferred pending decoder |
| Repo 76 | S | [mrdoob/stats.js](https://github.com/mrdoob/stats.js) | ★9,162 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 77 | S | [primefaces/primereact](https://github.com/primefaces/primereact) | ★8,310 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 78 | S | [a-b-street/abstreet](https://github.com/a-b-street/abstreet) | ★8,219 · Apache-2.0 | REFERENCE | Traffic simulation design |
| Repo 79 | S+ | [KhronosGroup/glTF](https://github.com/KhronosGroup/glTF) | ★7,928 · NOASSERTION | USED | glTF 2.0 spec followed by generator |
| Repo 80 | S | [google/draco](https://github.com/google/draco) | ★7,590 · Apache-2.0 | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 81 | S | [dimforge/rapier](https://github.com/dimforge/rapier) | ★6,378 · Apache-2.0 | REFERENCE | Physics comparison |
| Repo 82 | S | [arco-design/arco-design](https://github.com/arco-design/arco-design) | ★5,789 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 83 | S | [TokisanGames/Terrain3D](https://github.com/TokisanGames/Terrain3D) | ★5,370 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 84 | S | [schteppe/cannon.js](https://github.com/schteppe/cannon.js) | ★5,014 · MIT | REFERENCE | Raycast vehicle study |
| Repo 85 | S | [kripken/ammo.js](https://github.com/kripken/ammo.js) | ★4,641 · NOASSERTION | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 86 | S | [pinterest/gestalt](https://github.com/pinterest/gestalt) | ★4,389 · Apache-2.0 | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 87 | S | [eclipse-sumo/sumo](https://github.com/eclipse-sumo/sumo) | ★4,331 · EPL-2.0 | REFERENCE | Traffic simulation study (EPL: reference only) |
| Repo 88 | S | [webhintio/hint](https://github.com/webhintio/hint) | ★3,702 · Apache-2.0 | ROADMAP | Web quality audit at release |
| Repo 89 | S | [EpicGames/BlenderTools](https://github.com/EpicGames/BlenderTools) | ★3,468 · MIT | ROADMAP | Artist Blender pipeline |
| Repo 90 | S | [lo-th/Oimo.js](https://github.com/lo-th/Oimo.js) | ★3,185 · MIT | REJECTED | Not applicable to Babylon/React browser sim or would bloat/duplicate existing stack |
| Repo 91 | S | [NASA-AMMOS/3DTilesRendererJS](https://github.com/NASA-AMMOS/3DTilesRendererJS) | ★2,571 · Apache-2.0 | REFERENCE | Streaming LOD patterns |
| Repo 92 | S | [donmccurdy/glTF-Transform](https://github.com/donmccurdy/glTF-Transform) | ★2,181 · MIT | USED | CLI validate run on fleet GLBs (clean); optimize evaluated |
| Repo 93 | S | [jwagner/simplex-noise.js](https://github.com/jwagner/simplex-noise.js) | ★1,859 · MIT | REFERENCE | Noise reference for procedural generation |
| Repo 94 | S | [nutti/fake-bpy-module](https://github.com/nutti/fake-bpy-module) | ★1,840 · MIT | ROADMAP | Blender script type-checking in CI |
| Repo 95 | S | [KhronosGroup/glTF-Blender-IO](https://github.com/KhronosGroup/glTF-Blender-IO) | ★1,718 · Apache-2.0 | ROADMAP | Blender re-export workflow |
| Repo 96 | S | [pmndrs/detect-gpu](https://github.com/pmndrs/detect-gpu) | ★1,231 · MIT | ROADMAP | GPU tier detection for preset auto-select |
| Repo 97 | S | [KhronosGroup/glTF-Sample-Assets](https://github.com/KhronosGroup/glTF-Sample-Assets) | ★1,211 · none | REFERENCE | glTF correctness reference; no assets copied |
| Repo 98 | S | [IceCreamYou/THREE.Terrain](https://github.com/IceCreamYou/THREE.Terrain) | ★940 · MIT | REFERENCE | Terrain LOD techniques |
| Repo 99 | S | [KhronosGroup/glTF-Validator](https://github.com/KhronosGroup/glTF-Validator) | ★503 · Apache-2.0 | USED | Validation standard via glTF-Transform validate run |
| Repo 100 | S | [UstymUkhman/vite-plugin-glsl](https://github.com/UstymUkhman/vite-plugin-glsl) | ★429 · MIT | ROADMAP | GLSL imports if shader count grows |

## Entry 201 (added by Aryan directive 2026-12-18)

| # | Entry | Tier | Stars | License | Status | Evidence / where used |
|---|---|---|---|---|---|---|
| 201 | affaan-m/ECC | S+ | 324,521 | MIT | USED | Agent-harness patterns applied to Milestone 3 process (no code copied into game): research-first development (AAA component matrix + live star/license verification before implementation), memory/instincts pattern (persistent handoff docs AI_HANDOFF/ROADMAP/DEVELOPMENT_STATUS updated per milestone), security review (license audit of all 201 entries, GPL/no-license kept reference-only, no secrets/unlicensed assets committed), benchmark-methodology pattern (SwiftShader numbers explicitly labeled CPU-raster not GPU, draw-call/vertex tables in PERFORMANCE_REPORT). Skills inspected live via gh (.agents/skills: agent-introspection-debugging, benchmark-methodology, api-design, backend-patterns, etc.). |

## Part 3 — Milestone 8 additions (entries 202–251, verified 2026-12-19)

Searched GitHub/web for top-starred game-dev + UI/UX design systems, vehicle physics,
terrain, weather, post-processing and performance repos relevant to a Babylon.js browser
truck/bus offroad game. Stars/license below are the live GitHub API values on 2026-12-19
(`NOASSERTION`/`none` = GitHub asserts no SPDX license; treat as reference-only until the
repo's own LICENSE file is read). CC0 asset sites have no star count; their license is the
site's own statement, checked via web search 2026-12-19. NOTE: repo AGENTS.md invariant 6
requires 100% original/procedural assets — even CC0 imports need Aryan's explicit decision
before use, so all CC0 sources are ROADMAP/REFERENCE, none USED, nothing copied.

| # | Entry | Stars · License | Status | Evidence / reason |
|---|---|---|---|---|
| 202 | [ant-design/ant-design](https://github.com/ant-design/ant-design) | ★100,660 · MIT | REJECTED | Enterprise UI design language; game HUD/menu is custom, adopting it bloats bundle and reads "admin panel", not game UI |
| 203 | [mui/material-ui](https://github.com/mui/material-ui) | ★99,511 · MIT | REJECTED | Material Design React library; same bloat/identity reason as 202 |
| 204 | [chakra-ui/chakra-ui](https://github.com/chakra-ui/chakra-ui) | ★40,809 · MIT | REJECTED | SaaS component system; duplicates custom design tokens, no game-specific value |
| 205 | [airbnb/lottie-web](https://github.com/airbnb/lottie-web) | ★33,186 · MIT | ROADMAP | Menu/UI micro-animation player IF original Lottie JSON is authored; CSS transitions cover current needs |
| 206 | [mantinedev/mantine](https://github.com/mantinedev/mantine) | ★32,124 · MIT | REFERENCE | Accessible component/slider/notification patterns studied for settings/garage; not adopted |
| 207 | [lucide-icons/lucide](https://github.com/lucide-icons/lucide) | ★26,608 · NOASSERTION | ROADMAP | Icon-set candidate for HUD/menu (2,000+ SVG); GitHub asserts no SPDX — read LICENSE file before any use; pick ONE icon set (vs 208) |
| 208 | [tailwindlabs/heroicons](https://github.com/tailwindlabs/heroicons) | ★23,963 · MIT | ROADMAP | Alternative MIT icon set; choose Lucide OR Heroicons, never both |
| 209 | [rsms/inter](https://github.com/rsms/inter) | ★20,212 · OFL-1.1 | ROADMAP | HUD/dashboard font candidate (tabular numerals for speed/RPM/fuel readouts); self-host subset, measure load cost |
| 210 | [radix-ui/primitives](https://github.com/radix-ui/primitives) | ★19,835 · MIT | REFERENCE | Accessible dialog/slider/focus-trap patterns for garage/settings modals; adopt only if custom a11y gaps are proven |
| 211 | [bulletphysics/bullet3](https://github.com/bulletphysics/bullet3) | ★14,996 · NOASSERTION | REFERENCE | Vehicle/soft-body physics study; Havok stays the engine, no code copied |
| 212 | [skypjack/entt](https://github.com/skypjack/entt) | ★13,332 · MIT | REFERENCE | C++ ECS architecture study for AI/world entity scaling; no port |
| 213 | [jrouwe/JoltPhysics](https://github.com/jrouwe/JoltPhysics) | ★13,284 · MIT | REFERENCE | Rigid-body/vehicle-constraint design study (AAA-proven); Havok stays, comparison only |
| 214 | [playcanvas/supersplat](https://github.com/playcanvas/supersplat) | ★10,850 · MIT | REJECTED | Gaussian-splat editor; not a runtime terrain/vehicle pipeline for this game |
| 215 | [pmndrs/drei](https://github.com/pmndrs/drei) | ★10,300 · MIT | REFERENCE | three.js helper patterns (environment, HUD overlays, staging) reimplemented originally in Babylon |
| 216 | [SanderMertens/flecs](https://github.com/SanderMertens/flecs) | ★8,907 · NOASSERTION | REFERENCE | ECS study alongside EnTT; reference only |
| 217 | [recastnavigation/recastnavigation](https://github.com/recastnavigation/recastnavigation) | ★8,817 · Zlib | ROADMAP | Industry navmesh toolset for pedestrian/wildlife/off-road AI paths; WASM size + floating-origin fit must be measured first |
| 218 | [GoogleChrome/web-vitals](https://github.com/GoogleChrome/web-vitals) | ★8,726 · Apache-2.0 | ROADMAP | Real-user loading/INP measurement at release hardening; not a substitute for GPU FPS evidence |
| 219 | [google/model-viewer](https://github.com/google/model-viewer) | ★8,427 · Apache-2.0 | REFERENCE | Garage GLB preview UX (orbit, lighting, AR) studied; Babylon preview stays |
| 220 | [htdt/godogen](https://github.com/htdt/godogen) | ★7,755 · MIT | REFERENCE | Agent game-dev skills collection; evaluate skill-by-skill before adopting any workflow, no game code |
| 221 | [supertuxkart/stk-code](https://github.com/supertuxkart/stk-code) | ★5,538 · NOASSERTION | REFERENCE | Complete open racing game: track/vehicle-tuning/game-structure study; mixed licensing, no code/assets copied |
| 222 | [vite-pwa/vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa) | ★4,327 · MIT | USED | Already in repo: devDependency `vite-plugin-pwa ^2.0.0` (package.json), PWA manifest/service-worker build |
| 223 | [gkjohnson/three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) | ★3,664 · MIT | REFERENCE | BVH raycast/spatial-query pattern for terrain/wheel queries, reimplemented against Babylon picking |
| 224 | [Auburn/FastNoiseLite](https://github.com/Auburn/FastNoiseLite) | ★3,638 · MIT | ROADMAP | Terrain/weather/cloud noise (JS + GLSL variants); candidate to replace ad-hoc noise after determinism/seed tests |
| 225 | [mourner/suncalc](https://github.com/mourner/suncalc) | ★3,523 · BSD-2-Clause | ROADMAP | Sun/moon position for day-night at Himalayan lat/long; tiny, license-clean, trivially integrable |
| 226 | [Calinou/awesome-gamedev](https://github.com/Calinou/awesome-gamedev) | ★3,285 · CC-BY-SA-4.0 | REFERENCE | Discovery index only; share-alike license, no text copied into docs/game |
| 227 | [BinomialLLC/basis_universal](https://github.com/BinomialLLC/basis_universal) | ★3,175 · Apache-2.0 | ROADMAP | KTX2/Basis GPU texture compression pipeline; measure VRAM/download win vs Babylon transcoder cost |
| 228 | [pmndrs/postprocessing](https://github.com/pmndrs/postprocessing) | ★3,115 · Zlib | REFERENCE | Effect ordering (AO/bloom/DoF/vignette) studied; three.js-only, Babylon post pipeline stays |
| 229 | [mkkellogg/GaussianSplats3D](https://github.com/mkkellogg/GaussianSplats3D) | ★3,001 · MIT | REJECTED | Splat runtime: asset pipeline + perf profile do not fit dynamic terrain/vehicles |
| 230 | [donmccurdy/three-gltf-viewer](https://github.com/donmccurdy/three-gltf-viewer) | ★2,496 · MIT | REFERENCE | Fleet GLB QA/inspection workflow reference (alongside glTF-Transform, Repo 92) |
| 231 | [pmndrs/racing-game](https://github.com/pmndrs/racing-game) | ★2,230 · MIT | REFERENCE | Minimal browser vehicle/camera/HUD loop study; original reimplementation only |
| 232 | [pmndrs/cannon-es](https://github.com/pmndrs/cannon-es) | ★2,101 · MIT | REFERENCE | Maintained raycast-vehicle reference (successor study to cannon.js, Repo 84); Havok stays |
| 233 | [zeux/niagara](https://github.com/zeux/niagara) | ★1,801 · MIT | REFERENCE | Renderer/performance engineering study (Vulkan); patterns only, no code |
| 234 | [BabylonJS/Spector.js](https://github.com/BabylonJS/Spector.js) | ★1,641 · MIT | ROADMAP | WebGL frame capture/draw-call debugging, dev-only; must never ship in production bundle |
| 235 | [KhronosGroup/glTF-Sample-Viewer](https://github.com/KhronosGroup/glTF-Sample-Viewer) | ★1,499 · Apache-2.0 | REFERENCE | PBR material-correctness comparison for fleet/terrain materials |
| 236 | [Mugen87/yuka](https://github.com/Mugen87/yuka) | ★1,476 · MIT | ROADMAP | Game-AI steering/state/goal library candidate for traffic/pedestrian/wildlife if LivingWorld outgrows custom AI; measure bundle first |
| 237 | [KhronosGroup/KTX-Software](https://github.com/KhronosGroup/KTX-Software) | ★1,433 · NOASSERTION | ROADMAP | KTX2 encode tooling paired with Basis (227); GitHub asserts no SPDX — verify license files before adoption |
| 238 | [RigsOfRods/rigs-of-rods](https://github.com/RigsOfRods/rigs-of-rods) | ★1,321 · GPL-3.0 | REFERENCE | Soft-body truck physics/chassis-flex study ONLY; GPL code never enters the game |
| 239 | [vitejs/vite-plugin-react](https://github.com/vitejs/vite-plugin-react) | ★1,196 · MIT | USED | Already in repo: devDependency `@vitejs/plugin-react ^5.0.0` (package.json) |
| 240 | [brianzinn/react-babylonjs](https://github.com/brianzinn/react-babylonjs) | ★890 · none | REJECTED | No license asserted + declarative layer would refactor engine ownership for no player-visible gain |
| 241 | [N8python/n8ao](https://github.com/N8python/n8ao) | ★532 · CC0-1.0 | REFERENCE | Temporal SSAO algorithm study (stability/artist control); three.js-specific, reimplement in Babylon if SSAO2 proves insufficient |
| 242 | [isaac-mason/recast-navigation-js](https://github.com/isaac-mason/recast-navigation-js) | ★458 · MIT | ROADMAP | WASM JS bindings for Recast (217); choose one navmesh route, not both |
| 243 | [BabylonJS/BabylonReactNative](https://github.com/BabylonJS/BabylonReactNative) | ★439 · MIT | REJECTED | React Native target, not browser; duplicates Capacitor roadmap (Repo 63) |
| 244 | [BabylonJS/Extensions](https://github.com/BabylonJS/Extensions) | ★191 · none | REJECTED | No license asserted; unmaintained-extension risk outweighs any single utility |
| 245 | [BabylonJS/Assets](https://github.com/BabylonJS/Assets) | ★165 · CC-BY-4.0 | REFERENCE | Attribution-required sample assets; none copied (original-assets rule), useful only as format examples |
| 246 | [BabylonJS/havok](https://github.com/BabylonJS/havok) | ★39 · none | USED | Already in repo: dependency `@babylonjs/havok ^1.3.14` (package.json), WASM copied by postinstall. CAUTION: GitHub API asserts no license for this repo — verify npm package terms before any redistribution/packaging change |
| 247 | Poly Haven (polyhaven.com, site license) | n/a · CC0 | USED | 2026-12-19 Aryan approved real models/textures: `rock_face`, `gravelly_sand`, `tree_bark_03` (`*_1k.jpg` downscaled 512px) + 2026-12-20 photogrammetry expansion: `brown_mud_02` (`mud_*_512.jpg`), `snow_02` (`snow_*_512.jpg`), `aerial_rocks_02` (`cliff_*_512.jpg`), `forest_leaves_02` (`forest_*_512.jpg`), `weathered_brown_planks` (`timber_*_512.jpg`), `brown_leather` (`leather_*_512.jpg`), `rusty_metal_02` (`steel_*_512.jpg`) — diffuse + OpenGL normal + roughness (512px, < 90 KB each) self-hosted in `public/textures/cc0/` for terrain splat, cliffs, mud, snow, forest floor, bridges/tunnels, and cabin leather/steel. No attribution required; credited here. Site code AGPL not used |
| 248 | ambientCG (ambientcg.com, site license) | n/a · CC0 1.0 | ROADMAP | CC0 PBR ground/rock/asphalt/decals/HDRIs, commercial use, no credit required. Same original-assets gate as 247 |
| 249 | Kenney (kenney.nl, site license) | n/a · CC0 | ROADMAP | CC0 game kits (UI, audio, low-poly props); stylised look may clash with realism target — best fit is UI/interface sounds. Same gate as 247; logo excluded |
| 250 | Quaternius (quaternius.com, per-pack license) | n/a · CC0 (per pack) | REFERENCE | Low-poly character/vehicle packs studied for character proportions/animation; verify each pack's license page before any use, none copied |
| 251 | [KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) | ★73 · NOASSERTION | REFERENCE | Stylised character-pack study; repo asserts no license (site claims CC0) — conflict must be resolved before any use, none copied |
| 252 | [GPUOpen-Effects/FidelityFX-CAS](https://github.com/GPUOpen-Effects/FidelityFX-CAS) | ★234 · MIT | REFERENCE | Contrast-adaptive sharpening after AA/upscale (SnowRunner TAA+CAS lesson); stars/license live-verified 2026-12-19 via gh api. No code copied — Babylon sharpen raised/kept under overload + original frame-gen unsharp |
| 253 | [GPUOpen-Effects/FidelityFX-FSR](https://github.com/GPUOpen-Effects/FidelityFX-FSR) | ★2,208 · MIT | REFERENCE | Edge-preserving upscale study for dynamic resolution; stars/license live-verified 2026-12-19 via gh api. Not integrated (WebGL2 pass cost); sharpness floor preferred over upscale blur |

## Part 4 — Steering / vehicle physics (2026-12-19, Aryan: real-game steering)
Technique studied, reimplemented originally in `src/physics/SteeringPhysics.ts`;
no code copied. Stars/license live-verified 2026-12-19 via gh api.
| # | Repo | Stars · License | Status | Evidence / reason |
| --- | --- | --- | --- | --- |
| 254 | [projectchrono/chrono](https://github.com/projectchrono/chrono) | ★3,231 · BSD-3-Clause | REFERENCE | Pacejka tyre + deformable terrain vehicle module studied for tyre curve/load sensitivity |
| 255 | [VDrift/vdrift](https://github.com/VDrift/vdrift) | ★426 · GPL-3.0 | REFERENCE | Pacejka tyre sim study only; GPL code never enters game |
| 256 | [stuntrally/stuntrally](https://github.com/stuntrally/stuntrally) | ★652 · GPL-3.0 | REFERENCE | VDrift-based handling study only |
| 257 | [SergeyMakeev/ArcadeCarPhysics](https://github.com/SergeyMakeev/ArcadeCarPhysics) | ★463 · MIT | REFERENCE | Arcade raycast-car steering assist patterns |
| 258 | [adrenak/tork](https://github.com/adrenak/tork) | ★445 · MIT | REFERENCE | Unity vehicle physics patterns |
| 259 | [linorobot/linorobot](https://github.com/linorobot/linorobot) | ★1,118 · BSD-2-Clause | REFERENCE | Ackermann kinematics geometry |
| 260 | [MP-AI-20/mechanical-engineering-skills](https://github.com/MP-AI-20/mechanical-engineering-skills) | ★20 · MIT | REFERENCE | tire-mechanics skill: Pacejka, combined slip, pneumatic trail (units cross-checked, not copied verbatim) |
| 261 | [JyNing04/Pacejka-tire-model](https://github.com/JyNing04/Pacejka-tire-model) | ★18 · Apache-2.0 | REFERENCE | Magic-formula coefficient ranges |
| 262 | [TLabAltoh/TLabVehiclePhysics](https://github.com/TLabAltoh/TLabVehiclePhysics) | ★15 · MIT | REFERENCE | Pacejka WheelCollider approach |
