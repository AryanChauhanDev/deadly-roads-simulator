/** Export and import of a save file, with the previous save kept for undo. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IndexedDbStore } from '../../src/storage/IndexedDbStore.ts';
import { SaveManager } from '../../src/storage/SaveManager.ts';
import {
  exportSave,
  parseSaveFile,
  readUndoableImport,
  serializeSaveFile,
  stageImportUndo,
  stageSaveImport,
} from '../../src/storage/saveTransfer.ts';

import { slotSwitchAddress } from '../../src/storage/saveSlots.ts';

let n = 0;
const freshStore = () => new IndexedDbStore(`transfer-test-${n++}`);

async function storeWith(credits: number, preset: 'Low' | 'Ultra' = 'Low') {
  const store = freshStore();
  const manager = new SaveManager(store);
  const game = await manager.load();
  game.credits = credits;
  game.selectedPreset = preset;
  game.completedMissionIds = [`mission-${credits}`];
  await manager.save(game);
  return store;
}

async function fileFrom(store: IndexedDbStore, levelId = 'sach-pass') {
  const file = await exportSave(store, 1, levelId);
  if (!file) throw new Error('nothing exported');
  return file;
}

const read = (text: string) => {
  const parsed = parseSaveFile(text);
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed;
};

const edit = (text: string, change: (file: Record<string, any>) => void) => {
  const file = JSON.parse(text);
  change(file);
  return JSON.stringify(file);
};

beforeEach(() => window.localStorage.clear());

describe('export', () => {
  it('writes the stored save with its region into a named file', async () => {
    const { fileName, text } = await fileFrom(await storeWith(1234));
    expect(fileName).toMatch(/^deadly-roads-save-slot1-\d{4}-\d{2}-\d{2}\.json$/);
    const parsed = read(text);
    expect(parsed.save.credits).toBe(1234);
    expect(parsed.save.completedMissionIds).toEqual(['mission-1234']);
    expect(parsed.levelId).toBe('sach-pass');
  });

  it('has nothing to export from an empty slot', async () => {
    expect(await exportSave(freshStore(), 1, 'sach-pass')).toBeNull();
  });
});

describe('refusing files', () => {
  const reasonFor = (text: string) => {
    const parsed = parseSaveFile(text);
    return parsed.ok ? 'accepted' : parsed.reason;
  };

  it('tells damaged, foreign and newer files apart', async () => {
    const { text } = await fileFrom(await storeWith(1234));
    expect(reasonFor(text.slice(0, text.length / 2))).toBe('damaged');
    expect(reasonFor('not a save at all')).toBe('foreign');
    expect(reasonFor('{"name":"package"}')).toBe('foreign');
    expect(reasonFor('[1,2]')).toBe('foreign');
    // A changed value no longer matches the checksum.
    expect(reasonFor(text.replace('"credits":1234', '"credits":999999'))).toBe('damaged');
    expect(reasonFor(edit(text, (f) => (f.formatVersion = 2)))).toBe('newer');
    expect(reasonFor(edit(text, (f) => (f.save.schemaVersion = 2)))).toBe('newer');
    expect(reasonFor('{"format":"deadly-roads-save","formatVersion":1}')).toBe('damaged');
    expect(reasonFor('x'.repeat(6 * 1024 * 1024))).toBe('foreign');
  });

  it('refuses a save missing progress even when its checksum is right', () => {
    // The loader would fill this up into a complete new game and wipe the player's progress.
    expect(reasonFor(serializeSaveFile({ schemaVersion: 1 } as never, 'sach-pass'))).toBe('damaged');
  });

  it('refuses a region this build does not have', async () => {
    const { text } = await fileFrom(await storeWith(1), 'a-map-from-the-future');
    expect(reasonFor(text)).toBe('newer');
  });
});

describe('import and undo', () => {
  it('replaces the save at the next start, keeps the old one, and can undo and redo', async () => {
    const source = read((await fileFrom(await storeWith(9000, 'Ultra'))).text);
    const store = await storeWith(100, 'Low');
    expect(await readUndoableImport(store, 1)).toBeNull();

    await stageSaveImport(store, 1, source, 'himalayan-pass');
    // A game that is still running may autosave before the reload.
    const running = new SaveManager(store);
    const late = await store.get<any>('primary-save');
    await store.put('primary-save', { ...late, credits: 150 });

    const loaded = await running.load();
    expect(loaded.credits).toBe(9000);
    expect(loaded.completedMissionIds).toEqual(['mission-9000']);
    // Picture settings belong to the device, not to the imported file.
    expect(loaded.selectedPreset).toBe('Low');
    expect(running.loadNotice).toMatch(/imported/i);
    expect((await readUndoableImport(store, 1))?.save.credits).toBe(150);
    expect((await readUndoableImport(store, 1))?.levelId).toBe('himalayan-pass');

    expect((await new SaveManager(store).load()).credits).toBe(9000);
    expect((await readUndoableImport(store, 1))?.save.credits).toBe(150);

    expect(await stageImportUndo(store, 1, 'sach-pass')).toBe('himalayan-pass');
    expect((await new SaveManager(store).load()).credits).toBe(150);
    expect((await readUndoableImport(store, 1))?.save.credits).toBe(9000);
  });

  it('keeps the previous save if the start is interrupted halfway through an import', async () => {
    const source = read((await fileFrom(await storeWith(9000))).text);
    const store = await storeWith(100);
    await stageSaveImport(store, 1, source, 'himalayan-pass');
    const pending = await store.get('primary-save:import-pending');
    await new SaveManager(store).load();
    // As if the tab closed after the write but before the staged file was cleared.
    await store.put('primary-save:import-pending', pending);
    await new SaveManager(store).load();
    expect((await readUndoableImport(store, 1))?.save.credits).toBe(100);
  });

  it('still imports, and still keeps the old save, when IndexedDB refuses writes', async () => {
    const old = read((await fileFrom(await storeWith(9000))).text);
    // The file is older than the save it replaces.
    old.save.savedAtIso = '2001-01-01T00:00:00.000Z';
    const store = await storeWith(100);
    await store.put('primary-save:before-import', { save: (await store.get('primary-save')), levelId: 'sach-pass' });
    await stageSaveImport(store, 1, old, 'himalayan-pass');
    const full = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      expect((await new SaveManager(store).load()).credits).toBe(9000);
      expect((await readUndoableImport(store, 1))?.save.credits).toBe(100);
    } finally {
      full.mockRestore();
    }
  });

  it('ignores a staged import that cannot be read and keeps the save', async () => {
    const store = await storeWith(100);
    await store.put('primary-save:import-pending', { save: { schemaVersion: 1, credits: 'lots' } });
    const manager = new SaveManager(store);
    expect((await manager.load()).credits).toBe(100);
    expect(manager.loadNotice).toMatch(/could not be read/i);
    expect(await store.get('primary-save:import-pending')).toBeNull();
  });

  it('does not offer to undo into an empty slot', async () => {
    const source = read((await fileFrom(await storeWith(9000))).text);
    const store = freshStore();
    await stageSaveImport(store, 1, source, 'himalayan-pass');
    expect((await new SaveManager(store).load()).credits).toBe(9000);
    expect(await readUndoableImport(store, 1)).toBeNull();
    expect(await stageImportUndo(store, 1, 'sach-pass')).toBeNull();
  });
});

describe('an import that cannot be written', () => {
  it('leaves the current save in place and lets the game start', async () => {
    const store = await storeWith(1234);
    const manager = new SaveManager(store);
    const current = await manager.load();
    await stageSaveImport(store, 1, { save: { ...current, credits: 9000 }, levelId: 'sach-pass' }, 'sach-pass');
    const put = store.put.bind(store);
    vi.spyOn(store, 'put').mockImplementation(async (key, value) => {
      if (key === 'primary-save') throw new DOMException('full', 'QuotaExceededError');
      await put(key, value);
    });

    const loaded = await manager.load();

    expect(loaded.credits).toBe(1234);
    expect(manager.loadNotice).toMatch(/not imported/);
  });
});

describe('the address after switching save slots', () => {
  it('drops the region in the address, so the slot opens where it was left', () => {
    expect(slotSwitchAddress('https://game.test/play/?level=sach-pass&x=1#menu')).toBe('https://game.test/play/?x=1');
  });
});
