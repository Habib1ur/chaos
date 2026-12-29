'use client';

import { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { REACTION_EMOJIS } from '@chaos/shared';
import { getChaosSocket } from '@/lib/socket';
import { useChaosStore } from '@/stores/useChaosStore';

export function RoomChat({ enabled }: { enabled: boolean }) {
  const [text, setText] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const chatMessages = useChaosStore((s) => s.chatMessages);
  const reactions = useChaosStore((s) => s.reactions);
  const socket = getChaosSocket();
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [kbOffset, setKbOffset] = useState(0);
  const [isFocused, setIsFocused] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [chatMessages.length]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    const update = () => {
      setIsMobileViewport(window.innerWidth < 1024);
      if (!vv) return;
      const diff = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      setKbOffset(diff > 10 ? diff : 0);
    };
    update();
    window.addEventListener('resize', update);
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
    };
  }, []);

  const pinAboveKeyboard = isMobileViewport && isFocused;

  const sendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const content = text.trim();
    if (!content || !enabled) return;
    setSendError(null);
    setText('');
    requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
    });
    socket.emit('chat:send', { content }, (res) => {
      if (!res?.ok) {
        setSendError(res?.error || 'Failed to send message.');
        setText((cur) => (cur ? cur : content));
      }
      requestAnimationFrame(() => {
        inputRef.current?.focus({ preventScroll: true });
      });
    });
  };

  const sendReaction = (emoji: (typeof REACTION_EMOJIS)[number]) => {
    socket.emit('reaction:send', { emoji });
  };

  return (
    <div
      className="arcade-card p-4 flex flex-col h-[min(460px,62dvh)] lg:h-auto lg:flex-1 lg:min-h-0 overflow-hidden"
    >
      <div className="flex items-center justify-between pb-2.5 border-b border-arcade-divider shrink-0">
        <h3 className="font-display font-bold text-sm text-arcade-text">Room Chat</h3>
        {reactions.length > 0 && (
          <div className="flex items-center gap-1 text-sm overflow-hidden">
            {reactions.slice(-4).map((r) => (
              <span key={r.id} title={r.playerName} className="motion-safe:animate-bounce">
                {r.emoji}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Reactions Bar */}
      <div
        role="region"
        aria-label="Quick reactions"
        className="grid grid-cols-8 gap-0.5 py-1.5 border-b border-arcade-divider shrink-0"
      >
        {REACTION_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => sendReaction(emoji)}
            className="min-h-[38px] w-full rounded-lg hover:bg-arcade-surface-hover text-lg flex items-center justify-center transition-transform active:scale-125 touch-manipulation"
            aria-label={`React with ${emoji}`}
          >
            {emoji}
          </button>
        ))}
      </div>

      {/* Messages */}
      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto py-3 space-y-2.5 text-sm">
        {chatMessages.length === 0 ? (
          <p className="text-xs text-arcade-text-muted text-center py-6">
            It&apos;s suspiciously quiet here.
          </p>
        ) : (
          chatMessages.map((msg) => (
            <div
              key={msg.id}
              className={
                msg.type === 'system'
                  ? 'text-xs text-arcade-purple font-medium bg-arcade-purple/10 px-2.5 py-1.5 rounded-lg [overflow-wrap:anywhere]'
                  : 'space-y-0.5 [overflow-wrap:anywhere]'
              }
            >
              {msg.type === 'user' && (
                <span className="font-bold text-xs text-arcade-orange mr-1.5">
                  {msg.senderName}:
                </span>
              )}
              <span className="text-arcade-text">{msg.content}</span>
            </div>
          ))
        )}
      </div>

      {/* Input */}
      {pinAboveKeyboard && <div className="h-[62px] shrink-0" aria-hidden="true" />}
      <div
        className={
          pinAboveKeyboard
            ? 'fixed inset-x-0 z-[60] bg-arcade-surface/98 backdrop-blur-md border-t-2 border-arcade-orange/60 px-3 py-2.5 shadow-[0_-8px_24px_rgba(0,0,0,0.65)] space-y-1'
            : 'pt-2 shrink-0 space-y-1'
        }
        style={pinAboveKeyboard ? { bottom: kbOffset } : undefined}
      >
        {sendError && (
          <p className="text-xs font-medium text-arcade-error" role="alert">
            {sendError}
          </p>
        )}
        <form onSubmit={sendMessage} className="flex items-center gap-2">
          <label htmlFor="room-chat-input" className="sr-only">
            Chat message
          </label>
          <input
            ref={inputRef}
            id="room-chat-input"
            name="chatMessage"
            type="text"
            autoComplete="off"
            maxLength={300}
            value={text}
            onFocus={() => {
              setIsFocused(true);
              setTimeout(() => {
                if (listRef.current) {
                  listRef.current.scrollTop = listRef.current.scrollHeight;
                }
              }, 120);
            }}
            onBlur={() => setIsFocused(false)}
            onChange={(e) => {
              setText(e.target.value);
              if (sendError) setSendError(null);
            }}
            disabled={!enabled}
            enterKeyHint="send"
            placeholder={enabled ? 'Send a message...' : 'Chat disabled by host'}
            className="arcade-input flex-1 min-w-0 w-full text-base sm:text-sm"
          />
          <button
            type="submit"
            onMouseDown={(e) => e.preventDefault()}
            disabled={!enabled || !text.trim()}
            aria-label="Send message"
            className="arcade-btn-primary px-3.5 shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
