import { LagaAmalSeasonData, Match, MatchPlayerDetail, Medal } from '../types';

/**
 * Season Wrapped — "Spotify Wrapped"-style recap for one Laga Amal season.
 *
 * Everything here is computed purely from the season's Match documents
 * (win/lose, medals, per-match score, heroes) plus the AI commentary
 * (`match.ai_analysis`) that is already stored on every match. Nothing is
 * written back to Firestore.
 */

export interface WrappedPlayerRef {
  name: string;
  julukan?: string;
}

export interface WrappedAward extends WrappedPlayerRef {
  value: number;
  /** Second line under the big number, e.g. "dari 40 match". */
  detail?: string;
  /** Hero most associated with this award (used for backgrounds / icons). */
  hero?: string;
  /** Short line lifted from the AI commentator of a relevant match. */
  quote?: WrappedQuote;
}

export interface WrappedBestGame extends WrappedPlayerRef {
  score: number;
  hero: string;
  medal: Medal;
  won: boolean;
  matchNumber: number;
  date: string;
  quote?: WrappedQuote;
}

export interface WrappedHeroStat {
  hero: string;
  picks: number;
  wins: number;
  winRate: number;
  mvps: number;
}

export interface WrappedDuo {
  a: string;
  b: string;
  games: number;
  wins: number;
  winRate: number;
}

export interface WrappedStanding extends WrappedPlayerRef {
  score: number;
  matches: number;
  winRate: number;
  avgScore: number;
  mvp: number;
}

export interface WrappedQuote {
  /** Punchline only, already trimmed. */
  text: string;
  matchNumber: number;
  date: string;
  /** 1..5 chili rating */
  heat: number;
  about?: string;
  hero?: string;
  /** Line's tone doesn't match the award (e.g. a roast on the MVP slide). */
  twist?: boolean;
}

export type QuoteTone = 'praise' | 'roast' | 'any';

export interface SeasonWrappedData {
  seasonId: string;
  seasonLabel: string; // "S42"
  seasonNumber: string; // "42"
  dateStr: string;
  totalMatches: number;
  totalPlayers: number;
  uniqueHeroes: number;
  totalMvps: number;
  kiriWins: number;
  kananWins: number;
  firstDate?: string;
  lastDate?: string;
  busiestDay?: { date: string; matches: number };
  mvpKing?: WrappedAward;
  sultanScore?: WrappedAward;
  winRateKing?: WrappedAward;
  rajaCoklat?: WrappedAward;
  siPalingHadir?: WrappedAward;
  winStreak?: WrappedAward;
  loseStreak?: WrappedAward;
  siPalingTobat?: WrappedAward;
  oneTrick?: WrappedAward;
  bestGame?: WrappedBestGame;
  duoMaut?: WrappedDuo;
  topHeroes: WrappedHeroStat[];
  metaHero?: WrappedHeroStat;
  quoteOfSeason?: WrappedQuote;
  hotTakes: WrappedQuote[];
  podium: WrappedStanding[];
  minMatchesForRates: number;
  /** Every player's "aura points", highest first. */
  auraBoard: WrappedAuraEntry[];
  /** Meme tier list (S..D) by aura per match. */
  tierList: { tier: WrappedTier; players: WrappedAuraEntry[] }[];
  /** 3 names (shuffled, answer included) for the "tebak dulu" poll. */
  mvpQuiz?: string[];
  coklatQuiz?: string[];
}

export type WrappedTier = 'S' | 'A' | 'B' | 'C' | 'D';

export interface WrappedAuraEntry extends WrappedPlayerRef {
  aura: number;
  auraPerMatch: number;
  matches: number;
}

export interface WrappedMonth {
  label: string; // "Okt 2026"
  matches: number;
  wins: number;
  winRate: number;
}

export interface PlayerWrappedData extends WrappedPlayerRef {
  seasonLabel: string;
  matches: number;
  wins: number;
  losses: number;
  winRate: number;
  totalScore: number;
  avgScore: number;
  rank: number;
  rankOf: number;
  medals: Record<Medal, number>;
  topHeroes: { hero: string; games: number; wins: number; mvps: number }[];
  uniqueHeroes: number;
  bestGame?: WrappedBestGame;
  worstGame?: WrappedBestGame;
  bestStreak: number;
  bestPartner?: { name: string; games: number; wins: number; winRate: number };
  nemesis?: { name: string; games: number; losses: number };
  favoriteVictim?: { name: string; games: number; wins: number };
  quote?: WrappedQuote;
  persona: { title: string; description: string };
  percentileMatches: number; // "lebih rajin dari X% pemain"
  aura: number;
  auraRank: number;
  bestMonth?: WrappedMonth;
  worstMonth?: WrappedMonth;
  worstStreak: number;
  greenFlags: string[];
  redFlags: string[];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const norm = (s?: string) => (s || '').trim().toLowerCase();

export function seasonNumberOf(s?: { id?: string; title?: string } | null): string {
  const fromTitle = s?.title?.match(/(\d+)/)?.[1];
  const fromId = s?.id?.match(/(\d+)/)?.[1];
  return fromTitle || fromId || '';
}

export function filterMatchesForSeason(matches: Match[], season?: LagaAmalSeasonData | null): Match[] {
  const target = seasonNumberOf(season);
  if (!target) return [];
  return matches.filter((m) => m.season?.match(/(\d+)/)?.[1] === target);
}

const ID_MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6,
  agu: 7, agt: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11,
};

