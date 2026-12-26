// @vitest-environment node
/**
 * Versioned on-demand caching, run through the real Workbox CacheFirst strategy
 * with the same plugins and service-worker code that the build ships.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  buildSwAssetsScript,
  collectAssetVersions,
  runtimeCachingRules,
} from '../../scripts/asset-versions.mjs';
import { ASSET_CACHE_SPECS } from '../../src/pwa/assetCacheList.ts';
import { FakeCacheStorage } from '../support/fakeCacheStorage.ts';

const SCOPE = 'https://game.test/app/';
const MODEL = 'models/trucks/a.glb';
const OTHER = 'models/buses/b.glb';
const RUNTIME = readFileSync('src/pwa/swAssets.js', 'utf8');

const publicDir = mkdtempSync(join(tmpdir(), 'dr-assets-'));
const put = (path: string, body: string) => {
  mkdirSync(dirname(join(publicDir, path)), { recursive: true });
  writeFileSync(join(publicDir, path), body);
};

/** What the web server holds: the current content of public/. */
const served = new Map<string, string>();
const deploy = (path: string, body: string) => {
  put(path, body);
  served.set(path, body);
};

// Workbox checks the event classes a worker has and Node does not.
class WorkerEvent {
  waitUntil(): void {}
}

const downloads: string[] = [];
const caches = new FakeCacheStorage();
const activations: Promise<unknown>[] = [];
const activateListeners: Array<(event: { waitUntil(p: Promise<unknown>): void }) => void> = [];

const swSelf: Record<string, unknown> = {
  registration: { scope: SCOPE },
  location: new URL(`${SCOPE}sw.js`),
  caches,
  addEventListener: (type: string, listener: (typeof activateListeners)[number]) => {
    if (type === 'activate') activateListeners.push(listener);
  },
};

beforeAll(() => {
  Object.assign(globalThis, {
    self: swSelf,
    location: swSelf.location,
    caches,
    ExtendableEvent: WorkerEvent,
    FetchEvent: class extends WorkerEvent {},
    fetch: async (input: Request | string) => {
      const url = new URL(typeof input === 'string' ? input : input.url);
      const path = url.pathname.replace('/app/', '');
      downloads.push(path);
      const body = served.get(path);
      return body === undefined ? new Response('missing', { status: 404 }) : new Response(body);
    },
  });
});

afterAll(() => rmSync(publicDir, { recursive: true, force: true }));

/** Installs and activates the worker that a build of the current public/ ships. */
async function activateNewWorker(): Promise<void> {
  const script = buildSwAssetsScript(publicDir, ASSET_CACHE_SPECS, RUNTIME);
  activateListeners.length = 0;
  new Function('self', 'caches', script.source)(swSelf, caches);
  activations.length = 0;
  for (const listener of activateListeners) listener({ waitUntil: (p) => activations.push(p) });
  await Promise.all(activations);
}

/** A page request, answered the way the generated worker answers it. */
async function request(path: string): Promise<string> {
  const { CacheFirst } = await import('workbox-strategies');
  const url = `${SCOPE}${path}`;
  const rule = runtimeCachingRules(ASSET_CACHE_SPECS).find((r) => r.urlPattern.test(url));
  if (!rule) throw new Error(`no caching rule for ${path}`);
  const strategy = new CacheFirst({ cacheName: rule.options.cacheName, plugins: rule.options.plugins });
  const event = new WorkerEvent();
  const [response, done] = strategy.handleAll({ request: new Request(url), event: event as never });
  const body = await (await response).text();
  await done;
  return body;
}

const stored = async (name = 'dr-fleet-assets-v1') =>
  (await (await caches.open(name)).keys()).map((r) => r.url.replace(SCOPE, '')).sort();

