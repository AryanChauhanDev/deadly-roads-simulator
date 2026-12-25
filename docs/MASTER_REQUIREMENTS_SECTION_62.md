# Master requirements — Section 62 (verbatim, permanent)

Received 2026-12-25. Includes the approved execution order. Do not edit; track status in IMPLEMENTATION_CHECKLIST.md.

```text
DEADLY ROADS — SECTION 62
AAA VEHICLE CUSTOMIZATION, MECHANICAL UPGRADES AND GARAGE WORKSHOP
All previous Sections 1–61 and additional requirements remain mandatory.
Extend the existing indoor garage into a professional, fully functional vehicle customization, tuning, upgrade, repair and maintenance workshop.
Preserve existing garage architecture, UI improvements, vehicle IDs, 152-vehicle fleet, saves, economy, missions and physics systems.
1. Research Before Implementation
Research garage customization and mechanical upgrade systems from:

* SnowRunner
* MudRunner
* Expeditions: A MudRunner Game
* RoadCraft
* Euro Truck Simulator 2
* American Truck Simulator
* BeamNG.drive
* Offroad Outlaws
* Off The Road
* Universal Truck Simulator
* Grand Truck Simulator 2
* Truckers of Europe 3
* World Truck Driving Simulator
* World Bus Driving Simulator
* Bus Simulator Indonesia
* Bus Simulator: Ultimate
* Truck Simulator: Ultimate
* Forza Horizon 5
* Gran Turismo 7
* Other relevant PC, PS5, Xbox, Android and iOS titles.

Verify actual features, platform availability and source URLs.
Research mechanical simulation, visual customization, part compatibility, garage presentation and mobile usability.
Do not copy proprietary assets or interfaces.
2. Upgrade Architecture
Create a data-driven, extensible vehicle upgrade system supporting at least 150 meaningful compatible upgrade variants across the complete catalogue.
Target approximately 200 variants where quality, compatibility and implementation resources permit.
Do not manufacture catalogue size through duplicate or meaningless options.
Every upgrade must define:

* Unique ID.
* Category.
* Compatible vehicle IDs and classes.
* Required mounting points.
* Price.
* Unlock requirements.
* Mass.
* Dimensions.
* Mechanical effects.
* Visual asset references where applicable.
* Dependencies.
* Incompatible parts.
* Durability.
* Maintenance requirements.
* Installation state.
* Removal and replacement rules.

Support trucks, passenger buses, tractors and trailers.
3. Engine and Powertrain
Implement appropriate upgrade variants for:

* Engines.
* Turbochargers.
* Air intake systems.
* Exhaust systems.
* Radiators.
* Cooling fans.
* Oil cooling.
* Engine control configurations.
* Gearboxes.
* Automatic and manual transmissions.
* Low-range transfer cases.
* Clutches.
* Differential ratios.
* Differential locks.
* AWD and selectable 4WD.
* Driven axle configurations.
* Retarders.
* Engine braking.

Connect applicable upgrades to actual vehicle simulation.
Changes must affect real torque curves, gear ratios, RPM, fuel consumption, thermal behaviour, traction and vehicle performance.
Do not merely modify displayed horsepower values.
4. Suspension, Axles and Steering
Support compatible variants of:

* Standard suspension.
* Raised suspension.
* Heavy-duty suspension.
* Off-road suspension.
* Air suspension.
* Leaf springs.
* Coil springs.
* Shock absorbers.
* Adjustable dampers.
* Anti-roll bars.
* Axles.
* Steering components.

Apply realistic effects to:

* Ride height.
* Ground clearance.
* Suspension travel.
* Spring stiffness.
* Damping.
* Axle load.
* Centre of gravity.
* Body roll.
* Steering behaviour.
* Vehicle stability.
* Rollover risk.

Visible suspension changes must be reflected in the vehicle model.
5. Tyres and Wheels
Implement compatible tyre categories:

* Highway.
* All-terrain.
* Off-road.
* Mud-terrain.
* Extreme mud.
* Snow.
* Ice.
* Sand.
* Heavy cargo.
* Reinforced commercial tyres.

Support appropriate wheel sizes, rim designs, dual tyres, tyre chains and spare wheels.
Integrate tyre dimensions, rolling radius, friction, rolling resistance, wear, temperature, pressure and load limits.
Tyre upgrades must change the actual 3D tyre model or applicable material.
Maintain correct wheel rotation, steering, suspension movement and collision geometry.
Prevent unrealistic wheel clipping.
6. Braking and Safety
Support:

* Standard brakes.
* Heavy-duty brakes.
* Improved brake cooling.
* Retarders.
* Engine braking.
* Parking brake configurations.
* ABS where supported.
* Traction control where supported.
* Stability assistance where appropriate.
* Emergency equipment.

Connect supported upgrades to actual simulation behaviour.
Preserve realistic vehicle limitations.
7. Exterior Customization
Support compatible visible accessories:

* Front bumpers.
* Rear bumpers.
* Bull bars.
* Grille guards.
* Skid plates.
* Side protection.
* Mudguards.
* Fender extensions.
* Mirrors.
* Roof racks.
* Roof spoilers.
* Sun visors.
* Snorkels.
* Exhaust stacks.
* Air horns.
* Spare wheel carriers.
* Toolboxes.
* Fuel canisters.
* Side steps.
* Storage boxes.
* Chassis protection.
* Cabin protection.

Every installed external component must appear on the actual vehicle in the garage and gameplay.
8. Lighting and Electrical Systems
Support:

* Headlights.
* Fog lights.
* Auxiliary driving lights.
* Roof-mounted lights.
* Work lights.
* Reverse lights.
* Side marker lights.
* Interior lighting.
* Dashboard illumination.
* Warning beacons.
* Compatible batteries.
* Alternators.

Installed lighting equipment must appear on the vehicle and function when activated.
Connect electrical loads where supported.
Use scalable lighting techniques appropriate for browser and mobile hardware.
9. Recovery Equipment
Support:

* Standard winches.
* Heavy-duty winches.
* Extended cable winches.
* Compatible front and rear winch mounts.
* Recovery hooks.
* Tow bars.
* Recovery equipment storage.
* Traction boards.
* Spare tyres.
* Repair kits.
* Fuel storage.

Winch upgrades must affect applicable physical recovery capabilities.
Do not substitute teleportation for physical winching.
Where advanced recovery is not implemented, preserve the requirement and mark the affected upgrade unavailable.
10. Truck Frame Add-Ons
Develop compatible functional attachments:

* Flatbed.
* Sideboard bed.
* Enclosed cargo body.
* Fuel tanker.
* Water tanker.
* Service body.
* Repair body.
* Loading crane.
* Logging attachment.
* Heavy cargo platform.
* Recovery body.
* Trailer coupling.
* Fifth-wheel coupling.
* Additional storage.
* Specialized transport bodies.

Attachments must affect vehicle geometry, weight, load distribution, cargo compatibility and mission availability.
Do not display non-functional attachments as completed gameplay systems.
11. Passenger Bus Customization
Create bus-specific upgrade categories:

* Standard seating.
* Reclining seating.
* Luxury seating.
* Sleeper configurations.
* Compatible passenger capacity changes.
* Interior upholstery.
* Curtains.
* Flooring.
* Cabin lighting.
* Reading lights.
* Air conditioning.
* Heating.
* Luggage compartments.
* Destination displays.
* Passenger information systems.
* Compatible door systems.
* Emergency equipment.
* Mirrors.
* Horns.
* Exterior liveries.
* Comfort-oriented suspension.
* Heavy-duty braking.
* Retarders.

Apply appropriate effects to passenger capacity, vehicle mass, comfort, fuel consumption, electrical load and mission compatibility.
Passenger boarding must respect the installed seating configuration.
Visible interior modifications must appear in the actual bus model.
12. Interior and Cockpit Customization
Support appropriate options for:

* Steering wheels.
* Driver seats.
* Dashboard materials.
* Instrument clusters.
* Cabin trim.
* Interior lighting.
* GPS mounts.
* Storage compartments.
* Upholstery.
* Curtains.
* Floor materials.
* Gear selectors.

Preserve functional gauges, steering animations, mirrors and camera visibility.
Avoid accessories obstructing essential driver visibility.
13. Paint and Liveries
Support:

* Solid paint.
* Metallic paint.
* Matte paint.
* Two-tone paint.
* Original regional liveries.
* Original fleet branding.
* Decals.
* Rim colours.
* Interior colour combinations.
* Compatible material finishes.

Preserve realistic PBR paint, roughness, clearcoat, dirt, wetness and damage responses.
Use original artwork and appropriately licensed assets.
14. Actual 3D Component Integration
This requirement is mandatory.
Every applicable visible upgrade must modify the actual vehicle representation.
Implement reusable attachment sockets, mounting transforms, component meshes and material overrides.
Validate:

* Correct mounting positions.
* Scale.
* Rotation.
* Vehicle-specific fitment.
* Collision clearance.
* Suspension movement.
* Wheel movement.
* Door movement.
* Camera visibility.
* Lighting alignment.
* Damage compatibility.

Prevent floating components, mesh clipping, duplicated parts and disconnected animations.
Installed parts must remain visible in chase view, cockpit view where appropriate, photo mode and garage inspection.
Internal mechanical components do not need unrealistic external visibility. Provide appropriate inspection or component previews where practical.
15. Real-Time Upgrade Preview
Before purchase, allow the player to:

* Preview compatible components on the actual 3D vehicle.
* Rotate and zoom the camera.
* Inspect front, rear, sides, wheels and interior.
* Compare current and proposed configurations.
* Preview lights.
* Preview suspension height.
* Preview tyres and wheels.
* Preview paint and liveries.
* Review compatibility.
* Review purchase cost.
* Review measurable performance changes.

Preview mode must not permanently modify the vehicle, consume currency or alter saves.
Support cancel and reset.
16. Professional Upgrade Interface
Preserve the existing indoor garage.
Expand the current Upgrades, Customise, Inspect and Condition sections.
Provide:

* Categorised upgrade navigation.
* Real component thumbnails.
* Live 3D vehicle preview.
* Installed-part indicators.
* Compatible-part filters.
* Search.
* Sorting.
* Price display.
* Unlock requirements.
* Performance comparison.
* Installation confirmation.
* Removal and replacement.
* Original configuration restoration.
* Saved vehicle presets.
* Contextual camera controls.
* Responsive desktop and mobile layouts.
* Keyboard and controller navigation.

Do not use fake buttons or fabricated performance indicators.
17. Mechanical Performance Comparison
Display values derived from the actual vehicle configuration.
Where measurable, show:

* Horsepower.
* Torque.
* Vehicle mass.
* Payload capacity.
* Passenger capacity.
* Ground clearance.
* Fuel capacity.
* Fuel consumption.
* Braking performance.
* Traction.
* Suspension travel.
* Cooling capacity.
* Turning radius.
* Recovery capability.
* Stability.

Distinguish measured values, engineering estimates and qualitative ratings.
Do not display fabricated percentages.
Explain relevant tradeoffs.
For example, raised suspension may improve ground clearance while increasing rollover risk.
18. Upgrade Economy and Progression
Integrate with the existing economy.
Support:

* Purchase.
* Installation.
* Removal.
* Replacement.
* Owned-part inventory.
* Compatible part reuse.
* Resale where appropriate.
* Unlock progression.
* Mission rewards.
* Workshop labour costs where appropriate.
* Repair costs.
* Maintenance costs.

Prevent duplicate purchases, negative balances, accidental currency loss and save corruption.
Use transactional installation and purchase operations.
19. Repair and Maintenance Workshop
Extend vehicle condition systems to include supported:

* Engine condition.
* Transmission condition.
* Suspension damage.
* Tyre wear.
* Tyre pressure.
* Punctures.
* Brake wear.
* Cooling system condition.
* Battery condition.
* Body damage.
* Lighting damage.
* Oil and fluid condition.
* Component replacement.

Connect maintenance actions to actual supported simulation state.
Do not mark unsupported damage systems complete.
20. Vehicle Compatibility System
Not every upgrade must fit every vehicle.
Validate compatibility using:

* Vehicle class.
* Chassis dimensions.
* Axle configuration.
* Wheelbase.
* Wheel size.
* Engine bay.
* Mounting points.
* Load limits.
* Electrical capacity.
* Transmission compatibility.
* Suspension geometry.
* Body configuration.
* Passenger capacity constraints.

Display incompatible parts with a clear explanation.
Prevent unsafe or physically invalid configurations.
21. Save and Persistence
Persist:

* Installed components.
* Purchased inventory.
* Vehicle configurations.
* Paint and liveries.
* Mechanical tuning.
* Component condition.
* Maintenance history.
* Upgrade presets.

Maintain backwards compatibility with existing saves.
Provide versioned migrations, corruption handling and rollback.
Verify persistence after browser refresh, game restart, region travel and vehicle switching.
22. Physics and Map Integration
Ensure upgrades affect applicable driving behaviour on:

* Mud.
* Gravel.
* Rock.
* Asphalt.
* Snow.
* Ice.
* Sand.
* Water crossings.
* Steep climbs.
* Downhill routes.
* Hairpins.
* Narrow cliff roads.

Coordinate with Section 61 terrain development and the future advanced vehicle physics milestone.
Do not introduce disconnected duplicate physics systems.
23. Initial Hero Vehicle Validation
Start with:

* Garuda K-650 hero truck.
* Trishul 217 Alpine Coach hero bus.

Implement representative mechanical and visible upgrade combinations.
Verify actual visual appearance, compatibility, purchase flow, save persistence and driving behaviour.
Establish reusable standards before expanding across the complete 152-vehicle fleet.
Do not regenerate or replace the entire fleet prematurely.
24. Performance Requirements
Use:

* Shared component meshes.
* Reusable materials.
* Lazy loading.
* Compressed textures.
* Appropriate LOD.
* Efficient attachment rendering.
* Resource disposal.
* Thumbnail caching.
* Scalable lighting.
* Mobile graphics profiles.

Measure actual rendered FPS, draw calls, memory consumption, loading time and frame-time behaviour.
Preserve sustainable performance during garage inspection and driving.
25. Testing and Evidence
Add meaningful tests covering:

* Upgrade compatibility.
* Mechanical stat calculations.
* Purchase transactions.
* Inventory.
* Installation.
* Removal.
* Preview cancellation.
* Save persistence.
* Save migration.
* Invalid configurations.
* Vehicle geometry.
* Attachment positioning.
* Wheel movement.
* Functional lights.
* Cargo compatibility.
* Passenger capacity.
* Physics integration.
* Desktop and mobile interfaces.
* Performance regressions.

Provide before-and-after screenshots and actual gameplay recordings.
Demonstrate that installed upgrades appear on the vehicle during driving.
Demonstrate measurable mechanical effects through controlled tests.
Do not claim verification based only on garage screenshots.
26. Development Scheduling
Preserve the approved development order.
Register this complete garage upgrade system in the persistent implementation checklist immediately.
Do not indefinitely delay Phase 2 environmental development.
Schedule foundational upgrade architecture, professional component modelling and advanced mechanical integration according to their dependencies.
Implement the complete system across the vehicle modelling and vehicle physics milestones.
Do not silently defer or remove any requirement.
27. Intelligent Model Routing
Use:

* Sonnet Low for documentation, Git and simple catalogue corrections.
* Sonnet Medium for data schemas, routine UI, inventory and tests.
* Sonnet High for compatibility systems, attachment integration and complex interfaces.
* Opus High for vehicle architecture, advanced component geometry and mechanical simulation.
* Opus Max only for unresolved difficult physics or rendering problems.

Keep Dynamic Workflows and Ultracode OFF unless explicitly authorised.
28. Documentation and Git
Create or update:

* VEHICLE_UPGRADE_RESEARCH.md
* VEHICLE_UPGRADE_MASTER_CATALOGUE.md
* VEHICLE_COMPATIBILITY_MATRIX.md
* VEHICLE_ATTACHMENT_SPEC.md
* VEHICLE_TUNING_SPEC.md
* GARAGE_UPGRADE_ARCHITECTURE.md
* VEHICLE_MAINTENANCE_SPEC.md
* IMPLEMENTATION_CHECKLIST.md
* FEATURE_TRACEABILITY_MATRIX.md
* BUG_TRACKER.md
* PRODUCTION_ROADMAP.md

Preserve all previous work and historical documentation.
Commit meaningful verified changes.
Push to the authorised development branch.
Never merge main without approval.
29. Final Acceptance
An upgrade is complete only when its applicable requirements are satisfied:

* Compatible with the selected vehicle.
* Purchasable and installable.
* Correctly saved.
* Visually represented where appropriate.
* Mechanically functional where appropriate.
* Properly removable or replaceable.
* Verified in actual gameplay.
* Tested for regressions.
* Supported by evidence.

Do not declare the complete upgrade system finished until all mandatory requirements are implemented, verified and accepted by the project owner.
30. Advanced Workshop, Mechanical Tuning and Testing
Extend the complete Section 62 garage system with the following mandatory requirements:
Chassis and Configuration

* Compatible 4x2, 4x4, 6x2, 6x4, 6x6, 8x4 and 8x8 configurations.
* Compatible wheelbase variants.
* Axle configuration changes.
* Adjustable fifth-wheel position where supported.
* Trailer customization.
* Chassis reinforcement.
* Accurate mass distribution and axle loads.

Advanced Mechanical Tuning

* Adjustable gear ratios.
* Final drive ratios.
* Tyre pressure adjustment.
* Suspension stiffness.
* Damper compression and rebound.
* Ride height adjustment.
* Brake bias where mechanically appropriate.
* Differential configuration.
* Engine cooling configurations.
* Engine and exhaust audio variations.

Apply realistic component-specific limits and compatibility rules.
Mechanical Inspection

* Functional bonnet and engine inspection.
* Underbody and chassis inspection.
* Wheel and suspension inspection.
* Brake inspection.
* Component condition inspection.
* Diagnostic fault codes.
* Odometer and service intervals.
* Maintenance history.

Dedicated Vehicle Testing Facility
Develop a garage-connected test-driving area containing:

* Acceleration test section.
* Braking test section.
* Steep uphill and downhill routes.
* Mud section.
* Rocky terrain.
* Water crossing.
* Suspension articulation ramp.
* Tight turning area.
* Rollover stability evaluation area.

Provide actual simulation-derived measurements.
Implement a dynamometer or equivalent controlled powertrain testing system.
Allow players to compare vehicle performance before and after installing upgrades.
Advanced Visual Customization

* Custom number plates.
* Original livery editor.
* Decal positioning and scaling.
* Dashboard accessories.
* Interior personalization.
* Workshop installation animations.
* Component-specific visual damage.
* Component-specific repair and replacement.

Physical Accessory Integration
Applicable accessories must influence actual simulation properties, including:

* Vehicle mass.
* Centre of gravity.
* Aerodynamic drag.
* Ground clearance.
* Electrical consumption.
* Fuel consumption.
* Cooling.
* Water-wading capability.
* Collision dimensions.
* Recovery capability.

Snorkels must not make vehicles unrealistically waterproof.
Parts Economy
Support appropriate:

* New components.
* Used components.
* Refurbished components.
* Component durability.
* Part-specific maintenance.
* Resale.
* Compatibility restrictions.
* Service costs.

Upgrade Verification
Every applicable upgrade must be verified in:

* Garage preview.
* Actual installation.
* Chase camera.
* Cockpit camera.
* Driving simulation.
* Damage simulation.
* Save and reload.
* Vehicle switching.
* Region travel.
* Desktop and mobile interfaces.

Research relevant verified features from professional truck, bus, off-road and vehicle simulation games.
Do not copy proprietary assets.
Preserve all previous Sections 1–62.
Register every requirement in the persistent implementation checklist and assign its appropriate development milestone.
Do not delay Phase 2 environmental development unnecessarily.
Do not claim implementation or completion without actual functional and visual evidence.
Proceed with the following approved execution order.

1. Complete the real-world geography research, verify the existing 50-game research findings, and finish all pending Section 61 planning documents.
2. Register Section 62 and its advanced garage addendum in the persistent implementation checklist. Schedule implementation according to vehicle modelling and physics dependencies without delaying Phase 2.
3. Investigate the remaining desktop Playwright bus mission timeout using profiling, traces and comparable repeated measurements. Do not increase the timeout, disable tests or hide failures merely to obtain a passing result.
4. Investigate the remaining skipped browser test and document its applicability.
5. Correct the discrepancy between catalogue road widths and actual road geometry. Validate road width, vehicle width, swept paths, turning radius and physical clearance.
6. I approve using the existing `himalayan-pass` map ID for the Himalayan Death Pass showcase instead of creating a 101st map.
7. Preserve existing saves, progression, missions and map identity. Version the terrain data and implement safe migration for saved vehicle positions where necessary.
8. Audit the existing 100 maps and 12 templates. Create a comprehensive uniqueness matrix and a plan for 100 genuinely distinct environments.
9. Complete the geography research, world map master plan, regional climate specifications, seasonal simulation specifications, asset registry and map quality audit.
10. Once planning is complete and critical functional blockers are resolved, proceed with actual Phase 2 Himalayan showcase implementation.
11. Preserve all previous Sections 1–62 and additional directives. Do not restart the project or merge main.
12. Keep Phase 1 visual acceptance, real phone testing, controller testing and audible audio verification explicitly pending until verified.
13. Provide actual screenshots, gameplay recordings, test results, performance benchmarks, commit IDs and GitHub push confirmation.
14. Use intelligent model routing and the lowest sufficient reasoning effort. Inform me before switching to expensive architecture or physics work.

Do not stop after creating documentation. Continue into approved implementation when the required quality gates are satisfied.
```
