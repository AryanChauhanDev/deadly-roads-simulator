import { afterEach, expect, it, vi } from 'vitest';
import { ProceduralAudioEngine } from '../../src/audio/ProceduralAudioEngine.ts';

afterEach(() => vi.restoreAllMocks());

/** The loudness of every impact that is actually played. */
function play(hits: { atMs: number; loudness: number }[]): number[] {
  const played: number[] = [];
  const param = () => ({ setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} });
  const node = () => ({ connect: () => {}, start: () => {}, stop: () => {}, frequency: param(), Q: param(), gain: param(), type: '', buffer: null });
  const ctx = {
    currentTime: 0, createGain: node, createBufferSource: node, createBiquadFilter: node,
    createOscillator: () => ({ ...node(), frequency: { ...param(), setValueAtTime: (hz: number) => played.push(+((hz - 115) / 45).toFixed(2)) } }),
  };
  const audio = new ProceduralAudioEngine();
  Object.assign(audio, { ctx, initialized: true, noiseBuffer: {}, dryBus: node() });
  const clock = vi.spyOn(performance, 'now');
  for (const hit of hits) {
    clock.mockReturnValue(1000 + hit.atMs);
    audio.triggerImpact(hit.loudness);
  }
  return played;
}

it('lets a crash be heard right after the scrape that began it', () => {
  // Measured in the game: a loaded truck brushing the rock, then hitting it 65 ms later.
  expect(play([{ atMs: 0, loudness: 0.3 }, { atMs: 65, loudness: 0.67 }])).toEqual([0.3, 0.67]);
});

it('does not rattle while one crash settles', () => {
  expect(play([{ atMs: 0, loudness: 0.7 }, { atMs: 50, loudness: 0.5 }, { atMs: 100, loudness: 0.72 }, { atMs: 200, loudness: 0.4 }])).toEqual([0.7, 0.4]);
});
