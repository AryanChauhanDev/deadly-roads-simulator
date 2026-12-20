# AAA Component Matrix — DEADLY ROADS vs Top PS5/PC Games

Studied component-by-component (2026-12-18): SnowRunner (primary reference),
Forza Horizon 5, Gran Turismo 7, Euro Truck Simulator 2 / American Truck
Simulator, Microsoft Flight Simulator (atmosphere), Red Dead Redemption 2
(world detail), Cyberpunk 2077 (UI), GTA V (open-world systems).
Original implementation only — components studied, never proprietary assets,
UI art, names or interfaces copied.

Action key: **Have** = already in game · **Now** = implemented Milestone 3 ·
**Roadmap** = tracked in docs/ROADMAP.md with reason.

| Component | Reference games | DEADLY ROADS state | Action |
| --- | --- | --- | --- |
| Rendering: PBR, IBL, ACES, CSM shadows | FH5, GT7, SnowRunner | M1/M2: ACES, sky IBL, CSM, presets | Have |
| Ambient occlusion / reflections | FH5 (RTGI/RTAO), GT7 | SSAO2 High+, SSR Cinematic | Have |
| Quality vs Performance modes | FH5, GT7 (PS5 modes) | Low–Cinematic presets + dynamic resolution | Have |
| Terrain deformation (mud/snow) | SnowRunner | Tyre-track decals + slip/wetness (M3); height deformation not yet | Now (tracks) / Roadmap (deformation) |
| Dense vegetation + wind | RDR2, FH5, MSFS | Clustered pines/shrubs/tufts; M3 close-up tiers + wind sway shader | Now |
| Distant atmosphere / haze / ridges | MSFS, RDR2 | Fog + haze; M3 snow-ridge haze rings, golden hour, cloud-shadow fake | Now |
| Settlements / roadside life | RDR2, GTA V, ETS2 | M3 stone houses, tea stall, chorten, prayer wheels, debris/closure signs | Now |
| Vehicle fleet breadth | SnowRunner 40+, FH5/GT7 hundreds, ETS2 licensed | M3: 150 original GLB (50 truck/50 bus/50 tractor), all distinct | Now |
| Garage / showroom + spec sheets | FH5 Forzavista, GT7, SnowRunner garage | M3/M9 split-rail 3D Showroom (`44.5%` / `570px` open center live turntable at `1280×720`), tabs/search/sort/specs/paint/upgrades | Have / M9 |
| Customization with real visual change | SnowRunner addons, ETS2 tuning, FH5 | Paint/accent/upgrades pre-existing; fleet paint via catalog | Have / Now |
| Contracts / tasks / contests | SnowRunner, ETS2 jobs | Missions pre-existing; M3 contracts board polish | Now |
| Progression XP / levels / unlocks | SnowRunner rank, ETS2 skills, FH5 accolades | Economy/save pre-existing; M3 XP/level from real stats | Now |
| World map / navigation / minimap | SnowRunner watchtowers, ETS2 GPS, GTA V minimap | M3 minimap + M13 interactive `WorldMapModal` (real road graph, elevation profile, passing bays, rockfall status, pan/zoom & custom waypoints) | Have / M13 |
| HUD real telemetry | ETS2 route advisor, GT7 | Real-telemetry HUD M1/M3/M9: §25.2 palette, minimal/standard/detailed profiles, km/h & mph, capability-gated pills, upper-center warnings | Have / M9 |
| Cameras: chase/cab/cinematic | All | Cinematic chase+cab M2; M3 photo camera | Now |
| Photo mode | FH5, GT7, RDR2 | M3: pause, orbit/zoom/FOV, hide HUD, capture download; vista points | Now |
| Replay system | GT7, FH5 | Not present; needs input/state recording architecture | Roadmap |
| Weather / day-night dynamic | ETS2, MSFS, RDR2 | Day-night, rain, fog, wetness, M3 wind coupling + M11 camera-anchored `SnowfallSystem`, cliffside waterfalls & mud/snow-rut zones | Have / M11 |
| Dynamic events (landslide/closure) | SnowRunner road repair, GTA V events | Rockfalls pre-existing; M3 debris/closure signage + dust bursts | Now |
| AI traffic / pedestrians / wildlife | GTA V, RDR2, ETS2 | Living-world AI; M4a traffic negotiation + M10/M12 bounded `AiCliffTumble` physics & pooled `AiGlbAdapter` fleet GLB meshes | Have / M12 |
| Physics feel: AWD/diff-lock/low range/winch | SnowRunner | Pre-existing heavy-vehicle physics (Codex branch) | Have |
| Damage / repair / recovery economy | SnowRunner hard mode, ETS2 | Damage components, repair/refuel/recovery pre-existing | Have |
| Fuel / fatigue / rest | ETS2 | Fuel + air brakes have; fatigue/rest not modeled | Roadmap |
| Controller support + prompts | FH5, GT7, SnowRunner | M3 Gamepad API + prompts (check existing input first) | Now |
| Accessibility (colorblind, contrast, HUD scale, reduced motion) | FH5 accessibility suite | M3/M9/M13 colorblind-safe, high contrast, reduced motion, `100/125/150%` UI scale (verified at `150%` in Hindi `हिन्दी` with `0 px` overflow), `TouchLayoutEditorModal`, English/Hindi i18n | Have / M13 |
| Settings depth (graphics/audio/controls) | FH5, ETS2 | Tabbed Settings M9: Graphics/HUD, live Keyboard Remapper w/ conflict swap, Touch Ergonomics (wheel/buttons/slider/left-handed/scale/opacity), Brake Priority, World/Audio, Accessibility | Have / M9 |
| Loading with real progress | GT7, FH5 | Loading screen; real progress where measurable | Have / Now |
| Save system / profiles | All | IndexedDB save pre-existing, fleet selection persists | Have |
| Audio: engine/weather/UI layers | ETS2, FH5, RDR2 ambience | Procedural engine/weather audio + M13 procedural Web Audio `UiAudioSystem` (`click`/`confirm`/`back`/`focus`) | Have / M13 |
| Multiplayer / co-op | SnowRunner 4P co-op, GTA Online | Not feasible in current browser scope | Roadmap |
| Mod support | SnowRunner/ETS2 mods | Fleet generator + Blender rebuild = creator pipeline seed | Now (pipeline) / Roadmap (mod loader) |
| Tutorials / onboarding | SnowRunner tutorial contracts | M13 4-step `TutorialModal` (Quick-Start Survival Guide) with live keybindings & English/Hindi language toggle | Have / M13 |
| Achievements / accolades | FH5 accolades, GT7 | XP/stats seed M3; full accolade system pending | Roadmap |

Sources consulted 2026-12-18: SnowRunner beginners/contracts guides
(snowrunnerwiki.com), PlayStation FH5 page + Forza accessibility support,
ETS2 feature overviews. Reference facts only; all implementation original.
