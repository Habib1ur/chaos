'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Layers, Plus, Trash2 } from 'lucide-react';

interface CustomDeckItem {
  id: string;
  type: 'truth' | 'dare';
  text: string;
}

export default function CustomDecksPage() {
  const [items, setItems] = useState<CustomDeckItem[]>([]);
  const [type, setType] = useState<'truth' | 'dare'>('truth');
  const [text, setText] = useState('');

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('chaos_custom_deck') || '[]');
      if (Array.isArray(saved)) setItems(saved);
    } catch {
      // ignore
    }
  }, []);

  const persist = (next: CustomDeckItem[]) => {
    setItems(next);
    localStorage.setItem('chaos_custom_deck', JSON.stringify(next));
  };

  const addPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 5) return;
    persist([{ id: `${Date.now()}`, type, text: text.trim() }, ...items]);
    setText('');
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-arcade-purple">
            Host Toolkit
          </span>
          <h1 className="page-title font-bold text-arcade-text flex items-center gap-2.5 mt-1">
            <Layers className="w-7 h-7 text-arcade-orange" />
            <span>Custom Prompt Deck</span>
          </h1>
          <p className="text-sm text-arcade-text-secondary mt-1">
            Save your favorite inside-joke truths and dares for your next CHAOS room.
          </p>
        </div>
        <Link href="/room/create?game=truth-dare" className="arcade-btn-primary text-sm">
          Play Truth or Dare
        </Link>
      </div>

      <form onSubmit={addPrompt} className="arcade-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setType('truth')}
            className={`px-4 py-1.5 rounded-btn font-mono text-xs font-bold ${
              type === 'truth'
                ? 'bg-arcade-purple text-arcade-bg'
                : 'bg-arcade-bg-secondary border border-arcade-border text-arcade-text-secondary'
            }`}
          >
            TRUTH
          </button>
          <button
            type="button"
            onClick={() => setType('dare')}
            className={`px-4 py-1.5 rounded-btn font-mono text-xs font-bold ${
              type === 'dare'
                ? 'bg-arcade-orange text-arcade-bg'
                : 'bg-arcade-bg-secondary border border-arcade-border text-arcade-text-secondary'
            }`}
          >
            DARE
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <label htmlFor="custom-deck-input" className="sr-only">
            Custom prompt text
          </label>
          <input
            id="custom-deck-input"
            name="customPrompt"
            type="text"
            required
            minLength={5}
            maxLength={280}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Write a custom ${type}...`}
            className="arcade-input flex-1"
          />
          <button type="submit" className="arcade-btn-primary">
            <Plus className="w-4 h-4" />
            <span>Save Prompt</span>
          </button>
        </div>
      </form>

      <div className="space-y-2.5">
        {items.length === 0 ? (
          <div className="arcade-card p-8 text-center text-sm text-arcade-text-secondary">
            Your custom deck is empty. Add your first prompt above!
          </div>
        ) : (
          items.map((item) => (
            <div key={item.id} className="arcade-card p-4 flex items-center justify-between gap-3">
              <div className="space-y-1">
                <span
                  className={`inline-block font-mono text-[11px] font-bold uppercase px-2.5 py-0.5 rounded ${
                    item.type === 'truth'
                      ? 'bg-arcade-purple/15 text-arcade-purple'
                      : 'bg-arcade-orange/15 text-arcade-orange'
                  }`}
                >
                  {item.type}
                </span>
                <p className="text-sm font-medium text-arcade-text">{item.text}</p>
              </div>
              <button
                type="button"
                onClick={() => persist(items.filter((i) => i.id !== item.id))}
                aria-label="Delete prompt"
                className="p-2 rounded-btn text-arcade-text-muted hover:text-arcade-error"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
