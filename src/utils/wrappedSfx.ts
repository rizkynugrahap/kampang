/**
 * Tiny synthesized sound effects for the Season Wrapped reels
 * (no audio files): a "vine boom"-ish drop, a bubbly pop, a correct ding
 * and a wrong-answer buzz. Muted state is remembered per device.
 */
import { safeGetItem, safeSetItem } from './storage';

const KEY = 'pantos_wrapped_sfx';
let ctx: AudioContext | null = null;

export function sfxEnabled(): boolean {
  return safeGetItem(KEY) !== 'off';
}

export function setSfxEnabled(on: boolean) {
  safeSetItem(KEY, on ? 'on' : 'off');
}

function ac(): AudioContext | null {
  if (!sfxEnabled()) return null;
  try {
    if (!ctx) {
      const C = window.AudioContext || (window as any).webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freqFrom: number, freqTo: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freqFrom, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, freqTo), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export const sfx = {
  /** deep dramatic drop for big reveals */
  boom() {
    tone(160, 38, 0.9, 'sine', 0.7);
    tone(80, 30, 0.9, 'triangle', 0.35);
  },
  pop() {
    tone(500, 900, 0.08, 'sine', 0.18);
  },
  whoosh() {
    tone(1200, 200, 0.25, 'sawtooth', 0.04);
  },
  ding() {
    tone(880, 880, 0.18, 'triangle', 0.25);
    tone(1320, 1320, 0.3, 'triangle', 0.2, 0.12);
  },
  buzz() {
    tone(140, 110, 0.35, 'square', 0.12);
  },
};

export type SfxName = keyof typeof sfx;
