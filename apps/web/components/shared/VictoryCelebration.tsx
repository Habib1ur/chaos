'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Crown, Sparkles, Trophy } from 'lucide-react';
import { getWinnerLineFromBanner, type WinCelebrationEvent } from '@chaos/shared';
import { chaosSound } from '@/lib/sound';
import { announceMoment } from '@/lib/announcer';
import { AvatarBadge } from './AvatarBadge';

const COLORS = ['#FF6548', '#9B72FF', '#C5F36A', '#F4BD68', '#F5F0E8', '#38BDF8'];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vr: number;
  life: number;
  shape: 'rect' | 'circle';
}

export function VictoryCelebration({ event }: { event: WinCelebrationEvent | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const lastKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!event || event.key === lastKeyRef.current) return;
    lastKeyRef.current = event.key;
    setVisible(true);
    chaosSound.victory();
    if (event.kind === 'round') {
      announceMoment(getWinnerLineFromBanner(event.headline, event.subtitle, event.kind), false, 1.08, 1.12);
    }

    const hideTimer = window.setTimeout(() => {
      setVisible(false);
    }, event.kind === 'match' ? 4000 : 2800);

    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return () => window.clearTimeout(hideTimer);
    }

    const canvas = canvasRef.current;
    if (!canvas) return () => window.clearTimeout(hideTimer);
    const ctx = canvas.getContext('2d');
    if (!ctx) return () => window.clearTimeout(hideTimer);

    const w = (canvas.width = window.innerWidth);
    const h = (canvas.height = window.innerHeight);

    const particles: Particle[] = [];
    const spawnBurst = (ox: number, oy: number, baseAngle: number, spread: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const angle = baseAngle + (Math.random() - 0.5) * spread;
        const speed = 7 + Math.random() * 13;
        particles.push({
          x: ox,
          y: oy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 6 + Math.random() * 7,
          color: COLORS[Math.floor(Math.random() * COLORS.length)]!,
          rotation: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 0.28,
          life: 1,
          shape: Math.random() > 0.3 ? 'rect' : 'circle',
        });
      }
    };

    const big = event.kind === 'match';
    // Wave 1: Left & Right side cannons
    spawnBurst(w * 0.08, h * 0.72, -Math.PI / 3, 0.85, big ? 55 : 35);
    spawnBurst(w * 0.92, h * 0.72, (-Math.PI * 2) / 3, 0.85, big ? 55 : 35);
    // Wave 2: Center burst
    const wave2 = window.setTimeout(() => {
      spawnBurst(w * 0.5, h * 0.38, -Math.PI / 2, 1.9, big ? 70 : 40);
    }, 260);
    // Wave 3 (match win only): Extra golden top shower
    const wave3 = big
      ? window.setTimeout(() => {
          spawnBurst(w * 0.3, h * 0.15, Math.PI / 2, 1.3, 35);
          spawnBurst(w * 0.7, h * 0.15, Math.PI / 2, 1.3, 35);
        }, 680)
      : 0;

    let rafId = 0;
    const tick = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      for (const p of particles) {
        if (p.life <= 0) continue;
        alive = true;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.26;
        p.vx *= 0.988;
        p.rotation += p.vr;
        p.life -= 0.0095;

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
        }
        ctx.restore();
      }
      if (alive) {
        rafId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      window.clearTimeout(hideTimer);
      window.clearTimeout(wave2);
      if (wave3) window.clearTimeout(wave3);
      cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [event]);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[70] w-full h-full"
      />
      <AnimatePresence>
        {visible && event && (
          <motion.div
            key={event.key}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28 }}
            className="pointer-events-none fixed inset-0 z-[65] flex items-start justify-center pt-16 sm:pt-20 px-4"
          >
            {/* Celebratory spotlight glow wash */}
            <div
              className="absolute inset-x-0 top-0 h-80 opacity-45"
              style={{
                background:
                  'radial-gradient(ellipse at 50% 10%, rgba(197,243,106,0.38) 0%, rgba(255,101,72,0.18) 38%, transparent 72%)',
              }}
            />

            <motion.div
              initial={{ scale: 0.65, y: -28, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.9, y: -16, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 320, damping: 22 }}
              className="relative px-6 py-4 rounded-3xl border-2 border-arcade-lime/70 bg-[#15151C]/95 backdrop-blur-md shadow-[0_0_50px_rgba(197,243,106,0.35),0_18px_40px_rgba(0,0,0,0.55)] flex items-center gap-4 max-w-md"
            >
              <div className="relative shrink-0">
                {event.avatarId ? (
                  <div className="p-0.5 rounded-full bg-gradient-to-br from-arcade-lime via-arcade-orange to-arcade-purple">
                    <AvatarBadge avatarId={event.avatarId} size="lg" />
                  </div>
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-arcade-orange to-arcade-lime text-[#101014] flex items-center justify-center">
                    <Trophy className="w-7 h-7" />
                  </div>
                )}
                <Crown className="w-5 h-5 text-arcade-lime absolute -top-2.5 -right-1 drop-shadow-[0_2px_6px_rgba(197,243,106,0.75)]" />
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[10px] font-mono font-black uppercase tracking-[0.18em] text-arcade-lime">
                  <Sparkles className="w-3 h-3" />
                  <span>{event.kind === 'match' ? 'Victory!' : 'Round Winner!'}</span>
                </div>
                <p className="font-display font-black text-xl sm:text-2xl text-white truncate leading-tight">
                  {event.headline}
                </p>
                <p className="text-xs font-semibold text-arcade-text-secondary truncate">
                  {event.subtitle}
                </p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
