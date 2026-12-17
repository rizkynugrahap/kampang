import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  getDoc,
  getDocs,
  updateDoc,
  limit,
  query,
  onSnapshot,
  writeBatch,
  Unsubscribe,
  DocumentReference,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Player, Match, LagaAmalSeasonData } from '../types';
import { getPlayerDocId } from '../utils/playerId';
import { buildMatchRowId } from '../utils/matchRowId';
export { getPlayerDocId, buildMatchRowId };
export type { Unsubscribe };

/**
 * Firestore rejects `undefined` fields (and class instances), so every write
 * goes through a JSON round-trip that turns undefined into null.
 */
function sanitizeForFirestore<T>(data: T): T {
  return JSON.parse(JSON.stringify(data, (_, v) => (v === undefined ? null : v)));
}

export interface SyncStatus {
  connected: boolean;
  syncing: boolean;
  lastSynced: Date | null;
  error: string | null;
}

// Firestore allows at most 500 operations per batch.
const BATCH_LIMIT = 400;

async function commitInChunks(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>
): Promise<void> {
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    ops.slice(i, i + BATCH_LIMIT).forEach((op) => op(batch));
    await batch.commit();
  }
}

const errOf = (e: unknown) => (e instanceof Error ? e : new Error(String(e)));

// ----------------- SUBSCRIPTIONS (REAL-TIME VIA FIRESTORE) -----------------

export function subscribeToPlayers(
  onUpdate: (players: Player[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'players'),
    (snapshot) => {
      const list: Player[] = snapshot.docs.map((d) => {
        const raw = d.data() as Player;
        return { ...raw, id: raw?.id !== undefined && raw?.id !== null ? raw.id : (d.id as any) };
      });
      list.sort((a, b) => Number(a.id) - Number(b.id));
      onUpdate(list);
    },
    (err) => {
      console.warn('Firestore players snapshot error:', err);
      onError?.(errOf(err));
    }
  );
}

function dedupeMatches(docs: Array<{ id: string; data: Match }>): Match[] {
  const matchMap = new Map<string, Match>();
  docs.forEach(({ id, data }) => {
    const matchObj: Match = {
      ...data,
      id: data?.id !== undefined && data?.id !== null ? data.id : Number(id),
    };
    const rowKey = buildMatchRowId(matchObj);
    // Prefer the season-namespaced document if both formats exist
    if (!matchMap.has(rowKey) || id.includes('-')) matchMap.set(rowKey, matchObj);
  });
  const list = Array.from(matchMap.values());
  list.sort((a, b) => Number(b.id) - Number(a.id));
  return list;
}

export function subscribeToMatches(
  onUpdate: (matches: Match[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'matches'),
    (snapshot) => {
      onUpdate(dedupeMatches(snapshot.docs.map((d) => ({ id: d.id, data: d.data() as Match }))));
    },
    (err) => {
      console.warn('Firestore matches snapshot error:', err);
      onError?.(errOf(err));
    }
  );
}

function sortSeasons(list: LagaAmalSeasonData[]): LagaAmalSeasonData[] {
  const extractNum = (s: LagaAmalSeasonData) => {
    const m = (s?.title || '').match(/(\d+)/) || (s?.id || '').match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 0;
  };
  return list.sort((a, b) => {
    const numA = extractNum(a);
    const numB = extractNum(b);
    if (numA !== numB) return numB - numA;
    return String(b?.title || b?.id || '').localeCompare(String(a?.title || a?.id || ''));
  });
}

export function subscribeToLagaAmal(
  onUpdate: (seasons: LagaAmalSeasonData[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'laga_amal_seasons'),
    (snapshot) => {
      const list = snapshot.docs.map((d) => {
        const raw = d.data() as LagaAmalSeasonData;
        return { ...raw, id: raw?.id || d.id };
      });
      onUpdate(sortSeasons(list));
    },
    (err) => {
      console.warn('Firestore laga amal snapshot error:', err);
      onError?.(errOf(err));
    }
  );
}

