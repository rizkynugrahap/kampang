import React, { useState, useEffect } from 'react';
import { X, Trophy, Calendar, RefreshCw, Bot, Trash2, Pencil } from 'lucide-react';
import { Match, Medal, Hero, Player, LagaAmalSeasonData } from '../types';
import { HeroAvatar } from './HeroAvatar';
import { PlayerAvatar } from './PlayerAvatar';
import { EditMatchModal, EditMatchSaveData } from './EditMatchModal';
import { generateHeuristicMatchAnalysis } from '../utils/matchAnalysis';
import { getMatchDisplayNumber } from '../utils/matchSequence';
import { teamDisplayName } from '../utils/teamLabels';
import { MatchCommentatorPlayer } from './MatchCommentatorPlayer';

interface MatchDetailModalProps {
  match: Match | null;
  isAdmin?: boolean;
  heroes?: Hero[];
  players?: Player[];
  seasons?: LagaAmalSeasonData[];
  matches?: Match[];
  onClose: () => void;
  onReanalyze?: (matchId: number, season?: string) => Promise<void>;
  onReanalyzeMatch?: (matchId: number, season?: string) => Promise<void>;
  onDeleteMatch?: (matchId: number, matchSeason?: string) => void | Promise<void>;
  onEditMatch?: (originalMatch: Match, updates: EditMatchSaveData) => Promise<boolean>;
  onSelectPlayer?: (name: string) => void;
}

const MEDAL_BADGES: Record<Medal, { bg: string; text: string; label: string }> = {
  MVP: { bg: 'bg-[#E8B33D]', text: 'text-[#161311]', label: 'MVP' },
  Gold: { bg: 'bg-[#D8A93A]', text: 'text-[#161311]', label: 'Gold' },
  Silver: { bg: 'bg-[#B9B2A8]', text: 'text-[#161311]', label: 'Silver' },
  Coklat: { bg: 'bg-[#6B4226]', text: 'text-[#F2EDE4]', label: 'Coklat' },
};

