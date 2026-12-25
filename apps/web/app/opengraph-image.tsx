import { ImageResponse } from 'next/og';
import { GAME_CATALOG } from '@chaos/shared';

export const runtime = 'edge';
export const alt = 'CHAOS — Midnight Arcade Multiplayer Party Games';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px',
          backgroundColor: '#101014',
          backgroundImage:
            'radial-gradient(circle at 18% 20%, rgba(255, 101, 72, 0.25) 0%, transparent 45%), radial-gradient(circle at 84% 25%, rgba(155, 114, 255, 0.25) 0%, transparent 48%)',
          color: '#F5F0E8',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              padding: '10px 22px',
              borderRadius: '14px',
              backgroundColor: '#19191F',
              border: '2px solid rgba(155, 114, 255, 0.5)',
              fontSize: '22px',
              fontWeight: 800,
              color: '#9B72FF',
              letterSpacing: '0.12em',
            }}
          >
            MIDNIGHT ARCADE
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '10px 22px',
              borderRadius: '14px',
              backgroundColor: 'rgba(197, 243, 106, 0.14)',
              border: '2px solid rgba(197, 243, 106, 0.45)',
              fontSize: '22px',
              fontWeight: 800,
              color: '#C5F36A',
            }}
          >
            {GAME_CATALOG.length} PARTY GAMES · LIVE VOICE
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div
            style={{
              display: 'flex',
              fontSize: '104px',
              fontWeight: 900,
              letterSpacing: '-0.04em',
              lineHeight: 1,
            }}
          >
            <span>CHAOS</span>
            <span style={{ color: '#FF6548', marginLeft: '24px' }}>LIVE</span>
          </div>
          <div
            style={{
              fontSize: '36px',
              fontWeight: 700,
              color: '#C5F36A',
            }}
          >
            Friends. Secrets. Zero Chill.
          </div>
          <div
            style={{
              fontSize: '26px',
              color: '#B5B0BD',
              maxWidth: '920px',
            }}
          >
            Play Imposter, King&apos;s Truth or Dare, Who Said That?, and more—right in your
            browser with friends.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '2px solid rgba(255, 255, 255, 0.1)',
            paddingTop: '24px',
            fontSize: '24px',
            fontWeight: 700,
            color: '#F5F0E8',
          }}
        >
          <span>chaos.habib.ninja</span>
          <span style={{ color: '#FF6548' }}>NO DOWNLOADS · ZERO SIGN-UP →</span>
        </div>
      </div>
    ),
    size
  );
}
