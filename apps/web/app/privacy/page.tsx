import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy Policy & Account Deletion | CHAOS',
  description: 'Privacy Policy, Data Safety, and Account Deletion details for CHAOS web and mobile apps.',
};

export default function PrivacyPolicyPage() {
  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-16 space-y-8 text-arcade-text">
      <header className="space-y-2">
        <span className="font-mono text-xs font-bold uppercase tracking-wider text-arcade-orange">
          Legal &amp; Player Safety
        </span>
        <h1 className="text-3xl sm:text-4xl font-display font-extrabold">
          CHAOS Privacy Policy
        </h1>
        <p className="text-sm text-arcade-text-secondary">
          Effective Date: December 7, 2026 • Applies to CHAOS Web (chaos.habib.ninja) and CHAOS Android App (ninja.habib.chaos)
        </p>
      </header>

      <section className="arcade-card p-6 space-y-3">
        <h2 className="text-xl font-display font-bold">1. Information We Collect</h2>
        <ul className="list-disc pl-5 space-y-2 text-sm text-arcade-text-secondary">
          <li>
            <strong>Guest Players:</strong> Temporary chosen nickname, avatar selection, and an ephemeral room reconnection token. No email address is required to play as a guest.
          </li>
          <li>
            <strong>Registered Accounts:</strong> Email address, username, display name, salted &amp; hashed password (or Google Sign-In email verification), friend connections, and match score statistics.
          </li>
          <li>
            <strong>Gameplay &amp; Room Content:</strong> Temporary in-room prompts, drawings, votes, and chat messages transmitted in real time over encrypted HTTPS/WSS connections for active multiplayer sessions.
          </li>
        </ul>
      </section>

      <section className="arcade-card p-6 space-y-3">
        <h2 className="text-xl font-display font-bold">2. How We Use Information</h2>
        <p className="text-sm text-arcade-text-secondary leading-relaxed">
          We use collected data strictly to operate live multiplayer rooms, authenticate your profile, maintain friend lists and room invites, and enforce automated safety filters against harassment or abuse. We do <strong>not</strong> sell personal data to third parties or display third-party behavioral ad trackers.
        </p>
      </section>

      <section className="arcade-card p-6 space-y-3">
        <h2 className="text-xl font-display font-bold">3. Data Security &amp; Retention</h2>
        <p className="text-sm text-arcade-text-secondary leading-relaxed">
          All traffic between the CHAOS mobile/web client and our servers is encrypted in transit via TLS (HTTPS/WSS). Passwords are never stored in plain text and are hashed with cryptographic salts. Ephemeral room state (chat, drawings, prompts) is cleared automatically when a room closes.
        </p>
      </section>

      <section id="account-deletion" className="arcade-card p-6 space-y-3 border border-arcade-orange/40">
        <h2 className="text-xl font-display font-bold text-arcade-orange">
          4. Account &amp; Data Deletion
        </h2>
        <p className="text-sm text-arcade-text-secondary leading-relaxed">
          You can permanently delete your CHAOS account and all associated personal data (email, username, profile stats, and friend connections) at any time:
        </p>
        <ol className="list-decimal pl-5 space-y-2 text-sm text-arcade-text-secondary">
          <li>
            <strong>Instant In-App Deletion (Android):</strong> Open the CHAOS app → go to the <strong>Profile</strong> tab → tap <strong>Delete Account Permanently</strong> and confirm.
          </li>
          <li>
            <strong>Web / Email Deletion Request:</strong> Email{' '}
            <a
              href="mailto:support@chaos.habib.ninja?subject=CHAOS%20Account%20Deletion%20Request"
              className="text-arcade-orange underline"
            >
              support@chaos.habib.ninja
            </a>{' '}
            from your registered email address with the subject &ldquo;CHAOS Account Deletion Request&rdquo; and your account record will be erased within 7 days.
          </li>
        </ol>
      </section>

      <section className="arcade-card p-6 space-y-2">
        <h2 className="text-xl font-display font-bold">5. Contact</h2>
        <p className="text-sm text-arcade-text-secondary">
          Questions about privacy or safety? Contact us at{' '}
          <a href="mailto:support@chaos.habib.ninja" className="text-arcade-orange underline">
            support@chaos.habib.ninja
          </a>
          .
        </p>
      </section>
    </main>
  );
}
