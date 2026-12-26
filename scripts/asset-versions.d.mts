import type { AssetCacheSpec } from '../src/pwa/assetCacheList.ts';

export function collectAssetVersions(publicDir: string, specs: readonly AssetCacheSpec[]): Record<string, string>;

export function buildSwAssetsScript(
  publicDir: string,
  specs: readonly AssetCacheSpec[],
  runtimeSource: string,
): { fileName: string; source: string };

export function runtimeCachingRules(specs: readonly AssetCacheSpec[]): Array<{
  urlPattern: RegExp;
  handler: 'CacheFirst';
  options: {
    cacheName: string;
    fetchOptions: RequestInit;
    plugins: Array<Record<string, (args: never) => Promise<never>>>;
    expiration: { maxEntries: number; purgeOnQuotaError: boolean };
  };
}>;
