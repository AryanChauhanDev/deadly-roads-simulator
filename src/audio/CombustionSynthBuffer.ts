import {
  createAcousticRng,
  hashVehicleId,
  type VehicleAcousticProfile,
} from './VehicleAcousticProfile.ts';

/**
 * Pure TypeScript combustion & acoustic DSP buffer synthesizer.
 *
 * Replaces artificial raw sawtooth/square oscillators with phase-locked,
 * seamlessly loopable multi-revolution cylinder-firing PCM waveforms derived
 * from each vehicle's cylinder count, firing order, diesel knock, cam lope,
 * exhaust bark, and displacement.
 *
 * Each buffer contains an exact integer number of 4-stroke crank cycles
 * (4 revolutions -> 4 * firingPerRev combustion events), so scaling playbackRate
 * tracks RPM continuously with zero phase glitch and realistic mechanical grit.
 */

export interface CombustionBufferSet {
  sampleRate: number;
  /** Number of crank revolutions encoded in each seamless loop buffer. */
  revolutions: number;
  /** Reference RPM corresponding to playbackRate = 1.0. */
  referenceRpm: number;
  /** Warm, loping low-load/cruise combustion waveform. */
  idleSamples: Float32Array;
  /** Aggressive, high-pressure full-throttle combustion bark waveform. */
  loadSamples: Float32Array;
  /** High-frequency direct-injection metallic knock & valve-train clatter synced to firing events. */
  knockSamples: Float32Array;
  /** Choppy negative-pressure exhaust / Jake brake waveform. */
  jakeSamples: Float32Array;
}

function normalizePeak(buf: Float32Array, targetPeak = 0.88): void {
  let maxAbs = 0;
  for (let i = 0; i < buf.length; i++) {
    const a = Math.abs(buf[i]);
    if (a > maxAbs) maxAbs = a;
  }
  if (maxAbs < 1e-6) return;
  const scale = targetPeak / maxAbs;
  for (let i = 0; i < buf.length; i++) {
    buf[i] *= scale;
  }
}

/** Ensures seamless loop closure by removing any DC offset. */
function removeDcOffset(buf: Float32Array): void {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i];
  const mean = sum / buf.length;
  for (let i = 0; i < buf.length; i++) buf[i] -= mean;
}

/** One-pole low-pass smoother wrapped circularly for seamless loops. */
function smoothCircular(buf: Float32Array, alpha: number): void {
  let y = buf[buf.length - 1];
  for (let i = 0; i < buf.length; i++) {
    y += alpha * (buf[i] - y);
    buf[i] = y;
  }
  y = buf[buf.length - 1];
  for (let i = 0; i < buf.length; i++) {
    y += alpha * (buf[i] - y);
    buf[i] = y;
  }
}

/**
 * Generates seamless PCM combustion waveforms for any VehicleAcousticProfile.
 * Safe in headless Node tests (no AudioContext required).
 */
