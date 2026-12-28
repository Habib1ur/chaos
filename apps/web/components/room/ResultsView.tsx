'use client';

import { useEffect, useState } from 'react';
import { Award, Check, Crown, Receipt, RotateCcw, Share2, Trophy } from 'lucide-react';
import type { GameResultSummary } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';
import { AvatarBadge } from '../shared/AvatarBadge';
import { ArcadeSpinner } from '../shared/ArcadeLoading';
import { ChaosReceiptModal } from './ChaosReceiptModal';

export function ResultsView({
  results,
  isHost,
}: {
  results: GameResultSummary;
  isHost: boolean;
}) {
  const socket = getChaosSocket();
  const [shared, setShared] = useState(false);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<'play-again' | 'lobby' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const handlePlayAgain = () => {
    if (pendingAction) return;
    setActionError(null);
    setPendingAction('play-again');
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      setPendingAction(null);
    }, 6000);
    socket.emit('game:start', (res) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      setPendingAction(null);
      if (!res?.ok && res?.error) {
        setActionError(res.error);
      }
    });
  };

  const handleReturnLobby = () => {
    if (pendingAction) return;
    setActionError(null);
    setPendingAction('lobby');
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      setPendingAction(null);
    }, 6000);
    socket.emit('game:return-lobby', (res) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      setPendingAction(null);
      if (!res?.ok && res?.error) {
        setActionError(res.error);
      }
    });
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      chaosSound.clap();
    }, 220);
    return () => clearTimeout(timer);
  }, []);

  const shareSummary = async () => {
    const lines = [
      `🎉 CHAOS — ${results.gameName} Results`,
      ...results.rankings.map(
        (r) => `#${r.rank} ${r.nickname} — ${r.score} pts${r.badge ? ` (${r.badge})` : ''}`
      ),
      'Play together on CHAOS!',
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setShared(true);
      setTimeout(() => setShared(false), 2200);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const topThree = results.rankings.slice(0, 3);
  const podiumOrder =
    topThree.length >= 3
      ? [topThree[1], topThree[0], topThree[2]]
      : topThree;
  const remainingRankings =
    results.rankings.length > 3 ? results.rankings.slice(3) : [];

  return (
    <div className="arcade-card p-5 sm:p-8 space-y-6 relative overflow-hidden">
      <div className="text-center space-y-2">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-arcade-orange to-arcade-purple text-arcade-bg mx-auto flex items-center justify-center shadow-glow">
          <Trophy className="w-7 h-7" />
        </div>
        <span className="inline-block font-mono text-xs font-bold uppercase tracking-widest text-arcade-lime">
          Match Complete
        </span>
        <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-arcade-text">
          {results.gameName} Podium
        </h2>
      </div>

      {/* Arcade Podium (Top 3) */}
      {topThree.length > 0 && (
        <div
          className={`grid gap-3 items-end pt-2 ${
            topThree.length === 1
              ? 'grid-cols-1 max-w-xs mx-auto'
              : topThree.length === 2
                ? 'grid-cols-2'
                : 'grid-cols-1 sm:grid-cols-3'
          }`}
        >
          {podiumOrder.map((r) => {
            if (!r) return null;
            const isFirst = r.rank === 1;
            const isSecond = r.rank === 2;
            return (
              <div
                key={r.playerId}
                className={`p-4 rounded-card border-2 flex flex-col items-center text-center gap-2 transition-all ${
                  isFirst
                    ? 'sm:order-2 border-arcade-orange bg-arcade-orange/15 shadow-glow sm:pb-7'
                    : isSecond
                      ? 'sm:order-1 border-arcade-purple/60 bg-arcade-purple/10 sm:pb-5'
                      : 'sm:order-3 border-arcade-lime/50 bg-arcade-lime/10'
                }`}
              >
                <span
                  className={`arcade-pill font-mono text-xs tabular-nums font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-btn inline-flex items-center gap-1 ${
                    isFirst
                      ? 'bg-arcade-orange text-arcade-bg'
                      : isSecond
                        ? 'bg-arcade-purple text-arcade-bg'
                        : 'bg-arcade-lime text-arcade-bg'
                  }`}
                >
                  {isFirst && <Crown className="w-3 h-3" />}
                  #{r.rank}
                </span>

                <AvatarBadge avatarId={r.avatarId} size={isFirst ? 'lg' : 'md'} />

                <div className="min-w-0 w-full">
                  <p className="font-display font-bold text-sm sm:text-base text-arcade-text truncate">
                    {r.nickname}
                  </p>
                  {r.badge && (
                    <p className="text-xs font-semibold text-arcade-lime inline-flex items-center justify-center gap-1 max-w-full">
                      <Award className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{r.badge}</span>
                    </p>
                  )}
                </div>

                <span className="font-mono tabular-nums font-extrabold text-lg text-arcade-text">
                  {r.score} <span className="text-xs text-arcade-text-muted">pts</span>
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Remaining Standings (#4+) */}
      {remainingRankings.length > 0 && (
        <div className="space-y-2">
          {remainingRankings.map((r) => (
            <div
              key={r.playerId}
              className="p-3 rounded-btn border border-arcade-border bg-arcade-bg-secondary flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-mono tabular-nums font-extrabold text-sm w-6 text-center text-arcade-text-muted">
                  #{r.rank}
                </span>
                <AvatarBadge avatarId={r.avatarId} size="sm" />
                <div className="min-w-0">
                  <p className="font-bold text-sm text-arcade-text truncate">{r.nickname}</p>
                  {r.badge && (
                    <span className="text-xs font-semibold text-arcade-purple inline-flex items-center gap-1">
                      <Award className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{r.badge}</span>
                    </span>
                  )}
                </div>
              </div>
              <span className="font-mono tabular-nums font-extrabold text-sm text-arcade-text-secondary shrink-0">
                {r.score} pts
              </span>
            </div>
          ))}
        </div>
      )}

      {actionError && (
        <p className="text-xs font-semibold text-arcade-error bg-arcade-error/15 border border-arcade-error/35 px-3 py-2 rounded-btn" role="alert">
          {actionError}
        </p>
      )}

      <div className="flex flex-col sm:flex-row flex-wrap gap-3 pt-2 border-t border-arcade-divider">
        <button
          type="button"
          onClick={() => setReceiptOpen(true)}
          className="arcade-btn-secondary border-arcade-purple/50 text-arcade-purple"
        >
          <Receipt className="w-4 h-4" />
          <span>Chaos Receipt</span>
        </button>

        <button type="button" onClick={shareSummary} className="arcade-btn-secondary">
          {shared ? <Check className="w-4 h-4 text-arcade-lime" /> : <Share2 className="w-4 h-4" />}
          <span>{shared ? 'Copied!' : 'Copy Text'}</span>
        </button>

        {isHost ? (
          <>
            <button
              type="button"
              disabled={pendingAction !== null}
              onClick={handlePlayAgain}
              className="arcade-btn-primary flex-1"
            >
              {pendingAction === 'play-again' ? (
                <ArcadeSpinner size="sm" tone="current" decorative />
              ) : (
                <RotateCcw className="w-4 h-4" />
              )}
              <span>{pendingAction === 'play-again' ? 'Starting...' : 'Play Again'}</span>
            </button>
            <button
              type="button"
              disabled={pendingAction !== null}
              onClick={handleReturnLobby}
              className="arcade-btn-secondary flex-1"
            >
              {pendingAction === 'lobby' && (
                <ArcadeSpinner size="sm" tone="current" decorative />
              )}
              <span>{pendingAction === 'lobby' ? 'Returning...' : 'Switch Game / Lobby'}</span>
            </button>
          </>
        ) : (
          <p className="text-center text-sm text-arcade-text-secondary flex-1 self-center">
            Waiting for the host to start another round...
          </p>
        )}
      </div>

      <ChaosReceiptModal
        open={receiptOpen}
        onClose={() => setReceiptOpen(false)}
        results={results}
      />
    </div>
  );
}
