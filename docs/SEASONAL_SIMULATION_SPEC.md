# Seasonal simulation (specification)

2026-12-25. **Specification only.** Today a map has one fixed season (spring, summer, monsoon, autumn, winter) that affects its look and precipitation choice.

## Target

Season is a per-region calendar, not one global set. Himalayan showcase: pre-monsoon, monsoon, post-monsoon, winter. Tropical maps: wet and dry.

| Driver | Effect |
| --- | --- |
| Snow cover and melt | snowline height, shelf grip, closed sections |
| Rainfall | mud depth, ford depth, slide risk |
| Temperature | ice on shaded bends, engine and brake temperature |
| Daylight and fog | visibility and lights |
| Vegetation and farming | foliage colour, fields, roadside traffic |

A closed road must always leave an alternative or be announced before the job is taken. Save the season and its day index; old saves get the map's current fixed season.
