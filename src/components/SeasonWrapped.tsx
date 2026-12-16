import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Crown,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Swords,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { LagaAmalSeasonData, Match } from '../types';
import {
  buildPlayerWrapped,
  buildSeasonWrapped,
  listWrappedPlayers,
  PlayerWrappedData,
  SeasonWrappedData,
  WrappedAward,
} from '../utils/seasonWrapped';
import { getPlayerAvatarUrl } from '../constants/playerAvatars';
import { getHeroIconUrl, getRawHeroIconUrl } from '../constants/mlbbHeroIcons';
import {
  WRAPPED_DEFAULT_BACKGROUND,
  WRAPPED_MUSIC_URL,
  WRAPPED_SLIDE_BACKGROUNDS,
  WRAPPED_SLIDE_DURATION_MS,
  WrappedSlideKey,
  wrappedMediaUrl,
  wrappedPlayerPhoto,
} from '../constants/wrappedAssets';
import { teamDisplayName } from '../utils/teamLabels';

// ---------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------

/** <img> that walks through a list of candidate URLs until one loads. */
const FallbackImg: React.FC<{
  srcs: (string | undefined)[];
  alt: string;
  className?: string;
  fallback?: React.ReactNode;
}> = ({ srcs, alt, className, fallback = null }) => {
  const list = useMemo(() => srcs.filter((s): s is string => Boolean(s)), [srcs.join('|')]);
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [list.join('|')]);
  if (i >= list.length) return <>{fallback}</>;
  return (
    <img
      src={list[i]}
      alt={alt}
      referrerPolicy="no-referrer"
      draggable={false}
      onError={() => setI((n) => n + 1)}
      className={className}
    />
  );
};

const heroSrcs = (hero?: string) => (hero ? [getHeroIconUrl(hero), getRawHeroIconUrl(hero)] : []);