/** One-shot read of everything (used as a fallback when the backend API is unreachable). */
export async function fetchAllOnce(): Promise<{
  players: Player[];
  matches: Match[];
  seasons: LagaAmalSeasonData[];
}> {
  const [p, m, s] = await Promise.all([
    getDocs(collection(db, 'players')),
    getDocs(collection(db, 'matches')),
    getDocs(collection(db, 'laga_amal_seasons')),
  ]);
  return {
    players: p.docs.map((d) => d.data() as Player),
    matches: dedupeMatches(m.docs.map((d) => ({ id: d.id, data: d.data() as Match }))),
    seasons: sortSeasons(s.docs.map((d) => d.data() as LagaAmalSeasonData)),
  };
}

// ----------------- BACKGROUND & THEME SETTINGS -----------------

export interface BackgroundSettings {
  bgUrl?: string;
  bgOpacity?: number;
  logoType?: 'text' | 'image';
  logoUrl?: string;
  logoText?: string;
  brandName?: string;
  slogan?: string;
  logoSize?: number;
  logoFit?: 'contain' | 'cover';
  logoShape?: 'rounded' | 'circle' | 'square' | 'none';
  headerBgColor?: string;
  activeButtonColor?: string;
  activeButtonTextColor?: string;
  updatedAt?: string;
}

export type ThemeSettings = BackgroundSettings;

const metaRef = (id: string): DocumentReference => doc(db, 'app_meta', id);

export function subscribeToBackgroundSettings(
  callback: (settings: BackgroundSettings | null) => void
): Unsubscribe {
  return onSnapshot(
    metaRef('background_settings'),
    (snap) => callback(snap.exists() ? (snap.data() as BackgroundSettings) : null),
    (err) => {
      console.warn('Firestore background settings subscription error:', err);
      callback(null);
    }
  );
}

/** Merged write — passing just one field won't wipe the others. */
export async function syncBackgroundSettingsToFirestore(settings: BackgroundSettings): Promise<void> {
  await setDoc(
    metaRef('background_settings'),
    sanitizeForFirestore({ ...settings, updatedAt: new Date().toISOString() }),
    { merge: true }
  );
}

// ----------------- ACTIVE SEASON SETTINGS -----------------

export interface ActiveSeasonSettings {
  seasonId: string;
  updatedAt?: string;
}

export function subscribeToActiveSeason(callback: (seasonId: string | null) => void): Unsubscribe {
  return onSnapshot(
    metaRef('active_season'),
    (snap) => callback(snap.exists() && snap.data()?.seasonId ? String(snap.data()!.seasonId) : null),
    (err) => {
      console.warn('Firestore active season subscription error:', err);
      callback(null);
    }
  );
}

export async function syncActiveSeasonToFirestore(seasonId: string): Promise<void> {
  await setDoc(metaRef('active_season'), { seasonId, updatedAt: new Date().toISOString() });
}

// ----------------- SEASON WRAPPED MUSIC (YouTube links) -----------------

export interface WrappedMusicSettings {
  youtubeLinks: string[];
  updatedAt?: string;
}

export function subscribeToWrappedMusic(callback: (links: string[]) => void): Unsubscribe {
  return onSnapshot(
    metaRef('wrapped_music'),
    (snap) => {
      const links = snap.exists() ? (snap.data() as Partial<WrappedMusicSettings>).youtubeLinks : undefined;
      callback(Array.isArray(links) ? links.filter((l) => typeof l === 'string') : []);
    },
    (err) => {
      console.warn('Firestore wrapped music subscription error:', err);
      callback([]);
    }
  );
}

export async function syncWrappedMusicToFirestore(youtubeLinks: string[]): Promise<void> {
  await setDoc(metaRef('wrapped_music'), { youtubeLinks, updatedAt: new Date().toISOString() });
}

// ----------------- SEASON WRAPPED MEDIA (backgrounds & player photos) -----------------

