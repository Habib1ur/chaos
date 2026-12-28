'use client';

import { AlertTriangle, X } from 'lucide-react';
import { NativeModalDialog } from './NativeModalDialog';

export function ConfirmationDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  danger = true,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <NativeModalDialog
      open={open}
      onClose={onCancel}
      ariaLabelledBy="confirm-dialog-title"
      contentClassName="w-full sm:max-w-md bg-arcade-surface border border-arcade-border rounded-t-container sm:rounded-card p-6 space-y-5 shadow-chaos"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-btn flex items-center justify-center shrink-0 ${
              danger ? 'bg-arcade-error/15 text-arcade-error' : 'bg-arcade-orange/15 text-arcade-orange'
            }`}
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h2 id="confirm-dialog-title" className="font-display font-bold text-lg text-arcade-text">
              {title}
            </h2>
            <p className="text-sm text-arcade-text-secondary mt-0.5">{description}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close dialog"
          className="p-2 rounded-btn hover:bg-arcade-surface-hover text-arcade-text-muted shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
        <button
          type="button"
          autoFocus={danger}
          onClick={onCancel}
          className="arcade-btn-secondary"
        >
          Cancel
        </button>
        <button
          type="button"
          autoFocus={!danger}
          onClick={onConfirm}
          className={`px-5 py-3 min-h-[44px] rounded-btn font-bold text-sm transition-colors ${
            danger
              ? 'bg-arcade-error text-arcade-bg hover:opacity-90'
              : 'arcade-btn-primary'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </NativeModalDialog>
  );
}
