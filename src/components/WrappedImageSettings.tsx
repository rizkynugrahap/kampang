import React, { useEffect, useRef, useState } from 'react';
import { Upload, Trash2, Link as LinkIcon, Loader2, Search, ChevronDown } from 'lucide-react';
import { getPlayerAvatarUrl } from '../constants/playerAvatars';
import { setWrappedMediaSlot, subscribeToWrappedMedia, WrappedMedia } from '../services/firestoreSync';

/** Slides an admin can give a picture to (key = WrappedSlideKey). */
const SLIDES: { key: string; label: string }[] = [
  { key: 'default', label: '⭐ Semua slide (default)' },
  { key: 'intro', label: 'Pembuka' },
  { key: 'numbers', label: 'Angka-angka season' },
  { key: 'teams', label: 'Tim Kiri vs Tim Kanan' },
  { key: 'heroes', label: 'Hero paling di-spam' },
  { key: 'quiz-mvp', label: 'Kuis: tebak Raja MVP' },
  { key: 'mvpKing', label: 'Raja MVP' },
  { key: 'sultanScore', label: 'Sultan Skor' },
  { key: 'winRateKing', label: 'Jimat Hoki (win rate)' },
  { key: 'winStreak', label: 'Win streak' },
  { key: 'bestGame', label: 'Match terbaik' },
  { key: 'duoMaut', label: 'Duo Maut' },
  { key: 'oneTrick', label: 'One trick' },
  { key: 'siPalingTobat', label: 'Si Paling Tobat' },
  { key: 'siPalingHadir', label: 'Si Paling Hadir' },
  { key: 'tiers', label: 'Tier list' },
  { key: 'aura', label: 'Aura board' },
  { key: 'quiz-coklat', label: 'Kuis: tebak Raja Coklat' },
  { key: 'rajaCoklat', label: 'Raja Coklat 🍫' },
  { key: 'loseStreak', label: 'Lose streak' },
  { key: 'hotTakes', label: 'Grup chat caster' },
  { key: 'quote', label: 'Quote of the season' },
  { key: 'podium', label: 'Podium' },
  { key: 'p-intro', label: 'Pribadi: pembuka' },
  { key: 'p-matches', label: 'Pribadi: jumlah match' },
  { key: 'p-aura', label: 'Pribadi: aura' },
  { key: 'p-medals', label: 'Pribadi: medali' },
  { key: 'p-heroes', label: 'Pribadi: hero favorit' },
  { key: 'p-eras', label: 'Pribadi: era terbaik/terburuk' },
  { key: 'p-bestGame', label: 'Pribadi: match terbaik' },
  { key: 'p-flags', label: 'Pribadi: green/red flag' },
  { key: 'p-rivals', label: 'Pribadi: rival & partner' },
  { key: 'p-quote', label: 'Pribadi: kata caster' },
  { key: 'p-summary', label: 'Pribadi: struk season' },
];

/** Shrink an uploaded picture to a JPEG data URL small enough for a Firestore doc. */
function compressImage(file: File, maxW: number, maxH: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const r = Math.min(1, maxW / img.width, maxH / img.height);
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * r);
      c.height = Math.round(img.height * r);
      const g = c.getContext('2d');
      if (!g) return reject(new Error('canvas'));
      g.fillStyle = '#000';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      let q = 0.8;
      let out = c.toDataURL('image/jpeg', q);
      while (out.length > 700_000 && q > 0.35) {
        q -= 0.1;
        out = c.toDataURL('image/jpeg', q);
      }
      resolve(out);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gambar tidak bisa dibaca'));
    };
    img.src = url;
  });
}

