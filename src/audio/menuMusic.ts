/**
 * Original procedural menu ambience: four slow chords of detuned triangle voices.
 * shortcut: synthesized placeholder, replace with a composed and licensed score.
 */
const CHORDS_HZ = [
  [73.4, 146.8, 220.0, 293.7], // D
  [58.3, 116.5, 233.1, 293.7], // Bb
  [65.4, 130.8, 196.0, 329.6], // C
  [55.0, 110.0, 220.0, 261.6], // Am
];
const CHORD_S = 7;

/** Starts the loop and returns a stop function. Safe no-op without Web Audio. */
export function startMenuMusic(isMuted: () => boolean): () => void {
  const Ctor = typeof window === 'undefined' ? undefined : window.AudioContext;
  if (!Ctor) return () => undefined;
  const ctx = new Ctor();
  const master = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  master.gain.value = 0;
  filter.connect(master).connect(ctx.destination);
  const voices = CHORDS_HZ[0].map((hz, i) => {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = hz;
    osc.detune.value = i % 2 ? 6 : -6;
    osc.connect(filter);
    osc.start();
    return osc;
  });
  let chord = 0;
  let age = 0;
  const tick = () => {
    master.gain.setTargetAtTime(isMuted() ? 0 : 0.035, ctx.currentTime, 1.2);
    age += 0.5;
    if (age < CHORD_S) return;
    age = 0;
    chord = (chord + 1) % CHORDS_HZ.length;
    voices.forEach((v, i) => v.frequency.setTargetAtTime(CHORDS_HZ[chord][i], ctx.currentTime, 0.9));
  };
  const timer = window.setInterval(tick, 500);
  // Browsers only allow sound after a gesture.
  const unlock = () => void ctx.resume().catch(() => undefined);
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  unlock();
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
    void ctx.close().catch(() => undefined);
  };
}