export function synthesizeCombustionBuffers(
  profile: VehicleAcousticProfile,
  sampleRate = 44100,
): CombustionBufferSet {
  // Always encode 4 full crank revolutions so V8/I6/I3/1-cyl firing patterns loop seamlessly
  const revolutions = 4;
  const referenceRpm = Math.max(600, profile.idleRpm * 1.45);
  const revPerSec = referenceRpm / 60;
  const durationS = revolutions / revPerSec;
  const length = Math.max(2048, Math.round(durationS * sampleRate));

  const idleSamples = new Float32Array(length);
  const loadSamples = new Float32Array(length);
  const knockSamples = new Float32Array(length);
  const jakeSamples = new Float32Array(length);

  if (profile.engineType === 'electric_ev') {
    return {
      sampleRate,
      revolutions,
      referenceRpm,
      idleSamples,
      loadSamples,
      knockSamples,
      jakeSamples,
    };
  }

  const rand = createAcousticRng(hashVehicleId(`${profile.vehicleId}:dsp`));
  const totalEvents = Math.max(2, Math.round(revolutions * profile.firingPerRev));
  const eventSpacing = length / totalEvents;

  // Deterministic cylinder-to-cylinder amplitude & micro-timing imbalance (cam chop / uneven injectors!)
  const cylCount = Math.max(1, profile.cylinders);
  const cylAmp = new Float32Array(cylCount);
  const cylJitter = new Float32Array(cylCount);
  const isV8 = profile.engineType === 'diesel_v8';
  const isV12 = profile.engineType === 'diesel_v12';
  const isVintage = profile.engineType === 'diesel_vintage_thumper';

  for (let c = 0; c < cylCount; c++) {
    const lope = profile.idleLopeDepth;
    if (isV8) {
      // Cross-plane V8 burble: distinct bank alternation
      const bankSign = c % 2 === 0 ? 1 : -1;
      cylAmp[c] = 1 + bankSign * lope * 0.34 + (rand() - 0.5) * lope * 0.22;
      cylJitter[c] = bankSign * lope * 0.09 + (rand() - 0.5) * 0.025;
    } else if (isVintage) {
      // Heavy hit-and-miss / Lanz-style uneven flywheel pulse
      cylAmp[c] = 0.86 + rand() * (0.28 + lope * 0.4);
      cylJitter[c] = (rand() - 0.5) * 0.06;
    } else {
      cylAmp[c] = 1 + (rand() - 0.5) * lope * 0.42;
      cylJitter[c] = (rand() - 0.5) * lope * 0.045;
    }
  }

  // Noise burst helper seeded deterministically for turbulent exhaust gas puff
  const noiseTable = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    noiseTable[i] = rand() * 2 - 1;
  }

  // Exhaust organ-pipe harmonic frequencies (normalized per event)
  const pulseWidthIdle = isVintage ? 0.42 : isV12 ? 0.62 : profile.cylinders <= 3 ? 0.46 : 0.55;
  const pulseWidthLoad = isVintage ? 0.52 : isV12 ? 0.72 : profile.cylinders <= 3 ? 0.58 : 0.68;

  for (let ev = 0; ev < totalEvents; ev++) {
    const cIdx = ev % cylCount;
    const amp = cylAmp[cIdx];
    const startOffset = ev * eventSpacing + cylJitter[cIdx] * eventSpacing;
    const spanSamples = Math.max(16, Math.round(eventSpacing * 1.35));

    // Per-event harmonic timbre variation (subtle organic combustion turbulence)
    const gasJitter = 0.88 + rand() * 0.24;
    const knockFreqNorm = (0.045 + rand() * 0.032) * (profile.pitchScale * 0.92 + 0.08);
    const bodyHarmonics = isV8 ? 3.2 : isV12 ? 4.1 : isVintage ? 1.8 : 2.6;

    for (let k = 0; k < spanSamples; k++) {
      const idx = ((Math.round(startOffset) + k) % length + length) % length;
      const u = k / eventSpacing; // phase in firing-event units (0..1.35)

      // 1) Low-load / idle pressure wave: warm fundamental thump + soft exhaust puff
      const idleEnv = Math.exp(-u / (pulseWidthIdle * 0.34));
      const idleAttack = Math.min(1, u / 0.055);
      const idlePulse =
        idleAttack *
        idleEnv *
        (Math.sin(u * Math.PI * 2.0 * gasJitter) * 0.72 +
          Math.sin(u * Math.PI * 4.0) * 0.34 +
          Math.sin(u * Math.PI * 6.0) * 0.14 * (0.5 + profile.exhaustBark * 0.5) +
          noiseTable[idx] * 0.18 * (0.4 + profile.exhaustBark * 0.6));
      idleSamples[idx] += idlePulse * amp;

      // 2) High-load / full-throttle bark: sharp asymmetric combustion spike + gritty harmonics
      const loadEnv = Math.exp(-u / (pulseWidthLoad * 0.42));
      const loadAttack = Math.min(1, u / 0.022);
      const rawLoad =
        Math.sin(u * Math.PI * 2.0) * 0.62 +
        Math.sin(u * Math.PI * 2.0 * bodyHarmonics) * (0.34 + profile.exhaustBark * 0.25) +
        Math.sin(u * Math.PI * 8.0) * (0.18 + profile.exhaustBark * 0.2) +
        Math.sin(u * Math.PI * 12.0) * (0.1 + profile.exhaustBark * 0.12) +
        noiseTable[idx] * (0.28 + profile.exhaustBark * 0.24);
      // Soft asymmetric saturation mimics real exhaust valve blowdown shockwave
      const loadShaped = Math.tanh(rawLoad * (1.25 + profile.exhaustBark * 1.1));
      loadSamples[idx] += loadAttack * loadEnv * loadShaped * (0.85 + amp * 0.22);

      // 3) Direct-injection diesel knock / valve-train metallic ping
      if (profile.dieselKnock > 0.05 && u < 0.45) {
        const knockEnv = Math.min(1, u / 0.008) * Math.exp(-u / (isVintage ? 0.12 : 0.068));
        const knockWave =
          Math.sin(k * knockFreqNorm * Math.PI * 2) * 0.55 +
          Math.sin(k * knockFreqNorm * 1.71 * Math.PI * 2) * 0.3 +
          noiseTable[idx] * 0.45;
        knockSamples[idx] += knockEnv * knockWave * amp * profile.dieselKnock;
      }

      // 4) Jake brake / compression release barking chop ("BRRRRRRR")
      const jakeSharp = Math.min(1, u / 0.01) * Math.exp(-u / 0.24);
      const jakeBody =
        Math.sign(Math.sin(u * Math.PI * 2.0)) * 0.45 +
        Math.sin(u * Math.PI * 3.0) * 0.35 +
        Math.sin(u * Math.PI * 6.0) * 0.25 +
        noiseTable[idx] * 0.48;
      jakeSamples[idx] += jakeSharp * Math.tanh(jakeBody * 1.6) * (0.82 + 0.35 * amp);
    }
  }

  // Slight circular low-pass tames aliasing spikes while retaining punchy exhaust bite
  smoothCircular(idleSamples, isVintage ? 0.38 : 0.52);
  smoothCircular(loadSamples, 0.72);
  smoothCircular(jakeSamples, 0.64);

  removeDcOffset(idleSamples);
  removeDcOffset(loadSamples);
  removeDcOffset(knockSamples);
  removeDcOffset(jakeSamples);

  normalizePeak(idleSamples, 0.86);
  normalizePeak(loadSamples, 0.92);
  normalizePeak(knockSamples, 0.82);
  normalizePeak(jakeSamples, 0.92);

  return {
    sampleRate,
    revolutions,
    referenceRpm,
    idleSamples,
    loadSamples,
    knockSamples,
    jakeSamples,
  };
}

