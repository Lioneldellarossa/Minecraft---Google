import type { MaterialGroup } from "../blocks/BlockRegistry";

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterVolume = 0.65;
  private muted = false;
  private noiseBuffer: AudioBuffer | null = null;

  public setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx?.state === "suspended") {
      void ctx.resume();
    }
  }

  public playStep(group: MaterialGroup): void {
    if (group === "none") return;
    const freqMap: Record<MaterialGroup, number> = {
      none: 120,
      stone: 190,
      metal: 280,
      wood: 155,
      grass_dirt: 115,
      sand: 340,
      snow: 420,
      foliage: 230,
      glass: 440,
      water: 300,
      lava: 140,
      wool: 110,
    };
    this.triggerNoiseBurst(freqMap[group], 0.045, 0.14);
  }

  public playBreak(group: MaterialGroup): void {
    if (group === "glass") {
      this.triggerTone(2200, 1400, 0.08, "triangle", 0.25);
      this.triggerTone(3100, 1900, 0.07, "sine", 0.2);
      this.triggerNoiseBurst(2600, 0.11, 0.25);
      return;
    }
    if (group === "wood") {
      this.triggerTone(220, 110, 0.09, "triangle", 0.28);
      this.triggerNoiseBurst(600, 0.09, 0.22);
      return;
    }
    if (group === "water") {
      this.triggerTone(280, 520, 0.1, "sine", 0.2);
      this.triggerNoiseBurst(900, 0.1, 0.18);
      return;
    }
    if (group === "sand" || group === "snow") {
      this.triggerNoiseBurst(1200, 0.1, 0.26);
      return;
    }
    if (group === "grass_dirt" || group === "foliage") {
      this.triggerTone(145, 72, 0.08, "sine", 0.24);
      this.triggerNoiseBurst(420, 0.09, 0.24);
      return;
    }
    this.triggerTone(170, 82, 0.09, "square", 0.16);
    this.triggerNoiseBurst(780, 0.1, 0.28);
  }

  public playPlace(group: MaterialGroup): void {
    const pitch =
      group === "wood"
        ? 240
        : group === "glass"
          ? 520
          : group === "sand"
            ? 320
            : 185;
    this.triggerTone(pitch, pitch * 1.18, 0.06, "triangle", 0.22);
    this.triggerNoiseBurst(pitch * 2.2, 0.05, 0.16);
  }

  public playUiClick(): void {
    this.triggerTone(620, 740, 0.04, "sine", 0.16);
  }

  public playPickup(): void {
    this.triggerTone(580, 960, 0.07, "sine", 0.22);
  }

  public playHurt(): void {
    this.triggerTone(190, 85, 0.14, "sawtooth", 0.26);
    this.triggerNoiseBurst(380, 0.1, 0.2);
  }

  public playDoor(): void {
    this.triggerTone(165, 225, 0.08, "triangle", 0.24);
  }

  public playBow(): void {
    this.triggerTone(420, 180, 0.09, "triangle", 0.22);
  }

  public playExplosion(): void {
    this.triggerTone(110, 32, 0.45, "sawtooth", 0.38);
    this.triggerNoiseBurst(260, 0.45, 0.45);
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || this.masterVolume <= 0) return null;
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  private triggerTone(
    startFreq: number,
    endFreq: number,
    durationSec: number,
    type: OscillatorType,
    gainLevel: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, endFreq),
      now + durationSec,
    );

    gain.gain.setValueAtTime(gainLevel * this.masterVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.01);
  }

  private triggerNoiseBurst(
    centerFreq: number,
    durationSec: number,
    gainLevel: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (!this.noiseBuffer) {
      const length = Math.floor(ctx.sampleRate * 0.5);
      const buf = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(centerFreq, now);
    filter.Q.setValueAtTime(1.2, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainLevel * this.masterVolume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + durationSec + 0.01);
  }
}