/** One doc per slot in collection wrapped_media: { kind: 'bg' | 'photo', key, url }.
 *  bg keys are slide keys (or 'default'); photo keys are lowercase player nicknames.
 *  url is an http(s) link or a compressed data: URL from an upload. */
export interface WrappedMedia {
  backgrounds: Record<string, string>;
  playerPhotos: Record<string, string>;
}

const wrappedMediaDocId = (kind: 'bg' | 'photo', key: string) =>
  `${kind}__${encodeURIComponent(key.trim().toLowerCase()).replace(/\./g, '%2E')}`;

export function subscribeToWrappedMedia(callback: (media: WrappedMedia) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'wrapped_media'),
    (snap) => {
      const media: WrappedMedia = { backgrounds: {}, playerPhotos: {} };
      snap.forEach((d) => {
        const v = d.data() as { kind?: string; key?: string; url?: string };
        if (!v.key || !v.url) return;
        if (v.kind === 'bg') media.backgrounds[v.key] = v.url;
        else if (v.kind === 'photo') media.playerPhotos[v.key.toLowerCase()] = v.url;
      });
      callback(media);
    },
    (err) => {
      console.warn('Firestore wrapped media subscription error:', err);
      callback({ backgrounds: {}, playerPhotos: {} });
    }
  );
}

/** Empty url removes the slot. */
export async function setWrappedMediaSlot(kind: 'bg' | 'photo', key: string, url: string): Promise<void> {
  const ref = doc(db, 'wrapped_media', wrappedMediaDocId(kind, key));
  const clean = url.trim();
  if (!clean) await deleteDoc(ref);
  else
    await setDoc(ref, {
      kind,
      key: kind === 'photo' ? key.trim().toLowerCase() : key,
      url: clean,
      updatedAt: new Date().toISOString(),
    });
}

// ----------------- SEASON WRAPPED SONGS (uploaded mp3, stored in chunks) -----------------

/** Metadata doc in collection wrapped_songs; the audio itself (base64) lives in wrapped_songs/{id}/parts/{i}. */
export interface WrappedSong {
  id: string;
  title: string;
  mime: string;
  size: number;
  totalParts: number;
  /** start playback from this second (jump to the chorus) */
  start?: number;
  /** used as Wrapped music (default true) */
  wrapped: boolean;
  /** used as site background music (default true) */
  bgm: boolean;
  createdAt?: string;
}

const SONG_CHUNK = 700_000; // characters of base64 per part doc (Firestore doc limit is 1 MiB)
export const WRAPPED_SONG_MAX_BYTES = 10 * 1024 * 1024;

export function subscribeToWrappedSongs(callback: (songs: WrappedSong[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'wrapped_songs'),
    (snap) => {
      const songs: WrappedSong[] = [];
      snap.forEach((d) => {
        const v = d.data() as Partial<WrappedSong> & { ready?: boolean };
        if (v.ready === false || !v.totalParts) return; // still uploading
        songs.push({
          id: d.id,
          title: v.title || 'Lagu',
          mime: v.mime || 'audio/mpeg',
          size: v.size || 0,
          totalParts: v.totalParts,
          start: v.start || 0,
          wrapped: v.wrapped !== false,
          bgm: v.bgm !== false,
          createdAt: v.createdAt,
        });
      });
      songs.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
      callback(songs);
    },
    (err) => {
      console.warn('Firestore wrapped songs subscription error:', err);
      callback([]);
    }
  );
}

function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

