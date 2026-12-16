/**
 * Season Wrapped — custom media.
 *
 * Everything here is OPTIONAL. Empty values fall back to the built-in look
 * (gradient + a blurred, enlarged hero icon behind each slide).
 *
 * How to add your own pictures:
 *  - Put image files in `public/wrapped/` (e.g. public/wrapped/mvp.jpg) and
 *    reference them as '/wrapped/mvp.jpg', OR
 *  - paste a direct image URL from Google Images / Liquipedia / fandom wiki
 *    (right-click the image -> "Copy image address"). External URLs are
 *    loaded through the app's /api/proxy-image so hotlink blocks don't bite.
 *
 * Player photos come from each player's profile photo (avatar_url) by
 * default. To use a different, more "wrapped-worthy" photo for a player only
 * in the Wrapped reels, add it to WRAPPED_PLAYER_PHOTOS below (key = nickname,
 * case-insensitive).
 */

export type WrappedSlideKey =
  | 'intro'
  | 'numbers'
  | 'teams'
  | 'heroes'
  | 'mvpKing'
  | 'sultanScore'
  | 'winRateKing'
  | 'winStreak'
  | 'bestGame'
  | 'duoMaut'
  | 'oneTrick'
  | 'siPalingTobat'
  | 'siPalingHadir'
  | 'rajaCoklat'
  | 'loseStreak'
  | 'quote'
  | 'quiz-mvp'
  | 'quiz-coklat'
  | 'tiers'
  | 'aura'
  | 'hotTakes'
  | 'podium'
  | 'outro'
  // personal wrapped
  | 'p-intro'
  | 'p-matches'
  | 'p-aura'
  | 'p-eras'
  | 'p-flags'
  | 'p-medals'
  | 'p-heroes'
  | 'p-bestGame'
  | 'p-rivals'
  | 'p-quote'
  | 'p-summary';

/** Background image per slide (gameplay screenshots, hero splash art, etc). */
export const WRAPPED_SLIDE_BACKGROUNDS: Partial<Record<WrappedSlideKey, string>> = {
  // intro: '/wrapped/land-of-dawn.jpg',
  // mvpKing: 'https://…/savage-screenshot.jpg',
  // rajaCoklat: '/wrapped/defeat-screen.jpg',
};

/** Background image used when a slide has no specific one above. */
export const WRAPPED_DEFAULT_BACKGROUND = '';

/** Special photos for the reels only. Key = player nickname. */
export const WRAPPED_PLAYER_PHOTOS: Record<string, string> = {
  // 'kampas ganda': '/wrapped/players/kampas-ganda.jpg',
};

export interface WrappedTrack {
  /** '/wrapped/music/nama-lagu.mp3' or a direct mp3 URL */
  src: string;
  /** Shown in the reels as "🎵 title" */
  title?: string;
  /** Start from this second (jump straight to the chorus, TikTok style) */
  start?: number;
  /** 0..1, default 0.6 */
  volume?: number;
}

/**
 * Background music playlist for the reels.
 *
 * How to add songs:
 *   1. Put the mp3 files in public/wrapped/music/
 *   2. List them below. One is picked at random each time the reels open,
 *      then the next one plays when it ends.
 *
 * Leave the list empty to use the built-in phonk beat (generated in code).
 * If a file can't be loaded, the built-in beat plays instead.
 *
 * Note: files in public/ can be downloaded by anyone who can open the site.
 */
export const WRAPPED_MUSIC_TRACKS: WrappedTrack[] = [
  // { src: '/wrapped/music/lagu-1.mp3', title: 'Judul Lagu - Penyanyi', start: 42 },
  // { src: '/wrapped/music/lagu-2.mp3', title: 'Judul Lagu 2 - Penyanyi', start: 30 },
];

/** @deprecated single-file shortcut; prefer WRAPPED_MUSIC_TRACKS */
export const WRAPPED_MUSIC_URL = '';

if (WRAPPED_MUSIC_URL) WRAPPED_MUSIC_TRACKS.unshift({ src: WRAPPED_MUSIC_URL });

/** How long each slide stays on screen (ms). */
export const WRAPPED_SLIDE_DURATION_MS = 7000;

/** How many days after a season ends the Wrapped pops up automatically. */
export const WRAPPED_AUTO_POPUP_DAYS = 30;

export function wrappedPlayerPhoto(name?: string): string | undefined {
  if (!name) return undefined;
  const key = name.trim().toLowerCase();
  const hit = Object.entries(WRAPPED_PLAYER_PHOTOS).find(([k]) => k.trim().toLowerCase() === key);
  return hit?.[1] || undefined;
}

export function wrappedMediaUrl(url?: string): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return `/api/proxy-image?url=${encodeURIComponent(url)}`;
  return url;
}
