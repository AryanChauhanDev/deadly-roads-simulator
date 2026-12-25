// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SaveManager } from '../../src/storage/SaveManager.ts';

const store = () => {
  const data = new Map<string, unknown>();
  return { get: async <T,>(k: string) => (data.get(k) ?? null) as T | null, put: async (k: string, v: unknown) => { data.set(k, structuredClone(v)); },
    delete: async (k: string) => { data.delete(k); } };
};

describe('graphics preset chosen on a phone', () => {
  afterEach(() => { vi.restoreAllMocks(); window.localStorage.clear(); });

  it('survives a reload when a new player picks High', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 14; Pixel 7) Mobile');
    const shared = store();
    const manager = new SaveManager(shared as never);
    const fresh = await manager.load();
    await manager.save({ ...fresh, selectedPreset: 'High' });
    expect((await new SaveManager(shared as never).load()).selectedPreset).toBe('High');
  });
});
