/**
 * Which other tabs of the game are open or in a drive, told through Web Locks:
 * the browser releases a tab's locks when it closes or crashes, and keeps them
 * while it sleeps. Without Web Locks no other tab can be seen.
 */
export interface LocksLike {
  request(name: string, callback: () => Promise<unknown>): Promise<unknown>;
  query(): Promise<{ held?: Array<{ name?: string }> }>;
}

export interface TabPresence {
  ready: Promise<void>;
  setDriving(driving: boolean): void;
  otherTabsOpen(): Promise<boolean>;
  otherTabsDriving(): Promise<boolean>;
}

const OPEN = 'dr-tab:';
const DRIVING = 'dr-driving:';

export function createTabPresence(locks: LocksLike | undefined, tabId: string): TabPresence {
  let releaseDrive: (() => void) | null = null;
  let wanted = false;
  let asking = false;

  /** Takes a lock and resolves with the function that lets it go. */
  const hold = (name: string) =>
    new Promise<() => void>((acquired) => {
      locks!
        .request(name, () => new Promise<void>((release) => acquired(release)))
        .catch(() => acquired(() => undefined));
    });

  const ready = locks ? hold(OPEN + tabId).then(() => undefined) : Promise.resolve();

  const others = async (prefix: string): Promise<boolean> => {
    if (!locks) return false;
    try {
      await ready;
      const { held = [] } = await locks.query();
      return held.some((lock) => lock.name?.startsWith(prefix) && lock.name !== prefix + tabId);
    } catch {
      return false;
    }
  };

  return {
    ready,
    setDriving(driving) {
      wanted = driving;
      if (!locks) return;
      if (!driving) {
        releaseDrive?.();
        releaseDrive = null;
        return;
      }
      if (releaseDrive || asking) return;
      asking = true;
      void hold(DRIVING + tabId).then((release) => {
        asking = false;
        if (wanted) releaseDrive = release;
        else release();
      });
    },
    otherTabsOpen: () => others(OPEN),
    otherTabsDriving: () => others(DRIVING),
  };
}

let shared: TabPresence | null = null;

/** This page's presence; the first call announces the tab. */
export function gameTabs(): TabPresence {
  if (shared) return shared;
  const manager = typeof navigator === 'undefined' ? undefined : (navigator as Navigator).locks;
  shared = createTabPresence(
    manager && {
      request: (name, callback) => manager.request(name, callback),
      query: () => manager.query(),
    },
    Math.random().toString(36).slice(2),
  );
  return shared;
}
