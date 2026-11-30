'use client';

import { useEffect, useRef, useState } from 'react';
import type { LudoState, RoomState } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';
import { LudoBoard } from './LudoBoard';
import { LudoPlayerStrip } from './LudoPlayerStrip';
import { LudoControlDock } from './LudoControlDock';

export function LudoView({
  room,
  state,
  playerId,
}: {
  room: RoomState;
  state: LudoState;
  playerId: string;
}) {
  const socket = getChaosSocket();
  const isHost = room.hostId === playerId;
  const myLudoPlayer = state.players.find((p) => p.playerId === playerId);
  const winner = state.players.find((p) => p.playerId === state.winnerId);

  const [tumbling, setTumbling] = useState(false);
  const [isAnimatingSequence, setIsAnimatingSequence] = useState(false);
  const [displayDice, setDisplayDice] = useState<number | null>(state.diceValue);
  const [visualActivePlayerId, setVisualActivePlayerId] = useState<string>(state.activePlayerId);
  const [boardState, setBoardState] = useState<LudoState>(state);
  const [actionError, setActionError] = useState<string | null>(null);

  const prevRollRef = useRef(state.rollCount);
  const prevActiveRef = useRef(state.activePlayerId);
  const prevEventRef = useRef(state.lastEvent);

  useEffect(() => {
    if (state.rollCount > prevRollRef.current) {
      const rollerId = prevActiveRef.current || state.activePlayerId;
      prevRollRef.current = state.rollCount;
      prevActiveRef.current = state.activePlayerId;

      setIsAnimatingSequence(true);
      setTumbling(true);
      setVisualActivePlayerId(rollerId);
      chaosSound.diceRoll();

      let ticks = 0;
      const interval = setInterval(() => {
        ticks += 1;
        setDisplayDice(((ticks * 2 + Math.floor(Math.random() * 5)) % 6) + 1);
        if (ticks >= 6) {
          clearInterval(interval);
          setTumbling(false);
          setDisplayDice(state.diceValue);
        }
      }, 120);

      // Hold on the rolled result before applying board move & passing turn
      const finishTimer = setTimeout(() => {
        setBoardState(state);
        setVisualActivePlayerId(state.activePlayerId);
        setIsAnimatingSequence(false);
      }, 1480);

      return () => {
        clearInterval(interval);
        clearTimeout(finishTimer);
      };
    }

    prevActiveRef.current = state.activePlayerId;
    setBoardState(state);
    setVisualActivePlayerId(state.activePlayerId);
    setDisplayDice(state.diceValue);
  }, [state]);

  useEffect(() => {
    if (state.lastEvent && state.lastEvent !== prevEventRef.current) {
      prevEventRef.current = state.lastEvent;
      if (state.phase === 'finished') {
        chaosSound.victory();
      } else if (state.lastEvent.includes('captured')) {
        chaosSound.capture();
      } else if (state.lastEvent.includes('got a token home')) {
        chaosSound.crown();
      }
    }
  }, [state.lastEvent, state.phase]);

  const emitAction = (action: string, data?: unknown) => {
    setActionError(null);
    socket.emit('game:action', { action, data }, (res) => {
      if (!res?.ok && res?.error) {
        setActionError(res.error);
      }
    });
  };

  const handleRoll = () => {
    if (isAnimatingSequence || state.activePlayerId !== playerId || state.phase !== 'rolling') {
      return;
    }
    emitAction('roll');
  };

  const handleMoveToken = (tokenId: number) => {
    if (isAnimatingSequence || state.activePlayerId !== playerId || state.phase !== 'moving') {
      return;
    }
    emitAction('move', { tokenId });
  };

  const visualActivePlayer = boardState.players.find(
    (p) => p.playerId === visualActivePlayerId
  );
  const isMyTurn = state.activePlayerId === playerId;
  const canIRoll = !isAnimatingSequence && isMyTurn && state.phase === 'rolling';

  return (
    <div className="w-full h-full flex flex-col gap-2 min-h-0">
      <LudoPlayerStrip
        players={boardState.players}
        roomPlayers={room.players}
        activePlayerId={visualActivePlayerId}
        myPlayerId={playerId}
        diceValue={displayDice}
        isFinished={state.phase === 'finished'}
      />

      {actionError && (
        <div className="rounded-lg bg-red-500/15 border border-red-500/30 px-3 py-1 text-xs text-red-300 text-center shrink-0">
          {actionError}
        </div>
      )}

      {/* Dominant Full-Area Rectangular Board */}
      <div className="flex-1 min-h-0 w-full">
        <LudoBoard
          state={boardState}
          myPlayerId={playerId}
          visualActivePlayerId={visualActivePlayerId}
          isAnimatingSequence={isAnimatingSequence}
          onMoveToken={handleMoveToken}
        />
      </div>

      <LudoControlDock
        state={state}
        activePlayer={visualActivePlayer}
        winner={winner}
        displayDice={displayDice}
        tumbling={tumbling}
        isMyTurn={isMyTurn}
        canIRoll={canIRoll}
        isAnimatingSequence={isAnimatingSequence}
        isHost={isHost}
        isSpectator={!myLudoPlayer}
        onRoll={handleRoll}
        onSkipTurn={() => emitAction('skip-turn')}
        onFinish={() => emitAction('finish')}
      />
    </div>
  );
}
