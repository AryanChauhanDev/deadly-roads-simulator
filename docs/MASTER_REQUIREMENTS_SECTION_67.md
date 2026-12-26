# Master requirements — Section 67: advanced browser engine optimization (verbatim, permanent)

Received 2026-12-26. Do not edit; track status in IMPLEMENTATION_CHECKLIST.md.

```text
DEADLY ROADS — ADVANCED BROWSER ENGINE OPTIMIZATION
Preserve all Sections 1–66, all addenda and existing project work.
Register Section 67 as a permanent technical requirement.
Audit existing implementations before adding new systems. Avoid duplication.
GPU and Rendering
Evaluate and implement where beneficial:

* WebGPU with automatic WebGL 2 fallback.
* GPU compute shaders.
* KTX2/Basis texture compression.
* Meshopt and Draco asset compression.
* GPU instancing and thin instances.
* Dynamic resolution scaling.
* Frustum and occlusion culling.
* Shader prewarming.
* Adaptive shadows and reflections.
* Hardware-aware graphics presets.

CPU and Memory

* Web Workers for suitable independent calculations.
* OffscreenCanvas where supported and beneficial.
* WebAssembly optimization.
* Object pooling.
* Intelligent RAM management.
* GPU resource lifecycle management.
* Adaptive AI simulation.
* Fixed-timestep physics with rendering interpolation.
* GPU context loss and recovery.
* Thermal-aware performance management using available signals.

Never compromise vehicle physics accuracy merely to increase FPS.
Browser-Native Experience

* Installable PWA.
* Fullscreen gameplay.
* Pointer Lock.
* Gamepad API integration.
* OPFS storage where appropriate.
* Spatial Web Audio.
* Offline gameplay integration with Section 66.
* Safe autosave and recovery.
* Browser capability detection.
* Graceful fallback for unsupported APIs.

Graphics Settings
Provide functional Low, Medium, High, Ultra and Cinematic presets.
Support appropriate 30, 60, 120 and unlimited FPS targets.
Provide automatic and manual graphics configuration.
Expose actual performance telemetry without fake FPS counters.
Do not silently reduce selected graphics quality.
Verification
Benchmark each meaningful optimization independently.
Measure actual rendered FPS, frame times, CPU usage, GPU workload, memory, loading time, battery consumption where measurable and visual quality.
Test supported desktop and mobile browsers.
Verify long gameplay sessions, memory leaks, renderer failures, asset streaming, offline operation and save compatibility.
Do not claim improvements without controlled before-and-after evidence.
Execution
Register requirements immediately, but do not interrupt the current Phase 2 Himalayan showcase.
Integrate necessary optimizations during the relevant development milestones.
Preserve the 100-map, 300-vehicle, 50+ trailer and 505+ upgrade targets.
Use Claude Code exclusively with Graphify.
Keep Codex delegation, Dynamic Workflows and Ultracode OFF.
Use the lowest sufficient reasoning effort.
Commit and push verified changes without merging main.
Document unsupported features, existing implementations, measured improvements and remaining limitations.
```