export async function uploadWrappedSong(
  file: File,
  title: string,
  onProgress?: (p: number) => void
): Promise<void> {
  if (file.size > WRAPPED_SONG_MAX_BYTES) throw new Error('File terlalu besar (maks 10 MB)');
  const b64 = await fileToBase64(file);
  const totalParts = Math.ceil(b64.length / SONG_CHUNK);
  const ref = doc(collection(db, 'wrapped_songs'));
  const now = new Date().toISOString();
  // invisible to players until every part is written
  await setDoc(ref, { title, mime: file.type || 'audio/mpeg', size: file.size, totalParts, start: 0, ready: false, createdAt: now });
  for (let i = 0; i < totalParts; i++) {
    await setDoc(doc(db, 'wrapped_songs', ref.id, 'parts', String(i)), {
      index: i,
      data: b64.slice(i * SONG_CHUNK, (i + 1) * SONG_CHUNK),
    });
    onProgress?.((i + 1) / totalParts);
  }
  await updateDoc(ref, { ready: true, updatedAt: new Date().toISOString() });
}

export async function updateWrappedSong(
  id: string,
  patch: { title?: string; start?: number; wrapped?: boolean; bgm?: boolean }
): Promise<void> {
  await updateDoc(doc(db, 'wrapped_songs', id), { ...patch, updatedAt: new Date().toISOString() });
}

export async function deleteWrappedSong(song: Pick<WrappedSong, 'id' | 'totalParts'>): Promise<void> {
  await deleteDoc(doc(db, 'wrapped_songs', song.id));
  void caches?.open(SONG_CACHE).then((c) => c.delete(songCacheUrl(song.id))).catch(() => undefined);
  for (let i = 0; i < song.totalParts; i++) {
    await deleteDoc(doc(db, 'wrapped_songs', song.id, 'parts', String(i))).catch(() => undefined);
  }
}

const songUrlCache = new Map<string, Promise<string>>();
const SONG_CACHE = 'kampang-songs-v1';
const songCacheUrl = (id: string) => `/__kampang_song/${id}`;

/** Download a song's parts and return a blob: URL (cached for the page's lifetime). */
export function getWrappedSongUrl(song: Pick<WrappedSong, 'id' | 'totalParts' | 'mime'>): Promise<string> {
  const hit = songUrlCache.get(song.id);
  if (hit) return hit;
  const p = (async () => {
    // each device downloads a song from Firestore once, then plays it from the browser cache
    const cache = typeof caches !== 'undefined' ? await caches.open(SONG_CACHE).catch(() => null) : null;
    const cached = await cache?.match(songCacheUrl(song.id)).catch(() => undefined);
    if (cached) return URL.createObjectURL(await cached.blob());
    const parts = await Promise.all(
      Array.from({ length: song.totalParts }, (_, i) => getDoc(doc(db, 'wrapped_songs', song.id, 'parts', String(i))))
    );
    const b64 = parts.map((d) => (d.exists() ? String(d.data().data || '') : '')).join('');
    if (!b64) throw new Error('lagu kosong');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: song.mime || 'audio/mpeg' });
    void cache?.put(songCacheUrl(song.id), new Response(blob, { headers: { 'Content-Type': blob.type } })).catch(() => undefined);
    return URL.createObjectURL(blob);
  })();
  songUrlCache.set(song.id, p);
  p.catch(() => songUrlCache.delete(song.id));
  return p;
}

// ----------------- WRITE & MUTATION METHODS -----------------

export async function syncPlayerToFirestore(player: Player): Promise<void> {
  await setDoc(doc(db, 'players', getPlayerDocId(player)), sanitizeForFirestore(player), {
    merge: true,
  });
}

export async function syncPlayersBatchToFirestore(players: Player[]): Promise<void> {
  if (!players || players.length === 0) return;
  const byId = new Map<string, Player>();
  players.forEach((p) => byId.set(getPlayerDocId(p), p));
  await commitInChunks(
    Array.from(byId.entries()).map(([id, p]) => (b) =>
      b.set(doc(db, 'players', id), sanitizeForFirestore(p), { merge: true })
    )
  );
}

export async function syncMatchToFirestore(match: Match): Promise<void> {
  await setDoc(doc(db, 'matches', buildMatchRowId(match)), sanitizeForFirestore(match), {
    merge: true,
  });
}

