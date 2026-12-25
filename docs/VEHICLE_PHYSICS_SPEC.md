# Vehicle Physics Specification: vehicle condition

Covers the tyre, engine temperature, mechanical damage and winch models. The chassis, suspension
and steering model is described in `../ARCHITECTURE.md` section 3. All steps run at the fixed
120 Hz and use no random numbers. The constants are engineering estimates, not manufacturer data.

## Standard and Realistic

Settings, World & Audio, "Vehicle Simulation". Saved as `vehicleSimulation`; the default is `standard`.

| | Standard | Realistic |
| --- | --- | --- |
| Crashes | Mark the body, glass and lamps only | Also damage engine, steering, brakes, suspension and wheels, which changes the driving |
| Tyres | Readings only | Wear, punctures, slow leaks, blowouts |
| Overheating | Reading only | Less torque, then engine damage |
| Repair price | Body parts | All parts and tyres |

Standard is the default because of the owner's playtest decision of 2026-12-18 (outer damage only).
The later master prompt asks for damage that affects performance. The setting serves both until the
owner chooses a default. Switching to Standard repairs internal parts.

## Tyres (`TyreSystem.ts`)

- Heat comes from flexing under load and from sliding; air speed cools the tyre.
- Pressure follows gas amount and temperature. Cold pressure is 8 bar, or 1.8 bar for tractors.
- Wear comes from sliding work, scaled by surface.
- Hard strikes cut the carcass, more on rock than on mud. A cut tyre leaks with a 45 s time constant.
- Above 130 °C the tyre bursts. Low pressure makes more heat, the usual cause.
- A soft tyre has less grip, more drag and a lower axle end.

## Engine temperature (`EngineThermalModel.ts`)

- Heat in follows crankshaft power; heat out follows thermostat, air speed, fan, air density and engine health.
- From 105 °C torque falls, to half at 120 °C. Above 118 °C the engine loses health.
- Engine health has a floor of 5 %, so a towed vehicle can always limp to the garage.

## Winch

Pull is 90 kN divided by vehicle mass, limited to 4.2 m/s² and a line speed of 3.8 m/s. A heavy
vehicle is therefore pulled more slowly. There is no rope or anchor load model.

## Parking

A spawned, towed or recovered vehicle stands on the parking brake. The first pedal releases it.
A brake set by the driver is released only by the driver.

## Not modelled

Clutch, stall, ABS, traction control, cargo shift, trailer joints, sinkage, water in the engine, spare
wheel, tyre pressure adjustment and load-dependent fuel use.

## Verification

`tests/unit/vehicleCondition.test.ts` (23 tests). In the browser with Havok, in Realistic mode: 20 s
of normal driving at 30 km/h gave no damage and no puncture. A collision then damaged the front right
wheel, suspension, steering and brakes and started a leak. The damage survived a reload, and the
garage charged the price it showed. Overheating and blowouts were tested only in unit tests.
