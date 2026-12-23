# Milestone 2B Gameplay Captures

Captured from the rebuilt branch with Playwright Chromium, `1280×720`, WebGL2. The browser reported no page errors during the short truck and bus keyboard audit. These are genuine in-game frames; they are not edited renders. The session showed low frame-rate readings while the capture browser was active, so none of the images certify performance.

## Before

This truck road capture is the gameplay image already present on the latest `main` baseline (`docs/gameplay/cargo-road.jpg`, added in commit `042b353`).

![Before: truck on the narrow route](cargo-road.jpg)

## After

The branch capture set includes uphill truck driving, the truck cockpit, passenger transport, the bus cabin, and a wheel camera view.

| Scene | Capture |
| --- | --- |
| Truck driving uphill | ![Truck driving uphill](milestone-2b-cargo-road.jpg) |
| Truck cockpit | ![Truck cockpit view](milestone-2b-truck-cockpit.jpg) |
| Bus carrying passengers | ![Passenger bus on the mountain route](milestone-2b-passenger-road.jpg) |
| Bus cabin | ![Bus interior with passengers](milestone-2b-passenger-cabin.jpg) |
| Truck wheel camera | ![Truck wheel camera](milestone-2b-truck-wheel.jpg) |

## Scope of evidence

- The existing `node scripts/drive-audit.mjs` exercised keyboard throttle, steering, reverse, bus boarding, and camera changes in short runs. It did not drive the complete 5.1 km route.
- The full desktop Playwright suite passed its two desktop cases on this branch, including recovery, rockfall rerouting, and save/reload after recovery. Those deterministic checks also do not certify a complete route journey.
- The screenshots are functional proof of visible scenes and framing only. Vehicle/terrain assets remain procedural blockouts, and the route still needs full-distance driving and collision certification.

## Driver instruments

Headed Chromium at 960×540, cab view with HUD hidden. Compare the [original truck](cab-before.jpg) on f6d468a with the [revised truck](cab-cargo.jpg), [truck under throttle](cab-moving.jpg) and [coach](cab-passenger.jpg). Holding W moved the speed and RPM needles. Telemetry sampled just after capture read 17.7 km/h and 2352 RPM. These captures show the right-hand driving position. Left-hand visibility, warning lamp activation and wet-weather wipe coverage need separate checks. The dashboard and surroundings remain procedural.

## Inner bank and road wear

Compare [previous terrain](cab-cargo.jpg) and [revised terrain](cab-terrain.jpg) at the cargo start. Inner bank relief fades at the shoulder. Paired wear marks use road centre distance and are static. The heightfield regression samples three shoulder transitions on seg-main-01. The full 5.1 km collision mesh still needs driving verification. Distant rock faces still show vertical stretching.
