# CHAOS Architecture

## System Overview

CHAOS runs a **4-app monorepo** sharing types, schemas, and game catalog via `@chaos/shared`:

```text
apps/web (Next.js App Router, Vercel)  ──┐
                                         ├──▶ backendResolver.ts (health probe + auto-failover)
apps/mobile (Expo / RN, EAS)           ──┘       │
                                                 ├──▶ Primary: apps/server (Express + Socket.IO, Render)
                                                 │       └── PostgreSQL (Supabase) via Prisma
                                                 │       └── Web Push (VAPID) + Expo Push + TURN P2P Voice
                                                 │
                                                 └──▶ Failover: apps/cf-worker (Cloudflare Workers + DO)
                                                         ├── RoomDurableObject (17 game engines / 24 games, WS rooms)
                                                         ├── SocialDurableObject (auth, friends, invites, Expo push, public rooms, SFU quota)
                                                         ├── Supabase REST sync (shared Users/Profiles/Friends)
                                                         └── Auth-gated Cloudflare Realtime SFU voice proxy (/api/sfu/sessions/*)
```

## Key Architectural Details

- **Shared Game Engines (`apps/server/src/games/*`)**: 17 server-authoritative engine classes powering all 24 catalog games, imported directly by both `apps/server` and `apps/cf-worker/src/gameFactory.ts`.
- **AI Bots (`apps/server/src/games/botRunner.ts`)**: Fill empty seats in lobby games (including King's Game, UNO, Ludo, Chess, Tic Tac Toe, Connect 4, Dots & Boxes, Truth or Dare, and Doodl turn-skipping).
- **Automatic Backend Failover (`backendResolver.ts` + `cfSocketAdapter.ts`)**: Clients probe Render `/health` on load; if unavailable or suspended, they seamlessly switch to the Cloudflare Worker WebSocket endpoint (`wss://<worker>/ws?room=CODE`). On mobile, `getChaosSocket()` returns a stable listener-migrating proxy so active screens stay connected across failovers.
- **Unified Auth Tokens**: HMAC-SHA256 signed `base64url(json).base64url(sig)` tokens with `iat`/`exp` claims and unified `{ type: 'user' | 'guest' | 'room', userId, isGuest }` payloads work identically across Render and Cloudflare Worker when `SESSION_SECRET` matches.
- **Voice Chat**: Supports P2P WebRTC signaling (`voice:offer`/`answer`/`ice-candidate`) with optional TURN on `apps/server`, and auth-gated Cloudflare Realtime Serverless SFU voice with monthly free-tier safety caps on `apps/cf-worker`.
- **Social & Notifications**: Friend requests, online presence (Socket.IO on Render), room invites, Web Push (VAPID on Render), and Expo Push (Render + CF Worker).
- **Branding**: **Midnight Arcade** dark theme (`#101014` background, `#19191F` surface, `#FF6548` orange, `#9B72FF` purple, `#C5F36A` lime).
