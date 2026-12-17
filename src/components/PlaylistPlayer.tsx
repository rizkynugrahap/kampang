import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Music, Pause, Play, SkipBack, SkipForward, Shuffle, X, Loader2, Settings2, Volume2 } from 'lucide-react';
import { getWrappedSongUrl, subscribeToWrappedSongs, WrappedSong } from '../services/firestoreSync';
import { safeGetItem, safeSetItem } from '../utils/storage';
import { WrappedSongUploads } from './WrappedSongUploads';

/**
 * Fire with detail { source, hold } to pause the background music while something else plays
 * (the Wrapped reels do this); it resumes once every source has released it.
 */
export const BGM_HOLD_EVENT = 'pantos-bgm-hold';

const ON_KEY = 'kampang_bgm_on';
const VOL_KEY = 'kampang_bgm_volume';
const SHUFFLE_KEY = 'kampang_bgm_shuffle';

/** Floating "Playlist Kampang" player: site background music from the admin-uploaded mp3s. */
export const PlaylistPlayer: React.FC<{ isAdmin: boolean }> = ({ isAdmin }) => {
  const [songs, setSongs] = useState<WrappedSong[]>([]);
  useEffect(() => subscribeToWrappedSongs(setSongs), []);
  const list = useMemo(() => songs.filter((s) => s.bgm), [songs]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const reqRef = useRef(0);
  const [wantOn, setWantOn] = useState(() => safeGetItem(ON_KEY) === '1');
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [curId, setCurId] = useState<string | null>(null);
  const [panel, setPanel] = useState(false);
  const [manage, setManage] = useState(false);
  const [err, setErr] = useState('');
  const [volume, setVolume] = useState(() => {
    const v = Number(safeGetItem(VOL_KEY));
    return Number.isFinite(v) && v > 0 && v <= 1 ? v : 0.5;
  });
  const [shuffle, setShuffle] = useState(() => safeGetItem(SHUFFLE_KEY) !== '0');
  const [holds, setHolds] = useState<string[]>([]);
  const held = holds.length > 0;

  const cur = list.find((s) => s.id === curId) || null;
  const stateRef = useRef({ list, curId, shuffle, wantOn, held });
  stateRef.current = { list, curId, shuffle, wantOn, held };

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
    safeSetItem(VOL_KEY, String(volume));
  }, [volume]);
  useEffect(() => {
    safeSetItem(SHUFFLE_KEY, shuffle ? "1" : "0");
  }, [shuffle]);

  /** Load a song into the audio element and play it (if nothing is holding the music). */
  const playSong = useCallback(async (song: WrappedSong) => {
    const a = audioRef.current;
    if (!a) return;
    setErr('');
    setCurId(song.id);
    setLoading(true);
    const req = ++reqRef.current;
    try {
      const url = await getWrappedSongUrl(song);
      if (req !== reqRef.current) return; // another song was picked while this one downloaded
      a.src = url;
      a.volume = volumeRef.current;
      if (!stateRef.current.held) await a.play();
    } catch (e) {
      if ((e as Error)?.name !== 'NotAllowedError') setErr('Lagu ini gagal diputar 😢');
    } finally {
      if (req === reqRef.current) setLoading(false);
    }
  }, []);
  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  const pickNext = useCallback((dir: 1 | -1 = 1): WrappedSong | undefined => {
    const { list: l, curId: id, shuffle: sh } = stateRef.current;
    if (!l.length) return undefined;
    if (sh && l.length > 1 && dir === 1) {
      const others = l.filter((s) => s.id !== id);
      return others[Math.floor(Math.random() * others.length)];
    }
    const i = l.findIndex((s) => s.id === id);
    return l[(i + dir + l.length) % l.length];
  }, []);

  const start = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    setWantOn(true);
    safeSetItem(ON_KEY, '1');
    const { list: l, curId: id } = stateRef.current;
    if (a.src && id && l.some((s) => s.id === id)) {
      void a.play().catch(() => undefined);
      return;
    }
    const first = pickNext(1) || l[0];
    if (first) void playSong(first);
  }, [pickNext, playSong]);

  const stop = useCallback(() => {
    setWantOn(false);
    safeSetItem(ON_KEY, '0');
    audioRef.current?.pause();
  }, []);

  // Browsers only allow sound after a tap: if the music was on last visit, start it on the first tap.
  useEffect(() => {
    if (!wantOn || playing || !list.length) return;
    const onTap = () => {
      if (stateRef.current.wantOn && !stateRef.current.held) start();
    };
    window.addEventListener('pointerdown', onTap, { once: true, capture: true });
    return () => window.removeEventListener('pointerdown', onTap, { capture: true });
  }, [wantOn, playing, list.length, start]);

  // Hold requests from other parts of the site (Wrapped reels).
  useEffect(() => {
    const onHold = (e: Event) => {
      const { source, hold } = (e as CustomEvent<{ source: string; hold: boolean }>).detail || {};
      if (!source) return;
      setHolds((h) => (hold ? (h.includes(source) ? h : [...h, source]) : h.filter((x) => x !== source)));
    };
    window.addEventListener(BGM_HOLD_EVENT, onHold);
    return () => window.removeEventListener(BGM_HOLD_EVENT, onHold);
  }, []);

  // Any other audio / video on the page (caster voice, previews, the share video) pauses the music too.
  useEffect(() => {
    const onPlay = (e: Event) => {
      const t = e.target;
      if (!(t instanceof HTMLMediaElement) || t === audioRef.current || t.muted) return;
      const key = 'media-' + Math.random().toString(36).slice(2);
      setHolds((h) => [...h, key]);
      const release = () => {
        t.removeEventListener('pause', release);
        t.removeEventListener('ended', release);
        t.removeEventListener('emptied', release);
        setHolds((h) => h.filter((x) => x !== key));
      };
      t.addEventListener('pause', release);
      t.addEventListener('ended', release);
      t.addEventListener('emptied', release);
    };
    document.addEventListener('play', onPlay, true);
    return () => document.removeEventListener('play', onPlay, true);
  }, []);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    if (held) a.pause();
    else if (wantOn && a.src) void a.play().catch(() => undefined);
  }, [held, wantOn]);

  // The playing song was removed from the playlist → move on.
  useEffect(() => {
    if (!curId || list.some((s) => s.id === curId)) return;
    const a = audioRef.current;
    a?.pause();
    setCurId(null);
    if (a) a.removeAttribute('src');
    if (wantOn && list.length) void playSong(list[0]);
  }, [list, curId, wantOn, playSong]);

  if (!list.length && !isAdmin) return null;

  const toggle = () => (playing ? stop() : start());

  return (
    <>
      <audio
        ref={audioRef}
        data-bgm=""
        className="hidden"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          const n = pickNext(1);
          if (n) void playSong(n);
        }}
        onError={() => {
          if (audioRef.current?.src) setErr('Lagu ini gagal diputar 😢');
        }}
      />

      <div className="fixed bottom-20 right-3 z-40 md:bottom-5 md:right-5">
        {panel && (
          <div className="absolute bottom-14 right-0 w-[290px] rounded-2xl border border-[#332C25] bg-[#161311]/97 p-3 text-[#F2EDE4] shadow-[0_12px_30px_rgba(0,0,0,0.6)] backdrop-blur-xl">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-sm font-black">🎵 Playlist Kampang</div>
              <div className="flex items-center gap-1">
                {isAdmin && (
                  <button
                    onClick={() => setManage(true)}
                    className="flex cursor-pointer items-center gap-1 rounded-md border border-[#E8B33D]/50 px-2 py-1 text-[10px] font-black text-[#E8B33D] hover:bg-[#E8B33D]/10"
                  >
                    <Settings2 size={11} /> Kelola lagu
                  </button>
                )}
                <button onClick={() => setPanel(false)} className="cursor-pointer rounded p-1 text-[#9C948A] hover:bg-white/5" aria-label="Tutup">
                  <X size={14} />
                </button>
              </div>
            </div>

            {list.length === 0 ? (
              <p className="py-3 text-center text-[11px] text-[#9C948A]">Belum ada lagu. Klik "Kelola lagu" buat upload mp3.</p>
            ) : (
              <>
                <div className="truncate text-xs font-bold text-[#E8B33D]">
                  {cur ? cur.title : 'Pencet play buat mulai'}
                  {held && playing === false && wantOn && <span className="ml-1 text-[10px] text-[#9C948A]">(jeda sebentar)</span>}
                </div>
                <div className="mt-2 flex items-center justify-center gap-2">
                  <button
                    onClick={() => setShuffle((v) => !v)}
                    className={`cursor-pointer rounded-full p-2 ${shuffle ? 'text-[#E8B33D]' : 'text-[#7A7268]'} hover:bg-white/5`}
                    title="Acak"
                  >
                    <Shuffle size={15} />
                  </button>
                  <button
                    onClick={() => {
                      const p = pickNext(-1);
                      if (p) {
                        setWantOn(true);
                        safeSetItem(ON_KEY, '1');
                        void playSong(p);
                      }
                    }}
                    className="cursor-pointer rounded-full p-2 hover:bg-white/5"
                    aria-label="Lagu sebelumnya"
                  >
                    <SkipBack size={17} />
                  </button>
                  <button
                    onClick={toggle}
                    className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-[#E8B33D] text-[#161311]"
                    aria-label={playing ? 'Jeda musik' : 'Putar musik'}
                  >
                    {loading ? <Loader2 size={18} className="animate-spin" /> : playing ? <Pause size={18} /> : <Play size={18} />}
                  </button>
                  <button
                    onClick={() => {
                      const n = pickNext(1);
                      if (n) {
                        setWantOn(true);
                        safeSetItem(ON_KEY, '1');
                        void playSong(n);
                      }
                    }}
                    className="cursor-pointer rounded-full p-2 hover:bg-white/5"
                    aria-label="Lagu berikutnya"
                  >
                    <SkipForward size={17} />
                  </button>
                  <div className="w-[31px]" />
                </div>
                <label className="mt-1 flex items-center gap-2 text-[#9C948A]">
                  <Volume2 size={13} />
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    className="flex-1 accent-[#E8B33D]"
                    aria-label="Volume"
                  />
                </label>
                <div className="mt-2 max-h-48 space-y-0.5 overflow-y-auto pr-1">
                  {list.map((s, i) => (
                    <button
                      key={s.id}
                      onClick={() => {
                        setWantOn(true);
                        safeSetItem(ON_KEY, '1');
                        void playSong(s);
                      }}
                      className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] font-bold hover:bg-white/5 ${
                        s.id === curId ? 'bg-[#E8B33D]/10 text-[#E8B33D]' : 'text-[#D9D2C7]'
                      }`}
                    >
                      <span className="w-4 shrink-0 text-center text-[10px] text-[#7A7268]">
                        {s.id === curId && playing ? '♪' : i + 1}
                      </span>
                      <span className="truncate">{s.title}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            {err && <p className="mt-1 text-[10px] text-red-400">{err}</p>}
          </div>
        )}

        <button
          onClick={() => setPanel((v) => !v)}
          className={`flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border-2 shadow-[0_6px_18px_rgba(0,0,0,0.5)] ${
            playing ? 'border-[#E8B33D] bg-[#E8B33D] text-[#161311]' : 'border-[#E8B33D]/60 bg-[#161311]/95 text-[#E8B33D]'
          }`}
          aria-label="Playlist Kampang"
          title="Playlist Kampang"
        >
          <Music size={20} className={playing ? 'animate-[spin_3s_linear_infinite]' : ''} />
        </button>
      </div>

      {manage && isAdmin && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4" onClick={() => setManage(false)}>
          <div
            className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#332C25] bg-[#191513] p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-base font-black text-[#F2EDE4]">🎵 Kelola Playlist Kampang</h3>
              <button onClick={() => setManage(false)} className="cursor-pointer rounded p-1 text-[#9C948A] hover:bg-white/5" aria-label="Tutup">
                <X size={16} />
              </button>
            </div>
            <WrappedSongUploads />
          </div>
        </div>
      )}
    </>
  );
};