export const MatchDetailModal: React.FC<MatchDetailModalProps> = ({
  match,
  isAdmin = false,
  heroes = [],
  players = [],
  seasons = [],
  matches = [],
  onClose,
  onReanalyze,
  onReanalyzeMatch,
  onDeleteMatch,
  onEditMatch,
  onSelectPlayer,
}) => {
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const reanalyzeFn = onReanalyzeMatch || onReanalyze;

  if (!match) return null;

  const isPohonWinner = match.winner === 'Tim Pohon';

  const handleReanalyze = async () => {
    if (!isAdmin || !reanalyzeFn) return;
    setIsReanalyzing(true);
    try {
      await reanalyzeFn(match.id, match.season);
    } finally {
      setIsReanalyzing(false);
    }
  };

  const handleDelete = async () => {
    if (!onDeleteMatch) return;
    setIsDeleting(true);
    try {
      await onDeleteMatch(match.id, match.season);
      onClose();
    } catch (e) {
      console.warn('Error in modal delete match:', e);
    } finally {
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  const analysisDisplay = match.ai_analysis || generateHeuristicMatchAnalysis(match);

  return (
    <div
      id="match-detail-modal-backdrop"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        id="match-detail-modal-card"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-[#332C25] bg-[#1D1916] p-5 shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#332C25] pb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded bg-[#241F1B] px-2 py-0.5 font-bold text-xs text-[#E8B33D]">
                Match #{getMatchDisplayNumber(match)}
              </span>
              <span className="text-xs text-[#9C948A]">Laga Amal</span>
              <span className="text-xs text-[#9C948A]">· {match.season}</span>
            </div>
            <h3 className="mt-1 flex items-center gap-2 font-bold text-lg text-[#F2EDE4]">
              <span>Pemenang:</span>
              <span
                className={
                  isPohonWinner ? 'text-[#4F7942]' : 'text-[#C97A3D]'
                }
              >
                {teamDisplayName(match.winner)}
              </span>
            </h3>
            <p className="flex items-center gap-1 text-xs text-[#9C948A]">
              <Calendar size={12} /> {match.date}
            </p>
          </div>
          <button
            id="close-match-detail-btn"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#9C948A] hover:bg-[#241F1B] hover:text-[#F2EDE4]"
            aria-label="Tutup"
          >
            <X size={18} />
          </button>
        </div>

        {/* Rosters comparison */}
        <div className="my-4 space-y-4">
          {/* Tim Kiri */}
          <div
            className={`rounded-xl border p-3.5 ${
              isPohonWinner
                ? 'border-[#4F7942]/60 bg-[#4F7942]/10'
                : 'border-[#332C25] bg-[#241F1B]/60'
            }`}
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="font-bold text-xs text-[#4F7942] uppercase tracking-wider">
                Tim Kiri {isPohonWinner && '👑 Menang'}
              </span>
              <span className="text-[11px] text-[#9C948A]">
                {match.pohon.length} Pemain
              </span>
            </div>
            <div className="space-y-2">
              {match.pohon.map((p, idx) => {
                const badge = MEDAL_BADGES[p.medal] || MEDAL_BADGES.Silver;
                return (
                  <div
                    key={p.id || idx}
                    onClick={() => onSelectPlayer && onSelectPlayer(p.player_name)}
                    className={`flex items-center justify-between rounded-lg bg-[#191513]/80 px-3 py-2 text-xs border border-[#2A231D] ${
                      onSelectPlayer ? 'cursor-pointer hover:border-[#4F7942]/60 hover:bg-[#241F1B]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <PlayerAvatar name={p.player_name} size="sm" team="Pohon" />
                      <div>
                        <span className="font-semibold text-[#F2EDE4] block">
                          {p.player_name}
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <HeroAvatar heroName={p.hero_name} size="xs" shape="circle" />
                          <span className="text-[11px] text-[#9C948A]">{p.hero_name}</span>
                        </div>
                      </div>
                    </div>
                    <span
                      className={`rounded px-2 py-0.5 font-bold text-[10px] tracking-wide uppercase ${badge.bg} ${badge.text}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tim Kanan */}
          <div
            className={`rounded-xl border p-3.5 ${
              !isPohonWinner
                ? 'border-[#C97A3D]/60 bg-[#C97A3D]/10'
                : 'border-[#332C25] bg-[#241F1B]/60'
            }`}
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="font-bold text-xs text-[#C97A3D] uppercase tracking-wider">
                Tim Kanan {!isPohonWinner && '👑 Menang'}
              </span>
              <span className="text-[11px] text-[#9C948A]">
                {match.lobby.length} Pemain
              </span>
            </div>
            <div className="space-y-2">
              {match.lobby.map((p, idx) => {
                const badge = MEDAL_BADGES[p.medal] || MEDAL_BADGES.Silver;
                return (
                  <div
                    key={p.id || idx}
                    onClick={() => onSelectPlayer && onSelectPlayer(p.player_name)}
                    className={`flex items-center justify-between rounded-lg bg-[#191513]/80 px-3 py-2 text-xs border border-[#2A231D] ${
                      onSelectPlayer ? 'cursor-pointer hover:border-[#C97A3D]/60 hover:bg-[#241F1B]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <PlayerAvatar name={p.player_name} size="sm" team="Lobby" />
                      <div>
                        <span className="font-semibold text-[#F2EDE4] block">
                          {p.player_name}
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <HeroAvatar heroName={p.hero_name} size="xs" shape="circle" />
                          <span className="text-[11px] text-[#9C948A]">{p.hero_name}</span>
                        </div>
                      </div>
                    </div>
                    <span
                      className={`rounded px-2 py-0.5 font-bold text-[10px] tracking-wide uppercase ${badge.bg} ${badge.text}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* AI Analysis section */}
        <div className="rounded-xl border border-[#332C25] bg-[#241F1B] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-md bg-[#E8B33D]/20 text-[#E8B33D]">
                <Bot size={14} />
              </div>
              <h4 className="font-bold text-xs text-[#E8B33D] uppercase tracking-wider">
                Analisis Pertandingan AI (Gemini)
              </h4>
            </div>
            {isAdmin && reanalyzeFn && (
              <button
                id="reanalyze-match-btn"
                onClick={handleReanalyze}
                disabled={isReanalyzing}
                className="flex items-center gap-1.5 rounded-lg border border-[#332C25] bg-[#1D1916] px-2.5 py-1 text-[11px] font-medium text-[#E8B33D] hover:border-[#E8B33D]/40 hover:bg-[#241F1B] disabled:opacity-50 transition-all cursor-pointer"
                title="Generate ulang analisis dengan Gemini AI"
              >
                <RefreshCw
                  size={12}
                  className={isReanalyzing ? 'animate-spin text-[#E8B33D]' : ''}
                />
                <span>{isReanalyzing ? 'Menganalisis...' : 'Analisis Ulang'}</span>
              </button>
            )}
          </div>

          {/* Sound Commentator Player */}
          {analysisDisplay && !isReanalyzing && (
            <MatchCommentatorPlayer
              matchId={match.id}
              analysisText={analysisDisplay}
              variant="full"
              matchTitle={`Match #${getMatchDisplayNumber(match)}`}
            />
          )}

          <div className="text-xs leading-relaxed text-[#F2EDE4] whitespace-pre-line bg-[#1A1613]/70 p-3 rounded-lg border border-[#332C25]/60">
            {isReanalyzing ? (
              <div className="space-y-2 py-1">
                <div className="flex items-center gap-2 text-[#E8B33D]">
                  <RefreshCw size={14} className="animate-spin" />
                  <span className="font-medium">AI Gemini sedang menganalisis jalannya pertandingan...</span>
                </div>
                <p className="text-[#9C948A] opacity-80 border-t border-[#332C25]/60 pt-2 text-[11px]">
                  {analysisDisplay}
                </p>
              </div>
            ) : (
              analysisDisplay
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          {isAdmin && onEditMatch && (
            <button
              id="edit-match-modal-btn"
              onClick={() => setIsEditing(true)}
              className="flex items-center gap-1.5 rounded-lg border border-[#332C25] bg-[#241F1B] px-3 py-2 font-medium text-xs text-[#E8B33D] hover:bg-[#2e2722] hover:border-[#E8B33D]/40 transition-all cursor-pointer"
            >
              <Pencil size={13} />
              <span>Edit Match</span>
            </button>
          )}

          {isAdmin && onDeleteMatch ? (
            showDeleteConfirm ? (
              <div className="flex items-center gap-2 rounded-lg border border-red-900/60 bg-red-950/40 p-1.5">
                <span className="text-xs font-semibold text-red-300 pl-1">Hapus match ini?</span>
                <button
                  id="confirm-delete-match-modal-btn"
                  onClick={handleDelete}
                  disabled={isDeleting}
                  className="flex items-center gap-1 rounded-md bg-red-600 px-3 py-1 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Trash2 size={12} />
                  <span>{isDeleting ? 'Menghapus...' : 'Ya, Hapus'}</span>
                </button>
                <button
                  id="cancel-delete-match-modal-btn"
                  onClick={() => setShowDeleteConfirm(false)}
                  disabled={isDeleting}
                  className="rounded-md border border-[#332C25] bg-[#1D1916] px-2.5 py-1 text-xs text-[#9C948A] hover:text-[#F2EDE4] transition-colors cursor-pointer"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                id="delete-match-modal-btn"
                onClick={() => setShowDeleteConfirm(true)}
                disabled={isDeleting}
                className="flex items-center gap-1.5 rounded-lg border border-red-900/40 bg-red-950/20 px-3 py-2 font-medium text-xs text-red-400 hover:bg-red-900/30 hover:border-red-800 disabled:opacity-50 transition-all cursor-pointer"
              >
                <Trash2 size={13} />
                <span>Hapus Match</span>
              </button>
            )
          ) : (
            <div />
          )}

          <button
            id="close-match-detail-footer-btn"
            onClick={onClose}
            className="rounded-lg border border-[#332C25] bg-[#241F1B] px-5 py-2 font-semibold text-xs text-[#F2EDE4] hover:bg-[#2e2722] cursor-pointer ml-auto"
          >
            Tutup
          </button>
        </div>
      </div>

      {isEditing && onEditMatch && (
        <div onClick={(e) => e.stopPropagation()}>
          <EditMatchModal
            match={match}
            heroes={heroes}
            players={players}
            seasons={seasons}
            matches={matches}
            onClose={() => setIsEditing(false)}
            onSave={onEditMatch}
          />
        </div>
      )}
    </div>
  );
};
