import type { ExperienceStage } from '../store/experienceStore';

/**
 * Original procedural Web Audio API soundscape for "Language of Love".
 * Generates a warm film-score ambient pad, stereo convolution reverb,
 * organic wind/swell textures, delicate glass chimes, and felt-piano tones.
 * Zero external audio files.
 */
export class LoveAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientBus: GainNode | null = null;
  private fxBus: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private padPanner: StereoPannerNode | null = null;
  private analyser: AnalyserNode | null = null;
  private droneOscs: OscillatorNode[] = [];
  private droneGains: GainNode[] = [];
  private lfoOsc: OscillatorNode | null = null;

  private schedulerId: number | null = null;
  private currentStage: ExperienceStage = 'SCATTER';
  private chordIndex = 0;
  private isDisposed = false;
  private isEnabled = true;
  private isAmbientOnly = false;
  private volume = 0.72;
  private freqBins = new Uint8Array(32);

  // Intimate cinematic chord progression (Dmaj9 -> F#m11 -> Bm9 -> Gmaj9)
  private readonly chords: number[][] = [
    [146.83, 220.0, 277.18, 329.63, 369.99], // Dmaj9
    [185.0, 220.0, 277.18, 329.63, 440.0],   // F#m11
    [123.47, 185.0, 220.0, 293.66, 369.99],  // Bm9
    [196.0, 246.94, 293.66, 369.99, 440.0],  // Gmaj9
  ];

  // D major pentatonic sparkling upper frequencies
  private readonly shimmerScale: number[] = [
    587.33, 659.25, 739.99, 880.0, 987.77, 1174.66, 1318.51, 1479.98,
  ];

  public init(): boolean {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return true;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioCtx) return false;

    const ctx = new AudioCtx();
    this.ctx = ctx;
    this.isDisposed = false;

    // Master chain: ambientBus + fxBus -> compressor -> masterGain -> analyser -> destination
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(this.isEnabled ? this.volume * 0.75 : 0.0001, ctx.currentTime);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-18, ctx.currentTime);
    compressor.knee.setValueAtTime(16, ctx.currentTime);
    compressor.ratio.setValueAtTime(3.2, ctx.currentTime);
    compressor.attack.setValueAtTime(0.04, ctx.currentTime);
    compressor.release.setValueAtTime(0.35, ctx.currentTime);

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    analyser.smoothingTimeConstant = 0.86;
    this.freqBins = new Uint8Array(analyser.frequencyBinCount);

    const ambientBus = ctx.createGain();
    ambientBus.gain.setValueAtTime(0.85, ctx.currentTime);

    const fxBus = ctx.createGain();
    fxBus.gain.setValueAtTime(this.isAmbientOnly ? 0.0 : 0.85, ctx.currentTime);

    // Algorithmic stereo cathedral-like impulse reverb (4.6s warm tail)
    const reverb = ctx.createConvolver();
    reverb.buffer = this.buildImpulseResponse(ctx, 4.6, 2.8);

    const reverbWet = ctx.createGain();
    reverbWet.gain.setValueAtTime(0.55, ctx.currentTime);

    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(620, ctx.currentTime);
    padFilter.Q.setValueAtTime(0.9, ctx.currentTime);

    const padPanner = ctx.createStereoPanner();
    padPanner.pan.setValueAtTime(0, ctx.currentTime);

    ambientBus.connect(padFilter);
    padFilter.connect(padPanner);
    padPanner.connect(compressor);
    padPanner.connect(reverb);

    fxBus.connect(compressor);
    fxBus.connect(reverb);

    reverb.connect(reverbWet);
    reverbWet.connect(compressor);

    compressor.connect(masterGain);
    masterGain.connect(analyser);
    analyser.connect(ctx.destination);

    this.masterGain = masterGain;
    this.ambientBus = ambientBus;
    this.fxBus = fxBus;
    this.reverbNode = reverb;
    this.padFilter = padFilter;
    this.padPanner = padPanner;
    this.analyser = analyser;

    this.startWarmDrone(ctx, ambientBus);
    this.startChordScheduler();

    return true;
  }

  private buildImpulseResponse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const channelData = impulse.getChannelData(ch);
      let prev = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay) * Math.min(1, i / (sampleRate * 0.04));
        const white = Math.random() * 2 - 1;
        // Soft low-passed diffuse tail so reverb sounds velvety, never metallic
        prev = prev * 0.72 + white * 0.28;
        channelData[i] = prev * env * 0.65;
      }
    }
    return impulse;
  }

  private startWarmDrone(ctx: AudioContext, dest: AudioNode) {
    // Sub-warmth D2 (73.42Hz) + fifth A2 (110Hz) + breathy octave D3 (146.83Hz)
    const freqs = [73.42, 110.0, 146.83];
    const gains = [0.14, 0.08, 0.06];

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, ctx.currentTime);
      osc.detune.setValueAtTime((idx - 1) * 4, ctx.currentTime);

      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(gains[idx], ctx.currentTime + 3.2);

      osc.connect(g);
      g.connect(dest);
      osc.start();

      this.droneOscs.push(osc);
      this.droneGains.push(g);
    });

    // Slow stereo breathing LFO
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.075, ctx.currentTime);
    lfoGain.gain.setValueAtTime(0.22, ctx.currentTime);
    if (this.padPanner) {
      lfo.connect(lfoGain);
      lfoGain.connect(this.padPanner.pan);
    }
    lfo.start();
    this.lfoOsc = lfo;
  }

  private startChordScheduler() {
    this.playPadChord(this.chords[0], 6.5, 0.085);

    const step = () => {
      if (this.isDisposed || !this.ctx) return;

      this.chordIndex = (this.chordIndex + 1) % this.chords.length;
      const chord = this.chords[this.chordIndex];

      if (this.currentStage === 'SCATTER') {
        this.playPadChord(chord, 7.2, 0.075);
        if (Math.random() < 0.75) {
          this.playGlassChime(
            this.shimmerScale[Math.floor(Math.random() * this.shimmerScale.length)],
            0.032,
            (Math.random() - 0.5) * 1.4
          );
        }
      } else if (this.currentStage === 'STEM') {
        this.playPadChord(chord, 6.2, 0.11);
        this.playGlassChime(chord[2] * 2, 0.04, (Math.random() - 0.5) * 0.9);
      } else if (this.currentStage === 'BLOOM') {
        this.playPadChord(chord, 6.8, 0.145);
        this.playSparkleArpeggio(chord, 3, 0.042);
      } else {
        // QUOTE — quieter, spacious intimate sustain
        this.playPadChord(chord, 8.0, 0.068);
        if (Math.random() < 0.55) {
          this.playFeltPianoNote(chord[Math.floor(Math.random() * 3) + 1] * 2, 0.055);
        }
      }

      this.schedulerId = window.setTimeout(step, 5200);
    };

    this.schedulerId = window.setTimeout(step, 4600);
  }

  private playPadChord(freqs: number[], duration: number, peakGain: number) {
    if (!this.ctx || !this.ambientBus) return;
    const now = this.ctx.currentTime;

    freqs.forEach((freq, i) => {
      if (!this.ctx || !this.ambientBus) return;
      const oscA = this.ctx.createOscillator();
      const oscB = this.ctx.createOscillator();
      const voiceGain = this.ctx.createGain();
      const panner = this.ctx.createStereoPanner();

      oscA.type = 'sine';
      oscB.type = 'triangle';
      oscA.frequency.setValueAtTime(freq, now);
      oscB.frequency.setValueAtTime(freq, now);
      oscA.detune.setValueAtTime(-5 + i * 2, now);
      oscB.detune.setValueAtTime(5 - i * 1.5, now);

      const perVoice = (peakGain / freqs.length) * (i === 0 ? 1.2 : 0.9);
      voiceGain.gain.setValueAtTime(0.0001, now);
      voiceGain.gain.linearRampToValueAtTime(perVoice, now + duration * 0.36);
      voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + duration + 1.8);

      panner.pan.setValueAtTime(((i / (freqs.length - 1)) - 0.5) * 0.7, now);

      oscA.connect(voiceGain);
      oscB.connect(voiceGain);
      voiceGain.connect(panner);
      panner.connect(this.ambientBus);

      oscA.start(now);
      oscB.start(now);
      oscA.stop(now + duration + 2.0);
      oscB.stop(now + duration + 2.0);
    });
  }

  private playGlassChime(freq: number, gainAmt: number, pan = 0) {
    if (!this.ctx || !this.fxBus || this.isAmbientOnly) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const panner = this.ctx.createStereoPanner();

    osc.type = 'sine';
    overtone.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    overtone.frequency.setValueAtTime(freq * 2.003, now);

    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.22, now);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainAmt, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);

    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);

    osc.connect(g);
    overtone.connect(oGain);
    oGain.connect(g);
    g.connect(panner);
    panner.connect(this.fxBus);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + 3.6);
    overtone.stop(now + 3.6);
  }

  private playFeltPianoNote(freq: number, gainAmt: number) {
    if (!this.ctx || !this.ambientBus) return;
    const now = this.ctx.currentTime;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2, now);

    const harmGain = this.ctx.createGain();
    harmGain.gain.setValueAtTime(0.18, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 3.5, now);
    filter.frequency.exponentialRampToValueAtTime(freq * 1.1, now + 2.8);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainAmt, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 4.8);

    osc1.connect(filter);
    osc2.connect(harmGain);
    harmGain.connect(filter);
    filter.connect(g);
    g.connect(this.ambientBus);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 5.0);
    osc2.stop(now + 5.0);
  }

  private playOrganicWhoosh(duration: number, startFreq: number, endFreq: number, peakGain: number) {
    if (!this.ctx || !this.fxBus || this.isAmbientOnly) return;
    const now = this.ctx.currentTime;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Pink-ish soft filtered noise
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2) * 0.35;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.8, now);
    filter.frequency.setValueAtTime(startFreq, now);
    filter.frequency.exponentialRampToValueAtTime(endFreq, now + duration);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peakGain, now + duration * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.fxBus);

    src.start(now);
    src.stop(now + duration + 0.05);
  }

  private playSparkleArpeggio(chord: number[], notesCount: number, gainAmt: number) {
    if (!this.ctx || this.isAmbientOnly) return;
    for (let i = 0; i < notesCount; i++) {
      window.setTimeout(() => {
        if (this.isDisposed) return;
        const base = chord[i % chord.length];
        const freq = base * (i >= 2 ? 4 : 2);
        this.playGlassChime(freq, gainAmt, (i / Math.max(1, notesCount - 1) - 0.5) * 1.2);
      }, i * 320);
    }
  }

  public onStageChange(stage: ExperienceStage) {
    this.currentStage = stage;
    if (!this.ctx || !this.padFilter) return;

    const now = this.ctx.currentTime;
    const chord = this.chords[this.chordIndex];

    if (stage === 'SCATTER') {
      this.padFilter.frequency.setTargetAtTime(520, now, 1.4);
      this.playGlassChime(880, 0.038, -0.4);
    } else if (stage === 'STEM') {
      this.padFilter.frequency.setTargetAtTime(980, now, 1.2);
      this.playOrganicWhoosh(2.8, 180, 720, 0.065);
      this.playPadChord(chord, 5.5, 0.11);
    } else if (stage === 'BLOOM') {
      this.padFilter.frequency.setTargetAtTime(1850, now, 1.1);
      this.playOrganicWhoosh(3.4, 260, 1400, 0.08);
      this.playPadChord(this.chords[0], 7.0, 0.16);
      this.playSparkleArpeggio(this.chords[0], 5, 0.048);
    } else if (stage === 'QUOTE') {
      this.padFilter.frequency.setTargetAtTime(640, now, 1.8);
      // Delicate emotional felt-piano resolution
      window.setTimeout(() => {
        if (!this.isDisposed) this.playFeltPianoNote(587.33, 0.075); // D5
      }, 280);
      window.setTimeout(() => {
        if (!this.isDisposed) this.playFeltPianoNote(739.99, 0.065); // F#5
      }, 950);
    }
  }

  public onCameraInteract(distance: number, speed: number) {
    if (!this.ctx || !this.padFilter) return;
    const now = this.ctx.currentTime;

    // Close inspection gently opens harmonic shimmer; pulling back warms it
    const closeFactor = Math.max(0, Math.min(1, 1 - (distance - 2.2) / 11.0));
    const stageBase =
      this.currentStage === 'BLOOM' ? 1650 : this.currentStage === 'STEM' ? 920 : 580;
    const targetFreq = stageBase + closeFactor * 950 + Math.min(400, speed * 120);
    this.padFilter.frequency.setTargetAtTime(targetFreq, now, 0.35);
  }

  public onPhraseAccent(seed: number) {
    if (!this.ctx || !this.isEnabled || this.isAmbientOnly) return;
    const idx = Math.floor(seed * this.shimmerScale.length) % this.shimmerScale.length;
    this.playGlassChime(this.shimmerScale[idx], 0.024, (seed - 0.5) * 1.1);
  }

  public setEnabled(enabled: boolean) {
    this.isEnabled = enabled;
    if (!this.ctx || !this.masterGain) return;
    if (enabled && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(enabled ? this.volume * 0.75 : 0.0001, now, 0.18);
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (!this.ctx || !this.masterGain || !this.isEnabled) return;
    this.masterGain.gain.setTargetAtTime(this.volume * 0.75, this.ctx.currentTime, 0.1);
  }

  public setAmbientOnly(ambientOnly: boolean) {
    this.isAmbientOnly = ambientOnly;
    if (!this.ctx || !this.fxBus) return;
    this.fxBus.gain.setTargetAtTime(ambientOnly ? 0.0 : 0.85, this.ctx.currentTime, 0.25);
  }

  public getWaveformLevels(outBars: number[]): void {
    if (!this.analyser || !this.isEnabled) {
      for (let i = 0; i < outBars.length; i++) outBars[i] = 0.08;
      return;
    }
    this.analyser.getByteFrequencyData(this.freqBins);
    const step = Math.max(1, Math.floor(this.freqBins.length / outBars.length));
    for (let i = 0; i < outBars.length; i++) {
      const raw = this.freqBins[Math.min(this.freqBins.length - 1, i * step)] / 255;
      outBars[i] = Math.max(0.1, Math.min(1, raw * 1.45));
    }
  }

  public dispose() {
    this.isDisposed = true;
    if (this.schedulerId !== null) {
      clearTimeout(this.schedulerId);
      this.schedulerId = null;
    }
    this.droneOscs.forEach((osc) => {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // ignore already stopped
      }
    });
    this.droneOscs = [];
    this.droneGains = [];
    if (this.lfoOsc) {
      try {
        this.lfoOsc.stop();
        this.lfoOsc.disconnect();
      } catch {
        // ignore
      }
      this.lfoOsc = null;
    }
    if (this.reverbNode) {
      this.reverbNode.disconnect();
      this.reverbNode = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export const sharedAudioEngine = new LoveAudioEngine();
