import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { copyHavokWasm } from './scripts/copy-havok-wasm.mjs';
import { buildSwAssetsScript, runtimeCachingRules } from './scripts/asset-versions.mjs';
import { singleHavokWasmPlugin } from './scripts/single-havok-wasm.mjs';
import { ASSET_CACHE_SPECS } from './src/pwa/assetCacheList.ts';

const local = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

// Content hashes of the on-demand files, taken when the config is loaded.
const swAssets = buildSwAssetsScript(
  local('./public'),
  ASSET_CACHE_SPECS,
  readFileSync(local('./src/pwa/swAssets.js'), 'utf8'),
);

function swAssetsPlugin(): Plugin {
  return {
    name: 'deadly-roads-sw-assets',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: swAssets.fileName, source: swAssets.source });
    },
  };
}

function havokWasmCopyPlugin(): Plugin {
  return {
    name: 'deadly-roads-havok-wasm-copy',
    buildStart() {
      copyHavokWasm();
    },
    configureServer() {
      copyHavokWasm();
    },
  };
}

export default defineConfig({
  plugins: [
    havokWasmCopyPlugin(),
    singleHavokWasmPlugin(),
    swAssetsPlugin(),
    react(),
    VitePWA({
      registerType: 'prompt',
      // Registration is manual (src/pwa/registerServiceWorker.ts): a new
      // version waits until the player accepts it or the game is started again.
      injectRegister: false,
      // Icons and the WASM are already listed by globPatterns below.
      includeManifestIcons: false,
      manifest: {
        name: 'DEADLY ROADS: World Truck & Bus Simulator',
        short_name: 'Deadly Roads',
        description: 'Extreme Himalayan single-lane off-road truck and mountain bus simulator with Havok physics and autonomous living-world AI.',
        theme_color: '#111317',
        background_color: '#0b0d10',
        display: 'standalone',
        orientation: 'any',
        start_url: '.',
        scope: '.',
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: 'icons/icon-192.svg',
            sizes: '192x192',
            type: 'image/svg+xml',
            purpose: 'any',
          },
          {
            src: 'icons/icon-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
      workbox: {
        // A new worker must not take over, or delete the old files, under a
        // running game. It does so on request or once every tab is closed.
        skipWaiting: false,
        // Only matters once it is active: the first visit is cached at once.
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,svg,png,wasm,webmanifest}'],
        // Models, textures and garage pictures are cached when first used.
        globIgnores: ['**/models/**', '**/textures/**', '**/fleet/**', 'sw-assets.*.js'],
        importScripts: [swAssets.fileName],
        runtimeCaching: runtimeCachingRules(ASSET_CACHE_SPECS),
      },
    }),
  ],
  optimizeDeps: {
    exclude: ['@babylonjs/havok'],
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 3500,
  },
});
