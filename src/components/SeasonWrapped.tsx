import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  BadgeCheck,
  Clapperboard,
  Download,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Share2,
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
  SPICE,
  WrappedAward,
  WrappedQuote,
} from '../utils/seasonWrapped';
import { getPlayerAvatarUrl } from '../constants/playerAvatars';
import { getHeroIconUrl, getRawHeroIconUrl } from '../constants/mlbbHeroIcons';
import {
  WRAPPED_DEFAULT_BACKGROUND,
  WRAPPED_MUSIC_TRACKS,
  WrappedTrack,
  WRAPPED_SLIDE_BACKGROUNDS,
  WRAPPED_SLIDE_DURATION_MS,
  WrappedSlideKey,
  wrappedMediaUrl,
  wrappedPlayerPhoto,
} from '../constants/wrappedAssets';
import { teamDisplayName } from '../utils/teamLabels';
import { sfx, SfxName, setSfxEnabled, sfxEnabled } from '../utils/wrappedSfx';
import { wrappedBeat } from '../utils/wrappedBeat';
import { loadYoutubeApi, parseYoutubeLinks, YTPlayer, YT_STATE } from '../utils/wrappedYoutube';
import { recordSlides, slideAnimationEnd, snapshotLayers, snapshotSlide, VideoResult, videoSupported, waitForImages } from '../utils/wrappedVideo';
import { getWrappedSongUrl } from '../services/firestoreSync';
import type { WrappedMedia, WrappedSong } from '../services/firestoreSync';

// ---------------------------------------------------------------------------
// Design tokens — loud, neo-brutal, sticker-y
// ---------------------------------------------------------------------------

const C = {
  lime: '#C8FF2E',
  pink: '#FF4FA3',
  blue: '#2F5BFF',
  orange: '#FF6A1F',
  purple: '#7C4DFF',
  black: '#0E0E10',
  cream: '#FFF1D6',
  red: '#FF3B3B',
  teal: '#00D1B2',
  yellow: '#FFD23F',
  choco: '#6B3A1E',
};

const DISPLAY = { fontFamily: "'Archivo Black', 'Arial Black', system-ui, sans-serif" };
const BODY = { fontFamily: "'Space Grotesk', system-ui, sans-serif" };
const HARD = (n = 5, color = '#000') => `${n}px ${n}px 0 ${color}`;

// ---------------------------------------------------------------------------
// Media helpers
// ---------------------------------------------------------------------------

/** Admin-set images (Firestore) — override the constants in wrappedAssets.ts. */
const MediaCtx = createContext<WrappedMedia>({ backgrounds: {}, playerPhotos: {} });
/** true while slides are rendered off-screen for the share video. */
const ExportCtx = createContext(false);

const proxied = (src: string) =>
  /^https?:\/\//i.test(src) && !src.startsWith(window.location.origin) ? `/api/proxy-image?url=${encodeURIComponent(src)}` : src;

