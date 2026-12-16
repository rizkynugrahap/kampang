import React, { useEffect, useMemo, useState } from 'react';
import { Music, X, Check, AlertTriangle, Clapperboard, Image as ImageIcon } from 'lucide-react';
import { WrappedImageSettings, WrappedPlayerOption } from './WrappedImageSettings';
import { WrappedSongUploads } from './WrappedSongUploads';
import { subscribeToWrappedMusic, syncWrappedMusicToFirestore } from '../services/firestoreSync';
import { parseYoutubeLink } from '../utils/wrappedYoutube';

/** Admin-only: Season Wrapped settings — YouTube music links + custom pictures. */
export const WrappedMusicSettings: React.FC<{ players?: WrappedPlayerOption[] }> = ({ players = [] }) => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'music' | 'images'>('music');
  const [saved, setSaved] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => subscribeToWrappedMusic(setSaved), []);
  useEffect(() => {
    if (open) {
      setText(saved.join('\n'));
      setMsg('');
    }
  }, [open, saved]);

  const lines = useMemo(
    () =>
      text
        .split(/\n+/)
        .map((l) => l.trim())
        .filter(Boolean),
    [text]
  );
  const parsed = lines.map((l) => ({ line: l, track: parseYoutubeLink(l) }));
  const valid = parsed.filter((p) => p.track).map((p) => p.line);

  const save = async () => {
    setSaving(true);
    setMsg('');
    try {
      await syncWrappedMusicToFirestore(valid);
      setMsg(valid.length ? `Tersimpan ✅ ${valid.length} lagu` : 'Tersimpan — pakai beat bawaan');
    } catch (e) {
      setMsg('Gagal menyimpan: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        id="btn-wrapped-music-settings"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 rounded-lg border border-[#332C25] bg-[#241F1B] px-3 py-2 text-xs font-semibold text-[#F2EDE4] hover:bg-[#2d2621] transition-colors cursor-pointer"
        title="Atur lagu & gambar Season Wrapped"
      >
        <Clapperboard size={14} className="text-[#E8B33D]" />
        <span>Atur Wrapped</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/70 p-4" onClick={() => setOpen(false)}>
          <div
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#332C25] bg-[#1B1714] p-5 text-[#F2EDE4] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-black">
                <Clapperboard size={18} className="text-[#E8B33D]" /> Atur Season Wrapped
              </h3>
              <button onClick={() => setOpen(false)} className="cursor-pointer rounded-full p-1 hover:bg-white/10" aria-label="Tutup">
                <X size={18} />
              </button>
            </div>
            <div className="mb-4 flex gap-1 rounded-lg bg-[#120F0D] p-1 text-xs font-bold">
              {([
                ['music', <Music key="m" size={13} />, 'Lagu'],
                ['images', <ImageIcon key="i" size={13} />, 'Foto Pemain & Gambar'],
              ] as const).map(([k, icon, label]) => (
                <button
                  key={k}
                  onClick={() => setTab(k)}
                  className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 py-2 transition ${
                    tab === k ? 'bg-[#E8B33D] text-[#161311]' : 'text-[#9C948A] hover:text-[#F2EDE4]'
                  }`}
                >
                  {icon} {label}
                </button>
              ))}
            </div>
            {tab === 'images' ? (
              <WrappedImageSettings players={players} />
            ) : (
              <>
            <WrappedSongUploads />
            <h4 className="text-sm font-black text-[#F2EDE4]">▶️ Atau pakai link YouTube</h4>
            <p className="mb-3 mt-1 text-xs leading-relaxed text-[#9C948A]">
              Tempel link YouTube / YouTube Music, <b>satu link per baris</b>. Lagu diputar acak &amp; nyambung terus selama
              Wrapped dibuka. Mau mulai dari detik tertentu? Pakai link dengan <code>?t=45</code> (klik kanan video → "Salin URL
              video pada waktu saat ini"). Kalau semua link gagal diputar, otomatis pakai beat phonk bawaan.
            </p>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={7}
              placeholder={'https://youtu.be/xxxxxxxxxxx?t=30\nhttps://www.youtube.com/watch?v=xxxxxxxxxxx'}
              className="w-full rounded-lg border border-[#332C25] bg-[#120F0D] p-3 font-mono text-xs text-[#F2EDE4] outline-none focus:border-[#E8B33D]"
            />
            {parsed.length > 0 && (
              <ul className="mt-2 max-h-28 space-y-1 overflow-auto text-[11px]">
                {parsed.map((p, i) => (
                  <li key={i} className="flex items-center gap-1.5">
                    {p.track ? (
                      <Check size={12} className="shrink-0 text-green-400" />
                    ) : (
                      <AlertTriangle size={12} className="shrink-0 text-red-400" />
                    )}
                    <span className={`truncate ${p.track ? 'text-[#C9C1B6]' : 'text-red-300'}`}>
                      {p.track ? `${p.track.id}${p.track.start ? ` · mulai ${p.track.start}s` : ''}` : `bukan link YouTube: ${p.line}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-[11px] text-[#7A7268]">
              Catatan: sebagian lagu (terutama official label) melarang diputar di luar YouTube — lagu seperti itu otomatis dilewati.
              Di HP, lagu baru bunyi setelah layar di-tap sekali.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              {msg && <span className="mr-auto text-xs text-[#E8B33D]">{msg}</span>}
              <button
                onClick={() => setOpen(false)}
                className="cursor-pointer rounded-lg border border-[#332C25] px-3 py-2 text-xs font-semibold hover:bg-white/5"
              >
                Tutup
              </button>
              <button
                onClick={save}
                disabled={saving}
                className="cursor-pointer rounded-lg bg-[#E8B33D] px-4 py-2 text-xs font-black text-[#161311] hover:brightness-110 disabled:opacity-60"
              >
                {saving ? 'Menyimpan…' : 'Simpan'}
              </button>
            </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
};
