# GAME_DESIGN_DOCUMENT.md — DEADLY ROADS: WORLD TRUCK & BUS SIMULATOR

**Genre:** Extreme Off-Road Heavy Truck & Mountain Bus Simulation  
**Target Platforms:** Modern desktop and mobile web browsers (installable PWA where supported; WebGPU with WebGL2 fallback)
**Core Fantasy:** Command multi-tonne commercial trucks and alpine passenger coaches across the world's most treacherous, unguarded mountain corridors—balancing mechanical survival, passenger/cargo nerves, and split-second passing-bay etiquette against sheer 400 m cliff drops.

---

## 1. Pillars of Gameplay

1. **Unforgiving Physical Authenticity:** Narrow `2.8 m`–`4.5 m` shelf roads carved straight into vertical rock with **zero guardrails**. Every kilogram of cargo or passenger load raises your center of gravity (`cgShiftY`, `cgShiftZ`) and shifts braking distances.
2. **Mechanical Empathy & Survival:** Manage 6- or 9-speed range gearboxes, low-range transfer cases, locking differentials, AWD engagement, pneumatic air-brake pressure (`PSI`), brake thermal fade (`> 65%`), exhaust retarders, and 18-component localized wear/crash damage.
3. **A Living, Negotiating Mountain World:** Oncoming trucks, mountain buses, and utility 4x4s share the same single-lane shelf. Neither side teleports—vehicles flash headlights, sound air horns on blind hairpins, pull into passing bays, or reverse back to turnouts and upstream junctions, while landslides force dynamic detours.
4. **Consequence-Driven Recovery:** There is no magic auto-reset. Overturning or plunging off a cliff immobilizes the rig with persistent damage and fuel loss until you pay for an on-road winch or full depot tow.

---

## 2. Milestone 1 Scope vs. Long-Term AAA Vision

To maintain crisp execution discipline, this GDD explicitly distinguishes what is **in scope for Milestone 1 (Himalayan Vertical Slice)** versus **Long-Term AAA Production**.

| Feature Pillar | Milestone 1: Himalayan Vertical Slice | Long-Term AAA Vision (Phases 3–7) |
| --- | --- | --- |
| **World & Regions** | 1 full corridor (`himalaya-zoji-corridor`, `5,147 m` main spine + `1,096 m` `seg-alt-ridge` bypass) from Baltal Valley Depot (`2,840 m`) to Gompa Summit Village (`3,528 m`). | 20,000+ km across Indian & International corridors (Ladakh/Khardung La, Zoji La, Spiti/Kinnaur, Arunachal/Sela Pass, Andes Yungas, Alps Stelvio, Karakoram, Norwegian Fjords, Rocky Mountain logging passes). |
| **Playable Fleet** | 2 original vehicles: `garuda-k650` (6x4 heavy cargo truck) and `himachal-sherpa-420` (4x4 alpine passenger bus), both LHD/RHD convertible. | 25+ heavy trucks, articulated trailers, tippers, tankers, mountain minibuses, sleeper coaches, and heavy rescue recovery cranes. |
| **Missions & Economy** | 3 curated modes (`mission-baltal-supply-run`, `mission-zoji-ridge-express`, `mission-himalayan-free-roam`), S/A/B/C ratings, credits, fuel/repair, 4 performance upgrades + custom paint. | Full trucking & coach company tycoon management (fleet ownership, hired AI drivers, depot contracts, dynamic freight market, multi-leg scheduled bus timetables, loan/insurance risk). |
| **Difficulty Tiers** | Core realistic simulation with `autoShiftAssist`, `steeringSensitivity`, `highContrastHud`, and `reducedCameraShake` accessibility options. | Explicit difficulty tiers: *Expedition* (assists on, lenient recovery), *Veteran* (manual range shifting, strict air/thermal penalties), *Hardcore Ironman* (permadeath career save, zero HUD guides, realistic towing cooldowns). |
| **Weather & Disasters** | 4 presets (`clear`, `fog`, `rain`, `storm`), 24h day-night cycle, 2 deterministic/triggered rockfall zones (`rockfall-bypass-zone`, `rockfall-deadend-zone`), 2 shallow water fords (`0.45–0.49 m`). | Seasonal snow/blizzards, black ice, flash-flooded river crossings, bridge washouts, multi-vehicle avalanche clearings, and road-crew convoy escorts. |
| **AI & Living World** | 6–12 active AI traffic vehicles (`8` default), passing-bay negotiation, rockfall rerouting, village pedestrians, mountain goats/yaks/snow dogs, scripted Co-Driver/Dispatcher radio. | Dense regional traffic cultures, road-crew excavators actively clearing rockfalls, roadside tea-house/checkpoint NPCs, persistent AI driver reputations. |
| **Multiplayer** | Single-player offline-capable PWA. | Co-op convoy hauling, live passing-bay coordination over VoIP/CB radio, synchronous weather/landslide events, and timed leaderboards. |
| **Monetization** | Free Milestone 1 vertical slice (no microtransactions). | Premium base title (PC/Console) + optional regional expedition DLC packs (Andes, Alps, Northeast India) and zero pay-to-win cosmetic livery packs. |

