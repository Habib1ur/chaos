import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from '@/components/layout/Providers';
import { MobileBottomNav, Navbar } from '@/components/layout/Navbar';
import { ToastContainer } from '@/components/shared/Toast';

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
      className="dark"
      style={
        {
          '--font-space-grotesk': "'Space Grotesk', system-ui, sans-serif",
          '--font-inter': "'Inter', system-ui, sans-serif",
          '--font-jetbrains-mono': "'JetBrains Mono', monospace",
        } as React.CSSProperties
      }
      suppressHydrationWarning
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700;800&family=Space+Grotesk:wght@500;600;700&display=swap"
        />
      </head>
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