const MediaRow: React.FC<{
  label: React.ReactNode;
  value?: string;
  kind: 'bg' | 'photo';
  slotKey: string;
  round?: boolean;
  /** shown when no custom picture is set (e.g. the player's profile photo) */
  preview?: string;
  hint?: React.ReactNode;
}> = ({ label, value, kind, slotKey, round, preview, hint }) => {
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const save = async (url: string) => {
    setBusy(true);
    setErr('');
    try {
      await setWrappedMediaSlot(kind, slotKey, url);
      setLink('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const onFile = async (f?: File | null) => {
    if (!f) return;
    try {
      setBusy(true);
      const data = kind === 'bg' ? await compressImage(f, 720, 1280) : await compressImage(f, 400, 400);
      await save(data);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-2 rounded-lg border border-[#2A241F] bg-[#120F0D] p-2">
      <div
        className={`h-12 shrink-0 overflow-hidden border border-[#332C25] bg-[#241F1B] ${round ? 'w-12 rounded-full' : 'w-9 rounded-md'}`}
      >
        {(value || preview) && (
          <img
            src={value || preview}
            alt=""
            referrerPolicy="no-referrer"
            className={`h-full w-full object-cover ${value ? '' : 'opacity-60'}`}
          />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-xs font-bold text-[#F2EDE4]">{label}</span>
          {hint && <span className="shrink-0 text-[10px] text-[#7A7268]">{hint}</span>}
        </div>
        <div className="mt-1 flex items-center gap-1">
          <input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && link.trim() && save(link)}
            placeholder={value ? 'ganti: tempel link gambar…' : 'tempel link gambar (opsional)…'}
            className="min-w-0 flex-1 rounded border border-[#332C25] bg-[#1B1714] px-2 py-1 text-[11px] text-[#F2EDE4] outline-none focus:border-[#E8B33D]"
          />
          {link.trim() && (
            <button
              onClick={() => save(link)}
              disabled={busy}
              className="cursor-pointer rounded bg-[#E8B33D] px-2 py-1 text-[11px] font-black text-[#161311]"
              title="Pasang link"
            >
              <LinkIcon size={12} />
            </button>
          )}
          <button
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="flex shrink-0 cursor-pointer items-center gap-1 rounded border border-[#E8B33D]/50 bg-[#E8B33D]/10 px-2 py-1 text-[11px] font-bold text-[#E8B33D] hover:bg-[#E8B33D]/20"
            title="Upload dari HP / laptop"
          >
            {busy ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
            <span>Upload</span>
          </button>
          {value && (
            <button
              onClick={() => save('')}
              disabled={busy}
              className="cursor-pointer rounded border border-[#332C25] px-2 py-1 text-red-400 hover:bg-white/5"
              title="Hapus gambar"
            >
              <Trash2 size={12} />
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
        {err && <div className="mt-1 text-[10px] text-red-400">{err}</div>}
      </div>
    </div>
  );
};

export interface WrappedPlayerOption {
  name: string;
  avatar?: string;
}

/** Admin tab: special player photos (main) + optional slide backgrounds. */
export const WrappedImageSettings: React.FC<{ players?: WrappedPlayerOption[] }> = ({ players = [] }) => {
  const [media, setMedia] = useState<WrappedMedia>({ backgrounds: {}, playerPhotos: {} });
  const [q, setQ] = useState('');
  const [perSlide, setPerSlide] = useState(false);
  useEffect(() => subscribeToWrappedMedia(setMedia), []);

  // every player of the season, plus anyone who already has a Wrapped photo
  const all = new Map<string, WrappedPlayerOption>();
  players.forEach((p) => p.name && all.set(p.name.trim().toLowerCase(), p));
  Object.keys(media.playerPhotos).forEach((k) => !all.has(k) && all.set(k, { name: k }));
  const list = Array.from(all.entries())
    .filter(([k]) => !q.trim() || k.includes(q.trim().toLowerCase()))
    .sort((a, b) => a[1].name.localeCompare(b[1].name, 'id', { sensitivity: 'base' }));
  const customCount = Object.keys(media.playerPhotos).length;
  const bgCount = Object.keys(media.backgrounds).length;

  return (
    <div className="space-y-4">
      <section>
        <h4 className="text-sm font-black text-[#F2EDE4]">📸 Foto pemain di Wrapped</h4>
        <p className="mb-2 mt-1 text-[11px] leading-relaxed text-[#9C948A]">
          Normalnya Wrapped pakai <b>foto profil</b> pemain (yang agak transparan di bawah). Mau pakai foto lain khusus buat
          Wrapped? Tekan <b>📤</b> di samping namanya lalu pilih foto dari HP / laptop. Tekan <b>🗑️</b> buat balik ke foto profil.
          {customCount > 0 && <span className="text-[#E8B33D]"> · {customCount} pemain sudah pakai foto khusus</span>}
        </p>
        {all.size > 6 && (
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-[#332C25] bg-[#120F0D] px-2">
            <Search size={13} className="text-[#7A7268]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="cari nama pemain…"
              className="min-w-0 flex-1 bg-transparent py-1.5 text-xs text-[#F2EDE4] outline-none"
            />
          </div>
        )}
        <div className="space-y-1.5">
          {list.map(([key, p]) => (
            <MediaRow
              key={key}
              kind="photo"
              slotKey={key}
              round
              label={p.name}
              value={media.playerPhotos[key]}
              preview={getPlayerAvatarUrl(p.name, p.avatar)}
              hint={media.playerPhotos[key] ? <span className="text-[#E8B33D]">foto khusus ✅</span> : 'foto profil'}
            />
          ))}
          {list.length === 0 && <p className="text-[11px] text-[#7A7268]">Tidak ada pemain yang cocok.</p>}
        </div>
      </section>

      <details className="rounded-lg border border-[#2A241F] bg-[#120F0D]/60 p-3">
        <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-black text-[#C9C1B6]">
          <span>
            🖼️ Gambar latar (opsional){bgCount > 0 && <span className="text-[#E8B33D]"> · {bgCount} terpasang</span>}
          </span>
          <ChevronDown size={14} />
        </summary>
        <p className="mb-2 mt-2 text-[11px] leading-relaxed text-[#9C948A]">
          Gambar di belakang slide (misal screenshot gameplay). Cukup isi <b>satu</b> di bawah ini, otomatis dipakai semua slide.
          Boleh dikosongkan.
        </p>
        <MediaRow kind="bg" slotKey="default" label="Latar semua slide" value={media.backgrounds.default} />
        <button
          onClick={() => setPerSlide((v) => !v)}
          className="mt-2 cursor-pointer text-[11px] font-bold text-[#9C948A] underline hover:text-[#E8B33D]"
        >
          {perSlide ? 'sembunyikan' : 'mau beda-beda tiap slide? (lanjutan)'}
        </button>
        {perSlide && (
          <div className="mt-2 space-y-1.5">
            {SLIDES.filter((s) => s.key !== 'default').map((s) => (
              <MediaRow key={s.key} kind="bg" slotKey={s.key} label={s.label} value={media.backgrounds[s.key]} />
            ))}
          </div>
        )}
      </details>
    </div>
  );
};
