# Development Status

## Current State
CHAOS is a live, full-stack **Midnight Arcade** multiplayer platform featuring:
- **4 apps**: `apps/web` (Next.js PWA), `apps/mobile` (Expo/Android), `apps/server` (Express + Socket.IO), `apps/cf-worker` (Cloudflare Workers + Durable Objects failover).
- **24 playable real-time games** across 17 server-authoritative engines + AI bots.
- **Voice chat**: WebRTC P2P signaling + auth-gated Cloudflare Realtime Serverless SFU with monthly safety caps.
- **Social features**: Guest & registered accounts, Google/Supabase OAuth, friends list, real-time room invites, Web Push (VAPID) + Expo Push notifications.

## Recent Hardening (Waves 1–5)
- **Wave 1 (Security & Auth Parity)**: Locked down Cloudflare `RoomDurableObject` (no leaked `sessionToken`, hashed passwords, overwrite guard, proper kick teardown, host checks), auth-gated & allowlisted `/api/sfu/sessions/*`, unified Render↔CF tokens with `exp` claims, added `POST /api/auth/supabase` to Render, failed closed on missing prod `SESSION_SECRET` / `GOOGLE_CLIENT_ID`, stopped account resurrection & `passwordHash` wipe, added PostgREST sanitization, friend-only invites, `timingSafeEqual` length checks, socket null/callback guards, and HTTP/socket rate limits.
- **Wave 2 (Game Engines & Schemas)**: Added `memorySettings` & `chessTimeControlSec` to Zod schemas, fixed King's Game bot deadlock & added Doodl bot handling, ported Doodl chat-guessing/anti-spoiler to CF Worker, capped stroke points & fixed `drawerIndex`, fixed Imposter secret-word leak, UNO 7-0 vulnerability order, Chess clock timeouts, Checkers multi-jumps, host-only control checks, `MemoryMatchEngine.cleanup()`, and abandoned room cleanup.
- **Wave 3 (Web UI/UX & A11y)**: Wired Sound Effects, Compact Cards, and Custom Prompt Deck import; removed unprompted mic/notification prompts; added `not-found.tsx`, `next/font/google`, `MotionConfig reducedMotion="user"`, dynamic `GAME_CATALOG.length` counts, SSR hydration fixes, timeout guards on room create/join, z-index layering, modal Escape/backdrop/ARIA, lobby game filter, and `/how-to-play` FAQ.
- **Wave 4 (Mobile UX, Parity & Store Prep)**: Added failover-safe socket listener proxy and `CfWebSocketAdapter` ack timeouts/reconnect, fixed Doodl 16:10 touch mapping & drawer scrolling, added lobby parity (Chess clock, Memory grid/theme, Who Said That msg count, submissions toggle, 15s timer), keyboard avoidance on form screens, focus-aware polling + error banners, audio deduplication, SafeArea offsets, `BackHandler` fix, kick/transfer confirmations, and cleaned up `app.json`/`eas.json` for Play Store readiness.
- **Wave 5 (DevOps, Headers & Docs)**: Added `next.config.ts` security headers & `/sw.js` caching, same-origin SW check, CF fallback in `supabase-keepalive.yml`, `turbo.json` env keys, aligned `@types/express@^4.17.21` and `@prisma/client@^6.19.3`, untracked `tsconfig.tsbuildinfo`, updated `.env.example` and all docs.

## Remaining Follow-Ups
- Move `apps/mobile/google-services.json` to an EAS File Secret.
- Plan major-version upgrades separately for `zod` v4, `prisma` v7, and `vitest` v4 / `tinypool` advisories.
- Add real ESLint/Biome linting and expand automated tests to cover `apps/web`, `apps/mobile`, `apps/cf-worker`, and remaining board games.
