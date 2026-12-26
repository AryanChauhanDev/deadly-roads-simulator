/** A new version waits: nothing is applied or reloaded under a running game. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applySwUpdate,
  canApplySwUpdate,
  flushPendingSwReload,
  getSwUpdateState,
  isSwUpdatePending,
  registerServiceWorkerWithAutoUpdate,
  resetSwUpdateStateForTests,
  setSwBeforeReload,
  setSwSafeCheckpointPredicate,
  subscribeSwUpdate,
  type ServiceWorkerUpdateDeps,
} from '../../src/pwa/registerServiceWorker.ts';
import { createTabPresence } from '../../src/pwa/tabPresence.ts';
import { createFakeLocks } from '../support/fakeLocks.ts';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function fakeWorker(state = 'installed') {
  const listeners: Array<() => void> = [];
  return {
    state,
    messages: [] as unknown[],
    postMessage(message: unknown) {
      this.messages.push(message);
    },
    addEventListener: (_type: 'statechange', listener: () => void) => {
      listeners.push(listener);
    },
    become(next: string) {
      this.state = next;
      listeners.forEach((listener) => listener());
    },
  };
}

function browser(options: { waiting?: ReturnType<typeof fakeWorker>; controlled?: boolean } = {}) {
  const onControllerChange: Array<() => void> = [];
  const onUpdateFound: Array<() => void> = [];
  const registration = {
    update: vi.fn(async () => undefined),
    waiting: options.waiting ?? null,
    installing: null as ReturnType<typeof fakeWorker> | null,
    addEventListener: (_type: 'updatefound', listener: () => void) => {
      onUpdateFound.push(listener);
    },
  };
  const session = new Map<string, string>();
  const intervals: Array<() => void> = [];
  const reload = vi.fn();
  const deps: ServiceWorkerUpdateDeps = {
    serviceWorker: {
      controller: options.controlled === false ? null : {},
      register: async () => registration,
      addEventListener: (_type, listener) => {
        onControllerChange.push(listener);
      },
    },
    reload,
    sessionGet: (key) => session.get(key) ?? null,
    sessionSet: (key, value) => {
      session.set(key, value);
    },
    setIntervalFn: (fn) => intervals.push(fn),
    now: () => 1_000_000,
  };
  return {
    deps,
    registration,
    reload,
    intervals,
    /** A new version is downloaded by the browser while the game runs. */
    startInstall() {
      const worker = fakeWorker('installing');
      registration.installing = worker;
      onUpdateFound.forEach((listener) => listener());
      return worker;
    },
    finishInstall(worker: ReturnType<typeof fakeWorker>) {
      registration.installing = null;
      registration.waiting = worker;
      worker.become('installed');
    },
    controllerChanges: () => onControllerChange.forEach((listener) => listener()),
  };
}

let driving = false;
const boot = async (page: ReturnType<typeof browser>, tabs?: ServiceWorkerUpdateDeps['otherTabs']) => {
  page.deps.otherTabs = tabs;
  page.deps.isSafeToReload = () => !driving;
  await registerServiceWorkerWithAutoUpdate('sw.js', '/', page.deps);
  await settle();
};
const quiet = { open: async () => false, driving: async () => false };

beforeEach(() => {
  resetSwUpdateStateForTests();
  driving = false;
  setSwSafeCheckpointPredicate(() => !driving);
});

