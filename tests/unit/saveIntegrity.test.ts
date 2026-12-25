import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSaveGame, type SaveGameV1 } from '../../src/schemas/index.ts';
import { IndexedDbStore } from '../../src/storage/IndexedDbStore.ts';
import { SaveManager } from '../../src/storage/SaveManager.ts';

const KEY = 'slot';
const FALLBACK = `deadly-roads-fallback:${KEY}`;
let dbSeq = 0;
let store: IndexedDbStore;

const withCredits = (credits: number, savedAtIso = '2026-12-01T00:00:00.000Z'): SaveGameV1 => ({
  ...createDefaultSaveGame(),
  credits,
  savedAtIso,
});
/** A new game start on the same storage. */
const boot = () => new SaveManager(store, KEY);

beforeEach(() => {
  window.localStorage.clear();
  store = new IndexedDbStore(`save-integrity-${++dbSeq}`);
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await store.close();
});

describe('corrupt saves', () => {
  it('restores the previous good save instead of starting over', async () => {
    await store.put(KEY, withCredits(7000));
    const session = boot();
    await session.save(await session.load());
    await store.put(KEY, { ...withCredits(1), credits: Number.NaN });

    const next = boot();
    expect((await next.load()).credits).toBe(7000);
    expect(next.loadNotice).toMatch(/backup/i);
  });

  it('keeps the unreadable data aside so a new game does not erase it', async () => {
    const broken = { schemaVersion: 1, credits: 'lots' };
    await store.put(KEY, broken);
    const session = boot();
    expect((await session.load()).credits).toBe(2500);
    expect(session.loadNotice).toMatch(/new game/i);
    await session.save(createDefaultSaveGame());
    expect(await store.get(`${KEY}:quarantine`)).toEqual(broken);
  });

  it.each([
    ['position', { playerPose: { ...createDefaultSaveGame().playerPose, worldPos: { x: NaN, y: 0, z: 0 } } }],
    ['weather', { weather: 'lava' }],
    ['fuel', { vehicleFuelPct: { 'garuda-k650': 'full' } }],
    ['health', { vehicleHealth: { 'garuda-k650': null } }],
  ])('treats an invalid %s as corrupt', async (_name, patch) => {
    await store.put(KEY, { ...withCredits(4000), ...patch });
    const session = boot();
    expect((await session.load()).credits).toBe(2500);
  });

  it('refuses to write an invalid state over a good save', async () => {
    const session = boot();
    await session.save(withCredits(7000));
    await expect(session.save(withCredits(Number.NaN))).rejects.toThrow(/invalid/i);
    expect((await boot().load()).credits).toBe(7000);
  });
});

describe('saves from a newer game version', () => {
  it('stops the start and leaves the save untouched', async () => {
    const newer = { schemaVersion: 2, credits: 9 };
    await store.put(KEY, newer);
    await expect(boot().load()).rejects.toThrow(/newer version/i);
    expect(await store.get(KEY)).toEqual(newer);
  });
});

describe('storage failures', () => {
  it('uses the emergency copy when it is newer, and drops it after the next good save', async () => {
    await store.put(KEY, withCredits(100, '2026-12-01T00:00:00.000Z'));
    window.localStorage.setItem(FALLBACK, JSON.stringify(withCredits(900, '2026-12-02T00:00:00.000Z')));
    const session = boot();
    const loaded = await session.load();
    expect(loaded.credits).toBe(900);
    await session.save(loaded);
    expect(window.localStorage.getItem(FALLBACK)).toBeNull();
  });

  it('ignores an emergency copy that is older than the database', async () => {
    await store.put(KEY, withCredits(900, '2026-12-02T00:00:00.000Z'));
    window.localStorage.setItem(FALLBACK, JSON.stringify(withCredits(100, '2026-12-01T00:00:00.000Z')));
    expect((await boot().load()).credits).toBe(900);
  });

  it('reports a save that could not be stored anywhere', async () => {
    vi.stubGlobal('indexedDB', undefined);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    await expect(boot().save(withCredits(1))).rejects.toThrow();
  });
});

describe('reset', () => {
  it('is not undone by an old backup', async () => {
    const session = boot();
    await session.save(withCredits(7000));
    await session.save(withCredits(7100));
    await session.reset();
    await store.delete(KEY);
    expect((await boot().load()).credits).toBe(2500);
  });
});
