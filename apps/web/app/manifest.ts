import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'CHAOS — Multiplayer Social Gaming',
    short_name: 'CHAOS',
    description: 'Friends. Games. Secrets. Absolute Chaos.',
    start_url: '/',
    display: 'standalone',
    background_color: '#101014',
    theme_color: '#FF6548',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
    ],
  };
}
