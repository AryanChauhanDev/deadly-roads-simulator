# Changelog

## Unreleased: Phase 2, Himalayan route (in progress)
- Vehicle bodies now pitch and lean with the road and suspension.
- Vehicles are no longer thrown or rolled when the world re-centres every 500 m.
- Both Himalayan forks rebuilt so a full-size bus can take either road. Older saves resume at the same place along the new road.
- Automatic gearbox drops to a low gear after a stop on a climb.
- Fixed a 100 m ground jump beside forks.

## Unreleased: Phase 1 correction pass (pending owner review)
- Phone driving view cleared: no rotate banner, controls moved off the truck and road.
- Garage rebuilt as Vehicles, Inspect, Customise, Upgrades and Condition, with view buttons and drag to turn.
- Settings split into seven categories; menu music volume added and master volume now applies to it.
- Studio card, Exit game, and Recovery & Rescue from the pause menu.
- Over-cliff warning is shown once, with the Rescue button clear of the text.
- Dev toolchain uses patched glob and parse5.

## Unreleased: UI milestone, second pass (pending owner review)
- New Game / Load Game in four save slots; existing save stays in slot 1.
- Startup intro, loading scene, full-screen garage, world map and settings, portrait and landscape fixes.
- Gamepad control of the functions menu; fixed menus skipping two items per D-pad press.
- Leak check on commit and in CI.
- Warnings moved from the middle of the screen to a small stack under the mission card: four levels, duplicates
  merged, passing messages expire; size, opacity, filter and vibration settings. Renderer readouts need `?dev`.

## Unreleased · `feat/region-decision-and-vehicle-condition`

- New driving cluster: speed and RPM dials, warning lamps and gauge bars; lamps on the touch layout too. Developer readouts appear only in developer mode, and the FPS readout is off by default.
- Tractor trailers are larger and swing on their hitch, following the path you drive.
- Buses and trucks ride at the right height, sleeper berths no longer poke through windows, and wheel rotation is visible.
- All 150 trucks, buses and tractors rebuilt: wheel arches, tyres that clear the body, leaning windscreens, see-through glass with a driver, smooth paint.
- Frame rate: loading stalls no longer strip graphics effects, resolution shrinks first, and frame generation is used only when nothing else is left.
- Removed automatic travel to the next map. The player now chooses to continue, stay, view the destination or open the map, and travel happens only after confirmation and a successful save.
- A new region starts at its depot. If a region cannot load, the start screen offers a way back.
- Added tyre pressure, temperature, wear, punctures and blowouts, engine coolant temperature and overheating, and their gauges.
- Added a Vehicle Simulation setting. Standard keeps crash damage visual; Realistic lets damage change the driving.
- Vehicles stand on the parking brake after a spawn, tow or winch recovery.
- Winch pull now depends on vehicle mass.
- Damaged saves are kept and the last good backup is restored. Saves from a newer version are left alone, and failed saves are reported.
- Orbit camera (key 4): drag all the way round, look from wheel level to top-down, scroll to zoom; turns by itself while parked (off with reduced camera shake).
- Fleet trucks and buses no longer show flat mud panels around the wheels.
- Reduced camera shake now works, garage repair totals match the charge, and the garage fits narrow windows.

## 0.1.1-preview.1 · Unreleased

- Aligned fixed-step impulses and tire travel, integrated independent wheel speeds, and corrected cliff contact and origin shifts.
- Refined the shared terrain mesh and turnout widths, corrected surface normal maps and raised the chase cameras.
- Added door-controlled ticketing, luggage, seat moments, passenger and wheel cameras, evacuation and response dispatch.
- Added persistent rockfall work orders with crane movement, collision-body clearance, inspection and reopening.
- Deferred terrain builds while driving and added elevation effects, browser audits, Havok tests and continuous integration.

## 0.1.0 · Inherited baseline

The original simulator introduced the web client, procedural vehicles, AI, mountain corridor and local persistence. Commit 8969673 selected WebGL2 by default.
