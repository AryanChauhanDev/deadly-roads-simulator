/**
 * Service-worker registration with safe-checkpoint update takeover.
 *
 * When a new worker takes control of a page that was already controlled:
 *   - If the player is at a safe checkpoint (menu or paused, or when no
 *     checkpoint predicate is supplied), reload once (loop-guarded).
 *   - If the player is actively driving, defer reload (never reload silently
 *     mid-cliff-drive per V2.0 §9), notify the UI, and flush the reload as
 *     soon as the player enters menu/pause via `flushPendingSwReload()`.
 */
export interface ServiceWorkerUpdateDeps {
  serviceWorker: {
    controller: unknown;
    register(scriptUrl: string, options?: { scope?: string }): Promise<{
      update(): Promise<unknown>;
    }>;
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
}

export const SW_RELOAD_GUARD_KEY = 'dr-sw-reloaded-at';
export const SW_UPDATE_POLL_MS = 60_000;
/** Never auto-reload more than once per this window (loop guard). */
export const SW_RELOAD_MIN_INTERVAL_MS = 30_000;

let safeCheckpointFn: () => boolean = () => true;
let deferredReloadAction: (() => boolean) | null = null;
let updatePendingFlag = false;

export function setSwSafeCheckpointPredicate(fn: () => boolean): void {
  safeCheckpointFn = fn;
}

export function isSwUpdatePending(): boolean {
  return updatePendingFlag;
}

export function resetSwUpdateStateForTests(): void {
  safeCheckpointFn = () => true;
  deferredReloadAction = null;
  updatePendingFlag = false;
}

export function flushPendingSwReload(): boolean {
  if (!deferredReloadAction) return false;
  if (!safeCheckpointFn()) return false;
  const action = deferredReloadAction;
  deferredReloadAction = null;
  updatePendingFlag = false;
  return action();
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
  const hadControllerAtLoad = deps.serviceWorker.controller != null;
  let reloaded = false;
  const canReloadNow = (): boolean => {
    if (reloaded) return false;
    const raw = deps.sessionGet(SW_RELOAD_GUARD_KEY);
    const last = raw === null ? null : Number(raw);
    return shouldReloadForNewWorker({
      hadControllerAtLoad,
      lastReloadAtMs: Number.isFinite(last) ? last : null,
      nowMs: deps.now(),
    });
  };
  const performReload = (): boolean => {
    if (!canReloadNow()) return false;
    reloaded = true;
    deps.sessionSet(SW_RELOAD_GUARD_KEY, String(deps.now()));
    deps.reload();
    return true;
  };

  deps.serviceWorker.addEventListener('controllerchange', () => {
    // First-ever SW install (no prior controller) or inside reload-loop guard:
    // never show a false "new build ready" banner or schedule a reload.
    if (!canReloadNow()) return;
    if (deps.isSafeToReload && !deps.isSafeToReload()) {
      updatePendingFlag = true;
      deferredReloadAction = performReload;
      deps.onUpdateDeferred?.();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('dr-sw-update-pending'));
      }
      return;
    }
    performReload();
  });
  try {
    const registration = await deps.serviceWorker.register(scriptUrl, { scope });
    deps.setIntervalFn(() => {
      void registration.update().catch(() => undefined);
    }, SW_UPDATE_POLL_MS);
    return true;
  } catch {
    return false; // offline/dev: game must still run without a worker
  }
}

/** Browser entry point; no-op outside production / without SW support. */
export function initServiceWorkerAutoUpdate(): void {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const base = import.meta.env.BASE_URL || '/';
  void registerServiceWorkerWithAutoUpdate(`${base}sw.js`, base, {
    serviceWorker: navigator.serviceWorker,
    reload: () => window.location.reload(),
    isSafeToReload: () => safeCheckpointFn(),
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
