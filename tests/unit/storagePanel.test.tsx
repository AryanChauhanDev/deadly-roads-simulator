/** The Settings storage panel, driven by clicks against real stores. */
import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoragePanel } from '../../src/ui/storage/StoragePanel.tsx';
import { IndexedDbStore } from '../../src/storage/IndexedDbStore.ts';
import { SaveManager } from '../../src/storage/SaveManager.ts';
import { exportSave } from '../../src/storage/saveTransfer.ts';
import { FakeCacheStorage } from '../support/fakeCacheStorage.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let n = 0;

beforeEach(() => {
  window.localStorage.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const byId = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
const click = async (id: string) => {
  const element = byId(id);
  if (!element) throw new Error(`no ${id} in: ${host.textContent}`);
  await act(async () => { element.click(); });
  await settle();
};

async function storeWith(credits: number) {
  const store = new IndexedDbStore(`panel-test-${n++}`);
  const manager = new SaveManager(store);
  const game = await manager.load();
  game.credits = credits;
  await manager.save(game);
  return store;
}

async function chooseFile(text: string) {
  const input = byId('storage-import-file') as HTMLInputElement;
  const file = { name: 'save.json', size: text.length, text: async () => text };
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  await settle();
}

async function caches() {
  const storage = new FakeCacheStorage();
  await (await storage.open('dr-fleet-assets-v1')).put('https://g.test/models/a.glb', new Response('x'.repeat(2048)));
  return storage;
}

describe('StoragePanel', () => {
  it('shows real sizes and removes downloaded models after a second click', async () => {
    const storage = await caches();
    const scope = {
      caches: storage as unknown as CacheStorage,
      navigator: {
        storage: {
          estimate: async () => ({ usage: 5 * 1024 * 1024, quota: 1024 ** 3 }),
          persisted: async () => false,
          persist: async () => true,
        } as unknown as StorageManager,
      },
    };
    await act(async () => root.render(<StoragePanel scope={scope} store={await storeWith(1)} />));
    await settle();
    expect(byId('storage-usage')?.textContent).toContain('5.0 MB of 1.0 GB');
    expect(byId('storage-cache-models')?.textContent).toContain('1 file · 2.0 KB');

    await click('storage-remove-models');
    expect(await storage.has('dr-fleet-assets-v1')).toBe(true);
    await click('storage-remove-models');
    expect(await storage.has('dr-fleet-assets-v1')).toBe(false);
    expect(byId('storage-cache-models')?.textContent).toContain('0 files');

    await click('storage-persist');
    expect(host.textContent).toContain('will not clear it on its own');
  });

  it('says what it cannot know instead of showing numbers', async () => {
    await act(async () => root.render(<StoragePanel scope={{ navigator: {} }} store={await storeWith(1)} />));
    await settle();
    expect(byId('storage-usage')?.textContent).toContain('does not report');
    expect(byId('storage-persist')).toBeNull();
    expect(byId('storage-remove-models')).toBeNull();
  });

  it('imports only after confirmation, then restarts in the region of the file', async () => {
    const file = await exportSave(await storeWith(4321), 1, 'sach-pass');
    const store = await storeWith(10);
    const navigate = vi.fn();
    await act(async () => root.render(<StoragePanel scope={{ navigator: {} }} store={store} navigate={navigate} />));
    await settle();

    await chooseFile('{"nope":1}');
    expect(byId('storage-backup-message')?.textContent).toMatch(/not a Deadly Roads save/i);
    expect(byId('storage-import-confirm')).toBeNull();

    await chooseFile(file!.text);
    expect(host.textContent).toContain('4321');
    expect(navigate).not.toHaveBeenCalled();
    expect((await new SaveManager(store).load()).credits).toBe(10);

    await click('storage-import-confirm');
    expect(navigate).toHaveBeenCalledOnce();
    expect(new URL(navigate.mock.calls[0][0]).searchParams.get('level')).toBe('sach-pass');
    expect(window.localStorage.getItem('dr-last-booted-level')).toBe('sach-pass');
    expect((await new SaveManager(store).load()).credits).toBe(4321);
  });
});
