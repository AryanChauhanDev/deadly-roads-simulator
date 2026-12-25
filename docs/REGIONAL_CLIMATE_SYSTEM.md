# Regional climate system (specification)

2026-12-25. **Specification only.** Today: four weather presets (clear, fog, rain, storm) with rain intensity, fog, visibility, friction multiplier, crosswind and light; precipitation none, rain, snow or dust.

## Target

A region has a climate profile: for each season, weighted weather states, temperature range with altitude lapse, wind, and daylight hours. Values come from `REAL_WORLD_GEOGRAPHY_RESEARCH.md` or are marked as design choices.

States to add, in order of showcase need: snowfall, blizzard, mountain fog, monsoon rain, thunderstorm, freezing rain, hail; later dust, sandstorm, heat, coastal storm.

Each state must drive: visibility, grip and braking, surface resistance, temperature, traffic, mission difficulty. Particles alone do not count.

Weather changes are seeded and versioned, so a reload gives the same sky. Existing preset IDs stay.
