// Build side of the on-demand caches: a content hash per file, the service
// worker script that carries them, and the Workbox rules that use it.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const hash = (data) => createHash('sha256').update(data).digest('hex').slice(0, 16);
const extensionPattern = (spec) => `\\.(?:${spec.extensions.join('|')})`;

/** { 'models/trucks/x.glb': hash } for every on-demand file under public/. */
export function collectAssetVersions(publicDir, specs) {
  const versions = {};
  const walk = (dir, pattern) => {
    if (!existsSync(join(publicDir, dir))) return;
    for (const entry of readdirSync(join(publicDir, dir), { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(path, pattern);
      else if (pattern.test(entry.name)) versions[path] = hash(readFileSync(join(publicDir, path)));
    }
  };
  for (const spec of specs) walk(spec.dir, new RegExp(`${extensionPattern(spec)}$`, 'i'));
  return Object.fromEntries(Object.entries(versions).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/**
 * The script the worker imports. Its name changes with its content, so a build
 * that changed only a model still produces a different service worker.
 */
export function buildSwAssetsScript(publicDir, specs, runtimeSource) {
  const source = [
    `self.__drAssetVersions=${JSON.stringify(collectAssetVersions(publicDir, specs))};`,
    `self.__drAssetCaches=${JSON.stringify(specs.map((spec) => spec.cacheName))};`,
    runtimeSource,
  ].join('\n');
  return { fileName: `sw-assets.${hash(source)}.js`, source };
}

// Workbox copies these functions into sw.js as text, so they may only use
// globals. self.drAssets comes from src/pwa/swAssets.js.
const versioned = {
  cacheKeyWillBeUsed: async ({ request }) => self.drAssets.key(request.url),
  cacheWillUpdate: async ({ request, response }) => self.drAssets.intact(request.url, response),
  cacheDidUpdate: async ({ cacheName, request }) => self.drAssets.dropOtherVersions(cacheName, request.url),
};

export function runtimeCachingRules(specs) {
  return specs.map((spec) => ({
    urlPattern: new RegExp(`/${spec.dir}/[^?#]+${extensionPattern(spec)}(?:\\?|$)`, 'i'),
    handler: 'CacheFirst',
    options: {
      cacheName: spec.cacheName,
      // On a miss, ask the server again rather than take an old HTTP-cache copy.
      fetchOptions: { cache: 'no-cache' },
      plugins: [versioned],
      // Only the asset cache is emptied when the browser runs out of space.
      expiration: { maxEntries: spec.maxEntries, purgeOnQuotaError: true },
    },
  }));
}
