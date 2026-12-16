/**
 * Built-in background music for the Season Wrapped reels: an original
 * phonk / trap loop (the TikTok-style cowbell melody, sliding 808s,
 * hi-hat rolls) synthesized live with the Web Audio API.
 *
 * Nothing is downloaded and no existing song is used, so it is free of
 * copyright issues. A real audio file can still replace it via
 * WRAPPED_MUSIC_URL in src/constants/wrappedAssets.ts.
 */

const BPM = 132;
const STEPS_PER_BAR = 16;
const BARS = 8;
const STEP = 60 / BPM / 4; // 16th note in seconds

// --- note helpers (A minor / phrygian flavour) ---
const NOTE: Record<string, number> = {
  F1: 43.65, G1: 49.0, A1: 55.0, Bb1: 58.27, C2: 65.41, D2: 73.42, E2: 82.41,
  G4: 392.0, A4: 440.0, Bb4: 466.16, C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0,
};

// 808 root per bar (8-bar progression)
const BASS_ROOTS = ['A1', 'A1', 'F1', 'G1', 'A1', 'A1', 'Bb1', 'G1'];

// kick / 808 hits per bar, two flavours
const KICK_A = [0, 3, 7, 10];
const KICK_B = [0, 6, 10, 13, 14];

// cowbell melody: step -> note (2-bar phrase, varied on repeat)
const BELL_A: Record<number, string> = { 0: 'A4', 2: 'C5', 3: 'A4', 5: 'E5', 6: 'D5', 8: 'A4', 10: 'C5', 11: 'D5', 13: 'E5', 14: 'G4' };
const BELL_B: Record<number, string> = { 0: 'A4', 2: 'Bb4', 3: 'A4', 5: 'F5', 6: 'E5', 8: 'D5', 10: 'C5', 11: 'Bb4', 12: 'A4', 14: 'E5' };
const BELL_C: Record<number, string> = { 0: 'E5', 1: 'E5', 3: 'G5', 4: 'A5', 6: 'G5', 7: 'E5', 9: 'D5', 10: 'C5', 12: 'A4', 14: 'C5' };

export class WrappedBeat {
  /** speakers=false: silent, only audible through stream() (used to record the share video) */
  constructor(private speakers = true) {}
  private out: AudioNode | null = null;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: number | null = null;
  private nextTime = 0;
  private step = 0;
  private playing = false;
  private loops = 0;

  get isPlaying() {
    return this.playing;
  }

  private ensure(): AudioContext | null {
    try {
      if (!this.ctx) {
        const C = window.AudioContext || (window as any).webkitAudioContext;
        if (!C) return null;
        this.ctx = new C();
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.ratio.value = 4;
        this.master = this.ctx.createGain();
        this.master.gain.value = 0;
        this.master.connect(comp);
        this.out = comp;
        if (this.speakers) comp.connect(this.ctx.destination);
        const len = this.ctx.sampleRate;
        this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  /** Audio of this beat as a MediaStream (for MediaRecorder). */
  stream(): MediaStream | null {
    const ctx = this.ensure();
    if (!ctx || !this.out || !('createMediaStreamDestination' in ctx)) return null;
    const dest = ctx.createMediaStreamDestination();
    this.out.connect(dest);
    if (ctx.state === 'suspended') void ctx.resume();
    return dest.stream;
  }

  /** Release the audio context (one-off instances). */
  close() {
    this.stop();
    const c = this.ctx;
    this.ctx = null;
    this.master = null;
    this.out = null;
    if (c) window.setTimeout(() => void c.close().catch(() => undefined), 500);
  }

  /** Call from a user gesture to unlock audio on mobile browsers. */
  resume() {
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  start(volume = 0.32) {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    this.resume();
    if (this.playing) return;
    this.playing = true;
    this.step = 0;
    this.loops = 0;
    this.nextTime = ctx.currentTime + 0.08;
    this.master.gain.cancelScheduledValues(ctx.currentTime);
    this.master.gain.setValueAtTime(0, ctx.currentTime);
    this.master.gain.linearRampToValueAtTime(volume, ctx.currentTime + 1.2);
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  stop() {
    if (!this.playing || !this.ctx || !this.master) return;
    this.playing = false;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value, t);
    this.master.gain.linearRampToValueAtTime(0, t + 0.4);
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  /** Short volume dip so big sound effects punch through. */
  duck(seconds = 0.6) {
    if (!this.ctx || !this.master || !this.playing) return;
    const t = this.ctx.currentTime;
    const v = this.master.gain.value;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(v, t);
    this.master.gain.linearRampToValueAtTime(v * 0.35, t + 0.05);
    this.master.gain.linearRampToValueAtTime(v, t + seconds);
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || !this.playing) return;
    while (this.nextTime < ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextTime);
      this.nextTime += STEP;
      this.step = (this.step + 1) % (STEPS_PER_BAR * BARS);
      if (this.step === 0) this.loops += 1;
    }
  }

  private playStep(globalStep: number, t: number) {
    const bar = Math.floor(globalStep / STEPS_PER_BAR);
    const s = globalStep % STEPS_PER_BAR;
    // the very first two bars build up (kick only on the downbeat, half melody)
    const intro = this.loops === 0 && bar < 2;

    // drums
    const kicks = bar % 2 === 0 ? KICK_A : KICK_B;
    if (kicks.includes(s) && !(intro && s !== 0)) {
      this.kick(t);
      const root = NOTE[BASS_ROOTS[bar]];
      const slideTo = s === 14 ? NOTE[BASS_ROOTS[(bar + 1) % BARS]] : undefined;
      this.bass(t, root, slideTo);
    }
    if (s === 4 || s === 12) this.clap(t);
    // hats: 8ths, 16ths later in the loop, rolls at bar ends
    const lastBeat = s >= 12 && bar % 4 === 3;
    if (lastBeat) {
      for (let r = 0; r < 3; r++) this.hat(t + (r * STEP) / 3, 0.22 + r * 0.05);
    } else if (s % 2 === 0 || bar >= 4) {
      this.hat(t, s % 4 === 2 ? 0.3 : 0.18);
    }

    // cowbell melody
    const phrase = bar % 4 === 3 ? BELL_C : bar % 2 === 0 ? BELL_A : BELL_B;
    const n = phrase[s];
    if (n && !(intro && bar === 0 && s > 8)) this.cowbell(t, NOTE[n]);
  }

  // ---- instruments ----

  private kick(t: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + 0.4);
  }

  private bass(t: number, freq: number, slideTo?: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 128) - 1;
      curve[i] = Math.tanh(x * 2.5);
    }
    shaper.curve = curve;
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq * 1.5, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.04);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + STEP * 2);
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + STEP * 3.6);
    o.connect(shaper).connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + STEP * 4);
  }

  private noiseHit(t: number, type: BiquadFilterType, freq: number, decay: number, vol: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + decay);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + decay + 0.02);
  }

  private clap(t: number) {
    this.noiseHit(t, 'bandpass', 1400, 0.18, 0.7);
    this.noiseHit(t + 0.012, 'bandpass', 1800, 0.12, 0.45);
  }

  private hat(t: number, vol: number) {
    this.noiseHit(t, 'highpass', 7500, 0.045, vol);
  }

  /** Classic 808-style cowbell: two detuned squares through a bandpass. */
  private cowbell(t: number, freq: number) {
    const ctx = this.ctx!;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq * 1.9;
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    for (const mult of [1, 1.4836]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = freq * mult;
      o.connect(bp);
      o.start(t);
      o.stop(t + 0.3);
    }
    bp.connect(g).connect(this.master!);
  }
}

export const wrappedBeat = new WrappedBeat();
