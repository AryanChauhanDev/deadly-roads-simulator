// The game loads Havok's WASM from public/wasm (locateFile in GameController),
// which dev mode and the tests also use. Havok's own loader still names a
// second copy next to itself, so Vite would ship the same 2 MB twice.
const OWN_URL = /new URL\(\s*["']HavokPhysics\.wasm["']\s*,\s*import\.meta\.url\s*\)/g;

/** The loader code with its fallback pointed at the public copy, or null if not found. */
export function rewriteHavokWasmUrl(code) {
  if (!code.match(OWN_URL)) return null;
  // Built chunks are in assets/, one level below wasm/.
  return code.replace(OWN_URL, 'new URL(/* @vite-ignore */ "../wasm/HavokPhysics.wasm",import.meta.url)');
}

export function singleHavokWasmPlugin() {
  return {
    name: 'deadly-roads-single-havok-wasm',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('@babylonjs/havok/') || !id.endsWith('.js')) return null;
      const rewritten = rewriteHavokWasmUrl(code);
      return rewritten === null ? null : { code: rewritten, map: null };
    },
    generateBundle(_options, bundle) {
      const copy = Object.keys(bundle).find((name) => /HavokPhysics.*\.wasm$/.test(name));
      if (copy) this.error(`A second Havok WASM would ship (${copy}); see scripts/single-havok-wasm.mjs.`);
    },
  };
}
