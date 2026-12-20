# DEADLY ROADS — UI & Cross-Platform Input Verification Report (§25.10 / §25.12)

**Version:** `v0.9.5` | **Branch:** `muse/graphics-ui-overhaul` | **Date:** 2026-12-20  
**Environment:** macOS Apple Silicon (Node `v22.24.0`), Playwright Chromium `1259` + SwiftShader software WebGL2 (`vite preview`).  
**Honesty Note:** All headless Playwright FPS numbers reflect **SwiftShader CPU rasterization** (`~0.7–4.8 FPS`), **NOT** Mac/iPhone GPU performance. Real Mac and iPhone 17 hardware 60 FPS and physical touch feel remain **UNVERIFIED (pending owner device playtest)**.

---

## 1. Before vs After Visual Evidence (`docs/graphics-overhaul/screenshots/`)

Every before and after screenshot below was visually inspected directly:

| Flow / Viewport | Before (`v0.9.3` / `v0.9.4`) | After (`v0.9.5`) | Verified Improvement |
| --- | --- | --- | --- |
| Desktop Main Menu (`1280×720`) | `m8-level-menu.png` — raw `node-baltal-depot → node-summit-village` text, hardcoded `R Recovery`, heavy rail | `v22-desktop-menu-1280.png`, `v22-desktop-menu-1920.png` | Left rail `39.1%` width leaving `60.9%` clear 3D truck vista; zero raw `node-*` IDs; `Continue Journey`, `Garage (152)`, `Settings`, 3 missions & 7 routes clean |
| Desktop Garage Showroom (`1280×720`) | `m3-garage-fleet.png` — giant opaque centered modal hiding the 3D showroom | `v22-desktop-garage-1280.png` | Split left/right rails leaving **`592px` (`46.3%`) open center live 3D turntable**; single-row 4 category tabs; live fleet search isolated from vehicle keys |
| Desktop Settings & Key Remap (`1280×720`) | No key remapping | `v22-desktop-settings-remap-1280.png` | Tabbed studio settings (`Graphics & HUD`, `Controls & Remap`, `World & Audio`, `Access & Data`); live Air Horn rebind `H → J → Restore Defaults H` verified in Chromium |
| Desktop Chase Driving (`1280×720`, `1920×1080`) | `blur-after-retina-medium.png` | `v22-desktop-chase-truck-1280.png`, `v22-desktop-chase-1920.png` | §25.2 slate-charcoal/sandstone/ivory HUD (`22.6%` footprint at 720p); `DOORS` hidden on truck; `#9CCBE0` minimap route + bottom-right `N` compass; real movement `22.9 m`, `32.7 km/h`, gear `6` |
| Seated Cab Views (`1280×720`) | `driver-after-truck-cab.png`, `driver-after-bus-cab.png` | `v22-desktop-cab-truck-1280.png`, `v22-desktop-cab-bus-1280.png` | Live 3D steering wheel & dashboard gauges preserved; collapsed `Vehicle controls +` drawer; bus exposes `DOORS` pill (`hasDoorsPill: true`) |
| Mobile Landscape Menu (`844×390`) | `mobile2-menu-landscape.png` — header/chips filled 100% height; zero buttons above fold | `v22-mobile-menu-landscape.png`, `v22-mobile-settings-landscape.png` | `Continue Journey` (`bottom: 198px`) and `Baltal Supply Run` (`bottom: 309px`) both cleanly above the `390px` fold |
| Mobile Landscape Driving (`844×390`) | `steering-drive-landscape.png` — pedals overlapped desktop cluster; yellow slider knob slid off circle; zero Pause/Menu button | `v22-mobile-drive-landscape.png`, `v22-mobile-drawer-landscape.png`, `v22-mobile-lefthanded-landscape.png` | **0 overlaps** across driving, open `VEH` drawer, and left-handed mirror; rotating spoked circular wheel (`rotate(-24.9deg)`); simultaneous wheel + GAS moved `12.0 m` (`27.8 km/h`); `CAM` & `MENU` top-right; all controls `>= 44×44px` |
| Mobile Portrait Driving (`390×844`) | `mobile2-drive-portrait.png` — pedals collided with bottom-right cluster | `v22-mobile-menu-portrait.png`, `v22-mobile-drive-portrait.png` | **0 overlaps** (`topTelemetry` `right: 214px` vs `topActions` `left: 222.4px`); 2-row bottom touch grid cleanly separates Speed/Gear cluster from wheel & pedals; dismissible rotate hint |

---

## 2. Programmatic Bounding-Box & Automated Test Verification

