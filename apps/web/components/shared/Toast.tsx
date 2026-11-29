'use client';

import { create } from 'zustand';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  title: string;
  variant?: 'success' | 'error' | 'info';
}

interface ToastStore {
  toasts: ToastItem[];
  push: (title: string, variant?: ToastItem['variant']) => void;
  dismiss: (id: string) => void;
}

export const useToastStore = create<ToastStore>((set) => ({
  toasts: [],
  push: (title, variant = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, title, variant }] }));
    if (typeof window !== 'undefined') {
      setTimeout(() => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      }, 3200);
    }
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export function ToastContainer() {
  const { toasts, dismiss } = useToastStore();

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-20 md:bottom-6 inset-x-4 md:left-auto md:right-6 z-50 flex flex-col items-center md:items-end gap-2"
    >
      <AnimatePresence>
        {toasts.map((t) => {
          const Icon =
            t.variant === 'success'
              ? CheckCircle2
              : t.variant === 'error'
                ? AlertCircle
                : Info;
          const accent =
            t.variant === 'success'
              ? 'text-arcade-lime'
              : t.variant === 'error'
                ? 'text-arcade-error'
                : 'text-arcade-purple';

          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.2 }}
              className="pointer-events-auto max-w-sm w-full md:w-auto px-4 py-3 rounded-btn bg-arcade-surface-secondary border border-arcade-border shadow-chaos flex items-center gap-3 text-sm font-medium text-arcade-text"
            >
              <Icon className={`w-4 h-4 shrink-0 ${accent}`} />
              <span className="flex-1">{t.title}</span>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss notification"
                className="p-1 rounded hover:bg-arcade-surface-hover text-arcade-text-muted"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
