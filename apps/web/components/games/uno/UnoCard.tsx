'use client';

import { motion, AnimatePresence } from 'framer-motion';
import type { UnoCard } from '@chaos/shared';
import { UNO_COLOR_THEME, cardCornerLabel } from './unoConstants';

function CardCenterSymbol({ value, compact = false }: { value: UnoCard['value']; compact?: boolean }) {
  if (value === 'draw2') {
    return (
      <div className={`relative flex items-center justify-center ${compact ? 'w-7 h-8' : 'w-9 h-10 sm:w-10 sm:h-11'}`}>
        <div className="w-4 h-6 sm:w-5 sm:h-7 rounded-[4px] bg-white/90 border-2 border-[#101014] -rotate-12 -translate-x-1 translate-y-0.5 shadow" />
        <div className="w-4 h-6 sm:w-5 sm:h-7 rounded-[4px] bg-white border-2 border-[#101014] rotate-6 translate-x-1 -translate-y-0.5 shadow" />
      </div>
    );
  }

  if (value === 'wild' || value === 'wild4') {
    return (
      <div className={`grid grid-cols-2 gap-0.5 rotate-[-12deg] ${compact ? 'w-7 h-7' : 'w-8 h-8 sm:w-10 sm:h-10'}`}>
        <div className="rounded-tl-full bg-[#E12D39] border border-[#101014]" />
        <div className="rounded-tr-full bg-[#2563EB] border border-[#101014]" />
        <div className="rounded-bl-full bg-[#EAB308] border border-[#101014]" />
        <div className="rounded-br-full bg-[#16A34A] border border-[#101014]" />
      </div>
    );
  }

  const text = cardCornerLabel(value);
  const underline = value === '6' || value === '9';

  return (
    <span
      className={`font-display font-black leading-none select-none ${
        compact ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl'
      } ${underline ? 'underline decoration-2 underline-offset-2' : ''}`}
      style={{
        color: '#FFFFFF',
        WebkitTextStroke: '1.5px #101014',
        textShadow: '0 2px 0 #101014',
      }}
    >
      {text}
    </span>
  );
}

