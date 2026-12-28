'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import { Gamepad2, X } from 'lucide-react';
import type { RoomInvitePayload } from '@chaos/shared';
import { apiFetch } from '@/lib/api';
import { getChaosSocket } from '@/lib/socket';
import { chaosSound } from '@/lib/sound';
import { useChaosStore } from '@/stores/useChaosStore';
import { AvatarBadge } from '@/components/shared/AvatarBadge';
import { ArcadeSpinner } from '@/components/shared/ArcadeLoading';

export function InvitePopup() {
  const router = useRouter();
  const user = useChaosStore((s) => s.user);
  const currentRoom = useChaosStore((s) => s.room);
  const setSession = useChaosStore((s) => s.setSession);

  const [invites, setInvites] = useState<RoomInvitePayload[]>([]);
  const [joiningId, setJoiningId] = useState<string | null>(null);

  useEffect(() => {
    const socket = getChaosSocket();

    const onInvite = (invite: RoomInvitePayload) => {
      // Ignore if already inside that exact room
      if (currentRoom?.code === invite.roomCode) return;
      chaosSound.chime();
      setInvites((prev) => {
        const rest = prev.filter((i) => i.roomCode !== invite.roomCode);
        return [invite, ...rest].slice(0, 3);
      });
    };

    socket.on('room:invite:received', onInvite);

    // Also hydrate active invites on mount/refresh so invites stay visible after reload
    if (user && !user.isGuest) {
      const token = localStorage.getItem('chaos_auth_token');
      if (token) {
        apiFetch<{ ok: boolean; invites: RoomInvitePayload[] }>('/api/friends/invites', {
          headers: { Authorization: `Bearer ${token}` },
        })
          .then((res) => {
            if (!res.ok) return;
            const hiddenIds = new Set<string>(
              JSON.parse(sessionStorage.getItem('chaos_hidden_invite_toasts') || '[]') as string[]
            );
            const active = res.invites.filter(
              (i) => i.roomCode !== currentRoom?.code && !hiddenIds.has(i.id)
            );
            if (active.length > 0) {
              setInvites((prev) => {
                const merged = [...prev];
                for (const inv of active) {
                  if (!merged.some((m) => m.roomCode === inv.roomCode)) {
                    merged.push(inv);
                  }
                }
                return merged.slice(0, 3);
              });
            }
          })
          .catch(() => {});
      }
    }

    return () => {
      socket.off('room:invite:received', onInvite);
    };
  }, [currentRoom?.code, user]);

  const dismissInvite = (id: string) => {
    setInvites((prev) => prev.filter((i) => i.id !== id));
    try {
      const hidden = JSON.parse(
        sessionStorage.getItem('chaos_hidden_invite_toasts') || '[]'
      ) as string[];
      if (!hidden.includes(id)) {
        sessionStorage.setItem(
          'chaos_hidden_invite_toasts',
          JSON.stringify([...hidden.slice(-20), id])
        );
      }
    } catch {
      // ignore storage errors
    }
  };

  const removeInviteFromServer = (id: string) => {
    setInvites((prev) => prev.filter((i) => i.id !== id));
    const token = localStorage.getItem('chaos_auth_token');
    if (token) {
      apiFetch(`/api/friends/invites/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  };

  const handleJoin = (invite: RoomInvitePayload) => {
    const profileName = (user?.displayName || user?.nickname || '').trim().slice(0, 24);
    const profileAvatar = user?.avatarId || 'fox';

    if (profileName.length < 2) {
      dismissInvite(invite.id);
      router.push(`/room/join?code=${invite.roomCode}`);
      return;
    }

    setJoiningId(invite.id);
    const socket = getChaosSocket();
    socket.emit(
      'room:join',
      {
        code: invite.roomCode,
        nickname: profileName,
        avatarId: profileAvatar,
      },
      (res) => {
        setJoiningId(null);
        if (!res.ok || !res.data) {
          dismissInvite(invite.id);
          router.push(`/room/join?code=${invite.roomCode}`);
          return;
        }
        removeInviteFromServer(invite.id);
        setSession(res.data);
        router.push(`/room/${res.data.room.code}`);
      }
    );
  };

  return (
    <div className="fixed bottom-20 md:bottom-6 left-3 right-3 sm:right-auto sm:left-4 sm:w-80 z-[55] space-y-2.5 pointer-events-none">
      <AnimatePresence>
        {invites.map((inv) => (
          <motion.div
            key={inv.id}
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.95 }}
            className="pointer-events-auto arcade-card p-4 border-2 border-arcade-orange shadow-2xl bg-arcade-surface space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <AvatarBadge avatarId={inv.hostAvatar} size="sm" presence="online" />
                <div className="min-w-0">
                  <p className="font-mono text-xs font-bold uppercase tracking-wider text-arcade-orange">
                    Room Invite · {inv.gameName}
                  </p>
                  <p className="text-sm font-bold text-arcade-text truncate">
                    {inv.hostName} invited you!
                  </p>
                  <p className="text-xs text-arcade-text-secondary truncate">
                    {inv.roomName} ({inv.roomCode})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => dismissInvite(inv.id)}
                className="p-1 rounded-lg text-arcade-text-muted hover:text-arcade-text"
                aria-label="Dismiss invite"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={joiningId === inv.id}
                onClick={() => handleJoin(inv)}
                className="arcade-btn-primary flex-1 py-2 text-xs inline-flex items-center justify-center gap-1.5"
              >
                {joiningId === inv.id ? (
                  <ArcadeSpinner size="sm" tone="current" decorative />
                ) : (
                  <Gamepad2 className="w-4 h-4" />
                )}
                <span>{joiningId === inv.id ? 'Joining...' : 'Join Now'}</span>
              </button>
              <button
                type="button"
                onClick={() => dismissInvite(inv.id)}
                className="arcade-btn-secondary px-3 py-2 text-xs"
              >
                Dismiss
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
