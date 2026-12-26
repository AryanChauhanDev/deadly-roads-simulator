/**
 * What this browser can do, found by looking for each API itself rather than by
 * reading the browser's name. An API being present does not promise the device
 * will grant it: a WebGPU adapter or storage persistence can still be refused.
 */
export interface PlatformCapabilities {
  storageEstimate: boolean;
  storagePersistence: boolean;
  serviceWorker: boolean;
  cacheStorage: boolean;
  /** Origin private file system. */
  opfs: boolean;
  webgpu: boolean;
  webgl2: boolean;
  crossOriginIsolated: boolean;
  workers: boolean;
  offscreenCanvas: boolean;
}

/** `scope` is the global object; tests pass their own. Never throws. */
export function detectPlatformCapabilities(scope: object = globalThis): PlatformCapabilities {
  // Some browsers throw on mere access, in private windows or sandboxed frames.
  const has = (probe: (global: any) => unknown): boolean => {
    try {
      return Boolean(probe(scope));
    } catch {
      return false;
    }
  };
  const isFunction = (value: unknown) => typeof value === 'function';

  return {
    storageEstimate: has((g) => isFunction(g.navigator?.storage?.estimate)),
    storagePersistence: has(
      (g) => isFunction(g.navigator?.storage?.persist) && isFunction(g.navigator?.storage?.persisted),
    ),
    serviceWorker: has((g) => g.navigator?.serviceWorker),
    cacheStorage: has((g) => isFunction(g.caches?.open)),
    opfs: has((g) => isFunction(g.navigator?.storage?.getDirectory)),
    webgpu: has((g) => isFunction(g.navigator?.gpu?.requestAdapter)),
    webgl2: has((g) => {
      const context = g.document?.createElement('canvas').getContext('webgl2');
      // Browsers allow only a few live contexts; give this one back.
      context?.getExtension('WEBGL_lose_context')?.loseContext();
      return context;
    }),
    crossOriginIsolated: has((g) => g.crossOriginIsolated === true),
    workers: has((g) => isFunction(g.Worker)),
    offscreenCanvas: has((g) => isFunction(g.OffscreenCanvas)),
  };
}
