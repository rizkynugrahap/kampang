import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Trophy,
  ClipboardList,
  UserRound,
  Swords,
  Lock,
  Unlock,
  Sparkles,
  Flame,
  Image as ImageIcon,
  History,
  Users,
  MessageSquare,
} from 'lucide-react';
import { Player, Match, Hero, LagaAmalSeasonData } from './types';
import { ScoreBanner } from './components/ScoreBanner';
import { DashboardView } from './components/DashboardView';
import { MatchHistoryView } from './components/MatchHistoryView';
import { MatchDetailModal } from './components/MatchDetailModal';
import { EditMatchSaveData } from './components/EditMatchModal';
import { PlayerModal } from './components/PlayerModal';
import { AdminInput } from './components/AdminInput';
import { PlayerProfile } from './components/PlayerProfile';
import { PlayerCrudManager } from './components/PlayerCrudManager';
import { LagaAmalView } from './components/LagaAmalView';
import { AdminLoginModal } from './components/AdminLoginModal';
import { FirestoreStatusBadge } from './components/FirestoreStatusBadge';
import { CommunityChat } from './components/CommunityChat';
import { PlaylistPlayer } from './components/PlaylistPlayer';
import { SeasonWrappedLauncher } from './components/SeasonWrappedLauncher';
import { PlayerAuthProvider } from './contexts/PlayerAuthContext';
import { PlayerAccountMenu } from './components/PlayerAccountMenu';
import {
  sendMatchResultSystemMessage,
  updateMatchResultSystemMessage,
  removeMatchResultSystemMessage,
  syncAllMatchSystemMessages,
  migratePlayerIdentity,
} from './services/chatService';
import {
  BackgroundSettingsModal,
  DEFAULT_GIT_BACKGROUND_URL,
  DEFAULT_THEME_CONFIG,
  ThemeConfig,
} from './components/BackgroundSettingsModal';
import {
  subscribeToPlayers,
  subscribeToMatches,
  subscribeToLagaAmal,
  seedAdminIfEmpty,
  fetchAllOnce,
  subscribeToBackgroundSettings,
  syncBackgroundSettingsToFirestore,
  subscribeToActiveSeason,
  syncActiveSeasonToFirestore,
  syncPlayerToFirestore,
  syncMatchToFirestore,
  syncMatchesBatchToFirestore,
  syncLagaAmalToFirestore,
  syncSeasonsBatchToFirestore,
  syncPlayersBatchToFirestore,
  deleteLagaAmalFromFirestore,
  deleteMatchFromFirestore,
  deleteMatchesBatchFromFirestore,
  deletePlayerFromFirestore,
} from './services/firestoreSync';
import { MLBB_HEROES } from './constants/heroes';
import {
  buildPlayersFromSeason,
  applyMatchToSeason,
  recalculateSeasonStats,
  rebuildSeasonFromMatches,
  revertMatchFromSeason,
  EMPTY_SEASON,
  sortSeasonsDescending,
} from './utils/seasonCalculations';
import { saveCustomPlayerAvatar, normalizeImageUrl, registerKnownPlayerAvatars } from './constants/playerAvatars';
import { generateHeuristicMatchAnalysis } from './utils/matchAnalysis';
import { generateHeuristicPlayerJulukan } from './utils/julukan';
import { getPlayerTopHeroes } from './utils/stats';
import { sanitizeMatches, isSameMatch, isSameSeason } from './utils/matchSequence';
import { buildMatchRowId } from './utils/matchRowId';
import { safeSetItem, safeGetItem, safeRemoveItem } from './utils/storage';

type ActiveTab = 'dashboard' | 'matchHistory' | 'lagaAmal' | 'chat' | 'admin' | 'profile' | 'players';

