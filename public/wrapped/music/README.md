# Lagu untuk Season Wrapped

1. Taruh file mp3 di folder ini, misalnya `lagu-1.mp3`.
2. Daftarkan di `src/constants/wrappedAssets.ts` → `WRAPPED_MUSIC_TRACKS`:

```ts
export const WRAPPED_MUSIC_TRACKS: WrappedTrack[] = [
  { src: '/wrapped/music/lagu-1.mp3', title: 'Judul - Penyanyi', start: 42 },
];
```

- `start` = mulai dari detik ke berapa (langsung ke reff-nya, ala TikTok).
- Kalau lebih dari satu lagu: diputar acak, lanjut ke lagu berikutnya saat habis.
- Kalau daftar kosong / file gagal dimuat: otomatis pakai beat phonk bawaan.
