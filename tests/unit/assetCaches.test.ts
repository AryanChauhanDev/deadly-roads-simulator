/** Cache sizes and removal; removing downloads must never reach a save. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatBytes,
  readStorageReport,
  removeAssetCache,
  requestPersistentStorage,
} from '../../src/storage/assetCaches.ts';
import { IndexedDbStore } from '../../src/storage/IndexedDbStore.ts';
import { SaveManager } from '../../src/storage/SaveManager.ts';
import { FakeCacheStorage } from '../support/fakeCacheStorage.ts';

const GAME = 'workbox-precache-v2-https://game.test/';

async function filled() {
  const caches = new FakeCacheStorage();
  const models = await caches.open('dr-fleet-assets-v1');
  await models.put('https://game.test/models/a.glb?h=1', new Response('12345'));
  await models.put('https://game.test/models/b.glb?h=2', new Response('123'));
  await (await caches.open('dr-textures-v1')).put('https://game.test/textures/m.jpg', new Response('12'));
  await (await caches.open(GAME)).put('https://game.test/index.html', new Response('<html>'));
  await (await caches.open('another-app')).put('https://game.test/other', new Response('x'));
  return caches;
}

const scope = (caches: FakeCacheStorage, storage: Partial<StorageManager> = {}) => ({
  caches: caches as unknown as CacheStorage,
  navigator: { storage: storage as StorageManager },
});

describe('storage report', () => {
  it('counts the real bytes in each cache next to the browser usage and quota', async () => {
    const report = await readStorageReport(
      scope(await filled(), {
        estimate: async () => ({ usage: 4096, quota: 1_000_000 }),
        persisted: async () => false,
      }),
    );
    expect(report.usageBytes).toBe(4096);
    expect(report.quotaBytes).toBe(1_000_000);
    expect(report.persisted).toBe(false);
    expect(report.caches?.map((c) => [c.id, c.files, c.bytes, c.removable])).toEqual([
      ['game', 1, 6, false],
      ['models', 2, 8, true],
      ['textures', 1, 2, true],
      ['pictures', 0, 0, true],
    ]);
  });

  it('says unknown, not zero, where the browser reports nothing', async () => {
    const report = await readStorageReport({ navigator: {} });
    expect(report).toEqual({ usageBytes: null, quotaBytes: null, persisted: null, caches: null });
  });

  it('formats sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(58 * 1024 * 1024)).toBe('58.0 MB');
    expect(formatBytes(3 * 1024 ** 3)).toBe('3.0 GB');
  });
});

describe('removing downloads', () => {
  beforeEach(() => window.localStorage.clear());

  it('removes the chosen cache and leaves saves, other caches and settings alone', async () => {
    const store = new IndexedDbStore('cache-removal-test');
    const manager = new SaveManager(store);
    const game = await manager.load();
    game.credits = 7777;
    await manager.save(game);
    window.localStorage.setItem('dr-hud-prefs-v1', 'kept');
    const caches = await filled();
    const forget = vi.spyOn(indexedDB, 'deleteDatabase');

    for (const id of ['models', 'textures', 'pictures'] as const) await removeAssetCache(id, scope(caches));

    expect(await caches.keys()).toEqual([GAME, 'another-app']);
    expect((await new SaveManager(store).load()).credits).toBe(7777);
    expect(window.localStorage.getItem('dr-hud-prefs-v1')).toBe('kept');
    expect(forget).not.toHaveBeenCalled();
  });

  it('cannot be asked to remove anything but a downloaded-asset cache', async () => {
    const caches = await filled();
    const before = await caches.keys();
    expect(await removeAssetCache('game' as never, scope(caches))).toBe(false);
    expect(await removeAssetCache('another-app' as never, scope(caches))).toBe(false);
    expect(await caches.keys()).toEqual(before);
  });

  it('asks the browser to keep storage, and reports a refusal or a missing API', async () => {
    const caches = new FakeCacheStorage();
    expect(await requestPersistentStorage(scope(caches, { persist: async () => true }))).toBe(true);
    expect(await requestPersistentStorage(scope(caches, { persist: async () => false }))).toBe(false);
    expect(await requestPersistentStorage(scope(caches))).toBe(false);
  });
});
