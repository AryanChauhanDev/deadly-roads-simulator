/**
 * The files that are downloaded on demand and kept, and the cache for each.
 * Read by the build (vite.config.ts) and by the storage panel. Only these
 * caches may ever be removed: saves are not in any of them.
 */
export interface AssetCacheSpec {
  id: 'models' | 'textures' | 'pictures';
  cacheName: string;
  /** Folder under public/. */
  dir: string;
  extensions: readonly string[];
  /** Upper bound only; a new version of a file replaces its old one. */
  maxEntries: number;
  label: string;
}

export const ASSET_CACHE_SPECS: readonly AssetCacheSpec[] = [
  {
    id: 'models',
    // The name players already have, so that unchanged downloads are kept.
    cacheName: 'dr-fleet-assets-v1',
    dir: 'models',
    extensions: ['glb', 'png', 'jpg', 'webp'],
    maxEntries: 600,
    label: 'Downloaded vehicle models',
  },
  {
    id: 'textures',
    cacheName: 'dr-textures-v1',
    dir: 'textures',
    extensions: ['png', 'jpg', 'webp'],
    maxEntries: 200,
    label: 'Terrain textures',
  },
  {
    id: 'pictures',
    cacheName: 'dr-thumbs-v1',
    dir: 'fleet/thumbs',
    extensions: ['webp'],
    maxEntries: 600,
    label: 'Garage pictures',
  },
];
