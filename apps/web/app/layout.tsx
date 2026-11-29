import type { Metadata } from 'next';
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

export const metadata: Metadata = {
  title: 'CHAOS — Friends. Secrets. Zero Chill.',
  description:
    'Midnight Arcade multiplayer party gaming platform. Create a private room, invite friends, and play King’s Truth or Dare, Who Said That?, and 9 more party games.',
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
