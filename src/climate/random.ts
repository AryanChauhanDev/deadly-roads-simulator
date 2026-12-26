/** Integer hashing only, so a timeline replays the same on every machine. */
export function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mix(x: number): number {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return x ^ (x >>> 16);
}

/** Uniform in [0, 1), fixed by its three inputs: any index can be asked for directly. */
export function randomAt(seed: number, stream: number, index: number): number {
  return (mix(mix(mix(seed) ^ stream) ^ index) >>> 0) / 4294967296;
}

export function smoothstep01(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

/** Smooth noise in [-1, 1] that takes a new value every `periodH` hours. */
export function smoothNoise(seed: number, stream: number, hours: number, periodH: number): number {
  const x = hours / periodH;
  const i = Math.floor(x);
  const a = randomAt(seed, stream, i);
  const b = randomAt(seed, stream, i + 1);
  return (a + (b - a) * smoothstep01(x - i)) * 2 - 1;
}