export default function App() {
  const [tab, setTab] = useState<ActiveTab>('dashboard');

  // Multi-season state (primary source of truth from database, kept sorted descending)
  const [seasons, setSeasons] = useState<LagaAmalSeasonData[]>(() => {
    const saved = safeGetItem('pantos_seasons_cache');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return sortSeasonsDescending(parsed);
      } catch (e) {
        console.warn('Failed to parse seasons cache:', e);
      }
    }
    return [];
  });

  const [activeSeasonId, setActiveSeasonId] = useState<string>(() => {
    return safeGetItem('pantos_active_season_id') || '';
  });

  const [selectedSeasonId, setSelectedSeasonId] = useState<string>(() => {
    return safeGetItem('pantos_active_season_id') || '';
  });

  // Active season resolved: prioritize selected view, then activeSeasonId, then isActive tag, then first season
  const activeSeason = useMemo(() => {
    if (seasons.length === 0) return EMPTY_SEASON;
    return (
      seasons.find((s) => s.id === selectedSeasonId) ||
      seasons.find((s) => s.id === activeSeasonId) ||
      seasons.find((s) => s.isActive) ||
      seasons[0]
    );
  }, [seasons, selectedSeasonId, activeSeasonId]);

  // Keep activeSeasonId and selectedSeasonId in sync when seasons list loads
  useEffect(() => {
    if (seasons.length > 0) {
      if (!activeSeasonId) {
        const foundActive = seasons.find((s) => s.isActive)?.id || seasons[0].id;
        setActiveSeasonId(foundActive);
        safeSetItem('pantos_active_season_id', foundActive);
        if (!selectedSeasonId) {
          setSelectedSeasonId(foundActive);
        }
      } else if (!selectedSeasonId) {
        setSelectedSeasonId(activeSeasonId);
      }
    }
  }, [seasons, activeSeasonId, selectedSeasonId]);

  // Deduplicate and sanitize player roster ensuring unique IDs and unique names
  const deduplicatePlayers = (playerList: Player[]): Player[] => {
    if (!Array.isArray(playerList)) return [];
    const seenNames = new Set<string>();
    const seenIds = new Set<string | number>();
    const result: Player[] = [];
    let maxId = 0;

    for (const p of playerList) {
      if (!p) continue;
      const nameKey = (p.name || '').trim().toLowerCase();
      if (!nameKey || seenNames.has(nameKey)) continue;
      seenNames.add(nameKey);

      const numId = typeof p.id === 'number' && !isNaN(p.id) ? p.id : parseInt(String(p.id), 10);
      if (!isNaN(numId) && numId > maxId) {
        maxId = numId;
      }
      result.push(p);
    }

    return result.map((p) => {
      let assignedId = p.id;
      if (assignedId === undefined || assignedId === null || seenIds.has(assignedId)) {
        maxId += 1;
        assignedId = maxId;
      }
      seenIds.add(assignedId);
      return {
        ...p,
        id: assignedId,
      };
    });
  };

  // Player roster always strictly follows the active Laga Amal season
  const [players, setPlayers] = useState<Player[]>(() =>
    deduplicatePlayers(buildPlayersFromSeason(activeSeason))
  );
  // Season docs no longer store base64 profile photos (Firestore 1 MiB doc limit) — the season snapshot
  // handler refills them from the players list through this ref.
  const playersRef = useRef(players);
  playersRef.current = players;

  // Tier ("Ubah Badge & Tier"), status ("badge" Aktif/Cabutan), julukan, and
  // custom avatar are admin-set fields that live only in Firestore's
  // `players` collection — they aren't part of the season roster stats at
  // all. Whenever the player list gets rebuilt from season data (below),
  // those fields must be carried over instead of silently reset to their
  // auto-computed defaults, which is why badge/tier edits used to "revert"
  // on refresh or after any new match was added.
  const mergePlayerOverrides = (basePlayers: Player[], overridesSource: Player[]): Player[] => {
    const cleanBase = deduplicatePlayers(basePlayers);
    const cleanOverrides = deduplicatePlayers(overridesSource);

    const merged = cleanBase.map((base) => {
      const override = cleanOverrides.find(
        (o) => o.name.toLowerCase() === base.name.toLowerCase()
      );
      if (!override) return base;
      return {
        ...base,
        tier: override.tier ?? base.tier,
        status: override.status ?? base.status,
        // julukan is intentionally NOT carried over from a cross-season/global
        // override here — it must always come from the active season's own
        // data (base), since it's auto-generated per season from that
        // season's own match results and should never leak between seasons.
        avatar_url: override.avatar_url ?? base.avatar_url,
      };
    });

    for (const extra of cleanOverrides) {
      if (!extra || !extra.name) continue;
      const alreadyIn = merged.some((m) => m.name.toLowerCase() === extra.name.toLowerCase());
      if (!alreadyIn) {
        merged.push(extra);
      }
    }

    return deduplicatePlayers(merged);
  };

  // Primary source of truth for matches (persisted in cache and synced with backend & Firestore)
  const [matches, setMatches] = useState<Match[]>(() => {
    const saved = safeGetItem('pantos_matches_cache');
    if (saved !== null) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch (e) {
        console.warn('Failed to parse matches cache:', e);
      }
    }
    return [];
  });
  const [heroes, setHeroes] = useState<Hero[]>(MLBB_HEROES);

  // Matches that belong to the currently selected Laga Amal season only.
  // Joined by season number (e.g. "S41") rather than an exact string match,
  // Matches belonging strictly to the official active season (for active season sync & roster)
  const activeSeasonMatches = useMemo(() => {
    const extractSeasonNumber = (s?: string) => s?.match(/(\d+)/)?.[1];
    const activeNum = extractSeasonNumber(activeSeason.title) || extractSeasonNumber(activeSeason.id);
    if (!activeNum) return matches;
    return matches.filter((m) => extractSeasonNumber(m.season) === activeNum);
  }, [matches, activeSeason]);

  // Selected season resolved object (defaults to activeSeason)
  const effectiveSeason = useMemo(() => {
    return (
      (selectedSeasonId && seasons.find((s) => s.id === selectedSeasonId)) ||
      activeSeason ||
      seasons[0]
    );
  }, [selectedSeasonId, seasons, activeSeason]);

  // Matches for the currently selected season viewed by the user
  const selectedSeasonMatches = useMemo(() => {
    const extractSeasonNumber = (s?: string) => s?.match(/(\d+)/)?.[1];
    const targetNum = extractSeasonNumber(effectiveSeason?.title) || extractSeasonNumber(effectiveSeason?.id);
    if (!targetNum) return matches;
    return matches.filter((m) => extractSeasonNumber(m.season) === targetNum);
  }, [matches, effectiveSeason]);

  const seasonMatches = selectedSeasonMatches;

  // Modals & active selections
  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);
  const [selectedMatch, setSelectedMatch] = useState<Match | null>(null);

  // Sync all known player avatars across the app so any PlayerAvatar displays the real profile photo
  useEffect(() => {
    if (players && players.length > 0) {
      registerKnownPlayerAvatars(players);
    }
    seasons.forEach((s) => {
      if (s.players && Array.isArray(s.players)) {
        registerKnownPlayerAvatars(
          s.players.map((p) => ({ name: p.nickname, avatar_url: p.avatar_url }))
        );
      }
    });
  }, [players, seasons]);
  const [profilePlayerId, setProfilePlayerId] = useState<number | string>(1);
  const [isAdmin, setIsAdmin] = useState<boolean>(() => {
    return Boolean(safeGetItem('pantos_admin_token'));
  });
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [draftForAdmin, setDraftForAdmin] = useState<{
    pohon: Array<{ player: string; hero: string }>;
    lobby: Array<{ player: string; hero: string }>;
  } | null>(null);

  const handleExportDraftToAdmin = (draft: {
    pohon: Array<{ player: string; hero: string }>;
    lobby: Array<{ player: string; hero: string }>;
  }) => {
    setDraftForAdmin(draft);
    setTab('admin');
  };

  // "Database Pemain" and "Input Pertandingan" are admin-only pages — if
  // the admin session ends (logout, expired token) while one of these is
  // open, bounce back to the public Dashboard instead of leaving a
  // now-unauthorized page on screen.
  useEffect(() => {
    if (!isAdmin && (tab === 'admin' || tab === 'players')) {
      setTab('dashboard');
    }
  }, [isAdmin, tab]);
  const [isFirestoreConnected, setIsFirestoreConnected] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(new Date());
  const [syncNotice, setSyncNotice] = useState<{ message: string; isError?: boolean } | null>(null);

  const showSyncNotice = (msg: string, isError = true) => {
    setSyncNotice({ message: msg, isError });
    setTimeout(() => {
      setSyncNotice((prev) => (prev?.message === msg ? null : prev));
    }, 7000);
  };

  // Theme and Branding state (Background, Opacity, Logo, Brand Name, Slogan, Header & Button Colors)
  // Cached instantly from localStorage and synced live to Firestore across all devices
  const [themeConfig, setThemeConfig] = useState<ThemeConfig>(() => {
    const saved = safeGetItem('pantos_theme_settings');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_THEME_CONFIG,
          ...parsed,
          bgUrl: safeGetItem('pantos_custom_bg') || parsed.bgUrl || DEFAULT_GIT_BACKGROUND_URL,
          bgOpacity: safeGetItem('pantos_bg_opacity')
            ? Number(safeGetItem('pantos_bg_opacity'))
            : parsed.bgOpacity ?? 65,
        };
      } catch (e) {
        console.warn('Gagal membaca cache tema:', e);
      }
    }
    return {
      ...DEFAULT_THEME_CONFIG,
      bgUrl: safeGetItem('pantos_custom_bg') || DEFAULT_GIT_BACKGROUND_URL,
      bgOpacity: safeGetItem('pantos_bg_opacity')
        ? Number(safeGetItem('pantos_bg_opacity'))
        : 65,
    };
  });
  const [isBgModalOpen, setIsBgModalOpen] = useState(false);

  const handleSaveTheme = (newConfig: ThemeConfig) => {
    setThemeConfig(newConfig);
    safeSetItem('pantos_theme_settings', JSON.stringify(newConfig));
    safeSetItem('pantos_custom_bg', newConfig.bgUrl);
    safeSetItem('pantos_bg_opacity', String(newConfig.bgOpacity));

    syncBackgroundSettingsToFirestore({
      bgUrl: newConfig.bgUrl,
      bgOpacity: newConfig.bgOpacity,
      logoType: newConfig.logoType,
      logoUrl: newConfig.logoUrl,
      logoText: newConfig.logoText,
      brandName: newConfig.brandName,
      slogan: newConfig.slogan,
      logoSize: newConfig.logoSize,
      logoFit: newConfig.logoFit,
      logoShape: newConfig.logoShape,
      headerBgColor: newConfig.headerBgColor,
      activeButtonColor: newConfig.activeButtonColor,
      activeButtonTextColor: newConfig.activeButtonTextColor,
    }).catch((e) =>
      console.warn('Gagal menyimpan pengaturan tema ke Firestore:', e)
    );
  };

  // Synchronize browser tab favicon with custom branding if available
  useEffect(() => {
    const iconUrl =
      themeConfig.logoType === 'image' && themeConfig.logoUrl
        ? themeConfig.logoUrl
        : '/favicon.png';

    let link: HTMLLinkElement | null = document.querySelector("link[rel*='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = iconUrl;
    link.type = iconUrl.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
  }, [themeConfig.logoType, themeConfig.logoUrl]);

  // Keep players in sync when activeSeason or seasonMatches change, preserving admin overrides (badge, tier, julukan, avatar)
  useEffect(() => {
    const derived = buildPlayersFromSeason(activeSeason, seasonMatches);
    const cachedPlayersStr = safeGetItem('pantos_players_cache');
    let cachedOverrides: Player[] = [];
    if (cachedPlayersStr) {
      try {
        const parsed = JSON.parse(cachedPlayersStr);
        if (Array.isArray(parsed)) cachedOverrides = parsed;
      } catch (e) {
        console.warn('Failed to parse cached players:', e);
      }
    }
    setPlayers((prev) => {
      const mergedWithPrev = mergePlayerOverrides(derived, prev);
      return cachedOverrides.length > 0 ? mergePlayerOverrides(mergedWithPrev, cachedOverrides) : mergedWithPrev;
    });
  }, [activeSeason, seasonMatches]);

  // Ensure active season player stats are synchronized with match history
  useEffect(() => {
    if (activeSeasonMatches.length > 0 && activeSeason && activeSeason.id) {
      const rebuilt = rebuildSeasonFromMatches(activeSeason, activeSeasonMatches);
      // Check if there are discrepancies between activeSeason and rebuilt
      let isMismatch = false;
      if (!activeSeason.players || rebuilt.players.length !== activeSeason.players.length) {
        isMismatch = true;
      } else {
        for (const rp of rebuilt.players) {
          const ap = activeSeason.players.find(
            (p) => p.nickname.trim().toLowerCase() === rp.nickname.trim().toLowerCase()
          );
          if (
            !ap ||
            ap.matches !== rp.matches ||
            ap.mvp !== rp.mvp ||
            ap.antam !== rp.antam ||
            ap.silver !== rp.silver ||
            ap.coklat !== rp.coklat
          ) {
            isMismatch = true;
            break;
          }
        }
      }

      if (isMismatch) {
        setSeasons((prevSeasons) =>
          prevSeasons.map((s) => (s.id === activeSeason.id ? rebuilt : s))
        );
        // Persist the repaired season to Firestore asynchronously
        syncLagaAmalToFirestore(rebuilt).catch((err) =>
          console.warn('Auto-sync repaired season error:', err)
        );
      }
    }
  }, [activeSeasonMatches, activeSeason?.id]);

  // Initial load from backend API, with automatic fallback directly to Firestore
  const loadData = async () => {
    try {
      setIsLoading(true);
      let seasonsLoaded = false;
      let matchesLoaded = false;
      let playersLoaded = false;

      try {
        const [playersRes, matchesRes, heroesRes, lagaAmalRes] = await Promise.all([
          fetch('/api/players').catch(() => null),
          fetch('/api/matches').catch(() => null),
          fetch('/api/heroes').catch(() => null),
          fetch('/api/laga-amal').catch(() => null),
        ]);

        if (lagaAmalRes && lagaAmalRes.ok) {
          const laData = await lagaAmalRes.json();
          if (Array.isArray(laData) && laData.length > 0) {
            setSeasons(laData);
            safeSetItem('pantos_seasons_cache', JSON.stringify(laData));
            seasonsLoaded = true;
          }
        }

        if (matchesRes && matchesRes.ok) {
          const mData = await matchesRes.json();
          if (Array.isArray(mData)) {
            const { sanitized, remapped } = sanitizeMatches(mData);
            setMatches(sanitized);
            safeSetItem('pantos_matches_cache', JSON.stringify(sanitized));
            matchesLoaded = true;
            if (remapped.length > 0) {
              remapped.forEach(async ({ oldId, newId }) => {
                const corrected = sanitized.find((m) => m.id === newId);
                if (corrected) {
                  try {
                    await syncMatchToFirestore(corrected);
                    await deleteMatchFromFirestore(oldId);
                  } catch (e) {
                    console.warn('Match ID remapping sync error:', e);
                  }
                }
              });
            }
          }
        }

        if (heroesRes && heroesRes.ok) {
          const hData = await heroesRes.json();
          if (Array.isArray(hData) && hData.length > 0) {
            setHeroes(hData);
          }
        } else {
          setHeroes(MLBB_HEROES);
        }

        if (playersRes && playersRes.ok) {
          const pData = await playersRes.json();
          if (Array.isArray(pData) && pData.length > 0) {
            setPlayers((prev) => mergePlayerOverrides(prev, pData));
            playersLoaded = true;
          }
        }
      } catch (err) {
        console.warn('Backend API fetch error, switching to direct Firestore query:', err);
      }

      // If backend API returned 404 or empty (e.g. running on Vercel as a static SPA)
      // read directly from Firestore!
      if (!seasonsLoaded || !matchesLoaded || !playersLoaded) {
        try {
          const remote = await fetchAllOnce();

          if (!seasonsLoaded && remote.seasons.length > 0) {
            const sorted = sortSeasonsDescending(remote.seasons);
            setSeasons(sorted);
            safeSetItem('pantos_seasons_cache', JSON.stringify(sorted));
          }

          if (!matchesLoaded && remote.matches.length > 0) {
            const { sanitized } = sanitizeMatches(remote.matches);
            setMatches(sanitized);
            safeSetItem('pantos_matches_cache', JSON.stringify(sanitized));
          }

          if (!playersLoaded && remote.players.length > 0) {
            setPlayers((prev) => mergePlayerOverrides(prev, remote.players));
          }
        } catch (fsErr) {
          console.warn('Direct Firestore fetch fallback error:', fsErr);
        }
      }
    } catch (err) {
      console.warn('Using local seed fallback:', err);
    } finally {
      setIsLoading(false);
    }
  };

  // Real-time Firestore Subscriptions
  useEffect(() => {
    loadData();

    // Auto-seed the default admin login account in Firestore if none exists yet
    seedAdminIfEmpty().catch((e) => console.warn('Firestore admin seeding check:', e));

    const unsubLagaAmal = subscribeToLagaAmal(
      (remoteSeasons) => {
        if (remoteSeasons && remoteSeasons.length > 0) {
          const avatarOf = new Map(
            playersRef.current
              .filter((p) => p.name && p.avatar_url)
              .map((p) => [p.name.toLowerCase(), p.avatar_url as string])
          );
          const withAvatars = remoteSeasons.map((s) => ({
            ...s,
            players: (s.players || []).map((sp) => {
              const a = sp.avatar_url ? undefined : avatarOf.get(String(sp.nickname || '').toLowerCase());
              return a ? { ...sp, avatar_url: a } : sp;
            }),
          }));
          const sorted = sortSeasonsDescending(withAvatars);
          setSeasons(sorted);
          safeSetItem('pantos_seasons_cache', JSON.stringify(sorted));
          setLastSyncedAt(new Date());
          setIsFirestoreConnected(true);
        }
      },
      () => setIsFirestoreConnected(false)
    );

    const unsubMatches = subscribeToMatches(
      (remoteMatches) => {
        if (Array.isArray(remoteMatches)) {
          const { sanitized, remapped } = sanitizeMatches(remoteMatches);
          setMatches(sanitized);
          safeSetItem('pantos_matches_cache', JSON.stringify(sanitized));
          setLastSyncedAt(new Date());
          setIsFirestoreConnected(true);
          if (remapped.length > 0) {
            remapped.forEach(async ({ oldId, newId }) => {
              const corrected = sanitized.find((m) => m.id === newId);
              if (corrected) {
                try {
                  await syncMatchToFirestore(corrected);
                  await deleteMatchFromFirestore(oldId);
                } catch (e) {
                  console.warn('Match ID remapping sync error:', e);
                }
              }
            });
          }
        }
      },
      () => setIsFirestoreConnected(false)
    );

    // Live-sync admin-set player fields (badge/status, tier, julukan,
    // custom avatar) across every device.
    const unsubPlayers = subscribeToPlayers(
      (remotePlayers) => {
        if (Array.isArray(remotePlayers) && remotePlayers.length > 0) {
          setPlayers((prev) => mergePlayerOverrides(prev, remotePlayers));
          safeSetItem('pantos_players_cache', JSON.stringify(remotePlayers));

          // Cross-device sync: Update seasons state so when season re-renders or any formula runs,
          // the badge status ('Aktif' / 'Cabutan') and tier remain authoritative across all devices.
          setSeasons((prevSeasons) => {
            let changed = false;
            const updated = prevSeasons.map((s) => {
              const updatedPlayers = s.players.map((sp) => {
                const override = remotePlayers.find(
                  (rp) => rp.name.toLowerCase() === sp.nickname.toLowerCase()
                );
                if (override) {
                  const newStatus = override.status ?? sp.status;
                  const newTier = override.tier ?? sp.tier;
                  const newAvatar = override.avatar_url ?? sp.avatar_url;
                  // julukan is deliberately excluded here — it must stay
                  // whatever this specific season already computed for
                  // itself, never overwritten by another device/season's
                  // global player record.
                  if (
                    sp.status !== newStatus ||
                    sp.tier !== newTier ||
                    sp.avatar_url !== newAvatar
                  ) {
                    changed = true;
                    return {
                      ...sp,
                      status: newStatus,
                      tier: newTier,
                      avatar_url: newAvatar,
                    };
                  }
                }
                return sp;
              });
              return { ...s, players: updatedPlayers };
            });
            if (changed) {
              safeSetItem('pantos_seasons_cache', JSON.stringify(updated));
              return updated;
            }
            return prevSeasons;
          });

          setLastSyncedAt(new Date());
          setIsFirestoreConnected(true);
        }
      },
      () => setIsFirestoreConnected(false)
    );

    // Keep theme, branding, colors & background permanently in sync across every device
    const unsubBackground = subscribeToBackgroundSettings((remoteTheme) => {
      if (!remoteTheme) return;
      setThemeConfig((prev) => {
        const updated: ThemeConfig = {
          ...prev,
          bgUrl: typeof remoteTheme.bgUrl === 'string' && remoteTheme.bgUrl ? remoteTheme.bgUrl : prev.bgUrl,
          bgOpacity: typeof remoteTheme.bgOpacity === 'number' && !isNaN(remoteTheme.bgOpacity) ? remoteTheme.bgOpacity : prev.bgOpacity,
          logoType: remoteTheme.logoType || prev.logoType,
          logoUrl: remoteTheme.logoUrl !== undefined ? remoteTheme.logoUrl : prev.logoUrl,
          logoText: remoteTheme.logoText !== undefined ? remoteTheme.logoText : prev.logoText,
          brandName: remoteTheme.brandName !== undefined ? remoteTheme.brandName : prev.brandName,
          slogan: remoteTheme.slogan !== undefined ? remoteTheme.slogan : prev.slogan,
          logoSize: typeof remoteTheme.logoSize === 'number' ? remoteTheme.logoSize : prev.logoSize,
          logoFit: remoteTheme.logoFit || prev.logoFit,
          logoShape: remoteTheme.logoShape || prev.logoShape,
          headerBgColor: remoteTheme.headerBgColor || prev.headerBgColor,
          activeButtonColor: remoteTheme.activeButtonColor || prev.activeButtonColor,
          activeButtonTextColor: remoteTheme.activeButtonTextColor || prev.activeButtonTextColor,
        };
        safeSetItem('pantos_theme_settings', JSON.stringify(updated));
        if (remoteTheme.bgUrl) safeSetItem('pantos_custom_bg', remoteTheme.bgUrl);
        if (remoteTheme.bgOpacity !== undefined) safeSetItem('pantos_bg_opacity', String(remoteTheme.bgOpacity));
        return updated;
      });
    });

    // Live-sync active season across every device
    const unsubActiveSeason = subscribeToActiveSeason((remoteActiveId) => {
      if (remoteActiveId) {
        setActiveSeasonId(remoteActiveId);
        safeSetItem('pantos_active_season_id', remoteActiveId);
        setSelectedSeasonId((prev) => (!prev ? remoteActiveId : prev));
      }
    });

    return () => {
      unsubLagaAmal();
      unsubMatches();
      unsubPlayers();
      unsubBackground();
      unsubActiveSeason();
    };
  }, []);

  // Set a season as the official Active Season across the app and Firestore
  const handleSetActiveSeason = async (seasonId: string) => {
    const targetSeason = seasons.find((s) => s.id === seasonId);
    if (!targetSeason) return;

    setActiveSeasonId(seasonId);
    setSelectedSeasonId(seasonId);
    safeSetItem('pantos_active_season_id', seasonId);

    // Update seasons list so only the activated season has isActive: true
    const updatedSeasons = seasons.map((s) => ({
      ...s,
      isActive: s.id === seasonId,
    }));
    setSeasons(updatedSeasons);
    safeSetItem('pantos_seasons_cache', JSON.stringify(updatedSeasons));

    try {
      await syncActiveSeasonToFirestore(seasonId);
      await syncLagaAmalToFirestore({ ...targetSeason, isActive: true });
      showSyncNotice(`Season "${targetSeason.title}" berhasil diaktifkan sebagai Active Season!`, false);
    } catch (e: any) {
      console.warn('Gagal sinkronisasi active season ke Firestore:', e);
      showSyncNotice(
        `Season "${targetSeason.title}" diaktifkan secara lokal. Firestore sync: ${e?.message || 'Tertunda'}`,
        false
      );
    }
  };

  // Update a season (both local, cache, backend & Firestore)
  const handleUpdateSeason = async (updatedSeason: LagaAmalSeasonData) => {
    const recalc = recalculateSeasonStats(updatedSeason);
    setSeasons((prev) => {
      const idx = prev.findIndex((s) => s.id === recalc.id);
      const next = [...prev];
      if (idx >= 0) {
        next[idx] = recalc;
      } else {
        next.unshift(recalc);
      }
      safeSetItem('pantos_seasons_cache', JSON.stringify(next));
      return next;
    });

    // Sync to Firestore & API
    try {
      await syncLagaAmalToFirestore(recalc);
      fetch('/api/laga-amal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(recalc),
      }).catch((e) => console.warn('API sync season:', e));
    } catch (err: any) {
      console.error('Sync season to Firestore failed:', err);
      showSyncNotice(
        `Perubahan klasemen tersimpan lokal, namun gagal disinkronkan ke Firestore: ${err?.message || 'Koneksi terputus'}.`
      );
    }
  };

  // Save new match with player score and automatic season sync
  const handleSaveMatch = async (matchPayload: any): Promise<boolean> => {
    let savedMatch: Match;

    // Calculate reliable sequential ID (< 1,000,000). Match numbers restart
    // every season, so only this season's matches count.
    const validMatchIds = matches
      .filter((m) => !matchPayload.season || isSameSeason(m.season, matchPayload.season))
      .map((m) => Number(m.id))
      .filter((id) => !isNaN(id) && id > 0 && id < 1000000);
    const targetId =
      typeof matchPayload.id === 'number' && matchPayload.id > 0 && matchPayload.id < 1000000
        ? matchPayload.id
        : validMatchIds.length > 0
        ? Math.max(...validMatchIds) + 1
        : matches.length + 1;

    const payloadWithId = {
      ...matchPayload,
      id: targetId,
      matchNumber: targetId,
      recentMatches: matches.slice(0, 10),
    };

    try {
      const res = await fetch('/api/matches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadWithId),
      });

      if (!res.ok) {
        const errJson = await res.json();
        throw new Error(errJson.error || 'Gagal menyimpan pertandingan');
      }

      const resData = await res.json();
      const candidate = resData.match || resData;
      const candidateId = Number(candidate.id);
      savedMatch = {
        ...candidate,
        id: !isNaN(candidateId) && candidateId > 0 && candidateId < 1000000 ? candidateId : targetId,
        matchNumber: targetId,
      };

      // Update local matches
      setMatches((prev) => {
        const next = [savedMatch, ...prev.filter((m) => !isSameMatch(m, savedMatch))];
        safeSetItem('pantos_matches_cache', JSON.stringify(next));
        return next;
      });
    } catch (err: any) {
      console.error('Error saving match to backend, using local fallback:', err);
      // Fallback ALWAYS uses targetId — NEVER Date.now()!
      savedMatch = {
        id: targetId,
        matchNumber: targetId,
        ...matchPayload,
        ai_analysis: generateHeuristicMatchAnalysis(matchPayload, matches.slice(0, 10)),
      };
      setMatches((prev) => [savedMatch, ...prev.filter((m) => !isSameMatch(m, savedMatch))]);
    }

    // Apply match to active season (local + backend cache) regardless of
    // which path above ran.
    const updatedSeason = applyMatchToSeason(activeSeason, savedMatch);
    await handleUpdateSeason(updatedSeason);
    const updatedPlayers = mergePlayerOverrides(buildPlayersFromSeason(updatedSeason), players);
    setPlayers(updatedPlayers);

    // Sync match and players to Firestore — kept in its OWN try/catch so a
    // network failure doesn't get mistaken for "backend unreachable".
    try {
      await syncMatchToFirestore(savedMatch);
      await syncPlayersBatchToFirestore(updatedPlayers);
      setLastSyncedAt(new Date());
    } catch (syncErr: any) {
      console.error('Error syncing match to Firestore:', syncErr);
      showSyncNotice(
        `Pertandingan tersimpan lokal, namun gagal disinkronkan ke Firestore: ${syncErr?.message || 'Koneksi terputus'}.`
      );
    }

    // Automatically broadcast match result announcement to Community Lobby Chat
    try {
      await sendMatchResultSystemMessage(savedMatch, activeSeason?.title);
    } catch (chatErr) {
      console.warn('Could not post automated match result to chat:', chatErr);
    }

    return true;
  };

  // Add new player (Create in CRUD)
  const handleAddPlayer = async (newPlayer: {
    name: string;
    status: 'Aktif' | 'Cabutan';
    tier: string;
    avatar_url?: string;
    julukan?: string;
  }): Promise<boolean> => {
    try {
      const res = await fetch('/api/players', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newPlayer),
      });

      let addedPlayer: Player;
      if (res.ok) {
        addedPlayer = await res.json();
      } else {
        addedPlayer = {
          id: Date.now(),
          name: newPlayer.name,
          status: newPlayer.status,
          tier: newPlayer.tier,
          total_match: 0,
          medals: { MVP: 0, Gold: 0, Silver: 0, Coklat: 0 },
          score: 0,
          avgScore: 0,
          winRate: 0,
          avatar_url: newPlayer.avatar_url,
          julukan: newPlayer.julukan,
          julukan_updated_at: newPlayer.julukan ? new Date().toISOString() : undefined,
        };
      }

      // Add to active season players if not already there
      const currentSeason = { ...activeSeason };
      if (!currentSeason.players.some((p) => p.nickname.toLowerCase() === addedPlayer.name.toLowerCase())) {
        currentSeason.players.push({
          nickname: addedPlayer.name,
          coklat: 0,
          silver: 0,
          antam: 0,
          mvp: 0,
          matches: 0,
          score: 0,
          winRate: 0,
          avgScore: 0,
          avatar_url: addedPlayer.avatar_url,
          status: addedPlayer.status,
          tier: addedPlayer.tier,
          julukan: addedPlayer.julukan,
          julukan_updated_at: addedPlayer.julukan_updated_at,
        });
        currentSeason.activePlayersCount = currentSeason.players.length;
        await handleUpdateSeason(currentSeason);
      }

      setPlayers((prev) => {
        const cleanPrev = deduplicatePlayers(prev);
        const exists = cleanPrev.some(
          (p) =>
            p.name.toLowerCase() === addedPlayer.name.toLowerCase() ||
            String(p.id) === String(addedPlayer.id)
        );
        if (exists) {
          return cleanPrev.map((p) =>
            p.name.toLowerCase() === addedPlayer.name.toLowerCase()
              ? { ...p, ...addedPlayer }
              : p
          );
        }
        return deduplicatePlayers([...cleanPrev, addedPlayer]);
      });
      await syncPlayerToFirestore(addedPlayer);
      return true;
    } catch (err: any) {
      console.error('Error adding player:', err);
      showSyncNotice(
        `Pemain baru tersimpan lokal, namun gagal ke Firestore: ${err?.message || 'Koneksi terputus'}.`
      );
      return false;
    }
  };

  // Delete match
  // Match numbers repeat across seasons, so a match is identified by its
  // number AND its season (when the season is known).
  const handleDeleteMatch = async (matchId: number, matchSeason?: string) => {
    const isTarget = (m: Match) =>
      m.id === matchId && (!matchSeason || m.season === matchSeason);
    if (!isAdmin) {
      setIsLoginModalOpen(true);
      return;
    }

    try {
      setIsLoading(true);

      // Find the match first — its season is needed to locate the right
      // season-namespaced Firestore row (see buildMatchRowId).
      const deletedMatch = matches.find(isTarget);

      // 1. Delete from Firestore so it doesn't reappear on snapshot/refresh
      await deleteMatchFromFirestore(deletedMatch || matchId);

      // 2. Delete from backend server
      fetch(
        `/api/matches/${matchId}${matchSeason ? `?season=${encodeURIComponent(matchSeason)}` : ''}`,
        { method: 'DELETE' }
      ).catch((e) =>
        console.warn('Backend delete match sync:', e)
      );

      // 3. Remove match result announcement from Community Chat
      try {
        await removeMatchResultSystemMessage(matchId, matchSeason);
      } catch (chatErr) {
        console.warn('Could not remove match announcement in chat:', chatErr);
      }

      // 4. Update local matches state
      setMatches((prev) => {
        const next = prev.filter((m) => !isTarget(m));
        safeSetItem('pantos_matches_cache', JSON.stringify(next));
        return next;
      });
      if (selectedMatch && isTarget(selectedMatch)) {
        setSelectedMatch(null);
      }

      // 5. If this match belonged to a season, revert its impact on that season
      if (deletedMatch) {
        setSeasons((prevSeasons) => {
          const nextSeasons = prevSeasons.map((s) => {
            const extractNum = (str?: string) => str?.match(/(\d+)/)?.[1];
            const sNum = extractNum(s.title) || extractNum(s.id);
            const mNum = extractNum(deletedMatch.season);
            const isTargetSeason =
              (sNum && mNum === sNum) ||
              s.id === deletedMatch.season ||
              s.title === deletedMatch.season;

            if (isTargetSeason) {
              const reverted = revertMatchFromSeason(s, deletedMatch);
              // sync reverted season to Firestore & API
              syncLagaAmalToFirestore(reverted).catch((err) => {
                console.error('Sync reverted season:', err);
                showSyncNotice(
                  `Statistik klasemen tersimpan lokal, namun gagal ke Firestore: ${err?.message || 'Koneksi terputus'}.`
                );
              });
              return reverted;
            }
            return s;
          });
          safeSetItem('pantos_seasons_cache', JSON.stringify(nextSeasons));
          return nextSeasons;
        });
      }
    } catch (err: any) {
      console.error('Error deleting match:', err);
      showSyncNotice(
        `Pertandingan dihapus dari tampilan, namun gagal di Firestore: ${err?.message || 'Koneksi terputus'}.`
      );
      setMatches((prev) => {
        const next = prev.filter((m) => !isTarget(m));
        safeSetItem('pantos_matches_cache', JSON.stringify(next));
        return next;
      });
      if (selectedMatch && isTarget(selectedMatch)) {
        setSelectedMatch(null);
      }
    } finally {
      setIsLoading(false);
    }
  };

  // Re-run AI analysis. Sends the full match payload as a fallback so this
  // still works for matches that only exist in Firestore/local state (e.g.
  // saved while the backend was unreachable) and were never known to this
  // server's own local store.
  const handleAnalyzeMatch = async (matchId: number, matchSeason?: string) => {
    const targetMatch =
      matches.find((m) => m.id === matchId && (!matchSeason || m.season === matchSeason)) ||
      matches.find((m) => m.id === matchId);
    if (!targetMatch) return;

    const targetSeason = targetMatch.season || matchSeason;
    const recentMatches = matches
      .filter(
        (m) =>
          !(m.id === targetMatch.id && (!targetSeason || m.season === targetSeason)) &&
          (!targetSeason || m.season === targetSeason)
      )
      .slice(0, 10);

    try {
      const res = await fetch(`/api/matches/${matchId}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...targetMatch, season: targetSeason, recentMatches }),
      });
      if (res.ok) {
        const data = await res.json();
        let updatedMatch: Match | undefined;
        setMatches((prev) => {
          const next = prev.map((m) => {
            if (m.id === targetMatch.id && (!targetSeason || m.season === targetSeason)) {
              updatedMatch = { ...m, ai_analysis: data.ai_analysis, is_generating_analysis: false };
              return updatedMatch;
            }
            return m;
          });
          safeSetItem('pantos_matches_cache', JSON.stringify(next));
          return next;
        });
        if (
          selectedMatch &&
          selectedMatch.id === targetMatch.id &&
          (!targetSeason || selectedMatch.season === targetSeason)
        ) {
          setSelectedMatch((prev) =>
            prev ? { ...prev, ai_analysis: data.ai_analysis, is_generating_analysis: false } : null
          );
        }
        // Persist the regenerated analysis to Firestore too
        if (updatedMatch) {
          await syncMatchToFirestore(updatedMatch);
        }
        return;
      }
      throw new Error('Backend analyze endpoint returned ' + res.status);
    } catch (err) {
      console.warn('Error analyzing match via backend, using local fallback:', err);
      const fallbackAnalysis = generateHeuristicMatchAnalysis(targetMatch, recentMatches);
      const updatedMatch: Match = { ...targetMatch, ai_analysis: fallbackAnalysis, is_generating_analysis: false };
      setMatches((prev) => {
        const next = prev.map((m) =>
          m.id === targetMatch.id && (!targetSeason || m.season === targetSeason) ? updatedMatch : m
        );
        safeSetItem('pantos_matches_cache', JSON.stringify(next));
        return next;
      });
      if (
        selectedMatch &&
        selectedMatch.id === targetMatch.id &&
        (!targetSeason || selectedMatch.season === targetSeason)
      ) {
        setSelectedMatch(updatedMatch);
      }
      try {
        await syncMatchToFirestore(updatedMatch);
      } catch (syncErr) {
        console.warn('Error syncing fallback analysis to Firestore:', syncErr);
      }
    }
  };

  // Edit an existing match: date/type/winner/hero/medal/score, who played
  // (the roster), and even which season it belongs to. Correctly
  // re-derives affected season(s)' stats by reverting the ORIGINAL match's
  // contribution first, then applying the EDITED version — the same
  // building block used for match deletion, so hero picks/pool, player
  // medals/score/winRate, matchRows and matchLogs all stay consistent. If
  // the season changed, the OLD season loses the match's contribution and
  // the NEW season gains it, and the match is re-keyed in Firestore (its
  // row id is namespaced by season, see buildMatchRowId) so it can never
  // collide with an existing match already in the target season.
  const handleEditMatch = async (
    originalMatch: Match,
    updates: EditMatchSaveData
  ): Promise<boolean> => {
    if (!isAdmin) {
      setIsLoginModalOpen(true);
      return false;
    }

    try {
      setIsLoading(true);
      const updatedMatch: Match = { ...originalMatch, ...updates };
      const seasonChanged = updates.season !== originalMatch.season;
      const idChanged = updates.id !== originalMatch.id;

      // If roster (heroes/players/medals/scores) or winner changed, regenerate analysis to match new data!
      const rosterOrWinnerChanged =
        JSON.stringify(originalMatch.pohon) !== JSON.stringify(updates.pohon) ||
        JSON.stringify(originalMatch.lobby) !== JSON.stringify(updates.lobby) ||
        originalMatch.winner !== updates.winner;

      if (rosterOrWinnerChanged) {
        const recentMatches = matches
          .filter(
            (m) =>
              !(m.id === updatedMatch.id && m.season === updatedMatch.season) &&
              (!updatedMatch.season || m.season === updatedMatch.season)
          )
          .slice(0, 10);

        try {
          const res = await fetch(`/api/matches/${updatedMatch.id}/analyze`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...updatedMatch, recentMatches }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.ai_analysis) {
              updatedMatch.ai_analysis = data.ai_analysis;
            }
          } else {
            updatedMatch.ai_analysis = generateHeuristicMatchAnalysis(updatedMatch, recentMatches);
          }
        } catch {
          updatedMatch.ai_analysis = generateHeuristicMatchAnalysis(updatedMatch, recentMatches);
        }
      }

      const oldSeason = seasons.find((s) => s.title === originalMatch.season);
      const newSeason = seasons.find((s) => s.title === updates.season);

      setSeasons((prev) => {
        let next = prev;

        if (oldSeason) {
          const reverted = revertMatchFromSeason(oldSeason, originalMatch);
          if (newSeason && newSeason.id === oldSeason.id) {
            // Same season — revert then re-apply the edited version in one go.
            const reapplied = applyMatchToSeason(reverted, updatedMatch);
            next = next.map((s) => (s.id === oldSeason.id ? reapplied : s));
            syncLagaAmalToFirestore(reapplied).catch((e) =>
              console.warn('Error syncing edited match season to Firestore:', e)
            );
          } else {
            // Moved to a different season — old season only loses it.
            next = next.map((s) => (s.id === oldSeason.id ? reverted : s));
            syncLagaAmalToFirestore(reverted).catch((e) =>
              console.warn('Error syncing old season after match move:', e)
            );
            if (newSeason) {
              const applied = applyMatchToSeason(newSeason, updatedMatch);
              next = next.map((s) => (s.id === newSeason.id ? applied : s));
              syncLagaAmalToFirestore(applied).catch((e) =>
                console.warn('Error syncing new season after match move:', e)
              );
            }
          }
        }

        safeSetItem('pantos_seasons_cache', JSON.stringify(next));
        return next;
      });

      setMatches((prev) =>
        prev.map((m) =>
          m.id === originalMatch.id && m.season === originalMatch.season ? updatedMatch : m
        )
      );
      if (
        selectedMatch &&
        selectedMatch.id === originalMatch.id &&
        selectedMatch.season === originalMatch.season
      ) {
        setSelectedMatch(updatedMatch);
      }

      // The match's Firestore row key includes its season+id, so if either
      // changed the old row is now orphaned — clean it up before writing
      // the new one so we never leave a stale duplicate behind.
      if (seasonChanged || idChanged) {
        try {
          await deleteMatchFromFirestore(originalMatch);
        } catch (cleanupErr) {
          console.warn('Error cleaning up old match row after edit:', cleanupErr);
        }
      }

      try {
        await syncMatchToFirestore(updatedMatch);
      } catch (syncErr: any) {
        console.error('Error syncing edited match to Firestore:', syncErr);
        showSyncNotice(
          `Perubahan pada Match #${updatedMatch.matchNumber || updatedMatch.id} tersimpan di perangkat ini, tapi gagal disinkronkan ke server: ${syncErr?.message || 'Koneksi terputus'}.`
        );
        return false;
      }

      // Best-effort backend cache update — never blocks the save above.
      if (seasonChanged || idChanged) {
        fetch(`/api/matches/${originalMatch.id}`, { method: 'DELETE' }).catch(() => {});
      } else {
        fetch(`/api/matches/${updatedMatch.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updatedMatch),
        }).catch((e) => console.warn('Backend edit match sync:', e));
      }

      // Synchronize and update the match announcement in Community Chat history
      try {
        await updateMatchResultSystemMessage(
          updatedMatch,
          originalMatch,
          updates.season || activeSeason?.title
        );
      } catch (chatErr) {
        console.warn('Could not update match announcement in chat:', chatErr);
      }

      return true;
    } catch (err) {
      console.error('Error editing match:', err);
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  // Delete an entire season/klasemen — admin only. This removes it from
  // Firestore (the real-time source of truth), the local backend store,
  // and local state, along with all associated matches. At least one season must always remain.
  const handleDeleteSeason = async (seasonId: string) => {
    if (!isAdmin) {
      setIsLoginModalOpen(true);
      return;
    }

    const target = seasons.find((s) => s.id === seasonId);
    if (!target) return;

    if (seasons.length <= 1) {
      return;
    }

    const extractSeasonNumber = (s?: string) => s?.match(/(\d+)/)?.[1];
    const targetNum = extractSeasonNumber(target.title) || extractSeasonNumber(target.id);
    const matchesToDelete = matches.filter((m) => {
      const mNum = extractSeasonNumber(m.season);
      return (
        (targetNum && mNum === targetNum) ||
        m.season === target.id ||
        m.season === target.title ||
        (m.season && m.season.toLowerCase().includes(target.id.toLowerCase()))
      );
    });

    try {
      setIsLoading(true);

      // 1. Delete season doc from Firestore
      await deleteLagaAmalFromFirestore(seasonId);

      // 2. Cascade delete all matching matches from Firestore
      if (matchesToDelete.length > 0) {
        await deleteMatchesBatchFromFirestore(matchesToDelete);
      }

      // 3. Delete from backend server
      fetch(`/api/laga-amal/${seasonId}`, { method: 'DELETE' }).catch((e) =>
        console.warn('Backend delete season sync:', e)
      );

      // 4. Update local matches state
      if (matchesToDelete.length > 0) {
        const toDeleteIds = new Set(matchesToDelete.map((m) => m.id));
        setMatches((prev) => prev.filter((m) => !toDeleteIds.has(m.id)));
        if (selectedMatch && toDeleteIds.has(selectedMatch.id)) {
          setSelectedMatch(null);
        }
      }

      // 5. Update local seasons state
      setSeasons((prev) => {
        const next = prev.filter((s) => s.id !== seasonId);
        safeSetItem('pantos_seasons_cache', JSON.stringify(next));
        if (selectedSeasonId === seasonId && next.length > 0) {
          setSelectedSeasonId(next[0].id);
        }
        return next;
      });
    } catch (err: any) {
      console.error('Error deleting season:', err);
      showSyncNotice(
        `Klasemen dihapus dari tampilan, namun gagal di Firestore: ${err?.message || 'Koneksi terputus'}.`
      );
    } finally {
      setIsLoading(false);
    }
  };

  // Update player avatar photo
  const handleUpdatePlayerAvatar = async (playerId: number | string, newAvatarUrl: string): Promise<boolean> => {
    try {
      const cleanUrl = normalizeImageUrl(newAvatarUrl);

      // 1. Locate player info
      const targetPlayer = players.find(
        (p) => String(p.id) === String(playerId) || p.name.toLowerCase() === String(playerId).toLowerCase()
      );
      const pName = targetPlayer?.name || String(playerId);

      // 2. Persist to persistent localStorage avatar store & trigger immediate re-render
      saveCustomPlayerAvatar(pName, cleanUrl);

      // 3. Update player in players state
      setPlayers((prev) =>
        prev.map((p) => {
          if (String(p.id) === String(playerId) || p.name.toLowerCase() === pName.toLowerCase()) {
            return { ...p, avatar_url: cleanUrl };
          }
          return p;
        })
      );

      // 4. Update player in all seasons state & local cache
      setSeasons((prev) => {
        const updated = prev.map((s) => ({
          ...s,
          players: s.players.map((p) =>
            p.nickname.toLowerCase() === pName.toLowerCase() ? { ...p, avatar_url: cleanUrl } : p
          ),
        }));
        safeSetItem('pantos_seasons_cache', JSON.stringify(updated));
        return updated;
      });

      // 5. Persist to server API
      try {
        await fetch(`/api/players/${encodeURIComponent(String(playerId))}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: pName, avatar_url: cleanUrl }),
        });
      } catch (err) {
        console.warn('Could not reach backend player update, local cache preserved:', err);
      }

      // 6. Persist to Firestore — this is the shared source of truth other
      // devices/sessions read from. Steps 2-4 above already updated this
      // device's local state + localStorage optimistically, so if this
      // step silently fails, this device would keep showing the new photo
      // (masking the failure) while everyone else never receives it —
      // exactly the "photo doesn't match across views" symptom. Surface it
      // instead of swallowing it.
      if (targetPlayer) {
        try {
          await syncPlayerToFirestore({
            ...targetPlayer,
            avatar_url: cleanUrl,
          });
        } catch (syncErr: any) {
          console.error('Error syncing avatar to Firestore:', syncErr);
          showSyncNotice(
            `Foto profil ${pName} tersimpan di perangkat ini, tapi gagal disinkronkan ke server: ${syncErr?.message || 'Koneksi terputus'}. Perangkat/pengguna lain mungkin belum melihat foto baru ini.`
          );
          return false;
        }
      }

      return true;
    } catch (err) {
      console.error('Error updating player avatar:', err);
      return false;
    }
  };

  // Update player status, tier, avatar, julukan or other profile details (Update in CRUD)
  const handleUpdatePlayerDetails = async (
    playerId: number | string,
    updates: Partial<Player>
  ): Promise<boolean> => {
    try {
      const targetPlayer = players.find(
        (p) => String(p.id) === String(playerId) || p.name.toLowerCase() === String(playerId).toLowerCase()
      );
      if (!targetPlayer) return false;

      const oldName = targetPlayer.name.trim();
      const newName = updates.name ? updates.name.trim() : oldName;
      const isRenaming = Boolean(newName && newName.toLowerCase() !== oldName.toLowerCase());

      const updatedPlayer: Player = { ...targetPlayer, ...updates, ...(isRenaming && { name: newName }) };

      // 1. If renaming, update all matches in state where the player participated
      let matchesToSync: Match[] = [];
      if (isRenaming) {
        // Keyed by season + id: a match number is only unique WITHIN one season.
        const matchMap = new Map<string, Match>();
        const updatedMatches = matches.map((m) => {
          let changed = false;
          const updatedPohon = (m.pohon || []).map((p) => {
            if (p.player_name.trim().toLowerCase() === oldName.toLowerCase()) {
              changed = true;
              return { ...p, player_name: newName };
            }
            return p;
          });
          const updatedLobby = (m.lobby || []).map((p) => {
            if (p.player_name.trim().toLowerCase() === oldName.toLowerCase()) {
              changed = true;
              return { ...p, player_name: newName };
            }
            return p;
          });

          const rawM = m as any;
          let updatedPohonMvp = rawM.pohonMvp;
          if (rawM.pohonMvp && String(rawM.pohonMvp).trim().toLowerCase() === oldName.toLowerCase()) {
            updatedPohonMvp = newName;
            changed = true;
          }
          let updatedLobbyMvp = rawM.lobbyMvp;
          if (rawM.lobbyMvp && String(rawM.lobbyMvp).trim().toLowerCase() === oldName.toLowerCase()) {
            updatedLobbyMvp = newName;
            changed = true;
          }
          let updatedWinnerMvp = rawM.winner_mvp;
          if (rawM.winner_mvp && String(rawM.winner_mvp).trim().toLowerCase() === oldName.toLowerCase()) {
            updatedWinnerMvp = newName;
            changed = true;
          }

          if (changed) {
            const updatedM: Match = {
              ...m,
              pohon: updatedPohon,
              lobby: updatedLobby,
              ...(updatedPohonMvp && { pohonMvp: updatedPohonMvp }),
              ...(updatedLobbyMvp && { lobbyMvp: updatedLobbyMvp }),
              ...(updatedWinnerMvp && { winner_mvp: updatedWinnerMvp }),
            } as Match;
            matchMap.set(buildMatchRowId(m), updatedM);
            return updatedM;
          }
          return m;
        });
        matchesToSync = Array.from(matchMap.values());
        setMatches(updatedMatches);
        safeSetItem('pantos_matches_cache', JSON.stringify(updatedMatches));
      }

      // 2. Update players state immediately
      setPlayers((prev) =>
        prev.map((p) =>
          String(p.id) === String(playerId) || p.name.toLowerCase() === oldName.toLowerCase()
            ? updatedPlayer
            : p
        )
      );

      // 3. Update all seasons and localStorage cache so cross-device sync and page reloads keep all history!
      const seasonMap = new Map<string, LagaAmalSeasonData>();
      const updatedSeasons = seasons.map((s) => {
        const updatedPlayers = (s.players || []).map((p) => {
          if (p.nickname.toLowerCase() === oldName.toLowerCase()) {
            return {
              ...p,
              ...(isRenaming && { nickname: newName }),
              ...(updates.status !== undefined && { status: updates.status }),
              ...(updates.tier !== undefined && { tier: updates.tier }),
              ...(updates.avatar_url !== undefined && { avatar_url: updates.avatar_url }),
            };
          }
          return p;
        });

        // If renaming, also rename in heroPicksByUser, heroPicks, matchLogs, matchRows
        let updatedHeroPicksByUser = s.heroPicksByUser;
        if (isRenaming && s.heroPicksByUser) {
          updatedHeroPicksByUser = s.heroPicksByUser.map((hp) =>
            hp.player.toLowerCase() === oldName.toLowerCase() ? { ...hp, player: newName } : hp
          );
        }

        let updatedHeroPicks = s.heroPicks;
        if (isRenaming && s.heroPicks) {
          updatedHeroPicks = s.heroPicks.map((hp) =>
            hp.user.toLowerCase() === oldName.toLowerCase() ? { ...hp, user: newName } : hp
          );
        }

        let updatedMatchLogs = s.matchLogs;
        if (isRenaming && s.matchLogs) {
          updatedMatchLogs = s.matchLogs.map((ml) => ({
            ...ml,
            pohonMvp: ml.pohonMvp?.toLowerCase() === oldName.toLowerCase() ? newName : ml.pohonMvp,
            lobbyMvp: ml.lobbyMvp?.toLowerCase() === oldName.toLowerCase() ? newName : ml.lobbyMvp,
          }));
        }

        let updatedMatchRows = s.matchRows;
        if (isRenaming && s.matchRows) {
          // Row ids look like `match-<n>-<nickname>` and are used to find the row
          // again when a match is reverted/deleted, so the id must follow the rename too.
          const oldIdSuffix = `-${oldName}`;
          updatedMatchRows = s.matchRows.map((mr) => {
            if (mr.nickname?.toLowerCase() !== oldName.toLowerCase()) return mr;
            const id =
              typeof mr.id === 'string' && mr.id.endsWith(oldIdSuffix)
                ? mr.id.slice(0, -oldIdSuffix.length) + `-${newName}`
                : mr.id;
            return { ...mr, nickname: newName, id };
          });
        }

        // Top performers rename if they matched old name
        let topCoklat = s.topCoklat;
        if (isRenaming && topCoklat && topCoklat.player.toLowerCase() === oldName.toLowerCase()) {
          topCoklat = { ...topCoklat, player: newName };
        }
        let topSilver = s.topSilver;
        if (isRenaming && topSilver && topSilver.player.toLowerCase() === oldName.toLowerCase()) {
          topSilver = { ...topSilver, player: newName };
        }
        let topAntam = s.topAntam;
        if (isRenaming && topAntam && topAntam.player.toLowerCase() === oldName.toLowerCase()) {
          topAntam = { ...topAntam, player: newName };
        }
        let topMvp = s.topMvp;
        if (isRenaming && topMvp && topMvp.player.toLowerCase() === oldName.toLowerCase()) {
          topMvp = { ...topMvp, player: newName };
        }

        const updatedSeasonObj: LagaAmalSeasonData = {
          ...s,
          players: updatedPlayers,
          ...(updatedHeroPicksByUser && { heroPicksByUser: updatedHeroPicksByUser }),
          ...(updatedHeroPicks && { heroPicks: updatedHeroPicks }),
          ...(updatedMatchLogs && { matchLogs: updatedMatchLogs }),
          ...(updatedMatchRows && { matchRows: updatedMatchRows }),
          ...(topCoklat && { topCoklat }),
          ...(topSilver && { topSilver }),
          ...(topAntam && { topAntam }),
          ...(topMvp && { topMvp }),
        };

        const recalculated = recalculateSeasonStats(updatedSeasonObj);
        seasonMap.set(String(s.id), recalculated);
        return recalculated;
      });

      const seasonsToSync = Array.from(seasonMap.values());
      setSeasons(updatedSeasons);
      safeSetItem('pantos_seasons_cache', JSON.stringify(updatedSeasons));

      // 4. Update localStorage players cache
      const cached = safeGetItem('pantos_players_cache');
      let updatedCacheList: Player[] = [];
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) {
            updatedCacheList = parsed
              .filter((p: Player) => isRenaming ? p.name.toLowerCase() !== oldName.toLowerCase() : true)
              .map((p: Player) =>
                p.name.toLowerCase() === oldName.toLowerCase() ? updatedPlayer : p
              );
          }
        } catch {}
      }
      if (!updatedCacheList.some((p) => p.name.toLowerCase() === updatedPlayer.name.toLowerCase())) {
        updatedCacheList.push(updatedPlayer);
      }
      safeSetItem('pantos_players_cache', JSON.stringify(updatedCacheList));

      // 5. Persist to server API
      try {
        await fetch(`/api/players/${encodeURIComponent(String(playerId))}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ oldName, name: newName, ...updates }),
        });
      } catch (err) {
        console.warn('Failed to update player details on backend:', err);
      }

      // 6. Persist to Firestore:
      // If renaming, remove old player document so it doesn't leave an orphaned duplicate
      if (isRenaming) {
        try {
          await deletePlayerFromFirestore(playerId, oldName);
        } catch (delErr) {
          console.warn('Could not delete old player document from Firestore:', delErr);
        }
      }

      // Save updated player document under new slug
      await syncPlayerToFirestore(updatedPlayer);

      // Save all updated seasons to Firestore
      if (seasonsToSync.length > 0) {
        await syncSeasonsBatchToFirestore(seasonsToSync);
      }

      // Save updated matches to Firestore
      if (matchesToSync.length > 0) {
        await syncMatchesBatchToFirestore(matchesToSync);
      }

      // Carry the player's login PIN, chat history and session over to the new name
      if (isRenaming) {
        await migratePlayerIdentity(oldName, newName);
      }

      return true;
    } catch (err: any) {
      console.error('Error updating player details:', err);
      showSyncNotice(
        `Perubahan pemain tersimpan lokal, namun gagal ke Firestore: ${err?.message || 'Koneksi terputus'}.`
      );
      return false;
    }
  };

  // Delete player from database (Delete in CRUD)
  const handleDeletePlayer = async (
    playerId: number | string,
    playerName?: string
  ): Promise<boolean> => {
    try {
      const targetPlayer = players.find(
        (p) =>
          String(p.id) === String(playerId) ||
          (playerName && p.name.toLowerCase() === playerName.toLowerCase())
      );
      const pName = targetPlayer?.name || playerName || String(playerId);

      // 1. Remove from players state immediately
      setPlayers((prev) =>
        prev.filter(
          (p) => String(p.id) !== String(playerId) && p.name.toLowerCase() !== pName.toLowerCase()
        )
      );

      // 2. Remove from all seasons & active season
      setSeasons((prev) => {
        const updated = prev.map((s) => {
          const filtered = s.players.filter(
            (p) => p.nickname.toLowerCase() !== pName.toLowerCase()
          );
          return {
            ...s,
            players: filtered,
            activePlayersCount: filtered.length,
          };
        });
        safeSetItem('pantos_seasons_cache', JSON.stringify(updated));
        return updated;
      });

      // 3. Update localStorage players cache
      const cached = safeGetItem('pantos_players_cache');
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) {
            const updatedCache = parsed.filter(
              (p: any) =>
                String(p.id) !== String(playerId) &&
                String(p.name || '').toLowerCase() !== pName.toLowerCase()
            );
            safeSetItem('pantos_players_cache', JSON.stringify(updatedCache));
          }
        } catch {}
      }

      // 4. Delete on backend API
      try {
        await fetch(`/api/players/${encodeURIComponent(String(playerId))}`, {
          method: 'DELETE',
        });
      } catch (err) {
        console.warn('Backend player delete failed:', err);
      }

      // 5. Delete on Firestore
      await deletePlayerFromFirestore(playerId, pName);

      // 6. Sync updated season to Firestore
      const updatedSeason = {
        ...activeSeason,
        players: activeSeason.players.filter(
          (p) => p.nickname.toLowerCase() !== pName.toLowerCase()
        ),
        activePlayersCount: activeSeason.players.filter(
          (p) => p.nickname.toLowerCase() !== pName.toLowerCase()
        ).length,
      };
      await syncLagaAmalToFirestore(recalculateSeasonStats(updatedSeason));

      return true;
    } catch (err: any) {
      console.error('Error deleting player:', err);
      showSyncNotice(`Gagal menghapus pemain: ${err?.message || 'Terjadi kesalahan'}.`);
      return false;
    }
  };

  // Generate creative Pantos AI title for player (Weekly AI update or manual admin click)
  const handleGeneratePlayerJulukan = async (playerId: number | string): Promise<string | null> => {
    const targetPlayer = players.find(
      (p) => String(p.id) === String(playerId) || p.name.toLowerCase() === String(playerId).toLowerCase()
    );
    if (!targetPlayer) return null;

    try {
      // Send the player we already have (from Firestore) as a fallback
      const topHeroNames = getPlayerTopHeroes(targetPlayer.name, seasonMatches, activeSeason).map((h) => h.hero);
      const res = await fetch(`/api/players/${encodeURIComponent(String(playerId))}/generate-title`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ player: targetPlayer, topHeroes: topHeroNames }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.julukan) {
          const nowIso = data.julukan_updated_at || new Date().toISOString();
          const updatedPlayer: Player = {
            ...targetPlayer,
            julukan: data.julukan,
            julukan_updated_at: nowIso,
          };

          // Update local state
          setPlayers((prev) =>
            prev.map((p) =>
              String(p.id) === String(playerId) || p.name.toLowerCase() === targetPlayer.name.toLowerCase()
                ? updatedPlayer
                : p
            )
          );

          // Persist into the ACTIVE SEASON only — julukan is season-specific,
          // so a manual regenerate must never be stamped onto other seasons.
          const seasonWithNewJulukan = {
            ...activeSeason,
            players: activeSeason.players.map((p) =>
              p.nickname.toLowerCase() === targetPlayer.name.toLowerCase()
                ? { ...p, julukan: data.julukan, julukan_updated_at: nowIso }
                : p
            ),
          };
          await handleUpdateSeason(seasonWithNewJulukan);

          // Sync to Firestore
          await syncPlayerToFirestore(updatedPlayer);

          return data.julukan;
        }
      }
      throw new Error('Backend generate-title endpoint returned ' + res.status);
    } catch (err) {
      console.warn('Error generating player title via backend, using local fallback:', err);
      // Backend unreachable — generate a heuristic julukan locally
      const seasonStat = activeSeason.players.find(
        (p) => p.nickname.toLowerCase() === targetPlayer.name.toLowerCase()
      );
      const fallbackJulukan = generateHeuristicPlayerJulukan(targetPlayer, seasonStat);
      const nowIso = new Date().toISOString();
      const updatedPlayer: Player = { ...targetPlayer, julukan: fallbackJulukan, julukan_updated_at: nowIso };

      setPlayers((prev) =>
        prev.map((p) =>
          String(p.id) === String(playerId) || p.name.toLowerCase() === targetPlayer.name.toLowerCase()
            ? updatedPlayer
            : p
        )
      );

      // Persist into the active season only (see note above — julukan is
      // per-season, never cross-season).
      const seasonWithFallbackJulukan = {
        ...activeSeason,
        players: activeSeason.players.map((p) =>
          p.nickname.toLowerCase() === targetPlayer.name.toLowerCase()
            ? { ...p, julukan: fallbackJulukan, julukan_updated_at: nowIso }
            : p
        ),
      };
      await handleUpdateSeason(seasonWithFallbackJulukan);

      try {
        await syncPlayerToFirestore(updatedPlayer);
      } catch (syncErr) {
        console.warn('Error syncing fallback julukan to Firestore:', syncErr);
      }

      return fallbackJulukan;
    }
  };

  // Quick navigation from Laga Amal or Klasemen to Player Profile
  const handleViewPlayerProfile = (nicknameOrId: string | number) => {
    setProfilePlayerId(nicknameOrId);
    setTab('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <PlayerAuthProvider players={players}>
    <div className="relative min-h-screen bg-[#161311] text-[#F2EDE4] flex flex-col font-sans selection:bg-[#E8B33D]/30 selection:text-[#E8B33D]">
      {/* Background Image Layer (Git raw / Custom Upload / URL) */}
      <div
        className="fixed inset-0 pointer-events-none z-0 bg-cover bg-center bg-no-repeat transition-opacity duration-500"
        style={{
          opacity: themeConfig.bgOpacity / 100,
          backgroundImage: `linear-gradient(to bottom, rgba(22, 19, 17, 0.30), rgba(22, 19, 17, 0.60)), url('${themeConfig.bgUrl}')`,
        }}
      />
      {/* Top Main Navigation */}
      <header
        className="sticky top-0 z-40 border-b border-[#332C25] backdrop-blur-md transition-colors duration-200"
        style={{ backgroundColor: `${themeConfig.headerBgColor}F2` }}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-3 py-2.5 sm:px-6 sm:py-3">
          {/* Brand Logo */}
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
            {themeConfig.logoType === 'image' && themeConfig.logoUrl ? (
              <div
                className={`flex items-center justify-center shrink-0 transition-all ${
                  themeConfig.logoShape === 'circle'
                    ? 'rounded-full overflow-hidden border border-[#332C25] bg-[#161311]/60 shadow-md'
                    : themeConfig.logoShape === 'none'
                    ? 'bg-transparent'
                    : 'rounded-xl overflow-hidden border border-[#332C25] bg-[#161311]/60 shadow-md'
                }`}
                style={{
                  height: `${themeConfig.logoSize || 52}px`,
                  minWidth: themeConfig.logoShape === 'none' ? 'auto' : `${themeConfig.logoSize || 52}px`,
                  maxWidth: '220px',
                }}
              >
                <img
                  src={themeConfig.logoUrl}
                  alt={themeConfig.brandName}
                  className="h-full w-auto max-w-full transition-all"
                  style={{
                    maxHeight: `${themeConfig.logoSize || 52}px`,
                    objectFit: themeConfig.logoFit || 'contain',
                    imageRendering: 'auto',
                  }}
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
              </div>
            ) : (
              <div
                className="flex shrink-0 items-center justify-center rounded-xl shadow-md font-black text-base sm:text-lg transition-colors"
                style={{
                  height: `${themeConfig.logoSize || 48}px`,
                  width: `${themeConfig.logoSize || 48}px`,
                  backgroundColor: themeConfig.activeButtonColor,
                  color: themeConfig.activeButtonTextColor,
                }}
              >
                {themeConfig.logoText || 'LP'}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h1 className="text-sm sm:text-lg font-black tracking-tight text-[#F2EDE4] truncate">
                  {themeConfig.brandName || 'FRATERNITE- LAGA AMAL'}
                </h1>
                <span
                  className="rounded px-1.5 py-0.5 text-[9px] sm:text-[10px] font-bold border shrink-0"
                  style={{
                    backgroundColor: `${themeConfig.activeButtonColor}25`,
                    borderColor: `${themeConfig.activeButtonColor}50`,
                    color: themeConfig.activeButtonColor,
                  }}
                >
                  MLBB
                </span>
              </div>
              <p className="text-[10px] sm:text-[11px] text-[#9C948A] hidden sm:block truncate">
                {themeConfig.slogan || 'Sistem Papan Klasemen Season & Tracker Medali Komunitas Pantos'}
              </p>
            </div>
          </div>

          {/* Right Action Bar */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">

            {/* Background & Tema Settings button */}
            <button
              id="btn-bg-settings"
              onClick={() => setIsBgModalOpen(true)}
              className="flex items-center gap-1.5 rounded-lg border border-[#332C25] bg-[#241F1B] px-2.5 py-1.5 sm:px-3 sm:py-1.5 text-xs font-semibold text-[#9C948A] hover:text-[#F2EDE4] hover:bg-[#2A241E] transition-colors cursor-pointer min-h-[38px]"
              title="Atur Logo, Slogan, Warna Header, Tombol Aktif & Background"
            >
              <div
                className="h-3 w-3 rounded-full border border-white/20 shrink-0"
                style={{ backgroundColor: themeConfig.activeButtonColor }}
              />
              <span className="hidden md:inline">Background & Tema</span>
              <span className="md:hidden">Tema</span>
            </button>

            {/* Akun Pemain — satu tombol login/logout untuk seluruh aplikasi (chat & profil) */}
            <PlayerAccountMenu compact />

            {isAdmin ? (
              <button
                id="btn-admin-logout"
                onClick={() => {
                  safeRemoveItem('pantos_admin_token');
                  setIsAdmin(false);
                }}
                className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-950/40 px-2.5 py-1.5 sm:px-3 sm:py-1.5 text-xs font-bold text-emerald-400 hover:bg-emerald-900/50 transition-colors cursor-pointer min-h-[38px]"
                title="Klik untuk keluar dari Mode Admin"
              >
                <Unlock size={14} />
                <span className="hidden sm:inline">Admin Aktif</span>
              </button>
            ) : (
              <button
                id="btn-admin-login"
                onClick={() => setIsLoginModalOpen(true)}
                className="flex items-center gap-1.5 rounded-lg border border-[#332C25] bg-[#241F1B] px-2.5 py-1.5 sm:px-3 sm:py-1.5 text-xs font-semibold text-[#9C948A] hover:text-[#F2EDE4] hover:bg-[#2A241E] transition-colors cursor-pointer min-h-[38px]"
              >
                <Lock size={14} />
                <span className="hidden sm:inline">Masuk Admin</span>
              </button>
            )}
          </div>
        </div>

        {/* Primary Tabs: compact labels so they fit without clipping */}
        <div className="hidden md:block mx-auto max-w-7xl px-2 sm:px-4 lg:px-6">
          <nav className="flex flex-wrap items-center gap-1 border-t border-[#332C25]/50 py-1.5">
            {(
              [
                { id: 'dashboard' as const, label: 'Dashboard', title: 'Dashboard', icon: Trophy, btnId: 'nav-tab-dashboard' },
                {
                  id: 'matchHistory' as const,
                  label: 'Riwayat',
                  title: 'Riwayat Pertandingan',
                  icon: History,
                  btnId: 'nav-tab-match-history',
                  badge: String(seasonMatches.length),
                },
                {
                  id: 'lagaAmal' as const,
                  label: 'Klasemen',
                  title: 'Klasemen Laga Amal',
                  icon: Flame,
                  btnId: 'nav-tab-laga-amal',
                  badge:
                    activeSeason.title.split('-')[1]?.trim() ||
                    (activeSeason.id ? activeSeason.id.toUpperCase() : 'S'),
                },
                {
                  id: 'chat' as const,
                  label: 'Chat',
                  title: 'Lobby Chat',
                  icon: MessageSquare,
                  btnId: 'nav-tab-chat',
                  live: true,
                },
                { id: 'profile' as const, label: 'Profil', title: 'Profil Pemain', icon: UserRound, btnId: 'nav-tab-profile' },
                ...(isAdmin
                  ? [
                      {
                        id: 'players' as const,
                        label: 'Pemain',
                        title: 'Database Pemain',
                        icon: Users,
                        btnId: 'nav-tab-players-crud',
                        badge: String(players.length),
                      },
                      {
                        id: 'admin' as const,
                        label: 'Input',
                        title: 'Input Pertandingan',
                        icon: ClipboardList,
                        btnId: 'nav-tab-admin',
                        live: true,
                      },
                    ]
                  : []),
              ]
            ).map((item) => {
              const Icon = item.icon;
              const isActive = tab === item.id;
              return (
                <button
                  key={item.id}
                  id={item.btnId}
                  title={item.title}
                  onClick={() => setTab(item.id)}
                  style={
                    isActive
                      ? {
                          backgroundColor: themeConfig.activeButtonColor,
                          color: themeConfig.activeButtonTextColor,
                        }
                      : undefined
                  }
                  className={`flex items-center gap-1.5 shrink-0 rounded-lg px-2.5 lg:px-3 py-1.5 text-[11px] lg:text-xs font-bold transition-all cursor-pointer min-h-[36px] active:scale-95 ${
                    isActive ? 'shadow-md font-black' : 'text-[#9C948A] hover:text-[#F2EDE4] hover:bg-[#241F1B]'
                  }`}
                >
                  <Icon size={14} className="shrink-0" />
                  <span>{item.label}</span>
                  {'badge' in item && item.badge ? (
                    <span
                      className="rounded-full px-1.5 py-0.5 text-[9px] font-bold leading-none"
                      style={
                        isActive
                          ? { backgroundColor: 'rgba(0,0,0,0.2)', color: themeConfig.activeButtonTextColor }
                          : { backgroundColor: `${themeConfig.activeButtonColor}25`, color: themeConfig.activeButtonColor }
                      }
                    >
                      {item.badge}
                    </span>
                  ) : null}
                  {'live' in item && item.live ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Non-blocking Firestore Banner / Notification */}
      {syncNotice && (
        <div className="sticky top-[61px] z-30 px-4 py-2 bg-gradient-to-r from-amber-950/95 to-[#2A1D13] border-b border-amber-500/40 text-xs text-[#F2EDE4] flex items-center justify-between shadow-lg">
          <div className="flex items-center gap-2 max-w-7xl mx-auto w-full">
            <span className="h-2 w-2 rounded-full bg-amber-400 shrink-0 animate-pulse" />
            <span className="font-medium text-amber-200">{syncNotice.message}</span>
            <button
              onClick={() => {
                const btn = document.getElementById('btn-firestore-status');
                if (btn) btn.click();
              }}
              className="ml-2 text-xs text-amber-300 underline hover:text-amber-200 font-semibold cursor-pointer shrink-0"
            >
              Status Firestore
            </button>
          </div>
          <button
            onClick={() => setSyncNotice(null)}
            className="text-[#9C948A] hover:text-[#F2EDE4] px-2 py-1 rounded text-sm cursor-pointer ml-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Main Content Body */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-3 sm:px-6 py-4 pb-24 md:py-6 md:pb-8">
        {/* TAB 1: DASHBOARD (Refurbished according to user requirements) */}
        {tab === 'dashboard' && (
          <DashboardView
            seasons={seasons}
            selectedSeasonId={selectedSeasonId}
            onSeasonChange={(id) => setSelectedSeasonId(id)}
            activeSeason={effectiveSeason}
            activeSeasonId={activeSeasonId}
            onSetActiveSeason={handleSetActiveSeason}
            seasonMatches={selectedSeasonMatches}
            players={players}
            heroes={heroes}
            onSelectPlayer={(pName) => handleViewPlayerProfile(pName)}
            onExportToAdmin={handleExportDraftToAdmin}
          />
        )}

        {/* TAB 2: RIWAYAT PERTANDINGAN (New dedicated tab with AI analysis highlight) */}
        {tab === 'matchHistory' && (
          <MatchHistoryView
            seasons={seasons}
            selectedSeasonId={selectedSeasonId}
            onSeasonChange={(id) => setSelectedSeasonId(id)}
            activeSeason={effectiveSeason}
            activeSeasonId={activeSeasonId}
            onSetActiveSeason={handleSetActiveSeason}
            matches={selectedSeasonMatches}
            onSelectMatch={(m) => setSelectedMatch(m)}
            onDeleteMatch={handleDeleteMatch}
            onEditMatch={handleEditMatch}
            onReanalyzeMatch={handleAnalyzeMatch}
            heroes={heroes}
            players={players}
            isAdmin={isAdmin}
          />
        )}

        {/* TAB 3: KLASEMEN LAGA AMAL (Multi-Season History) */}
        {tab === 'lagaAmal' && (
          <LagaAmalView
            seasons={seasons}
            activeSeasonId={activeSeasonId}
            selectedSeasonId={selectedSeasonId}
            onSeasonChange={(id) => setSelectedSeasonId(id)}
            onSetActiveSeason={handleSetActiveSeason}
            onUpdateSeason={handleUpdateSeason}
            onDeleteSeason={handleDeleteSeason}
            onViewPlayerProfile={handleViewPlayerProfile}
            isAdmin={isAdmin}
          />
        )}

        {/* TAB: LOBBY CHAT KOMUNITAS */}
        {tab === 'chat' && (
          <CommunityChat
            players={players}
            matches={matches}
            seasons={seasons}
            isAdmin={isAdmin}
            onOpenMatchDetail={(matchId) => {
              const found =
                matches.find((m) => String(m.id) === String(matchId)) ||
                selectedSeasonMatches.find((m) => String(m.id) === String(matchId));
              if (found) setSelectedMatch(found);
            }}
            onViewPlayerProfile={(nicknameOrId) => {
              handleViewPlayerProfile(nicknameOrId);
            }}
            activeSeason={effectiveSeason}
          />
        )}

        {/* TAB 3: PROFIL PEMAIN */}
        {tab === 'profile' && (
          <PlayerProfile
            players={players}
            selectedPlayerId={profilePlayerId}
            onSelectPlayer={(id) => setProfilePlayerId(id)}
            activeSeason={effectiveSeason}
            seasons={seasons}
            selectedSeasonId={selectedSeasonId}
            onSelectSeason={(seasonId) => setSelectedSeasonId(seasonId)}
            matches={selectedSeasonMatches}
            isAdmin={isAdmin}
            onUpdatePlayerAvatar={handleUpdatePlayerAvatar}
            onUpdatePlayerDetails={handleUpdatePlayerDetails}
            onGenerateJulukan={handleGeneratePlayerJulukan}
          />
        )}

        {/* TAB 4: INPUT MATCH — admin-only */}
        {tab === 'admin' && !isAdmin && (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-[#332C25] bg-[#1D1916] p-10 text-center">
            <Lock size={28} className="text-[#E8B33D]" />
            <h2 className="text-sm font-bold text-[#F2EDE4]">Halaman Khusus Admin</h2>
            <p className="max-w-xs text-xs text-[#9C948A]">
              Input pertandingan hanya bisa dilihat oleh admin. Masuk sebagai admin untuk mengaksesnya.
            </p>
            <button
              onClick={() => setIsLoginModalOpen(true)}
              className="flex items-center gap-1.5 rounded-xl bg-[#E8B33D] px-4 py-2 text-xs font-bold text-[#161311] hover:bg-[#F3C256] transition-colors cursor-pointer shadow-sm"
            >
              <Lock size={13} />
              <span>Masuk Admin</span>
            </button>
          </div>
        )}
        {tab === 'admin' && isAdmin && (
          <AdminInput
            players={players}
            heroes={heroes}
            matches={matches}
            seasons={seasons}
            activeSeasonId={activeSeasonId || selectedSeasonId}
            isAdmin={isAdmin}
            prefilledDraft={draftForAdmin}
            onOpenLogin={() => setIsLoginModalOpen(true)}
            onSaveMatch={handleSaveMatch}
            onAddPlayer={handleAddPlayer}
          />
        )}

        {/* TAB 5: DATABASE PEMAIN (CRUD) — admin-only, satu-satunya pintu CRUD */}
        {tab === 'players' && !isAdmin && (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-[#332C25] bg-[#1D1916] p-10 text-center">
            <Lock size={28} className="text-[#E8B33D]" />
            <h2 className="text-sm font-bold text-[#F2EDE4]">Halaman Khusus Admin</h2>
            <p className="max-w-xs text-xs text-[#9C948A]">
              Database pemain hanya bisa dilihat oleh admin. Masuk sebagai admin untuk mengaksesnya.
            </p>
            <button
              onClick={() => setIsLoginModalOpen(true)}
              className="flex items-center gap-1.5 rounded-xl bg-[#E8B33D] px-4 py-2 text-xs font-bold text-[#161311] hover:bg-[#F3C256] transition-colors cursor-pointer shadow-sm"
            >
              <Lock size={13} />
              <span>Masuk Admin</span>
            </button>
          </div>
        )}
        {tab === 'players' && isAdmin && (
          <PlayerCrudManager
            players={players}
            activeSeason={activeSeason}
            isAdmin={isAdmin}
            onAddPlayer={handleAddPlayer}
            onUpdatePlayer={handleUpdatePlayerDetails}
            onDeletePlayer={handleDeletePlayer}
            onGenerateJulukan={handleGeneratePlayerJulukan}
            onOpenLogin={() => setIsLoginModalOpen(true)}
            onSelectPlayer={(playerId) => handleViewPlayerProfile(playerId)}
          />
        )}
      </main>

      {/* FOOTER */}
      <footer className="border-t border-[#332C25] bg-[#191513] py-5 pb-24 md:pb-5 text-center text-xs text-[#9C948A]">
        <div className="mx-auto max-w-7xl px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[#F2EDE4]">Laga Amal Pantos</span>
            <span>·</span>
            <span>Komunitas Mobile Legends Pantos</span>
          </div>
          <div className="flex items-center gap-3 text-[11px]">
            <span className="text-emerald-400 font-medium flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 inline-block" />
              Firestore Database Live
            </span>
            <span>·</span>
            <span className="text-[#E8B33D]">Season {activeSeason.id.toUpperCase()}</span>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation Bar: Visible ONLY on mobile, hidden on md+ */}
      <nav
        id="mobile-bottom-nav"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[#332C25] bg-[#191513]/95 backdrop-blur-xl px-2 pt-1.5 shadow-[0_-10px_25px_rgba(0,0,0,0.6)]"
        style={{ paddingBottom: 'max(0.4rem, env(safe-area-inset-bottom))' }}
      >
        <div className={`grid ${isAdmin ? 'grid-cols-7' : 'grid-cols-5'} gap-0.5 max-w-lg mx-auto`}>
          {/* 1. Dashboard */}
          <button
            id="mobile-btn-dashboard"
            type="button"
            onClick={() => {
              setTab('dashboard');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex flex-col items-center justify-center py-1 rounded-xl transition-all cursor-pointer active:scale-95"
            style={tab === 'dashboard' ? { color: themeConfig.activeButtonColor } : { color: '#9C948A' }}
          >
            <div
              className="flex items-center justify-center h-7 w-12 rounded-full transition-all"
              style={tab === 'dashboard' ? { backgroundColor: `${themeConfig.activeButtonColor}25` } : undefined}
            >
              <Trophy
                size={18}
                style={tab === 'dashboard' ? { color: themeConfig.activeButtonColor } : undefined}
              />
            </div>
            <span
              className={`text-[10px] tracking-tight mt-0.5 ${tab === 'dashboard' ? 'font-black' : 'font-medium'}`}
            >
              Dashboard
            </span>
          </button>

          {/* 2. Riwayat */}
          <button
            id="mobile-btn-history"
            type="button"
            onClick={() => {
              setTab('matchHistory');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex flex-col items-center justify-center py-1 rounded-xl transition-all cursor-pointer active:scale-95"
            style={tab === 'matchHistory' ? { color: themeConfig.activeButtonColor } : { color: '#9C948A' }}
          >
            <div
              className="relative flex items-center justify-center h-7 w-12 rounded-full transition-all"
              style={tab === 'matchHistory' ? { backgroundColor: `${themeConfig.activeButtonColor}25` } : undefined}
            >
              <History
                size={18}
                style={tab === 'matchHistory' ? { color: themeConfig.activeButtonColor } : undefined}
              />
              {seasonMatches.length > 0 && (
                <span
                  className="absolute -top-0.5 right-1.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-1 text-[9px] font-black"
                  style={{
                    backgroundColor: themeConfig.activeButtonColor,
                    color: themeConfig.activeButtonTextColor,
                  }}
                >
                  {seasonMatches.length}
                </span>
              )}
            </div>
            <span
              className={`text-[10px] tracking-tight mt-0.5 ${tab === 'matchHistory' ? 'font-black' : 'font-medium'}`}
            >
              Riwayat
            </span>
          </button>

          {/* 3. Klasemen */}
          <button
            id="mobile-btn-standings"
            type="button"
            onClick={() => {
              setTab('lagaAmal');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex flex-col items-center justify-center py-1 rounded-xl transition-all cursor-pointer active:scale-95"
            style={tab === 'lagaAmal' ? { color: themeConfig.activeButtonColor } : { color: '#9C948A' }}
          >
            <div
              className="flex items-center justify-center h-7 w-12 rounded-full transition-all"
              style={tab === 'lagaAmal' ? { backgroundColor: `${themeConfig.activeButtonColor}25` } : undefined}
            >
              <Flame
                size={18}
                style={tab === 'lagaAmal' ? { color: themeConfig.activeButtonColor } : undefined}
              />
            </div>
            <span
              className={`text-[10px] tracking-tight mt-0.5 ${tab === 'lagaAmal' ? 'font-black' : 'font-medium'}`}
            >
              Klasemen
            </span>
          </button>

          {/* 4. Chat */}
          <button
            id="mobile-btn-chat"
            type="button"
            onClick={() => {
              setTab('chat');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex flex-col items-center justify-center py-1 rounded-xl transition-all cursor-pointer active:scale-95"
            style={tab === 'chat' ? { color: themeConfig.activeButtonColor } : { color: '#9C948A' }}
          >
            <div
              className="relative flex items-center justify-center h-7 w-12 rounded-full transition-all"
              style={tab === 'chat' ? { backgroundColor: `${themeConfig.activeButtonColor}25` } : undefined}
            >
              <MessageSquare
                size={18}
                style={tab === 'chat' ? { color: themeConfig.activeButtonColor } : undefined}
              />
              <span className="absolute top-1 right-2.5 h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <span
              className={`text-[10px] tracking-tight mt-0.5 ${tab === 'chat' ? 'font-black' : 'font-medium'}`}
            >
              Chat
            </span>
          </button>

          {/* 5. Profil */}
          <button
            id="mobile-btn-profile"
            type="button"
            onClick={() => {
              setTab('profile');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex flex-col items-center justify-center py-1 rounded-xl transition-all cursor-pointer active:scale-95"
            style={tab === 'profile' ? { color: themeConfig.activeButtonColor } : { color: '#9C948A' }}
          >
            <div
              className="flex items-center justify-center h-7 w-12 rounded-full transition-all"
              style={tab === 'profile' ? { backgroundColor: `${themeConfig.activeButtonColor}25` } : undefined}
            >
              <UserRound
                size={18}
                style={tab === 'profile' ? { color: themeConfig.activeButtonColor } : undefined}
              />
            </div>
            <span
              className={`text-[10px] tracking-tight mt-0.5 ${tab === 'profile' ? 'font-black' : 'font-medium'}`}
            >
              Profil
            </span>
          </button>

          {isAdmin && (
            <button
              id="mobile-btn-players"
              type="button"
              onClick={() => {
                setTab('players');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="flex flex-col items-center justify-center py-1 rounded-xl transition-all cursor-pointer active:scale-95"
              style={tab === 'players' ? { color: themeConfig.activeButtonColor } : { color: '#9C948A' }}
            >
              <div
                className="flex items-center justify-center h-7 w-12 rounded-full transition-all"
                style={tab === 'players' ? { backgroundColor: `${themeConfig.activeButtonColor}25` } : undefined}
              >
                <Users
                  size={18}
                  style={tab === 'players' ? { color: themeConfig.activeButtonColor } : undefined}
                />
              </div>
              <span
                className={`text-[10px] tracking-tight mt-0.5 ${tab === 'players' ? 'font-black' : 'font-medium'}`}
              >
                Pemain
              </span>
            </button>
          )}

          {/* Input — admin-only */}
          {isAdmin && (
            <button
              id="mobile-btn-admin"
              type="button"
              onClick={() => {
                setTab('admin');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="flex flex-col items-center justify-center py-1 rounded-xl transition-all cursor-pointer active:scale-95"
              style={tab === 'admin' ? { color: themeConfig.activeButtonColor } : { color: '#9C948A' }}
            >
              <div
                className="relative flex items-center justify-center h-7 w-12 rounded-full transition-all"
                style={tab === 'admin' ? { backgroundColor: `${themeConfig.activeButtonColor}25` } : undefined}
              >
                <ClipboardList
                  size={18}
                  style={tab === 'admin' ? { color: themeConfig.activeButtonColor } : undefined}
                />
                <span className="absolute top-1 right-2.5 h-2 w-2 rounded-full bg-emerald-400 animate-pulse ring-2 ring-[#191513]" />
              </div>
              <span
                className={`text-[10px] tracking-tight mt-0.5 ${tab === 'admin' ? 'font-black' : 'font-medium'}`}
              >
                Input
              </span>
            </button>
          )}
        </div>
      </nav>

      {/* MODALS */}
      {/* Player Modal */}
      {selectedPlayer && (
        <PlayerModal
          player={selectedPlayer}
          matches={matches}
          onClose={() => setSelectedPlayer(null)}
          onViewProfile={() => {
            handleViewPlayerProfile(selectedPlayer.id);
            setSelectedPlayer(null);
          }}
        />
      )}

      {/* Match Detail Modal */}
      {selectedMatch && (
        <MatchDetailModal
          match={selectedMatch}
          isAdmin={isAdmin}
          heroes={heroes}
          players={players}
          seasons={seasons}
          matches={matches}
          onClose={() => setSelectedMatch(null)}
          onDeleteMatch={(id, season) => handleDeleteMatch(id, season)}
          onEditMatch={handleEditMatch}
          onReanalyzeMatch={(id, s) => handleAnalyzeMatch(id, s || selectedMatch?.season)}
          onSelectPlayer={(name) => {
            handleViewPlayerProfile(name);
            setSelectedMatch(null);
          }}
        />
      )}

      {/* Admin Login Modal */}
      {isLoginModalOpen && (
        <AdminLoginModal
          isOpen={isLoginModalOpen}
          onClose={() => setIsLoginModalOpen(false)}
          onLoginSuccess={() => {
            setIsAdmin(true);
            setIsLoginModalOpen(false);
          }}
        />
      )}

      {/* Background & Theme Settings Modal */}
      {isBgModalOpen && (
        <BackgroundSettingsModal
          isOpen={isBgModalOpen}
          themeConfig={themeConfig}
          onSaveTheme={handleSaveTheme}
          onClose={() => setIsBgModalOpen(false)}
        />
      )}

      {/* Season Wrapped reels (auto popup after a season ends + manual open) */}
      <SeasonWrappedLauncher seasons={seasons} matches={matches} />
      <PlaylistPlayer isAdmin={isAdmin} />
    </div>
    </PlayerAuthProvider>
  );
}
