import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Custom Prompt Decks',
};

export default function DecksLayout({ children }: { children: React.ReactNode }) {
  return children;
}
