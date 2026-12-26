/**
 * Service-worker registration and safe version changes.
 *
 * A new version downloads in the background and then waits ('waiting'). It
 * takes over only when the player accepts it (applySwUpdate), when the game is
 * started with no other tab open, or once every tab has been closed. Until then
 * the running build keeps all of its files.
 *
 * If another tab accepts, this page's files are replaced under it
 * ('reload-required'): it reloads at its next safe checkpoint (menu or paused)
 * and never mid-drive.
 */
import { gameTabs } from './tabPresence.ts';

interface InstallingWorker {
  state: string;
  addEventListener(type: 'statechange', listener: () => void): void;
}

export interface UpdateRegistration {
  update(): Promise<unknown>;
  waiting?: { postMessage(message: unknown): void } | null;
  installing?: InstallingWorker | null;
  addEventListener?(type: 'updatefound', listener: () => void): void;
}

export interface ServiceWorkerUpdateDeps {
  serviceWorker: {
    controller: unknown;
    register(scriptUrl: string, options?: { scope?: string }): Promise<UpdateRegistration>;
    addEventListener(type: 'controllerchange', listener: () => void): void;
  };
  reload(): void;
  sessionGet(key: string): string | null;
  sessionSet(key: string, value: string): void;
  setIntervalFn(fn: () => void, ms: number): unknown;
  now(): number;
  /** Returns true when reloading will not interrupt active driving. */
  isSafeToReload?: () => boolean;
  /** Called when a new worker is ready but deferred until menu/pause. */
  onUpdateDeferred?: () => void;
  /** The other tabs of the game, if they can be seen. */
  otherTabs?: { open(): Promise<boolean>; driving(): Promise<boolean> };
}

export type SwUpdateState = 'none' | 'waiting' | 'reload-required';
export type SwUpdateBlock = 'no-update' | 'driving' | 'other-tab-driving';

export const SW_RELOAD_GUARD_KEY = 'dr-sw-reloaded-at';
export const SW_UPDATE_POLL_MS = 60_000;
/** Never auto-reload more than once per this window (loop guard). */
export const SW_RELOAD_MIN_INTERVAL_MS = 30_000;

let safeCheckpointFn: () => boolean = () => true;
let beforeReloadFn: (() => Promise<unknown>) | null = null;
let deferredReloadAction: ((force: boolean) => boolean) | null = null;
let updatePendingFlag = false;
let waitingIn: UpdateRegistration | null = null;
let accepted = false;
let activeDeps: ServiceWorkerUpdateDeps | null = null;
const listeners = new Set<() => void>();

const notify = (): void => listeners.forEach((listener) => listener());
const emit = (name: string): void => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name));
};

export function setSwSafeCheckpointPredicate(fn: () => boolean): void {
  safeCheckpointFn = fn;
}

/** Saves the game before a reload that this module starts by itself. */
export function setSwBeforeReload(fn: (() => Promise<unknown>) | null): void {
  beforeReloadFn = fn;
}

/** True while a reload is being held back for the next menu or pause. */
export function isSwUpdatePending(): boolean {
  return updatePendingFlag;
}

export function getSwUpdateState(): SwUpdateState {
  if (updatePendingFlag) return 'reload-required';
  return waitingIn?.waiting ? 'waiting' : 'none';
}

export function subscribeSwUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether the update can be applied now, and if not, why. */
export async function canApplySwUpdate(): Promise<
  { allowed: true } | { allowed: false; reason: SwUpdateBlock }
> {
  const state = getSwUpdateState();
  if (state === 'none') return { allowed: false, reason: 'no-update' };
  if (!(activeDeps?.isSafeToReload?.() ?? safeCheckpointFn())) return { allowed: false, reason: 'driving' };
  if (state === 'waiting' && (await activeDeps?.otherTabs?.driving())) {
    return { allowed: false, reason: 'other-tab-driving' };
  }
  return { allowed: true };
}

/** The player accepted the new version: save, switch over, reload. */
export async function applySwUpdate(
  save?: () => Promise<unknown>,
): Promise<{ applied: true } | { applied: false; reason: SwUpdateBlock | 'save-failed' }> {
  const before = await canApplySwUpdate();
  if (!before.allowed) return { applied: false, reason: before.reason };
  try {
    await save?.();
  } catch {
    return { applied: false, reason: 'save-failed' };
  }
  // Saving takes a moment; the player may have driven on.
  const now = await canApplySwUpdate();
  if (!now.allowed) return { applied: false, reason: now.reason };
  if (deferredReloadAction) {
    const reload = deferredReloadAction;
    deferredReloadAction = null;
    updatePendingFlag = false;
    reload(true);
  } else {
    accepted = true;
    waitingIn?.waiting?.postMessage({ type: 'SKIP_WAITING' });
  }
  return { applied: true };
}

export function resetSwUpdateStateForTests(): void {
  safeCheckpointFn = () => true;
  beforeReloadFn = null;
  deferredReloadAction = null;
  updatePendingFlag = false;
  waitingIn = null;
  accepted = false;
  activeDeps = null;
  listeners.clear();
}

