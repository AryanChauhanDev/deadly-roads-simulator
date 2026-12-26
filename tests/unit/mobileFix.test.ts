import { describe, expect, it } from 'vitest';
import { detectInitialPreset, isMobileDevice } from '../../src/engine/adaptiveQuality.ts';
import { InputManager } from '../../src/engine/InputManager.ts';
import { DEFAULT_ACCESSIBILITY_SETTINGS } from '../../src/schemas/index.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';
describe('mobile fix', () => {
  it('detects iPhone and starts Low (smooth tier)', () => {
    expect(isMobileDevice({ userAgent: IPHONE })).toBe(true);
    expect(detectInitialPreset({ userAgent: IPHONE })).toBe('Low');
    expect(isMobileDevice({ userAgent: 'Mozilla/5.0 (Macintosh) Safari', maxTouchPoints: 0 })).toBe(false);
    expect(isMobileDevice({ userAgent: 'Mozilla/5.0 (Macintosh) Safari', maxTouchPoints: 5 })).toBe(true);
  });
  it('touch gas+steer simultaneously reach vehicle input', () => {
    const im = new InputManager();
    im.setTouchInput({ throttle: 1, brake: 0, steer: -1, horn: false });
    const s = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(s.throttle).toBe(1); expect(s.steer).toBeLessThan(-0.5);
    im.setTouchInput({ throttle: 0, brake: 1, steer: 0.5, horn: false });
    const s2 = im.poll(DEFAULT_ACCESSIBILITY_SETTINGS);
    expect(s2.brake).toBe(1); expect(s2.steer).toBeGreaterThan(0.2);
    im.dispose();
  });
});

import { readFileSync } from 'node:fs';
import { resolveMobileTierBudgets } from '../../src/engine/adaptiveQuality.ts';
import { FIXED_DT, MAX_SUBSTEPS_PER_FRAME, substepsForFrame } from '../../src/engine/FixedTimestepLoop.ts';
import {
  registerServiceWorkerWithAutoUpdate,
  shouldReloadForNewWorker,
} from '../../src/pwa/registerServiceWorker.ts';
import { APP_VERSION } from '../../src/version.ts';

describe('mobile fix round 2', () => {
  it('phone tier cuts chunk vista, shadow casters and AI fleet; desktop untouched', () => {
    const phone = resolveMobileTierBudgets({ userAgent: IPHONE, maxTouchPoints: 5 });
    expect(phone.isMobile).toBe(true);
    expect(phone.vistaRadiusM).toBeLessThan(700);
    expect(phone.shadowCasterCap).toBeLessThanOrEqual(20);
    expect(phone.trafficCount).toBe(3);
    const desktop = resolveMobileTierBudgets({ userAgent: 'Mozilla/5.0 (Macintosh) Safari', maxTouchPoints: 0 });
    expect(desktop.isMobile).toBe(false);
    expect(desktop.vistaRadiusM).toBe(700);
    expect(desktop.trafficCount).toBe(5);
  });

  it('sim stays real-time at low FPS (GAS not slow-mo below 30 FPS)', () => {
    expect(substepsForFrame(1 / 60)).toBe(2);
    expect(substepsForFrame(1 / 30)).toBe(4);
    expect(substepsForFrame(1 / 15)).toBe(8);
    expect(substepsForFrame(1 / 10)).toBe(MAX_SUBSTEPS_PER_FRAME);
    expect(substepsForFrame(5)).toBe(MAX_SUBSTEPS_PER_FRAME); // stall clamp
    expect(MAX_SUBSTEPS_PER_FRAME * FIXED_DT).toBeGreaterThanOrEqual(0.1);
  });

  it('SW update reloads once only when an old worker controlled the page', async () => {
    expect(shouldReloadForNewWorker({ hadControllerAtLoad: false, lastReloadAtMs: null, nowMs: 100_000 })).toBe(false);
    expect(shouldReloadForNewWorker({ hadControllerAtLoad: true, lastReloadAtMs: null, nowMs: 100_000 })).toBe(true);
    expect(shouldReloadForNewWorker({ hadControllerAtLoad: true, lastReloadAtMs: 95_000, nowMs: 100_000 })).toBe(false);

    let listener: (() => void) | null = null;
    let reloads = 0;
    const store = new Map<string, string>();
    const ok = await registerServiceWorkerWithAutoUpdate('sw.js', '.', {
      serviceWorker: {
        controller: {},
        register: async () => ({ update: async () => undefined }),
        addEventListener: (_t, l) => { listener = l; },
      },
      reload: () => { reloads++; },
      sessionGet: (k) => store.get(k) ?? null,
      sessionSet: (k, v) => { store.set(k, v); },
      setIntervalFn: () => 0,
      now: () => 1_000_000,
    });
    expect(ok).toBe(true);
    listener!(); listener!();
    expect(reloads).toBe(1);
  });

  it('manifest paths are relative (GitHub Pages subpath safe) and version marker exists', () => {
    const cfg = readFileSync('vite.config.ts', 'utf8');
    expect(cfg).toContain("start_url: '.'");
    expect(cfg).not.toContain("src: '/icons/");
    // Was true until DR-157: an immediate takeover removed files from under a running game.
    expect(cfg).toContain('skipWaiting: false');
    expect(cfg).toContain('clientsClaim: true');
    expect(cfg).toContain('cleanupOutdatedCaches: true');
    expect(APP_VERSION).toMatch(/^v\d+\.\d+\.\d+$/);
  });
});
