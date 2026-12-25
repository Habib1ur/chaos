'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X } from 'lucide-react';

export function QrInviteModal({
  code,
  open,
  onClose,
}: {
  code: string;
  open: boolean;
  onClose: () => void;
}) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const url = `${window.location.origin}/room/join?code=${code}`;
    QRCode.toDataURL(url, {
      width: 240,
      margin: 2,
      color: { dark: '#101014', light: '#F5F0E8' },
    })
      .then(setDataUrl)
      .catch(() => {});
  }, [open, code]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Room QR Code Invite"
      onClick={onClose}
    >
      <div
        className="arcade-card p-6 w-full sm:max-w-xs rounded-t-container sm:rounded-card text-center space-y-4 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close QR modal"
          className="absolute top-3 right-3 p-2 rounded-btn hover:bg-arcade-surface-hover text-arcade-text-muted"
        >
          <X className="w-4 h-4" />
        </button>

        <div>
          <h3 className="font-display font-bold text-lg text-arcade-text">Scan to Join Room</h3>
          <p className="text-xs text-arcade-text-secondary mt-0.5">
            Room Code:{' '}
            <span className="font-mono font-bold text-arcade-orange tracking-wider">{code}</span>
          </p>
        </div>

        {dataUrl && (
          <img
            src={dataUrl}
            alt={`QR code to join CHAOS room ${code}`}
            className="mx-auto rounded-card border border-arcade-border p-2 bg-arcade-text"
          />
        )}

        <p className="text-xs text-arcade-text-muted">
          Point your phone camera at this QR code to jump straight into the lobby.
        </p>
      </div>
    </div>
  );
}
