// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { rewriteHavokWasmUrl } from '../../scripts/single-havok-wasm.mjs';

describe('one physics WASM in the build', () => {
  const source = readFileSync('node_modules/@babylonjs/havok/lib/esm/HavokPhysics_es.js', 'utf8');

  it('points the installed Havok loader at the public copy, so no second copy is emitted', () => {
    const out = rewriteHavokWasmUrl(source);
    expect(out).not.toBeNull();
    // Vite emits an asset for every plain new URL("x", import.meta.url).
    expect(out).not.toMatch(/new URL\(\s*["']HavokPhysics\.wasm["']/);
    expect(out).toContain('new URL(/* @vite-ignore */ "../wasm/HavokPhysics.wasm",import.meta.url)');
  });

  it('reports code it does not recognise instead of passing it through', () => {
    expect(rewriteHavokWasmUrl('export default 1;')).toBeNull();
  });
});