describe('content versions', () => {
  it('lists on-demand files only and changes a version only when the content changes', () => {
    put(MODEL, 'one');
    put(OTHER, 'two');
    put('textures/cc0/mud.jpg', 'jpg');
    put('fleet/thumbs/a.webp', 'webp');
    put('models/catalog.json', '{}');
    put('wasm/HavokPhysics.wasm', 'wasm');
    const first = collectAssetVersions(publicDir, ASSET_CACHE_SPECS);
    expect(Object.keys(first).sort()).toEqual([
      'fleet/thumbs/a.webp',
      OTHER,
      MODEL,
      'textures/cc0/mud.jpg',
    ].sort());
    const name = buildSwAssetsScript(publicDir, ASSET_CACHE_SPECS, RUNTIME).fileName;
    expect(collectAssetVersions(publicDir, ASSET_CACHE_SPECS)).toEqual(first);
    expect(buildSwAssetsScript(publicDir, ASSET_CACHE_SPECS, RUNTIME).fileName).toBe(name);

    put(MODEL, 'one, rebuilt');
    const second = collectAssetVersions(publicDir, ASSET_CACHE_SPECS);
    expect(second[MODEL]).not.toBe(first[MODEL]);
    expect(second[OTHER]).toBe(first[OTHER]);
    // A new worker file name is what makes the browser notice a model-only update.
    expect(buildSwAssetsScript(publicDir, ASSET_CACHE_SPECS, RUNTIME).fileName).not.toBe(name);
  });
});

describe('on-demand cache across game updates', () => {
  it('downloads an unchanged file once and a changed file again', async () => {
    deploy(MODEL, 'model v1');
    deploy(OTHER, 'bus v1');
    await activateNewWorker();

    expect(await request(MODEL)).toBe('model v1');
    expect(await request(OTHER)).toBe('bus v1');
    expect(await request(MODEL)).toBe('model v1');
    expect(downloads).toEqual([MODEL, OTHER]);
    expect((await stored()).every((key) => /\.glb\?h=[0-9a-f]{16}$/.test(key))).toBe(true);

    downloads.length = 0;
    deploy(MODEL, 'model v2');
    await activateNewWorker();

    expect(await request(MODEL)).toBe('model v2');
    expect(await request(OTHER)).toBe('bus v1');
    expect(downloads).toEqual([MODEL]);
    expect(await stored()).toHaveLength(2);
  });

  it('keeps unchanged downloads of the old unversioned cache and drops stale ones', async () => {
    await caches.delete('dr-fleet-assets-v1');
    const legacy = await caches.open('dr-fleet-assets-v1');
    await legacy.put(`${SCOPE}${OTHER}`, new Response('bus v1'));
    await legacy.put(`${SCOPE}${MODEL}`, new Response('model v1, outdated'));
    await legacy.put(`${SCOPE}models/trucks/removed.glb`, new Response('gone'));
    deploy(MODEL, 'model v3');
    deploy(OTHER, 'bus v1');
    downloads.length = 0;
    await activateNewWorker();

    expect((await stored()).map((key) => key.split('?')[0])).toEqual([OTHER]);
    expect(await request(OTHER)).toBe('bus v1');
    expect(downloads).toEqual([]);
    expect(await request(MODEL)).toBe('model v3');
    expect(downloads).toEqual([MODEL]);
  });

  it('leaves the downloads of another copy of the game on the same site alone', async () => {
    const cache = await caches.open('dr-fleet-assets-v1');
    const elsewhere = 'https://game.test/staging/models/trucks/a.glb?h=1';
    await cache.put(elsewhere, new Response('other copy'));
    await activateNewWorker();
    expect((await cache.keys()).map((r) => r.url)).toContain(elsewhere);
  });

  it('does not store a download that does not match this build', async () => {
    await caches.delete('dr-fleet-assets-v1');
    put(MODEL, 'model for this build');
    await activateNewWorker();
    // A newer deployment, or a cut-off transfer, answers with other bytes.
    served.set(MODEL, 'model for another build');
    expect(await request(MODEL)).toBe('model for another build');
    expect(await stored()).toEqual([]);
    served.set(MODEL, 'model for this build');
    expect(await request(MODEL)).toBe('model for this build');
    expect(await stored()).toHaveLength(1);
  });

  it('does not store an error page', async () => {
    await caches.delete('dr-fleet-assets-v1');
    await activateNewWorker();
    await request('models/trucks/not-there.glb');
    expect(await stored()).toEqual([]);
  });

  it('caches terrain textures and garage pictures in their own caches', async () => {
    deploy('textures/cc0/mud.jpg', 'mud');
    deploy('fleet/thumbs/a.webp', 'thumb');
    await activateNewWorker();
    downloads.length = 0;
    for (let i = 0; i < 2; i++) {
      await request('textures/cc0/mud.jpg');
      await request('fleet/thumbs/a.webp');
    }
    expect(downloads).toEqual(['textures/cc0/mud.jpg', 'fleet/thumbs/a.webp']);
    expect(await stored('dr-textures-v1')).toHaveLength(1);
    expect(await stored('dr-thumbs-v1')).toHaveLength(1);
  });
});