/** Parses dates like "15 Des 2026" or "2026-12-15". */
export function parseIndoDate(raw?: string): Date | null {
  if (!raw) return null;
  const s = raw.trim();
  const m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\.?\s+(\d{4})$/);
  if (m) {
    const month = ID_MONTHS[m[2].slice(0, 3).toLowerCase()];
    if (month === undefined) return null;
    return new Date(Number(m[3]), month, Number(m[1]));
  }
  const iso = new Date(s);
  return isNaN(iso.getTime()) ? null : iso;
}

/** End date of a season period string such as "17 Sep - 16 Des 2026". */
export function parseSeasonEndDate(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const parts = dateStr.split(/\s+[-–—]\s+|\s+s\/d\s+/i);
  const end = parts[parts.length - 1]?.trim();
  return parseIndoDate(end);
}

function sortMatches(matches: Match[]): Match[] {
  return [...matches].sort((a, b) => {
    const an = a.matchNumber ?? a.id ?? 0;
    const bn = b.matchNumber ?? b.id ?? 0;
    return Number(an) - Number(bn);
  });
}

const matchNo = (m: Match) => Number(m.matchNumber ?? m.id ?? 0);

function rosterWithResult(m: Match): { p: MatchPlayerDetail; won: boolean }[] {
  const pohonWon = m.winner === 'Tim Pohon';
  return [
    ...(m.pohon || []).map((p) => ({ p, won: pohonWon })),
    ...(m.lobby || []).map((p) => ({ p, won: !pohonWon })),
  ];
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<!\b(?:Mr|Mrs|Ms|Dr|St)\.)(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);
}

function clampQuote(s: string, max = 220): string {
  if (s.length <= max) return s;
  return s.slice(0, max).replace(/\s+\S*$/, '') + '…';
}

// ---------------------------------------------------------------------------
// Caster quote picker: only the funny / savage bits survive
// ---------------------------------------------------------------------------

/** Words that make a caster line worth showing, with their "heat". */
export const SPICE: [string, number][] = [
  ['istighfar', 4], ['badut', 4], ['pabrik coklat', 4], ['atm berjalan', 4], ['rendem beras', 4],
  ['direndem', 3], ['kacamata', 3], ['buta map', 3], ['donatur', 3], ['sedekah', 3], ['skoliosis', 3],
  ['gak ada obat', 3], ['ga ada obat', 3], ['juru selamat', 3], ['kesurupan', 3], ['kocar-kacir', 3],
  ['plot twist', 3], ['penebusan dosa', 3], ['tobat', 2], ['karung', 2], ['beras', 2], ['semen', 2],
  ['minion', 2], ['beban', 2], ['gendong', 2], ['sirkus', 2], ['belut', 2], ['pedes', 2], ['ngelag', 2],
  ['dermawan', 2], ['kuliah umum', 2], ['dipinjam orang', 2], ['cosplay', 2], ['flicker', 2], ['culik', 1],
  ['coklat', 1], ['monster', 1], ['dewa', 1], ['tulang punggung', 1], ['pembantaian', 2], ['ampun', 1],
  ['nyodorin leher', 3], ['dieksekusi', 2], ['panik', 1], ['nyumbang nyawa', 3], ['langganan', 2],
  ['retak', 2], ['kayak', 1], ['bro', 1], ['woy', 1], ['buset', 1], ['tolong lah', 2],
];

/** Stiff, template-y phrases that read like a news report, not a caster. */
const BORING: string[] = [
  'tampil gemilang', 'pantas menyandang', 'kontribusi solid', 'laga yang sengit', 'harus rela menelan',
  'keluar sebagai pemenang', 'cukup rapat', 'laning bersih', 'rotasi disiplin', 'gagal berkontribusi',
  'pantas dapet medali', 'surat apresiasi', 'apresiasi sampingan', 'skor fantastis', 'main disiplin',
];

const PRAISE_WORDS = [
  'monster', 'dewa', 'belut', 'pedes', 'tulang punggung', 'gak ada obat', 'ga ada obat', 'gendong',
  'kesurupan', 'kuliah umum', 'langganan bawa piala', 'langganan mvp', 'penebusan', 'tobat', 'plot twist',
  'ngamuk', 'carry', 'respect', 'buyar panik', 'mikir dua kali', 'pembantaian', 'penguasa',
];
const ROAST_WORDS = [
  'coklat', 'badut', 'istighfar', 'atm', 'rendem', 'kacamata', 'buta map', 'donatur', 'sedekah',
  'minion', 'semen', 'beban', 'ngelag', 'cosplay', 'culik', 'nyumbang nyawa', 'nyodorin leher', 'dermawan',
  'juru selamat', 'kronis', 'tangannya lagi dipinjam', 'kocar-kacir',
];

function toneOf(text: string): { praise: number; roast: number } {
  const low = text.toLowerCase();
  return {
    praise: PRAISE_WORDS.filter((w) => low.includes(w)).length,
    roast: ROAST_WORDS.filter((w) => low.includes(w)).length,
  };
}

