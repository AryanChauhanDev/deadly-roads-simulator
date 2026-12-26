# Master requirements — Section 69: universal platform compatibility (verbatim, permanent)

Received 2026-12-26. Do not edit; track status in IMPLEMENTATION_CHECKLIST.md. The text carried no number; it says it preserves Sections 1–68, so it is filed as 69.

```text
DEADLY ROADS — UNIVERSAL PLATFORM COMPATIBILITY
Preserve all previous Sections 1–68 and their addenda.
Mandatory Operating Systems

* macOS — Apple Silicon and Intel.
* Windows.
* Android.
* iOS.
* iPadOS.
* Linux.
* ChromeOS.

Mandatory Browser Testing Targets

* Google Chrome.
* Apple Safari.
* Microsoft Edge.
* Mozilla Firefox.
* Brave.
* Opera.
* Samsung Internet.
* Supported Android and iOS WebViews where applicable.

Automatic Compatibility Architecture
Implement:

* Runtime browser capability detection.
* GPU capability detection.
* WebGPU with automatic WebGL 2 fallback.
* Multithreaded processing with single-threaded fallback.
* Hardware-aware graphics recommendations.
* Automatic memory budgeting.
* Adaptive resolution.
* Device-specific texture quality.
* Browser storage quota management.
* Touchscreen, keyboard, mouse and controller support.
* Responsive portrait and landscape interfaces.
* High-DPI and Retina display support.
* Notch and safe-area support.
* Fullscreen fallback.
* Audio autoplay restriction handling.
* Background tab suspension and recovery.
* Mobile interruption recovery.
* Renderer context-loss recovery.
* Offline gameplay and safe cache management.
* Battery-conscious performance profiles.

Do not rely exclusively on browser names or user-agent strings.
Detect actual API support and hardware capabilities.
Preserve gameplay, missions, vehicle physics and save compatibility across supported platforms.
Unsupported advanced graphics features must degrade gracefully without breaking core gameplay.
Cross-Platform Testing
Test actual gameplay, garage, maps, vehicles, upgrades, trailers, controls, audio, saves, offline operation, rendering and performance.
Use Playwright Chromium, Firefox and WebKit for automated testing.
Additionally verify on real Windows, Mac, Android, iPhone and iPad hardware.
Browser emulation must not be presented as physical-device verification.
Create and maintain:

* CROSS_PLATFORM_COMPATIBILITY_MATRIX.md
* BROWSER_FEATURE_SUPPORT.md
* DEVICE_PERFORMANCE_PROFILES.md
* CROSS_BROWSER_TEST_REPORT.md

Record supported browser versions, hardware requirements, actual test results and unsupported features.
Preserve the 100-map, 300-vehicle, 50+ trailer and 505+ garage upgrade targets.
Continue current Phase 2 development without interruption.
Use Claude Code exclusively with Graphify.
Keep Codex, Ultracode and Dynamic Workflows OFF.
Commit and push verified changes without merging main
```
