# Master requirements — Section 66: intelligent browser caching (verbatim, permanent)

Received 2026-12-26. Do not edit; track status in IMPLEMENTATION_CHECKLIST.md.

```text
DEADLY ROADS — INTELLIGENT BROWSER CACHING SYSTEM
Preserve all previous Sections 1–65 and their addenda.
Register Section 66 as a permanent performance requirement.
1. Audit Existing Caching
Inspect the existing service worker, browser cache, Babylon.js resource management, IndexedDB, asset loaders and save architecture.
Preserve working systems and avoid duplicate caching.
2. Advanced Asset Caching
Implement appropriate caching for:

* Game engine files.
* JavaScript and WASM modules.
* Havok physics resources.
* 100 map assets.
* 300 vehicle models.
* 50+ trailers and attachments.
* 505+ garage upgrade assets.
* Terrain meshes.
* HD textures and PBR materials.
* Vegetation and buildings.
* Audio and music.
* Vehicle thumbnails.
* Shaders where supported.

Use content-hashed assets, versioned caches and safe cache invalidation.
3. Intelligent Loading
Implement:

* Minimal startup precaching.
* On-demand asset downloads.
* Predictive route asset prefetching.
* Lazy loading.
* Terrain chunk streaming.
* Resource deduplication.
* Shared texture and material caching.
* Memory-aware resource eviction.
* GPU resource disposal.
* Resumable downloads where supported.

Never download all 100 maps and 300 vehicles automatically.
4. Offline Gameplay
Support optional downloadable map and vehicle packages.
Allow supported single-player gameplay without internet after required resources have been downloaded.
Clearly identify features that require internet access.
5. Storage Management
Provide:

* Actual cache size.
* Available storage estimates.
* Configurable storage budgets.
* Automatic storage management.
* Individual map downloads and removal.
* Download progress.
* Download cancellation.
* Wi-Fi-only downloads where reliably supported.
* Clear asset cache option.
* Offline availability indicators.

Respect browser storage quotas and device limitations.
6. Safe Game Updates
Implement versioned asset updates, integrity validation, compatible asset manifests and safe recovery from interrupted downloads.
Download only changed assets where technically possible.
Prevent incompatible game versions and stale assets from being mixed.
Never interrupt active gameplay with forced updates.
7. Save Protection
Keep player saves separate from disposable asset caches.
Never delete player progress, vehicle ownership, garage upgrades or mission history during cache cleanup.
Provide safe save export and import.
8. Performance Verification
Measure before and after:

* Cold startup time.
* Cached startup time.
* Map loading time.
* Vehicle loading time.
* Garage loading time.
* Network requests.
* Downloaded bytes.
* Cache hit rate.
* RAM consumption.
* GPU memory where measurable.
* Actual rendered FPS.
* Frame-time stability.

Test Chrome, Safari, Firefox and supported mobile browsers.
Test offline operation, storage exhaustion, interrupted downloads, corrupted assets, cache eviction and game updates.
Report actual measurements rather than estimated performance improvements.
9. Execution Order
Register this requirement immediately.
Audit existing caching during the current Phase 2 development.
Integrate necessary caching improvements into the Himalayan environment architecture without interrupting current physics corrections.
Use Sonnet Medium for auditing and routine implementation, Sonnet High for service worker and storage architecture, and Opus High only for complex rendering or streaming problems.
Keep Codex, Ultracode and Dynamic Workflows OFF.
Preserve Graphify integration, existing saves, Git branches and all previous requirements.
Commit and push verified changes without merging main.
```

## Addendum: audit remediation and interrupted test recovery (verbatim)

Received 2026-12-26.

```text
SECTION 66 — Caching Audit Remediation
After completing the current physics verification, correct the identified caching defects.
A. Stale Vehicle Models

* Implement content-hashed asset URLs or reliable versioned asset manifests.
* Prevent incompatible old vehicle models from loading with new game code.
* Preserve unchanged assets to avoid unnecessary downloads.

B. Missing Offline Assets
Include appropriate on-demand caching for:

* Terrain textures.
* Garage thumbnails.
* Vehicle models.
* Trailers and attachments.
* Garage customization assets.
* Audio.
* Environmental assets.
* Required physics resources.

Do not automatically download the complete game catalogue.
C. Safe Updates During Gameplay

* Preserve active game-version assets throughout gameplay.
* Never delete assets still required by an active browser client.
* Activate compatible updates at a safe transition.
* Handle multiple open tabs correctly.
* Recover safely from interrupted updates.
* Prevent incompatible game and asset versions from mixing.
* Verify old-version asset availability during deployments.

D. Duplicate Physics Resources
Investigate and eliminate the reported duplicate 2.1 MB physics resource where technically safe.
Verify actual downloaded and stored bytes before claiming savings.
E. Storage and Downloads Interface
Implement functional settings for:

* Actual asset cache usage.
* Available storage estimates.
* Configurable cache budgets.
* Individual map downloads.
* Offline map availability.
* Download progress and cancellation.
* Unused asset removal.
* Safe cache cleanup.
* Storage quota handling.

F. Save Protection

* Keep saves separate from disposable asset caches.
* Implement validated save export and import.
* Preserve ownership, progression, missions and customization.
* Test corrupted and incompatible save imports.
* Provide safe recovery and rollback.

G. Verification
Test:

* Cold and cached startup.
* Offline gameplay.
* Interrupted downloads.
* Stale asset invalidation.
* Game updates during active driving.
* Multiple browser tabs.
* Storage exhaustion and eviction.
* Save preservation.
* Cross-browser compatibility.
* Actual loading time and network consumption.

Do not claim offline compatibility or performance improvements without actual testing.
INTERRUPTED TEST RECOVERY
Improve the route-validation harness so that completed runs persist their results individually.
Record the build hash, test configuration, route, vehicle, direction, load, traffic settings and completion status.
After interruption, resume only incomplete runs when the code and test configuration remain identical.
Never combine results from incompatible builds.
```