/** Removes "(skor 3.1)" style noise from caster lines. */
function tidy(text: string): string {
  return text
    .replace(/\s*\(skor [\d.,]+\)/gi, '')
    .replace(/\s+([.,!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function spiceScore(text: string): number {
  const low = text.toLowerCase();
  let sc = 0;
  for (const [w, h] of SPICE) if (low.includes(w)) sc += h;
  for (const w of BORING) if (low.includes(w)) sc -= 3;
  if (/[!?]/.test(text)) sc += 1;
  if (text.length > 200) sc -= 2;
  if (/^(orang ini|dia |nah |terus )/i.test(text.trim())) sc -= 1;
  return sc;
}

/** Trim a line down to its funniest clause(s), max ~150 chars. */
export function punchlineOf(text: string, max = 150): string {
  const clean = tidy(text.replace(/\s+/g, ' '));
  if (clean.length <= max) return clean;
  const parts = clean.split(/(?<=[,;!?—])\s+|\s+—\s+/).map((x) => x.trim()).filter(Boolean);
  if (parts.length <= 1) return clampQuote(clean, max);
  // grow a window around the spiciest clause
  let bestI = 0;
  parts.forEach((pt, i) => {
    if (spiceScore(pt) > spiceScore(parts[bestI])) bestI = i;
  });
  let lo = bestI;
  let hi = bestI;
  const len = () => parts.slice(lo, hi + 1).join(' ').length;
  while (true) {
    const canHi = hi + 1 < parts.length && len() + parts[hi + 1].length + 1 <= max;
    const canLo = lo > 0 && len() + parts[lo - 1].length + 1 <= max;
    if (canHi) hi += 1;
    else if (canLo) lo -= 1;
    else break;
  }
  let out = parts.slice(lo, hi + 1).join(' ');
  out = out.replace(/[,;]$/, '');
  if (lo > 0) out = '…' + out.charAt(0).toLowerCase() + out.slice(1);
  if (!/[.!?…]$/.test(out)) out += '…';
  return clampQuote(out, max + 10);
}

const HEAT_MIN = 3;

function rosterNames(m: Match): string[] {
  return [...(m.pohon || []), ...(m.lobby || [])].map((p) => norm(p.player_name)).filter(Boolean);
}

interface QuoteCandidate {
  q: WrappedQuote;
  score: number;
}

/**
 * Best savage line about `playerName`. A sentence naming the player can be
 * paired with the very next sentence when that one is still about them
 * (no other player named), because that's where the caster's punchline
 * usually lives ("Rotasinya licin kayak belut…"). Returns nothing rather
 * than a dull, template-sounding line.
 */
function findQuote(
  matches: Match[],
  playerName: string,
  keywords: string[] = [],
  filter?: (m: Match) => boolean,
  exclude?: Set<string>,
  tone: QuoteTone = 'any'
): WrappedQuote | undefined {
  const name = norm(playerName);
  if (!name) return undefined;
  let best: QuoteCandidate | undefined;
  let bestSources: string[] = [];
  for (const m of matches) {
    if (!m.ai_analysis || (filter && !filter(m))) continue;
    const others = rosterNames(m).filter((n) => n !== name);
    const me = [...(m.pohon || []), ...(m.lobby || [])].find((p) => norm(p.player_name) === name);
    const sentences = splitSentences(m.ai_analysis);
    sentences.forEach((sentence, i) => {
      if (!sentence.toLowerCase().includes(name)) return;
      const nextS = sentences[i + 1];
      const nextIsMine = nextS && !others.some((o) => nextS.toLowerCase().includes(o)) && !/^(di sisi lain|di kubu|nah sekarang|kubu)/i.test(nextS);
      const options = [sentence];
      if (nextIsMine) options.push(nextS, `${sentence} ${nextS}`);
      for (const opt of options) {
        const low = opt.toLowerCase();
        const heat = spiceScore(opt);
        if (heat < HEAT_MIN) continue;
        const srcs = opt === sentence ? [sentence] : opt === nextS ? [nextS] : [sentence, nextS!];
        if (srcs.some((x) => exclude?.has(x.toLowerCase()))) continue;
        const text = punchlineOf(opt);
        if (exclude?.has(text.toLowerCase())) continue;
        let score = heat;
        if (keywords.some((k) => low.includes(k))) score += 2;
        const t = toneOf(opt);
        let twist = false;
        if (tone === 'praise') {
          if (t.praise > t.roast) score += 10;
          else twist = true;
        } else if (tone === 'roast') {
          if (t.roast > t.praise) score += 10;
          else twist = true;
        }
        score += (matchNo(m) % 5) / 100; // stable tie-break
        if (!best || score > best.score) {
          bestSources = srcs;
          best = {
            score,
            q: { text, matchNumber: matchNo(m), date: m.date, heat: Math.min(5, Math.max(1, Math.round(heat / 2))), about: playerName, hero: me?.hero_name, twist: twist || undefined },
          };
        }
      }
    });
  }
  if (best) {
    exclude?.add(best.q.text.toLowerCase());
    bestSources.forEach((x) => exclude?.add(x.toLowerCase()));
  }
  return best?.q;
}

function pickQuoteOfSeason(matches: Match[], exclude?: Set<string>): WrappedQuote | undefined {
  let best: QuoteCandidate | undefined;
  let bestSentence = '';
  for (const m of matches) {
    if (!m.ai_analysis) continue;
    for (const sentence of splitSentences(m.ai_analysis)) {
      const score = spiceScore(sentence) + (matchNo(m) % 7) / 100;
      if (score < HEAT_MIN + 2) continue;
      const text = punchlineOf(sentence, 170);
      if (exclude?.has(text.toLowerCase()) || exclude?.has(sentence.toLowerCase())) continue;
      if (!best || score > best.score) {
        best = { score, q: { text, matchNumber: matchNo(m), date: m.date, heat: Math.min(5, Math.round(score / 2)) } };
        bestSentence = sentence;
      }
    }
  }
  if (bestSentence) exclude?.add(bestSentence.toLowerCase());
  return best?.q;
}

/** Top N savage lines of the whole season (for the "best of caster" slide). */
function pickHotTakes(matches: Match[], n: number, exclude: Set<string>): WrappedQuote[] {
  const all: QuoteCandidate[] = [];
  for (const m of matches) {
    if (!m.ai_analysis) continue;
    for (const sentence of splitSentences(m.ai_analysis)) {
      const score = spiceScore(sentence);
      if (score < HEAT_MIN + 1) continue;
      if (exclude.has(sentence.toLowerCase())) continue;
      const text = punchlineOf(sentence, 120);
      all.push({ score: score + (matchNo(m) % 7) / 100, q: { text, matchNumber: matchNo(m), date: m.date, heat: Math.min(5, Math.round(score / 2)) } });
    }
  }
  all.sort((a, b) => b.score - a.score);
  const out: WrappedQuote[] = [];
  const seenStarts = new Set<string>();
  for (const c of all) {
    const key = c.q.text.toLowerCase();
    const start = key
      .replace(/tim (kiri|kanan|pohon|lobby)/g, 'tim')
      .replace(/[^a-z ]/g, '')
      .split(' ')
      .slice(0, 5)
      .join(' ');
    if (exclude.has(key) || seenStarts.has(start)) continue;
    seenStarts.add(start);
    exclude.add(key);
    out.push(c.q);
    if (out.length >= n) break;
  }
  return out;
}

interface PlayerAgg {
  name: string;
  matches: number;
  wins: number;
  scoreSum: number;
  scored: number;
  medals: Record<Medal, number>;
  heroes: Record<string, { games: number; wins: number; mvps: number }>;
  seq: { won: boolean; medal: Medal; matchNumber: number; month: string }[];
}

function newAgg(name: string): PlayerAgg {
  return {
    name,
    matches: 0,
    wins: 0,
    scoreSum: 0,
    scored: 0,
    medals: { MVP: 0, Gold: 0, Silver: 0, Coklat: 0 },
    heroes: {},
    seq: [],
  };
}

function aggregate(matches: Match[]): Map<string, PlayerAgg> {
  const map = new Map<string, PlayerAgg>();
  for (const m of matches) {
    for (const { p, won } of rosterWithResult(m)) {
      const key = norm(p.player_name);
      if (!key) continue;
      let a = map.get(key);
      if (!a) {
        a = newAgg(p.player_name.trim());
        map.set(key, a);
      }
      a.matches += 1;
      if (won) a.wins += 1;
      if (typeof p.score === 'number' && !isNaN(p.score)) {
        a.scoreSum += p.score;
        a.scored += 1;
      }
      if (p.medal && a.medals[p.medal] !== undefined) a.medals[p.medal] += 1;
      const hero = (p.hero_name || '').trim();
      if (hero) {
        a.heroes[hero] = a.heroes[hero] || { games: 0, wins: 0, mvps: 0 };
        a.heroes[hero].games += 1;
        if (won) a.heroes[hero].wins += 1;
        if (p.medal === 'MVP') a.heroes[hero].mvps += 1;
      }
      a.seq.push({ won, medal: p.medal, matchNumber: matchNo(m), month: monthKey(m.date) });
    }
  }
  return map;
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function monthKey(date?: string): string {
  const d = parseIndoDate(date);
  return d ? `${MONTH_LABELS[d.getMonth()]} ${d.getFullYear()}` : '';
}

/**
 * "Aura points": MVP +100, Gold +40, Silver +10, Coklat -150,
 * every win +15, every loss -10. Pure meme maths.
 */
function auraOf(a: PlayerAgg): number {
  return (
    a.medals.MVP * 100 +
    a.medals.Gold * 40 +
    a.medals.Silver * 10 -
    a.medals.Coklat * 150 +
    a.wins * 15 -
    (a.matches - a.wins) * 10
  );
}

/** Deterministic shuffle so every device shows the same poll order. */
function seededShuffle<T>(items: T[], seed: number): T[] {
  const out = [...items];
  let x = seed || 7;
  for (let i = out.length - 1; i > 0; i--) {
    x = (x * 9301 + 49297) % 233280;
    const j = Math.floor((x / 233280) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function quizFor(aggs: PlayerAgg[], winner: string | undefined, score: (a: PlayerAgg) => number, seed: number) {
  if (!winner) return undefined;
  const decoys = aggs
    .filter((a) => norm(a.name) !== norm(winner))
    .sort((a, b) => score(b) - score(a))
    .slice(0, 2)
    .map((a) => a.name);
  if (decoys.length < 2) return undefined;
  return seededShuffle([winner, ...decoys], seed);
}

const topHeroOf = (a: PlayerAgg) =>
  Object.entries(a.heroes).sort((x, y) => y[1].games - x[1].games || y[1].mvps - x[1].mvps)[0]?.[0];

const avg = (a: PlayerAgg) => (a.scored > 0 ? a.scoreSum / a.scored : 0);
const wr = (a: PlayerAgg) => (a.matches > 0 ? (a.wins / a.matches) * 100 : 0);
const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

function longestStreak(seq: PlayerAgg['seq'], won: boolean) {
  let best = 0;
  let cur = 0;
  let endAt = 0;
  for (const s of seq) {
    if (s.won === won) {
      cur += 1;
      if (cur > best) {
        best = cur;
        endAt = s.matchNumber;
      }
    } else cur = 0;
  }
  return { best, endAt };
}

function argMax<T>(items: T[], score: (t: T) => number, tie?: (t: T) => number): T | undefined {
  let best: T | undefined;
  for (const it of items) {
    if (!best) {
      best = it;
      continue;
    }
    const d = score(it) - score(best);
    if (d > 0 || (d === 0 && tie && tie(it) > tie(best))) best = it;
  }
  return best;
}

// ---------------------------------------------------------------------------
// Season-level wrapped
// ---------------------------------------------------------------------------

export function buildSeasonWrapped(
  season: LagaAmalSeasonData,
  rawMatches: Match[]
): SeasonWrappedData {
  const matches = sortMatches(rawMatches);
  const num = seasonNumberOf(season);
  const julukanOf = (name: string) =>
    season.players?.find((p) => norm(p.nickname) === norm(name))?.julukan;
  const ref = (name: string): WrappedPlayerRef => ({ name, julukan: julukanOf(name) });

  const aggMap = aggregate(matches);
  const aggs = [...aggMap.values()];
  const totalMatches = matches.length;
  const minMatches = Math.max(5, Math.round(totalMatches * 0.15));
  const eligible = aggs.filter((a) => a.matches >= minMatches);
  const ratePool = eligible.length > 0 ? eligible : aggs;

  const kiriWins = matches.filter((m) => m.winner === 'Tim Pohon').length;
  const heroSet = new Set<string>();
  const heroStats: Record<string, WrappedHeroStat> = {};
  const dayCount: Record<string, number> = {};
  let totalMvps = 0;
  let bestGame: WrappedBestGame | undefined;

  for (const m of matches) {
    dayCount[m.date] = (dayCount[m.date] || 0) + 1;
    for (const { p, won } of rosterWithResult(m)) {
      const hero = (p.hero_name || '').trim();
      if (hero) {
        heroSet.add(hero);
        const hs = (heroStats[hero] = heroStats[hero] || { hero, picks: 0, wins: 0, winRate: 0, mvps: 0 });
        hs.picks += 1;
        if (won) hs.wins += 1;
        if (p.medal === 'MVP') hs.mvps += 1;
      }
      if (p.medal === 'MVP') totalMvps += 1;
      if (typeof p.score === 'number' && (!bestGame || p.score > bestGame.score)) {
        bestGame = {
          ...ref(p.player_name),
          score: p.score,
          hero,
          medal: p.medal,
          won,
          matchNumber: matchNo(m),
          date: m.date,
        };
      }
    }
  }
  Object.values(heroStats).forEach((h) => (h.winRate = h.picks ? round1((h.wins / h.picks) * 100) : 0));

  if (bestGame) {
    const bg = bestGame;
    bestGame.quote = findQuote(matches, bg.name, ['monster', 'dewa', 'belut', 'pedes'], (m) => matchNo(m) === bg.matchNumber);
  }

  // Each award gets its own AI line instead of repeating the same sentence
  const usedQuotes = new Set<string>();
  if (bestGame?.quote) usedQuotes.add(bestGame.quote.text.toLowerCase());

  const busiest = Object.entries(dayCount).sort((a, b) => b[1] - a[1])[0];

  const award = (
    a: PlayerAgg | undefined,
    value: number,
    detail: string,
    quoteKeywords: string[] = [],
    tone: QuoteTone = 'praise'
  ): WrappedAward | undefined => {
    if (!a) return undefined;
    const q = findQuote(matches, a.name, quoteKeywords, undefined, usedQuotes, tone);
    return {
      ...ref(a.name),
      value,
      detail,
      hero: topHeroOf(a),
      quote: q,
    };
  };

  const mvpA = argMax(aggs, (a) => a.medals.MVP, (a) => avg(a));
  const sultanA = argMax(ratePool, avg, (a) => a.matches);
  const wrA = argMax(ratePool, wr, (a) => a.matches);
  const coklatA = argMax(aggs, (a) => a.medals.Coklat, (a) => -avg(a));
  const hadirA = argMax(aggs, (a) => a.matches, (a) => a.wins);
  const winStreakA = argMax(aggs, (a) => longestStreak(a.seq, true).best, (a) => a.matches);
  const loseStreakA = argMax(aggs, (a) => longestStreak(a.seq, false).best, (a) => -a.matches);

  // Si Paling Tobat: Coklat in one match, MVP in the player's next match
  const tobatCount = (a: PlayerAgg) => {
    let c = 0;
    for (let i = 1; i < a.seq.length; i++) {
      if (a.seq[i - 1].medal === 'Coklat' && a.seq[i].medal === 'MVP') c++;
    }
    return c;
  };
  const tobatA = argMax(aggs, tobatCount, (a) => a.medals.MVP);

  // One-trick: biggest share of games on a single hero
  const oneTrickPool = aggs.filter((a) => a.matches >= Math.max(5, Math.round(minMatches / 2)));
  const share = (a: PlayerAgg) => {
    const top = topHeroOf(a);
    return top ? a.heroes[top].games / a.matches : 0;
  };
  const oneTrickA = argMax(oneTrickPool, share, (a) => a.matches);

  // Duo maut: two players on the same side, best win rate together
  const duoMap: Record<string, WrappedDuo> = {};
  for (const m of matches) {
    const pohonWon = m.winner === 'Tim Pohon';
    for (const [team, won] of [[m.pohon || [], pohonWon], [m.lobby || [], !pohonWon]] as const) {
      const names = team.map((p) => p.player_name.trim()).filter(Boolean).sort((x, y) => x.localeCompare(y));
      for (let i = 0; i < names.length; i++) {
        for (let j = i + 1; j < names.length; j++) {
          const key = `${norm(names[i])}|${norm(names[j])}`;
          const d = (duoMap[key] = duoMap[key] || { a: names[i], b: names[j], games: 0, wins: 0, winRate: 0 });
          d.games += 1;
          if (won) d.wins += 1;
        }
      }
    }
  }
  const duoMin = Math.max(4, Math.round(minMatches * 0.6));
  const duos = Object.values(duoMap).filter((d) => d.games >= duoMin);
  duos.forEach((d) => (d.winRate = round1((d.wins / d.games) * 100)));
  const duoMaut = argMax(duos, (d) => d.winRate, (d) => d.games);

  const topHeroes = Object.values(heroStats)
    .sort((a, b) => b.picks - a.picks || b.mvps - a.mvps)
    .slice(0, 5);
  const metaPool = Object.values(heroStats).filter((h) => h.picks >= Math.max(5, Math.round(totalMatches * 0.08)));
  const metaHero = argMax(metaPool, (h) => h.winRate, (h) => h.picks);

  // Podium follows the standings' primary metric (total season score)
  const podium: WrappedStanding[] = aggs
    .map((a) => ({
      ...ref(a.name),
      score: round1(a.scoreSum),
      matches: a.matches,
      winRate: round1(wr(a)),
      avgScore: round2(avg(a)),
      mvp: a.medals.MVP,
    }))
    .sort((a, b) => b.score - a.score || b.winRate - a.winRate)
    .slice(0, 3);

  const ws = winStreakA ? longestStreak(winStreakA.seq, true) : undefined;
  const ls = loseStreakA ? longestStreak(loseStreakA.seq, false) : undefined;

  const auraBoard: WrappedAuraEntry[] = aggs
    .map((a) => ({
      ...ref(a.name),
      aura: auraOf(a),
      auraPerMatch: a.matches ? Math.round(auraOf(a) / a.matches) : 0,
      matches: a.matches,
    }))
    .sort((a, b) => b.aura - a.aura);

  const tierPool = auraBoard
    .filter((p) => p.matches >= Math.max(3, Math.round(minMatches / 2)))
    .sort((a, b) => b.auraPerMatch - a.auraPerMatch);
  const cuts: [WrappedTier, number][] = [['S', 0.15], ['A', 0.4], ['B', 0.65], ['C', 0.85], ['D', 1]];
  const tierList = cuts.map(([tier]) => ({ tier, players: [] as WrappedAuraEntry[] }));
  tierPool.forEach((p, i) => {
    const pos = (i + 0.5) / tierPool.length;
    const t = cuts.findIndex(([, c]) => pos <= c);
    tierList[t === -1 ? 4 : t].players.push(p);
  });

  const seed = Number(num) || totalMatches;

  const result: SeasonWrappedData = {
    seasonId: season.id,
    seasonLabel: num ? `S${num}` : season.title,
    seasonNumber: num,
    dateStr: season.dateStr,
    totalMatches,
    totalPlayers: aggs.length,
    uniqueHeroes: heroSet.size,
    totalMvps,
    kiriWins,
    kananWins: totalMatches - kiriWins,
    firstDate: matches[0]?.date,
    lastDate: matches[matches.length - 1]?.date,
    busiestDay: busiest ? { date: busiest[0], matches: busiest[1] } : undefined,
    mvpKing: mvpA && mvpA.medals.MVP > 0
      ? award(mvpA, mvpA.medals.MVP, `dari ${mvpA.matches} match`, ['mvp', 'monster', 'dewa', 'tulang punggung'])
      : undefined,
    sultanScore: award(sultanA, round2(sultanA ? avg(sultanA) : 0), `rata-rata dari ${sultanA?.matches ?? 0} match`, ['skor']),
    winRateKing: award(wrA, round1(wrA ? wr(wrA) : 0), `${wrA?.wins ?? 0} menang dari ${wrA?.matches ?? 0} match`, ['menang', 'mvp']),
    rajaCoklat: coklatA && coklatA.medals.Coklat > 0
      ? award(coklatA, coklatA.medals.Coklat, `medali Coklat dari ${coklatA.matches} match`, ['coklat'], 'roast')
      : undefined,
    siPalingHadir: award(hadirA, hadirA?.matches ?? 0, `dari ${totalMatches} match season ini`, [], 'any'),
    winStreak: winStreakA && ws && ws.best >= 2
      ? award(winStreakA, ws.best, `menang beruntun, berakhir di match #${ws.endAt}`, ['berturut', 'langganan', 'mvp'])
      : undefined,
    loseStreak: loseStreakA && ls && ls.best >= 2
      ? award(loseStreakA, ls.best, `kalah beruntun, berakhir di match #${ls.endAt}`, ['coklat', 'kalah'], 'roast')
      : undefined,
    siPalingTobat: tobatA && tobatCount(tobatA) > 0
      ? award(tobatA, tobatCount(tobatA), 'kali habis Coklat langsung MVP', ['tobat', 'plot twist', 'penebusan'])
      : undefined,
    oneTrick: oneTrickA && share(oneTrickA) >= 0.3
      ? {
          ...award(oneTrickA, Math.round(share(oneTrickA) * 100), '')!,
          hero: topHeroOf(oneTrickA),
          detail: `${oneTrickA.heroes[topHeroOf(oneTrickA)!].games} dari ${oneTrickA.matches} match pakai ${topHeroOf(oneTrickA)}`,
        }
      : undefined,
    bestGame,
    duoMaut,
    topHeroes,
    metaHero,
    hotTakes: [],
    podium,
    minMatchesForRates: minMatches,
    auraBoard,
    tierList,
    mvpQuiz: mvpA && mvpA.medals.MVP > 0 ? quizFor(aggs, mvpA.name, (a) => a.medals.MVP, seed) : undefined,
    coklatQuiz: coklatA && coklatA.medals.Coklat > 0 ? quizFor(aggs, coklatA.name, (a) => a.medals.Coklat, seed + 3) : undefined,
  };
  // season-wide lines are picked last so every award keeps its own best line
  result.quoteOfSeason = pickQuoteOfSeason(matches, usedQuotes);
  if (result.quoteOfSeason) usedQuotes.add(result.quoteOfSeason.text.toLowerCase());
  result.hotTakes = pickHotTakes(matches, 3, usedQuotes);
  return result;
}

// ---------------------------------------------------------------------------
// Personal wrapped
// ---------------------------------------------------------------------------

function personaFor(p: {
  matches: number;
  winRate: number;
  avgScore: number;
  medals: Record<Medal, number>;
  uniqueHeroes: number;
  topShare: number;
}): { title: string; description: string } {
  const mvpRate = p.matches ? p.medals.MVP / p.matches : 0;
  const coklatRate = p.matches ? p.medals.Coklat / p.matches : 0;
  if (mvpRate >= 0.3) return { title: 'Main Character 👑', description: 'Tim lu tanpa lu = NPC semua. Kerjaan lu tiap match: gendong. Aura lu gak masuk akal.' };
  if (coklatRate >= 0.2) return { title: 'Donatur Gold Musuh 🍫', description: 'Dermawan banget bestie. Musuh beli Blade of Despair pakai gold sumbangan lu. Pahala sih.' };
  if (p.winRate >= 60) return { title: 'Jimat Hoki 🍀', description: 'Gak selalu paling sakit, tapi tiap ada lu di tim, kok menang terus? It\'s giving lucky charm.' };
  if (p.topShare >= 0.5) return { title: 'Setia Sampai Mati 💍', description: 'Satu hero, satu cinta. Meta ganti, patch ganti, lu tetep di situ. Green flag atau red flag? Lu yang tau.' };
  if (p.uniqueHeroes >= 12) return { title: 'Hero Pool Samudra 🌊', description: 'Hari ini Tank, besok Mage, lusa Marksman. Lu gonta-ganti hero kayak ganti PP WA.' };
  if (p.avgScore >= 8) return { title: 'Silent Killer 🥷', description: 'Gak banyak bacot di chat, tapi skornya stabil di atas rata-rata. Low-key jago.' };
  if (p.winRate < 40) return { title: 'Mental Baja 🛡️', description: 'Kalah? Sering. Kapok? Gak kenal. Delulu tapi konsisten, dan itu valid.' };
  return { title: 'Warga Teladan Land of Dawn 🫶', description: 'Hadir, main, ketawa. Kadang gendong, kadang digendong. Hidup memang begitu, bestie.' };
}

export function buildPlayerWrapped(
  season: LagaAmalSeasonData,
  rawMatches: Match[],
  playerName: string
): PlayerWrappedData | null {
  const matches = sortMatches(rawMatches);
  const key = norm(playerName);
  const aggMap = aggregate(matches);
  const me = aggMap.get(key);
  if (!me || me.matches === 0) return null;
  const num = seasonNumberOf(season);
  const julukan = season.players?.find((p) => norm(p.nickname) === key)?.julukan;

  const ranking = [...aggMap.values()].sort((a, b) => b.scoreSum - a.scoreSum);
  const rank = ranking.findIndex((a) => norm(a.name) === key) + 1;
  const fewerMatches = ranking.filter((a) => a.matches < me.matches).length;

  let best: WrappedBestGame | undefined;
  let worst: WrappedBestGame | undefined;
  const partners: Record<string, { name: string; games: number; wins: number }> = {};
  const opponents: Record<string, { name: string; games: number; wins: number; losses: number }> = {};

  for (const m of matches) {
    const pohonWon = m.winner === 'Tim Pohon';
    const inPohon = (m.pohon || []).find((p) => norm(p.player_name) === key);
    const inLobby = (m.lobby || []).find((p) => norm(p.player_name) === key);
    const mine = inPohon || inLobby;
    if (!mine) continue;
    const won = inPohon ? pohonWon : !pohonWon;
    const myTeam = inPohon ? m.pohon : m.lobby;
    const theirTeam = inPohon ? m.lobby : m.pohon;
    const game: WrappedBestGame = {
      name: me.name,
      score: typeof mine.score === 'number' ? mine.score : 0,
      hero: mine.hero_name,
      medal: mine.medal,
      won,
      matchNumber: matchNo(m),
      date: m.date,
    };
    if (typeof mine.score === 'number') {
      if (!best || mine.score > best.score) best = game;
      if (!worst || mine.score < worst.score) worst = game;
    }
    for (const t of myTeam || []) {
      const k = norm(t.player_name);
      if (!k || k === key) continue;
      partners[k] = partners[k] || { name: t.player_name.trim(), games: 0, wins: 0 };
      partners[k].games += 1;
      if (won) partners[k].wins += 1;
    }
    for (const t of theirTeam || []) {
      const k = norm(t.player_name);
      if (!k) continue;
      opponents[k] = opponents[k] || { name: t.player_name.trim(), games: 0, wins: 0, losses: 0 };
      opponents[k].games += 1;
      if (won) opponents[k].wins += 1;
      else opponents[k].losses += 1;
    }
  }

  const usedQuotes = new Set<string>();
  if (best) {
    const b = best;
    best.quote = findQuote(matches, me.name, [], (m) => matchNo(m) === b.matchNumber, usedQuotes);
  }

  const minTogether = Math.max(3, Math.round(me.matches * 0.15));
  const partnerList = Object.values(partners).filter((p) => p.games >= minTogether);
  const bestPartnerRaw = argMax(partnerList, (p) => p.wins / p.games, (p) => p.games);
  const oppList = Object.values(opponents).filter((o) => o.games >= minTogether);
  const nemesisRaw = argMax(oppList, (o) => o.losses / o.games, (o) => o.games);
  const victimRaw = argMax(oppList, (o) => o.wins / o.games, (o) => o.games);

  const heroList = Object.entries(me.heroes)
    .map(([hero, h]) => ({ hero, ...h }))
    .sort((a, b) => b.games - a.games || b.mvps - a.mvps);

  const winRate = round1(wr(me));
  const avgScore = round2(avg(me));
  const topShare = heroList[0] ? heroList[0].games / me.matches : 0;

  const quote =
    findQuote(matches, me.name, ['coklat', 'mvp', 'badut', 'monster', 'gendong', 'beban'], undefined, usedQuotes);

  const auraSorted = [...aggMap.values()].sort((a, b) => auraOf(b) - auraOf(a));
  const auraRank = auraSorted.findIndex((a) => norm(a.name) === key) + 1;

  const months: Record<string, WrappedMonth> = {};
  for (const s of me.seq) {
    if (!s.month) continue;
    const mo = (months[s.month] = months[s.month] || { label: s.month, matches: 0, wins: 0, winRate: 0 });
    mo.matches += 1;
    if (s.won) mo.wins += 1;
  }
  const monthList = Object.values(months).filter((m) => m.matches >= 3);
  monthList.forEach((m) => (m.winRate = round1((m.wins / m.matches) * 100)));
  const bestMonth = argMax(monthList, (m) => m.winRate, (m) => m.matches);
  const worstMonthRaw = argMax(monthList, (m) => -m.winRate, (m) => m.matches);
  const worstMonth = worstMonthRaw && bestMonth && worstMonthRaw.label !== bestMonth.label ? worstMonthRaw : undefined;

  const bestStreak = longestStreak(me.seq, true).best;
  const worstStreak = longestStreak(me.seq, false).best;
  const percentileMatches = ranking.length > 1 ? Math.round((fewerMatches / (ranking.length - 1)) * 100) : 100;
  const nemesisName = nemesisRaw && nemesisRaw.losses > nemesisRaw.wins ? nemesisRaw.name : undefined;

  const green: string[] = [];
  const red: string[] = [];
  if (me.medals.MVP >= 5) green.push(`${me.medals.MVP}x MVP. Aura-nya kebangetan ✨`);
  if (winRate >= 55) green.push(`WR ${winRate}%. Bawa hoki ke tim, no cap`);
  if (me.medals.Coklat === 0) green.push('Gak pernah makan Coklat. Clean girl/boy era 🧼');
  if (bestStreak >= 4) green.push(`Pernah ${bestStreak}x win streak. Lagi on fire 🔥`);
  if (avgScore >= 8) green.push(`Rata-rata skor ${avgScore}. Konsisten parah`);
  if (percentileMatches >= 70) green.push('Rajin hadir, gak pernah ghosting mabar');
  if (heroList.length >= 10) green.push(`Bisa ${heroList.length} hero. Fleksibel kayak jadwal kuliah`);
  if (me.medals.Coklat >= 3) red.push(`${me.medals.Coklat}x makan Coklat. Diet dulu bestie 🍫`);
  if (worstStreak >= 4) red.push(`Pernah kalah ${worstStreak}x beruntun 💀`);
  if (winRate < 45) red.push(`WR ${winRate}%... yang penting happy kan?`);
  if (topShare >= 0.35 && heroList[0]) red.push(`Pick ${heroList[0].hero} terus. Lawan udah hafal combo lu`);
  if (worst && worst.score > 0 && worst.score < 4) red.push(`Pernah dapet skor ${worst.score}. Itu skor apa suhu AC? 🥶`);
  if (nemesisName) red.push(`Selalu kalah kalau ketemu ${nemesisName}. Trauma?`);
  if (percentileMatches < 30) red.push('Jarang nongol. Kayak sinyal di basement');
  if (green.length === 0) green.push('Masih mau mabar bareng. Itu aja udah green flag 🫶');
  if (red.length === 0) red.push('Gak ada red flag. Justru itu mencurigakan 🤨');

  return {
    name: me.name,
    julukan,
    seasonLabel: num ? `S${num}` : season.title,
    matches: me.matches,
    wins: me.wins,
    losses: me.matches - me.wins,
    winRate,
    totalScore: round1(me.scoreSum),
    avgScore,
    rank,
    rankOf: ranking.length,
    medals: me.medals,
    topHeroes: heroList.slice(0, 3),
    uniqueHeroes: heroList.length,
    bestGame: best,
    worstGame: worst && best && worst.matchNumber !== best.matchNumber ? worst : undefined,
    bestStreak,
    bestPartner: bestPartnerRaw
      ? { ...bestPartnerRaw, winRate: round1((bestPartnerRaw.wins / bestPartnerRaw.games) * 100) }
      : undefined,
    nemesis: nemesisRaw && nemesisRaw.losses > nemesisRaw.wins
      ? { name: nemesisRaw.name, games: nemesisRaw.games, losses: nemesisRaw.losses }
      : undefined,
    favoriteVictim: victimRaw && victimRaw.wins > victimRaw.losses
      ? { name: victimRaw.name, games: victimRaw.games, wins: victimRaw.wins }
      : undefined,
    quote,
    persona: personaFor({ matches: me.matches, winRate, avgScore, medals: me.medals, uniqueHeroes: heroList.length, topShare }),
    percentileMatches,
    aura: auraOf(me),
    auraRank,
    bestMonth,
    worstMonth,
    worstStreak,
    greenFlags: green.slice(0, 3),
    redFlags: red.slice(0, 3),
  };
}

/** Players (by name) that appeared in at least one match, most matches first. */
export function listWrappedPlayers(rawMatches: Match[]): { name: string; matches: number }[] {
  return [...aggregate(rawMatches).values()]
    .map((a) => ({ name: a.name, matches: a.matches }))
    .sort((a, b) => b.matches - a.matches);
}
