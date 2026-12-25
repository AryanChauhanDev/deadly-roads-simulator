# Map quality audit

Generated 2026-12-25 from the game's own map data.

## Variety (100 maps)

- Road shapes: no pair at 0.9 similarity or above, 2 maps at 0.75 or above, 11 at 0.6 or above.
- Only 6 road archetypes, 6 vegetation kinds, 12 surface combinations and 12 base templates are behind them.
- Route length 5.1 to 12.1 km.
- Verdict: shapes differ; identity (geology, architecture, vegetation, water, sound, landmarks) largely does not. Section 61 §18 is **not met**.

## Road fit (kinematic, centreline)

- K-650: turning radius 6.2 m; maps with a bend tighter than that 8/100; maps where centreline swept path exceeds road width 7; tightest bend 3.3 m; worst margin -2.36 m; himalayan-pass min radius 3.3 m, min margin -1.55 m
- Trishul 217: turning radius 10.8 m; maps with a bend tighter than that 19/100; maps where centreline swept path exceeds road width 27; tightest bend 3.3 m; worst margin -5.38 m; himalayan-pass min radius 3.3 m, min margin -4.51 m

Method: width needed = body width + off-tracking `r - sqrt(r^2 - L^2)` on the centreline radius measured over 8 m.
A driver can take a wider line or shunt, so this flags bends to drive-test; it does not prove they are impassable.
Body overhang and mirrors are not included, so real clearance is smaller.

## Not audited

Render/collision consistency, gradients against vehicle pull-away, passing bay placement, visual quality per map.
