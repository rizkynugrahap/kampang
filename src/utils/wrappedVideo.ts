/**
 * Season Wrapped → shareable video.
 *
 * 1. Each slide is rendered off-screen (final animation state) and snapshotted to a canvas.
 * 2. The snapshots are played on a 720×1280 canvas with story-style transitions,
 *    recorded together with the built-in phonk beat through MediaRecorder.
 * MP4 when the browser can record it (Safari, recent Chrome), otherwise WebM.
 */
import { domToCanvas } from 'modern-screenshot';
import { WrappedBeat } from './wrappedBeat';

export const VIDEO_W = 720;
export const VIDEO_H = 1280;

export interface VideoSlide {
  canvas: HTMLCanvasElement;
  /** flash + punch-in on entry */
  boom?: boolean;
  seconds?: number;
}

export interface VideoResult {
  blob: Blob;
  mime: string;
  ext: 'mp4' | 'webm';
}

const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4;codecs=avc1,opus',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function videoSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype
  );
}

function pickMime(): string {
  for (const m of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      /* ignore */
    }
  }
  return '';
}

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/** Wait until every <img> inside root has finished (loaded or given up), max `timeout` ms. */
export async function waitForImages(root: HTMLElement, timeout = 8000): Promise<void> {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const imgs = Array.from(root.querySelectorAll('img'));
    if (imgs.every((i) => i.complete)) return;
    await sleep(150);
  }
}

let fontCssPromise: Promise<string> | null = null;

/**
 * The Google Fonts stylesheet is cross-origin, so the screenshot library can't read it and the
 * slides would fall back to a plain font. Fetch it ourselves and inline the font files as data URLs.
 */
