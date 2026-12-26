class PaloClashAudio {
  private ctx: AudioContext | null = null;
  private muted = false;

  public setMuted(nextMuted: boolean): void {
    this.muted = nextMuted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock(): void {
    if (this.muted) return;
    this.ensureContext();
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtor();
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(
    freq: number,
    endFreq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    offsetSec = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + offsetSec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
      }
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Ignore audio errors in restricted contexts
    }
  }

  public playChomp(comboCount = 1): void {
    const pitchBoost = Math.min(1.45, 1 + (comboCount - 1) * 0.08);
    this.tone(300 * pitchBoost, 620 * pitchBoost, 0.09, "triangle", 0.09, 0);
    this.tone(820 * pitchBoost, 1180 * pitchBoost, 0.14, "sine", 0.07, 0.05);
  }

  public playMegaDeal(): void {
    this.tone(523.25, 523.25, 0.16, "triangle", 0.08, 0);
    this.tone(659.25, 659.25, 0.18, "triangle", 0.08, 0.07);
    this.tone(783.99, 783.99, 0.2, "triangle", 0.09, 0.14);
    this.tone(1046.5, 1046.5, 0.34, "sine", 0.09, 0.21);
  }

  public playPellet(): void {
    this.tone(660, 880, 0.05, "sine", 0.025, 0);
  }

  public playBouncePenalty(): void {
    this.tone(180, 72, 0.22, "sawtooth", 0.085, 0);
    this.tone(120, 58, 0.24, "triangle", 0.08, 0.04);
  }

  public playShieldBlock(): void {
    this.tone(420, 760, 0.12, "sine", 0.08, 0);
    this.tone(760, 520, 0.14, "triangle", 0.06, 0.08);
  }

  public playPowerUp(): void {
    this.tone(440, 440, 0.09, "triangle", 0.07, 0);
    this.tone(587.33, 587.33, 0.09, "triangle", 0.07, 0.06);
    this.tone(880, 1174.66, 0.18, "sine", 0.08, 0.12);
  }

  public playBossAlert(): void {
    this.tone(146.83, 138.59, 0.32, "sawtooth", 0.065, 0);
    this.tone(146.83, 130.81, 0.36, "sawtooth", 0.065, 0.38);
  }

  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((n, idx) => {
      this.tone(n, n, 0.26, "triangle", 0.075, idx * 0.09);
    });
  }

  public playGameOver(): void {
    this.tone(329.63, 293.66, 0.2, "sawtooth", 0.06, 0);
    this.tone(261.63, 196.0, 0.35, "sawtooth", 0.06, 0.18);
  }
}

export const gameAudio = new PaloClashAudio();
