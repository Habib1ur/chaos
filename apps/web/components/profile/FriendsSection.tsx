'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Search, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { AvatarBadge } from '@/components/shared/AvatarBadge';
import { ArcadeSpinner, ListRowsSkeleton } from '@/components/shared/ArcadeLoading';

interface FriendSummary {
  id: string;
  username: string;
  displayName: string;
  avatarId: string;
  isOnline?: boolean;
}

interface SearchResult extends FriendSummary {
  relation: 'friend' | 'incoming' | 'outgoing' | 'none';
}

export function FriendsSection({ myUsername }: { myUsername?: string }) {
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [incoming, setIncoming] = useState<FriendSummary[]>([]);
  const [outgoing, setOutgoing] = useState<FriendSummary[]>([]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const authHeaders = (): Record<string, string> => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('chaos_auth_token') : null;
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const loadFriends = useCallback(async (attempt = 0): Promise<void> => {
    try {
      const res = await apiFetch<{
        ok: boolean;
        friends: FriendSummary[];
        incomingRequests: FriendSummary[];
        outgoingRequests: FriendSummary[];
      }>('/api/friends', { headers: authHeaders() });
      if (res.ok) {
        setFriends(Array.isArray(res.friends) ? res.friends : []);
        setIncoming(Array.isArray(res.incomingRequests) ? res.incomingRequests : []);
        setOutgoing(Array.isArray(res.outgoingRequests) ? res.outgoingRequests : []);
      }
      setInitialLoading(false);
    } catch {
      if (attempt < 2) {
        setTimeout(() => {
          void loadFriends(attempt + 1);
        }, 2000);
      } else {
        setInitialLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadFriends();
    const onFocus = () => void loadFriends();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadFriends]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<{ ok: boolean; results: SearchResult[] }>(
          `/api/friends/search?q=${encodeURIComponent(trimmed)}`,
          { headers: authHeaders() }
        );
        if (!cancelled && res.ok) {
          setResults(Array.isArray(res.results) ? res.results : []);
        }
      } catch {
        // ignore search error
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const sendRequest = async (payload: { targetUserId?: string; query?: string }) => {
    const key = payload.targetUserId ? `add:${payload.targetUserId}` : 'add:form';
    if (busyKey) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusyKey(key);
    try {
      const res = await apiFetch<{ ok: boolean; status: 'sent' | 'accepted' }>(
        '/api/friends/request',
        {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify(payload),
        }
      );
      setStatusMsg(
        res.status === 'accepted' ? 'Friend request accepted!' : 'Friend request sent!'
      );
      setQuery('');
      setResults([]);
      await loadFriends();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send request.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAccept = async (fromUserId: string) => {
    if (busyKey) return;
    setErrorMsg(null);
    setBusyKey(`accept:${fromUserId}`);
    try {
      await apiFetch('/api/friends/accept', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ fromUserId }),
      });
      await loadFriends();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not accept.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDecline = async (fromUserId: string) => {
    if (busyKey) return;
    setErrorMsg(null);
    setBusyKey(`decline:${fromUserId}`);
    try {
      await apiFetch('/api/friends/decline', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ fromUserId }),
      });
      await loadFriends();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not decline.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRemove = async (friendId: string) => {
    if (busyKey) return;
    setErrorMsg(null);
    setBusyKey(`remove:${friendId}`);
    try {
      await apiFetch(`/api/friends/${encodeURIComponent(friendId)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      await loadFriends();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not remove friend.');
    } finally {
      setBusyKey(null);
    }
  };

  const copyUsername = async () => {
    if (!myUsername) return;
    try {
      await navigator.clipboard.writeText(`@${myUsername}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setErrorMsg('Could not copy username automatically.');
    }
  };

  return (
    <div className="arcade-card p-6 sm:p-8 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Users className="w-5 h-5 text-arcade-orange" />
          <h2 className="font-display text-xl font-bold text-arcade-text">
            Friends ({friends.length})
          </h2>
        </div>

        {myUsername && (
          <button
            type="button"
            onClick={copyUsername}
            className="arcade-btn-secondary text-xs px-3 py-1.5 inline-flex items-center gap-1.5"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-arcade-lime" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copied ? 'Copied!' : `Copy @${myUsername}`}</span>
          </button>
        )}
      </div>

      {/* Add Friend Search */}
      <search>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (query.trim().length >= 2) void sendRequest({ query: query.trim() });
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-arcade-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Find friend by username, name, or email"
              enterKeyHint="search"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find friend by @username, name, or email..."
              className="arcade-input w-full pl-9 pr-9 text-base sm:text-sm"
            />
            {searching && (
              <span className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
                <ArcadeSpinner size="sm" decorative />
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={query.trim().length < 2 || busyKey === 'add:form'}
            className="arcade-btn-primary px-4 py-2 text-xs sm:text-sm inline-flex items-center gap-1.5 shrink-0"
          >
            {busyKey === 'add:form' ? (
              <ArcadeSpinner size="sm" tone="current" decorative />
            ) : (
              <UserPlus className="w-4 h-4" />
            )}
            <span>{busyKey === 'add:form' ? 'Adding...' : 'Add'}</span>
          </button>
        </form>
      </search>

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

      {/* Search Results */}
      {results.length > 0 && (
        <div className="space-y-2">
          <p className="font-mono text-xs uppercase tracking-wider text-arcade-text-muted">
            Search Results
          </p>
          <div className="space-y-2">
            {results.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-3 p-3 rounded-btn bg-arcade-bg-secondary border border-arcade-border"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <AvatarBadge avatarId={r.avatarId} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-arcade-text truncate">
                      {r.displayName}
                    </p>
                    <p className="text-xs text-arcade-text-muted truncate">@{r.username}</p>
                  </div>
                </div>
                {r.relation === 'friend' ? (
                  <span className="text-xs font-semibold text-arcade-lime">Friends ✓</span>
                ) : r.relation === 'outgoing' ? (
                  <span className="text-xs font-semibold text-arcade-text-muted">Requested</span>
                ) : r.relation === 'incoming' ? (
                  <button
                    type="button"
                    disabled={busyKey === `accept:${r.id}`}
                    onClick={() => handleAccept(r.id)}
                    className="arcade-btn-primary text-xs px-3 py-1.5 inline-flex items-center gap-1"
                  >
                    {busyKey === `accept:${r.id}` && (
                      <ArcadeSpinner size="sm" tone="current" decorative />
                    )}
                    <span>{busyKey === `accept:${r.id}` ? 'Accepting...' : 'Accept'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyKey === `add:${r.id}`}
                    onClick={() => sendRequest({ targetUserId: r.id })}
                    className="arcade-btn-secondary text-xs px-3 py-1.5 inline-flex items-center gap-1"
                  >
                    {busyKey === `add:${r.id}` ? (
                      <ArcadeSpinner size="sm" tone="current" decorative />
                    ) : (
                      <UserPlus className="w-3.5 h-3.5" />
                    )}
                    <span>{busyKey === `add:${r.id}` ? 'Adding...' : 'Add'}</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Incoming Friend Requests */}
      {incoming.length > 0 && (
        <div className="space-y-2">
          <p className="font-mono text-xs tabular-nums uppercase tracking-wider text-arcade-orange">
            Incoming Requests ({incoming.length})
          </p>
          <div className="space-y-2">
            {incoming.map((req) => (
              <div
                key={req.id}
                className="flex items-center justify-between gap-3 p-3 rounded-btn bg-arcade-orange/10 border border-arcade-orange/30"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <AvatarBadge avatarId={req.avatarId} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-arcade-text truncate">
                      {req.displayName}
                    </p>
                    <p className="text-xs text-arcade-text-muted truncate">@{req.username}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={busyKey === `accept:${req.id}`}
                    onClick={() => handleAccept(req.id)}
                    className="arcade-btn-primary text-xs px-3 py-1.5 inline-flex items-center gap-1"
                  >
                    {busyKey === `accept:${req.id}` ? (
                      <ArcadeSpinner size="sm" tone="current" decorative />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    <span>{busyKey === `accept:${req.id}` ? 'Accepting...' : 'Accept'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === `decline:${req.id}`}
                    onClick={() => handleDecline(req.id)}
                    className="arcade-btn-secondary text-xs p-1.5 text-arcade-text-muted hover:text-arcade-error"
                    title="Decline"
                  >
                    {busyKey === `decline:${req.id}` ? (
                      <ArcadeSpinner size="sm" tone="current" decorative />
                    ) : (
                      <X className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Outgoing Requests */}
      {outgoing.length > 0 && (
        <div className="space-y-2">
          <p className="font-mono text-xs tabular-nums uppercase tracking-wider text-arcade-text-muted">
            Sent Requests ({outgoing.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {outgoing.map((o) => (
              <span
                key={o.id}
                className="px-3 py-1.5 rounded-full bg-arcade-bg-secondary border border-arcade-border text-xs text-arcade-text-secondary"
              >
                {o.displayName} (@{o.username}) · Pending
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Friends List */}
      {initialLoading && friends.length === 0 ? (
        <ListRowsSkeleton count={2} />
      ) : friends.length === 0 ? (
        <p className="text-sm text-arcade-text-secondary text-center py-4">
          No friends added yet. Search by <span className="font-mono">@username</span> or email above!
        </p>
      ) : (
        <div className="grid sm:grid-cols-2 gap-2.5">
          {friends.map((f) => (
            <div
              key={f.id}
              className="flex items-center justify-between gap-2 p-3 rounded-btn bg-arcade-bg-secondary border border-arcade-border"
            >
              <div className="flex items-center gap-3 min-w-0">
                <AvatarBadge
                  avatarId={f.avatarId}
                  size="sm"
                  presence={f.isOnline ? 'online' : undefined}
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-arcade-text truncate">{f.displayName}</p>
                  <p className="text-xs text-arcade-text-muted truncate">@{f.username}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={busyKey === `remove:${f.id}`}
                onClick={() => handleRemove(f.id)}
                title={`Remove ${f.displayName}`}
                className="p-1.5 rounded-lg hover:bg-arcade-surface-hover text-arcade-text-muted hover:text-arcade-error transition-colors"
              >
                {busyKey === `remove:${f.id}` ? (
                  <ArcadeSpinner size="sm" tone="current" decorative />
                ) : (
                  <UserMinus className="w-4 h-4" />
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
