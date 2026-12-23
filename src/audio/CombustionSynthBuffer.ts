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

  // Correlated brown/pink stochastic exhaust turbulence (eliminates tonal synth buzz!)
  const noiseTable = new Float32Array(length);
  const brownTable = new Float32Array(length);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let br = 0;
  for (let i = 0; i < length; i++) {
    const w = rand() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    noiseTable[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.1848) * 0.34));
    br = br * 0.94 + w * 0.06;
    brownTable[i] = Math.max(-1, Math.min(1, br * 2.8));
  }

  // Exhaust organ-pipe blowdown durations (category-authentic pulse shapes)
  const isTractor = profile.category === 'tractor';
  const isBus = profile.category === 'bus';
  const pulseWidthIdle = isVintage ? 0.42 : isTractor ? 0.44 : isV12 ? 0.64 : isBus ? 0.60 : profile.cylinders <= 3 ? 0.46 : 0.55;
  const pulseWidthLoad = isVintage ? 0.52 : isTractor ? 0.56 : isV12 ? 0.74 : isBus ? 0.68 : profile.cylinders <= 3 ? 0.58 : 0.68;

  for (let ev = 0; ev < totalEvents; ev++) {
    const cIdx = ev % cylCount;
    const amp = cylAmp[cIdx];
    const startOffset = ev * eventSpacing + cylJitter[cIdx] * eventSpacing;
    const spanSamples = Math.max(16, Math.round(eventSpacing * 1.48));

    // Per-event broadband exhaust roughness & manifold pressure jitter (zero fixed musical tone!)
    const pressureJitter = 0.84 + rand() * 0.34;
    const subDecay = isVintage ? 0.26 : isTractor ? 0.29 : isBus ? 0.38 : 0.34;
    // Secondary exhaust-manifold reflection adds unmistakable physical pipe body
    const pipeEchoU = isTractor ? 0.26 : isBus ? 0.34 : 0.30;

    for (let k = 0; k < spanSamples; k++) {
      const idx = ((Math.round(startOffset) + k) % length + length) % length;
      const u = k / eventSpacing;

      // 1) Low-load / idle: deep chesty flywheel compression thump + organic exhaust puff
      const idleEnv = Math.min(1, u / (isTractor ? 0.036 : 0.048)) * Math.exp(-u / (pulseWidthIdle * 0.39));
      const idleSub =
        (Math.sin(u * Math.PI * 1.85 * pressureJitter) * 0.72 +
          Math.sin(u * Math.PI * 0.94 * pressureJitter) * (isBus ? 0.36 : 0.48)) *
        Math.exp(-u / subDecay);
      const echoEnv = u > pipeEchoU ? Math.exp(-(u - pipeEchoU) / 0.16) * (isBus ? 0.16 : 0.24) : 0;
      const idleGas = noiseTable[idx] * (isBus ? 0.48 : 0.68) + brownTable[idx] * (isTractor ? 1.02 : 0.92);
      idleSamples[idx] +=
        (idleSub * (isTractor ? 0.64 : isBus ? 0.44 : 0.56) +
          idleGas * (0.52 + profile.exhaustBark * 0.34) +
          brownTable[idx] * echoEnv) *
        idleEnv *
        amp;

      // 2) Full-throttle load bark: valve-open blowdown shockwave + thick chesty low-end roar
      const loadEnv = Math.min(1, u / (isTractor ? 0.014 : 0.018)) * Math.exp(-u / (pulseWidthLoad * 0.46));
      const loadSub = Math.sin(u * Math.PI * 1.95 * pressureJitter) * Math.exp(-u / (subDecay * 0.92));
      const loadShock =
        noiseTable[idx] * (isBus ? 0.64 : 0.88 + profile.exhaustBark * 0.46) +
        brownTable[idx] * (isTractor ? 1.18 : 1.12) +
        loadSub * (isTractor ? 0.58 : 0.48);
      loadSamples[idx] +=
        Math.tanh(loadShock * (1.42 + profile.exhaustBark * (isTractor ? 1.38 : 1.25))) *
        loadEnv *
        (0.86 + amp * 0.22);

      // 3) Direct-injection diesel knock: crisp mechanical injector clatter (stronger on tractors)
      const knockBoost = isTractor ? 1.22 : isBus ? 0.72 : 1.0;
      if (profile.dieselKnock > 0.05 && u < 0.38) {
        const knockEnv = Math.min(1, u / 0.0045) * Math.exp(-u / (isVintage ? 0.088 : isTractor ? 0.062 : 0.048));
        const tap = noiseTable[idx] * 0.92 + (noiseTable[(idx + 3) % length] - noiseTable[(idx + 1) % length]) * 0.8;
        knockSamples[idx] += tap * knockEnv * amp * profile.dieselKnock * knockBoost;
      }

      // 4) Jake / exhaust compression brake: choppy explosive negative-pressure puff
      const jakeSharp = Math.min(1, u / 0.007) * Math.exp(-u / (isV8 ? 0.20 : 0.23));
      const jakeGas = noiseTable[idx] * 1.22 + brownTable[idx] * 1.05;
      jakeSamples[idx] += Math.tanh(jakeGas * 2.15) * jakeSharp * (0.88 + 0.34 * amp);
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
