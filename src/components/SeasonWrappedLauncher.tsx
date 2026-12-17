import React, { useEffect, useMemo, useState } from 'react';
import { Clapperboard, X } from 'lucide-react';
import { LagaAmalSeasonData, Match } from '../types';
import { SeasonWrapped } from './SeasonWrapped';
import { BGM_HOLD_EVENT } from './PlaylistPlayer';
import { usePlayerAuth } from '../contexts/PlayerAuthContext';
import { filterMatchesForSeason, parseSeasonEndDate, seasonNumberOf } from '../utils/seasonWrapped';
import { WRAPPED_AUTO_POPUP_DAYS } from '../constants/wrappedAssets';
import { safeGetItem, safeSetItem } from '../utils/storage';
import {
  subscribeToWrappedMedia,
  subscribeToWrappedMusic,
  subscribeToWrappedSongs,
  WrappedMedia,
  WrappedSong,
} from '../services/firestoreSync';

/** Fire this from anywhere to open the Wrapped reels. */
export const OPEN_WRAPPED_EVENT = 'pantos-open-wrapped';

/**
 * Open the Wrapped reels.
 *  - player: jump straight into that player's personal Wrapped
 *  - opts.pick: start at the "pick a player" screen (used when player is unknown / not in the season)
 */
export function openSeasonWrapped(seasonId: string, player?: string, opts?: { pick?: boolean }) {
  window.dispatchEvent(new CustomEvent(OPEN_WRAPPED_EVENT, { detail: { seasonId, player, pick: opts?.pick } }));
}

const seenKey = (seasonId: string) => `pantos_wrapped_seen_${seasonId}`;
const DAY = 24 * 3600 * 1000;

interface Props {
  seasons: LagaAmalSeasonData[];
  matches: Match[];
}

/**
 * Mounts the Wrapped reels and decides when they appear on their own:
 * the day after a season's period ends (from its "17 Sep - 16 Des 2026"
 * date string) every visitor gets the reels once, automatically, and a
 * "Wrapped udah rilis" pill stays available for WRAPPED_AUTO_POPUP_DAYS.
 */
export const SeasonWrappedLauncher: React.FC<Props> = ({ seasons, matches }) => {
  const { session } = usePlayerAuth();
  const [open, setOpen] = useState<{ seasonId: string; player?: string; pick?: boolean } | null>(null);
  const [pillDismissed, setPillDismissed] = useState(false);
  const [youtubeLinks, setYoutubeLinks] = useState<string[]>([]);
  useEffect(() => subscribeToWrappedMusic(setYoutubeLinks), []);
  const [media, setMedia] = useState<WrappedMedia>({ backgrounds: {}, playerPhotos: {} });
  useEffect(() => subscribeToWrappedMedia(setMedia), []);
  const [songs, setSongs] = useState<WrappedSong[]>([]);
  useEffect(() => subscribeToWrappedSongs(setSongs), []);
  const wrappedSongs = useMemo(() => songs.filter((s) => s.wrapped), [songs]);
  // the site's background music steps aside while the reels play their own
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(BGM_HOLD_EVENT, { detail: { source: 'wrapped', hold: Boolean(open) } }));
  }, [open]);

  // Most recently ended season that is still inside the "fresh" window
  const releasedSeason = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const candidates = seasons
      .map((s) => ({ s, end: parseSeasonEndDate(s.dateStr) }))
      .filter(({ s, end }) => {
        if (!end) return false;
        const age = today.getTime() - end.getTime();
        return age >= DAY && age <= WRAPPED_AUTO_POPUP_DAYS * DAY && filterMatchesForSeason(matches, s).length > 0;
      })
      .sort((a, b) => b.end!.getTime() - a.end!.getTime());
    return candidates[0]?.s;
  }, [seasons, matches]);

  // Auto popup, once per season per device
  useEffect(() => {
    if (!releasedSeason || open) return;
    if (safeGetItem(seenKey(releasedSeason.id))) return;
    const t = setTimeout(() => {
      safeSetItem(seenKey(releasedSeason.id), new Date().toISOString());
      setOpen({ seasonId: releasedSeason.id });
    }, 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [releasedSeason?.id]);

  // Manual open from anywhere in the app
  useEffect(() => {
    const handler = (e: Event) => {
      const d = (e as CustomEvent<{ seasonId: string; player?: string; pick?: boolean }>).detail;
      if (d?.seasonId) {
        safeSetItem(seenKey(d.seasonId), new Date().toISOString());
        setOpen({ seasonId: d.seasonId, player: d.player, pick: d.pick });
      }
    };
    window.addEventListener(OPEN_WRAPPED_EVENT, handler);
    return () => window.removeEventListener(OPEN_WRAPPED_EVENT, handler);
  }, []);

  const openSeason = open ? seasons.find((s) => s.id === open.seasonId) : undefined;
  const openMatches = useMemo(
    () => (openSeason ? filterMatchesForSeason(matches, openSeason) : []),
    [openSeason, matches]
  );

  return (
    <>
      {releasedSeason && !open && !pillDismissed && (
        <div className="fixed bottom-20 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full border border-[#E8B33D]/60 bg-[#161311]/95 py-1 pl-1 pr-1.5 shadow-[0_8px_30px_rgba(232,179,61,0.25)] backdrop-blur md:bottom-6">
          <button
            onClick={() => openSeasonWrapped(releasedSeason.id)}
            className="flex cursor-pointer items-center gap-2 rounded-full bg-[#E8B33D] px-3.5 py-1.5 text-xs font-black text-[#161311] hover:brightness-110"
          >
            <Clapperboard size={14} />
            S{seasonNumberOf(releasedSeason)} Wrapped udah rilis!
          </button>
          <button
            onClick={() => setPillDismissed(true)}
            className="cursor-pointer rounded-full p-1 text-[#9C948A] hover:text-[#F2EDE4]"
            aria-label="Sembunyikan"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {open && openSeason && (
        <SeasonWrapped
          key={`${open.seasonId}-${open.player || ''}`}
          season={openSeason}
          matches={openMatches}
          initialPlayer={open.player}
          initialPicker={open.pick}
          youtubeLinks={youtubeLinks}
          media={media}
          songs={wrappedSongs}
          currentPlayerName={session?.isLoggedIn ? session.playerName : undefined}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
};
