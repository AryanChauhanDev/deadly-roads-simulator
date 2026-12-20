import type { SurfaceType, VehicleTelemetry, WeatherId } from '../schemas/index.ts';

function createDieselCurve(amount = 18): Float32Array<ArrayBuffer> {
  const samples = 256;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

export class ProceduralAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Diesel engine nodes
  private engineSubOsc: OscillatorNode | null = null;
  private engineHarmOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Turbo whistle nodes
  private turboOsc: OscillatorNode | null = null;
  private turboFilter: BiquadFilterNode | null = null;
  private turboGain: GainNode | null = null;

  // Retarder / exhaust brake growl
  private retarderOsc: OscillatorNode | null = null;
  private retarderGain: GainNode | null = null;

  // Dual-tone mountain air horn
  private hornOscA: OscillatorNode | null = null;
  private hornOscB: OscillatorNode | null = null;
  private hornFilter: BiquadFilterNode | null = null;
  private hornGain: GainNode | null = null;

  // Low-air warning chime
  private chimeOsc: OscillatorNode | null = null;
  private chimeGain: GainNode | null = null;

  // Noise buffer & continuous ambient/surface beds
  private noiseBuffer: AudioBuffer | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  private rainSource: AudioBufferSourceNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;

  private tireSource: AudioBufferSourceNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  private initialized = false;
  private muted = false;
  private masterVolume = 0.72;
  private hornActive = false;

  // Edge detectors & timers
  private prevBrake = 0;
  private prevHandbrake = false;
  private lastHissAtMs = 0;
  private lastImpactAtMs = 0;
  private lastRockfallAtMs = 0;
  private lastFlutterAtMs = 0;
  private lastClatterAtMs = 0;
  private sputterPhase = 0;
  private chimePhase = 0;

  private readonly unlockHandlerBound: () => void;

  constructor() {
    this.unlockHandlerBound = () => {
      void this.unlock();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this.unlockHandlerBound, { passive: true });
      window.addEventListener('keydown', this.unlockHandlerBound, { passive: true });
      window.addEventListener('touchstart', this.unlockHandlerBound, { passive: true });
    }
  }

  public async unlock(): Promise<void> {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();
    }

    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        return;
      }
    }

    if (!this.initialized && this.ctx.state === 'running') {
      this.buildGraph(this.ctx);
      this.initialized = true;
    }
  }

  private buildGraph(ctx: AudioContext): void {
    const now = ctx.currentTime;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.masterVolume, now);
    this.masterGain.connect(ctx.destination);

    // 2-second pink/white noise buffer for wind, rain, tires, air-brake hiss, and impacts
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 2;
    this.noiseBuffer = ctx.createBuffer(1, length, sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.1848) * 0.18));
    }

    // 1. Heavy diesel inline-6 / V8 synthesis
    this.engineSubOsc = ctx.createOscillator();
    this.engineSubOsc.type = 'sawtooth';
    this.engineSubOsc.frequency.setValueAtTime(24, now);

    this.engineHarmOsc = ctx.createOscillator();
    this.engineHarmOsc.type = 'triangle';
    this.engineHarmOsc.frequency.setValueAtTime(48.5, now);

    const shaper = ctx.createWaveShaper();
    shaper.curve = createDieselCurve(16);
    shaper.oversample = '2x';

    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.setValueAtTime(140, now);
    this.engineFilter.Q.setValueAtTime(2.6, now);

    this.engineGain = ctx.createGain();
    this.engineGain.gain.setValueAtTime(0.2, now);

    this.engineSubOsc.connect(shaper);
    this.engineHarmOsc.connect(shaper);
    shaper.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.engineSubOsc.start(now);
    this.engineHarmOsc.start(now);

    // 2. Turbocharger spool whistle
    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.setValueAtTime(1450, now);

    this.turboFilter = ctx.createBiquadFilter();
    this.turboFilter.type = 'bandpass';
    this.turboFilter.frequency.setValueAtTime(1900, now);
    this.turboFilter.Q.setValueAtTime(4.5, now);

    this.turboGain = ctx.createGain();
    this.turboGain.gain.setValueAtTime(0, now);

    this.turboOsc.connect(this.turboFilter);
    this.turboFilter.connect(this.turboGain);
    this.turboGain.connect(this.masterGain);
    this.turboOsc.start(now);

    // 3. Exhaust retarder growl
    this.retarderOsc = ctx.createOscillator();
    this.retarderOsc.type = 'square';
    this.retarderOsc.frequency.setValueAtTime(55, now);

    const retarderFilter = ctx.createBiquadFilter();
    retarderFilter.type = 'lowpass';
    retarderFilter.frequency.setValueAtTime(190, now);

    this.retarderGain = ctx.createGain();
    this.retarderGain.gain.setValueAtTime(0, now);

    this.retarderOsc.connect(retarderFilter);
    retarderFilter.connect(this.retarderGain);
    this.retarderGain.connect(this.masterGain);
    this.retarderOsc.start(now);

    // 4. Dual-tone Himalayan air horn (Ab3 + C4)
    this.hornOscA = ctx.createOscillator();
    this.hornOscA.type = 'sawtooth';
    this.hornOscA.frequency.setValueAtTime(207.65, now);

    this.hornOscB = ctx.createOscillator();
    this.hornOscB.type = 'sawtooth';
    this.hornOscB.frequency.setValueAtTime(261.63, now);

    this.hornFilter = ctx.createBiquadFilter();
    this.hornFilter.type = 'lowpass';
    this.hornFilter.frequency.setValueAtTime(1550, now);
    this.hornFilter.Q.setValueAtTime(2.2, now);

    this.hornGain = ctx.createGain();
    this.hornGain.gain.setValueAtTime(0, now);

    this.hornOscA.connect(this.hornFilter);
    this.hornOscB.connect(this.hornFilter);
    this.hornFilter.connect(this.hornGain);
    this.hornGain.connect(this.masterGain);

    this.hornOscA.start(now);
    this.hornOscB.start(now);

    // 5. Low-air pressure warning chime
    this.chimeOsc = ctx.createOscillator();
    this.chimeOsc.type = 'sine';
    this.chimeOsc.frequency.setValueAtTime(980, now);

    this.chimeGain = ctx.createGain();
    this.chimeGain.gain.setValueAtTime(0, now);

    this.chimeOsc.connect(this.chimeGain);
    this.chimeGain.connect(this.masterGain);
    this.chimeOsc.start(now);

    // 6. Mountain wind ambience
    this.windSource = ctx.createBufferSource();
    this.windSource.buffer = this.noiseBuffer;
    this.windSource.loop = true;

    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.setValueAtTime(240, now);
    this.windFilter.Q.setValueAtTime(1.1, now);

    this.windGain = ctx.createGain();
    this.windGain.gain.setValueAtTime(0.03, now);

    this.windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    this.windSource.start(now);

    // 7. Rain ambience
    this.rainSource = ctx.createBufferSource();
    this.rainSource.buffer = this.noiseBuffer;
    this.rainSource.loop = true;

    this.rainFilter = ctx.createBiquadFilter();
    this.rainFilter.type = 'highpass';
    this.rainFilter.frequency.setValueAtTime(2300, now);

    this.rainGain = ctx.createGain();
    this.rainGain.gain.setValueAtTime(0, now);

    this.rainSource.connect(this.rainFilter);
    this.rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    this.rainSource.start(now);

    // 8. Surface tire/water-crossing loop
    this.tireSource = ctx.createBufferSource();
    this.tireSource.buffer = this.noiseBuffer;
    this.tireSource.loop = true;

    this.tireFilter = ctx.createBiquadFilter();
    this.tireFilter.type = 'bandpass';
    this.tireFilter.frequency.setValueAtTime(750, now);
    this.tireFilter.Q.setValueAtTime(0.8, now);

    this.tireGain = ctx.createGain();
    this.tireGain.gain.setValueAtTime(0, now);

    this.tireSource.connect(this.tireFilter);
    this.tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.masterGain);
    this.tireSource.start(now);
  }

  public update(telemetry: VehicleTelemetry, weather: WeatherId, dtS = 0.016): void {
    if (!this.ctx || !this.initialized) return;
    const now = this.ctx.currentTime;

    const rpm = Math.max(550, Math.min(2800, telemetry.rpm));
    const rpmNorm = (rpm - 550) / 2250;
    const throttle = Math.max(0, Math.min(1, telemetry.throttle));
    const speedAbs = Math.abs(telemetry.speedKmh);
    const engineHealth = telemetry.damage.components.engine ?? 1;

    // Engine misfire/sputter when engine health < 0.6
    let sputterGate = 1.0;
    let pitchJitter = 1.0;
    if (engineHealth < 0.6) {
      const severity = Math.min(1, (0.6 - engineHealth) / 0.55);
      this.sputterPhase += dtS * (9 + severity * 14);
      const pulse = Math.sin(this.sputterPhase) * Math.cos(this.sputterPhase * 1.7);
      if (pulse < -0.25) {
        sputterGate = 1 - severity * 0.72;
        pitchJitter = 1 - severity * 0.14;
      }
    }

    const fundamentalHz = (19 + rpmNorm * 62) * pitchJitter;
    this.engineSubOsc?.frequency.setTargetAtTime(fundamentalHz, now, 0.045);
    this.engineHarmOsc?.frequency.setTargetAtTime(fundamentalHz * 2.02, now, 0.045);

    const engineCutoff = 115 + rpmNorm * 290 + throttle * 240;
    this.engineFilter?.frequency.setTargetAtTime(engineCutoff, now, 0.05);
    const engineVol = (0.16 + rpmNorm * 0.14 + throttle * 0.12) * sputterGate;
    this.engineGain?.gain.setTargetAtTime(engineVol, now, 0.04);

    // Turbo spool whistle
    const boost = Math.max(0, rpmNorm * 0.75 + throttle * 0.55 - 0.25) * engineHealth;
    const turboHz = 1350 + rpmNorm * 2350 + throttle * 650;
    this.turboOsc?.frequency.setTargetAtTime(turboHz, now, 0.09);
    this.turboFilter?.frequency.setTargetAtTime(turboHz, now, 0.09);
    this.turboGain?.gain.setTargetAtTime(Math.min(0.065, boost * 0.06), now, 0.08);

    // Exhaust retarder
    const retarderOn = telemetry.retarderActive && speedAbs > 6 && throttle < 0.15;
    this.retarderOsc?.frequency.setTargetAtTime(fundamentalHz * 1.45, now, 0.04);
    this.retarderGain?.gain.setTargetAtTime(retarderOn ? 0.11 : 0, now, 0.05);

    // Air-brake hiss on service brake release or handbrake toggle
    const brakeReleased = this.prevBrake > 0.28 && telemetry.brake < 0.08;
    const handbrakeChanged = this.prevHandbrake !== telemetry.handbrake;
    if (brakeReleased || handbrakeChanged) {
      this.triggerAirBrakeHiss(handbrakeChanged ? 0.9 : 0.65);
    }
    this.prevBrake = telemetry.brake;
    this.prevHandbrake = telemetry.handbrake;

    // Low-air pressure warning chime (< 65 PSI)
    if (telemetry.airPressurePsi < 65) {
      this.chimePhase += dtS * 3.5;
      const beepOn = Math.sin(this.chimePhase * Math.PI) > 0.35;
      this.chimeGain?.gain.setTargetAtTime(beepOn ? 0.055 : 0, now, 0.015);
    } else {
      this.chimeGain?.gain.setTargetAtTime(0, now, 0.03);
    }

    // Horn sync
    if (telemetry.hornActive !== this.hornActive) {
      this.setHorn(telemetry.hornActive);
    }

    // Surface tire & water crossing loop
    const speedFactor = Math.min(1, speedAbs / 65);
    const surfaceProfile = this.getSurfaceAudioProfile(telemetry.currentSurface);
    this.tireFilter?.frequency.setTargetAtTime(
      surfaceProfile.baseHz + speedFactor * surfaceProfile.spanHz,
      now,
      0.08,
    );
    this.tireFilter?.Q.setTargetAtTime(surfaceProfile.q, now, 0.08);
    const tireVol = speedAbs > 1.2 ? speedFactor * surfaceProfile.gain : 0;
    this.tireGain?.gain.setTargetAtTime(tireVol, now, 0.08);

    // Wind & rain ambience
    const windSpeedFactor = Math.min(1, speedAbs / 85);
    const weatherWindBase =
      weather === 'storm' ? 0.22 : weather === 'rain' ? 0.11 : weather === 'fog' ? 0.06 : 0.035;
    const windVol = weatherWindBase + windSpeedFactor * 0.14;
    const windHz = 200 + windSpeedFactor * 420 + (weather === 'storm' ? 240 : 0);
    this.windGain?.gain.setTargetAtTime(windVol, now, 0.18);
    this.windFilter?.frequency.setTargetAtTime(windHz, now, 0.18);

    const rainVol = weather === 'storm' ? 0.14 : weather === 'rain' ? 0.09 : 0;
    this.rainGain?.gain.setTargetAtTime(rainVol, now, 0.25);
  }

  private getSurfaceAudioProfile(surface: SurfaceType): {
    baseHz: number;
    spanHz: number;
    q: number;
    gain: number;
  } {
    switch (surface) {
      case 'gravel':
        return { baseHz: 950, spanHz: 1100, q: 1.1, gain: 0.13 };
      case 'mud':
        return { baseHz: 340, spanHz: 380, q: 1.8, gain: 0.11 };
      case 'water_crossing':
        return { baseHz: 1450, spanHz: 1650, q: 0.65, gain: 0.22 };
      case 'rock':
        return { baseHz: 480, spanHz: 520, q: 1.4, gain: 0.09 };
      case 'tarmac':
        return { baseHz: 520, spanHz: 600, q: 0.7, gain: 0.06 };
    }
  }

  public triggerAirBrakeHiss(intensity = 0.8): void {
    if (!this.ctx || !this.initialized || !this.noiseBuffer || !this.masterGain) return;
    const perfNow = performance.now();
    if (perfNow - this.lastHissAtMs < 220) return;
    this.lastHissAtMs = perfNow;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(3200, now);
    filter.Q.setValueAtTime(0.9, now);

    const gain = this.ctx.createGain();
    const peak = Math.max(0.05, Math.min(0.4, intensity * 0.28));
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(now);
    src.stop(now + 0.36);
  }

  public triggerImpact(impulseNorm = 0.6): void {
    if (!this.ctx || !this.initialized || !this.noiseBuffer || !this.masterGain) return;
    const perfNow = performance.now();
    if (perfNow - this.lastImpactAtMs < 110) return;
    this.lastImpactAtMs = perfNow;

    const intensity = Math.max(0.15, Math.min(1.0, impulseNorm));
    const now = this.ctx.currentTime;

    // Metallic/chassis thud oscillator
    const thud = this.ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(115 + intensity * 45, now);
    thud.frequency.exponentialRampToValueAtTime(32, now + 0.22);

    const thudGain = this.ctx.createGain();
    thudGain.gain.setValueAtTime(intensity * 0.38, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    thud.connect(thudGain);
    thudGain.connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.26);

    // Scrape / crunch burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900 + intensity * 1200, now);
    filter.Q.setValueAtTime(0.85, now);

    const crunchGain = this.ctx.createGain();
    crunchGain.gain.setValueAtTime(intensity * 0.32, now);
    crunchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    src.connect(filter);
    filter.connect(crunchGain);
    crunchGain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.34);
  }

  public triggerRockfallRumble(durationS = 2.4): void {
    if (!this.ctx || !this.initialized || !this.noiseBuffer || !this.masterGain) return;
    const perfNow = performance.now();
    if (perfNow - this.lastRockfallAtMs < 800) return;
    this.lastRockfallAtMs = perfNow;

    const now = this.ctx.currentTime;
    const dur = Math.max(0.8, Math.min(5.0, durationS));
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const lowpass = this.ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(170, now);
    lowpass.Q.setValueAtTime(1.8, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.36, now + 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(this.masterGain);

    src.start(now);
    src.stop(now + dur + 0.05);
  }

  /** Turbo wastegate flutter ("chuff-chuff-pssh") on high-RPM throttle lift. */
  public triggerTurboFlutter(intensity = 0.7): void {
    if (!this.ctx || !this.initialized || !this.noiseBuffer || !this.masterGain) return;
    const perfNow = performance.now();
    if (perfNow - this.lastFlutterAtMs < 1400) return;
    this.lastFlutterAtMs = perfNow;

    const now = this.ctx.currentTime;
    const amp = Math.max(0.08, Math.min(0.42, intensity * 0.28));
    for (let i = 0; i < 3; i++) {
      const start = now + i * 0.085;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1650 - i * 240, start);
      bp.Q.setValueAtTime(3.2, start);
      const gain = this.ctx.createGain();
      const peak = amp * (1 - i * 0.26);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.078);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.masterGain);
      src.start(start);
      src.stop(start + 0.09);
    }
  }

  /** Short metallic/stone chassis clatter over boulder scree & corduroy logs. */
  public triggerChassisClatter(intensity = 0.55): void {
    if (!this.ctx || !this.initialized || !this.noiseBuffer || !this.masterGain) return;
    const perfNow = performance.now();
    if (perfNow - this.lastClatterAtMs < 220) return;
    this.lastClatterAtMs = perfNow;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(220 + Math.random() * 140, now);
    bp.Q.setValueAtTime(2.4, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.06, Math.min(0.32, intensity * 0.26)), now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.11);
  }

  /** Mechanical ratchet chirp when tactical quick-winch attaches or releases. */
  public triggerWinchChirp(engaged: boolean): void {
    if (!this.ctx || !this.initialized || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(engaged ? 240 : 480, now);
    osc.frequency.exponentialRampToValueAtTime(engaged ? 520 : 180, now + 0.16);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public setHorn(active: boolean): void {
    this.hornActive = active;
    if (!this.ctx || !this.initialized || !this.hornGain) return;
    if (active && this.ctx.state === 'suspended') {
      void this.unlock();
    }
    const now = this.ctx.currentTime;
    this.hornGain.gain.setTargetAtTime(active ? 0.28 : 0, now, active ? 0.025 : 0.075);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.04);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.04);
  }

  public dispose(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.unlockHandlerBound);
      window.removeEventListener('keydown', this.unlockHandlerBound);
      window.removeEventListener('touchstart', this.unlockHandlerBound);
    }
    try {
      this.engineSubOsc?.stop();
      this.engineHarmOsc?.stop();
      this.turboOsc?.stop();
      this.retarderOsc?.stop();
      this.hornOscA?.stop();
      this.hornOscB?.stop();
      this.chimeOsc?.stop();
      this.windSource?.stop();
      this.rainSource?.stop();
      this.tireSource?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore already-stopped nodes on teardown
    }
    this.initialized = false;
    this.ctx = null;
  }
}
