import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Google Sign-In',
};

export default function MobileGoogleAuthLayout({ children }: { children: React.ReactNode }) {
  return children;
}
