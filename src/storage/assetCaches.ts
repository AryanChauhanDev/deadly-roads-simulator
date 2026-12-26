/**
 * Sizes and removal of the downloaded-file caches. Saves live in IndexedDB and
 * localStorage; nothing here opens either, and removal takes only a cache id
 * from the fixed list, never a name.
 */
import { ASSET_CACHE_SPECS, type AssetCacheSpec } from '../pwa/assetCacheList.ts';

/** The parts of the global object used here; tests pass their own. */
export interface StorageScope {
  caches?: CacheStorage;
  navigator?: { storage?: Partial<StorageManager> };
}

export interface CacheSize {
  id: AssetCacheSpec['id'] | 'game';
  label: string;
  files: number;
  bytes: number;
  removable: boolean;
}

/** null means the browser does not say. */
export interface StorageReport {
  usageBytes: number | null;
  quotaBytes: number | null;
  persisted: boolean | null;
  caches: CacheSize[] | null;
}

/** Workbox's own cache of the program files, stored at install. */
const GAME_CACHE_PREFIX = 'workbox-precache';

const ask = async <T>(question: () => Promise<T> | undefined): Promise<T | null> => {
  try {
    return (await question()) ?? null;
  } catch {
    return null;
  }
};

async function sizeOf(caches: CacheStorage, names: string[]): Promise<{ files: number; bytes: number }> {
  let files = 0;
  let bytes = 0;
  for (const name of names) {
    const cache = await caches.open(name);
    // One at a time: reading every model at once would hold them all in memory.
    for (const request of await cache.keys()) {
      const response = await cache.match(request);
      if (!response) continue;
      files++;
      bytes += (await response.blob()).size;
    }
  }
  return { files, bytes };
}

async function cacheSizes(caches: CacheStorage): Promise<CacheSize[]> {
  const names = await caches.keys();
  const sizes: CacheSize[] = [
    {
      id: 'game',
      label: 'Game program (offline copy)',
      removable: false,
      ...(await sizeOf(caches, names.filter((name) => name.startsWith(GAME_CACHE_PREFIX)))),
    },
  ];
  for (const spec of ASSET_CACHE_SPECS) {
    sizes.push({
      id: spec.id,
      label: spec.label,
      removable: true,
      ...(await sizeOf(caches, names.filter((name) => name === spec.cacheName))),
    });
  }
  return sizes;
}

export async function readStorageReport(scope: StorageScope = globalThis): Promise<StorageReport> {
  const estimate = await ask(() => scope.navigator?.storage?.estimate?.());
  return {
    usageBytes: estimate?.usage ?? null,
    quotaBytes: estimate?.quota ?? null,
    persisted: await ask(() => scope.navigator?.storage?.persisted?.()),
    caches: await ask(() => (scope.caches ? cacheSizes(scope.caches) : undefined)),
  };
}

export async function removeAssetCache(
  id: AssetCacheSpec['id'],
  scope: StorageScope = globalThis,
): Promise<boolean> {
  const spec = ASSET_CACHE_SPECS.find((s) => s.id === id);
  if (!spec) return false;
  return (await ask(() => scope.caches?.delete(spec.cacheName))) ?? false;
}

/** Asks the browser not to clear this site's data when space runs low. */
export async function requestPersistentStorage(scope: StorageScope = globalThis): Promise<boolean> {
  return (await ask(() => scope.navigator?.storage?.persist?.())) ?? false;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  const step = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length);
  return `${(bytes / 1024 ** step).toFixed(1)} ${units[step - 1]}`;
}
