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

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [chatMessages.length]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => {
      const diff = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setKbOffset(diff > 100 ? diff : 0);
    };
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);

  const sendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !enabled) return;
    setSendError(null);
    socket.emit('chat:send', { content: text.trim() }, (res) => {
      if (res?.ok) {
        setText('');
      } else {
        setSendError(res?.error || 'Failed to send message.');
      }
    });
  };

  const sendReaction = (emoji: (typeof REACTION_EMOJIS)[number]) => {
    socket.emit('reaction:send', { emoji });
  };

  return (
    <div
      className="arcade-card p-4 flex flex-col h-[min(460px,62dvh)] lg:h-auto lg:flex-1 lg:min-h-0 overflow-hidden transition-[margin] duration-150"
      style={kbOffset > 0 ? { marginBottom: kbOffset } : undefined}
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
        className="flex items-center justify-between gap-1 py-2 border-b border-arcade-divider overflow-x-auto scroll-strip-fade shrink-0"
      >
        {REACTION_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => sendReaction(emoji)}
            className="min-w-[40px] min-h-[40px] shrink-0 rounded-lg hover:bg-arcade-surface-hover text-lg flex items-center justify-center transition-transform active:scale-125 touch-manipulation"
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
      <div className="pt-2 shrink-0 space-y-1">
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
            maxLength={300}
            value={text}
            onFocus={() => {
              setTimeout(() => {
                inputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                if (listRef.current) {
                  listRef.current.scrollTop = listRef.current.scrollHeight;
                }
              }, 160);
            }}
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
