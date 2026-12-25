import Link from 'next/link';
import { ArrowLeft, Gamepad2 } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-6">
      <div className="arcade-card p-8 sm:p-10 space-y-4">
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-arcade-orange">
          Error 404
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-arcade-text">
          Room Not Found in This Dimension
        </h1>
        <p className="text-sm text-arcade-text-secondary">
          That page doesn&apos;t exist, or the link expired. Jump back into the arcade!
        </p>
        <div className="flex flex-col sm:flex-row gap-3 pt-2 justify-center">
          <Link href="/" className="arcade-btn-primary">
            <ArrowLeft className="w-4 h-4" />
            <span>Back Home</span>
          </Link>
          <Link href="/games" className="arcade-btn-secondary">
            <Gamepad2 className="w-4 h-4 text-arcade-purple" />
            <span>Browse Games</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