function playerSrcs(name?: string): string[] {
  if (!name) return [];
  const special = wrappedPlayerPhoto(name);
  const base = getPlayerAvatarUrl(name);
  const out: string[] = [];
  if (special) out.push(wrappedMediaUrl(special), special);
  if (base) {
    out.push(base);
    if (/^https?:\/\//i.test(base)) out.push(`/api/proxy-image?url=${encodeURIComponent(base)}`);
  }
  return out;
}

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || '??';

const PlayerPhoto: React.FC<{ name: string; size?: number; ring?: string; className?: string }> = ({
  name,
  size = 160,
  ring = '#E8B33D',
  className = '',
}) => (
  <div
    className={`relative shrink-0 overflow-hidden rounded-full bg-[#241F1B] ${className}`}
    style={{ width: size, height: size, boxShadow: `0 0 0 4px ${ring}, 0 0 40px ${ring}66` }}
  >
    <FallbackImg
      srcs={playerSrcs(name)}
      alt={name}
      className="h-full w-full object-cover"
      fallback={
        <div
          className="flex h-full w-full items-center justify-center font-black text-[#E8B33D]"
          style={{ fontSize: size * 0.32 }}
        >
          {initialsOf(name)}
        </div>
      }
    />
  </div>
);

const HeroIcon: React.FC<{ hero: string; size?: number; className?: string }> = ({ hero, size = 56, className = '' }) => (
  <div
    className={`shrink-0 overflow-hidden rounded-xl bg-[#241F1B] ring-2 ring-white/20 ${className}`}
    style={{ width: size, height: size }}
  >
    <FallbackImg
      srcs={heroSrcs(hero)}
      alt={hero}
      className="h-full w-full object-cover"
      fallback={
        <div className="flex h-full w-full items-center justify-center text-xs font-black text-white/70">
          {hero.slice(0, 3).toUpperCase()}
        </div>
      }
    />
  </div>
);

/** Animated number count-up. */
const CountUp: React.FC<{ to: number; decimals?: number; duration?: number; suffix?: string }> = ({
  to,
  decimals = 0,
  duration = 1400,
  suffix = '',
}) => {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setV(to * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, duration]);
  return (
    <>
      {v.toLocaleString('id-ID', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
      {suffix}
    </>
  );
};

const rise = (delay = 0) => ({
  initial: { opacity: 0, y: 28 },
  animate: { opacity: 1, y: 0 },
  transition: { delay, duration: 0.55, ease: [0.22, 1, 0.36, 1] as const },
});

const pop = (delay = 0) => ({
  initial: { opacity: 0, scale: 0.6 },
  animate: { opacity: 1, scale: 1 },
  transition: { delay, type: 'spring' as const, stiffness: 220, damping: 16 },
});

const Kicker: React.FC<{ children: React.ReactNode; color?: string; delay?: number }> = ({
  children,
  color = '#E8B33D',
  delay = 0.1,
}) => (
  <motion.div
    {...rise(delay)}
    className="text-[11px] font-black uppercase tracking-[0.3em]"
    style={{ color }}
  >
    {children}
  </motion.div>
);

const QuoteBubble: React.FC<{ text?: string; delay?: number; label?: string }> = ({
  text,
  delay = 1.4,
  label = 'Kata caster AI',
}) =>
  text ? (
    <motion.div
      {...rise(delay)}
      className="mt-5 w-full rounded-2xl border border-white/15 bg-black/45 p-3.5 text-left backdrop-blur-md"
    >
      <div className="mb-1 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-white/60">
        <span>🎙️</span> {label}
      </div>
      <p className="text-[13px] italic leading-snug text-white/95">“{text}”</p>
    </motion.div>
  ) : null;

// ---------------------------------------------------------------------------
// Slide model
// ---------------------------------------------------------------------------

interface SlideDef {
  key: WrappedSlideKey;
  /** CSS background (gradient) */
  bg: string;
  /** Hero whose icon is blown up and blurred behind the slide */
  bgHero?: string;
  duration?: number;
  render: () => React.ReactNode;
}

const GRADIENTS = {
  gold: 'radial-gradient(120% 80% at 50% 0%, #6b4a12 0%, #2a1d0b 45%, #0d0a07 100%)',
  ember: 'radial-gradient(120% 80% at 50% 0%, #7a2e12 0%, #2b120b 50%, #0d0807 100%)',
  violet: 'radial-gradient(120% 80% at 50% 0%, #4b2a86 0%, #1c1236 50%, #09070f 100%)',
  teal: 'radial-gradient(120% 80% at 50% 0%, #0f5a52 0%, #0b2622 50%, #060c0b 100%)',
  blue: 'radial-gradient(120% 80% at 50% 0%, #1d4f91 0%, #0d1f3a 50%, #060a12 100%)',
  pink: 'radial-gradient(120% 80% at 50% 0%, #8a1f5a 0%, #2e0d20 50%, #0d0609 100%)',
  choco: 'radial-gradient(120% 80% at 50% 0%, #5a3520 0%, #2a1910 50%, #0d0806 100%)',
  green: 'radial-gradient(120% 80% at 50% 0%, #2f6b2a 0%, #13290f 50%, #070c06 100%)',
};

/** Generic "award" slide: kicker, title, big photo, big number, quote. */
function awardSlide(opts: {
  key: WrappedSlideKey;
  award: WrappedAward;
  kicker: string;
  title: string;
  emoji: string;
  unit: string;
  decimals?: number;
  bg: string;
  accent: string;
  extra?: React.ReactNode;
  roast?: boolean;
}): SlideDef {
  const { award, accent } = opts;
  return {
    key: opts.key,
    bg: opts.bg,
    bgHero: award.hero,
    render: () => (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <Kicker color={accent}>{opts.kicker}</Kicker>
        <motion.h2 {...rise(0.25)} className="mt-2 text-[34px] font-black leading-[1.02] text-white">
          {opts.emoji} {opts.title}
        </motion.h2>
        <motion.div {...pop(0.55)} className="relative mt-6">
          <PlayerPhoto name={award.name} size={150} ring={accent} />
          {award.hero && (
            <motion.div {...pop(0.95)} className="absolute -bottom-2 -right-3">
              <HeroIcon hero={award.hero} size={52} />
            </motion.div>
          )}
          {opts.roast && (
            <motion.div
              {...pop(1.1)}
              className="absolute -left-4 -top-3 rotate-[-14deg] rounded-md bg-[#7A4B31] px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-[#F2EDE4] shadow-lg"
            >
              Roasted 🔥
            </motion.div>
          )}
        </motion.div>
        <motion.div {...rise(0.8)} className="mt-5 text-2xl font-black text-white">
          {award.name}
        </motion.div>
        {award.julukan && (
          <motion.div {...rise(0.9)} className="text-xs font-semibold italic text-white/60">
            “{award.julukan}”
          </motion.div>
        )}
        <motion.div {...rise(1.05)} className="mt-4 flex items-baseline gap-2">
          <span className="text-6xl font-black tabular-nums" style={{ color: accent }}>
            <CountUp to={award.value} decimals={opts.decimals ?? 0} />
          </span>
          <span className="text-lg font-bold text-white/85">{opts.unit}</span>
        </motion.div>
        {award.detail && (
          <motion.div {...rise(1.15)} className="text-xs font-medium text-white/60">
            {award.detail}
          </motion.div>
        )}
        {opts.extra}
        <QuoteBubble text={award.quote} />
      </div>
    ),
  };
}

function buildSeasonSlides(w: SeasonWrappedData): SlideDef[] {
  const slides: SlideDef[] = [];
  const total = Math.max(1, w.totalMatches);
  const firstHero = w.topHeroes[0]?.hero;

  slides.push({
    key: 'intro',
    bg: GRADIENTS.gold,
    bgHero: firstHero,
    duration: 5500,
    render: () => (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <Kicker>Laga Amal Pantos</Kicker>
        <motion.div {...pop(0.35)} className="mt-4 text-[78px] font-black leading-none text-[#E8B33D] drop-shadow-[0_6px_30px_rgba(232,179,61,0.45)]">
          {w.seasonLabel}
        </motion.div>
        <motion.div {...rise(0.7)} className="mt-1 text-4xl font-black uppercase tracking-tight text-white">
          Wrapped
        </motion.div>
        <motion.div {...rise(1)} className="mt-3 rounded-full border border-white/20 bg-black/30 px-3 py-1 text-xs font-semibold text-white/80">
          {w.dateStr}
        </motion.div>
        <motion.p {...rise(1.5)} className="mt-8 max-w-[260px] text-sm leading-relaxed text-white/75">
          Satu season. {w.totalMatches} match. Banyak drama. Saatnya buka kartu siapa yang gendong… dan siapa yang digendong.
        </motion.p>
      </div>
    ),
  });

  slides.push({
    key: 'numbers',
    bg: GRADIENTS.blue,
    bgHero: w.topHeroes[1]?.hero,
    render: () => (
      <div className="flex h-full flex-col justify-center px-7">
        <Kicker color="#7FB4FF">Season dalam angka</Kicker>
        <motion.div {...rise(0.3)} className="mt-3 text-[92px] font-black leading-none text-white tabular-nums">
          <CountUp to={w.totalMatches} />
        </motion.div>
        <motion.div {...rise(0.45)} className="text-xl font-bold text-white/85">
          match dimainkan
        </motion.div>
        <div className="mt-8 grid grid-cols-2 gap-3">
          {[
            { v: w.totalPlayers, l: 'pemain turun gunung' },
            { v: w.uniqueHeroes, l: 'hero berbeda dipakai' },
            { v: w.totalMvps, l: 'medali MVP dibagikan' },
            { v: w.busiestDay?.matches || 0, l: `match di hari tersibuk${w.busiestDay ? ` (${w.busiestDay.date})` : ''}` },
          ].map((s, i) => (
            <motion.div
              key={s.l}
              {...rise(0.8 + i * 0.18)}
              className="rounded-2xl border border-white/10 bg-white/5 p-3 backdrop-blur-sm"
            >
              <div className="text-3xl font-black text-[#7FB4FF] tabular-nums">
                <CountUp to={s.v} />
              </div>
              <div className="text-[11px] font-semibold leading-tight text-white/70">{s.l}</div>
            </motion.div>
          ))}
        </div>
        <motion.p {...rise(1.8)} className="mt-6 text-xs text-white/55">
          Dari {w.firstDate} sampai {w.lastDate}. Jempol aman semua?
        </motion.p>
      </div>
    ),
  });

  const kiriPct = Math.round((w.kiriWins / total) * 100);
  slides.push({
    key: 'teams',
    bg: GRADIENTS.green,
    render: () => (
      <div className="flex h-full flex-col justify-center px-7">
        <Kicker color="#9BD77E">Perang saudara</Kicker>
        <motion.h2 {...rise(0.25)} className="mt-2 text-[34px] font-black leading-tight text-white">
          {teamDisplayName('Tim Pohon')} vs {teamDisplayName('Tim Lobby')}
        </motion.h2>
        <div className="mt-10 space-y-6">
          {[
            { label: teamDisplayName('Tim Pohon'), wins: w.kiriWins, color: '#4F7942', pct: kiriPct },
            { label: teamDisplayName('Tim Lobby'), wins: w.kananWins, color: '#C97A3D', pct: 100 - kiriPct },
          ].map((t, i) => (
            <div key={t.label}>
              <motion.div {...rise(0.6 + i * 0.25)} className="mb-1.5 flex items-baseline justify-between">
                <span className="text-lg font-black text-white">{t.label}</span>
                <span className="text-3xl font-black tabular-nums" style={{ color: t.color }}>
                  <CountUp to={t.wins} /> <span className="text-sm text-white/60">menang</span>
                </span>
              </motion.div>
              <div className="h-5 w-full overflow-hidden rounded-full bg-white/10">
                <motion.div
                  className="h-full rounded-full"
                  style={{ background: t.color }}
                  initial={{ width: 0 }}
                  animate={{ width: `${t.pct}%` }}
                  transition={{ delay: 0.9 + i * 0.25, duration: 1.1, ease: 'easeOut' }}
                />
              </div>
            </div>
          ))}
        </div>
        <motion.p {...rise(1.9)} className="mt-8 text-sm leading-relaxed text-white/80">
          {Math.abs(w.kiriWins - w.kananWins) <= 3
            ? 'Selisih tipis banget. Season ini beneran adu nasib di Lord menit terakhir.'
            : `${w.kiriWins > w.kananWins ? teamDisplayName('Tim Pohon') : teamDisplayName('Tim Lobby')} lebih sering pulang bawa kemenangan. Sisi seberang, evaluasi ya.`}
        </motion.p>
      </div>
    ),
  });

  if (w.topHeroes.length > 0) {
    const maxPick = w.topHeroes[0].picks || 1;
    slides.push({
      key: 'heroes',
      bg: GRADIENTS.violet,
      bgHero: firstHero,
      duration: 8000,
      render: () => (
        <div className="flex h-full flex-col justify-center px-6">
          <Kicker color="#C4A2FF">Meta Laga Amal</Kicker>
          <motion.h2 {...rise(0.25)} className="mt-2 text-[32px] font-black leading-tight text-white">
            Hero paling laku season ini
          </motion.h2>
          <div className="mt-6 space-y-2.5">
            {w.topHeroes.map((h, i) => (
              <motion.div key={h.hero} {...rise(0.55 + i * 0.16)} className="flex items-center gap-3">
                <span className="w-5 text-right text-lg font-black text-white/50">{i + 1}</span>
                <HeroIcon hero={h.hero} size={i === 0 ? 58 : 46} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between">
                    <span className={`font-black text-white ${i === 0 ? 'text-xl' : 'text-base'}`}>{h.hero}</span>
                    <span className="text-xs font-bold text-white/70">{h.picks}x pick</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <motion.div
                      className="h-full rounded-full bg-[#C4A2FF]"
                      initial={{ width: 0 }}
                      animate={{ width: `${(h.picks / maxPick) * 100}%` }}
                      transition={{ delay: 0.8 + i * 0.16, duration: 0.9 }}
                    />
                  </div>
                  <div className="mt-0.5 text-[10px] text-white/50">
                    WR {h.winRate}% · {h.mvps} MVP
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
          {w.metaHero && (
            <motion.div {...rise(1.7)} className="mt-5 flex items-center gap-3 rounded-2xl border border-[#C4A2FF]/40 bg-black/35 p-3">
              <HeroIcon hero={w.metaHero.hero} size={44} />
              <div className="text-xs leading-snug text-white/85">
                <span className="font-black text-[#C4A2FF]">Hero paling OP: {w.metaHero.hero}</span>
                <br />
                Menang {w.metaHero.wins} dari {w.metaHero.picks} pick ({w.metaHero.winRate}%). Ban dia season depan?
              </div>
            </motion.div>
          )}
        </div>
      ),
    });
  }

  const sultanSameAsMvp = w.mvpKing && w.sultanScore && w.mvpKing.name === w.sultanScore.name;

  if (w.mvpKing) {
    slides.push(
      awardSlide({
        key: 'mvpKing',
        award: w.mvpKing,
        kicker: 'Award #1',
        title: 'Raja MVP',
        emoji: '👑',
        unit: 'MVP',
        bg: GRADIENTS.gold,
        accent: '#E8B33D',
        extra: sultanSameAsMvp ? (
          <motion.div {...rise(1.25)} className="mt-2 rounded-full bg-[#E8B33D]/15 px-3 py-1 text-[11px] font-bold text-[#E8B33D]">
            + Sultan Skor: rata-rata {w.sultanScore!.value} per match
          </motion.div>
        ) : undefined,
      })
    );
  }

  if (w.sultanScore && !sultanSameAsMvp) {
    slides.push(
      awardSlide({
        key: 'sultanScore',
        award: w.sultanScore,
        kicker: 'Award #2',
        title: 'Sultan Skor',
        emoji: '💎',
        unit: 'rata-rata',
        decimals: 2,
        bg: GRADIENTS.teal,
        accent: '#5FE0C9',
      })
    );
  }

  if (w.winRateKing) {
    slides.push(
      awardSlide({
        key: 'winRateKing',
        award: w.winRateKing,
        kicker: 'Award',
        title: 'Jimat Kemenangan',
        emoji: '🍀',
        unit: '% win rate',
        decimals: 1,
        bg: GRADIENTS.green,
        accent: '#8FE07A',
        extra: (
          <motion.div {...rise(1.25)} className="mt-1 text-[10px] text-white/45">
            min. {w.minMatchesForRates} match biar adil
          </motion.div>
        ),
      })
    );
  }

  if (w.winStreak) {
    slides.push(
      awardSlide({
        key: 'winStreak',
        award: w.winStreak,
        kicker: 'Award',
        title: 'Gak Ada Obat',
        emoji: '🔥',
        unit: 'win streak',
        bg: GRADIENTS.ember,
        accent: '#FF8A4C',
      })
    );
  }

  if (w.bestGame) {
    const g = w.bestGame;
    slides.push({
      key: 'bestGame',
      bg: GRADIENTS.pink,
      bgHero: g.hero,
      render: () => (
        <div className="flex h-full flex-col items-center justify-center px-6 text-center">
          <Kicker color="#FF7AB8">Penampilan terbaik season</Kicker>
          <motion.h2 {...rise(0.25)} className="mt-2 text-[32px] font-black leading-tight text-white">
            🎬 Savage Moment
          </motion.h2>
          <motion.div {...pop(0.55)} className="relative mt-6">
            <HeroIcon hero={g.hero} size={150} className="rounded-3xl ring-4 ring-[#FF7AB8]" />
            <motion.div {...pop(0.9)} className="absolute -bottom-4 -right-5">
              <PlayerPhoto name={g.name} size={68} ring="#FF7AB8" />
            </motion.div>
          </motion.div>
          <motion.div {...rise(1)} className="mt-6 text-[72px] font-black leading-none text-[#FF7AB8] tabular-nums">
            <CountUp to={g.score} decimals={1} />
          </motion.div>
          <motion.div {...rise(1.1)} className="text-sm font-bold text-white/85">
            skor tertinggi dalam satu match
          </motion.div>
          <motion.div {...rise(1.2)} className="mt-2 text-base font-black text-white">
            {g.name} · {g.hero}
          </motion.div>
          <motion.div {...rise(1.3)} className="text-xs text-white/55">
            Match #{g.matchNumber} · {g.date} · {g.won ? 'VICTORY' : 'DEFEAT'} · {g.medal}
          </motion.div>
          <QuoteBubble text={g.quote} delay={1.6} />
        </div>
      ),
    });
  }

  if (w.duoMaut) {
    const d = w.duoMaut;
    slides.push({
      key: 'duoMaut',
      bg: GRADIENTS.teal,
      render: () => (
        <div className="flex h-full flex-col items-center justify-center px-6 text-center">
          <Kicker color="#5FE0C9">Award</Kicker>
          <motion.h2 {...rise(0.25)} className="mt-2 text-[34px] font-black leading-tight text-white">
            🤝 Duo Maut
          </motion.h2>
          <div className="mt-8 flex items-center">
            <motion.div initial={{ x: -80, opacity: 0 }} animate={{ x: 12, opacity: 1 }} transition={{ delay: 0.5, type: 'spring', stiffness: 120 }}>
              <PlayerPhoto name={d.a} size={118} ring="#5FE0C9" />
            </motion.div>
            <motion.div initial={{ x: 80, opacity: 0 }} animate={{ x: -12, opacity: 1 }} transition={{ delay: 0.7, type: 'spring', stiffness: 120 }}>
              <PlayerPhoto name={d.b} size={118} ring="#5FE0C9" />
            </motion.div>
          </div>
          <motion.div {...rise(1)} className="mt-5 text-xl font-black text-white">
            {d.a} <span className="text-[#5FE0C9]">&</span> {d.b}
          </motion.div>
          <motion.div {...rise(1.15)} className="mt-3 text-6xl font-black text-[#5FE0C9] tabular-nums">
            <CountUp to={d.winRate} decimals={1} suffix="%" />
          </motion.div>
          <motion.div {...rise(1.25)} className="text-sm font-semibold text-white/80">
            win rate kalau satu tim — {d.wins} menang dari {d.games} match bareng
          </motion.div>
          <motion.p {...rise(1.6)} className="mt-6 max-w-[270px] text-xs text-white/60">
            Saran buat yang bikin draft: jangan pernah taruh mereka berdua di tim yang sama. Kasihan lawannya.
          </motion.p>
        </div>
      ),
    });
  }

  if (w.oneTrick) {
    slides.push(
      awardSlide({
        key: 'oneTrick',
        award: w.oneTrick,
        kicker: 'Award',
        title: 'Setia Sampai Mati',
        emoji: '💍',
        unit: `% pakai ${w.oneTrick.hero}`,
        bg: GRADIENTS.violet,
        accent: '#C4A2FF',
      })
    );
  }

  if (w.siPalingTobat) {
    slides.push(
      awardSlide({
        key: 'siPalingTobat',
        award: w.siPalingTobat,
        kicker: 'Award',
        title: 'Si Paling Tobat',
        emoji: '🙏',
        unit: 'kali',
        bg: GRADIENTS.blue,
        accent: '#7FB4FF',
      })
    );
  }

  if (w.siPalingHadir) {
    slides.push(
      awardSlide({
        key: 'siPalingHadir',
        award: w.siPalingHadir,
        kicker: 'Award',
        title: 'Si Paling Hadir',
        emoji: '📅',
        unit: 'match',
        bg: GRADIENTS.gold,
        accent: '#F3C256',
        extra: (
          <motion.div {...rise(1.25)} className="mt-1 text-[11px] text-white/55">
            Kerja? Kuliah? Tidur? Itu nomor dua.
          </motion.div>
        ),
      })
    );
  }

  const coklatSameAsLose = w.rajaCoklat && w.loseStreak && w.rajaCoklat.name === w.loseStreak.name;
  if (w.rajaCoklat) {
    slides.push(
      awardSlide({
        key: 'rajaCoklat',
        award: w.rajaCoklat,
        kicker: 'Award paling gak diinginkan',
        title: 'Raja Coklat',
        emoji: '🍫',
        unit: 'Coklat',
        bg: GRADIENTS.choco,
        accent: '#D08A5A',
        roast: true,
        extra: coklatSameAsLose ? (
          <motion.div {...rise(1.25)} className="mt-2 rounded-full bg-[#7A4B31]/50 px-3 py-1 text-[11px] font-bold text-[#F2D0B8]">
            Bonus: sempat {w.loseStreak!.value}x kalah beruntun 💀
          </motion.div>
        ) : undefined,
      })
    );
  }
  if (w.loseStreak && !coklatSameAsLose) {
    slides.push(
      awardSlide({
        key: 'loseStreak',
        award: w.loseStreak,
        kicker: 'Award paling gak diinginkan',
        title: 'Lose Streak Terpanjang',
        emoji: '💀',
        unit: 'kalah beruntun',
        bg: GRADIENTS.choco,
        accent: '#D08A5A',
        roast: true,
      })
    );
  }

  if (w.quoteOfSeason) {
    const q = w.quoteOfSeason;
    slides.push({
      key: 'quote',
      bg: GRADIENTS.ember,
      render: () => (
        <div className="flex h-full flex-col justify-center px-7">
          <Kicker color="#FF8A4C">Komentar caster AI terpedas</Kicker>
          <motion.div {...pop(0.4)} className="mt-6 text-[90px] font-black leading-[0.6] text-[#FF8A4C]">
            “
          </motion.div>
          <motion.p {...rise(0.7)} className="text-[24px] font-black leading-snug text-white">
            {q.text}
          </motion.p>
          <motion.div {...rise(1.3)} className="mt-5 text-xs font-semibold text-white/55">
            — Caster AI, match #{q.matchNumber} ({q.date})
          </motion.div>
        </div>
      ),
    });
  }

  if (w.podium.length > 0) {
    const order = [1, 0, 2].filter((i) => w.podium[i]);
    const heights = [150, 110, 85];
    const colors = ['#E8B33D', '#C0C6CF', '#C97A3D'];
    slides.push({
      key: 'podium',
      bg: GRADIENTS.gold,
      duration: 8500,
      render: () => (
        <div className="flex h-full flex-col items-center justify-center px-4 text-center">
          <Kicker>Klasemen akhir {w.seasonLabel}</Kicker>
          <motion.h2 {...rise(0.25)} className="mt-2 text-[34px] font-black leading-tight text-white">
            🏆 Top 3 Season
          </motion.h2>
          <div className="mt-8 flex w-full items-end justify-center gap-2">
            {order.map((idx, col) => {
              const p = w.podium[idx];
              const delay = 0.6 + (2 - idx) * 0.45;
              return (
                <div key={p.name} className="flex w-[31%] flex-col items-center">
                  <motion.div {...pop(delay + 0.3)}>
                    <PlayerPhoto name={p.name} size={idx === 0 ? 92 : 70} ring={colors[idx]} />
                  </motion.div>
                  <motion.div {...rise(delay + 0.45)} className="mt-2 w-full truncate text-sm font-black text-white">
                    {idx === 0 && <Crown size={14} className="-mt-1 mr-1 inline text-[#E8B33D]" />}
                    {p.name}
                  </motion.div>
                  <motion.div {...rise(delay + 0.5)} className="text-[10px] text-white/60">
                    {p.score} poin · WR {p.winRate}%
                  </motion.div>
                  <motion.div
                    className="mt-2 flex w-full items-start justify-center rounded-t-xl pt-2 text-3xl font-black text-black/70"
                    style={{ background: `linear-gradient(180deg, ${colors[idx]}, ${colors[idx]}88)` }}
                    initial={{ height: 0 }}
                    animate={{ height: heights[idx] }}
                    transition={{ delay, duration: 0.7, ease: 'easeOut' }}
                  >
                    {idx + 1}
                  </motion.div>
                  <span className="sr-only">{col}</span>
                </div>
              );
            })}
          </div>
        </div>
      ),
    });
  }

  return slides;
}

function buildPlayerSlides(p: PlayerWrappedData): SlideDef[] {
  const slides: SlideDef[] = [];
  const topHero = p.topHeroes[0]?.hero;

  slides.push({
    key: 'p-intro',
    bg: GRADIENTS.gold,
    bgHero: topHero,
    duration: 5500,
    render: () => (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <Kicker>{p.seasonLabel} Wrapped</Kicker>
        <motion.div {...pop(0.4)} className="mt-6">
          <PlayerPhoto name={p.name} size={170} />
        </motion.div>
        <motion.div {...rise(0.9)} className="mt-6 text-3xl font-black text-white">
          {p.name}
        </motion.div>
        {p.julukan && (
          <motion.div {...rise(1.05)} className="mt-1 text-sm italic text-[#E8B33D]">
            “{p.julukan}”
          </motion.div>
        )}
        <motion.p {...rise(1.5)} className="mt-8 max-w-[250px] text-sm text-white/70">
          Ini rekap season lu. Siapin mental, ada bagian yang bikin malu.
        </motion.p>
      </div>
    ),
  });

  slides.push({
    key: 'p-matches',
    bg: GRADIENTS.blue,
    render: () => (
      <div className="flex h-full flex-col justify-center px-7">
        <Kicker color="#7FB4FF">Season lu</Kicker>
        <motion.div {...rise(0.3)} className="mt-3 text-[96px] font-black leading-none text-white tabular-nums">
          <CountUp to={p.matches} />
        </motion.div>
        <motion.div {...rise(0.45)} className="text-xl font-bold text-white/85">
          match lu mainin
        </motion.div>
        <motion.p {...rise(0.8)} className="mt-3 text-sm text-white/70">
          Lebih rajin dari <span className="font-black text-[#7FB4FF]">{p.percentileMatches}%</span> warga Laga Amal lainnya.
        </motion.p>
        <div className="mt-8 grid grid-cols-3 gap-2.5">
          {[
            { v: p.wins, l: 'menang', c: '#8FE07A' },
            { v: p.losses, l: 'kalah', c: '#FF7A7A' },
            { v: p.winRate, l: 'win rate', c: '#7FB4FF', d: 1, s: '%' },
          ].map((s, i) => (
            <motion.div key={s.l} {...rise(1.1 + i * 0.15)} className="rounded-2xl border border-white/10 bg-white/5 p-3 text-center">
              <div className="text-2xl font-black tabular-nums" style={{ color: s.c }}>
                <CountUp to={s.v} decimals={s.d || 0} suffix={s.s || ''} />
              </div>
              <div className="text-[11px] font-semibold text-white/65">{s.l}</div>
            </motion.div>
          ))}
        </div>
        <motion.p {...rise(1.7)} className="mt-6 text-sm text-white/75">
          Win streak terpanjang lu: <span className="font-black text-white">{p.bestStreak}x</span> berturut-turut.
        </motion.p>
      </div>
    ),
  });

  const medalRows = [
    { k: 'MVP' as const, label: 'MVP', color: '#E8B33D', emoji: '👑' },
    { k: 'Gold' as const, label: 'Gold / Antam', color: '#D9A441', emoji: '🥇' },
    { k: 'Silver' as const, label: 'Silver', color: '#C0C6CF', emoji: '🥈' },
    { k: 'Coklat' as const, label: 'Coklat', color: '#A86B45', emoji: '🍫' },
  ];
  const maxMedal = Math.max(1, ...medalRows.map((m) => p.medals[m.k]));
  slides.push({
    key: 'p-medals',
    bg: GRADIENTS.choco,
    render: () => (
      <div className="flex h-full flex-col justify-center px-7">
        <Kicker color="#F3C256">Lemari medali</Kicker>
        <motion.h2 {...rise(0.25)} className="mt-2 text-[32px] font-black leading-tight text-white">
          Koleksi medali lu
        </motion.h2>
        <div className="mt-7 space-y-4">
          {medalRows.map((m, i) => (
            <motion.div key={m.k} {...rise(0.5 + i * 0.2)}>
              <div className="mb-1 flex items-baseline justify-between">
                <span className="text-base font-bold text-white">
                  {m.emoji} {m.label}
                </span>
                <span className="text-2xl font-black tabular-nums" style={{ color: m.color }}>
                  <CountUp to={p.medals[m.k]} />
                </span>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-white/10">
                <motion.div
                  className="h-full rounded-full"
                  style={{ background: m.color }}
                  initial={{ width: 0 }}
                  animate={{ width: `${(p.medals[m.k] / maxMedal) * 100}%` }}
                  transition={{ delay: 0.7 + i * 0.2, duration: 0.9 }}
                />
              </div>
            </motion.div>
          ))}
        </div>
        <motion.p {...rise(1.6)} className="mt-6 text-sm text-white/75">
          Total skor season: <span className="font-black text-white">{p.totalScore}</span> · rata-rata{' '}
          <span className="font-black text-white">{p.avgScore}</span> per match.
          {p.medals.Coklat === 0 ? ' Bersih dari Coklat. Respect. 🫡' : ''}
        </motion.p>
      </div>
    ),
  });

  if (p.topHeroes.length > 0) {
    slides.push({
      key: 'p-heroes',
      bg: GRADIENTS.violet,
      bgHero: topHero,
      render: () => (
        <div className="flex h-full flex-col items-center justify-center px-6 text-center">
          <Kicker color="#C4A2FF">Hero andalan</Kicker>
          <motion.div {...pop(0.4)} className="mt-6">
            <HeroIcon hero={p.topHeroes[0].hero} size={150} className="rounded-3xl ring-4 ring-[#C4A2FF]" />
          </motion.div>
          <motion.div {...rise(0.8)} className="mt-5 text-4xl font-black text-white">
            {p.topHeroes[0].hero}
          </motion.div>
          <motion.div {...rise(0.95)} className="text-sm text-white/75">
            {p.topHeroes[0].games}x dipakai · {p.topHeroes[0].wins} menang · {p.topHeroes[0].mvps} MVP
          </motion.div>
          {p.topHeroes.length > 1 && (
            <div className="mt-7 flex gap-4">
              {p.topHeroes.slice(1).map((h, i) => (
                <motion.div key={h.hero} {...rise(1.2 + i * 0.15)} className="flex flex-col items-center">
                  <HeroIcon hero={h.hero} size={60} />
                  <div className="mt-1 text-xs font-bold text-white">{h.hero}</div>
                  <div className="text-[10px] text-white/55">{h.games}x</div>
                </motion.div>
              ))}
            </div>
          )}
          <motion.p {...rise(1.6)} className="mt-6 text-xs text-white/60">
            Total {p.uniqueHeroes} hero berbeda lu coba season ini.
          </motion.p>
        </div>
      ),
    });
  }

  if (p.bestGame) {
    const g = p.bestGame;
    slides.push({
      key: 'p-bestGame',
      bg: GRADIENTS.pink,
      bgHero: g.hero,
      render: () => (
        <div className="flex h-full flex-col items-center justify-center px-6 text-center">
          <Kicker color="#FF7AB8">Match terbaik lu</Kicker>
          <motion.div {...pop(0.4)} className="mt-6">
            <HeroIcon hero={g.hero} size={120} className="rounded-3xl ring-4 ring-[#FF7AB8]" />
          </motion.div>
          <motion.div {...rise(0.8)} className="mt-5 text-[64px] font-black leading-none text-[#FF7AB8] tabular-nums">
            <CountUp to={g.score} decimals={1} />
          </motion.div>
          <motion.div {...rise(0.95)} className="text-sm font-semibold text-white/85">
            pakai {g.hero} · match #{g.matchNumber} ({g.date}) · {g.won ? 'VICTORY' : 'DEFEAT'}
          </motion.div>
          <QuoteBubble text={g.quote} delay={1.2} />
          {p.worstGame && (
            <motion.div {...rise(1.8)} className="mt-4 text-xs text-white/55">
              …dan yang mau lu lupain: skor {p.worstGame.score} pakai {p.worstGame.hero} di match #{p.worstGame.matchNumber} 🙈
            </motion.div>
          )}
        </div>
      ),
    });
  }

  if (p.bestPartner || p.nemesis || p.favoriteVictim) {
    slides.push({
      key: 'p-rivals',
      bg: GRADIENTS.teal,
      render: () => (
        <div className="flex h-full flex-col justify-center gap-4 px-6">
          <Kicker color="#5FE0C9">Kawan & lawan</Kicker>
          {p.bestPartner && (
            <motion.div {...rise(0.4)} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-black/30 p-3">
              <PlayerPhoto name={p.bestPartner.name} size={64} ring="#5FE0C9" />
              <div className="min-w-0">
                <div className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-[#5FE0C9]">
                  <Users size={12} /> Partner terbaik
                </div>
                <div className="truncate text-lg font-black text-white">{p.bestPartner.name}</div>
                <div className="text-xs text-white/70">
                  WR {p.bestPartner.winRate}% kalau satu tim ({p.bestPartner.wins}/{p.bestPartner.games})
                </div>
              </div>
            </motion.div>
          )}
          {p.nemesis && (
            <motion.div {...rise(0.8)} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-black/30 p-3">
              <PlayerPhoto name={p.nemesis.name} size={64} ring="#FF7A7A" />
              <div className="min-w-0">
                <div className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-[#FF7A7A]">
                  <Swords size={12} /> Musuh bebuyutan
                </div>
                <div className="truncate text-lg font-black text-white">{p.nemesis.name}</div>
                <div className="text-xs text-white/70">
                  Lu kalah {p.nemesis.losses} dari {p.nemesis.games} kali ketemu dia
                </div>
              </div>
            </motion.div>
          )}
          {p.favoriteVictim && (
            <motion.div {...rise(1.2)} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-black/30 p-3">
              <PlayerPhoto name={p.favoriteVictim.name} size={64} ring="#8FE07A" />
              <div className="min-w-0">
                <div className="flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-[#8FE07A]">
                  <Flame size={12} /> Langganan dibantai
                </div>
                <div className="truncate text-lg font-black text-white">{p.favoriteVictim.name}</div>
                <div className="text-xs text-white/70">
                  Lu menang {p.favoriteVictim.wins} dari {p.favoriteVictim.games} kali ketemu dia
                </div>
              </div>
            </motion.div>
          )}
        </div>
      ),
    });
  }

  if (p.quote) {
    const q = p.quote;
    slides.push({
      key: 'p-quote',
      bg: GRADIENTS.ember,
      render: () => (
        <div className="flex h-full flex-col justify-center px-7">
          <Kicker color="#FF8A4C">Caster AI pernah bilang soal lu</Kicker>
          <motion.div {...pop(0.4)} className="mt-6 text-[90px] font-black leading-[0.6] text-[#FF8A4C]">
            “
          </motion.div>
          <motion.p {...rise(0.7)} className="text-[22px] font-black leading-snug text-white">
            {q.text}
          </motion.p>
          <motion.div {...rise(1.3)} className="mt-5 text-xs font-semibold text-white/55">
            — match #{q.matchNumber} ({q.date})
          </motion.div>
        </div>
      ),
    });
  }

  slides.push({
    key: 'p-summary',
    bg: GRADIENTS.gold,
    bgHero: topHero,
    duration: 10000,
    render: () => (
      <div className="flex h-full flex-col items-center justify-center px-5">
        <motion.div
          {...pop(0.2)}
          className="w-full rounded-3xl border border-[#E8B33D]/40 bg-gradient-to-b from-[#2a1d0b]/95 to-[#0d0a07]/95 p-5 text-center shadow-2xl"
        >
          <div className="text-[10px] font-black uppercase tracking-[0.3em] text-[#E8B33D]">
            Laga Amal {p.seasonLabel} Wrapped
          </div>
          <div className="mt-4 flex justify-center">
            <PlayerPhoto name={p.name} size={96} />
          </div>
          <div className="mt-3 text-2xl font-black text-white">{p.name}</div>
          <div className="mt-1 inline-block rounded-full bg-[#E8B33D] px-3 py-0.5 text-xs font-black text-[#161311]">
            {p.persona.title}
          </div>
          <p className="mt-2 text-[12px] leading-snug text-white/70">{p.persona.description}</p>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              { v: `#${p.rank}`, l: `dari ${p.rankOf}` },
              { v: `${p.winRate}%`, l: 'win rate' },
              { v: `${p.medals.MVP}`, l: 'MVP' },
              { v: `${p.matches}`, l: 'match' },
              { v: `${p.avgScore}`, l: 'rata skor' },
              { v: `${p.medals.Coklat}`, l: 'Coklat' },
            ].map((s) => (
              <div key={s.l} className="rounded-xl bg-white/5 py-2">
                <div className="text-lg font-black text-[#E8B33D]">{s.v}</div>
                <div className="text-[10px] text-white/55">{s.l}</div>
              </div>
            ))}
          </div>
          {topHero && (
            <div className="mt-4 flex items-center justify-center gap-2">
              {p.topHeroes.map((h) => (
                <HeroIcon key={h.hero} hero={h.hero} size={36} />
              ))}
              <span className="text-[11px] text-white/60">hero andalan</span>
            </div>
          )}
        </motion.div>
      </div>
    ),
  });

  return slides;
}

// ---------------------------------------------------------------------------
// Background layer
// ---------------------------------------------------------------------------

const SlideBackground: React.FC<{ slide: SlideDef }> = ({ slide }) => {
  const custom = WRAPPED_SLIDE_BACKGROUNDS[slide.key] || WRAPPED_DEFAULT_BACKGROUND;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" style={{ background: slide.bg }}>
      {custom ? (
        <>
          <FallbackImg
            srcs={[wrappedMediaUrl(custom), custom]}
            alt=""
            className="absolute inset-0 h-full w-full scale-105 object-cover opacity-45"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/30 to-black/80" />
        </>
      ) : slide.bgHero ? (
        <motion.div
          className="absolute -inset-10"
          initial={{ scale: 1.25, opacity: 0 }}
          animate={{ scale: 1.05, opacity: 0.32 }}
          transition={{ duration: 6, ease: 'easeOut' }}
        >
          <FallbackImg srcs={heroSrcs(slide.bgHero)} alt="" className="h-full w-full object-cover blur-2xl saturate-150" />
        </motion.div>
      ) : null}
      {/* floating glows */}
      <motion.div
        className="absolute -left-16 top-1/4 h-56 w-56 rounded-full bg-white/10 blur-3xl"
        animate={{ x: [0, 40, 0], y: [0, -30, 0] }}
        transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="absolute -right-20 bottom-10 h-64 w-64 rounded-full bg-[#E8B33D]/10 blur-3xl"
        animate={{ x: [0, -30, 0], y: [0, 30, 0] }}
        transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
      />
      {/* subtle diagonal stripes, MLBB-ish HUD feel */}
      <div
        className="absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage: 'repeating-linear-gradient(135deg, #fff 0 1px, transparent 1px 14px)',
        }}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------
// Player picker (end screen)
// ---------------------------------------------------------------------------

const PlayerPicker: React.FC<{
  players: { name: string; matches: number }[];
  highlight?: string;
  onPick: (name: string) => void;
  onReplay: () => void;
  onClose: () => void;
  seasonLabel: string;
}> = ({ players, highlight, onPick, onReplay, onClose, seasonLabel }) => (
  <div className="flex h-full flex-col px-5 pb-6 pt-[72px]">
    <div className="text-center">
      <div className="text-[11px] font-black uppercase tracking-[0.3em] text-[#E8B33D]">{seasonLabel} Wrapped</div>
      <h2 className="mt-2 text-3xl font-black text-white">Sekarang giliran lu.</h2>
      <p className="mt-1 text-xs text-white/65">Pilih pemain buat liat Wrapped pribadinya.</p>
    </div>
    {highlight && players.some((p) => p.name.toLowerCase() === highlight.toLowerCase()) && (
      <button
        onClick={() => onPick(highlight)}
        className="mt-4 flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#E8B33D] py-3 text-sm font-black text-[#161311] shadow-lg active:scale-95"
      >
        <Play size={16} /> Tonton Wrapped Gue ({highlight})
      </button>
    )}
    <div className="no-scrollbar mt-4 grid flex-1 grid-cols-3 content-start gap-3 overflow-y-auto pb-2">
      {players.map((p) => (
        <button
          key={p.name}
          onClick={() => onPick(p.name)}
          className="flex cursor-pointer flex-col items-center rounded-2xl border border-white/10 bg-white/5 p-2 transition hover:bg-white/10 active:scale-95"
        >
          <PlayerPhoto name={p.name} size={54} ring="#E8B33D55" />
          <span className="mt-1.5 w-full truncate text-[11px] font-bold text-white">{p.name}</span>
          <span className="text-[10px] text-white/50">{p.matches} match</span>
        </button>
      ))}
    </div>
    <div className="mt-3 flex gap-2">
      <button
        onClick={onReplay}
        className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/25 py-2.5 text-xs font-bold text-white hover:bg-white/10"
      >
        <RotateCcw size={14} /> Putar ulang
      </button>
      <button
        onClick={onClose}
        className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/25 py-2.5 text-xs font-bold text-white hover:bg-white/10"
      >
        <X size={14} /> Tutup
      </button>
    </div>
  </div>
);

// ---------------------------------------------------------------------------
// Main player
// ---------------------------------------------------------------------------

export interface SeasonWrappedProps {
  season: LagaAmalSeasonData;
  /** Matches of THIS season only. */
  matches: Match[];
  /** Logged-in player's name, used for the "Wrapped Gue" shortcut. */
  currentPlayerName?: string;
  /** Jump straight into one player's personal Wrapped. */
  initialPlayer?: string;
  onClose: () => void;
}

type Mode = { kind: 'season' } | { kind: 'player'; name: string } | { kind: 'picker' };

export const SeasonWrapped: React.FC<SeasonWrappedProps> = ({
  season,
  matches,
  currentPlayerName,
  initialPlayer,
  onClose,
}) => {
  const seasonData = useMemo(() => buildSeasonWrapped(season, matches), [season, matches]);
  const wrappedPlayers = useMemo(() => listWrappedPlayers(matches), [matches]);
  const [mode, setMode] = useState<Mode>(initialPlayer ? { kind: 'player', name: initialPlayer } : { kind: 'season' });

  const playerData = useMemo(
    () => (mode.kind === 'player' ? buildPlayerWrapped(season, matches, mode.name) : null),
    [mode, season, matches]
  );

  const slides = useMemo<SlideDef[]>(() => {
    if (mode.kind === 'season') return buildSeasonSlides(seasonData);
    if (mode.kind === 'player' && playerData) return buildPlayerSlides(playerData);
    return [];
  }, [mode, seasonData, playerData]);

  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const progressRef = useRef(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // restart whenever the reel changes
  useEffect(() => {
    progressRef.current = 0;
    setIndex(0);
    setProgress(0);
  }, [mode]);

  const atEnd = useCallback(() => setMode({ kind: 'picker' }), []);

  const next = useCallback(() => {
    progressRef.current = 0;
    setProgress(0);
    setIndex((i) => {
      if (i + 1 >= slides.length) {
        atEnd();
        return i;
      }
      return i + 1;
    });
  }, [slides.length, atEnd]);

  const prev = useCallback(() => {
    progressRef.current = 0;
    setProgress(0);
    setIndex((i) => Math.max(0, i - 1));
  }, []);

  // progress timer
  const current = slides[index];
  const duration = current?.duration || WRAPPED_SLIDE_DURATION_MS;
  useEffect(() => {
    if (!current || paused) return;
    let raf = 0;
    let last = performance.now();
    let elapsed = progressRef.current * duration;
    const tick = (t: number) => {
      elapsed += t - last;
      last = t;
      const p = Math.min(1, elapsed / duration);
      progressRef.current = p;
      setProgress(p);
      if (p >= 1) {
        next();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [current, paused, duration, next]);

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (mode.kind === 'picker') return;
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === ' ') {
        e.preventDefault();
        setPaused((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, onClose, mode.kind]);

  // lock page scroll while open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // music
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    if (muted) a.pause();
    else a.play().catch(() => setMuted(true));
  }, [muted]);

  // tap / hold handling
  const pressRef = useRef<{ t: number; x: number; w: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    pressRef.current = { t: Date.now(), x: e.clientX - rect.left, w: rect.width };
    setPaused(true);
  };
  const onPointerUp = () => {
    const p = pressRef.current;
    pressRef.current = null;
    setPaused(false);
    if (!p) return;
    if (Date.now() - p.t < 250) {
      if (p.x < p.w * 0.3) prev();
      else next();
    }
  };

  const share = async () => {
    const lines =
      mode.kind === 'player' && playerData
        ? [
            `🎬 Laga Amal ${playerData.seasonLabel} Wrapped — ${playerData.name}`,
            `${playerData.persona.title}`,
            `${playerData.matches} match · WR ${playerData.winRate}% · ${playerData.medals.MVP} MVP · ${playerData.medals.Coklat} Coklat`,
            playerData.topHeroes[0] ? `Hero andalan: ${playerData.topHeroes[0].hero}` : '',
          ]
        : [
            `🎬 Laga Amal ${seasonData.seasonLabel} Wrapped`,
            seasonData.mvpKing ? `👑 Raja MVP: ${seasonData.mvpKing.name} (${seasonData.mvpKing.value} MVP)` : '',
            seasonData.winRateKing ? `🍀 Jimat Kemenangan: ${seasonData.winRateKing.name} (${seasonData.winRateKing.value}%)` : '',
            seasonData.rajaCoklat ? `🍫 Raja Coklat: ${seasonData.rajaCoklat.name} (${seasonData.rajaCoklat.value})` : '',
            seasonData.topHeroes[0] ? `🔥 Hero terlaris: ${seasonData.topHeroes[0].hero}` : '',
          ];
    const text = lines.filter(Boolean).join('\n');
    try {
      if (navigator.share) await navigator.share({ text, url: window.location.href });
      else {
        await navigator.clipboard.writeText(`${text}\n${window.location.href}`);
        alert('Ringkasan Wrapped disalin ke clipboard!');
      }
    } catch {
      /* user cancelled */
    }
  };

  const seasonHasData = matches.length > 0;

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/90 backdrop-blur-sm">
      {WRAPPED_MUSIC_URL && <audio ref={audioRef} src={WRAPPED_MUSIC_URL} loop preload="auto" />}

      {/* desktop arrows */}
      {mode.kind !== 'picker' && (
        <>
          <button
            onClick={prev}
            className="absolute left-[calc(50%-260px)] top-1/2 hidden -translate-y-1/2 cursor-pointer rounded-full bg-white/10 p-2 text-white hover:bg-white/20 md:block"
            aria-label="Sebelumnya"
          >
            <ChevronLeft size={22} />
          </button>
          <button
            onClick={next}
            className="absolute right-[calc(50%-260px)] top-1/2 hidden -translate-y-1/2 cursor-pointer rounded-full bg-white/10 p-2 text-white hover:bg-white/20 md:block"
            aria-label="Berikutnya"
          >
            <ChevronRight size={22} />
          </button>
        </>
      )}

      <div
        className="relative h-[100dvh] w-full select-none overflow-hidden bg-[#0d0a07] md:h-[min(92dvh,820px)] md:w-auto md:rounded-3xl md:shadow-2xl"
        style={{ aspectRatio: '9 / 16' }}
      >
        {!seasonHasData ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
            <div className="text-5xl">📭</div>
            <p className="text-sm text-white/75">Belum ada match tercatat di {season.title}, jadi belum ada yang bisa di-wrap.</p>
            <button onClick={onClose} className="cursor-pointer rounded-full bg-[#E8B33D] px-5 py-2 text-sm font-black text-[#161311]">
              Tutup
            </button>
          </div>
        ) : mode.kind === 'picker' ? (
          <>
            <SlideBackground slide={{ key: 'outro', bg: GRADIENTS.gold, bgHero: seasonData.topHeroes[0]?.hero, render: () => null }} />
            <div className="relative h-full">
              <PlayerPicker
                players={wrappedPlayers}
                highlight={currentPlayerName}
                seasonLabel={seasonData.seasonLabel}
                onPick={(name) => setMode({ kind: 'player', name })}
                onReplay={() => setMode({ kind: 'season' })}
                onClose={onClose}
              />
            </div>
          </>
        ) : current ? (
          <>
            <AnimatePresence mode="wait">
              <motion.div
                key={`${mode.kind}-${index}`}
                className="absolute inset-0"
                initial={{ opacity: 0, scale: 1.04 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.35 }}
              >
                <SlideBackground slide={current} />
                <div className="relative h-full pb-6 pt-12">{current.render()}</div>
              </motion.div>
            </AnimatePresence>

            {/* tap zones */}
            <div
              className="absolute inset-0 z-10"
              onPointerDown={onPointerDown}
              onPointerUp={onPointerUp}
              onPointerLeave={() => {
                if (pressRef.current) {
                  pressRef.current = null;
                  setPaused(false);
                }
              }}
            />
          </>
        ) : (
          <div className="flex h-full items-center justify-center p-8 text-center text-sm text-white/70">
            Data pemain ini tidak ditemukan di season ini.
          </div>
        )}

        {/* top HUD */}
        <div className="absolute inset-x-0 top-0 z-20 px-3 pt-3">
          {mode.kind !== 'picker' && slides.length > 0 && (
            <div className="flex gap-1">
              {slides.map((s, i) => (
                <div key={s.key + i} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/25">
                  <div
                    className="h-full bg-white"
                    style={{ width: `${i < index ? 100 : i === index ? progress * 100 : 0}%` }}
                  />
                </div>
              ))}
            </div>
          )}
          <div className="mt-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#E8B33D] text-[11px] font-black text-[#161311]">
                {seasonData.seasonNumber || 'S'}
              </div>
              <div className="leading-tight">
                <div className="text-[12px] font-black text-white">
                  {mode.kind === 'player' ? `Wrapped ${mode.name}` : `Laga Amal ${seasonData.seasonLabel} Wrapped`}
                </div>
                <div className="text-[10px] text-white/60">{seasonData.dateStr}</div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {mode.kind !== 'picker' && (
                <button
                  onClick={() => setPaused((v) => !v)}
                  className="cursor-pointer rounded-full p-1.5 text-white/85 hover:bg-white/15"
                  aria-label={paused ? 'Lanjut' : 'Jeda'}
                >
                  {paused ? <Play size={17} /> : <Pause size={17} />}
                </button>
              )}
              {WRAPPED_MUSIC_URL && (
                <button
                  onClick={() => setMuted((m) => !m)}
                  className="cursor-pointer rounded-full p-1.5 text-white/85 hover:bg-white/15"
                  aria-label={muted ? 'Nyalakan musik' : 'Matikan musik'}
                >
                  {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
                </button>
              )}
              <button onClick={share} className="cursor-pointer rounded-full p-1.5 text-white/85 hover:bg-white/15" aria-label="Bagikan">
                <Share2 size={17} />
              </button>
              <button onClick={onClose} className="cursor-pointer rounded-full p-1.5 text-white/85 hover:bg-white/15" aria-label="Tutup">
                <X size={19} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SeasonWrapped;
