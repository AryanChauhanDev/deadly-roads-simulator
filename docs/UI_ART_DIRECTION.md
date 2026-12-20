# DEADLY ROADS — UI Art Direction & Design System (§25)

**Version:** `v0.9.5` (Branch `muse/graphics-ui-overhaul`)  
**Updated:** 2026-12-20  
**Scope:** Desktop (`1280×720`, `1920×1080`), Mobile Landscape (`844×390`), Mobile Portrait (`390×844`)

---

## 1. Visual Identity & Creative Direction

DEADLY ROADS adopts a disciplined **Modern Himalayan Expedition & Heavy-Transport Simulator** interface language inspired by real mountain dispatch boards, topographic elevation charts, and heavy-duty commercial cab instrumentation.

### Core Aesthetic Rules
- **3D world is the hero**: Every overlay frames the Himalayan cliff road, hero truck/bus, and mountains rather than covering them with opaque full-screen boxes.
- **Restrained geometry**: Sharp hairline rules (`1px`), `4px`–`8px` corners, crisp left-edge sandstone accents, and deliberate negative space.
- **Zero generic AI/web slop**: No neon magenta/cyan glow, no decorative gradients, no emoji icons in HUD or menus, and zero heavy per-frame `backdrop-filter: blur(...)` over live WebGL frames.
- **Original iconography**: All menu, HUD, and touch controls use a custom 24×24 stroke SVG icon system (`src/ui/Icons.tsx`) plus a rotating spoked steering wheel graphic (`IconTouchWheelGraphic`).

---

## 2. Semantic Design Tokens (`src/ui/styles.css`)

All UI surfaces share one CSS custom-property system defined in `:root`:

| Token | Value | Role | Verified Contrast Ratio (WCAG 2.1) |
| --- | --- | --- | --- |
| `--dr-color-base` | `#101719` | Primary slate-charcoal base surface | — |
| `--dr-color-surface-raised` | `#1C2629` | Raised card / control plate | — |
| `--dr-color-surface-panel` | `rgba(16, 23, 25, 0.90)` | Legible panel over live 3D daylight & mist | — |
| `--dr-color-text-primary` | `#F4F2EB` | Primary warm ivory copy & numerals | `16.0:1` on `#101719` / `13.4:1` on `#1C2629` |
| `--dr-color-text-secondary` | `#BAC4C5` | Secondary metadata & labels | `10.5:1` on `#101719` / `8.8:1` on `#1C2629` |
| `--dr-color-text-muted` | `#98A4A6` | Tertiary hints & micro-overlines | `7.1:1` on `#101719` / `6.0:1` on `#1C2629` |
| `--dr-color-text-on-accent` | `#101719` | Ink on primary sandstone CTA buttons | `9.2:1` on `#D5B278` / `11.4:1` on `#E6C892` |
| `--dr-color-accent` | `#D5B278` | Warm sandstone primary CTA & active highlight | `9.2:1` vs `#101719` |
| `--dr-color-accent-strong` | `#E6C892` | Hover/focused sandstone highlight | `11.4:1` vs `#101719` |
| `--dr-color-route` | `#9CCBE0` | Alpine blue route line & GPS indicator | `9.6:1` on `#1C2629` |
| `--dr-color-success` | `#85C8A6` | Calm/ready/throttle/active status | `8.8:1` on `#1C2629` |
| `--dr-color-warning` | `#F0B659` | Caution, steep grade, advisory warnings | `9.6:1` on `#1C2629` |
| `--dr-color-danger` | `#FF8276` | Cliff danger, brake pedal, park brake engaged | `7.0:1` on `#1C2629` |
| `--dr-color-border` | `#465357` | Structural hairline dividers & control frames | — |

All text and semantic indicator pairings are continuously asserted in `tests/unit/uiArtDirectionAndHud.test.ts` (strictly exceeding WCAG AA `4.5:1` for text and `3.0:1` for interactive controls).

---

## 3. Typography & Numeric Discipline

- **Primary UI stack (`--dr-font-sans`)**: `system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` — zero external webfont download latency or offline PWA failures.
- **Telemetry & Keycap stack (`--dr-font-mono`)**: `ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace` with `font-variant-numeric: tabular-nums lining-nums`.
- **Stability rule**: Speedometers, RPM gauges, gear boxes, elevation readouts, grade percentages, cliff-edge meters, and FPS badges reserve fixed character widths (`min-width: 2.4ch`–`3.2ch`, right-aligned) so numbers never jitter horizontally while accelerating or braking.
- **Accessibility scaling**: User-configurable root text scale presets (`100%`, `125%`, `150%`, fine slider `85%–150%` applied across menus, modals, and HUD via `--dr-ui-scale`), `prefers-reduced-motion`, `prefers-contrast: more`, `forced-colors: active`, and an Okabe-Ito colorblind-safe mode (`--dr-color-danger: #56b4e9`, `--dr-color-success: #e69f00`).

---

## 4. Motion & Feedback Rules

- Instant tactile transitions (`70ms`–`120ms` linear/ease-out) on pedals, steering wheel rotation, and toggle pills.
- Zero continuous decorative bounce/pulse animations during normal driving.
- Upper-center warning band (`dr-hud-warning-band`) surfaces high-priority real telemetry alerts only: cliff fall danger, blocked-driving cause (`Parking brake on`, `Doors open`, `Neutral selected`, `Fuel empty`), invalid-action feedback (e.g., `Stop before shifting into reverse`), and deferred service-worker update readiness.
