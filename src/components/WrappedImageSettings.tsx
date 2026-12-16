import React, { useEffect, useRef, useState } from 'react';
import { Upload, Trash2, Link as LinkIcon, Loader2 } from 'lucide-react';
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
}> = ({ label, value, kind, slotKey, round }) => {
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
        {value && <img src={value} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-bold text-[#F2EDE4]">{label}</div>
        <div className="mt-1 flex items-center gap-1">
          <input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && link.trim() && save(link)}
            placeholder={value ? 'ganti dengan link gambar…' : 'tempel link gambar…'}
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
            className="cursor-pointer rounded border border-[#332C25] px-2 py-1 text-[#E8B33D] hover:bg-white/5"
            title="Upload dari HP / laptop"
          >
            {busy ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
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

/** Admin tab: background picture per Wrapped slide + special player photos. */
export const WrappedImageSettings: React.FC<{ playerNames?: string[] }> = ({ playerNames = [] }) => {
  const [media, setMedia] = useState<WrappedMedia>({ backgrounds: {}, playerPhotos: {} });
  const [newPlayer, setNewPlayer] = useState('');
  useEffect(() => subscribeToWrappedMedia(setMedia), []);

  const photoNames = Array.from(
    new Set([...Object.keys(media.playerPhotos), ...(newPlayer.trim() ? [newPlayer.trim().toLowerCase()] : [])])
  );
  const displayName = (key: string) => playerNames.find((n) => n.toLowerCase() === key) || key;

  return (
    <div className="space-y-4">
      <p className="text-xs leading-relaxed text-[#9C948A]">
        Pasang gambar dengan <b>upload</b> (📤, otomatis dikecilkan) atau <b>tempel link gambar</b> (klik kanan gambar di Google →
        "Salin alamat gambar"). Langsung berlaku tanpa deploy. Gambar latar dibikin agak gelap/berwarna biar teks tetap kebaca.
      </p>

      <section>
        <h4 className="mb-2 text-xs font-black uppercase tracking-wide text-[#E8B33D]">Gambar latar slide</h4>
        <div className="space-y-1.5">
          {SLIDES.map((s) => (
            <MediaRow key={s.key} kind="bg" slotKey={s.key} label={s.label} value={media.backgrounds[s.key]} />
          ))}
        </div>
      </section>

      <section>
        <h4 className="mb-1 text-xs font-black uppercase tracking-wide text-[#E8B33D]">Foto pemain khusus Wrapped</h4>
        <p className="mb-2 text-[11px] text-[#7A7268]">
          Kosongkan = pakai foto profil pemain. Isi kalau mau foto yang lebih "aib" khusus buat Wrapped 😈
        </p>
        <div className="mb-2 flex gap-1">
          <input
            list="wrapped-player-names"
            value={newPlayer}
            onChange={(e) => setNewPlayer(e.target.value)}
            placeholder="ketik / pilih nama pemain…"
            className="min-w-0 flex-1 rounded border border-[#332C25] bg-[#120F0D] px-2 py-1.5 text-xs text-[#F2EDE4] outline-none focus:border-[#E8B33D]"
          />
          <datalist id="wrapped-player-names">
            {playerNames.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </div>
        <div className="space-y-1.5">
          {photoNames.map((key) => (
            <MediaRow key={key} kind="photo" slotKey={key} round label={displayName(key)} value={media.playerPhotos[key]} />
          ))}
        </div>
      </section>
    </div>
  );
};
