import type { Metadata } from 'next';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const roomCode = (code || '').toUpperCase();

  const title = roomCode ? `Join Room ${roomCode}` : 'Join Party Room';
  const description = roomCode
    ? `Tap to enter CHAOS Room ${roomCode}! Play Imposter, King's Truth or Dare, Who Said That?, and talk live in voice chat.`
    : 'Join a live CHAOS multiplayer party room right in your browser.';

  return {
    title,
    description,
    openGraph: {
      title: `${title} | CHAOS`,
      description,
      url: roomCode ? `/room/${roomCode}` : '/room/join',
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | CHAOS`,
      description,
    },
  };
}

export default function RoomCodeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
