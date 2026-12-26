import { describe, expect, it, vi } from 'vitest';
import { detectPlatformCapabilities } from '../../src/platform/capabilities.ts';

const nothing = {
  storageEstimate: false,
  storagePersistence: false,
  serviceWorker: false,
  cacheStorage: false,
  opfs: false,
  webgpu: false,
  webgl2: false,
  crossOriginIsolated: false,
  workers: false,
  offscreenCanvas: false,
};

describe('platform detection', () => {
  it('reports what the APIs offer and hands the test WebGL context back', () => {
    const loseContext = vi.fn();
    const fn = () => undefined;
    const found = detectPlatformCapabilities({
      navigator: {
        storage: { estimate: fn, persist: fn, persisted: fn, getDirectory: fn },
        serviceWorker: {},
        gpu: { requestAdapter: fn },
      },
      caches: { open: fn },
      document: {
        createElement: () => ({ getContext: () => ({ getExtension: () => ({ loseContext }) }) }),
      },
      crossOriginIsolated: true,
      Worker: class {},
      OffscreenCanvas: class {},
    });
    expect(found).toEqual(Object.fromEntries(Object.keys(nothing).map((key) => [key, true])));
    expect(loseContext).toHaveBeenCalledOnce();
  });

  it('answers false, without throwing, where APIs are missing or refuse access', () => {
    expect(detectPlatformCapabilities({})).toEqual(nothing);
    const hostile = new Proxy(
      {},
      {
        get: () => {
          throw new Error('SecurityError');
        },
        has: () => {
          throw new Error('SecurityError');
        },
      },
    );
    expect(detectPlatformCapabilities(hostile)).toEqual(nothing);
    expect(detectPlatformCapabilities({ navigator: hostile, document: hostile })).toEqual(nothing);
  });
});