export async function syncMatchesBatchToFirestore(matches: Match[]): Promise<void> {
  if (!matches || matches.length === 0) return;
  const byId = new Map<string, Match>();
  matches.forEach((m) => byId.set(buildMatchRowId(m), m));
  await commitInChunks(
    Array.from(byId.entries()).map(([id, m]) => (b) =>
      b.set(doc(db, 'matches', id), sanitizeForFirestore(m), { merge: true })
    )
  );
}

/**
 * Profile photos uploaded from a phone are base64 `data:` URLs (some are 100–220 KB). They already live in the
 * `players` collection, and every device copies them back into the season's players on load — so storing them
 * again inside each season doc only pushed it past Firestore's 1 MiB document limit (S42 hit 1.06 MB).
 * Keep normal http(s) avatar links, drop the inline images.
 */
function slimSeason(season: LagaAmalSeasonData): LagaAmalSeasonData {
  return {
    ...season,
    players: (season.players || []).map((p) => {
      if (typeof p.avatar_url === 'string' && p.avatar_url.startsWith('data:')) {
        const { avatar_url: _inline, ...rest } = p;
        return rest;
      }
      return p;
    }),
  };
}

export async function syncLagaAmalToFirestore(season: LagaAmalSeasonData): Promise<void> {
  await setDoc(doc(db, 'laga_amal_seasons', String(season.id)), sanitizeForFirestore(slimSeason(season)), {
    merge: true,
  });
}

export async function syncSeasonsBatchToFirestore(seasons: LagaAmalSeasonData[]): Promise<void> {
  if (!seasons || seasons.length === 0) return;
  const byId = new Map<string, LagaAmalSeasonData>();
  seasons.forEach((s) => byId.set(String(s.id), s));
  await commitInChunks(
    Array.from(byId.entries()).map(([id, s]) => (b) =>
      b.set(doc(db, 'laga_amal_seasons', id), sanitizeForFirestore(slimSeason(s)), { merge: true })
    )
  );
}

/**
 * Deletes ONE player's document(s) — identified by name only.
 *
 * Never match on `player.id`: it is just a position in the roster (idx + 1),
 * recomputed on every load, so two different players can carry the same id at
 * different moments. Matching on it used to delete an unrelated player's
 * document whenever someone was renamed.
 */
export async function deletePlayerFromFirestore(
  playerId: string | number,
  playerName?: string
): Promise<void> {
  const name = (playerName || '').trim();
  if (!name) {
    // Without a name there is no safe way to identify the player. Only remove
    // a legacy document whose key is literally this id AND which has no name.
    const legacy = await getDoc(doc(db, 'players', String(playerId)));
    if (legacy.exists() && !(legacy.data() as Partial<Player>)?.name) {
      await commitInChunks([(b) => b.delete(legacy.ref)]);
    }
    return;
  }

  const ids = new Set<string>([getPlayerDocId({ name })]);
  const snap = await getDocs(collection(db, 'players'));
  snap.forEach((d) => {
    const p = d.data() as Partial<Player>;
    if (p?.name && p.name.trim().toLowerCase() === name.toLowerCase()) ids.add(d.id);
  });
  await commitInChunks(Array.from(ids).map((id) => (b) => b.delete(doc(db, 'players', id))));
}

export async function deleteLagaAmalFromFirestore(seasonId: string): Promise<void> {
  await commitInChunks([(b) => b.delete(doc(db, 'laga_amal_seasons', String(seasonId)))]);
}

type MatchRef = string | number | { id: number | string; season?: string };

const matchCandidateIds = (m: MatchRef): string[] =>
  typeof m === 'object' ? [buildMatchRowId(m), String(m.id)] : [String(m)];

/**
 * Accepts either a bare id (legacy plain-id doc) or a match-like object with a
 * season (normal case). Deletes whichever of the two possible keys exists.
 */
export async function deleteMatchFromFirestore(match: MatchRef): Promise<void> {
  await deleteMatchesBatchFromFirestore([match]);
}

