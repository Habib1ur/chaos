import type { ActiveGameState, GameResultSummary, RoomState } from '../types';

export interface WinCelebrationEvent {
  /** Unique key per win so React triggers the celebration once per win */
  key: string;
  headline: string;
  subtitle: string;
  avatarId?: string;
  /** 'match' = full game victory, 'round' = round/mini-game win */
  kind: 'match' | 'round';
}

export function detectWinFromResults(
  results: GameResultSummary | null
): WinCelebrationEvent | null {
  if (!results) return null;
  const top = results.rankings[0];
  if (!top) return null;
  return {
    key: `results:${results.gameId}:${results.endedAt}`,
    headline: `${top.nickname} Wins!`,
    subtitle: `${results.gameName} Champion · ${top.score} pts`,
    avatarId: top.avatarId,
    kind: 'match',
  };
}

export function detectWinFromGameState(
  state: ActiveGameState | null,
  room: RoomState | null
): WinCelebrationEvent | null {
  if (!state || !room) return null;
  const nameOf = (id: string | null | undefined) =>
    room.players.find((p) => p.id === id)?.nickname ?? 'Player';
  const avatarOf = (id: string | null | undefined) =>
    room.players.find((p) => p.id === id)?.avatarId;

  // Tic Tac Toe
  if (state.gameId === 'tic-tac-toe' && 'board' in state) {
    if ((state.phase === 'round-over' || state.phase === 'finished') && state.winnerId) {
      return {
        key: `ttt:${state.round}:${state.winnerId}:${state.phase}`,
        headline: `${nameOf(state.winnerId)} Wins!`,
        subtitle: state.phase === 'finished' ? 'Match Champion!' : `Round ${state.round} Victory`,
        avatarId: avatarOf(state.winnerId),
        kind: state.phase === 'finished' ? 'match' : 'round',
      };
    }
    return null;
  }

  // Chess
  if (state.gameId === 'chess' && 'legalMoves' in state) {
    if ((state.phase === 'round-over' || state.phase === 'finished') && state.winnerId) {
      const reason =
        state.endReason === 'checkmate'
          ? 'Checkmate!'
          : state.endReason === 'resign'
            ? 'Victory by Resignation'
            : `Round ${state.round} Victory`;
      return {
        key: `chess:${state.round}:${state.winnerId}:${state.endReason ?? ''}`,
        headline: `${nameOf(state.winnerId)} Wins!`,
        subtitle: reason,
        avatarId: avatarOf(state.winnerId),
        kind: state.phase === 'finished' ? 'match' : 'round',
      };
    }
    return null;
  }

  // Rock Paper Scissors
  if (state.gameId === 'rock-paper-scissors' && 'lockedPlayerIds' in state) {
    if ((state.phase === 'reveal' || state.phase === 'finished') && state.winnerId) {
      return {
        key: `rps:${state.round}:${state.winnerId}:${state.phase}`,
        headline: `${nameOf(state.winnerId)} Wins!`,
        subtitle: state.phase === 'finished' ? 'RPS Champion!' : `Round ${state.round} Victory`,
        avatarId: avatarOf(state.winnerId),
        kind: state.phase === 'finished' ? 'match' : 'round',
      };
    }
    return null;
  }

  // Memory Match
  if (state.gameId === 'memory-match' && 'pairCounts' in state && state.phase === 'finished' && state.winnerId) {
    const count = state.pairCounts[state.winnerId] ?? 0;
    return {
      key: `mem:${state.winnerId}:${count}`,
      headline: `${nameOf(state.winnerId)} Wins!`,
      subtitle: `Memory Match · ${count} pairs`,
      avatarId: avatarOf(state.winnerId),
      kind: 'match',
    };
  }

  // Connect 4
  if (state.gameId === 'connect-4' && 'winningCells' in state && (state.phase === 'round-over' || state.phase === 'finished') && state.winnerId) {
    return {
      key: `c4:${state.round}:${state.winnerId}:${state.phase}`,
      headline: `${nameOf(state.winnerId)} Wins!`,
      subtitle: state.phase === 'finished' ? 'Connect 4 Champion!' : `Round ${state.round} Victory`,
      avatarId: avatarOf(state.winnerId),
      kind: state.phase === 'finished' ? 'match' : 'round',
    };
  }

  // Hangman
  if (state.gameId === 'hangman' && 'maskedWord' in state && (state.phase === 'round-over' || state.phase === 'finished') && state.winnerId) {
    return {
      key: `hm:${state.round}:${state.winnerId}`,
      headline: `${nameOf(state.winnerId)} Saved It!`,
      subtitle: `Word: ${state.revealedWord ?? ''}`,
      avatarId: avatarOf(state.winnerId),
      kind: state.phase === 'finished' ? 'match' : 'round',
    };
  }

  // Battleship
  if (state.gameId === 'battleship' && 'shipsRemaining' in state && state.phase === 'finished' && state.winnerId) {
    return {
      key: `bs:${state.winnerId}`,
      headline: `${nameOf(state.winnerId)} Wins!`,
      subtitle: 'All Enemy Ships Sunk!',
      avatarId: avatarOf(state.winnerId),
      kind: 'match',
    };
  }

  // Checkers
  if (state.gameId === 'checkers' && 'redCount' in state && (state.phase === 'round-over' || state.phase === 'finished') && state.winnerId) {
    return {
      key: `chk:${state.round}:${state.winnerId}:${state.phase}`,
      headline: `${nameOf(state.winnerId)} Wins!`,
      subtitle: state.phase === 'finished' ? 'Checkers Champion!' : `Round ${state.round} Victory`,
      avatarId: avatarOf(state.winnerId),
      kind: state.phase === 'finished' ? 'match' : 'round',
    };
  }

  // Ludo
  if (state.gameId === 'ludo' && 'turnOrder' in state && state.phase === 'finished' && state.winnerId) {
    return {
      key: `ludo:${state.winnerId}`,
      headline: `${nameOf(state.winnerId)} Wins!`,
      subtitle: 'Ludo Champion!',
      avatarId: avatarOf(state.winnerId),
      kind: 'match',
    };
  }

  // UNO
  if (state.gameId === 'uno' && 'topCard' in state && state.winnerId) {
    return {
      key: `uno:${state.winnerId}:${state.phase}`,
      headline: `${nameOf(state.winnerId)} Wins!`,
      subtitle: 'UNO Champion!',
      avatarId: avatarOf(state.winnerId),
      kind: 'match',
    };
  }

  // Dots & Boxes
  if (state.gameId === 'dots-and-boxes' && 'hLines' in state && state.phase === 'finished') {
    const entries = Object.entries(state.boxCounts).sort((a, b) => b[1] - a[1]);
    if (entries.length > 1 && entries[0]?.[1] === entries[1]?.[1]) {
      return null;
    }
    const winnerId = entries[0]?.[0];
    if (winnerId) {
      return {
        key: `dab:${winnerId}:${entries[0]?.[1]}`,
        headline: `${nameOf(winnerId)} Wins!`,
        subtitle: `Dots & Boxes · ${entries[0]?.[1]} boxes`,
        avatarId: avatarOf(winnerId),
        kind: 'match',
      };
    }
    return null;
  }

  // Imposter
  if (
    state.gameId === 'imposter' &&
    'winningTeam' in state &&
    state.phase === 'RESULTS_PHASE' &&
    state.winningTeam
  ) {
    const teamLabel = state.winningTeam === 'innocents' ? 'Innocents Win!' : 'Imposters Win!';
    return {
      key: `imposter:${state.startedAt}:${state.winningTeam}`,
      headline: teamLabel,
      subtitle: state.winReason ?? 'Case Closed!',
      kind: 'match',
    };
  }

  // Doodl
  if (state.gameId === 'doodl' && 'currentDrawerId' in state && state.phase === 'GAME_END') {
    const sorted = [...room.players].sort((a, b) => b.score - a.score);
    if (sorted.length > 1 && sorted[0]?.score === sorted[1]?.score) {
      return null;
    }
    const top = sorted[0];
    if (top && top.score > 0) {
      return {
        key: `doodl:${top.id}:${top.score}`,
        headline: `${top.nickname} Wins!`,
        subtitle: `Doodl Champion · ${top.score} pts`,
        avatarId: top.avatarId,
        kind: 'match',
      };
    }
  }

  return null;
}
