/**
 * Procedural Web Audio API sound engine for Tekhyat N11.
 * Zero external audio assets required; works offline immediately.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private radioInterval: number | null = null;
  private enabled = true;
  private radioOn = false;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.stopEngine();
      this.setRadio(false);
    }
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public startEngine(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.engineOsc) return;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.value = 55;
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    gain.gain.value = 0.04;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start();

    this.engineOsc = osc;
    this.engineGain = gain;
  }

  public updateEngineRpm(speedKmh: number, throttle: boolean): void {
    if (!this.enabled || !this.ctx || !this.engineOsc || !this.engineGain) return;
    const gearFreq = 50 + (speedKmh % 55) * 1.6 + speedKmh * 0.25;
    this.engineOsc.frequency.setTargetAtTime(gearFreq, this.ctx.currentTime, 0.06);
    const targetGain = throttle ? 0.065 : 0.032;
    this.engineGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.08);
  }

  public stopEngine(): void {
    if (this.engineOsc) {
      try {
        this.engineOsc.stop();
        this.engineOsc.disconnect();
      } catch {
        // ignore
      }
      this.engineOsc = null;
      this.engineGain = null;
    }
  }

  public playHorn(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [392, 493.88].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.1, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    });
  }

  public playNearMiss(combo: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const base = 480 + Math.min(combo, 8) * 70;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.45, now + 0.14);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playCrash(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bufferSize = ctx.sampleRate * 0.4;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.1));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 500;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  public setRadio(on: boolean): void {
    this.radioOn = on;
    if (this.radioInterval !== null) {
      window.clearInterval(this.radioInterval);
      this.radioInterval = null;
    }
    if (!on || !this.enabled) return;

    const ctx = this.ensureContext();
    if (!ctx) return;
    // Algerian Raï-inspired synth groove loop
    const scale = [293.66, 329.63, 349.23, 440, 466.16, 587.33];
    let step = 0;
    this.radioInterval = window.setInterval(() => {
      if (!this.radioOn || !this.enabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      // Kick on 0, 2
      if (step % 2 === 0) {
        const kick = this.ctx.createOscillator();
        const kg = this.ctx.createGain();
        kick.frequency.setValueAtTime(125, now);
        kick.frequency.exponentialRampToValueAtTime(42, now + 0.11);
        kg.gain.setValueAtTime(0.11, now);
        kg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        kick.connect(kg);
        kg.connect(this.ctx.destination);
        kick.start(now);
        kick.stop(now + 0.14);
      }
      // Synth melody
      if (step % 3 === 0 || step % 4 === 1) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = scale[(step * 3) % scale.length];
        g.gain.setValueAtTime(0.045, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.19);
      }
      step = (step + 1) % 16;
    }, 210);
  }

  public isRadioOn(): boolean {
    return this.radioOn;
  }
}
