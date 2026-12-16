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

/**
 * Optional background music (mp3/ogg URL or '/wrapped/bgm.mp3').
 * When set, a speaker toggle appears in the reels.
 */
export const WRAPPED_MUSIC_URL = '';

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