export async function deleteMatchesBatchFromFirestore(matches: MatchRef[]): Promise<void> {
  if (!matches || matches.length === 0) return;
  const ids = Array.from(new Set(matches.flatMap(matchCandidateIds)));
  await commitInChunks(ids.map((id) => (b) => b.delete(doc(db, 'matches', id))));
}

// ----------------- ADMIN ACCOUNTS -----------------

export interface AdminAccount {
  email: string;
  password: string;
  name: string;
}

const DEFAULT_ADMIN: AdminAccount = {
  email: 'admin@pantos.ml',
  password: 'pantos123',
  name: 'Admin Pantos',
};

/** No-op once at least one admin document exists. */
export async function seedAdminIfEmpty(): Promise<void> {
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(1)));
    if (snap.empty) {
      console.log('Firestore: Seeding default admin account...');
      await setDoc(doc(db, 'admins', DEFAULT_ADMIN.email.toLowerCase()), {
        ...DEFAULT_ADMIN,
        created_at: new Date().toISOString(),
      });
    }
  } catch (err) {
    console.warn('Firestore admin seeding error:', err);
  }
}

export async function verifyAdminLogin(
  email: string,
  password: string
): Promise<{ success: boolean; admin?: { email: string; name: string }; error?: string }> {
  try {
    const normalizedEmail = (email || DEFAULT_ADMIN.email).trim().toLowerCase();
    const snap = await getDoc(doc(db, 'admins', normalizedEmail));
    if (!snap.exists()) {
      return { success: false, error: 'Akun admin tidak ditemukan di database Firestore.' };
    }
    const account = snap.data() as AdminAccount;
    if (account.password !== password) {
      return { success: false, error: 'Password admin salah.' };
    }
    return {
      success: true,
      admin: { email: account.email || normalizedEmail, name: account.name || 'Admin Pantos' },
    };
  } catch (err: any) {
    console.error('Firestore admin login error:', err);
    return { success: false, error: 'Gagal login admin: ' + (err?.message || String(err)) };
  }
}

// ----------------- BULK SEEDING & SYNC -----------------

export async function seedPlayersIfEmpty(defaultPlayers: Player[]): Promise<void> {
  try {
    const snap = await getDocs(query(collection(db, 'players'), limit(1)));
    if (snap.empty && defaultPlayers?.length > 0) {
      console.log('Firestore: Seeding initial players database...');
      await syncPlayersBatchToFirestore(defaultPlayers);
    }
  } catch (err) {
    console.warn('Firestore players seeding error:', err);
  }
}

export async function forceSyncAllToFirestore(data: {
  players: Player[];
  matches: Match[];
  seasons: LagaAmalSeasonData[];
}): Promise<boolean> {
  try {
    await syncPlayersBatchToFirestore(data.players);
    await syncMatchesBatchToFirestore(data.matches);
    await syncSeasonsBatchToFirestore(data.seasons);
    return true;
  } catch (err) {
    console.error('Firestore force sync error:', err);
    throw err;
  }
}

// ----------------- COMMENTATOR AUDIO STORAGE IN FIRESTORE -----------------