export function UnoCardFace({
  card,
  size = 'hand',
  playable = false,
  dimmed = false,
  selected = false,
  rotation = 0,
  onClick,
}: {
  card: UnoCard;
  size?: 'hand' | 'hand-compact' | 'discard' | 'fly';
  playable?: boolean;
  dimmed?: boolean;
  selected?: boolean;
  rotation?: number;
  onClick?: () => void;
}) {
  const corner = cardCornerLabel(card.value);
  const bg = card.color === 'wild' ? '#17171E' : UNO_COLOR_THEME[card.color].bg;
  const darkBg = card.color === 'wild' ? '#0C0C10' : UNO_COLOR_THEME[card.color].darkBg;

  const dims =
    size === 'discard'
      ? 'w-[72px] h-[104px] sm:w-[88px] sm:h-[126px] rounded-2xl'
      : size === 'fly'
        ? 'w-14 h-20 sm:w-16 sm:h-24 rounded-xl'
        : size === 'hand-compact'
          ? 'w-12 h-[74px] sm:w-14 sm:h-[86px] rounded-xl'
          : 'w-[60px] h-[90px] sm:w-[74px] sm:h-[110px] rounded-xl sm:rounded-2xl';

  const isCompact = size === 'hand-compact' || size === 'fly';

  return (
    <motion.button
      type="button"
      layout={size === 'hand' || size === 'hand-compact'}
      disabled={!onClick}
      onClick={onClick}
      style={{
        background: `linear-gradient(155deg, ${bg} 0%, ${darkBg} 100%)`,
        rotate: rotation,
      }}
      initial={{ opacity: 0, y: 18, scale: 0.86 }}
      animate={{
        opacity: dimmed ? 0.48 : 1,
        y: selected ? -20 : playable ? -10 : 0,
        scale: selected ? 1.07 : 1,
      }}
      exit={{ opacity: 0, y: -36, scale: 0.8 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      whileHover={playable ? { y: -20, scale: 1.08 } : undefined}
      whileTap={playable ? { scale: 0.94 } : undefined}
      className={`relative border-[3px] border-white/95 ${dims} flex items-center justify-center shadow-[0_8px_18px_rgba(0,0,0,0.55)] select-none overflow-hidden ${
        playable
          ? 'ring-2 ring-[#FFE066] shadow-[0_14px_26px_rgba(0,0,0,0.65)] cursor-pointer brightness-105'
          : dimmed
            ? 'grayscale-[35%] brightness-75 cursor-default'
            : 'cursor-default'
      }`}
    >
      {/* Classic Tilted UNO Oval */}
      <div
        className="absolute inset-x-1.5 inset-y-2.5 rounded-[50%] border border-white/25 bg-black/15 -rotate-12 pointer-events-none"
      />

      {/* Top-Left & Bottom-Right Corner Indices */}
      <span
        className={`absolute top-1 left-1.5 font-mono font-black text-white leading-none ${
          isCompact ? 'text-[10px]' : 'text-[11px] sm:text-xs'
        }`}
        style={{ textShadow: '0 1px 2px rgba(0,0,0,0.85)' }}
      >
        {corner}
      </span>
      <span
        className={`absolute bottom-1 right-1.5 font-mono font-black text-white leading-none rotate-180 ${
          isCompact ? 'text-[10px]' : 'text-[11px] sm:text-xs'
        }`}
        style={{ textShadow: '0 1px 2px rgba(0,0,0,0.85)' }}
      >
        {corner}
      </span>

      <div className="relative z-10">
        <CardCenterSymbol value={card.value} compact={isCompact} />
      </div>
    </motion.button>
  );
}

export function UnoCardBack({
  size = 'md',
}: {
  size?: 'xs' | 'sm' | 'md';
}) {
  const dims =
    size === 'xs'
      ? 'w-7 h-10 sm:w-8 sm:h-12 rounded-md border-[1.5px]'
      : size === 'sm'
        ? 'w-9 h-13 sm:w-10 sm:h-14 rounded-lg border-2'
        : 'w-14 h-20 sm:w-[70px] sm:h-[100px] rounded-xl sm:rounded-2xl border-[3px]';

  return (
    <div
      className={`${dims} bg-gradient-to-br from-[#1B1B24] to-[#0E0E13] border-white/90 shadow-[0_6px_14px_rgba(0,0,0,0.55)] flex items-center justify-center overflow-hidden select-none`}
    >
      <div
        className={`bg-[#FF6548] rounded-full -rotate-12 flex items-center justify-center border border-[#FFE066] shadow-inner ${
          size === 'xs' ? 'w-5 h-3' : size === 'sm' ? 'w-7 h-4' : 'w-11 h-6 sm:w-12 sm:h-7'
        }`}
      >
        <span
          className={`font-display font-black text-[#FFE066] tracking-tight leading-none ${
            size === 'xs' ? 'text-[6px]' : size === 'sm' ? 'text-[8px]' : 'text-[10px] sm:text-xs'
          }`}
        >
          UNO
        </span>
      </div>
    </div>
  );
}

export function CardBackFan({
  count,
  tilt = 0,
}: {
  count: number;
  tilt?: number;
}) {
  const shown = Math.min(Math.max(count, 1), 7);
  return (
    <div
      className="flex items-center justify-center relative"
      style={{ transform: `rotate(${tilt}deg)` }}
    >
      <AnimatePresence initial={false}>
        {Array.from({ length: shown }).map((_, i) => {
          const offset = i - (shown - 1) / 2;
          return (
            <motion.div
              key={i}
              initial={{ opacity: 0, scale: 0.7, y: -8 }}
              animate={{
                opacity: 1,
                scale: 1,
                rotate: offset * 5.5,
                y: Math.abs(offset) * 1.4,
              }}
              exit={{ opacity: 0, scale: 0.7, y: 12 }}
              transition={{ duration: 0.3, ease: 'easeOut' }}
              style={{
                marginLeft: i === 0 ? 0 : -14,
              }}
            >
              <UnoCardBack size="xs" />
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
