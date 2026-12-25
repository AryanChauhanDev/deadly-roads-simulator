/**
 * Original menu score, synthesized in the browser: pad, bass, arpeggio and a lead line in D minor.
 * shortcut: no recorded instruments or mastering; swap in a produced track if the owner wants one.
 */
const CHORDS_HZ = [
  [73.4, 146.8, 220.0, 293.7], // D
  [58.3, 116.5, 233.1, 293.7], // Bb
  [65.4, 130.8, 196.0, 329.6], // C
  [55.0, 110.0, 220.0, 261.6], // Am
];
const CHORD_S = 8;
/** Lead line, one phrase per chord: [beat, frequency]. Original composition. */
const MELODY_HZ: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [[0, 440.0], [3, 587.3], [5, 554.4], [6, 440.0]],
  [[0, 466.2], [3, 587.3], [6, 349.2]],
  [[0, 392.0], [2, 523.3], [5, 493.9], [6, 392.0]],
  [[0, 440.0], [4, 329.6]],
];

/** Starts the loop and returns a stop function. Safe no-op without Web Audio. */
/** `level` is read every second: 0 silences, 1 is the mixed level. */
export function startMenuMusic(level: () => number): () => void {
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
  // Plucked notes through a feedback echo, over the held pad.
  const echo = ctx.createDelay(1);
  const feedback = ctx.createGain();
  echo.delayTime.value = 0.75;
  feedback.gain.value = 0.35;
  echo.connect(feedback).connect(echo);
  echo.connect(master);
  const note = (hz: number, type: OscillatorType, peak: number, lengthS: number) => {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const at = ctx.currentTime;
    osc.type = type;
    osc.frequency.value = hz;
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(peak, at + 0.02);
    env.gain.exponentialRampToValueAtTime(0.001, at + lengthS);
    osc.connect(env);
    env.connect(master);
    env.connect(echo);
    osc.start(at);
    osc.stop(at + lengthS);
  };

  let step = 0;
  const tick = () => {
    master.gain.setTargetAtTime(0.035 * Math.max(0, Math.min(1.5, level())), ctx.currentTime, 1.2);
    // A suspended context has a frozen clock; queued notes would all sound at once on resume.
    if (ctx.state === 'running') {
      const beat = step % 8;
      const tones = CHORDS_HZ[chord];
      note(tones[1 + (beat % 3)] * 2, 'sine', 0.22, 0.9); // arpeggio
      if (beat % 4 === 0) note(tones[0], 'sine', 0.9, 1.8); // bass pulse
      for (const [at, hz] of MELODY_HZ[chord]) if (at === beat) note(hz, 'triangle', 0.4, 2.4);
      step += 1;
    }
    age += 1;
    if (age < CHORD_S) return;
    age = 0;
    chord = (chord + 1) % CHORDS_HZ.length;
    voices.forEach((v, i) => v.frequency.setTargetAtTime(CHORDS_HZ[chord][i], ctx.currentTime, 0.9));
  };
  const timer = window.setInterval(tick, 1000);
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
