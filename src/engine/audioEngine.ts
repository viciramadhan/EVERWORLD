// Procedural Web Audio API sound effect synthesizer matching AudioAmbienceEngine.kt

class AudioAmbienceEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastFootstepMs = 0;

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    gainPeak: number,
    type: OscillatorType = 'sine',
    delaySec = 0
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + durationSec);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Ignore audio autoplay block until next user gesture
    }
  }

  playJump(): void {
    this.playTone(210, 440, 0.14, 0.08, 'sine');
  }

  playGather(): void {
    this.playTone(340, 160, 0.09, 0.07, 'triangle');
  }

  playSuccess(): void {
    this.playTone(440, 560, 0.09, 0.07, 'sine', 0);
    this.playTone(660, 880, 0.14, 0.07, 'sine', 0.07);
  }

  playCoin(): void {
    this.playTone(980, 1480, 0.12, 0.06, 'sine');
  }

  playClick(): void {
    this.playTone(620, 420, 0.05, 0.04, 'triangle');
  }

  playFootstep(surface: 'water' | 'wood' | 'stone' | 'grass', sprinting: boolean): void {
    const nowMs = performance.now();
    const interval = sprinting ? 290 : 420;
    if (nowMs - this.lastFootstepMs < interval) return;
    this.lastFootstepMs = nowMs;

    if (surface === 'water') {
      this.playTone(190, 95, 0.09, 0.045, 'sine');
    } else if (surface === 'wood') {
      this.playTone(145, 75, 0.06, 0.05, 'triangle');
    } else if (surface === 'stone') {
      this.playTone(230, 120, 0.05, 0.045, 'triangle');
    } else {
      this.playTone(110, 62, 0.07, 0.035, 'sine');
    }
  }
}

export const audioEngine = new AudioAmbienceEngine();
