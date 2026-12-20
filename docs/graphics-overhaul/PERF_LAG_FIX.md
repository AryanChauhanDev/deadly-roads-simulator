# PERF LAG FIX — 2026-12-19 (Aryan: laggy on every setting)

## Root causes found
1. **CPU: visual/AI/weather/audio ran at 120 Hz** with physics substeps.
   Now 60 Hz (physics stays 120 Hz deterministic).
2. **Draw calls ~833-977**: LOD1 vista chunks built full vegetation/detail;
   vista radius 1300 m / 56 chunks. Now LOD1+ bare terrain, vista 700 m,
   32 chunks, draws **570-578** (SwiftShader QA, chase).
3. **Default High on integrated GPU**: SSAO prepass + 2048 CSM + DPR 1.5.
   First run now auto-detects (Apple/Intel/Safari → Medium); High budget cut
   (1024 shadow, DPR 1.25, veg 0.65, casters 160); Medium DPR 1.0.
4. **Governor too slow**: EMA 0.05, warmup 10, cooldown 0.35 s, max scale 2.0.
   Now EMA 0.14, warmup 3, cooldown 0.12 s, bigger steps, scale to 2.5
   (~0.4-0.5x resolution floor) + **adaptive post ladder**: sustained
   overload steps SSR→SSAO→bloom/sharpen+casters→mirrors off every 1.2 s,
   headroom steps back after 10 s. Persisted Cinematic rescues in seconds.
5. HUD emit 12.5→8 Hz; shadow registry scan 2→1 Hz; particles/birds cut.
6. Frame-gen: engages only driving; governor judges rendered interval.

## AI weight (Aryan)
AI mass bus 10500→1200, truck 8500→900, tractor 4200→500, car 1900→300 kg.
Push factor up, low-speed tap (>3 m/s delta-v at 1.5 m/s closing) easily
shoves AI back/side/off cliff; player speed loss small. Tested.

## QA (SwiftShader CPU raster ≠ Mac GPU, no Mac 60 claim)
- Before: draws 977 (Medium), 56 chunks. After: Low 570 / Medium 575 /
  Cinematic 578 draws, 32 chunks, 217,813 verts, zero console errors.
- Screenshot: screenshots/perf-lag-fix-driving.png (look preserved).
- Tests: full unit suite rerun (see commit), build pass, E2E not run.

## Mac test for Aryan
1. Open https://aryanchauhandev.github.io/deadly-roads-simulator/ Cmd+Shift+R
2. FIRST default settings (don't change): drive 2 min, HUD FPS batao.
3. Then Quality=Cinematic + Frame Generation=Auto, 2 min, presented+rendered FPS.
Agar phir bhi 60 nahi, HUD number + preset batao — agla round usi par hoga.
