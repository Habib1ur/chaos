import React from 'react';

export function ChaosLogo({
  size = 36,
  showWordmark = true,
}: {
  size?: number;
  showWordmark?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect width="40" height="40" rx="11" fill="#19191F" stroke="rgba(255,255,255,0.12)" />
        {/* Mischievous tilted arcade card */}
        <rect
          x="8"
          y="9"
          width="24"
          height="22"
          rx="6"
          transform="rotate(-8 20 20)"
          fill="#FF6548"
        />
        {/* Cutout C / chaos spark */}
        <path
          d="M25.2 15.2C23.7 13.9 21.8 13.3 19.8 13.5C15.9 13.8 13.2 17 13.5 20.9C13.8 24.8 17 27.3 20.9 27C22.9 26.8 24.6 25.8 25.8 24.3"
          stroke="#101014"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <circle cx="26.5" cy="19.5" r="2.6" fill="#C5F36A" />
      </svg>
      {showWordmark && (
        <span className="font-display font-bold tracking-tight text-xl text-arcade-text">
          CHAOS
        </span>
      )}
    </span>
  );
}