---

## 3. Milestone 1 Corridor Design: Baltal – Zoji Ridge High Pass

Data source: `src/schemas/data/himalayan_route.json`

### Route Nodes
1. **`node-baltal-depot`** (`Baltal Valley Depot`, `2,840 m`, `terminal`) — Starting staging yard, garage, and repair/refuel hub.
2. **`node-junction-east`** (`East Gorge Junction`, `2,948 m`, `junction`) — Fork between the main cliff ledge and the Old Ridge Bypass.
3. **`node-junction-west`** (`West Ridge Rejoin`, `3,062 m`, `junction`) — Rejoin point above the gorge.
4. **`node-mid-shelter`** (`Chorten Tea-House Shelter`, `3,260 m`, `village`) — Mid-pass alpine village, passenger exchange stop, and pedestrian hub.
5. **`node-west-shelf`** (`Zoji West Shelf Turnout`, `3,416 m`, `passing_bay`) — High-altitude turnout before the meltwater ford.
6. **`node-summit-village`** (`Gompa Summit Village`, `3,528 m`, `summit`) — Destination terminal (+688 m total elevation climb).

### Route Segments & Hazards
- **`seg-main-01` (`Lower Gorge Gravel Track`, `1,195 m`, width `3.4–4.2 m`):** Gravel track with a `0.45 m` meltwater stream ford (`sNorm 0.585–0.65`), 2 wall-side passing bays (`bay-m1-a`, `bay-m1-b`), and 2 blind corners.
- **`seg-main-02` (`Sheer Gorge Ledge`, `1,027 m`, width `2.9–3.6 m`):** Tight rock & gravel cliff shelf with `rockfall-bypass-zone` (`sNorm 0.48`, bypassable via `seg-alt-ridge`).
- **`seg-alt-ridge` (`Old Ridge Bypass Track`, `1,096 m`, width `3.1–3.8 m`, `cliffSide: left`):** Alternate high ridge loop used when `seg-main-02` is blocked by rockfall; features a central passing bay (`bay-alt-a`).
- **`seg-main-03` (`Devils Ladder Switchbacks`, `1,192 m`, width `2.8–3.5 m`):** Tight hairpin switchbacks with a `mud` band (`sNorm 0.25–0.68`, base friction `0.45`) and 3 passing bays (`bay-m3-a/b/c`).
- **`seg-main-04` (`Widowmaker Cliff Shelf`, `995 m`, width `2.8–3.2 m`):** Narrowest chokepoint (`2.8 m` minimum) with `rockfall-deadend-zone` (`sNorm 0.52`, `hasAlternateBypass: false`).
- **`seg-main-05` (`Meltwater Ford & Summit Climb`, `739 m`, width `3.0–4.2 m`, `cliffSide: both`):** Exposed knife-edge ridge with a `0.49 m` meltwater ford (`sNorm 0.18–0.28`) climbing to Gompa Summit.

---

## 4. Playable Vehicles (Milestone 1)

Data source: `src/schemas/data/vehicles.json`

### 4.1 Garuda K-650 Expedition 6x4 (`garuda-k650`)
- **Manufacturer:** Himalaya Heavy Motors | **Category:** `truck` (`6x4`) | **Default Hand:** `RHD` (convertible to `LHD`)
- **Powertrain:** 440 HP, 2,150 Nm @ 1,350 RPM (redline 2,400 RPM), 9-speed range gearbox + `2.15×` low-range multiplier + `4.33` final drive + exhaust retarder.
- **Dimensions & Mass:** `7.9 m × 2.5 m × 3.25 m`, wheelbase `4.45 m`, curb weight `9,400 kg`, max payload `12,000 kg`, `360 L` fuel, `120 PSI` air tank.
- **Axles:** 1 steerable front axle (`0.56 m` wheel radius) + twin rear tandem driven dual-tire axles (`z = -1.25 m`, `-2.55 m`).

