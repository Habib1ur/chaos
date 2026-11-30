import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono, Space_Grotesk } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/layout/Providers';
import { MobileBottomNav, Navbar } from '@/components/layout/Navbar';
import { ToastContainer } from '@/components/shared/Toast';

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-space-grotesk',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '700', '800'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#101014',
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://chaos.habib.ninja'),
  title: {
    default: 'CHAOS — Friends. Secrets. Zero Chill.',
    template: '%s | CHAOS',
  },
  description:
    'Midnight Arcade multiplayer party gaming platform. Create a private room, invite friends, and play Imposter, King’s Truth or Dare, Who Said That?, and 9 more party games with live voice chat.',
  openGraph: {
    type: 'website',
    siteName: 'CHAOS',
    title: 'CHAOS — Friends. Secrets. Zero Chill.',
    description:
      'Create a private room, drop the code in group chat, and play 12 real-time party games with live voice chat—zero downloads, zero sign-ups.',
    url: '/',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'CHAOS — Friends. Secrets. Zero Chill.',
    description:
      'Create a private room, drop the code in group chat, and play 12 real-time party games with live voice chat.',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${spaceGrotesk.variable} ${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen flex flex-col font-sans bg-arcade-bg text-arcade-text pb-20 md:pb-0">
        <Providers>
          <Navbar />
          <main className="flex-1 min-w-0 w-full">{children}</main>
          <MobileBottomNav />
          <ToastContainer />
        </Providers>
      </body>
    </html>
  );
}