export function flushPendingSwReload(): boolean {
  if (!deferredReloadAction) return false;
  if (!safeCheckpointFn()) return false;
  const action = deferredReloadAction;
  deferredReloadAction = null;
  updatePendingFlag = false;
  return action(false);
}

export function shouldReloadForNewWorker(args: {
  hadControllerAtLoad: boolean;
  lastReloadAtMs: number | null;
  nowMs: number;
}): boolean {
  if (!args.hadControllerAtLoad) return false; // first install: nothing stale
  if (
    args.lastReloadAtMs !== null &&
    args.nowMs - args.lastReloadAtMs < SW_RELOAD_MIN_INTERVAL_MS
  ) {
    return false;
  }
  return true;
}

export async function registerServiceWorkerWithAutoUpdate(
  scriptUrl: string,
  scope: string,
  deps: ServiceWorkerUpdateDeps,
): Promise<boolean> {
  activeDeps = deps;
  let controlled = deps.serviceWorker.controller != null;
  let reloaded = false;
  const isSafe = (): boolean => deps.isSafeToReload?.() ?? true;
  const outsideLoopGuard = (): boolean => {
    const raw = deps.sessionGet(SW_RELOAD_GUARD_KEY);
    const last = raw === null ? null : Number(raw);
    return shouldReloadForNewWorker({
      hadControllerAtLoad: true,
      lastReloadAtMs: Number.isFinite(last) ? last : null,
      nowMs: deps.now(),
    });
  };

  const defer = (): void => {
    updatePendingFlag = true;
    deferredReloadAction = performReload;
    deps.onUpdateDeferred?.();
    emit('dr-sw-update-pending');
    notify();
  };

  const performReload = (force: boolean): boolean => {
    if (reloaded || (!force && !outsideLoopGuard())) return false;
    reloaded = true;
    const reload = () => {
      deps.sessionSet(SW_RELOAD_GUARD_KEY, String(deps.now()));
      deps.reload();
    };
    if (!beforeReloadFn) {
      reload();
      return true;
    }
    beforeReloadFn().then(reload, () => {
      // Not saved: stay on this page and try again at the next checkpoint.
      reloaded = false;
      defer();
    });
    return true;
  };

  deps.serviceWorker.addEventListener('controllerchange', () => {
    const replaced = controlled;
    controlled = true;
    waitingIn = null;
    // First-ever SW install (no prior controller) or inside reload-loop guard:
    // never show a false "new build ready" banner or schedule a reload.
    if (reloaded || (!accepted && !(replaced && outsideLoopGuard()))) {
      notify();
      return;
    }
    if (!isSafe()) {
      defer();
      return;
    }
    performReload(accepted);
  });

  const announceWaiting = (registration: UpdateRegistration): void => {
    waitingIn = registration;
    emit('dr-sw-update-waiting');
    notify();
  };
  // An interrupted download ends as 'redundant' and is simply tried again later.
  const watch = (registration: UpdateRegistration): void => {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      // Without a controller this is the first install, not an update.
      if (worker.state === 'installed' && deps.serviceWorker.controller) announceWaiting(registration);
    });
  };

  try {
    const registration = await deps.serviceWorker.register(scriptUrl, { scope });
    deps.setIntervalFn(() => {
      if (isSafe()) void registration.update().catch(() => undefined);
    }, SW_UPDATE_POLL_MS);
    registration.addEventListener?.('updatefound', () => watch(registration));
    watch(registration);
    if (registration.waiting && controlled) {
      announceWaiting(registration);
      // Left waiting by an earlier visit: this is the next start, so switch now,
      // unless another tab still runs the old version.
      const alone = !(await deps.otherTabs?.open());
      if (alone && isSafe() && outsideLoopGuard()) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    return true;
  } catch {
    return false; // offline/dev: game must still run without a worker
  }
}

/** Browser entry point; the worker is used in production builds only. */
export function initServiceWorkerAutoUpdate(): void {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return;
  const tabs = gameTabs();
  window.setInterval(() => tabs.setDriving(!safeCheckpointFn()), 1000);
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const base = import.meta.env.BASE_URL || '/';
  void registerServiceWorkerWithAutoUpdate(`${base}sw.js`, base, {
    serviceWorker: navigator.serviceWorker,
    reload: () => window.location.reload(),
    isSafeToReload: () => safeCheckpointFn(),
    otherTabs: { open: tabs.otherTabsOpen, driving: tabs.otherTabsDriving },
    sessionGet: (key) => {
      try {
        return window.sessionStorage.getItem(key);
      } catch {
        return null;
      }
    },
    sessionSet: (key, value) => {
      try {
        window.sessionStorage.setItem(key, value);
      } catch {
        /* private mode: in-memory `reloaded` flag still guards this page */
      }
    },
    setIntervalFn: (fn, ms) => window.setInterval(fn, ms),
    now: () => Date.now(),
  });
}
