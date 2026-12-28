import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Profile & Friends',
};

export default function ProfileLayout({ children }: { children: React.ReactNode }) {
  return children;
}
