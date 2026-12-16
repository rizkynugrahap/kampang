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
  quote?: string;
  quoteMatch?: number;
}

export interface WrappedBestGame extends WrappedPlayerRef {
  score: number;
  hero: string;
  medal: Medal;
  won: boolean;
  matchNumber: number;
  date: string;
  quote?: string;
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
  text: string;
  matchNumber: number;
  date: string;
}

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
  podium: WrappedStanding[];
  minMatchesForRates: number;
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

/**
 * Finds the best sentence about `playerName` in the AI commentary.
 * Preference goes to sentences that also mention one of `keywords`.
 */
function findQuote(
  matches: Match[],
  playerName: string,
  keywords: string[] = [],
  filter?: (m: Match) => boolean,
  exclude?: Set<string>
): WrappedQuote | undefined {
  const name = norm(playerName);
  if (!name) return undefined;
  let fallback: WrappedQuote | undefined;
  // newest first: commentary of late-season matches tends to carry streak context
  for (const m of [...matches].reverse()) {
    if (!m.ai_analysis || (filter && !filter(m))) continue;
    for (const sentence of splitSentences(m.ai_analysis)) {
      const low = sentence.toLowerCase();
      if (!low.includes(name)) continue;
      if (exclude?.has(clampQuote(sentence).toLowerCase())) continue;
      const q = { text: clampQuote(sentence), matchNumber: matchNo(m), date: m.date };
      if (keywords.length === 0 || keywords.some((k) => low.includes(k))) return q;
      if (!fallback) fallback = q;
    }
  }
  return fallback;
}

const SPICY_WORDS = [
  'coklat', 'badut', 'istighfar', 'semen', 'beban', 'minion', 'sedekah', 'atm',
  'rendem', 'beras', 'kacamata', 'donatur', 'karung', 'gendong', 'sirkus', 'buta map',
];

function pickQuoteOfSeason(matches: Match[]): WrappedQuote | undefined {
  let best: { q: WrappedQuote; score: number } | undefined;
  for (const m of matches) {
    if (!m.ai_analysis) continue;
    for (const sentence of splitSentences(m.ai_analysis)) {
      const low = sentence.toLowerCase();
      const spice = SPICY_WORDS.reduce((acc, w) => acc + (low.includes(w) ? 1 : 0), 0);
      if (spice === 0) continue;
      const lenPenalty = sentence.length > 230 ? 1 : 0;
      // deterministic tie-break so the same quote shows on every device
      const score = spice * 10 - lenPenalty * 5 + (matchNo(m) % 7) / 10;
      if (!best || score > best.score) {
        best = { q: { text: clampQuote(sentence, 240), matchNumber: matchNo(m), date: m.date }, score };
      }
    }
  }
  return best?.q;
}

interface PlayerAgg {
  name: string;
  matches: number;
  wins: number;
  scoreSum: number;
  scored: number;
  medals: Record<Medal, number>;
  heroes: Record<string, { games: number; wins: number; mvps: number }>;
  seq: { won: boolean; medal: Medal; matchNumber: number }[];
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
      a.seq.push({ won, medal: p.medal, matchNumber: matchNo(m) });
    }
  }
  return map;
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
    bestGame.quote = findQuote(matches, bg.name, ['mvp', 'skor', 'monster', 'dewa'], (m) => matchNo(m) === bg.matchNumber)?.text;
  }

  // Each award gets its own AI line instead of repeating the same sentence
  const usedQuotes = new Set<string>();
  if (bestGame?.quote) usedQuotes.add(bestGame.quote.toLowerCase());

  const busiest = Object.entries(dayCount).sort((a, b) => b[1] - a[1])[0];

  const award = (
    a: PlayerAgg | undefined,
    value: number,
    detail: string,
    quoteKeywords: string[] = []
  ): WrappedAward | undefined => {
    if (!a) return undefined;
    const q = findQuote(matches, a.name, quoteKeywords, undefined, usedQuotes);
    if (q) usedQuotes.add(q.text.toLowerCase());
    return {
      ...ref(a.name),
      value,
      detail,
      hero: topHeroOf(a),
      quote: q?.text,
      quoteMatch: q?.matchNumber,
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

  return {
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
      ? award(coklatA, coklatA.medals.Coklat, `medali Coklat dari ${coklatA.matches} match`, ['coklat'])
      : undefined,
    siPalingHadir: award(hadirA, hadirA?.matches ?? 0, `dari ${totalMatches} match season ini`),
    winStreak: winStreakA && ws && ws.best >= 2
      ? award(winStreakA, ws.best, `menang beruntun, berakhir di match #${ws.endAt}`, ['berturut', 'langganan', 'mvp'])
      : undefined,
    loseStreak: loseStreakA && ls && ls.best >= 2
      ? award(loseStreakA, ls.best, `kalah beruntun, berakhir di match #${ls.endAt}`, ['coklat', 'kalah'])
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
    quoteOfSeason: pickQuoteOfSeason(matches),
    podium,
    minMatchesForRates: minMatches,
  };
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
  if (mvpRate >= 0.3) return { title: 'Sang Tulang Punggung', description: 'Tim lu kalau gak ada lu, kayak Lord tanpa buff. Kerjaan lu tiap match: gendong.' };
  if (coklatRate >= 0.2) return { title: 'Donatur Gold Musuh', description: 'Dermawan banget. Musuh beli item mahal pakai gold sumbangan lu.' };
  if (p.winRate >= 60) return { title: 'Jimat Kemenangan', description: 'Gak selalu paling sakit, tapi tim yang ada lu di dalamnya kok menang terus.' };
  if (p.topShare >= 0.5) return { title: 'Setia Sampai Mati', description: 'Satu hero, satu cinta. Meta boleh berubah, pilihan lu enggak.' };
  if (p.uniqueHeroes >= 12) return { title: 'Hero Pool Samudra', description: 'Hari ini Tank, besok Mage, lusa Marksman. Lu main semua role kayak ganti baju.' };
  if (p.avgScore >= 8) return { title: 'Konsisten Jago', description: 'Skornya stabil di atas rata-rata. Jarang heboh, tapi jarang juga jadi beban.' };
  if (p.winRate < 40) return { title: 'Pejuang Tak Kenal Lelah', description: 'Kalah? Sering. Kapok? Enggak. Respect buat mentalnya.' };
  return { title: 'Warga Teladan Land of Dawn', description: 'Hadir, main, ketawa. Kadang gendong, kadang digendong. Begitulah hidup.' };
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

  if (best) {
    const b = best;
    best.quote = findQuote(matches, me.name, [], (m) => matchNo(m) === b.matchNumber)?.text;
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
    findQuote(matches, me.name, ['coklat', 'mvp', 'badut', 'monster', 'gendong', 'beban']) ||
    findQuote(matches, me.name);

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
    bestStreak: longestStreak(me.seq, true).best,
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
    percentileMatches: ranking.length > 1 ? Math.round((fewerMatches / (ranking.length - 1)) * 100) : 100,
  };
}

/** Players (by name) that appeared in at least one match, most matches first. */
export function listWrappedPlayers(rawMatches: Match[]): { name: string; matches: number }[] {
  return [...aggregate(rawMatches).values()]
    .map((a) => ({ name: a.name, matches: a.matches }))
    .sort((a, b) => b.matches - a.matches);
}
