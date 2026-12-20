import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { ChessPiece, ChessState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '../../lib/socket';
import { AvatarBadge } from '../AvatarBadge';
import { ArcadeButton, ArcadeCard } from '../arcade/ArcadeUI';
import { colors } from '../../theme/colors';
import { triggerHaptic } from '../../lib/feedback';
import { chaosSound } from '../../lib/sound';

const FILES = 'abcdefgh';
const RANKS = '87654321';

const GLYPH: Record<string, string> = {
  K: '♚',
  Q: '♛',
  R: '♜',
  B: '♝',
  N: '♞',
  P: '♟',
};

function pieceGlyph(p: ChessPiece): string {
  return GLYPH[p[1]] ?? '?';
}

interface Props {
  room: RoomState;
  state: ChessState;
  playerId: string | null;
  isHost: boolean;
}

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function ChessView({ room, state, playerId, isHost }: Props) {
  const socket = getChaosSocket();
  const [selectedSq, setSelectedSq] = useState<number | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: number; to: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (state.phase !== 'playing' || !state.timeControlSec) return;
    const t = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(t);
  }, [state.phase, state.timeControlSec]);

  const liveClock = (color: 'w' | 'b'): number | null => {
    if (!state.timeControlSec || state.timeControlSec <= 0) return null;
    const base = color === 'w' ? state.whiteTimeMs : state.blackTimeMs;
    if (base === undefined) return null;
    if (state.phase !== 'playing' || state.turn !== color || !state.clockUpdatedAt) return base;
    return Math.max(0, base - Math.max(0, nowMs - state.clockUpdatedAt));
  };
  const topClockMs = liveClock(playerId === state.blackPlayerId ? 'w' : 'b');
  const bottomClockMs = liveClock(playerId === state.blackPlayerId ? 'b' : 'w');

  const whitePlayer = room.players.find((p) => p.id === state.whitePlayerId);
  const blackPlayer = room.players.find((p) => p.id === state.blackPlayerId);
  const isParticipant = playerId === state.whitePlayerId || playerId === state.blackPlayerId;
  const myColor: 'w' | 'b' | null =
    playerId === state.whitePlayerId ? 'w' : playerId === state.blackPlayerId ? 'b' : null;
  const isMyTurn = state.phase === 'playing' && state.currentTurnPlayerId === playerId;
  const flipped = myColor === 'b';

  const legalByFrom = useMemo(() => {
    const map = new Map<number, { to: number; isCapture?: boolean; isPromotion?: boolean }[]>();
    for (const m of state.legalMoves) {
      const list = map.get(m.from) ?? [];
      list.push(m);
      map.set(m.from, list);
    }
    return map;
  }, [state.legalMoves]);

  const targets = selectedSq !== null ? legalByFrom.get(selectedSq) ?? [] : [];
  const targetMap = useMemo(() => {
    const map = new Map<number, { isCapture?: boolean; isPromotion?: boolean }>();
    for (const t of targets) map.set(t.to, t);
    return map;
  }, [targets]);

  const checkKingSq = useMemo(() => {
    if (!state.inCheckColor) return -1;
    const target: ChessPiece = `${state.inCheckColor}K`;
    return state.board.findIndex((p) => p === target);
  }, [state.board, state.inCheckColor]);

  const sendMove = (from: number, to: number, promotion?: 'Q' | 'R' | 'B' | 'N') => {
    setError(null);
    setSelectedSq(null);
    setPendingPromo(null);
    if (state.board[to] !== null) chaosSound.capture();
    else chaosSound.move();
    socket.emit('game:action', { action: 'move', data: { from, to, promotion } }, (res) => {
      if (res && !res.ok && res.error) {
        triggerHaptic('error');
        setError(res.error);
      }
    });
  };

  const handleSquarePress = (sq: number) => {
    if (!isMyTurn) return;
    const piece = state.board[sq];

    if (selectedSq !== null) {
      const move = targetMap.get(sq);
      if (move) {
        if (move.isPromotion) {
          setPendingPromo({ from: selectedSq, to: sq });
          return;
        }
        sendMove(selectedSq, sq);
        return;
      }
      if (sq === selectedSq) {
        setSelectedSq(null);
        return;
      }
    }

    if (piece && piece[0] === myColor && legalByFrom.has(sq)) {
      triggerHaptic('light');
      setSelectedSq(sq);
    } else {
      setSelectedSq(null);
    }
  };

  const handleResign = () => {
    setError(null);
    triggerHaptic('light');
    socket.emit('game:action', { action: 'resign' }, (res) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  };

  const handleNextRound = () => {
    setError(null);
    setSelectedSq(null);
    setPendingPromo(null);
    triggerHaptic('light');
    socket.emit('game:action', { action: 'next-round' }, (res) => {
      if (res && !res.ok && res.error) setError(res.error);
    });
  };

  const displayIndices = useMemo(() => {
    const arr: number[] = [];
    for (let i = 0; i < 64; i++) arr.push(flipped ? 63 - i : i);
    return arr;
  }, [flipped]);

  const topPlayer = flipped ? whitePlayer : blackPlayer;
  const bottomPlayer = flipped ? blackPlayer : whitePlayer;
  const topColor: 'w' | 'b' = flipped ? 'w' : 'b';
  const bottomColor: 'w' | 'b' = flipped ? 'b' : 'w';
  const topCaptured = flipped ? state.capturedByWhite : state.capturedByBlack;
  const bottomCaptured = flipped ? state.capturedByBlack : state.capturedByWhite;
  const topWins = topPlayer ? state.wins[topPlayer.id] ?? 0 : 0;
  const bottomWins = bottomPlayer ? state.wins[bottomPlayer.id] ?? 0 : 0;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Meta Bar */}
      <ArcadeCard style={styles.metaBar}>
        <Text style={styles.metaText}>R{state.round}</Text>
        <View
          style={[
            styles.statusPill,
            state.phase === 'round-over'
              ? { backgroundColor: colors.lime }
              : state.inCheckColor
                ? { backgroundColor: colors.error }
                : isMyTurn
                  ? { backgroundColor: colors.orange }
                  : { backgroundColor: '#24242F' },
          ]}
        >
          <Text
            style={[
              styles.statusText,
              (state.phase === 'round-over' || isMyTurn || !!state.inCheckColor) && {
                color: state.inCheckColor && state.phase !== 'round-over' ? '#FFF' : '#101014',
              },
            ]}
            numberOfLines={1}
          >
            {state.phase === 'playing' && isMyTurn && !state.inCheckColor
              ? `Your Turn (${myColor === 'w' ? 'White' : 'Black'})`
              : state.lastActionText}
          </Text>
        </View>
        <Text style={styles.metaText}>{state.draws}D</Text>
      </ArcadeCard>

      {/* Top Player */}
      <View
        style={[
          styles.playerStrip,
          state.turn === topColor && state.phase === 'playing' && styles.playerStripActiveO,
        ]}
      >
        <AvatarBadge avatarId={topPlayer?.avatarId ?? 'ninja'} size="sm" />
        <View style={{ flex: 1 }}>
          <Text style={styles.playerName} numberOfLines={1}>
            {topPlayer?.nickname ?? (topColor === 'w' ? 'White' : 'Black')}{' '}
            <Text style={styles.colorTag}>{topColor === 'w' ? 'WHITE' : 'BLACK'}</Text>
          </Text>
          <Text style={styles.capturedText} numberOfLines={1}>
            {topCaptured.map((p) => pieceGlyph(p)).join(' ')}
          </Text>
        </View>
        {topClockMs !== null && (
          <Text style={[styles.clockPill, topClockMs < 15000 && styles.clockLow]}>
            {formatClock(topClockMs)}
          </Text>
        )}
        <Text style={styles.winCount}>{topWins}W</Text>
      </View>

      {/* 8x8 Board */}
      <ArcadeCard style={styles.boardCard}>
        <View style={styles.board}>
          {displayIndices.map((sq) => {
            const row = Math.floor(sq / 8);
            const col = sq % 8;
            const isLight = (row + col) % 2 === 0;
            const piece = state.board[sq];
            const isSelected = selectedSq === sq;
            const moveTarget = targetMap.get(sq);
            const isLast =
              state.lastMove !== null &&
              (state.lastMove.from === sq || state.lastMove.to === sq);
            const isCheckSq = sq === checkKingSq;

            const bgColor = isCheckSq
              ? 'rgba(239,68,68,0.6)'
              : isSelected
                ? 'rgba(255,101,72,0.48)'
                : isLast
                  ? isLight
                    ? '#465134'
                    : '#333C26'
                  : isLight
                    ? '#2C2A3B'
                    : '#171620';

            return (
              <Pressable
                key={sq}
                onPress={() => handleSquarePress(sq)}
                style={[styles.square, { backgroundColor: bgColor }]}
              >
                {((!flipped && col === 0) || (flipped && col === 7)) && (
                  <Text style={styles.coordRank}>{RANKS[row]}</Text>
                )}
                {((!flipped && row === 7) || (flipped && row === 0)) && (
                  <Text style={styles.coordFile}>{FILES[col]}</Text>
                )}

                {moveTarget && !moveTarget.isCapture && <View style={styles.moveDot} />}
                {moveTarget && moveTarget.isCapture && <View style={styles.captureRing} />}

                {piece && (
                  <Text
                    style={[
                      styles.piece,
                      piece[0] === 'w' ? styles.pieceWhite : styles.pieceBlack,
                    ]}
                  >
                    {pieceGlyph(piece)}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      </ArcadeCard>

      {/* Bottom Player */}
      <View
        style={[
          styles.playerStrip,
          state.turn === bottomColor && state.phase === 'playing' && styles.playerStripActiveX,
        ]}
      >
        <AvatarBadge avatarId={bottomPlayer?.avatarId ?? 'fox'} size="sm" />
        <View style={{ flex: 1 }}>
          <Text style={styles.playerName} numberOfLines={1}>
            {bottomPlayer?.nickname ?? (bottomColor === 'w' ? 'White' : 'Black')}{' '}
            <Text style={styles.colorTag}>{bottomColor === 'w' ? 'WHITE' : 'BLACK'}</Text>
          </Text>
          <Text style={styles.capturedText} numberOfLines={1}>
            {bottomCaptured.map((p) => pieceGlyph(p)).join(' ')}
          </Text>
        </View>
        {bottomClockMs !== null && (
          <Text style={[styles.clockPill, bottomClockMs < 15000 && styles.clockLow]}>
            {formatClock(bottomClockMs)}
          </Text>
        )}
        <Text style={styles.winCount}>{bottomWins}W</Text>
      </View>

      {/* Actions */}
      {state.phase === 'playing' && isParticipant && (
        <ArcadeButton label="Resign" variant="secondary" fullWidth onPress={handleResign} />
      )}
      {state.phase === 'round-over' && (isHost || isParticipant) && (
        <ArcadeButton
          label={
            state.queuePlayerIds.length > 0
              ? 'Next Challenger →'
              : 'Rematch (Swap Colors) →'
          }
          fullWidth
          onPress={handleNextRound}
        />
      )}

      {state.moveHistory.length > 0 && (
        <ArcadeCard style={styles.movesCard}>
          <Text style={styles.metaText}>MOVES:</Text>
          <Text style={styles.movesText} numberOfLines={1}>
            {state.moveHistory.slice(-8).join(' · ')}
          </Text>
        </ArcadeCard>
      )}

      {state.queuePlayerIds.length > 0 && (
        <ArcadeCard style={styles.movesCard}>
          <Text style={styles.metaText}>QUEUE:</Text>
          <Text style={styles.movesText} numberOfLines={1}>
            {state.queuePlayerIds
              .map((id) => room.players.find((p) => p.id === id)?.nickname ?? 'Player')
              .join(' · ')}
          </Text>
        </ArcadeCard>
      )}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {/* Pawn Promotion Modal */}
      <Modal
        visible={!!pendingPromo}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingPromo(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Promote Pawn</Text>
            <View style={styles.promoRow}>
              {(['Q', 'R', 'B', 'N'] as const).map((pt) => (
                <Pressable
                  key={pt}
                  style={styles.promoBtn}
                  onPress={() =>
                    pendingPromo && sendMove(pendingPromo.from, pendingPromo.to, pt)
                  }
                >
                  <Text style={styles.promoGlyph}>{GLYPH[pt]}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={() => setPendingPromo(null)}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 12, gap: 10, paddingBottom: 34 },
  metaBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 10,
  },
  metaText: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  statusPill: {
    flex: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    alignItems: 'center',
  },
  statusText: { color: colors.textSecondary, fontSize: 11.5, fontWeight: '900' },
  playerStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: '#14141A',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  playerStripActiveX: {
    borderColor: colors.orange,
    backgroundColor: 'rgba(255,101,72,0.12)',
  },
  playerStripActiveO: {
    borderColor: colors.purple,
    backgroundColor: 'rgba(131,84,245,0.12)',
  },
  playerName: { color: colors.text, fontSize: 13, fontWeight: '800' },
  colorTag: { color: colors.textMuted, fontSize: 10, fontWeight: '800' },
  capturedText: { color: colors.textSecondary, fontSize: 12, height: 16 },
  winCount: { color: colors.lime, fontSize: 12, fontWeight: '900' },
  clockPill: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '900',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  clockLow: {
    color: '#FCA5A5',
    backgroundColor: 'rgba(239,68,68,0.22)',
    borderColor: 'rgba(248,113,113,0.55)',
  },
  boardCard: { padding: 6, backgroundColor: '#0F0F14' },
  board: {
    width: '100%',
    aspectRatio: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  square: {
    width: '12.5%',
    height: '12.5%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  coordRank: {
    position: 'absolute',
    top: 1,
    left: 2,
    fontSize: 8,
    fontWeight: '800',
    color: 'rgba(255,255,255,0.35)',
  },
  coordFile: {
    position: 'absolute',
    bottom: 1,
    right: 2,
    fontSize: 8,
    fontWeight: '800',
    color: 'rgba(255,255,255,0.35)',
  },
  moveDot: {
    width: '30%',
    height: '30%',
    borderRadius: 99,
    backgroundColor: 'rgba(197,243,106,0.72)',
  },
  captureRing: {
    position: 'absolute',
    top: 3,
    left: 3,
    right: 3,
    bottom: 3,
    borderRadius: 99,
    borderWidth: 3,
    borderColor: 'rgba(255,101,72,0.85)',
  },
  piece: {
    fontSize: 28,
    lineHeight: 32,
  },
  pieceWhite: {
    color: '#FFFDF7',
    textShadowColor: 'rgba(0,0,0,0.95)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  pieceBlack: {
    color: '#12101A',
    textShadowColor: 'rgba(196,181,253,0.95)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 3,
  },
  movesCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
  },
  movesText: { color: colors.textSecondary, fontSize: 11.5, fontWeight: '700', flex: 1 },
  errorText: { color: colors.error, textAlign: 'center', fontSize: 12, fontWeight: '800' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#19191F',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    padding: 20,
    alignItems: 'center',
    gap: 14,
  },
  modalTitle: { color: colors.text, fontSize: 16, fontWeight: '900' },
  promoRow: { flexDirection: 'row', gap: 10 },
  promoBtn: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: '#272534',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  promoGlyph: { fontSize: 32, color: '#FFFDF7' },
  cancelText: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
});