function embeddedFontCss(): Promise<string> {
  if (fontCssPromise) return fontCssPromise;
  fontCssPromise = (async () => {
    const link = document.querySelector<HTMLLinkElement>('link[href*="fonts.googleapis.com/css"]');
    if (!link) return '';
    const css = await (await fetch(link.href)).text();
    const urls = Array.from(new Set(Array.from(css.matchAll(/url\((['"]?)(https:[^)'"]+)\1\)/g), (m) => m[2])));
    const inlined = new Map<string, string>();
    await Promise.all(
      urls.map(async (u) => {
        try {
          const blob = await (await fetch(u)).blob();
          const data = await new Promise<string>((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(String(r.result));
            r.onerror = () => rej(r.error);
            r.readAsDataURL(blob);
          });
          inlined.set(u, data);
        } catch {
          /* keep remote url */
        }
      })
    );
    return css.replace(/url\((['"]?)(https:[^)'"]+)\1\)/g, (all, _q, u) => (inlined.has(u) ? `url(${inlined.get(u)})` : all));
  })().catch(() => {
    fontCssPromise = null;
    return '';
  });
  return fontCssPromise;
}

/** Snapshot one slide element (already laid out at its CSS size) to a VIDEO_W×VIDEO_H canvas. */
export async function snapshotSlide(el: HTMLElement): Promise<HTMLCanvasElement> {
  const rect = el.getBoundingClientRect();
  const scale = VIDEO_W / (rect.width || 360);
  const cssText = await embeddedFontCss();
  const c = await domToCanvas(el, {
    scale,
    ...(cssText ? { font: { cssText } } : {}),
    width: rect.width,
    height: rect.height,
    timeout: 8000,
    // images are already same-origin (proxied) in export mode; anything else that fails is just left blank
    fetch: { requestInit: { cache: 'force-cache' } },
  });
  if (c.width === VIDEO_W && c.height === VIDEO_H) return c;
  const out = document.createElement('canvas');
  out.width = VIDEO_W;
  out.height = VIDEO_H;
  out.getContext('2d')!.drawImage(c, 0, 0, VIDEO_W, VIDEO_H);
  return out;
}

/**
 * MediaRecorder writes a *fragmented* MP4 (or a WebM) whose header says the duration is 0, so phone galleries,
 * WhatsApp and desktop players show/play it as ~1 second. Rewrite it into a normal, single MP4 (same video and
 * audio data, no re-encoding) with the real duration and the index at the front.
 */
export async function finalizeVideo(blob: Blob): Promise<VideoResult | null> {
  try {
    const { Input, Output, Conversion, BlobSource, BufferTarget, Mp4OutputFormat, ALL_FORMATS } = await import('mediabunny');
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const conversion = await Conversion.init({ input, output, showWarnings: false });
    if (!conversion.isValid || conversion.discardedTracks.length) {
      console.warn('[wrapped] remux not possible', conversion.discardedTracks);
      return null;
    }
    await conversion.execute();
    if (!target.buffer) return null;
    const out = new Blob([target.buffer], { type: 'video/mp4' });
    return { blob: out, mime: 'video/mp4', ext: 'mp4' };
  } catch (e) {
    console.warn('[wrapped] remux failed, keeping the raw recording', e);
    return null;
  }
}

const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

/** Play the slides on a canvas in real time and record them (with the beat) to a video file. */
export async function recordSlides(
  slides: VideoSlide[],
  opts: {
    title: string;
    onProgress?: (p: number) => void;
    signal?: { cancelled: boolean };
    /** same-origin audio (uploaded mp3) to use instead of the built-in beat */
    song?: { url: string; start: number };
  }
): Promise<VideoResult> {
  const canvas = document.createElement('canvas');
  canvas.width = VIDEO_W;
  canvas.height = VIDEO_H;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, VIDEO_W, VIDEO_H);

  const FPS = 30;
  const stream = canvas.captureStream(FPS);
  // soundtrack: the uploaded song if there is one, else the built-in beat (never to the speakers)
  let beat: WrappedBeat | null = null;
  let songEl: HTMLAudioElement | null = null;
  let songCtx: AudioContext | null = null;
  let songGain: GainNode | null = null;
  if (opts.song) {
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      songCtx = new AC();
      songEl = new Audio(opts.song.url);
      songEl.loop = true;
      songEl.preload = 'auto';
      await new Promise<void>((res, rej) => {
        songEl!.onloadedmetadata = () => res();
        songEl!.onerror = () => rej(new Error('lagu tidak bisa dibaca'));
      });
      songEl.currentTime = Math.min(opts.song.start, Math.max(0, (songEl.duration || 0) - 1));
      const src = songCtx.createMediaElementSource(songEl);
      songGain = songCtx.createGain();
      songGain.gain.value = 0.9;
      const dest = songCtx.createMediaStreamDestination();
      src.connect(songGain).connect(dest);
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    } catch (e) {
      console.warn('[wrapped] song for video failed, using the beat', e);
      songEl = null;
      void songCtx?.close().catch(() => undefined);
      songCtx = null;
    }
  }
  if (!songEl) {
    beat = new WrappedBeat(false);
    beat.stream()?.getAudioTracks().forEach((t) => stream.addTrack(t));
  }

  const mime = pickMime();
  const rec = new MediaRecorder(stream, {
    ...(mime ? { mimeType: mime } : {}),
    videoBitsPerSecond: 3_500_000,
    audioBitsPerSecond: 128_000,
  });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((r) => (rec.onstop = () => r()));

  const timeline: { start: number; end: number; s: VideoSlide }[] = [];
  let t0 = 0;
  slides.forEach((s, i) => {
    const d = s.seconds ?? (i === 0 ? 3 : i === slides.length - 1 ? 3.6 : 2.7);
    timeline.push({ start: t0, end: t0 + d, s });
    t0 += d;
  });
  const total = t0 + 0.4;

  const drawFrame = (t: number) => {
    const idx = Math.max(
      0,
      timeline.findIndex((x) => t >= x.start && t < x.end)
    );
    const cur = timeline[t >= total - 0.4 ? timeline.length - 1 : idx];
    const local = t - cur.start;
    const dur = cur.end - cur.start;
    g.save();
    g.fillStyle = '#000';
    g.fillRect(0, 0, VIDEO_W, VIDEO_H);

    // previous slide underneath during the first 0.3s
    const prev = timeline[timeline.indexOf(cur) - 1];
    const enter = easeOut(local / 0.35);
    if (prev && local < 0.35) {
      g.globalAlpha = 1 - enter;
      g.drawImage(prev.s.canvas, 0, 0);
      g.globalAlpha = 1;
    }

    // current slide: punch-in + tiny rotation, then slow ken-burns
    const punch = cur.s.boom ? 0.14 : 0.08;
    const scale = 1 + punch * (1 - enter) + 0.035 * (local / dur);
    const rot = ((cur.s.boom ? 2.2 : 1.2) * (1 - enter) * Math.PI) / 180;
    g.globalAlpha = Math.min(1, 0.15 + enter);
    g.translate(VIDEO_W / 2, VIDEO_H / 2);
    g.rotate(rot);
    g.scale(scale, scale);
    g.drawImage(cur.s.canvas, -VIDEO_W / 2, -VIDEO_H / 2);
    g.restore();

    // boom flash
    if (cur.s.boom && local < 0.18) {
      g.fillStyle = `rgba(255,255,255,${0.55 * (1 - local / 0.18)})`;
      g.fillRect(0, 0, VIDEO_W, VIDEO_H);
    }

    // story progress bars
    const n = timeline.length;
    const pad = 18;
    const gap = 6;
    const bw = (VIDEO_W - pad * 2 - gap * (n - 1)) / n;
    timeline.forEach((x, i) => {
      const p = t >= x.end ? 1 : t <= x.start ? 0 : (t - x.start) / (x.end - x.start);
      const x0 = pad + i * (bw + gap);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(x0, 22, bw, 6);
      g.fillStyle = 'rgba(255,255,255,0.95)';
      g.fillRect(x0, 22, bw * p, 6);
    });

    // watermark
    g.font = "bold 22px 'Space Grotesk', system-ui, sans-serif";
    g.textAlign = 'center';
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.fillStyle = '#fff';
    g.strokeText(opts.title, VIDEO_W / 2, VIDEO_H - 26);
    g.fillText(opts.title, VIDEO_W / 2, VIDEO_H - 26);
  };

  drawFrame(0);
  rec.start(500);
  if (songEl && songCtx) {
    if (songCtx.state === 'suspended') await songCtx.resume().catch(() => undefined);
    await songEl.play().catch(() => undefined);
  } else beat?.start(0.5);
  const startAt = performance.now();

  await new Promise<void>((resolve) => {
    // setInterval keeps going (throttled) if the tab loses focus, unlike requestAnimationFrame
    const id = window.setInterval(() => {
      const t = (performance.now() - startAt) / 1000;
      if (opts.signal?.cancelled || t >= total) {
        window.clearInterval(id);
        drawFrame(Math.min(t, total - 0.01));
        resolve();
        return;
      }
      drawFrame(t);
      // fade the song out over the last 1.5 s
      if (songGain && songCtx && total - t < 1.5) songGain.gain.value = 0.9 * Math.max(0, (total - t) / 1.5);
      opts.onProgress?.(t / total);
    }, 1000 / FPS);
  });

  beat?.stop();
  await sleep(350);
  rec.stop();
  await stopped;
  beat?.close();
  songEl?.pause();
  void songCtx?.close().catch(() => undefined);
  stream.getTracks().forEach((t) => t.stop());

  const type = rec.mimeType || mime || 'video/webm';
  const raw = new Blob(chunks, { type: type.split(';')[0] });
  const fixed = await finalizeVideo(raw);
  if (fixed) return fixed;
  return { blob: raw, mime: type, ext: type.includes('mp4') ? 'mp4' : 'webm' };
}
