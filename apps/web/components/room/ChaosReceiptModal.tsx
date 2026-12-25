'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Download, Receipt, Share2, X } from 'lucide-react';
import { AVATAR_PRESETS, type GameResultSummary } from '@chaos/shared';

function getAvatarEmoji(avatarId: string): string {
  return AVATAR_PRESETS.find((a) => a.id === avatarId)?.emoji ?? '😈';
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function ChaosReceiptModal({
  open,
  onClose,
  results,
}: {
  open: boolean;
  onClose: () => void;
  results: GameResultSummary;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [sharedMsg, setSharedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 900;
    const H = 1200;
    canvas.width = W;
    canvas.height = H;

    // Background
    ctx.fillStyle = '#101014';
    ctx.fillRect(0, 0, W, H);

    // Ambient glow blobs
    const g1 = ctx.createRadialGradient(160, 140, 20, 160, 140, 340);
    g1.addColorStop(0, 'rgba(255, 101, 72, 0.22)');
    g1.addColorStop(1, 'transparent');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, W, H);

    const g2 = ctx.createRadialGradient(740, 260, 20, 740, 260, 360);
    g2.addColorStop(0, 'rgba(155, 114, 255, 0.22)');
    g2.addColorStop(1, 'transparent');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, W, H);

    // Outer Arcade Card
    drawRoundedRect(ctx, 48, 48, W - 96, H - 96, 32);
    ctx.fillStyle = '#19191F';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();

    // Header badge
    ctx.fillStyle = '#FF6548';
    ctx.font = '800 22px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('OFFICIAL CHAOS RECEIPT', W / 2, 120);

    // Title
    ctx.fillStyle = '#F5F0E8';
    ctx.font = '800 56px sans-serif';
    ctx.fillText('CHAOS', W / 2, 184);

    ctx.fillStyle = '#C5F36A';
    ctx.font = '700 26px sans-serif';
    ctx.fillText(results.gameName.toUpperCase(), W / 2, 226);

    // Dashed receipt divider
    ctx.save();
    ctx.setLineDash([10, 10]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(88, 262);
    ctx.lineTo(W - 88, 262);
    ctx.stroke();
    ctx.restore();

    // #1 Champion Spotlight
    const champ = results.rankings[0];
    if (champ) {
      drawRoundedRect(ctx, 88, 294, W - 176, 228, 24);
      ctx.fillStyle = 'rgba(255, 101, 72, 0.14)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#FF6548';
      ctx.stroke();

      ctx.fillStyle = '#FF6548';
      ctx.font = '800 20px monospace';
      ctx.fillText('👑 MATCH CHAMPION', W / 2, 336);

      ctx.font = '64px sans-serif';
      ctx.fillText(getAvatarEmoji(champ.avatarId), W / 2, 412);

      ctx.fillStyle = '#F5F0E8';
      ctx.font = '800 38px sans-serif';
      ctx.fillText(champ.nickname, W / 2, 464);

      ctx.fillStyle = '#C5F36A';
      ctx.font = '800 24px monospace';
      const champMeta = `${champ.score} PTS${champ.badge ? ` · ${champ.badge.toUpperCase()}` : ''}`;
      ctx.fillText(champMeta, W / 2, 502);
    }

    // Itemized Standings
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(245, 240, 232, 0.6)';
    ctx.font = '700 18px monospace';
    ctx.fillText('FINAL STANDINGS', 92, 574);

    const rows = results.rankings.slice(0, 5);
    rows.forEach((r, idx) => {
      const y = 600 + idx * 78;
      drawRoundedRect(ctx, 88, y, W - 176, 64, 16);
      ctx.fillStyle = idx === 0 ? 'rgba(197, 243, 106, 0.08)' : '#131318';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = idx === 0 ? '#FF6548' : '#9B72FF';
      ctx.font = '800 22px monospace';
      ctx.fillText(`#${r.rank}`, 112, y + 40);

      ctx.font = '28px sans-serif';
      ctx.fillText(getAvatarEmoji(r.avatarId), 166, y + 42);

      ctx.fillStyle = '#F5F0E8';
      ctx.font = '700 24px sans-serif';
      const name = r.nickname.length > 18 ? `${r.nickname.slice(0, 17)}…` : r.nickname;
      ctx.fillText(name, 214, y + 40);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#C5F36A';
      ctx.font = '800 22px monospace';
      ctx.fillText(`${r.score} PTS`, W - 114, y + 40);
    });

    // Highlight / Footer divider
    ctx.save();
    ctx.setLineDash([10, 10]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(88, 1020);
    ctx.lineTo(W - 88, 1020);
    ctx.stroke();
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#9B72FF';
    ctx.font = '700 20px monospace';
    ctx.fillText(new Date(results.endedAt || Date.now()).toLocaleDateString(), W / 2, 1062);

    ctx.fillStyle = '#F5F0E8';
    ctx.font = '800 26px sans-serif';
    ctx.fillText('PLAY FREE AT CHAOS.HABIB.NINJA', W / 2, 1106);

    setDataUrl(canvas.toDataURL('image/png'));
  }, [open, results]);

  if (!open) return null;

  const downloadPng = () => {
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.download = `chaos-receipt-${results.gameId}.png`;
    link.href = dataUrl;
    link.click();
    setSharedMsg('Downloaded!');
    setTimeout(() => setSharedMsg(null), 2000);
  };

  const sharePoster = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob && navigator.share) {
        const file = new File([blob], `chaos-receipt-${results.gameId}.png`, { type: 'image/png' });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            title: `CHAOS — ${results.gameName} Receipt`,
            text: 'Check out our CHAOS match results! Play at https://chaos.habib.ninja/',
            files: [file],
          });
          return;
        }
      }
      downloadPng();
    } catch {
      downloadPng();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="chaos-receipt-title"
      onClick={onClose}
    >
      <div
        className="arcade-card w-full max-w-md p-5 space-y-4 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Receipt className="w-5 h-5 text-arcade-orange" />
            <h3 id="chaos-receipt-title" className="font-display font-bold text-lg text-arcade-text">
              Chaos Match Receipt
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt modal"
            className="w-9 h-9 rounded-btn bg-arcade-surface-secondary border border-arcade-border flex items-center justify-center text-arcade-text-secondary hover:text-arcade-text"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <canvas ref={canvasRef} className="hidden" />

        {dataUrl && (
          <div className="rounded-card overflow-hidden border border-arcade-border bg-arcade-bg">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={dataUrl}
              alt={`${results.gameName} Chaos Receipt`}
              className="w-full h-auto block"
            />
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button type="button" onClick={downloadPng} className="arcade-btn-secondary flex-1">
            {sharedMsg ? <Check className="w-4 h-4 text-arcade-lime" /> : <Download className="w-4 h-4" />}
            <span>{sharedMsg || 'Download PNG'}</span>
          </button>
          <button type="button" onClick={sharePoster} className="arcade-btn-primary flex-1">
            <Share2 className="w-4 h-4" />
            <span>Share Poster</span>
          </button>
        </div>
      </div>
    </div>
  );
}
