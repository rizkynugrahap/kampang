/**
 * YouTube background music for Season Wrapped.
 *
 * Admin pastes YouTube / YouTube Music links (stored in Firestore app_meta/wrapped_music).
 * The reels play them through a tiny, practically invisible YouTube IFrame player that is
 * controlled by the Wrapped play/pause + speaker buttons.
 *
 * Note: YouTube's embed policy expects a visible player — hiding it is the app owner's call.
 * Videos whose owner disabled embedding (error 101/150) are skipped automatically; when no
 * link works the reels fall back to the built-in phonk beat.
 */

export interface YoutubeTrack {
  id: string;
  start: number;
  /** original link as typed by the admin */
  url: string;
}

const ID_RE = /^[A-Za-z0-9_-]{11}$/;

/** "90", "90s", "1m30s", "1h2m3s", "1:30" → seconds */
function parseTime(raw: string | null | undefined): number {
  if (!raw) return 0;
  const s = raw.trim();
  if (/^\d+$/.test(s)) return Number(s);
  if (/^\d+(:\d{1,2}){1,2}$/.test(s)) return s.split(':').reduce((acc, p) => acc * 60 + Number(p), 0);
  const m = s.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!m) return 0;
  return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
}

/** Accepts youtu.be, youtube.com/watch, /shorts, /embed, /live, music.youtube.com, or a bare 11-char id. */
export function parseYoutubeLink(input: string): YoutubeTrack | null {
  const raw = input.trim();
  if (!raw) return null;
  if (ID_RE.test(raw)) return { id: raw, start: 0, url: raw };
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\.|^m\./, '');
  let id: string | null = null;
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
  else if (host.endsWith('youtube.com') || host === 'youtube-nocookie.com') {
    id = url.searchParams.get('v');
    if (!id) {
      const m = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/?#]+)/);
      if (m) id = m[1];
    }
  }
  if (!id || !ID_RE.test(id)) return null;
  const start = parseTime(url.searchParams.get('t') || url.searchParams.get('start'));
  return { id, start, url: raw };
}

export function parseYoutubeLinks(links: string[] | undefined | null): YoutubeTrack[] {
  return (links || []).map(parseYoutubeLink).filter((t): t is YoutubeTrack => Boolean(t));
}

// ---- IFrame API loader -------------------------------------------------------

/* Minimal typings for the parts of the YouTube IFrame API we use. */
export interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  mute(): void;
  unMute(): void;
  isMuted(): boolean;
  setVolume(v: number): void;
  loadVideoById(opts: { videoId: string; startSeconds?: number }): void;
  cueVideoById(opts: { videoId: string; startSeconds?: number }): void;
  getPlayerState(): number;
  getVideoData?(): { title?: string; author?: string };
  destroy(): void;
}

interface YTNamespace {
  Player: new (
    el: HTMLElement,
    opts: {
      width?: number | string;
      height?: number | string;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: { target: YTPlayer }) => void;
        onStateChange?: (e: { data: number; target: YTPlayer }) => void;
        onError?: (e: { data: number; target: YTPlayer }) => void;
      };
    }
  ) => YTPlayer;
  PlayerState: { UNSTARTED: -1; ENDED: 0; PLAYING: 1; PAUSED: 2; BUFFERING: 3; CUED: 5 };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export const YT_STATE = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const;

let apiPromise: Promise<YTNamespace> | null = null;

export function loadYoutubeApi(timeoutMs = 10000): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      apiPromise = null;
      reject(new Error('YouTube API timeout'));
    }, timeoutMs);
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      window.clearTimeout(timer);
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error('YouTube API missing'));
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => {
      window.clearTimeout(timer);
      apiPromise = null;
      s.remove();
      reject(new Error('YouTube API failed to load'));
    };
    document.head.appendChild(s);
  });
  return apiPromise;
}
