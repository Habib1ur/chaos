'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, RefreshCw, Send, Users, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { getChaosSocket } from '@/lib/socket';
import { AvatarBadge } from '@/components/shared/AvatarBadge';

interface FriendSummary {
  id: string;
  username: string;
  displayName: string;
  avatarId: string;
  isOnline?: boolean;
}

export function InviteFriendsModal({
  open,
  roomCode,
  onClose,
}: {
  open: boolean;
  roomCode: string;
  onClose: () => void;
}) {
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadFriends = useCallback(() => {
    setErrorMsg(null);
    const token = localStorage.getItem('chaos_auth_token');
    if (!token) {
      setFriends([]);
      return;
    }

    setLoading(true);
    apiFetch<{ ok: boolean; friends: FriendSummary[] }>('/api/friends', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (res.ok) {
          const sorted = [...res.friends].sort(
            (a, b) => Number(Boolean(b.isOnline)) - Number(Boolean(a.isOnline))
          );
          setFriends(sorted);
        }
      })
      .catch(() => {
        setFriends([]);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!open) return;
    setStatusMsg(null);
    loadFriends();
  }, [open, loadFriends]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const sendInvite = (friend: FriendSummary) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setSendingId(friend.id);
    const socket = getChaosSocket();
    socket.emit('room:invite:send', { targetUserId: friend.id }, (res) => {
      setSendingId(null);
      if (!res?.ok) {
        setErrorMsg(res?.error || 'Could not send invite.');
        return;
      }
      setSentIds((prev) => ({ ...prev, [friend.id]: true }));
      setStatusMsg(
        friend.isOnline
          ? `Invite sent to ${friend.displayName}!`
          : `Invite queued for ${friend.displayName} — they'll see it when they open or refresh Chaos.`
      );
    });
  };

  const copyLink = async () => {
    const url = `${window.location.origin}/room/join?code=${roomCode}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Invite Friends"
      onClick={onClose}
    >
      <div
        className="arcade-card w-full max-w-md p-5 sm:p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-arcade-orange" />
            <h2 className="font-display text-lg font-bold text-arcade-text">
              Invite Friends
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={loadFriends}
              disabled={loading}
              className="p-1.5 rounded-lg text-arcade-text-muted hover:text-arcade-text"
              title="Refresh friends"
              aria-label="Refresh friends"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-arcade-text-muted hover:text-arcade-text"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {statusMsg && (
          <p className="text-xs font-semibold text-arcade-lime bg-arcade-lime/10 px-3 py-2 rounded-btn">
            {statusMsg}
          </p>
        )}
        {errorMsg && (
          <p className="text-xs font-semibold text-arcade-error bg-arcade-error/15 px-3 py-2 rounded-btn">
            {errorMsg}
          </p>
        )}

        {loading ? (
          <p className="text-sm text-arcade-text-secondary text-center py-6">
            Loading friends...
          </p>
        ) : friends.length === 0 ? (
          <div className="text-center py-4 space-y-3">
            <p className="text-sm text-arcade-text-secondary">
              No friends found yet. Add friends in your Profile tab or share the invite link!
            </p>
            <button
              type="button"
              onClick={copyLink}
              className="arcade-btn-secondary text-xs px-4 py-2 inline-flex items-center gap-1.5"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-arcade-lime" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? 'Link Copied!' : 'Copy Room Link'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {friends.map((f) => {
              const sent = Boolean(sentIds[f.id]);
              return (
                <div
                  key={f.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-btn bg-arcade-bg-secondary border border-arcade-border"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarBadge
                      avatarId={f.avatarId}
                      size="sm"
                      presence={f.isOnline ? 'online' : 'disconnected'}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-arcade-text truncate">
                        {f.displayName}
                      </p>
                      <p className="text-xs text-arcade-text-muted truncate">
                        @{f.username} ·{' '}
                        <span className={f.isOnline ? 'text-arcade-lime' : ''}>
                          {f.isOnline ? 'Online' : 'Offline'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={sendingId === f.id}
                    onClick={() => sendInvite(f)}
                    className={`px-3 py-1.5 rounded-btn text-xs font-bold inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                      sent
                        ? 'bg-arcade-lime/20 text-arcade-lime hover:bg-arcade-lime/30'
                        : 'bg-arcade-orange text-arcade-bg hover:opacity-90'
                    }`}
                  >
                    {sendingId === f.id ? (
                      <span>Sending...</span>
                    ) : sent ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Send Again</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>Invite</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
