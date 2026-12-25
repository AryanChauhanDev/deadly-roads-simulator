export type UiSoundId = 'focus' | 'click' | 'confirm' | 'back' | 'error' | 'warning';

interface SoundEnvelope {
  freqStart: number;
  freqEnd: number;
  durationS: number;
  gain: number;
  type: OscillatorType;
  secondTone?: {
    delayS: number;
    freqStart: number;
    freqEnd: number;
    durationS: number;
    gain: number;
    type: OscillatorType;
  };
}

const UI_SOUND_ENVELOPES: Readonly<Record<UiSoundId, SoundEnvelope>> = {
  focus: {
    freqStart: 540,
    freqEnd: 620,
    durationS: 0.024,
    gain: 0.04,
    type: 'sine',
  },
  click: {
    freqStart: 420,
    freqEnd: 260,
    durationS: 0.038,
    gain: 0.08,
    type: 'triangle',
  },
  confirm: {
    freqStart: 523.25,
    freqEnd: 523.25,
    durationS: 0.055,
    gain: 0.09,
    type: 'sine',
    secondTone: {
      delayS: 0.042,
      freqStart: 659.25,
      freqEnd: 659.25,
      durationS: 0.085,
      gain: 0.1,
      type: 'sine',
    },
  },
  back: {
    freqStart: 392,
    freqEnd: 293.66,
    durationS: 0.068,
    gain: 0.08,
    type: 'triangle',
  },
  error: {
    freqStart: 205,
    freqEnd: 155,
    durationS: 0.07,
    gain: 0.11,
    type: 'sawtooth',
    secondTone: {
      delayS: 0.075,
      freqStart: 175,
      freqEnd: 135,
      durationS: 0.09,
      gain: 0.1,
      type: 'sawtooth',
    },
  },
  warning: {
    freqStart: 640,
    freqEnd: 520,
    durationS: 0.075,
    gain: 0.1,
    type: 'triangle',
    secondTone: {
      delayS: 0.085,
      freqStart: 640,
      freqEnd: 520,
      durationS: 0.085,
      gain: 0.09,
      type: 'triangle',
    },
  },
};

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0.6;
  return Math.max(0, Math.min(1, v));
}

function getAudioContextConstructor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Subtle, zero-dependency procedural Web Audio synthesizer for UI interactions.
 * Safe no-op in headless/SSR environments without AudioContext, respects mute,
 * master UI volume, user-gesture unlock, and reduced-motion gentleness.
 */
export class UiAudioSystem {
  private ctx: AudioContext | null = null;
  private muted = false;
  private volume = 0.6;
  private gestureListenersBound = false;
  private readonly unlockBound: () => void;

  constructor() {
    this.unlockBound = () => {
      void this.unlock();
    };
    this.attachGestureListeners();
  }

  private attachGestureListeners(): void {
    if (this.gestureListenersBound || typeof window === 'undefined') return;
    if (!getAudioContextConstructor()) return;
    this.gestureListenersBound = true;
    window.addEventListener('pointerdown', this.unlockBound, { passive: true });
    window.addEventListener('keydown', this.unlockBound, { passive: true });
    window.addEventListener('touchstart', this.unlockBound, { passive: true });
  }

  private detachGestureListeners(): void {
    if (!this.gestureListenersBound || typeof window === 'undefined') return;
    this.gestureListenersBound = false;
    window.removeEventListener('pointerdown', this.unlockBound);
    window.removeEventListener('keydown', this.unlockBound);
    window.removeEventListener('touchstart', this.unlockBound);
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = getAudioContextConstructor();
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
      return this.ctx;
    } catch {
      return null;
    }
  }

  public async unlock(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }
    if (ctx.state === 'running') {
      this.detachGestureListeners();
    }
    return ctx.state === 'running';
  }

  public setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(volume: number): void {
    this.volume = clamp01(volume);
  }

  public getVolume(): number {
    return this.volume;
  }

  public play(id: UiSoundId): boolean {
    if (this.muted || this.volume <= 0.001) return false;
    const reduced = prefersReducedMotion();
    if (reduced && id === 'focus') return false;

    const ctx = this.ensureContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => undefined);
    }

    const env = UI_SOUND_ENVELOPES[id];
    if (!env) return false;

    const scale = this.volume * (reduced ? 0.55 : 1.0);
    const now = ctx.currentTime;

    try {
      this.scheduleTone(ctx, now, env.freqStart, env.freqEnd, env.durationS, env.gain * scale, env.type);
      if (env.secondTone) {
        const s = env.secondTone;
        this.scheduleTone(
          ctx,
          now + s.delayS,
          s.freqStart,
          s.freqEnd,
          s.durationS,
          s.gain * scale,
          s.type,
        );
      }
      return true;
    } catch {
      return false;
    }
  }

  private scheduleTone(
    ctx: AudioContext,
    startTime: number,
    freqStart: number,
    freqEnd: number,
    durationS: number,
    peakGain: number,
    type: OscillatorType,
  ): void {
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + durationS);
    }

    const attackS = Math.min(0.008, durationS * 0.25);
    gainNode.gain.setValueAtTime(0.0001, startTime);
    gainNode.gain.linearRampToValueAtTime(Math.max(0.0002, peakGain), startTime + attackS);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + durationS);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + durationS + 0.005);
  }

  public dispose(): void {
    this.detachGestureListeners();
    if (this.ctx && typeof this.ctx.close === 'function') {
      void this.ctx.close().catch(() => undefined);
    }
    this.ctx = null;
  }
}

let sharedUiAudio: UiAudioSystem | null = null;

export function getSharedUiAudio(): UiAudioSystem {
  if (!sharedUiAudio) {
    sharedUiAudio = new UiAudioSystem();
  }
  return sharedUiAudio;
}

export function playUiSound(id: UiSoundId): boolean {
  return getSharedUiAudio().play(id);
}

export function setUiAudioMuted(muted: boolean): void {
  getSharedUiAudio().setMuted(muted);
}

export function isUiAudioMuted(): boolean {
  return getSharedUiAudio().isMuted();
}

export function setUiAudioVolume(volume: number): void {
  getSharedUiAudio().setVolume(volume);
}

export function getUiAudioVolume(): number {
  return getSharedUiAudio().getVolume();
}

export function unlockUiAudio(): Promise<boolean> {
  return getSharedUiAudio().unlock();
}

export function resetUiAudioForTests(): void {
  if (sharedUiAudio) {
    sharedUiAudio.dispose();
    sharedUiAudio = null;
  }
}
