'use client';

import { useEffect, useRef } from 'react';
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
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}) {
  const pausedRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const scheduleDismiss = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (pausedRef.current) return;
    timerRef.current = window.setTimeout(() => {
      onDismiss(toast.id);
    }, 3400);
  };

  useEffect(() => {
    scheduleDismiss();
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [toast.id]);

  const pause = () => {
    pausedRef.current = true;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const resume = () => {
    pausedRef.current = false;
    scheduleDismiss();
  };

  const Icon =
    toast.variant === 'success'
      ? CheckCircle2
      : toast.variant === 'error'
        ? AlertCircle
        : Info;
  const accent =
    toast.variant === 'success'
      ? 'text-arcade-lime'
      : toast.variant === 'error'
        ? 'text-arcade-error'
        : 'text-arcade-purple';

  return (
    <motion.div
      initial={{ opacity: 0, y: 14, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.96 }}
      transition={{ duration: 0.2 }}
      onPointerEnter={pause}
      onPointerLeave={resume}
      onFocus={pause}
      onBlur={resume}
      className="pointer-events-auto max-w-sm w-full md:w-auto px-4 py-3 rounded-btn bg-arcade-surface-secondary border border-arcade-border shadow-chaos flex items-center gap-3 text-sm font-medium text-arcade-text"
    >
      <Icon className={`w-4 h-4 shrink-0 ${accent}`} />
      <span className="flex-1">{toast.title}</span>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
        className="p-1 rounded hover:bg-arcade-surface-hover text-arcade-text-muted"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </motion.div>
  );
}

export function ToastContainer() {
  const { toasts, dismiss } = useToastStore();
  const regionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = regionRef.current;
    if (!el || typeof HTMLElement === 'undefined' || !('popover' in HTMLElement.prototype)) {
      return;
    }
    const popoverEl = el as HTMLDivElement & {
      showPopover?: () => void;
      hidePopover?: () => void;
    };
    try {
      if (toasts.length > 0 && !el.matches(':popover-open')) {
        popoverEl.showPopover?.();
      } else if (toasts.length === 0 && el.matches(':popover-open')) {
        popoverEl.hidePopover?.();
      }
    } catch {
      // ignore on browsers lacking top-layer popover support
    }
  }, [toasts.length]);

  const supportsPopover =
    typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;

  return (
    <div
      ref={regionRef}
      role="region"
      aria-label="Notifications"
      aria-live="polite"
      aria-atomic="false"
      {...(supportsPopover ? ({ popover: 'manual' } as Record<string, unknown>) : {})}
      className="arcade-toast-layer pointer-events-none fixed bottom-20 md:bottom-6 inset-x-4 md:left-auto md:right-6 z-50 flex flex-col items-center md:items-end gap-2"
    >
      <AnimatePresence>
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} onDismiss={dismiss} />
        ))}
      </AnimatePresence>
    </div>
  );
}
