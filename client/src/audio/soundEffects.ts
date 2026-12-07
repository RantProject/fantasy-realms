export class SoundEffects {
  private ctx: AudioContext | null = null;
  public volume = 0.6;

  private ensureContext(): AudioContext | null {
    if (this.volume <= 0.01) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.2,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak * this.volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playSwing(isSkill = false): void {
    if (isSkill) {
      this.playTone(420, 140, 0.22, 'sawtooth', 0.18);
    } else {
      this.playTone(320, 110, 0.13, 'triangle', 0.14);
    }
  }

  playHit(isCrit = false): void {
    if (isCrit) {
      this.playTone(680, 980, 0.14, 'square', 0.18);
      setTimeout(() => this.playTone(980, 1280, 0.14, 'triangle', 0.16), 50);
    } else {
      this.playTone(170, 65, 0.1, 'sawtooth', 0.16);
    }
  }

  playLevelUp(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, n * 1.02, 0.22, 'triangle', 0.22), idx * 90);
    });
  }

  playHeal(): void {
    this.playTone(440, 880, 0.25, 'sine', 0.16);
  }

  playForge(success: boolean): void {
    if (success) {
      this.playTone(620, 1100, 0.2, 'triangle', 0.22);
    } else {
      this.playTone(220, 95, 0.25, 'sawtooth', 0.18);
    }
  }
}