export type EnvironmentReverbPreset = 'tunnel' | 'canyon';

/**
 * Generates a deterministic stereo impulse response for rock-cut mountain
 * tunnels (tight slapping stone reflections) or deep alpine canyons (distant
 * rolling echoes).
 */
export function generateEnvironmentReverbIR(
  sampleRate: number,
  preset: EnvironmentReverbPreset,
): { left: Float32Array; right: Float32Array; durationS: number } {
  const durationS = preset === 'tunnel' ? 1.15 : 1.85;
  const length = Math.max(1024, Math.round(sampleRate * durationS));
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const rand = createAcousticRng(hashVehicleId(`ir:${preset}`));

  // Early discrete rock-wall reflections give unmistakable physical space
  const taps =
    preset === 'tunnel'
      ? [
          { t: 0.011, g: 0.78, pan: 0.15 },
          { t: 0.023, g: 0.64, pan: 0.85 },
          { t: 0.039, g: 0.52, pan: 0.25 },
          { t: 0.058, g: 0.44, pan: 0.78 },
          { t: 0.084, g: 0.34, pan: 0.4 },
          { t: 0.125, g: 0.25, pan: 0.68 },
        ]
      : [
          { t: 0.12, g: 0.48, pan: 0.12 },
          { t: 0.26, g: 0.36, pan: 0.88 },
          { t: 0.44, g: 0.24, pan: 0.28 },
          { t: 0.69, g: 0.16, pan: 0.74 },
          { t: 1.02, g: 0.1, pan: 0.5 },
        ];

  for (const tap of taps) {
    const idx = Math.min(length - 1, Math.round(tap.t * sampleRate));
    left[idx] += tap.g * (1 - tap.pan * 0.5);
    right[idx] += tap.g * (0.5 + tap.pan * 0.5);
  }

  // Diffused decaying stone-wall tail (darkened with simple low-pass)
  const decay = preset === 'tunnel' ? 4.4 : 2.9;
  let lLp = 0;
  let rLp = 0;
  const lpAlpha = preset === 'tunnel' ? 0.34 : 0.22;
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const env = Math.exp(-t * decay) * Math.min(1, t / (preset === 'tunnel' ? 0.012 : 0.08));
    lLp += lpAlpha * ((rand() * 2 - 1) - lLp);
    rLp += lpAlpha * ((rand() * 2 - 1) - rLp);
    left[i] += lLp * env * 0.28;
    right[i] += rLp * env * 0.28;
  }

  normalizePeak(left, 0.75);
  normalizePeak(right, 0.75);
  return { left, right, durationS };
}
