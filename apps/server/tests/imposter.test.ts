import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as ioc, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  ImposterPrivateState,
  ImposterState,
  ServerToClientEvents,
} from '@chaos/shared';
import { createChaosServer } from '../src/index';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

describe('IMPOSTER Multiplayer Integration', () => {
  let baseUrl = '';
  let closeServer: () => Promise<void>;

  beforeAll(async () => {
    const { server } = createChaosServer();
    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 4010;
        baseUrl = `http://localhost:${port}`;
        resolve();
      });
    });
    closeServer = () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
  });

  afterAll(async () => {
    await closeServer();
  });

  it('enforces private roles/words, turn-based clues, secret voting, final guess, and win conditions', async () => {
    const host: ClientSocket = ioc(baseUrl, { transports: ['websocket'] });
    const p2: ClientSocket = ioc(baseUrl, { transports: ['websocket'] });
    const p3: ClientSocket = ioc(baseUrl, { transports: ['websocket'] });

    await Promise.all([
      new Promise<void>((r) => host.on('connect', () => r())),
      new Promise<void>((r) => p2.on('connect', () => r())),
      new Promise<void>((r) => p3.on('connect', () => r())),
    ]);

    try {
      const created = await new Promise<{
        ok: boolean;
        data?: { room: { code: string }; playerId: string };
      }>((resolve) => {
        host.emit(
          'room:create',
          {
            roomName: 'Imposter Night',
            nickname: 'HostOne',
            avatarId: 'fox',
            selectedGame: 'imposter',
            visibility: 'private',
            maxPlayers: 8,
            intensity: 'medium',
            categories: ['funny'],
          },
          (res) => resolve(res)
        );
      });
      expect(created.ok).toBe(true);
      const code = created.data!.room.code;
      const hostId = created.data!.playerId;

      const joined2 = await new Promise<{ ok: boolean; data?: { playerId: string } }>((resolve) => {
        p2.emit('room:join', { code, nickname: 'PlayerTwo', avatarId: 'ghost' }, resolve);
      });
      expect(joined2.ok).toBe(true);
      const p2Id = joined2.data!.playerId;

      // Cannot start with only 2 players (minimum 3)
      const tooFew = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
        host.emit('game:start', resolve);
      });
      expect(tooFew.ok).toBe(false);

      const joined3 = await new Promise<{ ok: boolean; data?: { playerId: string } }>((resolve) => {
        p3.emit('room:join', { code, nickname: 'PlayerThree', avatarId: 'robot' }, resolve);
      });
      expect(joined3.ok).toBe(true);
      const p3Id = joined3.data!.playerId;

      // Cannot start while guests are unready
      const unreadyStart = await new Promise<{ ok: boolean }>((resolve) => {
        host.emit('game:start', resolve);
      });
      expect(unreadyStart.ok).toBe(false);

      // Guests ready up & host configures 1 clue round for fast test
      await new Promise<void>((r) => p2.emit('room:ready', { isReady: true }, () => r()));
      await new Promise<void>((r) => p3.emit('room:ready', { isReady: true }, () => r()));
      await new Promise<void>((r) =>
        host.emit(
          'room:settings:update',
          { imposterSettings: { clueRounds: 1, finalImposterGuess: true } },
          () => r()
        )
      );

      const privateByPlayer = new Map<string, ImposterPrivateState>();
      host.on('game:imposter:private', (priv) => privateByPlayer.set(hostId, priv));
      p2.on('game:imposter:private', (priv) => privateByPlayer.set(p2Id, priv));
      p3.on('game:imposter:private', (priv) => privateByPlayer.set(p3Id, priv));

      let latestState: ImposterState | null = null;
      host.on('game:started', (st) => {
        if (st.gameId === 'imposter' && 'clues' in st) latestState = st;
      });
      host.on('game:updated', (st) => {
        if (st.gameId === 'imposter' && 'clues' in st) latestState = st;
      });

      const started = await new Promise<{ ok: boolean }>((resolve) => {
        host.emit('game:start', resolve);
      });
      expect(started.ok).toBe(true);

      await new Promise((r) => setTimeout(r, 60));

      // Verify private role & secretWord isolation
      expect(privateByPlayer.size).toBe(3);
      const privates = [...privateByPlayer.entries()];
      const imposters = privates.filter(([, v]) => v.role === 'imposter');
      const innocents = privates.filter(([, v]) => v.role === 'innocent');
      expect(imposters).toHaveLength(1);
      expect(innocents).toHaveLength(2);
      expect(imposters[0]![1].secretWord).toBeNull();
      expect(innocents[0]![1].secretWord).toBeTruthy();
      expect(innocents[0]![1].secretWord).toBe(innocents[1]![1].secretWord);

      // Public state must NOT leak secretWord or revealedRoles
      expect(latestState!.phase).toBe('ROLE_ASSIGNMENT');
      expect(latestState!.secretWord).toBeNull();
      expect(latestState!.revealedRoles).toBeNull();

      // All players confirm roles -> transitions to CLUE_PHASE
      await new Promise<void>((r) => host.emit('game:action', { action: 'confirm-role' }, () => r()));
      await new Promise<void>((r) => p2.emit('game:action', { action: 'confirm-role' }, () => r()));
      await new Promise<void>((r) => p3.emit('game:action', { action: 'confirm-role' }, () => r()));
      await new Promise((r) => setTimeout(r, 50));

      expect(latestState!.phase).toBe('CLUE_PHASE');

      const socketById: Record<string, ClientSocket> = {
        [hostId]: host,
        [p2Id]: p2,
        [p3Id]: p3,
      };

      // Wrong player cannot submit clue
      const wrongPlayerId = latestState!.turnOrder.find(
        (id) => id !== latestState!.currentTurnPlayerId
      )!;
      const wrongClueRes = await new Promise<{ ok: boolean }>((resolve) => {
        socketById[wrongPlayerId]!.emit('game:submit', { clue: 'Sneaky' }, resolve);
      });
      expect(wrongClueRes.ok).toBe(false);

      // Each player submits clue in turnOrder
      for (const turnId of latestState!.turnOrder) {
        const clueRes = await new Promise<{ ok: boolean }>((resolve) => {
          socketById[turnId]!.emit('game:submit', { clue: `Clue-${turnId.slice(-3)}` }, resolve);
        });
        expect(clueRes.ok).toBe(true);
      }

      await new Promise((r) => setTimeout(r, 50));
      expect(latestState!.phase).toBe('DISCUSSION_PHASE');
      expect(latestState!.clues).toHaveLength(3);

      // Host proceeds to voting
      await new Promise<void>((r) =>
        host.emit('game:action', { action: 'proceed-to-vote' }, () => r())
      );
      await new Promise((r) => setTimeout(r, 40));
      expect(latestState!.phase).toBe('VOTING_PHASE');

      // Self-vote must be rejected
      const selfVoteRes = await new Promise<{ ok: boolean }>((resolve) => {
        host.emit('game:vote', { targetPlayerId: hostId }, resolve);
      });
      expect(selfVoteRes.ok).toBe(false);

      // Both innocents vote for the imposter; imposter votes for first innocent
      const imposterId = imposters[0]![0];
      const innocentIds = innocents.map(([id]) => id);
      await new Promise<void>((r) =>
        socketById[innocentIds[0]!]!.emit('game:vote', { targetPlayerId: imposterId }, () => r())
      );
      await new Promise<void>((r) =>
        socketById[innocentIds[1]!]!.emit('game:vote', { targetPlayerId: imposterId }, () => r())
      );
      await new Promise<void>((r) =>
        socketById[imposterId]!.emit('game:vote', { targetPlayerId: innocentIds[0]! }, () => r())
      );

      await new Promise((r) => setTimeout(r, 50));
      expect(latestState!.phase).toBe('ELIMINATION_PHASE');
      expect(latestState!.lastElimination?.playerId).toBe(imposterId);
      expect(latestState!.lastElimination?.wasImposter).toBe(true);

      // Wait for 4.5s elimination reveal -> FINAL_GUESS_PHASE
      await new Promise((r) => setTimeout(r, 4700));
      expect(latestState!.phase).toBe('FINAL_GUESS_PHASE');
      expect(latestState!.finalGuessPlayerId).toBe(imposterId);

      // Imposter guesses wrong -> Innocents win & secretWord is revealed
      const guessRes = await new Promise<{ ok: boolean }>((resolve) => {
        socketById[imposterId]!.emit(
          'game:action',
          { action: 'final-guess', data: { guess: 'DefinitelyWrongWordXYZ' } },
          resolve
        );
      });
      expect(guessRes.ok).toBe(true);
      await new Promise((r) => setTimeout(r, 50));

      expect(latestState!.phase).toBe('RESULTS_PHASE');
      expect(latestState!.winningTeam).toBe('innocents');
      expect(latestState!.secretWord).toBe(innocents[0]![1].secretWord);
      expect(latestState!.revealedRoles?.[imposterId]).toBe('imposter');

      // Rematch in Voice Mode
      await new Promise<void>((r) =>
        host.emit('room:settings:update', { imposterSettings: { clueMode: 'voice' } }, () => r())
      );
      await new Promise<void>((r) => host.emit('game:start', () => r()));
      await new Promise((r) => setTimeout(r, 50));
      expect(latestState!.clueMode).toBe('voice');
      expect(latestState!.phase).toBe('ROLE_ASSIGNMENT');

      await new Promise<void>((r) => host.emit('game:action', { action: 'confirm-role' }, () => r()));
      await new Promise<void>((r) => p2.emit('game:action', { action: 'confirm-role' }, () => r()));
      await new Promise<void>((r) => p3.emit('game:action', { action: 'confirm-role' }, () => r()));
      await new Promise((r) => setTimeout(r, 50));
      expect(latestState!.phase).toBe('CLUE_PHASE');

      for (const turnId of latestState!.turnOrder) {
        const turnRes = await new Promise<{ ok: boolean }>((resolve) => {
          socketById[turnId]!.emit('game:action', { action: 'finish-clue-turn' }, resolve);
        });
        expect(turnRes.ok).toBe(true);
      }
      await new Promise((r) => setTimeout(r, 50));
      expect(latestState!.phase).toBe('DISCUSSION_PHASE');
      expect(latestState!.clues.every((c) => c.clue === '🎤 Spoken aloud')).toBe(true);
    } finally {
      host.disconnect();
      p2.disconnect();
      p3.disconnect();
    }
  }, 15_000);
});