### 4.2 Himachal Sherpa 420 Alpine Coach (`himachal-sherpa-420`)
- **Manufacturer:** Kailash Coachworks | **Category:** `bus` (`4x4`) | **Default Hand:** `RHD` (convertible to `LHD`)
- **Powertrain:** 320 HP, 1,420 Nm @ 1,450 RPM (redline 2,550 RPM), 6-speed gearbox + `1.95×` low-range multiplier + `4.63` final drive.
- **Dimensions & Mass:** `10.2 m × 2.48 m × 3.2 m`, wheelbase `5.3 m`, curb weight `11,200 kg`, max payload `4,200 kg`, `34` passenger capacity, `290 L` fuel, `115 PSI` air tank.
- **Unique Features:** Short front/rear overhangs for switchbacks, animated pneumatic bi-fold passenger doors (`KeyG`), roof luggage rack load visuals, and full passenger cabin interior.

---

## 5. Missions, Scoring & Garage Economy

### Missions (`src/schemas/data/missions.json`)
1. **`mission-baltal-supply-run` (Cargo):** Haul `7,400 kg` of *Emergency Hydro-Turbine & Medical Crates* (`cargoFragility: 0.65`) in a truck from Baltal Depot to Gompa Summit (`parTimeS: 480 s`, reward `1,800` credits).
2. **`mission-zoji-ridge-express` (Passenger):** Carry `26` commuters in a bus from Baltal Depot via `node-mid-shelter` to Gompa Summit (`parTimeS: 540 s`, reward `2,100` credits) while managing `passengerComfortPct` and `panicLevel` (`calm` / `nervous` / `terrified`).
3. **`mission-himalayan-free-roam` (Free Roam):** Open corridor practice with unrestricted weather/time-of-day controls.

### Mission Rating Formula (`computeMissionRating()` in `src/schemas/mission.ts`)
$$\text{Score} = \text{Quality\%} - 18 \cdot \text{Recoveries} - 4 \cdot \text{Collisions} - 25 \cdot \max\!\left(0, \frac{t_{\text{elapsed}} - t_{\text{par}}}{\max(60, t_{\text{par}})}\right)$$
- **S:** $\ge 88$ | **A:** $\ge 70$ | **B:** $\ge 50$ | **C:** $< 50$

### Economy & Upgrades (`src/schemas/data/economy.json`)
- **Starting Credits:** `2,500`
- **Operating Costs:** Fuel `1.8` credits/L, Repair `12` credits/%, Winch recovery `180` credits, Tow recovery `420` credits, Custom Paint `250` credits.
- **4 Upgrades:**
  - `tires_allterrain` (`850` cr): `+14%` off-road traction.
  - `brakes_ceramic` (`950` cr): `+35%` brake thermal cooling.
  - `suspension_hd` (`1,100` cr): `+18%` spring stiffness, `+3%` traction.
  - `turbo_tune` (`1,350` cr): `+15%` diesel power/torque.

## Mountain expansion acceptance criteria

All earlier requirements remain in scope. The first corridor is fictional. Future routes need verified elevation profiles and labelled reference data before claims of geographic accuracy. Retain the minimum 5 km playable route, 2.8–4.5 m dirt shelves and wider natural passing bays. Model extreme Himalayan passes, gradients, rough gravel, ruts, mud, exposed rock, potholes, blind switchbacks, fords, waterfalls, rivers and deep valleys. No permanent rails, concrete barriers, fences or invisible walls. Player and AI vehicles must be able to fall and tumble. Elevation affects torque, ambient temperature, weather and visibility.

Each passenger needs a destination, ticket, occupied seat, luggage, mass and moment. Model animated boarding, travel and alighting through working doors, interior cameras, conversations, delays, weather stress, braking, unsafe maneuvers, non-graphic injury, evacuation and onward transport. Preserve manifests and consequences through saves.

Persist landslides, rockfalls, avalanches, fallen trees, flash floods, erosion, collapsed roads, broken bridges, snow accumulation and crashes. Detect, close, dispatch and travel to the site, physically clear material, rebuild terrain and colliders, inspect and reopen. Restart traffic only after the route is safe. On extreme routes restore unpaved surfaces and leave edges open. Use simulation time and actual travel distance. Allow queues, backing into bays and connected bypasses only. Never move traffic through a closure.

Staff construction depots with workers and an autonomous maintenance department. Model backhoes, excavators, bulldozers, wheel loaders, mobile cranes, dump trucks, graders and snowplows with physical implements, material capacity and work rates. Dispatch police, ambulances, rescue teams, mechanics, supply vehicles and recovery trucks for player and AI crashes, breakdowns and disasters. Include rescue missions, winch cables, crane lifts, towing, replacement transport, persistent damage and insurance. Never automatically reset wrecks.

Connect inhabited villages, markets, bus stops, workshops, fuel stations, hospitals, forests, depots, wildlife, shepherds and pedestrians to demand, weather, traffic and logistics. Continue the world independently of player proximity. Use simulation LOD, instancing, animation budgets and asynchronous streaming. The desktop target remains 60 FPS. Verify with hardware traces, full keyboard journeys, save/reload during each incident phase and independent review.
