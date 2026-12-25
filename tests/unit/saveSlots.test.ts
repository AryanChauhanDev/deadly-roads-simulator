import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IndexedDbStore } from '../../src/storage/IndexedDbStore.ts';
import { SaveManager } from '../../src/storage/SaveManager.ts';
import { activeSlot, freeSlot, listSlots, slotKey, switchToSlot } from '../../src/storage/saveSlots.ts';

let n = 0;
const freshStore = () => new IndexedDbStore(`slots-test-${n++}`);

describe('save slots', () => {
  beforeEach(() => window.localStorage.clear());

  it('keeps the existing save in slot 1 under its old key', () => {
    expect(slotKey(1)).toBe('primary-save');
    expect(activeSlot()).toBe(1);
  });

  it('never offers an occupied or damaged slot for a new game', async () => {
    const store = freshStore();
    await store.put(slotKey(2), { garbage: true });
    await store.put(`${slotKey(3)}:backup`, { garbage: true });
    expect(await freeSlot(store)).toBe(4);
    await store.put(slotKey(4), { garbage: true });
    expect(await freeSlot(store)).toBeNull();
  });

  it('starting a new game leaves the old save untouched', async () => {
    const store = freshStore();
    const first = new SaveManager(store);
    const game = await first.load();
    game.credits = 4321;
    await first.save(game);

    switchToSlot(2, 'himalayan-pass');
    const second = new SaveManager(store);
    const fresh = await second.load();
    expect(fresh.credits).not.toBe(4321);
    await second.save(fresh);

    const slots = await listSlots(store);
    expect(slots[0].credits).toBe(4321);
    expect(slots[1].occupied).toBe(true);
  });

  it('remembers the region of each slot', () => {
    window.localStorage.setItem('dr-selected-level', 'snow-summit');
    switchToSlot(2, 'snow-summit');
    expect(window.localStorage.getItem('dr-selected-level')).toBe('himalayan-pass');
    switchToSlot(1, 'himalayan-pass');
    expect(window.localStorage.getItem('dr-selected-level')).toBe('snow-summit');
  });
});
