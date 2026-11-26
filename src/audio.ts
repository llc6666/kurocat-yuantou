import { invoke, isTauri } from '@tauri-apps/api/core';
import hiss01 from './assets/yuantou/hiss-01.wav';
import hiss02 from './assets/yuantou/hiss-02.wav';
import hiss03 from './assets/yuantou/hiss-03.wav';
import hiss04 from './assets/yuantou/hiss-04.wav';

const HISS_FILES = [hiss01, hiss02, hiss03, hiss04];
const usesWindowsAudio = () => isTauri() && /Windows/i.test(navigator.userAgent);

class CatAudio {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private graphReady = false;
  private masterGain: GainNode | null = null;
  private currentIntensity = 0;
  private hiss: AudioBufferSourceNode | null = null;
  private hissBuffers: Array<Promise<AudioBuffer> | undefined> = [];
  private hissEpoch = 0;
  private hissQueued = false;
  private nativeHiss = false;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.setPurrIntensity(0);
      this.stopHiss();
    }
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private loadHiss(index: number, ctx: AudioContext): Promise<AudioBuffer> {
    return this.hissBuffers[index] ??= fetch(HISS_FILES[index]).then(async (result) => {
      if (!result.ok) throw new Error(`Hiss sound ${index} could not be loaded`);
      return ctx.decodeAudioData(await result.arrayBuffer());
    }).catch((error) => {
      this.hissBuffers[index] = undefined;
      throw error;
    });
  }

  public prepareHisses(): void {
    if (usesWindowsAudio()) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    for (const index of HISS_FILES.keys()) void this.loadHiss(index, ctx).catch(() => {});
  }

  public playHiss(index: number): void {
    if (!this.enabled || !HISS_FILES[index] || this.hiss || this.hissQueued) return;
    if (usesWindowsAudio()) {
      const epoch = this.hissEpoch;
      this.nativeHiss = true;
      void invoke<boolean>('set_yuantou_hiss', { clip: index }).catch(() => false).then((playing) => {
        if (playing || epoch !== this.hissEpoch) return;
        this.nativeHiss = false;
        this.playWebHiss(index);
      });
      return;
    }
    this.playWebHiss(index);
  }

  private playWebHiss(index: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const cueEpoch = this.hissEpoch;
    this.hissQueued = true;
    void this.loadHiss(index, ctx).then((buffer) => {
      if (!this.enabled || this.hissEpoch !== cueEpoch) return;
      const source = ctx.createBufferSource();
      const volume = ctx.createGain();
      source.buffer = buffer;
      volume.gain.value = .76;
      source.connect(volume).connect(ctx.destination);
      source.onended = () => {
        if (this.hiss === source) this.hiss = null;
        source.disconnect();
        volume.disconnect();
      };
      source.start();
      this.hiss = source;
    }).catch(() => {}).finally(() => {
      if (this.hissEpoch === cueEpoch) this.hissQueued = false;
    });
  }

  public stopHiss(): void {
    this.hissEpoch += 1;
    this.hissQueued = false;
    if (this.nativeHiss) {
      this.nativeHiss = false;
      void invoke('set_yuantou_hiss', { clip: null }).catch(() => {});
    }
    this.hiss?.stop();
    this.hiss = null;
  }

  private ensurePurrGraph(): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (this.graphReady) return true;

    const sampleRate = ctx.sampleRate;
    const bufLen = Math.floor(sampleRate * 3.0);
    const noiseBuf = ctx.createBuffer(1, bufLen, sampleRate);
    const data = noiseBuf.getChannelData(0);
    // Smooth warm noise buffer for organic feline throat & breath texture
    for (let i = 0; i < bufLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    // Layer 1: Warm chest rumble (~190 Hz)
    const warmFilter = ctx.createBiquadFilter();
    warmFilter.type = 'bandpass';
    warmFilter.frequency.value = 190;
    warmFilter.Q.value = 1.15;
    const warmGain = ctx.createGain();
    warmGain.gain.value = 1.45;

    // Layer 2: Soft breathy throat resonance (~520 Hz)
    const breathFilter = ctx.createBiquadFilter();
    breathFilter.type = 'bandpass';
    breathFilter.frequency.value = 520;
    breathFilter.Q.value = 1.4;
    const breathGain = ctx.createGain();
    breathGain.gain.value = 0.34;

    // 24.5 Hz feline purr flutter amplitude modulation (0.30 .. 1.00)
    const flutterGain = ctx.createGain();
    flutterGain.gain.value = 0.65;
    const flutterLfo = ctx.createOscillator();
    flutterLfo.type = 'sine';
    flutterLfo.frequency.value = 24.5;
    const flutterDepth = ctx.createGain();
    flutterDepth.gain.value = 0.35;
    flutterLfo.connect(flutterDepth);
    flutterDepth.connect(flutterGain.gain);

    // Slow cozy breathing cadence (~0.68 Hz: inhale/exhale swell)
    const breathCycleGain = ctx.createGain();
    breathCycleGain.gain.value = 0.76;
    const breathLfo = ctx.createOscillator();
    breathLfo.type = 'sine';
    breathLfo.frequency.value = 0.68;
    const breathDepth = ctx.createGain();
    breathDepth.gain.value = 0.24;
    breathLfo.connect(breathDepth);
    breathDepth.connect(breathCycleGain.gain);

    // Soft lowpass polish so it sounds cozy on both speakers & headphones
    const polishFilter = ctx.createBiquadFilter();
    polishFilter.type = 'lowpass';
    polishFilter.frequency.value = 1400;

    // Master output gain (starts silent, ramps smoothly during petting)
    const master = ctx.createGain();
    master.gain.value = 0;

    noiseSrc.connect(warmFilter);
    warmFilter.connect(warmGain);
    warmGain.connect(flutterGain);

    noiseSrc.connect(breathFilter);
    breathFilter.connect(breathGain);
    breathGain.connect(flutterGain);

    flutterGain.connect(breathCycleGain);
    breathCycleGain.connect(polishFilter);
    polishFilter.connect(master);
    master.connect(ctx.destination);

    noiseSrc.start();
    flutterLfo.start();
    breathLfo.start();

    this.masterGain = master;
    this.graphReady = true;
    return true;
  }

  /**
   * Smoothly drives real-time organic cat purring (0 = silent, 1 = full cozy purr).
   */
  public setPurrIntensity(intensity: number): void {
    const target = this.enabled ? Math.max(0, Math.min(1, intensity)) : 0;
    if (target <= 0.01 && !this.graphReady) return;
    if (Math.abs(target - this.currentIntensity) < 0.005) return;
    this.currentIntensity = target;

    if (target > 0.01 && !this.ensurePurrGraph()) return;
    if (!this.ctx || !this.masterGain) return;

    if (target > 0.01 && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    const targetGain = target * 0.26;
    const timeConst = target > 0.01 ? 0.14 : 0.22;
    this.masterGain.gain.setTargetAtTime(targetGain, now, timeConst);
  }
}

export const catAudio = new CatAudio();