describe('a new version found while the game runs', () => {
  it('waits and says so, without taking over or reloading, even in a menu', async () => {
    const page = browser();
    const heard = vi.fn();
    await boot(page, quiet);
    subscribeSwUpdate(heard);
    expect(getSwUpdateState()).toBe('none');
    expect(await canApplySwUpdate()).toEqual({ allowed: false, reason: 'no-update' });

    const worker = page.startInstall();
    page.finishInstall(worker);

    expect(getSwUpdateState()).toBe('waiting');
    expect(heard).toHaveBeenCalled();
    expect(worker.messages).toEqual([]);
    expect(page.reload).not.toHaveBeenCalled();
    // The pause-triggered reload of the old flow has nothing to do yet.
    expect(flushPendingSwReload()).toBe(false);
  });

  it('refuses during a drive, then saves, takes over and reloads once on request', async () => {
    const page = browser();
    await boot(page, quiet);
    const worker = page.startInstall();
    page.finishInstall(worker);

    driving = true;
    expect(await applySwUpdate()).toEqual({ applied: false, reason: 'driving' });
    expect(worker.messages).toEqual([]);

    driving = false;
    const order: string[] = [];
    worker.postMessage = (message) => {
      order.push('takeover');
      worker.messages.push(message);
    };
    expect(await applySwUpdate(async () => void order.push('save'))).toEqual({ applied: true });
    expect(order).toEqual(['save', 'takeover']);
    expect(worker.messages).toEqual([{ type: 'SKIP_WAITING' }]);

    page.controllerChanges();
    page.controllerChanges();
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it('changes nothing when the game cannot be saved', async () => {
    const page = browser();
    await boot(page, quiet);
    const worker = page.startInstall();
    page.finishInstall(worker);
    const result = await applySwUpdate(async () => {
      throw new Error('storage full');
    });
    expect(result).toEqual({ applied: false, reason: 'save-failed' });
    expect(worker.messages).toEqual([]);
    expect(getSwUpdateState()).toBe('waiting');
  });

  it('defers the reload if the player drives on before the new worker takes over', async () => {
    const page = browser();
    await boot(page, quiet);
    const worker = page.startInstall();
    page.finishInstall(worker);
    await applySwUpdate();
    driving = true;
    page.controllerChanges();
    expect(page.reload).not.toHaveBeenCalled();
    expect(isSwUpdatePending()).toBe(true);
    expect(getSwUpdateState()).toBe('reload-required');
  });

  it('refuses while another tab is in a drive', async () => {
    const locks = createFakeLocks();
    const here = createTabPresence(locks, 'here');
    const there = createTabPresence(locks, 'there');
    await Promise.all([here.ready, there.ready]);
    there.setDriving(true);
    await settle();

    const page = browser();
    await boot(page, { open: here.otherTabsOpen, driving: here.otherTabsDriving });
    const worker = page.startInstall();
    page.finishInstall(worker);
    expect(await applySwUpdate()).toEqual({ applied: false, reason: 'other-tab-driving' });
    expect(worker.messages).toEqual([]);

    there.setDriving(false);
    await settle();
    expect(await applySwUpdate()).toEqual({ applied: true });
  });

  it('is not reported when the download is interrupted', async () => {
    const page = browser();
    await boot(page, quiet);
    const worker = page.startInstall();
    page.registration.installing = null;
    worker.become('redundant');
    expect(getSwUpdateState()).toBe('none');
    expect(page.reload).not.toHaveBeenCalled();
  });

  it('does not download updates in the middle of a drive', async () => {
    const page = browser();
    await boot(page, quiet);
    driving = true;
    page.intervals.forEach((tick) => tick());
    expect(page.registration.update).not.toHaveBeenCalled();
    driving = false;
    page.intervals.forEach((tick) => tick());
    expect(page.registration.update).toHaveBeenCalledTimes(1);
  });

  it('is not an update on the very first visit', async () => {
    const page = browser({ controlled: false });
    await boot(page, quiet);
    const worker = page.startInstall();
    worker.become('installed');
    page.controllerChanges();
    expect(getSwUpdateState()).toBe('none');
    expect(page.reload).not.toHaveBeenCalled();

    // Later in the same visit another tab switches versions: that one counts.
    driving = true;
    page.controllerChanges();
    expect(getSwUpdateState()).toBe('reload-required');
  });
});

describe('a version already waiting when the game starts', () => {
  it('takes over at once when this is the only tab', async () => {
    const worker = fakeWorker();
    const page = browser({ waiting: worker });
    await boot(page, quiet);
    expect(worker.messages).toEqual([{ type: 'SKIP_WAITING' }]);
    page.controllerChanges();
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it('keeps waiting while another tab is open', async () => {
    const worker = fakeWorker();
    const page = browser({ waiting: worker });
    await boot(page, { open: async () => true, driving: async () => false });
    expect(worker.messages).toEqual([]);
    expect(getSwUpdateState()).toBe('waiting');
  });
});

describe('a tab whose version was replaced by another tab', () => {
  it('saves before it reloads, and stays if the save fails', async () => {
    const page = browser();
    await boot(page, quiet);
    let fail = true;
    setSwBeforeReload(async () => {
      if (fail) throw new Error('storage full');
    });
    page.controllerChanges();
    await settle();
    expect(page.reload).not.toHaveBeenCalled();
    expect(getSwUpdateState()).toBe('reload-required');

    fail = false;
    expect(await applySwUpdate()).toEqual({ applied: true });
    await settle();
    expect(page.reload).toHaveBeenCalledTimes(1);
  });
});

describe('tab presence', () => {
  it('sees other tabs and their drives, and never counts its own', async () => {
    const locks = createFakeLocks();
    const here = createTabPresence(locks, 'here');
    await here.ready;
    here.setDriving(true);
    await settle();
    expect(await here.otherTabsOpen()).toBe(false);
    expect(await here.otherTabsDriving()).toBe(false);

    const there = createTabPresence(locks, 'there');
    await there.ready;
    expect(await here.otherTabsOpen()).toBe(true);
    there.setDriving(true);
    there.setDriving(false);
    await settle();
    expect(await here.otherTabsDriving()).toBe(false);
    expect(locks.names().filter((name) => name.includes('there'))).toHaveLength(1);
  });

  it('reports no other tabs where Web Locks are missing', async () => {
    const alone = createTabPresence(undefined, 'x');
    await alone.ready;
    alone.setDriving(true);
    expect(await alone.otherTabsOpen()).toBe(false);
    expect(await alone.otherTabsDriving()).toBe(false);
  });
});
