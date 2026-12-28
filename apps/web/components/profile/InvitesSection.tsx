'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Gamepad2, Mail, RefreshCw, X } from 'lucide-react';
import type { RoomInvitePayload } from '@chaos/shared';
import { apiFetch } from '@/lib/api';
import { getChaosSocket } from '@/lib/socket';
import { useChaosStore } from '@/stores/useChaosStore';
import { AvatarBadge } from '@/components/shared/AvatarBadge';
import { ArcadeSpinner, ListRowsSkeleton } from '@/components/shared/ArcadeLoading';

export function InvitesSection({ onCountChange }: { onCountChange?: (count: number) => void }) {
  const router = useRouter();
  const user = useChaosStore((s) => s.user);
  const setSession = useChaosStore((s) => s.setSession);

  const [invites, setInvites] = useState<RoomInvitePayload[]>([]);
  const [loading, setLoading] = useState(true);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadInvites = useCallback(
    async (attempt = 0): Promise<void> => {
      const token = typeof window !== 'undefined' ? localStorage.getItem('chaos_auth_token') : null;
      if (!token) {
        setInvites([]);
        onCountChange?.(0);
        setLoading(false);
        return;
      }
      try {
        const res = await apiFetch<{ ok: boolean; invites: RoomInvitePayload[] }>(
          '/api/friends/invites',
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (res.ok) {
          setInvites(res.invites);
          onCountChange?.(res.invites.length);
        }
        setLoading(false);
      } catch {
        if (attempt < 2) {
          setTimeout(() => void loadInvites(attempt + 1), 2000);
        } else {
          setLoading(false);
        }
      }
    },
    [onCountChange]
  );

  useEffect(() => {
    void loadInvites();
    const socket = getChaosSocket();
    const onInvite = (invite: RoomInvitePayload) => {
      setInvites((prev) => {
        const next = [invite, ...prev.filter((i) => i.roomCode !== invite.roomCode)];
        onCountChange?.(next.length);
        return next;
      });
    };
    socket.on('room:invite:received', onInvite);
    const onFocus = () => void loadInvites();
    window.addEventListener('focus', onFocus);
    return () => {
      socket.off('room:invite:received', onInvite);
      window.removeEventListener('focus', onFocus);
    };
  }, [loadInvites, onCountChange]);

  const handleDismiss = async (inviteId: string) => {
    setInvites((prev) => {
      const next = prev.filter((i) => i.id !== inviteId);
      onCountChange?.(next.length);
      return next;
    });
    const token = localStorage.getItem('chaos_auth_token');
    if (token) {
      await apiFetch(`/api/friends/invites/${encodeURIComponent(inviteId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  };

  const handleJoin = (invite: RoomInvitePayload) => {
    setErrorMsg(null);
    const profileName = (user?.displayName || user?.nickname || '').trim().slice(0, 24);
    const profileAvatar = user?.avatarId || 'fox';

    if (profileName.length < 2) {
      void handleDismiss(invite.id);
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
          setErrorMsg(res.error || 'Could not join room — it may have closed.');
          return;
        }
        void handleDismiss(invite.id);
        setSession(res.data);
        router.push(`/room/${res.data.room.code}`);
      }
    );
  };

  return (
    <div className="arcade-card p-6 sm:p-8 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Mail className="w-5 h-5 text-arcade-orange" />
          <h2 className="font-display text-xl font-bold text-arcade-text">
            Room Invites ({invites.length})
          </h2>
        </div>

        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void loadInvites();
          }}
          className="arcade-btn-secondary text-xs px-3 py-1.5 inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'motion-safe:animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {errorMsg && (
        <p className="text-xs font-semibold text-arcade-error bg-arcade-error/15 px-3 py-2 rounded-btn">
          {errorMsg}
        </p>
      )}

      {loading && invites.length === 0 ? (
        <div role="status" aria-label="Checking invites">
          <ListRowsSkeleton count={2} />
        </div>
      ) : invites.length === 0 ? (
        <p className="text-sm text-arcade-text-secondary text-center py-6">
          No active room invites right now. When a friend invites you to a room, it will appear here!
        </p>
      ) : (
        <div className="space-y-3">
          {invites.map((inv) => (
            <div
              key={inv.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-btn bg-arcade-bg-secondary border border-arcade-orange/40"
            >
              <div className="flex items-center gap-3 min-w-0">
                <AvatarBadge avatarId={inv.hostAvatar} size="sm" presence="online" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-arcade-text truncate">
                    {inv.hostName} invited you to {inv.roomName}
                  </p>
                  <p className="text-xs text-arcade-text-secondary truncate">
                    {inv.gameName} · Room <span className="font-mono font-bold">{inv.roomCode}</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleJoin(inv)}
                  disabled={joiningId === inv.id}
                  className="arcade-btn-primary text-xs px-3.5 py-2 inline-flex items-center gap-1.5"
                >
                  {joiningId === inv.id ? (
                    <ArcadeSpinner size="sm" tone="current" decorative />
                  ) : (
                    <Gamepad2 className="w-3.5 h-3.5" />
                  )}
                  <span>{joiningId === inv.id ? 'Joining...' : 'Join Room'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDismiss(inv.id)}
                  className="arcade-btn-secondary text-xs p-2 text-arcade-text-muted hover:text-arcade-error"
                  title="Dismiss invite"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