function computeTextHash(str: string): string {
  let hash = 0;
  const clean = str.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < clean.length; i++) {
    hash = ((hash << 5) - hash + clean.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(36);
}

export interface StoredAudioResult {
  audioUrl: string;
  provider: string;
  providerName: string;
}

/**
 * Saves generated commentator audio directly to Firestore so it persists permanently and can be replayed infinitely
 */
export async function saveCommentatorAudioToFirestore(params: {
  matchId?: number | string;
  mode: 'full' | 'recap';
  audioUrl: string;
  provider: string;
  providerName: string;
  text: string;
}): Promise<void> {
  if (!params.audioUrl) return;

  try {
    const textHash = computeTextHash(params.text);
    const docId = params.matchId
      ? `match_${params.matchId}_${params.mode}`
      : `text_${textHash}_${params.mode}`;

    const docRef = doc(db, 'commentator_audios', docId);

    // If audioUrl is large (> 700,000 characters), split across subcollection parts
    const CHUNK_SIZE = 700000;
    if (params.audioUrl.length > CHUNK_SIZE) {
      const totalParts = Math.ceil(params.audioUrl.length / CHUNK_SIZE);
      await setDoc(
        docRef,
        {
          id: docId,
          matchId: params.matchId ? String(params.matchId) : null,
          mode: params.mode,
          provider: params.provider,
          providerName: params.providerName,
          textHash,
          hasParts: true,
          totalParts,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      for (let i = 0; i < totalParts; i++) {
        const partRef = doc(db, 'commentator_audios', docId, 'parts', String(i));
        await setDoc(partRef, {
          index: i,
          data: params.audioUrl.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
        });
      }
    } else {
      await setDoc(
        docRef,
        {
          id: docId,
          matchId: params.matchId ? String(params.matchId) : null,
          mode: params.mode,
          audioUrl: params.audioUrl,
          provider: params.provider,
          providerName: params.providerName,
          textHash,
          hasParts: false,
          totalParts: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    }

    // Also update match doc in 'matches' collection if matchId is given
    if (params.matchId) {
      try {
        // Only touch a match doc that already exists (legacy plain-id key) —
        // never create a stray, half-empty match document. The audio itself is
        // always retrievable from `commentator_audios`, so this is best-effort.
        const matchRef = doc(db, 'matches', String(params.matchId));
        if ((await getDoc(matchRef)).exists()) {
          const fieldName =
            params.mode === 'recap' ? 'commentator_audio_recap' : 'commentator_audio_full';
          await updateDoc(matchRef, {
            [fieldName]: params.audioUrl.length <= CHUNK_SIZE ? params.audioUrl : `ref:${docId}`,
            commentator_provider: params.providerName,
          });
        }
      } catch (mErr) {
        console.warn('Could not update match with audio:', mErr);
      }
    }
  } catch (err) {
    console.warn('saveCommentatorAudioToFirestore error:', err);
  }
}

/**
 * Retrieves saved commentator audio from Firestore database
 */
export async function getCommentatorAudioFromFirestore(params: {
  matchId?: number | string;
  mode: 'full' | 'recap';
  text: string;
}): Promise<StoredAudioResult | null> {
  try {
    const textHash = computeTextHash(params.text);

    // 1. Try match docId if matchId provided
    const docIdsToTry: string[] = [];
    if (params.matchId) {
      docIdsToTry.push(`match_${params.matchId}_${params.mode}`);
    }
    docIdsToTry.push(`text_${textHash}_${params.mode}`);

    for (const docId of docIdsToTry) {
      const docRef = doc(db, 'commentator_audios', docId);
      const snap = await getDoc(docRef);

      if (snap.exists()) {
        const data = snap.data();
        if (data.hasParts && data.totalParts > 1) {
          const partsSnap = await getDocs(
            collection(db, 'commentator_audios', docId, 'parts')
          );
          const partsList: { index: number; data: string }[] = [];
          partsSnap.forEach((pDoc) => {
            partsList.push(pDoc.data() as any);
          });
          partsList.sort((a, b) => a.index - b.index);
          const fullAudioUrl = partsList.map((p) => p.data).join('');
          if (fullAudioUrl) {
            return {
              audioUrl: fullAudioUrl,
              provider: data.provider || 'gemini',
              providerName: (data.providerName || 'AI Caster') + ' (Tersimpan di Database)',
            };
          }
        } else if (data.audioUrl) {
          return {
            audioUrl: data.audioUrl,
            provider: data.provider || 'gemini',
            providerName: (data.providerName || 'AI Caster') + ' (Tersimpan di Database)',
          };
        }
      }
    }

    return null;
  } catch (err) {
    console.warn('getCommentatorAudioFromFirestore error:', err);
    return null;
  }
}