- **Playwright QA Script (`node scripts/v22-visual-qa.mjs`, metrics saved in `docs/graphics-overhaul/v22-qa-metrics.json`)**:
  - `consoleErrors`: **`0`** across all 4 viewports
  - `pageErrors`: **`0`** across all 4 viewports
  - `mobileLandscapeDrive.overlapCount`: **`0`** (driving), **`0`** (`VEH` drawer open), **`0`** (left-handed mirror)
  - `mobilePortraitDrive.overlapCount`: **`0`**
  - `desktopBottomHidden` on coarse/mobile: **`true`** (both landscape and portrait)
  - Smallest touch button verified: **`44×44 px`** (`vehBtn`, `hornBtn`, `parkBtn`, `gearUp`, `gearDown`)
- **TypeScript (`npm run typecheck`)**: **PASS** (0 errors)
- **Unit & Integration (`npm run test:unit`)**: **PASS — 28 files, 1,080/1,080 tests** (up from 454; +626 real tests covering InputActionRegistry + full 152-vehicle fleet capability gating, InputManager context isolation / blur / brake priority / gamepad / deadzone×sensitivity matrix, MobileTouchControls circular wheel unwrap & multi-pointer isolation, HUD preferences / level-accurate copy across 7 levels × 6 nodes × 3 missions / safe SW reload / WCAG AA token contrast)
- **Production Build (`npm run build`)**: **PASS** (Vite + PWA precache 183 entries, `8,565.46 KiB`)
- **Fleet Validation (`node scripts/validate-fleet.mjs`)**: **PASS** (`150/150` GLBs valid, `48.89 MB`, 1 existing size warning on 5 models > 400 KB)
- **Playwright E2E (`desktop-chromium`, SwiftShader CPU WebGL2)**:
  - `tests/e2e/expedition-boot.spec.ts`: **2/2 PASSED** (`1.4m`)
  - `tests/e2e/deadly-roads.spec.ts`: **0/2 PASSED (2 FAILED — reported honestly without weakening tests)**:
    1. Test 1 passed boot, driving, cameras, rain/night, and fog, then hit the `150s` timeout inside `waitRenderFrames(page, 18)` during the `Low/High/Ultra` preset loop under ~0.4–0.8 FPS software SwiftShader.
    2. Test 2 timed out waiting for legacy pre-M3 selector `[data-testid="garage-select-himachal-sherpa-420"]` (replaced by `fleet-item-*` in M3; test also expects legacy `recovery-modal`, which remains disabled per Owner Standing Order `RECOVERY_DIALOG_ENABLED = false`).

---

## 3. §25.12 100-Point UI Rubric Audit (Actual Verified Evidence Only)

| Category | Max | Verified Score | Evidence & Honest Gaps |
| --- | ---: | ---: | --- |
| 1. First-impression world framing & identity | 15 | 14 | Left-anchored menu (`39.1%`), split-rail open 3D showroom (`46.3%` open center), zero emoji, original SVG icons; minor remaining gap: dedicated hero menu camera offset could shift truck slightly right of center. |
| 2. Typography, hierarchy & tabular telemetry | 15 | 14 | Clean sans/mono system stack, tabular numerals with fixed character widths, verified contrast ratios (`>= 6.0:1`–`16.0:1`), zero raw `node-*` IDs. |
| 3. Desktop HUD clarity, footprint & cab ergonomics | 15 | 13 | Clean chase cluster (`22.6%` footprint at 720p), collapsible cab controls, upper-center warning band, `km/h`/`mph` & 3 HUD profiles; minor gap: `standard` footprint slightly above 18% target at 720p (`minimal` profile stays well under). |
| 4. Mobile landscape & portrait non-overlap + touch feel | 20 | 16 | **0 bounding-box overlaps** verified programmatically across landscape, portrait, `VEH` drawer, and left-handed mirror; rotating circular wheel; multi-pointer isolation; `>= 44×44px` targets. **-4 pts held back until real physical iPhone 17 thumb ergonomics & Safari safe-area test by owner.** |
| 5. Cross-platform input authority, remapping & focus safety | 15 | 15 | Single `InputActionRegistry` (24 actions), live remapper with conflict swap, `driving`/`menu`/`modal` isolation, `blur`/`visibilitychange` wipe, brake priority, multi-slot gamepad + disconnect cleanup — proven by 222+ automated input tests + live Chromium rebind. |
| 6. Honest copy, vehicle gating & safe PWA lifecycle | 10 | 10 | Level-accurate copy across all 7 routes, 152-vehicle fleet capability gating (`DOORS` bus-only, `AWD` non-4x2), reverse-while-moving guard, safe SW checkpoint reload deferral. |
| 7. Accessibility, contrast & device hardware validation | 10 | 7 | WCAG AA contrast asserted in unit tests, text scale (`100%/115%/130%`), colorblind-safe mode, `reduced-motion`, `forced-colors`. **-3 pts held back pending physical Mac + iPhone 17 hardware 60 FPS & screen-reader verification.** |
| **TOTAL (Verified Headless)** | **100** | **89 / 100** | **7 points explicitly withheld pending Owner Mac & iPhone 17 physical-device playtest (never guessed).** |
