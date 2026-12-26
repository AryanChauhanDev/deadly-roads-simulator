// Runs inside the service worker, not in the page. The build puts two lines in
// front of this file: self.__drAssetVersions ({ 'models/x.glb': hash }) and
// self.__drAssetCaches (cache names). A worker therefore always serves the
// files of its own build, so a running game keeps its versions until the new
// worker takes over.
(() => {
  const versions = self.__drAssetVersions;
  const cacheNames = self.__drAssetCaches;

  const pathOf = (url) => {
    const asked = new URL(url);
    const scope = new URL(self.registration.scope);
    if (asked.origin !== scope.origin || !asked.pathname.startsWith(scope.pathname)) return null;
    return decodeURIComponent(asked.pathname.slice(scope.pathname.length));
  };

  /** The cache key carries the content hash: same content, same key, no download. */
  const key = (url) => {
    const version = versions[pathOf(url)];
    if (!version) return url;
    const keyed = new URL(url);
    keyed.search = `?h=${version}`;
    return keyed.href;
  };

  const hashOf = async (response) => {
    const digest = await crypto.subtle.digest('SHA-256', await response.arrayBuffer());
    return Array.from(new Uint8Array(digest).slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
  };

  /** What may be stored: a complete, successful download of this build's file. */
  const intact = async (url, response) => {
    if (response.status !== 200) return null;
    const version = versions[pathOf(url)];
    if (!version) return response;
    return (await hashOf(response.clone())) === version ? response : null;
  };

  const dropOtherVersions = async (cacheName, storedUrl) => {
    const cache = await caches.open(cacheName);
    const path = new URL(storedUrl).pathname;
    for (const request of await cache.keys()) {
      if (request.url !== storedUrl && new URL(request.url).pathname === path) await cache.delete(request);
    }
  };

  // Removes versions this build does not use. Files stored before versions
  // existed are kept when their content is still current.
  const tidy = async () => {
    for (const name of cacheNames) {
      if (!(await caches.has(name))) continue;
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const path = pathOf(request.url);
        // Outside this scope it belongs to another copy of the game on this site.
        if (path === null) continue;
        const version = versions[path];
        if (version && request.url === key(request.url)) continue;
        if (version && !new URL(request.url).search) {
          const response = await cache.match(request, { ignoreVary: true });
          if (response && (await hashOf(response.clone())) === version) {
            await cache.put(key(request.url), response);
          }
        }
        await cache.delete(request);
      }
    }
  };

  self.drAssets = { key, intact, dropOtherVersions };
  self.addEventListener('activate', (event) => {
    // A failed clean-up must not stop the new version from starting.
    event.waitUntil(tidy().catch(() => undefined));
  });
})();
