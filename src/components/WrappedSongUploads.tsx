import React, { useEffect, useRef, useState } from 'react';
import { Upload, Trash2, Play, Pause, Loader2 } from 'lucide-react';
import {
  deleteWrappedSong,
  getWrappedSongUrl,
  subscribeToWrappedSongs,
  updateWrappedSong,
  uploadWrappedSong,
  WRAPPED_SONG_MAX_BYTES,
  WrappedSong,
} from '../services/firestoreSync';

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;

/** Admin: upload mp3 files for the Wrapped reels (stored in Firestore, no GitHub, no YouTube). */
export const WrappedSongUploads: React.FC = () => {
  const [songs, setSongs] = useState<WrappedSong[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const [playing, setPlaying] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => subscribeToWrappedSongs(setSongs), []);
  useEffect(() => () => audioRef.current?.pause(), []);

  const [queueLabel, setQueueLabel] = useState('');
  const onFiles = async (files: File[]) => {
    if (!files.length) return;
    setErr('');
    const errors: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (!/^audio\//.test(f.type) && !/\.(mp3|m4a|aac|ogg|wav)$/i.test(f.name)) {
        errors.push(`${f.name}: bukan file lagu`);
        continue;
      }
      if (f.size > WRAPPED_SONG_MAX_BYTES) {
        errors.push(`${f.name}: kegedean (${mb(f.size)}, maks ${mb(WRAPPED_SONG_MAX_BYTES)})`);
        continue;
      }
      setQueueLabel(files.length > 1 ? ` (${i + 1}/${files.length})` : '');
      setProgress(0);
      try {
        await uploadWrappedSong(f, f.name.replace(/\.[^.]+$/, ''), setProgress);
      } catch (e) {
        errors.push(`${f.name}: gagal upload (${e instanceof Error ? e.message : String(e)})`);
      }
    }
    setProgress(null);
    setQueueLabel('');
    if (errors.length) setErr(errors.join(' · '));
  };

  const togglePreview = async (s: WrappedSong) => {
    const a = audioRef.current;
    if (!a) return;
    if (playing === s.id) {
      a.pause();
      setPlaying(null);
      return;
    }
    try {
      setLoadingId(s.id);
      a.src = await getWrappedSongUrl(s);
      a.currentTime = s.start || 0;
      await a.play();
      setPlaying(s.id);
    } catch {
      setErr('Lagu ini tidak bisa diputar di browser ini.');
    } finally {
      setLoadingId(null);
    }
  };

  const remove = async (s: WrappedSong) => {
    if (!window.confirm(`Hapus lagu "${s.title}"?`)) return;
    if (playing === s.id) {
      audioRef.current?.pause();
      setPlaying(null);
    }
    await deleteWrappedSong(s).catch((e) => setErr(String(e)));
  };

  return (
    <section className="mb-5">
      <h4 className="text-sm font-black text-[#F2EDE4]">🎵 Playlist Kampang (mp3)</h4>
      <p className="mb-2 mt-1 text-[11px] leading-relaxed text-[#9C948A]">
        Satu playlist buat semua: <b>musik latar website</b> (tombol 🎵 di pojok kanan bawah) dan <b>lagu Wrapped</b> yang ikut masuk
        ke video share. Lagu disimpan di database website, jadi bunyi di jaringan mana pun. Maks {mb(WRAPPED_SONG_MAX_BYTES)} per
        lagu, bisa pilih banyak file sekaligus. Centang <b>Wrapped</b> / <b>Latar</b> buat atur lagu dipakai di mana.
      </p>

      <div className="space-y-1.5">
        {songs.map((s) => (
          <div key={s.id} className="flex items-center gap-2 rounded-lg border border-[#2A241F] bg-[#120F0D] p-2">
            <button
              onClick={() => togglePreview(s)}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#E8B33D] text-[#161311]"
              title="Dengerin"
            >
              {loadingId === s.id ? (
                <Loader2 size={14} className="animate-spin" />
              ) : playing === s.id ? (
                <Pause size={14} />
              ) : (
                <Play size={14} />
              )}
            </button>
            <div className="min-w-0 flex-1">
              <input
                defaultValue={s.title}
                onBlur={(e) => {
                  const t = e.target.value.trim();
                  if (t && t !== s.title) void updateWrappedSong(s.id, { title: t });
                }}
                className="w-full truncate bg-transparent text-xs font-bold text-[#F2EDE4] outline-none focus:text-[#E8B33D]"
                title="Klik buat ganti judul"
              />
              <div className="mt-0.5 flex items-center gap-1 text-[10px] text-[#7A7268]">
                <span>{mb(s.size)} · mulai dari detik</span>
                <input
                  type="number"
                  min={0}
                  defaultValue={s.start || 0}
                  onBlur={(e) => {
                    const v = Math.max(0, Math.round(Number(e.target.value) || 0));
                    if (v !== (s.start || 0)) void updateWrappedSong(s.id, { start: v });
                  }}
                  className="w-12 rounded border border-[#332C25] bg-[#1B1714] px-1 text-[10px] text-[#F2EDE4] outline-none focus:border-[#E8B33D]"
                  title="Buat Wrapped: lagu mulai dari detik ini (langsung ke reff)"
                />
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                {(
                  [
                    ['wrapped', '🎬 Wrapped'],
                    ['bgm', '🎧 Latar'],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    onClick={() => void updateWrappedSong(s.id, { [k]: !s[k] })}
                    className={`cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-black ${
                      s[k] ? 'border-[#E8B33D] bg-[#E8B33D]/15 text-[#E8B33D]' : 'border-[#332C25] text-[#5F584F] line-through'
                    }`}
                    title={s[k] ? `Dipakai buat ${label} — klik buat matiin` : `Tidak dipakai buat ${label} — klik buat nyalain`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <button
              onClick={() => remove(s)}
              className="shrink-0 cursor-pointer rounded border border-[#332C25] p-1.5 text-red-400 hover:bg-white/5"
              title="Hapus lagu"
            >
              <Trash2 size={13} />
            </button>
          </div>
        ))}
      </div>

      <button
        onClick={() => fileRef.current?.click()}
        disabled={progress !== null}
        className="mt-2 flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#E8B33D]/60 bg-[#E8B33D]/10 px-3 py-2.5 text-xs font-black text-[#E8B33D] hover:bg-[#E8B33D]/20 disabled:cursor-wait"
      >
        {progress !== null ? (
          <>
            <Loader2 size={14} className="animate-spin" /> Upload{queueLabel}… {Math.round(progress * 100)}%
          </>
        ) : (
          <>
            <Upload size={14} /> Upload mp3 (bisa banyak)
          </>
        )}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="audio/*,.mp3"
        multiple
        className="hidden"
        onChange={(e) => {
          void onFiles(Array.from(e.target.files || []));
          e.target.value = '';
        }}
      />
      {err && <p className="mt-1 text-[11px] text-red-400">{err}</p>}
      <audio ref={audioRef} onEnded={() => setPlaying(null)} className="hidden" />
    </section>
  );
};
