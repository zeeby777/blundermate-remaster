class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  setEnabled(value: boolean) {
    this.enabled = value;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = "sine",
    gainPeak = 0.12,
    delay = 0
  ) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playMove() {
    this.tone(240, 0.07, "triangle", 0.1);
  }

  playCheckmate() {
    this.tone(523.25, 0.14, "triangle", 0.12, 0);
    this.tone(659.25, 0.16, "triangle", 0.12, 0.06);
    this.tone(783.99, 0.24, "sine", 0.14, 0.12);
  }

  playWrong() {
    this.tone(175, 0.1, "sawtooth", 0.07, 0);
    this.tone(140, 0.13, "sawtooth", 0.06, 0.07);
  }

  playTimeout() {
    this.tone(330, 0.14, "sine", 0.1, 0);
    this.tone(220, 0.26, "sine", 0.1, 0.11);
  }

  playTick() {
    this.tone(880, 0.04, "sine", 0.04, 0);
  }
}

export const soundEngine = new SoundEngine();