const FallbackImg: React.FC<{
  srcs: (string | undefined)[];
  alt: string;
  className?: string;
  fallback?: React.ReactNode;
}> = ({ srcs, alt, className, fallback = null }) => {
  const exporting = useContext(ExportCtx);
  // in the video every picture must be same-origin, so remote ones go through the image proxy
  const list = useMemo(() => {
    const clean = srcs.filter((s): s is string => Boolean(s));
    return exporting ? Array.from(new Set(clean.map(proxied))) : clean;
  }, [srcs.join('|'), exporting]);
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

function playerSrcs(name: string | undefined, media: WrappedMedia): string[] {
  if (!name) return [];
  const special = media.playerPhotos[name.trim().toLowerCase()] || wrappedPlayerPhoto(name);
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

/** Chunky framed photo with a hard shadow. */
const Photo: React.FC<{
  name: string;
  size?: number;
  rotate?: number;
  round?: boolean;
  bg?: string;
  className?: string;
}> = ({ name, size = 150, rotate = 0, round = false, bg = C.yellow, className = '' }) => {
  const media = useContext(MediaCtx);
  return (
  <div
    className={`relative shrink-0 overflow-hidden border-[3px] border-black ${round ? 'rounded-full' : 'rounded-[26px]'} ${className}`}
    style={{ width: size, height: size, rotate: `${rotate}deg`, boxShadow: HARD(Math.max(3, size / 28)), background: bg }}
  >
    <FallbackImg
      srcs={playerSrcs(name, media)}
      alt={name}
      className="h-full w-full object-cover"
      fallback={
        <div className="flex h-full w-full items-center justify-center text-black" style={{ ...DISPLAY, fontSize: size * 0.34 }}>
          {initialsOf(name)}
        </div>
      }
    />
  </div>
  );
};

const HeroTile: React.FC<{ hero: string; size?: number; rotate?: number; className?: string }> = ({
  hero,
  size = 56,
  rotate = 0,
  className = '',
}) => (
  <div
    className={`shrink-0 overflow-hidden rounded-2xl border-[3px] border-black bg-white ${className}`}
    style={{ width: size, height: size, rotate: `${rotate}deg`, boxShadow: HARD(3) }}
  >
    <FallbackImg
      srcs={heroSrcs(hero)}
      alt={hero}
      className="h-full w-full object-cover"
      fallback={<div className="flex h-full w-full items-center justify-center text-[10px] font-black">{hero.slice(0, 3).toUpperCase()}</div>}
    />
  </div>
);

// ---------------------------------------------------------------------------
// Motion helpers & decorations
// ---------------------------------------------------------------------------

// `data-wa` = how the share video should replay this element's entrance (see wrappedVideo.ts)
const rise = (delay = 0) => ({
  'data-wa': `rise:${delay}`,
  initial: { opacity: 0, y: 30 },
  animate: { opacity: 1, y: 0 },
  transition: { delay, duration: 0.5, ease: [0.22, 1, 0.36, 1] as const },
});

const slam = (delay = 0, rotate = 0) => ({
  'data-wa': `slam:${delay}`,
  initial: { opacity: 0, scale: 2.4, rotate: rotate - 12 },
  animate: { opacity: 1, scale: 1, rotate },
  transition: { delay, type: 'spring' as const, stiffness: 320, damping: 17 },
});

const pop = (delay = 0) => ({
  'data-wa': `pop:${delay}`,
  initial: { opacity: 0, scale: 0.4 },
  animate: { opacity: 1, scale: 1 },
  transition: { delay, type: 'spring' as const, stiffness: 260, damping: 14 },
});

const CountUp: React.FC<{ to: number; decimals?: number; duration?: number; suffix?: string; delay?: number }> = ({
  to,
  decimals = 0,
  duration = 1300,
  suffix = '',
  delay = 0,
}) => {
  const exporting = useContext(ExportCtx);
  const [v, setV] = useState(exporting ? to : 0);
  useEffect(() => {
    if (exporting) return; // the video replays the count from data-count
    let raf = 0;
    let start = 0;
    const tick = (t: number) => {
      if (!start) start = t + delay * 1000;
      const p = Math.max(0, Math.min(1, (t - start) / duration));
      setV(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, duration, delay, exporting]);
  const text = v.toLocaleString('id-ID', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix;
  if (exporting) return <span data-count={JSON.stringify({ to, decimals, suffix, delay, duration: duration / 1000 })}>{text}</span>;
  return <>{text}</>;
};

const Sticker: React.FC<{
  children: React.ReactNode;
  bg?: string;
  color?: string;
  rotate?: number;
  delay?: number;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}> = ({ children, bg = C.yellow, color = '#000', rotate = -4, delay = 0.2, className = '', size = 'md' }) => (
  <motion.div
    {...slam(delay, rotate)}
    className={`inline-block w-fit whitespace-nowrap rounded-xl border-[3px] border-black ${
      size === 'sm' ? 'px-2 py-0.5 text-[11px]' : size === 'lg' ? 'px-4 py-1.5 text-lg' : 'px-3 py-1 text-sm'
    } ${className}`}
    style={{ ...DISPLAY, background: bg, color, boxShadow: HARD(3) }}
  >
    {children}
  </motion.div>
);

/** Tilted ticker tape with endless scrolling text. */
const Marquee: React.FC<{ text: string; bg?: string; color?: string; rotate?: number; className?: string; reverse?: boolean }> = ({
  text,
  bg = '#000',
  color = C.lime,
  rotate = -6,
  className = '',
  reverse = false,
}) => {
  const chunk = `${text} ✦ `.repeat(6);
  return (
    <div
      className={`pointer-events-none absolute left-[-10%] w-[120%] overflow-hidden border-y-[3px] border-black py-1.5 ${className}`}
      style={{ background: bg, rotate: `${rotate}deg` }}
    >
      <motion.div
        className="flex whitespace-nowrap text-[15px] uppercase"
        style={{ ...DISPLAY, color }}
        animate={{ x: reverse ? ['-50%', '0%'] : ['0%', '-50%'] }}
        transition={{ duration: 14, repeat: Infinity, ease: 'linear' }}
      >
        <span>{chunk}</span>
        <span>{chunk}</span>
      </motion.div>
    </div>
  );
};

/** Emoji confetti exploding from the middle. */
const EmojiBurst: React.FC<{ emojis: string[]; delay?: number; count?: number; originY?: string }> = ({
  emojis,
  delay = 0.6,
  count = 16,
  originY = '45%',
}) => {
  const parts = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.3;
        const dist = 120 + ((i * 37) % 110);
        return {
          e: emojis[i % emojis.length],
          x: Math.cos(angle) * dist,
          y: Math.sin(angle) * dist - 40,
          r: ((i * 53) % 120) - 60,
          s: 0.9 + ((i * 17) % 10) / 10,
        };
      }),
    [emojis.join(''), count]
  );
  return (
    <div className="pointer-events-none absolute inset-x-0 z-30" style={{ top: originY }}>
      {parts.map((p, i) => (
        <motion.span
          key={i}
          className="absolute left-1/2 text-3xl"
          initial={{ x: 0, y: 0, opacity: 0, scale: 0.2, rotate: 0 }}
          animate={{ x: p.x, y: [0, p.y, p.y + 160], opacity: [0, 1, 1, 0], scale: p.s, rotate: p.r }}
          transition={{ delay: delay + (i % 4) * 0.03, duration: 1.8, ease: 'easeOut' }}
        >
          {p.e}
        </motion.span>
      ))}
    </div>
  );
};

/** Big display headline with optional outline style. */
const Headline: React.FC<{ children: React.ReactNode; delay?: number; color?: string; size?: number; className?: string; outline?: boolean }> = ({
  children,
  delay = 0.2,
  color = '#000',
  size = 40,
  className = '',
  outline = false,
}) => (
  <motion.h2
    {...rise(delay)}
    className={`uppercase leading-[0.92] ${className}`}
    style={{
      ...DISPLAY,
      fontSize: size,
      color: outline ? 'transparent' : color,
      WebkitTextStroke: outline ? `2px ${color}` : undefined,
    }}
  >
    {children}
  </motion.h2>
);

// ---------------------------------------------------------------------------
// Caster quote presentation
// ---------------------------------------------------------------------------

const SPICE_RE = new RegExp(
  `(?<![\\p{L}])(${[...SPICE.filter(([, h]) => h >= 2).map(([w]) => w), 'gak ada obat', 'ATM berjalan', 'level kronis', 'coklat']
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')})(?![\\p{L}])`,
  'giu'
);

/** Text with the spicy words highlighted like a marker. */
const SpicyText: React.FC<{ text: string; mark?: string; stagger?: number; delay?: number }> = ({
  text,
  mark = C.lime,
  stagger = 0.035,
  delay = 0,
}) => {
  const parts = text.split(SPICE_RE);
  let wordIdx = 0;
  return (
    <>
      {parts.map((part, i) => {
        if (!part) return null;
        const isSpicy = i % 2 === 1;
        if (isSpicy) {
          const d = delay + wordIdx++ * stagger;
          return (
            <motion.span
              key={i}
              initial={{ opacity: 0, scale: 1.6, rotate: -4 }}
              animate={{ opacity: 1, scale: 1, rotate: -1.5 }}
              transition={{ delay: d, type: 'spring', stiffness: 300, damping: 14 }}
              className="inline-block rounded-[5px] px-1 text-black"
              style={{ background: mark }}
            >
              {part}
            </motion.span>
          );
        }
        const words = part.split(/(\s+)/);
        return words.map((w, j) => {
          if (/^\s+$/.test(w)) return w;
          const d = delay + wordIdx++ * stagger;
          return (
            <motion.span
              key={`${i}-${j}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: d, duration: 0.2 }}
              className={isSpicy ? 'rounded-[4px] px-1 text-black' : ''}
              style={isSpicy ? { background: mark, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' } : undefined}
            >
              {w}
            </motion.span>
          );
        });
      })}
    </>
  );
};

const Chili: React.FC<{ heat: number }> = ({ heat }) => (
  <span className="tracking-tight">
    {'🌶️'.repeat(Math.max(1, Math.min(5, heat)))}
    <span className="opacity-25">{'🌶️'.repeat(5 - Math.max(1, Math.min(5, heat)))}</span>
  </span>
);

/** Tweet-style card from "Caster AI". */
const CasterCard: React.FC<{ q?: WrappedQuote; delay?: number; dark?: boolean; big?: boolean; label?: string }> = ({
  q,
  delay = 1.3,
  dark = false,
  big = false,
  label,
}) => {
  if (!q) return null;
  const twistLabel = label || (q.twist ? 'PLOT TWIST 💀 caster pernah bilang:' : undefined);
  return (
    <motion.div
      {...rise(delay)}
      className={`relative w-full rounded-2xl border-[3px] border-black p-3 text-left ${dark ? 'bg-[#16161a] text-white' : 'bg-white text-black'}`}
      style={{ boxShadow: HARD(5), ...BODY }}
    >
      {twistLabel && (
        <div
          className="absolute -top-3.5 left-3 rotate-[-3deg] rounded-md border-2 border-black px-2 py-0.5 text-[10px] text-black"
          style={{ ...DISPLAY, background: q.twist ? C.red : C.yellow, color: q.twist ? '#fff' : '#000' }}
        >
          {twistLabel}
        </div>
      )}
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-black text-base" style={{ background: C.lime }}>
          🎙️
        </div>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex items-center gap-1 text-[13px] font-bold">
            Caster AI <BadgeCheck size={14} className="fill-[#2F5BFF] text-white" />
          </div>
          <div className={`text-[10px] ${dark ? 'text-white/50' : 'text-black/50'}`}>
            @casterlagaamal · match #{q.matchNumber}
          </div>
        </div>
        <div className="text-[11px]">
          <Chili heat={q.heat} />
        </div>
      </div>
      <p className={`mt-2 font-bold leading-snug ${big ? 'text-[20px]' : 'text-[14px]'}`}>
        <SpicyText text={q.text} delay={delay + 0.25} stagger={big ? 0.06 : 0.025} mark={dark ? C.pink : C.lime} />
      </p>
    </motion.div>
  );
};

// ---------------------------------------------------------------------------
// Slide model
// ---------------------------------------------------------------------------

interface SlideCtx {
  answered: boolean;
  onAnswer: (correct: boolean) => void;
  /** rendering for the share video: quizzes show their answer */
  exporting?: boolean;
}

interface SlideDef {
  key: WrappedSlideKey;
  bg: string;
  /** dark text on light backgrounds (affects HUD colour) */
  light?: boolean;
  bgHero?: string;
  pattern?: 'dots' | 'grid' | 'stripes' | 'none';
  duration?: number;
  interactive?: boolean;
  sound?: { name: SfxName; at: number }[];
  render: (ctx: SlideCtx) => React.ReactNode;
}

const centerCol = 'flex h-full flex-col items-center justify-center px-6 text-center';

function awardSlide(o: {
  key: SlideDef['key'];
  award: WrappedAward;
  kicker: string;
  title: string;
  tagline: string;
  unit: string;
  decimals?: number;
  bg: string;
  light?: boolean;
  accent: string;
  emojis: string[];
  extra?: React.ReactNode;
  stamp?: string;
}): SlideDef {
  const a = o.award;
  const ink = o.light ? '#000' : '#fff';
  return {
    key: o.key,
    bg: o.bg,
    light: o.light,
    bgHero: a.hero,
    pattern: 'dots',
    duration: 8000,
    sound: [{ name: 'boom', at: 550 }],
    render: () => (
      <div className="relative flex h-full flex-col items-center px-5 pt-3 text-center">
        <Sticker bg="#000" color={o.accent} rotate={-3} delay={0.1} size="sm">
          {o.kicker}
        </Sticker>
        <Headline delay={0.2} color={ink} size={38} className="mt-3">
          {o.title}
        </Headline>
        <div className="relative mt-4">
          <motion.div {...slam(0.5, -4)}>
            <Photo name={a.name} size={148} rotate={0} bg={o.accent} />
          </motion.div>
          {a.hero && (
            <motion.div {...pop(0.9)} className="absolute -bottom-3 -right-6">
              <HeroTile hero={a.hero} size={54} rotate={8} />
            </motion.div>
          )}
          <div className="absolute -left-10 -top-3">
            <Sticker bg={o.accent} rotate={-12} delay={1.05} size="sm">
              {o.stamp || o.tagline}
            </Sticker>
          </div>
        </div>
        <motion.div {...rise(0.85)} className="mt-5 max-w-full truncate text-[22px] uppercase" style={{ ...DISPLAY, color: ink }}>
          {a.name}
        </motion.div>
        {a.julukan && (
          <motion.div {...rise(0.95)} className="text-[11px] font-bold italic" style={{ ...BODY, color: o.light ? '#0009' : '#fffa' }}>
            a.k.a “{a.julukan}”
          </motion.div>
        )}
        <motion.div {...rise(1.05)} className="mt-2 flex items-baseline gap-2">
          <span className="text-[56px] leading-none tabular-nums" style={{ ...DISPLAY, color: ink, WebkitTextStroke: o.light ? undefined : '0px' }}>
            <CountUp to={a.value} decimals={o.decimals ?? 0} delay={0.9} />
          </span>
          <span className="text-sm font-bold uppercase" style={{ ...BODY, color: ink }}>
            {o.unit}
          </span>
        </motion.div>
        {a.detail && (
          <motion.div {...rise(1.15)} className="text-[11px] font-semibold" style={{ ...BODY, color: o.light ? '#0009' : '#fffb' }}>
            {a.detail}
          </motion.div>
        )}
        {o.extra}
        <div className="mt-auto w-full pb-2 pt-4">
          {a.quote ? (
            <CasterCard q={a.quote} delay={1.5} />
          ) : (
            <motion.div {...rise(1.4)} className="text-sm font-bold" style={{ ...BODY, color: ink }}>
              {o.tagline}
            </motion.div>
          )}
        </div>
        <EmojiBurst emojis={o.emojis} delay={0.65} originY="28%" />
      </div>
    ),
  };
}

/** "Tebak dulu" poll, Instagram-story style. */
const QuizSlide: React.FC<{
  ctx: SlideCtx;
  question: string;
  options: string[];
  answer: string;
  rightLine: string;
  wrongLine: string;
}> = ({ ctx, question, options, answer, rightLine, wrongLine }) => {
  const [picked, setPicked] = useState<string | null>(ctx.exporting ? answer : null);
  const correct = picked !== null && picked === answer;
  return (
    <div className="relative z-20 flex h-full flex-col justify-center px-6">
      <Sticker bg="#000" color={C.lime} rotate={-3} delay={0.1} size="sm">
        TEBAK DULU 🤔
      </Sticker>
      <Headline delay={0.2} size={36} className="mt-3">
        {question}
      </Headline>
      <div className="mt-6 space-y-3">
        {options.map((name, i) => {
          const isAnswer = name === answer;
          const isPicked = name === picked;
          const bg = picked === null ? '#fff' : isAnswer ? C.lime : isPicked ? C.red : '#ffffffaa';
          return (
            <motion.button
              key={name}
              {...rise(0.45 + i * 0.12)}
              whileTap={{ scale: 0.95 }}
              disabled={picked !== null}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                if (picked) return;
                setPicked(name);
                ctx.onAnswer(name === answer);
              }}
              className="flex w-full cursor-pointer items-center gap-3 rounded-2xl border-[3px] border-black p-2 text-left"
              style={{ background: bg, boxShadow: HARD(4), color: picked !== null && isPicked && !isAnswer ? '#fff' : '#000' }}
            >
              <Photo name={name} size={46} round />
              <span className="flex-1 truncate text-[17px] uppercase" style={DISPLAY}>
                {name}
              </span>
              {picked !== null && isAnswer && <span className="text-2xl">✅</span>}
              {picked !== null && isPicked && !isAnswer && <span className="text-2xl">❌</span>}
            </motion.button>
          );
        })}
      </div>
      <div className="mt-5 h-14 text-center">
        {picked === null ? (
          <motion.p {...rise(1)} className="text-sm font-bold text-black/60" style={BODY}>
            tap salah satu, jangan kelamaan mikir 👀
          </motion.p>
        ) : (
          <Sticker bg={correct ? C.lime : C.red} color={correct ? '#000' : '#fff'} rotate={correct ? 2 : -2} delay={0} size="lg">
            {correct ? rightLine : wrongLine}
          </Sticker>
        )}
      </div>
      {picked !== null && <EmojiBurst emojis={correct ? ['🎉', '✅', '🔥', '💯'] : ['💀', '😭', '🤡', '❌']} delay={0} originY="40%" />}
    </div>
  );
};

// Reactions for the fake group chat
const REACTIONS = ['💀💀💀', 'WKWKWKWK', 'ga ngotak 😭', 'NAH INI 🔥', 'tolong ini gue 🙏', 'jir 😭', 'real bgt', 'caster ga ada akhlak', 'anjay', 'skill issue fr'];

// ---------------------------------------------------------------------------
// Season slides
// ---------------------------------------------------------------------------

function buildSeasonSlides(w: SeasonWrappedData): SlideDef[] {
  const S: SlideDef[] = [];
  const total = Math.max(1, w.totalMatches);
  const hero1 = w.topHeroes[0];

  // 1. Intro
  S.push({
    key: 'intro',
    bg: C.lime,
    light: true,
    pattern: 'grid',
    duration: 6000,
    sound: [{ name: 'boom', at: 300 }],
    render: () => (
      <div className="relative h-full overflow-hidden">
        <Marquee text={`LAGA AMAL WRAPPED ${w.seasonLabel} · NO CAP · RESMI DI-ROASTING`} rotate={-8} className="top-[12%]" />
        <Marquee text="GENDONG ATAU DIGENDONG? · AURA CHECK · SKILL ISSUE" rotate={6} bg={C.pink} color="#000" className="bottom-[13%]" reverse />
        <div className={centerCol}>
          <Sticker bg="#fff" rotate={-5} delay={0.3}>
            POV: season udah tamat 😭
          </Sticker>
          <motion.div {...slam(0.5)} className="mt-3 text-[120px] leading-none text-black" style={{ ...DISPLAY, textShadow: HARD(6, C.pink) }}>
            {w.seasonLabel}
          </motion.div>
          <motion.div {...slam(0.8, -3)} className="-mt-1 rounded-xl border-[3px] border-black bg-black px-4 py-1 text-4xl text-[#C8FF2E]" style={DISPLAY}>
            WRAPPED
          </motion.div>
          <motion.p {...rise(1.3)} className="mt-6 max-w-[260px] text-[15px] font-bold text-black" style={BODY}>
            {w.totalMatches} match. {w.totalPlayers} warga. Drama gak keitung. Siap dijudge? ✔️ ya ✔️ ya banget
          </motion.p>
          <motion.div {...rise(1.6)} className="mt-2 text-[11px] font-bold text-black/60" style={BODY}>
            {w.dateStr}
          </motion.div>
        </div>
        <EmojiBurst emojis={['🔥', '💀', '👑', '🍫', '✨']} delay={0.8} />
      </div>
    ),
  });

  // 2. Numbers
  S.push({
    key: 'numbers',
    bg: C.blue,
    pattern: 'dots',
    render: () => (
      <div className="flex h-full flex-col justify-center px-6">
        <Sticker bg={C.lime} rotate={-3} delay={0.1} size="sm">
          SEASON DALAM ANGKA
        </Sticker>
        <motion.div {...slam(0.3)} className="mt-2 text-[120px] leading-none text-white" style={{ ...DISPLAY, textShadow: HARD(6) }}>
          <CountUp to={w.totalMatches} delay={0.3} />
        </motion.div>
        <Headline delay={0.5} color="#fff" size={30}>
          match dimainkan
        </Headline>
        <motion.p {...rise(0.8)} className="mt-2 text-sm font-bold text-white/80" style={BODY}>
          rumput di luar sana: “kalian kapan main ke sini?” 🌱
        </motion.p>
        <div className="mt-7 grid grid-cols-2 gap-3">
          {[
            { v: w.totalPlayers, l: 'warga turun gunung', bg: C.yellow, r: -3 },
            { v: w.uniqueHeroes, l: 'hero beda dicobain', bg: C.pink, r: 2 },
            { v: w.totalMvps, l: 'MVP dibagi-bagi', bg: C.lime, r: 3 },
            { v: w.busiestDay?.matches || 0, l: `match di hari ter-ngegas${w.busiestDay ? ` (${w.busiestDay.date})` : ''}`, bg: C.cream, r: -2 },
          ].map((s, i) => (
            <motion.div
              key={s.l}
              {...slam(1 + i * 0.15, s.r)}
              className="rounded-2xl border-[3px] border-black p-3 text-black"
              style={{ background: s.bg, boxShadow: HARD(4) }}
            >
              <div className="text-[34px] leading-none" style={DISPLAY}>
                <CountUp to={s.v} delay={1 + i * 0.15} />
              </div>
              <div className="mt-1 text-[11px] font-bold leading-tight" style={BODY}>
                {s.l}
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    ),
  });

  // 3. Teams VS
  const kiriPct = Math.round((w.kiriWins / total) * 100);
  const leader = w.kiriWins >= w.kananWins ? teamDisplayName('Tim Pohon') : teamDisplayName('Tim Lobby');
  S.push({
    key: 'teams',
    bg: C.black,
    pattern: 'none',
    sound: [{ name: 'whoosh', at: 300 }, { name: 'boom', at: 900 }],
    render: () => (
      <div className="relative h-full overflow-hidden">
        <motion.div
          className="absolute inset-0"
          style={{ background: '#2E9E4F', clipPath: 'polygon(0 0, 100% 0, 100% 38%, 0 62%)' }}
          initial={{ x: '-100%' }}
          animate={{ x: 0 }}
          transition={{ delay: 0.2, duration: 0.5, ease: 'easeOut' }}
        />
        <motion.div
          className="absolute inset-0"
          style={{ background: C.orange, clipPath: 'polygon(0 66%, 100% 42%, 100% 100%, 0 100%)' }}
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          transition={{ delay: 0.35, duration: 0.5, ease: 'easeOut' }}
        />
        <div className="absolute left-6 top-[13%] text-left">
          <Headline delay={0.6} color="#fff" size={34}>
            {teamDisplayName('Tim Pohon')}
          </Headline>
          <motion.div {...slam(0.8)} className="text-[78px] leading-none text-white" style={{ ...DISPLAY, textShadow: HARD(5) }}>
            <CountUp to={w.kiriWins} delay={0.8} />
          </motion.div>
          <div className="text-xs font-bold text-white/85" style={BODY}>
            menang ({kiriPct}%)
          </div>
        </div>
        <div className="absolute bottom-[12%] right-6 text-right">
          <Headline delay={0.7} color="#000" size={34}>
            {teamDisplayName('Tim Lobby')}
          </Headline>
          <motion.div {...slam(0.9)} className="text-[78px] leading-none text-black" style={{ ...DISPLAY, textShadow: HARD(5, '#fff') }}>
            <CountUp to={w.kananWins} delay={0.9} />
          </motion.div>
          <div className="text-xs font-bold text-black/80" style={BODY}>
            menang ({100 - kiriPct}%)
          </div>
        </div>
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <Sticker bg={C.yellow} rotate={-10} delay={1} size="lg">
            VS ⚔️
          </Sticker>
        </div>
        <motion.div {...rise(1.5)} className="absolute inset-x-6 top-[50%] mt-10 text-center text-[13px] font-bold text-white" style={BODY}>
          {Math.abs(w.kiriWins - w.kananWins) <= 3
            ? 'beda tipis. ini mah adu hoki rebutan Lord 🎲'
            : `${leader} main character-nya. sisi sebelah? NPC arc 🫠`}
        </motion.div>
      </div>
    ),
  });

  // 4. Hero meta
  if (w.topHeroes.length > 0) {
    const maxPick = hero1.picks || 1;
    S.push({
      key: 'heroes',
      bg: C.purple,
      bgHero: hero1.hero,
      pattern: 'stripes',
      duration: 8500,
      render: () => (
        <div className="flex h-full flex-col justify-center px-5">
          <Sticker bg={C.lime} rotate={-3} delay={0.1} size="sm">
            META LAGA AMAL
          </Sticker>
          <Headline delay={0.2} color="#fff" size={34} className="mt-2">
            hero yang paling di-spam
          </Headline>
          <div className="mt-4 space-y-2">
            {w.topHeroes.map((h, i) => (
              <motion.div
                key={h.hero}
                {...rise(0.45 + i * 0.13)}
                className="flex items-center gap-3 rounded-2xl border-[3px] border-black bg-white p-1.5 pr-3 text-black"
                style={{ boxShadow: HARD(3), rotate: `${i % 2 ? 1 : -1}deg` }}
              >
                <span className="w-6 text-center text-xl" style={DISPLAY}>
                  {i + 1}
                </span>
                <HeroTile hero={h.hero} size={i === 0 ? 52 : 42} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between">
                    <span className="truncate text-[15px] uppercase" style={DISPLAY}>
                      {h.hero}
                    </span>
                    <span className="text-xs font-bold" style={BODY}>
                      {h.picks}x
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full border border-black bg-black/10">
                    <motion.div
                      className="h-full"
                      style={{ background: C.pink }}
                      initial={{ width: 0 }}
                      animate={{ width: `${(h.picks / maxPick) * 100}%` }}
                      transition={{ delay: 0.7 + i * 0.13, duration: 0.8 }}
                    />
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
          <motion.p {...rise(1.4)} className="mt-3 text-[13px] font-bold text-white" style={BODY}>
            {hero1.hero} dipick {hero1.picks}x. {hero1.hero} butuh cuti, tolong 😭
          </motion.p>
          {w.metaHero && (
            <div className="mt-3">
              <Sticker bg={C.red} color="#fff" rotate={-2} delay={1.8} size="sm">
                🚩 RED FLAG: lawan pick {w.metaHero.hero} (WR {w.metaHero.winRate}%)
              </Sticker>
            </div>
          )}
        </div>
      ),
    });
  }

  // 5. Quiz → MVP King
  const sultanSame = w.mvpKing && w.sultanScore && w.mvpKing.name === w.sultanScore.name;
  if (w.mvpKing && w.mvpQuiz) {
    const answer = w.mvpKing.name;
    const opts = w.mvpQuiz;
    S.push({
      key: 'quiz-mvp',
      bg: C.cream,
      light: true,
      pattern: 'grid',
      interactive: true,
      render: (ctx) => (
        <QuizSlide
          ctx={ctx}
          question="siapa yang paling sering MVP?"
          options={opts}
          answer={answer}
          rightLine="BENER! lu nonton terus ya 🫵"
          wrongLine="SALAH bestie 💀"
        />
      ),
    });
  }
  if (w.mvpKing) {
    S.push(
      awardSlide({
        key: 'mvpKing',
        award: w.mvpKing,
        kicker: 'AWARD #1',
        title: 'Raja MVP 👑',
        tagline: 'ate and left no crumbs 💅',
        stamp: 'AURA +∞',
        unit: 'x MVP',
        bg: C.pink,
        light: true,
        accent: C.yellow,
        emojis: ['👑', '🔥', '💅', '✨'],
        extra: sultanSame ? (
          <div className="mt-2">
            <Sticker bg="#fff" rotate={2} delay={1.3} size="sm">
              + Sultan Skor: rata-rata {w.sultanScore!.value} 💎
            </Sticker>
          </div>
        ) : undefined,
      })
    );
  }
  if (w.sultanScore && !sultanSame) {
    S.push(
      awardSlide({
        key: 'sultanScore',
        award: w.sultanScore,
        kicker: 'AWARD',
        title: 'Sultan Skor 💎',
        tagline: "it's giving konsisten",
        stamp: 'SULTAN ERA',
        unit: 'rata-rata',
        decimals: 2,
        bg: C.teal,
        light: true,
        accent: C.lime,
        emojis: ['💎', '💰', '📈'],
      })
    );
  }
  if (w.winRateKing) {
    S.push(
      awardSlide({
        key: 'winRateKing',
        award: w.winRateKing,
        kicker: 'AWARD',
        title: 'Jimat Hoki 🍀',
        tagline: 'ada dia di tim = auto menang. no cap.',
        stamp: 'LUCKY CHARM',
        unit: '% WR',
        decimals: 1,
        bg: C.lime,
        light: true,
        accent: C.pink,
        emojis: ['🍀', '🧿', '✨'],
        extra: (
          <motion.div {...rise(1.25)} className="text-[10px] font-bold text-black/50" style={BODY}>
            (min. {w.minMatchesForRates} match, biar cabutan gak curang)
          </motion.div>
        ),
      })
    );
  }
  if (w.winStreak) {
    S.push(
      awardSlide({
        key: 'winStreak',
        award: w.winStreak,
        kicker: 'AWARD',
        title: 'Gak Ada Obat 🔥',
        tagline: 'lawannya butuh healing ke Bali',
        stamp: 'ON FIRE',
        unit: 'win beruntun',
        bg: C.orange,
        light: true,
        accent: C.yellow,
        emojis: ['🔥', '🥵', '🚒'],
      })
    );
  }

  // Savage moment
  if (w.bestGame) {
    const g = w.bestGame;
    S.push({
      key: 'bestGame',
      bg: C.black,
      bgHero: g.hero,
      pattern: 'grid',
      duration: 8000,
      sound: [{ name: 'boom', at: 900 }],
      render: () => (
        <div className="relative flex h-full flex-col items-center px-5 pt-3 text-center">
          <Sticker bg={C.pink} rotate={-3} delay={0.1} size="sm">
            PENAMPILAN TERBAIK SEASON
          </Sticker>
          <Headline delay={0.2} color="#fff" size={38} className="mt-3">
            Savage Moment 🎬
          </Headline>
          <div className="relative mt-5">
            <motion.div {...slam(0.5, 4)}>
              <HeroTile hero={g.hero} size={140} />
            </motion.div>
            <motion.div {...pop(0.9)} className="absolute -bottom-5 -left-8">
              <Photo name={g.name} size={72} round bg={C.pink} />
            </motion.div>
          </div>
          <motion.div {...slam(1, -3)} className="mt-6 text-[82px] leading-none" style={{ ...DISPLAY, color: C.lime, textShadow: HARD(5, C.pink) }}>
            <CountUp to={g.score} decimals={1} delay={1} />
          </motion.div>
          <motion.div {...rise(1.2)} className="text-[13px] font-bold text-white" style={BODY}>
            {g.name} pakai {g.hero} · match #{g.matchNumber}
          </motion.div>
          <div className="mt-2">
            <Sticker bg={C.yellow} rotate={3} delay={1.4} size="sm">
              itu skor apa IPK?? 🤯
            </Sticker>
          </div>
          <div className="mt-auto w-full pb-2 pt-3">
            <CasterCard q={g.quote} delay={1.7} dark />
          </div>
          <EmojiBurst emojis={['🤯', '🔥', '💥']} delay={1} originY="40%" />
        </div>
      ),
    });
  }

  // Duo maut
  if (w.duoMaut) {
    const d = w.duoMaut;
    S.push({
      key: 'duoMaut',
      bg: C.yellow,
      light: true,
      pattern: 'dots',
      sound: [{ name: 'boom', at: 900 }],
      render: () => (
        <div className={centerCol}>
          <Sticker bg="#000" color={C.yellow} rotate={-3} delay={0.1} size="sm">
            AWARD
          </Sticker>
          <Headline delay={0.2} size={40} className="mt-3">
            Duo Maut 🤝
          </Headline>
          <div className="mt-7 flex items-center">
            <motion.div initial={{ x: -120, rotate: -20 }} animate={{ x: 14, rotate: -6 }} transition={{ delay: 0.5, type: 'spring', stiffness: 160 }}>
              <Photo name={d.a} size={124} bg={C.pink} />
            </motion.div>
            <motion.div initial={{ x: 120, rotate: 20 }} animate={{ x: -14, rotate: 6 }} transition={{ delay: 0.65, type: 'spring', stiffness: 160 }}>
              <Photo name={d.b} size={124} bg={C.teal} />
            </motion.div>
          </div>
          <motion.div {...pop(1)} className="-mt-4 text-4xl">
            💞
          </motion.div>
          <motion.div {...rise(1)} className="mt-1 text-lg uppercase" style={DISPLAY}>
            {d.a} × {d.b}
          </motion.div>
          <motion.div {...slam(1.15)} className="text-[64px] leading-none" style={{ ...DISPLAY, textShadow: HARD(4, C.pink) }}>
            <CountUp to={d.winRate} decimals={1} suffix="%" delay={1.15} />
          </motion.div>
          <motion.div {...rise(1.3)} className="text-xs font-bold" style={BODY}>
            WR kalau satu tim ({d.wins}/{d.games} match)
          </motion.div>
          <div className="mt-5">
            <Sticker bg={C.pink} rotate={2} delay={1.6}>
              lebih kompak dari lu & mantan 💔
            </Sticker>
          </div>
          <EmojiBurst emojis={['💞', '🤝', '✨']} delay={1} />
        </div>
      ),
    });
  }

  if (w.oneTrick) {
    S.push(
      awardSlide({
        key: 'oneTrick',
        award: w.oneTrick,
        kicker: 'AWARD',
        title: 'Setia Sampai Mati 💍',
        tagline: 'toxic relationship atau cinta sejati?',
        stamp: 'ONE TRICK',
        unit: `% ${w.oneTrick.hero}`,
        bg: C.purple,
        accent: C.pink,
        emojis: ['💍', '🥹', '💜'],
      })
    );
  }
  if (w.siPalingTobat) {
    S.push(
      awardSlide({
        key: 'siPalingTobat',
        award: w.siPalingTobat,
        kicker: 'AWARD',
        title: 'Redemption Arc 🙏',
        tagline: 'dari Coklat langsung MVP. villain → hero',
        stamp: 'TOBAT ERA',
        unit: 'kali',
        bg: C.blue,
        accent: C.lime,
        emojis: ['🙏', '😇', '📿'],
      })
    );
  }
  if (w.siPalingHadir) {
    S.push(
      awardSlide({
        key: 'siPalingHadir',
        award: w.siPalingHadir,
        kicker: 'AWARD',
        title: 'Si Paling Hadir 📅',
        tagline: 'rumput? gak kenal. matahari? apa itu',
        stamp: 'NO LIFE',
        unit: 'match',
        bg: C.cream,
        light: true,
        accent: C.orange,
        emojis: ['📅', '🎮', '🦇'],
      })
    );
  }

  // Tier list
  const tiers = w.tierList.filter((t) => t.players.length > 0);
  if (tiers.length >= 3) {
    const tierColor: Record<string, string> = { S: '#FF5C5C', A: '#FFB23F', B: '#FFE35C', C: '#9BE36B', D: '#6BB8FF' };
    S.push({
      key: 'tiers',
      bg: C.black,
      pattern: 'grid',
      duration: 9500,
      sound: [{ name: 'pop', at: 600 }, { name: 'pop', at: 900 }, { name: 'pop', at: 1200 }, { name: 'pop', at: 1500 }, { name: 'boom', at: 1900 }],
      render: () => (
        <div className="flex h-full flex-col justify-center px-4">
          <Sticker bg={C.lime} rotate={-3} delay={0.1} size="sm">
            JANGAN BAPER YA
          </Sticker>
          <Headline delay={0.2} color="#fff" size={32} className="mt-2">
            tier list {w.seasonLabel}
          </Headline>
          <div className="mt-4 overflow-hidden rounded-xl border-[3px] border-black" style={{ boxShadow: HARD(4, C.lime) }}>
            {w.tierList.map((t, i) => (
              <motion.div
                key={t.tier}
                data-wa={`tierL:${0.5 + i * 0.3}`}
                initial={{ x: -300, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                transition={{ delay: 0.5 + i * 0.3, type: 'spring', stiffness: 140, damping: 18 }}
                className="flex min-h-[58px] border-b-2 border-black bg-[#1d1d22] last:border-b-0"
              >
                <div className="flex w-12 shrink-0 items-center justify-center text-2xl text-black" style={{ ...DISPLAY, background: tierColor[t.tier] }}>
                  {t.tier}
                </div>
                <div className="flex flex-1 flex-wrap items-center gap-1.5 p-1.5">
                  {t.players.length === 0 && <span className="text-[10px] text-white/40">kosong melompong</span>}
                  {t.players.map((p) => (
                    <div key={p.name} className="flex flex-col items-center" title={p.name}>
                      <Photo name={p.name} size={38} round bg={tierColor[t.tier]} />
                      <span className="mt-0.5 max-w-[48px] truncate text-[8px] font-bold text-white" style={BODY}>
                        {p.name}
                      </span>
                    </div>
                  ))}
                </div>
              </motion.div>
            ))}
          </div>
          <motion.p {...rise(2.1)} className="mt-3 text-[11px] font-bold text-white/70" style={BODY}>
            dihitung pake aura/match: MVP +100, Gold +40, Silver +10, Coklat −150, menang +15, kalah −10. protes ke admin 🙏
          </motion.p>
        </div>
      ),
    });
  }

  // Aura check
  if (w.auraBoard.length >= 3) {
    const top = w.auraBoard[0];
    const pool = w.auraBoard.filter((p) => p.matches >= Math.max(3, Math.round(w.minMatchesForRates / 2)));
    const minus = [...(pool.length ? pool : w.auraBoard)].sort((a, b) => a.auraPerMatch - b.auraPerMatch)[0];
    S.push({
      key: 'aura',
      bg: C.purple,
      pattern: 'dots',
      sound: [{ name: 'boom', at: 700 }],
      render: () => (
        <div className="flex h-full flex-col justify-center gap-5 px-5">
          <div>
            <Sticker bg={C.lime} rotate={-3} delay={0.1} size="sm">
              AURA CHECK ✨
            </Sticker>
            <Headline delay={0.2} color="#fff" size={34} className="mt-2">
              aura farming season ini
            </Headline>
          </div>
          {[
            { p: top, label: 'AURA TERTINGGI', bg: C.lime, val: `+${top.aura.toLocaleString('id-ID')}`, line: 'aura-nya keliatan dari lobby 🤩', r: -2 },
            {
              p: minus,
              label: 'AURA PALING TIPIS',
              bg: C.red,
              val: `${minus.auraPerMatch >= 0 ? '+' : ''}${minus.auraPerMatch}/match`,
              line: minus.auraPerMatch < 0 ? 'aura minus. tolong farming lagi 📉' : 'aura-nya ada, cuma lagi ngumpet 🫥',
              r: 2,
            },
          ].map((x, i) => (
            <motion.div
              key={x.label}
              {...slam(0.6 + i * 0.5, x.r)}
              className="flex items-center gap-3 rounded-2xl border-[3px] border-black p-3 text-black"
              style={{ background: x.bg, boxShadow: HARD(5) }}
            >
              <Photo name={x.p.name} size={78} />
              <div className="min-w-0 flex-1">
                <div className="text-[10px]" style={DISPLAY}>
                  {x.label}
                </div>
                <div className="truncate text-xl uppercase" style={DISPLAY}>
                  {x.p.name}
                </div>
                <div className="text-2xl leading-none" style={DISPLAY}>
                  {x.val}
                </div>
                <div className="mt-1 text-[11px] font-bold" style={BODY}>
                  {x.line}
                </div>
              </div>
            </motion.div>
          ))}
          <EmojiBurst emojis={['✨', '🌟', '📉', '🫥']} delay={0.8} />
        </div>
      ),
    });
  }

  // Quiz → Raja Coklat
  const coklatSameAsLose = w.rajaCoklat && w.loseStreak && w.rajaCoklat.name === w.loseStreak.name;
  if (w.rajaCoklat && w.coklatQuiz) {
    const answer = w.rajaCoklat.name;
    const opts = w.coklatQuiz;
    S.push({
      key: 'quiz-coklat',
      bg: C.cream,
      light: true,
      pattern: 'grid',
      interactive: true,
      render: (ctx) => (
        <QuizSlide
          ctx={ctx}
          question="nah… siapa yang paling sering makan Coklat? 🍫"
          options={opts}
          answer={answer}
          rightLine="BENER 😭 udah ketebak ya"
          wrongLine="SALAH. tapi doi lega 😮‍💨"
        />
      ),
    });
  }
  if (w.rajaCoklat) {
    S.push(
      awardSlide({
        key: 'rajaCoklat',
        award: w.rajaCoklat,
        kicker: 'AWARD PALING GAK DIINGINKAN',
        title: 'Raja Coklat 🍫',
        tagline: 'skill issue? mungkin. tetep kita sayang 🫶',
        stamp: 'ROASTED 🔥',
        unit: 'Coklat',
        bg: C.choco,
        accent: C.orange,
        emojis: ['🍫', '💀', '🤡', '😭'],
        extra: coklatSameAsLose ? (
          <div className="mt-2">
            <Sticker bg={C.red} color="#fff" rotate={2} delay={1.3} size="sm">
              BONUS: {w.loseStreak!.value}x kalah beruntun 💀
            </Sticker>
          </div>
        ) : undefined,
      })
    );
  }
  if (w.loseStreak && !coklatSameAsLose) {
    S.push(
      awardSlide({
        key: 'loseStreak',
        award: w.loseStreak,
        kicker: 'AWARD PALING GAK DIINGINKAN',
        title: 'Villain Arc 💀',
        tagline: 'kalah terus tapi tetep login. mental baja',
        stamp: 'LOSE STREAK',
        unit: 'kalah beruntun',
        bg: C.black,
        accent: C.red,
        emojis: ['💀', '📉', '🫠'],
      })
    );
  }

  // Group chat hot takes
  if (w.hotTakes.length > 0) {
    const names = w.auraBoard.map((p) => p.name);
    const chat = w.hotTakes.flatMap((q, i) => {
      const who = names[(i * 7 + 3) % Math.max(1, names.length)];
      const who2 = names[(i * 5 + 1) % Math.max(1, names.length)];
      return [
        { kind: 'caster' as const, q },
        { kind: 'reply' as const, name: who, text: REACTIONS[(i * 3) % REACTIONS.length] },
        ...(i === 0 ? [{ kind: 'reply' as const, name: who2, text: REACTIONS[(i * 3 + 4) % REACTIONS.length] }] : []),
      ];
    });
    S.push({
      key: 'hotTakes',
      bg: '#0B141A',
      pattern: 'none',
      duration: 10500,
      sound: chat.map((_, i) => ({ name: 'pop' as SfxName, at: 500 + i * 900 })),
      render: () => (
        <div className="flex h-full flex-col px-3 pb-4 pt-4" style={BODY}>
          <motion.div {...rise(0.1)} className="flex items-center gap-2 rounded-2xl bg-[#202C33] px-3 py-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-full text-lg" style={{ background: C.lime }}>
              🔥
            </div>
            <div className="leading-tight">
              <div className="text-sm font-bold text-white">Laga Amal {w.seasonLabel} 🎮</div>
              <div className="text-[10px] text-white/50">Caster AI, {names.slice(0, 3).join(', ')}, +{Math.max(0, names.length - 3)}</div>
            </div>
          </motion.div>
          <div className="mt-2 text-center">
            <span className="rounded-md bg-[#182229] px-2 py-0.5 text-[10px] text-white/60">best of caster AI season ini 🎙️</span>
          </div>
          <div className="mt-2 flex flex-1 flex-col justify-end gap-2 overflow-hidden">
            {chat.map((c, i) =>
              c.kind === 'caster' ? (
                <motion.div
                  key={i}
                  data-wa={`chatL:${0.5 + i * 0.9}`}
                  initial={{ opacity: 0, x: -30, scale: 0.9 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  transition={{ delay: 0.5 + i * 0.9, type: 'spring', stiffness: 200, damping: 18 }}
                  className="mr-8 rounded-2xl rounded-tl-sm bg-[#202C33] px-3 py-2"
                >
                  <div className="text-[11px] font-bold" style={{ color: C.lime }}>
                    🎙️ Caster AI <span className="font-normal text-white/40">· match #{c.q.matchNumber}</span>
                  </div>
                  <div className="text-[13.5px] font-medium leading-snug text-white">
                    <SpicyText text={c.q.text} mark={C.lime} delay={0.6 + i * 0.9} stagger={0.015} />
                  </div>
                  <div className="mt-0.5 text-right text-[9px]">
                    <Chili heat={c.q.heat} />
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key={i}
                  data-wa={`chatR:${0.5 + i * 0.9}`}
                  initial={{ opacity: 0, x: 30, scale: 0.9 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  transition={{ delay: 0.5 + i * 0.9, type: 'spring', stiffness: 200, damping: 18 }}
                  className="ml-auto flex max-w-[80%] items-end gap-1.5"
                >
                  <div className="rounded-2xl rounded-br-sm bg-[#005C4B] px-3 py-1.5">
                    <div className="text-[10px] font-bold text-[#FFB23F]">{c.name}</div>
                    <div className="text-[13px] font-bold text-white">{c.text}</div>
                  </div>
                  <Photo name={c.name} size={26} round />
                </motion.div>
              )
            )}
          </div>
        </div>
      ),
    });
  }

  // Quote of the season
  if (w.quoteOfSeason) {
    const q = w.quoteOfSeason;
    S.push({
      key: 'quote',
      bg: C.red,
      pattern: 'stripes',
      duration: 9000,
      sound: [{ name: 'boom', at: 400 }],
      render: () => (
        <div className="relative flex h-full flex-col justify-center px-6">
          <Sticker bg="#000" color={C.lime} rotate={-3} delay={0.1} size="sm">
            CASTER AI GAK PAKE FILTER
          </Sticker>
          <Headline delay={0.2} color="#fff" size={30} className="mt-2">
            kalimat terpedas season ini 🌶️
          </Headline>
          <motion.div {...slam(0.5, -2)} className="mt-5 rounded-3xl border-[3px] border-black bg-white p-5 text-black" style={{ boxShadow: HARD(7) }}>
            <div className="text-[64px] leading-[0.5]" style={{ ...DISPLAY, color: C.red }}>
              “
            </div>
            <p className="text-[23px] leading-tight" style={DISPLAY}>
              <SpicyText text={q.text} mark={C.lime} delay={0.8} stagger={0.07} />
            </p>
            <div className="mt-3 flex items-center justify-between text-[11px] font-bold text-black/60" style={BODY}>
              <span>— Caster AI, match #{q.matchNumber}</span>
              <Chili heat={q.heat} />
            </div>
          </motion.div>
          <motion.div {...rise(2.6)} className="mt-5 flex gap-2">
            {['💀 12rb', '😭 8,4rb', '🔥 5rb'].map((r) => (
              <span key={r} className="rounded-full border-2 border-black bg-white px-2.5 py-0.5 text-xs font-bold text-black" style={BODY}>
                {r}
              </span>
            ))}
          </motion.div>
          <EmojiBurst emojis={['💀', '😭', '🌶️']} delay={3.2} originY="88%" count={10} />
        </div>
      ),
    });
  }

  // Podium
  if (w.podium.length > 0) {
    const order = [1, 0, 2].filter((i) => w.podium[i]);
    const heights = [150, 108, 80];
    const colors = [C.yellow, '#D9DEE7', C.orange];
    S.push({
      key: 'podium',
      bg: C.lime,
      light: true,
      pattern: 'grid',
      duration: 9000,
      sound: [{ name: 'pop', at: 700 }, { name: 'pop', at: 1150 }, { name: 'boom', at: 1600 }],
      render: () => (
        <div className="relative flex h-full flex-col items-center justify-center px-3 text-center">
          <Sticker bg="#000" color={C.lime} rotate={-3} delay={0.1} size="sm">
            KLASEMEN AKHIR {w.seasonLabel}
          </Sticker>
          <Headline delay={0.2} size={36} className="mt-2">
            the main characters 🏆
          </Headline>
          <div className="mt-8 flex w-full items-end justify-center gap-2">
            {order.map((idx) => {
              const p = w.podium[idx];
              const delay = 0.6 + (2 - idx) * 0.45;
              return (
                <div key={p.name} className="flex w-[31%] flex-col items-center">
                  {idx === 0 && (
                    <motion.div {...slam(delay + 0.5)} className="text-3xl">
                      👑
                    </motion.div>
                  )}
                  <motion.div {...slam(delay + 0.3, idx === 1 ? -5 : idx === 2 ? 5 : 0)}>
                    <Photo name={p.name} size={idx === 0 ? 90 : 70} bg={colors[idx]} />
                  </motion.div>
                  <motion.div {...rise(delay + 0.45)} className="mt-2 w-full truncate text-[13px] uppercase" style={DISPLAY}>
                    {p.name}
                  </motion.div>
                  <motion.div {...rise(delay + 0.5)} className="text-[10px] font-bold text-black/60" style={BODY}>
                    {p.score} poin · WR {p.winRate}%
                  </motion.div>
                  <motion.div
                    className="mt-2 flex w-full items-start justify-center rounded-t-2xl border-[3px] border-b-0 border-black pt-2 text-4xl"
                    style={{ ...DISPLAY, background: colors[idx] }}
                    initial={{ height: 0 }}
                    animate={{ height: heights[idx] }}
                    transition={{ delay, duration: 0.6, ease: 'easeOut' }}
                  >
                    {idx + 1}
                  </motion.div>
                </div>
              );
            })}
          </div>
          <EmojiBurst emojis={['🏆', '🎉', '👑', '✨']} delay={1.9} originY="62%" count={12} />
        </div>
      ),
    });
  }

  return S;
}

// ---------------------------------------------------------------------------
// Personal slides
// ---------------------------------------------------------------------------

function buildPlayerSlides(p: PlayerWrappedData): SlideDef[] {
  const S: SlideDef[] = [];
  const topHero = p.topHeroes[0]?.hero;

  S.push({
    key: 'p-intro',
    bg: C.lime,
    light: true,
    pattern: 'grid',
    duration: 6000,
    sound: [{ name: 'boom', at: 500 }],
    render: () => (
      <div className="relative h-full overflow-hidden">
        <Marquee text={`${p.name} WRAPPED · ${p.seasonLabel} · SIAP DIJUDGE`} rotate={-7} className="top-[9%]" />
        <div className={centerCol}>
          <Sticker bg="#fff" rotate={-5} delay={0.2}>
            halo {p.name} 👋
          </Sticker>
          <motion.div {...slam(0.45, 3)} className="mt-5">
            <Photo name={p.name} size={180} bg={C.pink} />
          </motion.div>
          {p.julukan && (
            <div className="-mt-4">
              <Sticker bg={C.pink} rotate={-3} delay={1} size="sm">
                a.k.a {p.julukan}
              </Sticker>
            </div>
          )}
          <motion.p {...rise(1.3)} className="mt-6 max-w-[260px] text-[15px] font-bold" style={BODY}>
            ini rekap season lu. ada bagian yang bikin bangga, ada yang bikin pengen ganti akun 🫣
          </motion.p>
        </div>
      </div>
    ),
  });

  S.push({
    key: 'p-matches',
    bg: C.blue,
    pattern: 'dots',
    render: () => (
      <div className="flex h-full flex-col justify-center px-6">
        <Sticker bg={C.lime} rotate={-3} delay={0.1} size="sm">
          SEASON LU
        </Sticker>
        <motion.div {...slam(0.3)} className="mt-2 text-[120px] leading-none text-white" style={{ ...DISPLAY, textShadow: HARD(6) }}>
          <CountUp to={p.matches} delay={0.3} />
        </motion.div>
        <Headline delay={0.5} color="#fff" size={30}>
          match lu mainin
        </Headline>
        <motion.p {...rise(0.8)} className="mt-2 text-sm font-bold text-white/85" style={BODY}>
          lebih rajin dari {p.percentileMatches}% warga lain{p.percentileMatches >= 70 ? '. rumput nungguin lu 🌱' : '. masih punya kehidupan, valid 👍'}
        </motion.p>
        <div className="mt-6 grid grid-cols-3 gap-2.5">
          {[
            { v: p.wins, l: 'menang', bg: C.lime, r: -3 },
            { v: p.losses, l: 'kalah', bg: C.red, r: 2 },
            { v: p.winRate, l: 'win rate', bg: C.yellow, r: -1, d: 1, s: '%' },
          ].map((s, i) => (
            <motion.div key={s.l} {...slam(1 + i * 0.15, s.r)} className="rounded-2xl border-[3px] border-black p-2.5 text-center text-black" style={{ background: s.bg, boxShadow: HARD(4) }}>
              <div className="text-[26px] leading-none" style={DISPLAY}>
                <CountUp to={s.v} decimals={s.d || 0} suffix={s.s || ''} delay={1 + i * 0.15} />
              </div>
              <div className="mt-1 text-[11px] font-bold" style={BODY}>
                {s.l}
              </div>
            </motion.div>
          ))}
        </div>
        <div className="mt-5">
          <Sticker bg="#fff" rotate={2} delay={1.7} size="sm">
            {p.winRate >= 55 ? 'WR segini? lu bawa hoki ✨' : p.winRate >= 45 ? 'balance. kayak hidup lu 🧘' : 'yang penting happy kan? kan?? 🥲'}
          </Sticker>
        </div>
      </div>
    ),
  });

  S.push({
    key: 'p-aura',
    bg: C.black,
    pattern: 'grid',
    sound: [{ name: 'boom', at: 700 }],
    render: () => {
      const positive = p.aura >= 0;
      return (
        <div className={centerCol}>
          <Sticker bg={C.lime} rotate={-3} delay={0.1} size="sm">
            AURA CHECK ✨
          </Sticker>
          <Headline delay={0.2} color="#fff" size={32} className="mt-3">
            total aura lu season ini
          </Headline>
          <motion.div
            {...slam(0.6)}
            className="mt-6 text-[78px] leading-none"
            style={{ ...DISPLAY, color: positive ? C.lime : C.red, textShadow: HARD(5, positive ? C.purple : '#fff') }}
          >
            {positive ? '+' : ''}
            <CountUp to={p.aura} delay={0.6} />
          </motion.div>
          <motion.div {...rise(1)} className="mt-3 text-sm font-bold text-white" style={BODY}>
            peringkat aura #{p.auraRank} dari {p.rankOf} warga
          </motion.div>
          <div className="mt-6 grid w-full grid-cols-2 gap-2 text-left text-black" style={BODY}>
            {[
              ['👑 MVP', `+${p.medals.MVP * 100}`],
              ['🥇 Gold', `+${p.medals.Gold * 40}`],
              ['🥈 Silver', `+${p.medals.Silver * 10}`],
              ['🍫 Coklat', `−${p.medals.Coklat * 150}`],
            ].map(([l, v], i) => (
              <motion.div key={l} {...rise(1.2 + i * 0.1)} className="flex justify-between rounded-xl border-2 border-black bg-white px-3 py-1.5 text-xs font-bold">
                <span>{l}</span>
                <span>{v}</span>
              </motion.div>
            ))}
          </div>
          <div className="mt-6">
            <Sticker bg={positive ? C.lime : C.red} color={positive ? '#000' : '#fff'} rotate={-2} delay={1.8}>
              {p.auraRank <= 3 ? 'aura lu keliatan dari lobby 🤩' : positive ? 'aura aman, gak minus 👍' : 'aura minus. farming lagi bestie 📉'}
            </Sticker>
          </div>
          <EmojiBurst emojis={positive ? ['✨', '🌟', '💫'] : ['📉', '🫥', '💀']} delay={0.7} />
        </div>
      );
    },
  });

  const medals = [
    { k: 'MVP' as const, label: 'MVP', bg: C.yellow, e: '👑', r: -4 },
    { k: 'Gold' as const, label: 'Gold', bg: '#FFB23F', e: '🥇', r: 3 },
    { k: 'Silver' as const, label: 'Silver', bg: '#D9DEE7', e: '🥈', r: -2 },
    { k: 'Coklat' as const, label: 'Coklat', bg: '#B5713F', e: '🍫', r: 4 },
  ];
  S.push({
    key: 'p-medals',
    bg: C.pink,
    light: true,
    pattern: 'dots',
    render: () => (
      <div className="flex h-full flex-col justify-center px-6">
        <Sticker bg="#000" color={C.pink} rotate={-3} delay={0.1} size="sm">
          LEMARI MEDALI
        </Sticker>
        <Headline delay={0.2} size={36} className="mt-2">
          koleksi medali lu
        </Headline>
        <div className="mt-6 grid grid-cols-2 gap-3">
          {medals.map((m, i) => (
            <motion.div
              key={m.k}
              {...slam(0.5 + i * 0.2, m.r)}
              className="rounded-3xl border-[3px] border-black p-3 text-center text-black"
              style={{ background: m.bg, boxShadow: HARD(5) }}
            >
              <div className="text-4xl">{m.e}</div>
              <div className="text-[44px] leading-none" style={DISPLAY}>
                <CountUp to={p.medals[m.k]} delay={0.5 + i * 0.2} />
              </div>
              <div className="text-xs font-bold uppercase" style={BODY}>
                {m.label}
              </div>
            </motion.div>
          ))}
        </div>
        <motion.p {...rise(1.6)} className="mt-5 text-sm font-bold" style={BODY}>
          rata-rata skor {p.avgScore} · total {p.totalScore} poin.{' '}
          {p.medals.Coklat === 0 ? 'nol Coklat. clean era 🧼' : p.medals.Coklat >= 3 ? `${p.medals.Coklat} Coklat. diet dulu bestie 🍫` : 'Coklatnya dikit, aman lah 😮‍💨'}
        </motion.p>
      </div>
    ),
  });

  if (p.topHeroes.length > 0) {
    S.push({
      key: 'p-heroes',
      bg: C.purple,
      bgHero: topHero,
      pattern: 'stripes',
      sound: [{ name: 'boom', at: 500 }],
      render: () => (
        <div className={centerCol}>
          <Sticker bg={C.lime} rotate={-3} delay={0.1} size="sm">
            COMFORT HERO
          </Sticker>
          <motion.div {...slam(0.4, -4)} className="mt-6">
            <HeroTile hero={p.topHeroes[0].hero} size={160} />
          </motion.div>
          <Headline delay={0.8} color="#fff" size={44} className="mt-5">
            {p.topHeroes[0].hero}
          </Headline>
          <motion.div {...rise(0.95)} className="text-sm font-bold text-white/85" style={BODY}>
            {p.topHeroes[0].games}x dipake · {p.topHeroes[0].wins} menang · {p.topHeroes[0].mvps} MVP
          </motion.div>
          {p.topHeroes.length > 1 && (
            <div className="mt-6 flex items-end gap-4">
              {p.topHeroes.slice(1).map((h, i) => (
                <motion.div key={h.hero} {...slam(1.2 + i * 0.15, i ? 6 : -6)} className="flex flex-col items-center">
                  <HeroTile hero={h.hero} size={58} />
                  <div className="mt-1 text-[11px] uppercase text-white" style={DISPLAY}>
                    {h.hero}
                  </div>
                </motion.div>
              ))}
            </div>
          )}
          <div className="mt-6">
            <Sticker bg={C.yellow} rotate={2} delay={1.6} size="sm">
              {p.uniqueHeroes >= 12 ? `${p.uniqueHeroes} hero dicobain. gak bisa milih ya? 🤭` : `cuma ${p.uniqueHeroes} hero. loyal 🫡`}
            </Sticker>
          </div>
        </div>
      ),
    });
  }

  if (p.bestMonth) {
    S.push({
      key: 'p-eras',
      bg: C.orange,
      light: true,
      pattern: 'dots',
      render: () => (
        <div className="flex h-full flex-col justify-center gap-4 px-6">
          <div>
            <Sticker bg="#000" color={C.orange} rotate={-3} delay={0.1} size="sm">
              ERA LU SEASON INI
            </Sticker>
            <Headline delay={0.2} size={34} className="mt-2">
              setiap bulan beda vibes
            </Headline>
          </div>
          <motion.div {...slam(0.6, -2)} className="rounded-3xl border-[3px] border-black bg-white p-4 text-black" style={{ boxShadow: HARD(5) }}>
            <div className="text-[11px]" style={DISPLAY}>
              ✨ MAIN CHARACTER ERA
            </div>
            <div className="text-[40px] uppercase leading-none" style={DISPLAY}>
              {p.bestMonth.label}
            </div>
            <div className="mt-1 text-sm font-bold" style={BODY}>
              WR {p.bestMonth.winRate}% ({p.bestMonth.wins}/{p.bestMonth.matches}). lagi gacor-gacornya 🔥
            </div>
          </motion.div>
          {p.worstMonth && (
            <motion.div {...slam(1.2, 2)} className="rounded-3xl border-[3px] border-black p-4 text-white" style={{ background: C.black, boxShadow: HARD(5, '#fff') }}>
              <div className="text-[11px]" style={{ ...DISPLAY, color: C.red }}>
                🫠 FLOP ERA
              </div>
              <div className="text-[40px] uppercase leading-none" style={DISPLAY}>
                {p.worstMonth.label}
              </div>
              <div className="mt-1 text-sm font-bold" style={BODY}>
                WR {p.worstMonth.winRate}% ({p.worstMonth.wins}/{p.worstMonth.matches}). kita gak bahas ini ya 🤐
              </div>
            </motion.div>
          )}
        </div>
      ),
    });
  }

  if (p.bestGame) {
    const g = p.bestGame;
    S.push({
      key: 'p-bestGame',
      bg: C.black,
      bgHero: g.hero,
      pattern: 'grid',
      sound: [{ name: 'boom', at: 800 }],
      render: () => (
        <div className="relative flex h-full flex-col items-center px-5 pt-4 text-center">
          <Sticker bg={C.pink} rotate={-3} delay={0.1} size="sm">
            MATCH TERBAIK LU
          </Sticker>
          <motion.div {...slam(0.4, 4)} className="mt-6">
            <HeroTile hero={g.hero} size={124} />
          </motion.div>
          <motion.div {...slam(0.8, -3)} className="mt-5 text-[80px] leading-none" style={{ ...DISPLAY, color: C.lime, textShadow: HARD(5, C.pink) }}>
            <CountUp to={g.score} decimals={1} delay={0.8} />
          </motion.div>
          <motion.div {...rise(1)} className="text-[13px] font-bold text-white" style={BODY}>
            pakai {g.hero} · match #{g.matchNumber} · {g.won ? 'VICTORY 🏆' : 'DEFEAT (tetep keren)'}
          </motion.div>
          {p.worstGame && (
            <div className="mt-3">
              <Sticker bg={C.red} color="#fff" rotate={3} delay={1.3} size="sm">
                plot twist: pernah skor {p.worstGame.score} pakai {p.worstGame.hero} 🙈
              </Sticker>
            </div>
          )}
          <div className="mt-auto w-full pb-2 pt-3">
            <CasterCard q={g.quote} delay={1.6} dark />
          </div>
        </div>
      ),
    });
  }

  S.push({
    key: 'p-flags',
    bg: C.cream,
    light: true,
    pattern: 'grid',
    duration: 9000,
    render: () => (
      <div className="flex h-full flex-col justify-center gap-3 px-5" style={BODY}>
        <div>
          <Sticker bg="#000" color={C.cream} rotate={-3} delay={0.1} size="sm">
            JUJUR AJA YA
          </Sticker>
          <Headline delay={0.2} size={32} className="mt-2">
            green flag vs red flag lu
          </Headline>
        </div>
        {p.greenFlags.map((f, i) => (
          <motion.div
            key={`g${i}`}
            {...slam(0.5 + i * 0.25, i % 2 ? 1.5 : -1.5)}
            className="rounded-2xl border-[3px] border-black px-3 py-2 text-[13px] font-bold text-black"
            style={{ background: '#7CF29A', boxShadow: HARD(3) }}
          >
            🟢 {f}
          </motion.div>
        ))}
        {p.redFlags.map((f, i) => (
          <motion.div
            key={`r${i}`}
            {...slam(0.5 + (p.greenFlags.length + i) * 0.25, i % 2 ? -1.5 : 1.5)}
            className="rounded-2xl border-[3px] border-black px-3 py-2 text-[13px] font-bold text-white"
            style={{ background: C.red, boxShadow: HARD(3) }}
          >
            🚩 {f}
          </motion.div>
        ))}
      </div>
    ),
  });

  if (p.bestPartner || p.nemesis || p.favoriteVictim) {
    const rows = [
      p.bestPartner && { name: p.bestPartner.name, label: 'BESTIE IN-GAME 🫶', line: `WR ${p.bestPartner.winRate}% kalau satu tim. jodoh?`, bg: C.lime },
      p.nemesis && { name: p.nemesis.name, label: 'MUSUH BEBUYUTAN 😤', line: `lu kalah ${p.nemesis.losses}/${p.nemesis.games}x lawan dia. trauma ya?`, bg: C.red },
      p.favoriteVictim && { name: p.favoriteVictim.name, label: 'LANGGANAN DIBANTAI 😈', line: `lu menang ${p.favoriteVictim.wins}/${p.favoriteVictim.games}x lawan dia. kasian 😭`, bg: C.yellow },
    ].filter(Boolean) as { name: string; label: string; line: string; bg: string }[];
    S.push({
      key: 'p-rivals',
      bg: C.teal,
      light: true,
      pattern: 'dots',
      render: () => (
        <div className="flex h-full flex-col justify-center gap-4 px-5">
          <div>
            <Sticker bg="#000" color={C.teal} rotate={-3} delay={0.1} size="sm">
              KAWAN & LAWAN
            </Sticker>
            <Headline delay={0.2} size={32} className="mt-2">
              circle lu di Land of Dawn
            </Headline>
          </div>
          {rows.map((r, i) => (
            <motion.div
              key={r.label}
              {...slam(0.5 + i * 0.35, i % 2 ? 2 : -2)}
              className="flex items-center gap-3 rounded-2xl border-[3px] border-black p-2.5 text-black"
              style={{ background: r.bg, boxShadow: HARD(4) }}
            >
              <Photo name={r.name} size={64} round />
              <div className="min-w-0" style={BODY}>
                <div className="text-[10px]" style={DISPLAY}>
                  {r.label}
                </div>
                <div className="truncate text-lg uppercase" style={DISPLAY}>
                  {r.name}
                </div>
                <div className="text-xs font-bold">{r.line}</div>
              </div>
            </motion.div>
          ))}
        </div>
      ),
    });
  }

  if (p.quote) {
    const q = p.quote;
    S.push({
      key: 'p-quote',
      bg: C.red,
      pattern: 'stripes',
      sound: [{ name: 'boom', at: 400 }],
      render: () => (
        <div className="flex h-full flex-col justify-center px-5">
          <Sticker bg="#000" color={C.lime} rotate={-3} delay={0.1} size="sm">
            CASTER AI PERNAH BILANG…
          </Sticker>
          <Headline delay={0.2} color="#fff" size={30} className="mt-2">
            soal lu, tanpa sensor 🎙️
          </Headline>
          <div className="mt-6">
            <CasterCard q={q} delay={0.5} big />
          </div>
          <div className="mt-6">
            <Sticker bg={C.yellow} rotate={2} delay={2.5} size="sm">
              {q.twist || /coklat|badut|atm|kacamata|beban|sedekah|minion/i.test(q.text) ? 'caster ga ada akhlak 😭' : 'caster lagi baik hati nih 🥹'}
            </Sticker>
          </div>
          <EmojiBurst emojis={['🎙️', '😭', '💀']} delay={3} originY="85%" count={10} />
        </div>
      ),
    });
  }

  // Receipt summary
  S.push({
    key: 'p-summary',
    bg: C.lime,
    light: true,
    pattern: 'grid',
    duration: 11000,
    sound: [{ name: 'ding', at: 600 }],
    render: () => (
      <div className="flex h-full flex-col items-center justify-center px-6">
        <motion.div
          initial={{ y: -420 }}
          animate={{ y: 0 }}
          transition={{ delay: 0.2, duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
          className="w-full border-[3px] border-black bg-[#FFFDF5] px-4 pb-3 pt-4 text-black"
          style={{
            boxShadow: HARD(6),
            fontFamily: "ui-monospace, 'SFMono-Regular', Menlo, monospace",
            clipPath: 'polygon(0 0,100% 0,100% calc(100% - 8px),95% 100%,90% calc(100% - 8px),85% 100%,80% calc(100% - 8px),75% 100%,70% calc(100% - 8px),65% 100%,60% calc(100% - 8px),55% 100%,50% calc(100% - 8px),45% 100%,40% calc(100% - 8px),35% 100%,30% calc(100% - 8px),25% 100%,20% calc(100% - 8px),15% 100%,10% calc(100% - 8px),5% 100%,0 calc(100% - 8px))',
          }}
        >
          <div className="text-center">
            <div className="text-[15px]" style={DISPLAY}>
              STRUK SEASON {p.seasonLabel}
            </div>
            <div className="text-[10px] opacity-60">LAGA AMAL PANTOS · #{p.matches}{p.rank}{p.medals.MVP}</div>
          </div>
          <div className="mt-2 flex items-center gap-2 border-y border-dashed border-black py-2">
            <Photo name={p.name} size={44} round />
            <div className="min-w-0">
              <div className="truncate text-sm font-bold uppercase">{p.name}</div>
              <div className="truncate text-[10px] opacity-70">{p.persona.title}</div>
            </div>
          </div>
          <div className="mt-2 space-y-0.5 text-[12px]">
            {[
              ['MATCH', p.matches],
              ['MENANG / KALAH', `${p.wins} / ${p.losses}`],
              ['WIN RATE', `${p.winRate}%`],
              ['MVP 👑', p.medals.MVP],
              ['COKLAT 🍫', p.medals.Coklat],
              ['RATA SKOR', p.avgScore],
              ['HERO ANDALAN', topHero || '-'],
              ['RANK KLASEMEN', `#${p.rank}/${p.rankOf}`],
            ].map(([l, v]) => (
              <div key={String(l)} className="flex justify-between gap-2">
                <span>{l}</span>
                <span className="truncate font-bold">{v}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between border-t border-dashed border-black pt-2 text-[15px] font-bold">
            <span>TOTAL AURA</span>
            <span>
              {p.aura >= 0 ? '+' : ''}
              {p.aura.toLocaleString('id-ID')}
            </span>
          </div>
          <div className="mt-2 text-center text-[10px] leading-snug opacity-75">{p.persona.description}</div>
          <div className="mt-2 flex h-8 items-end justify-center gap-[2px]">
            {Array.from({ length: 38 }, (_, i) => (
              <div key={i} className="bg-black" style={{ width: (i * 7) % 3 === 0 ? 3 : 1, height: 20 + ((i * 13) % 12) }} />
            ))}
          </div>
          <div className="mt-1 text-center text-[9px] opacity-60">terima kasih sudah gendong / digendong 🫶</div>
        </motion.div>
        <div className="mt-5">
          <Sticker bg={C.pink} rotate={-3} delay={1.4}>
            screenshot & pamerin 📸
          </Sticker>
        </div>
      </div>
    ),
  });

  return S;
}

// ---------------------------------------------------------------------------
// Background layer
// ---------------------------------------------------------------------------

const PATTERNS: Record<string, (light?: boolean) => React.CSSProperties> = {
  dots: (light) => ({
    backgroundImage: `radial-gradient(${light ? '#0000001f' : '#ffffff22'} 1.6px, transparent 1.6px)`,
    backgroundSize: '18px 18px',
  }),
  grid: (light) => ({
    backgroundImage: `linear-gradient(${light ? '#00000014' : '#ffffff12'} 1px, transparent 1px), linear-gradient(90deg, ${light ? '#00000014' : '#ffffff12'} 1px, transparent 1px)`,
    backgroundSize: '26px 26px',
  }),
  stripes: (light) => ({
    backgroundImage: `repeating-linear-gradient(135deg, ${light ? '#00000012' : '#ffffff10'} 0 10px, transparent 10px 22px)`,
  }),
  none: () => ({}),
};

const SlideBackground: React.FC<{ slide: Pick<SlideDef, 'key' | 'bg' | 'bgHero' | 'pattern' | 'light'> }> = ({ slide }) => {
  const media = useContext(MediaCtx);
  const custom =
    media.backgrounds[slide.key] || WRAPPED_SLIDE_BACKGROUNDS[slide.key] || media.backgrounds.default || WRAPPED_DEFAULT_BACKGROUND;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" style={{ background: slide.bg }}>
      {custom ? (
        <>
          <FallbackImg srcs={[wrappedMediaUrl(custom), custom]} alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0" style={{ background: `${slide.bg}99` }} />
        </>
      ) : slide.bgHero ? (
        <motion.div
          className="absolute -right-16 top-[30%] h-72 w-72 overflow-hidden rounded-[40px] opacity-[0.16] grayscale"
          initial={{ rotate: 25, scale: 1.3 }}
          animate={{ rotate: 12, scale: 1 }}
          transition={{ duration: 5, ease: 'easeOut' }}
        >
          <FallbackImg srcs={heroSrcs(slide.bgHero)} alt="" className="h-full w-full object-cover" />
        </motion.div>
      ) : null}
      <div className="absolute inset-0" style={PATTERNS[slide.pattern || 'dots'](slide.light)} />
      {/* floating doodles */}
      <motion.div
        className="absolute left-[8%] top-[22%] text-2xl opacity-40"
        animate={{ y: [0, -10, 0], rotate: [0, 12, 0] }}
        transition={{ duration: 3, repeat: Infinity }}
      >
        ✦
      </motion.div>
      <motion.div
        className="absolute bottom-[18%] right-[10%] text-3xl opacity-40"
        animate={{ y: [0, 12, 0], rotate: [0, -15, 0] }}
        transition={{ duration: 4, repeat: Infinity }}
      >
        ✺
      </motion.div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// End screen: pick a player
// ---------------------------------------------------------------------------

const PlayerPicker: React.FC<{
  players: { name: string; matches: number }[];
  highlight?: string;
  onPick: (name: string) => void;
  onReplay: () => void;
  onClose: () => void;
  seasonLabel: string;
}> = ({ players, highlight, onPick, onReplay, onClose, seasonLabel }) => (
  <div className="flex h-full flex-col px-4 pb-5 pt-[72px]" style={BODY}>
    <div className="text-center">
      <Sticker bg="#000" color={C.lime} rotate={-3} delay={0.1} size="sm">
        {seasonLabel} WRAPPED
      </Sticker>
      <Headline delay={0.2} size={34} className="mt-2">
        sekarang giliran lu 🫵
      </Headline>
      <p className="mt-1 text-xs font-bold text-black/60">pilih nama, liat aib… eh, prestasinya</p>
    </div>
    {highlight && players.some((p) => p.name.toLowerCase() === highlight.toLowerCase()) && (
      <motion.button
        {...slam(0.4, -1)}
        onClick={() => onPick(highlight)}
        className="mt-4 flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-[3px] border-black py-3 text-sm text-black active:translate-y-0.5"
        style={{ ...DISPLAY, background: C.pink, boxShadow: HARD(4) }}
      >
        <Play size={16} /> TONTON WRAPPED GUE
      </motion.button>
    )}
    <div className="no-scrollbar mt-4 grid flex-1 grid-cols-3 content-start gap-2.5 overflow-y-auto px-1 pb-2 pt-1">
      {players.map((p, i) => (
        <motion.button
          key={p.name}
          {...rise(0.3 + Math.min(i, 12) * 0.04)}
          onClick={() => onPick(p.name)}
          className="flex cursor-pointer flex-col items-center rounded-2xl border-[3px] border-black bg-white p-2 active:translate-y-0.5"
          style={{ boxShadow: HARD(3) }}
        >
          <Photo name={p.name} size={50} round />
          <span className="mt-1 w-full truncate text-[11px] font-bold text-black">{p.name}</span>
          <span className="text-[9px] text-black/50">{p.matches} match</span>
        </motion.button>
      ))}
    </div>
    <div className="mt-3 flex gap-2">
      <button
        onClick={onReplay}
        className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border-[3px] border-black bg-white py-2.5 text-xs text-black"
        style={{ ...DISPLAY, boxShadow: HARD(3) }}
      >
        <RotateCcw size={14} /> PUTAR ULANG
      </button>
      <button
        onClick={onClose}
        className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border-[3px] border-black bg-black py-2.5 text-xs text-white"
        style={{ ...DISPLAY, boxShadow: HARD(3, C.pink) }}
      >
        <X size={14} /> UDAHAN
      </button>
    </div>
  </div>
);

// ---------------------------------------------------------------------------
// Player shell
// ---------------------------------------------------------------------------

export interface SeasonWrappedProps {
  season: LagaAmalSeasonData;
  /** Matches of THIS season only. */
  matches: Match[];
  /** Logged-in player's name, used for the "Wrapped Gue" shortcut. */
  currentPlayerName?: string;
  /** Jump straight into one player's personal Wrapped. */
  initialPlayer?: string;
  /** Start at the "pick a player" screen (also used when initialPlayer has no matches this season). */
  initialPicker?: boolean;
  /** YouTube links (admin-set) used as background music; played by a hidden player. */
  youtubeLinks?: string[];
  /** Admin-set backgrounds / player photos. */
  media?: WrappedMedia;
  /** mp3s uploaded by the admin (Firestore) — played before YouTube links. */
  songs?: WrappedSong[];
  onClose: () => void;
}

const ShareOverlay: React.FC<{
  open: boolean;
  exp: ExportState | null;
  canVideo: boolean;
  canShareFile: boolean;
  onVideo: () => void;
  onText: () => void;
  onCloseSheet: () => void;
  onCancel: () => void;
  onShare: () => void;
  onDownload: () => void;
  /** music hint under the video button (e.g. YouTube can't be recorded) */
  musicNote?: string;
}> = ({ open, exp, canVideo, canShareFile, musicNote, onVideo, onText, onCloseSheet, onCancel, onShare, onDownload }) => {
  const card = 'w-full max-w-[340px] rounded-3xl border-[3px] border-black p-5 text-black';
  const bigBtn =
    'flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-[3px] border-black px-4 py-3 text-[15px] uppercase disabled:cursor-not-allowed disabled:opacity-50';
  return (
    <div
      className="fixed inset-0 z-[230] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      style={BODY}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => !exp && onCloseSheet()}
    >
      {!exp && open && (
        <div className={card} style={{ background: C.cream, boxShadow: HARD(6) }} onClick={(e) => e.stopPropagation()}>
          <div className="mb-1 text-xl uppercase" style={DISPLAY}>
            share wrapped 📤
          </div>
          <p className="mb-4 text-sm font-bold text-black/60">mau pamer pake apa nih?</p>
          <button
            onClick={onVideo}
            disabled={!canVideo}
            className={bigBtn}
            style={{ ...DISPLAY, background: C.lime, boxShadow: HARD(4) }}
          >
            <Clapperboard size={18} /> bikin video
          </button>
          <p className="mb-3 mt-1.5 text-center text-[11px] font-bold text-black/55">
            {canVideo ? 'jadi file video, langsung share ke WA / IG / TikTok (±1 menit)' : 'browser ini belum bisa bikin video 😭'}
          </p>
          {canVideo && musicNote && (
            <p className="-mt-1.5 mb-3 text-center text-[10.5px] font-bold leading-snug text-black/45">{musicNote}</p>
          )}
          <button onClick={onText} className={bigBtn} style={{ ...DISPLAY, background: '#fff', boxShadow: HARD(4) }}>
            <Share2 size={18} /> share teks aja
          </button>
          <button onClick={onCloseSheet} className="mt-3 w-full cursor-pointer text-sm font-bold text-black/60 underline">
            gajadi
          </button>
        </div>
      )}

      {exp && (exp.phase === 'render' || exp.phase === 'snap' || exp.phase === 'rec') && (
        <div className={card} style={{ background: C.yellow, boxShadow: HARD(6) }} onClick={(e) => e.stopPropagation()}>
          <div className="text-xl uppercase" style={DISPLAY}>
            lagi masak video 🍳
          </div>
          <p className="mt-1 text-sm font-bold">{exp.label}</p>
          <div className="mt-4 h-5 overflow-hidden rounded-full border-[3px] border-black bg-white">
            <div
              className="h-full transition-[width] duration-300"
              style={{
                width: `${Math.round((exp.phase === 'rec' ? 0.35 + exp.p * 0.65 : exp.phase === 'snap' ? 0.05 + exp.p * 0.3 : 0.02) * 100)}%`,
                background: C.pink,
              }}
            />
          </div>
          <p className="mt-3 text-[12px] font-bold text-black/70">
            jangan ditutup / pindah tab dulu ya, videonya direkam real-time bareng lagunya ⏳
          </p>
          <button onClick={onCancel} className="mt-3 w-full cursor-pointer text-sm font-bold text-black/60 underline">
            batal
          </button>
        </div>
      )}

      {exp?.phase === 'done' && (
        <div className={card} style={{ background: C.cream, boxShadow: HARD(6) }} onClick={(e) => e.stopPropagation()}>
          <div className="mb-3 text-xl uppercase" style={DISPLAY}>
            videonya jadi! 🔥
          </div>
          <video
            src={exp.url}
            className="mx-auto max-h-[46vh] rounded-2xl border-[3px] border-black bg-black"
            style={{ aspectRatio: '9 / 16' }}
            controls
            playsInline
            autoPlay
            loop
          />
          <div className="mt-4 space-y-2">
            {canShareFile && (
              <button onClick={onShare} className={bigBtn} style={{ ...DISPLAY, background: C.lime, boxShadow: HARD(4) }}>
                <Share2 size={18} /> share video
              </button>
            )}
            <button onClick={onDownload} className={bigBtn} style={{ ...DISPLAY, background: '#fff', boxShadow: HARD(4) }}>
              <Download size={18} /> download ({exp.ext})
            </button>
          </div>
          {exp.ext === 'webm' && (
            <p className="mt-2 text-center text-[11px] font-bold text-black/55">
              format webm — kalau IG / WA nolak, buka di Chrome HP atau convert ke mp4 dulu
            </p>
          )}
          <button onClick={onCancel} className="mt-3 w-full cursor-pointer text-sm font-bold text-black/60 underline">
            tutup
          </button>
        </div>
      )}

      {exp?.phase === 'error' && (
        <div className={card} style={{ background: C.red, boxShadow: HARD(6) }} onClick={(e) => e.stopPropagation()}>
          <div className="text-xl uppercase text-white" style={DISPLAY}>
            yah gagal 💀
          </div>
          <p className="mt-2 text-sm font-bold text-white/90">Videonya gagal dibuat. Coba lagi, atau pakai Chrome terbaru.</p>
          <p className="mt-1 break-words text-[11px] text-white/70">{exp.message}</p>
          <button onClick={onCancel} className={`${bigBtn} mt-4`} style={{ ...DISPLAY, background: '#fff', boxShadow: HARD(4) }}>
            oke
          </button>
        </div>
      )}
    </div>
  );
};

/** Renders every slide off-screen at its final state so it can be snapshotted for the video. */
const ExportStage: React.FC<{ slides: SlideDef[]; onReady: (els: HTMLElement[]) => void }> = ({ slides, onReady }) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const done = useRef(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await (document as Document & { fonts?: FontFaceSet }).fonts?.ready;
      } catch {
        /* ignore */
      }
      // longest entrance animation (chat bubbles, count-ups) settles in ~5s
      await new Promise((r) => window.setTimeout(r, 5200));
      if (rootRef.current) await waitForImages(rootRef.current);
      if (cancelled || done.current || !rootRef.current) return;
      done.current = true;
      onReady(Array.from(rootRef.current.children) as HTMLElement[]);
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const ctx: SlideCtx = { answered: true, onAnswer: () => undefined, exporting: true };
  return createPortal(
    <ExportCtx.Provider value>
      <div
        ref={rootRef}
        aria-hidden
        style={{ position: 'fixed', left: -12000, top: 0, width: 360, pointerEvents: 'none', zIndex: -1 }}
      >
        {slides.map((sl, i) => (
          <div key={i} className="relative overflow-hidden" style={{ width: 360, height: 640, ...BODY }}>
            <SlideBackground slide={sl} />
            <div className="relative h-full pb-5 pt-14" style={{ color: sl.light ? '#000' : '#fff' }}>
              {sl.render(ctx)}
            </div>
          </div>
        ))}
      </div>
    </ExportCtx.Provider>,
    document.body
  );
};

type ExportState =
  | { phase: 'render' | 'snap' | 'rec'; p: number; label: string }
  | { phase: 'done'; url: string; file: File; ext: VideoResult['ext'] }
  | { phase: 'error'; message: string };

const EMPTY_MEDIA: WrappedMedia = { backgrounds: {}, playerPhotos: {} };

type Mode = { kind: 'season' } | { kind: 'player'; name: string } | { kind: 'picker' };

const AFTER_ANSWER_MS = 2600;

export const SeasonWrapped: React.FC<SeasonWrappedProps> = ({ season, matches, currentPlayerName, initialPlayer, initialPicker, youtubeLinks, media, songs = [], onClose }) => {
  const seasonData = useMemo(() => buildSeasonWrapped(season, matches), [season, matches]);
  const wrappedPlayers = useMemo(() => listWrappedPlayers(matches), [matches]);
  const [mode, setMode] = useState<Mode>(() => {
    const want = initialPlayer?.trim().toLowerCase();
    const found = want ? wrappedPlayers.find((p) => p.name.trim().toLowerCase() === want) : undefined;
    if (found) return { kind: 'player', name: found.name };
    if (initialPicker || initialPlayer) return { kind: 'picker' };
    return { kind: 'season' };
  });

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
  // explicit pause (button / space) also pauses the music; hold-to-pause only freezes the slide
  const [hardPaused, setHardPaused] = useState(false);
  const [answered, setAnswered] = useState(false);
  const [soundOn, setSoundOn] = useState(sfxEnabled());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  // own songs (playlist) first; built-in phonk beat when none is set or a file fails to load
  const [trackIdx, setTrackIdx] = useState(() =>
    WRAPPED_MUSIC_TRACKS.length ? Math.floor(Math.random() * WRAPPED_MUSIC_TRACKS.length) : 0
  );
  const [fileFailed, setFileFailed] = useState(false);
  // 1) mp3s uploaded in the admin panel — they work on every network, so they come first
  const [songIdx, setSongIdx] = useState(() => Math.floor(Math.random() * 1000));
  const [deadSongs, setDeadSongs] = useState<string[]>([]);
  const liveSongs = songs.filter((x) => !deadSongs.includes(x.id));
  const useSongs = liveSongs.length > 0;
  const curSong = useSongs ? liveSongs[songIdx % liveSongs.length] : undefined;
  const [songSrc, setSongSrc] = useState<{ id: string; url: string } | null>(null);
  const markSongDead = (id: string) => setDeadSongs((d) => (d.includes(id) ? d : [...d, id]));
  useEffect(() => {
    if (!curSong) return;
    let cancelled = false;
    getWrappedSongUrl(curSong)
      .then((url) => !cancelled && setSongSrc({ id: curSong.id, url }))
      .catch(() => !cancelled && markSongDead(curSong.id));
    return () => {
      cancelled = true;
    };
  }, [curSong?.id]);
  const songTrack: WrappedTrack | undefined =
    curSong && songSrc?.id === curSong.id ? { src: songSrc.url, title: curSong.title, start: curSong.start, volume: 0.7 } : undefined;
  const songLoading = useSongs && !songTrack;
  // 2) YouTube links; when every link fails we drop to the file playlist / beat
  const ytTracks = useMemo(() => parseYoutubeLinks(youtubeLinks), [youtubeLinks]);
  const [ytDead, setYtDead] = useState(false);
  const useYt = !useSongs && ytTracks.length > 0 && !ytDead;
  // 3) mp3s listed in wrappedAssets.ts, 4) built-in beat
  const track: WrappedTrack | undefined = useSongs ? songTrack : fileFailed ? undefined : WRAPPED_MUSIC_TRACKS[trackIdx];
  const [ytPlaying, setYtPlaying] = useState(false);
  const [ytTitle, setYtTitle] = useState('');
  const ytPlayingRef = useRef(false);
  ytPlayingRef.current = ytPlaying;
  const stallTimer = useRef(0);

  const resetProgress = () => {
    progressRef.current = 0;
    setProgress(0);
    setAnswered(false);
  };

  useEffect(() => {
    resetProgress();
    setIndex(0);
  }, [mode]);

  const next = useCallback(() => {
    resetProgress();
    setIndex((i) => {
      if (i + 1 >= slides.length) {
        setMode({ kind: 'picker' });
        return i;
      }
      return i + 1;
    });
  }, [slides.length]);

  const prev = useCallback(() => {
    resetProgress();
    setIndex((i) => Math.max(0, i - 1));
  }, []);

  const current = slides[index];
  const locked = Boolean(current?.interactive && !answered);
  const duration = current?.interactive ? AFTER_ANSWER_MS : current?.duration || WRAPPED_SLIDE_DURATION_MS;

  // progress timer
  useEffect(() => {
    if (!current || paused || hardPaused || locked) return;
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
  }, [current, paused, hardPaused, locked, duration, next]);

  // slide sound cues
  useEffect(() => {
    if (!current || mode.kind === 'picker') return;
    const timers: number[] = [window.setTimeout(() => sfx.whoosh(), 0)];
    (current.sound || []).forEach((s) =>
      timers.push(
        window.setTimeout(() => {
          if (s.name === 'boom' && musicOnRef.current) duckMusic();
          sfx[s.name]();
        }, s.at)
      )
    );
    return () => timers.forEach((t) => clearTimeout(t));
  }, [current, mode.kind]);

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (mode.kind === 'picker') return;
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === ' ') {
        e.preventDefault();
        setHardPaused((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, onClose, mode.kind]);

  // lock page scroll
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // background music: YouTube links (hidden player) → own mp3 playlist → built-in phonk beat
  const musicOn = soundOn && !hardPaused;
  const musicOnRef = useRef(musicOn);
  musicOnRef.current = musicOn;
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytRef = useRef<YTPlayer | null>(null);
  const ytIdxRef = useRef(0);
  const ytErrorsRef = useRef(0);
  const duckTimer = useRef(0);

  const duckMusic = () => {
    wrappedBeat.duck(1);
    const yt = ytRef.current;
    const a = audioRef.current;
    if (yt) yt.setVolume(25);
    if (a) a.volume = (track?.volume ?? 0.6) * 0.4;
    window.clearTimeout(duckTimer.current);
    duckTimer.current = window.setTimeout(() => {
      ytRef.current?.setVolume(75);
      if (audioRef.current) audioRef.current.volume = track?.volume ?? 0.6;
    }, 950);
  };

  // create the hidden YouTube player once
  useEffect(() => {
    if (!useYt || !ytHostRef.current) return;
    let cancelled = false;
    let readyTimer = 0;
    let player: YTPlayer | null = null;
    const host = ytHostRef.current;
    const mountEl = document.createElement('div');
    host.appendChild(mountEl);
    ytIdxRef.current = Math.floor(Math.random() * ytTracks.length);
    ytErrorsRef.current = 0;

    const playIdx = (p: YTPlayer, i: number) => {
      const t = ytTracks[i];
      ytIdxRef.current = i;
      setYtTitle('');
      p.loadVideoById({ videoId: t.id, startSeconds: t.start });
    };
    const advance = (p: YTPlayer) => playIdx(p, (ytIdxRef.current + 1) % ytTracks.length);

    loadYoutubeApi()
      .then((YT) => {
        if (cancelled) return;
        const first = ytTracks[ytIdxRef.current];
        readyTimer = window.setTimeout(() => !cancelled && setYtDead(true), 12000);
        // the player's methods only exist after onReady — expose it to the rest of the component then
        player = new YT.Player(mountEl, {
          width: 200,
          height: 200,
          videoId: first.id,
          playerVars: {
            autoplay: 1,
            start: first.start,
            controls: 0,
            disablekb: 1,
            playsinline: 1,
            modestbranding: 1,
            rel: 0,
            fs: 0,
            iv_load_policy: 3,
            origin: window.location.origin,
          },
          events: {
            onReady: (e) => {
              window.clearTimeout(readyTimer);
              if (cancelled) return;
              ytRef.current = e.target;
              e.target.setVolume(75);
              if (musicOnRef.current) {
                e.target.unMute();
                e.target.playVideo();
              } else e.target.pauseVideo();
            },
            onStateChange: (e) => {
              if (e.data === YT_STATE.PLAYING) {
                ytErrorsRef.current = 0;
                if (!musicOnRef.current) {
                  e.target.pauseVideo();
                  return;
                }
                setYtPlaying(true);
                const title = e.target.getVideoData?.()?.title;
                if (title) setYtTitle(title);
              } else if (e.data === YT_STATE.ENDED) {
                setYtPlaying(false);
                advance(e.target);
              } else if (e.data === YT_STATE.PAUSED || e.data === YT_STATE.UNSTARTED) {
                setYtPlaying(false);
              }
            },
            onError: (e) => {
              // 2 bad id, 5 html5 error, 100 removed/private, 101/150 embedding disabled by owner
              console.warn('[wrapped] YouTube error', e.data, ytTracks[ytIdxRef.current]?.url);
              ytErrorsRef.current += 1;
              setYtPlaying(false);
              if (ytErrorsRef.current >= ytTracks.length) setYtDead(true);
              else advance(e.target);
            },
          },
        });
      })
      .catch(() => !cancelled && setYtDead(true));

    return () => {
      cancelled = true;
      window.clearTimeout(readyTimer);
      try {
        player?.destroy();
      } catch {
        /* already gone */
      }
      ytRef.current = null;
      setYtPlaying(false);
      host.innerHTML = '';
    };
  }, [useYt, ytTracks]);

  // play / pause whichever source is active
  useEffect(() => {
    const a = audioRef.current;
    if (songLoading) {
      wrappedBeat.stop();
      a?.pause();
    } else if (useYt) {
      wrappedBeat.stop();
      a?.pause();
      const yt = ytRef.current;
      if (!yt) return;
      try {
        if (musicOn) {
          yt.unMute();
          yt.playVideo();
        } else yt.pauseVideo();
      } catch {
        /* player not ready yet — onReady handles it */
      }
    } else if (track) {
      wrappedBeat.stop();
      if (!a) return;
      if (musicOn) a.play().catch(() => undefined);
      else a.pause();
    } else {
      if (musicOn) wrappedBeat.start();
      else wrappedBeat.stop();
    }
  }, [musicOn, track, useYt, songLoading]);
  useEffect(
    () => () => {
      wrappedBeat.stop();
      window.clearTimeout(duckTimer.current);
      window.clearTimeout(stallTimer.current);
    },
    []
  );
  // browsers (esp. iOS) only start sound inside a tap — retry on every tap until it's playing
  const unlockAudio = () => {
    wrappedBeat.resume();
    if (!musicOnRef.current) return;
    const yt = ytRef.current;
    if (useYt && yt && !ytPlaying) {
      try {
        yt.unMute();
        yt.playVideo();
      } catch {
        /* not ready */
      }
      // stalled without an error (network / YouTube refusing quietly) → fall back to the beat
      if (!stallTimer.current)
        stallTimer.current = window.setTimeout(() => {
          stallTimer.current = 0;
          if (!ytPlayingRef.current && musicOnRef.current) setYtDead(true);
        }, 8000);
    }
    const a = audioRef.current;
    if (a && track && !useYt && a.paused) a.play().catch(() => undefined);
  };
  const nextTrack = () => {
    if (useSongs && liveSongs.length > 1) setSongIdx((i) => i + 1);
    else if (!useSongs && WRAPPED_MUSIC_TRACKS.length > 1) setTrackIdx((i) => (i + 1) % WRAPPED_MUSIC_TRACKS.length);
    else if (audioRef.current) {
      audioRef.current.currentTime = track?.start || 0;
      void audioRef.current.play().catch(() => undefined);
    }
  };
  const nowPlaying = songLoading
    ? 'lagi muat lagu… ⏳'
    : useYt
    ? ytPlaying
      ? ytTitle || 'lagu YouTube'
      : 'tap layar buat nyalain lagu 👆'
    : track
      ? track.title || track.src.split('/').pop()
      : 'Laga Amal Phonk (original)';

  // tap / hold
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

  const onAnswer = useCallback((correct: boolean) => {
    if (correct) sfx.ding();
    else sfx.buzz();
    progressRef.current = 0;
    setProgress(0);
    setAnswered(true);
  }, []);

  const share = async () => {
    const lines =
      mode.kind === 'player' && playerData
        ? [
            `🎬 Laga Amal ${playerData.seasonLabel} Wrapped — ${playerData.name}`,
            `persona: ${playerData.persona.title}`,
            `${playerData.matches} match · WR ${playerData.winRate}% · ${playerData.medals.MVP} MVP · ${playerData.medals.Coklat} Coklat 🍫`,
            `aura: ${playerData.aura >= 0 ? '+' : ''}${playerData.aura} ✨`,
          ]
        : [
            `🎬 Laga Amal ${seasonData.seasonLabel} Wrapped`,
            seasonData.mvpKing ? `👑 Raja MVP: ${seasonData.mvpKing.name} (${seasonData.mvpKing.value} MVP)` : '',
            seasonData.winRateKing ? `🍀 Jimat Hoki: ${seasonData.winRateKing.name} (${seasonData.winRateKing.value}%)` : '',
            seasonData.rajaCoklat ? `🍫 Raja Coklat: ${seasonData.rajaCoklat.name} (${seasonData.rajaCoklat.value}x) 💀` : '',
            seasonData.topHeroes[0] ? `🔥 Hero paling di-spam: ${seasonData.topHeroes[0].hero}` : '',
          ];
    const text = lines.filter(Boolean).join('\n');
    try {
      if (navigator.share) await navigator.share({ text, url: window.location.href });
      else {
        await navigator.clipboard.writeText(`${text}\n${window.location.href}`);
        alert('Ringkasan Wrapped disalin ke clipboard! 📋');
      }
    } catch {
      /* cancelled */
    }
  };

  // ---- share as video ----
  const [shareOpen, setShareOpen] = useState(false);
  const [exp, setExp] = useState<ExportState | null>(null);
  const cancelRef = useRef({ cancelled: false });
  const exportSlides = useMemo(
    () => (mode.kind === 'player' && playerData ? slides : buildSeasonSlides(seasonData)),
    [mode.kind, playerData, slides, seasonData]
  );
  const videoTitle =
    mode.kind === 'player' && playerData
      ? `${playerData.name} · Laga Amal ${playerData.seasonLabel} Wrapped`
      : `Laga Amal ${seasonData.seasonLabel} Wrapped`;

  const startVideo = () => {
    setShareOpen(false);
    setHardPaused(true);
    cancelRef.current = { cancelled: false };
    setExp({ phase: 'render', p: 0, label: 'nyiapin slide…' });
  };
  const onStageReady = async (els: HTMLElement[]) => {
    const signal = cancelRef.current;
    try {
      const frames = [];
      for (let i = 0; i < els.length; i++) {
        if (signal.cancelled) return;
        setExp({ phase: 'snap', p: i / els.length, label: `motret slide ${i + 1}/${els.length} 📸` });
        const boom = Boolean(exportSlides[i]?.sound?.some((x) => x.name === 'boom'));
        try {
          const { canvas, layers, counts } = await snapshotLayers(els[i]);
          const first = i === 0;
          const last = i === els.length - 1;
          const base = first ? 3 : last ? 3.6 : 2.7;
          const animated = layers.length || counts.length;
          const seconds = animated ? Math.min(6.5, Math.max(base, slideAnimationEnd(layers, counts) + 1.7)) : base;
          frames.push({ canvas, layers, counts, boom, seconds });
        } catch {
          frames.push({ canvas: await snapshotSlide(els[i]), boom });
        }
      }
      if (signal.cancelled) return;
      setExp({ phase: 'rec', p: 0, label: 'ngerekam video 🎬' });
      const res = await recordSlides(frames, {
        title: videoTitle,
        song: songTrack ? { url: songTrack.src, start: songTrack.start || 0 } : undefined,
        signal,
        onProgress: (p) => setExp({ phase: 'rec', p, label: 'ngerekam video 🎬' }),
      });
      if (signal.cancelled) return;
      const safe = videoTitle.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
      const file = new File([res.blob], `${safe}.${res.ext}`, { type: res.blob.type });
      setExp({ phase: 'done', url: URL.createObjectURL(res.blob), file, ext: res.ext });
    } catch (e) {
      console.error('[wrapped] video export failed', e);
      if (!signal.cancelled) setExp({ phase: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  };
  const closeExport = () => {
    cancelRef.current.cancelled = true;
    if (exp?.phase === 'done') URL.revokeObjectURL(exp.url);
    setExp(null);
    setHardPaused(false);
  };
  const downloadVideo = () => {
    if (exp?.phase !== 'done') return;
    const a = document.createElement('a');
    a.href = exp.url;
    a.download = exp.file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  const canShareFile = exp?.phase === 'done' && Boolean(navigator.canShare?.({ files: [exp.file] }));
  const shareVideo = async () => {
    if (exp?.phase !== 'done') return;
    try {
      await navigator.share({ files: [exp.file], title: videoTitle, text: `🎬 ${videoTitle}` });
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') downloadVideo();
    }
  };

  const light = mode.kind === 'picker' ? true : Boolean(current?.light);
  const hudInk = light ? 'text-black' : 'text-white';
  const barBg = light ? 'bg-black/20' : 'bg-white/25';
  const barFill = light ? 'bg-black' : 'bg-white';
  const seasonHasData = matches.length > 0;
  const btn = `cursor-pointer rounded-full p-1.5 ${hudInk} ${light ? 'hover:bg-black/10' : 'hover:bg-white/15'}`;

  return (
    <MediaCtx.Provider value={media || EMPTY_MEDIA}>
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/90 backdrop-blur-sm" onPointerDownCapture={unlockAudio}>
      {exp && (exp.phase === 'render' || exp.phase === 'snap') && <ExportStage slides={exportSlides} onReady={onStageReady} />}
      {(shareOpen || exp) && (
        <ShareOverlay
          open={shareOpen}
          exp={exp}
          canVideo={videoSupported()}
          canShareFile={canShareFile}
          musicNote={
            songTrack
              ? `🎵 lagunya ikut: ${songTrack.title || 'lagu upload'}`
              : 'lagu YouTube gak bisa ikut kerekam 🙏 biar lagunya masuk video, upload mp3-nya di Atur Wrapped → Lagu'
          }
          onVideo={startVideo}
          onText={() => {
            setShareOpen(false);
            void share();
          }}
          onCloseSheet={() => setShareOpen(false)}
          onCancel={closeExport}
          onShare={shareVideo}
          onDownload={downloadVideo}
        />
      )}
      {/* hidden YouTube player — clipped to 1px, invisible, not clickable */}
      {useYt && (
        <div
          ref={ytHostRef}
          aria-hidden
          style={{ position: 'fixed', left: 0, bottom: 0, width: 1, height: 1, overflow: 'hidden', opacity: 0.01, pointerEvents: 'none', zIndex: -1 }}
        />
      )}
      {track && !useYt && (
        <audio
          key={track.src}
          ref={audioRef}
          src={track.src}
          preload="auto"
          autoPlay={musicOn}
          onLoadedMetadata={(e) => {
            const a = e.currentTarget;
            a.volume = track.volume ?? 0.6;
            if (track.start) a.currentTime = track.start;
          }}
          onEnded={nextTrack}
          onError={() => (useSongs && curSong ? markSongDead(curSong.id) : setFileFailed(true))}
        />
      )}

      {mode.kind !== 'picker' && (
        <>
          <button
            onClick={prev}
            className="absolute left-[calc(50%-260px)] top-1/2 hidden -translate-y-1/2 cursor-pointer rounded-full border-2 border-black bg-white p-2 text-black md:block"
            aria-label="Sebelumnya"
          >
            <ChevronLeft size={22} />
          </button>
          <button
            onClick={next}
            className="absolute right-[calc(50%-260px)] top-1/2 hidden -translate-y-1/2 cursor-pointer rounded-full border-2 border-black bg-white p-2 text-black md:block"
            aria-label="Berikutnya"
          >
            <ChevronRight size={22} />
          </button>
        </>
      )}

      <div
        className="relative h-[100dvh] w-full select-none overflow-hidden bg-black md:h-[min(92dvh,820px)] md:w-auto md:rounded-[28px] md:border-[3px] md:border-black"
        style={{ aspectRatio: '9 / 16', ...BODY }}
      >
        {!seasonHasData ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center" style={{ background: C.cream }}>
            <div className="text-6xl">📭</div>
            <p className="text-sm font-bold text-black">belum ada match di {season.title}. mau di-wrap pake apa bestie? 😭</p>
            <button onClick={onClose} className="cursor-pointer rounded-xl border-[3px] border-black px-5 py-2 text-sm" style={{ ...DISPLAY, background: C.lime, boxShadow: HARD(3) }}>
              TUTUP
            </button>
          </div>
        ) : mode.kind === 'picker' ? (
          <>
            <SlideBackground slide={{ key: 'outro', bg: C.yellow, pattern: 'grid', light: true }} />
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
                initial={{ opacity: 0, scale: 1.08, rotate: 1.5 }}
                animate={{ opacity: 1, scale: 1, rotate: 0 }}
                exit={{ opacity: 0, scale: 0.92, rotate: -1.5 }}
                transition={{ duration: 0.3 }}
              >
                <SlideBackground slide={current} />
                <div className="relative h-full pb-5 pt-14" style={{ color: current.light ? '#000' : '#fff' }}>
                  {current.render({ answered, onAnswer })}
                </div>
              </motion.div>
            </AnimatePresence>

            {!locked && (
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
            )}
          </>
        ) : (
          <div className="flex h-full items-center justify-center p-8 text-center text-sm font-bold" style={{ background: C.cream }}>
            data pemain ini gak ketemu di season ini 🤔
          </div>
        )}

        {/* HUD */}
        <div className="absolute inset-x-0 top-0 z-30 px-3 pt-3">
          {mode.kind !== 'picker' && slides.length > 0 && (
            <div className="flex gap-1">
              {slides.map((s, i) => (
                <div key={s.key + i} className={`h-[4px] flex-1 overflow-hidden rounded-full ${barBg}`}>
                  <div
                    className={`h-full ${barFill}`}
                    style={{ width: `${i < index ? 100 : i === index ? (locked ? 0 : progress * 100) : 0}%` }}
                  />
                </div>
              ))}
            </div>
          )}
          <div className="mt-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div
                className="flex h-7 w-7 items-center justify-center rounded-lg border-2 border-black text-[11px] text-black"
                style={{ ...DISPLAY, background: C.lime }}
              >
                {seasonData.seasonNumber || 'S'}
              </div>
              <div className={`leading-tight ${hudInk}`}>
                <div className="text-[12px] font-bold">
                  {mode.kind === 'player' ? `${mode.name} wrapped` : `Laga Amal ${seasonData.seasonLabel} Wrapped`}
                </div>
                <div className="max-w-[150px] truncate text-[10px] opacity-70">
                  {locked ? 'jawab dulu baru lanjut 👆' : hardPaused ? '⏸ dijeda' : soundOn ? `🎵 ${nowPlaying}` : seasonData.dateStr}
                </div>
              </div>
            </div>
            <div className="flex items-center">
              {mode.kind !== 'picker' && (
                <button onClick={() => setHardPaused((v) => !v)} className={btn} aria-label={hardPaused ? 'Lanjut' : 'Jeda'}>
                  {hardPaused ? <Play size={17} /> : <Pause size={17} />}
                </button>
              )}
              <button
                onClick={() => {
                  const on = !soundOn;
                  setSoundOn(on);
                  setSfxEnabled(on);
                }}
                className={btn}
                aria-label={soundOn ? 'Matikan suara' : 'Nyalakan suara'}
              >
                {soundOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
              </button>
              <button onClick={() => setShareOpen(true)} className={btn} aria-label="Bagikan">
                <Share2 size={17} />
              </button>
              <button onClick={onClose} className={btn} aria-label="Tutup">
                <X size={19} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    </MediaCtx.Provider>
  );
};

export default SeasonWrapped;
