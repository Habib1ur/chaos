# Privacy & Security Practices

- **Authentication & Sessions**: Passwords are salted and hashed with `scrypt`. Session tokens are HMAC-SHA256 signed with `iat`/`exp` claims (30-day default). Production fails closed if `SESSION_SECRET` is missing, weak, or matches the development default.
- **OAuth**: Supports Google Sign-In (`GOOGLE_CLIENT_ID` audience + issuer verification, fails closed if unconfigured) and Supabase Auth verification (`POST /api/auth/supabase`).
- **Room Isolation & Privacy**:
  - Secret roles, words, and card hands (Imposter, King's Game, Doodl, UNO) are sent privately to the intended player only.
  - Anonymous game submissions strip author identities from public broadcasts.
  - Room passwords are salted/hashed before verification; session tokens are never placed in public `PlayerInfo` objects.
  - Only accepted friends can receive direct room invites; `/api/friends/search` does not match or expose email addresses.
- **Voice Chat**: WebRTC P2P media is encrypted in transit; Cloudflare Realtime SFU API calls are proxied through auth-gated, rate-limited endpoints on `apps/cf-worker` so `CF_CALLS_APP_SECRET` never leaves the server.
- **Push Notifications & Storage**: Web Push (VAPID) and Expo Push tokens are stored per-user solely to deliver friend requests and room invites. Primary persistence uses Supabase PostgreSQL (with local `.data/` JSON fallback on Render dev and SQLite Durable Objects on Cloudflare Workers).
- **Safety & Moderation**: Text sanitization, rate limiting (HTTP + Socket/DO), player kick/lock controls, skip/pass options, and in-room reporting.
- **Data Deletion**: Users can permanently delete their account and associated data via `DELETE /api/auth/account` (also accessible directly from the mobile Profile screen and documented at `/privacy`).
