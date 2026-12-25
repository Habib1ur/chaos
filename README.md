# CHAOS — Multiplayer Social Gaming Platform

> **Friends. Secrets. Zero Chill.**

CHAOS is a Midnight Arcade multiplayer party gaming platform where friends create private or public rooms, share an invite link or QR code, hop on live voice chat, and play **24 real-time games** across web and Android—including **Imposter**, **Classic Truth or Dare**, **King's Truth or Dare**, **Who Said That?**, **Ludo**, **UNO**, **Doodl**, **Chess**, **Checkers**, **Battleship**, **Connect 4**, **Dots & Boxes**, **Tic Tac Toe**, **Rock Paper Scissors**, **Memory Match**, **Hangman**, **Most Likely To**, **Never Have I Ever**, **Would You Rather**, **Hot Takes**, **Two Truths & A Lie**, **Quick Quiz**, **Random Wheel**, and **Custom Polls**.

## Monorepo Layout

- **`apps/web`** — Next.js (App Router), React, TypeScript, Tailwind CSS, Framer Motion, Lucide React, Zustand, TanStack Query, Socket.IO Client + CF WebSocket adapter, PWA / Service Worker
- **`apps/mobile`** — Expo / React Native app with Expo Router, `react-native-webrtc` (Cloudflare SFU voice), Expo Push Notifications, Supabase OAuth, EAS Build/Updates
- **`apps/server`** — Primary Node.js, Express 4, Socket.IO, TypeScript, Zod, Helmet, Prisma, Web Push + Expo Push backend (Render)
- **`apps/cf-worker`** — Free-tier Cloudflare Workers + SQLite Durable Objects failover backend reusing all 17 game engines, plus Cloudflare Realtime SFU voice proxy & Supabase REST sync
- **`packages/shared`** — Shared TypeScript types, Socket.IO event contracts, Zod schemas, 24-game catalog, Memory Match themes, Imposter word packs
- **`prisma/`** — PostgreSQL (Supabase) schema & seed

## Local Setup

1. **Install dependencies**:
   ```bash
   pnpm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env` at the root (and optionally `apps/web/.env.local` for frontend overrides).
3. **Generate Prisma Client**:
   ```bash
   pnpm db:generate
   ```
   *(If `DATABASE_URL` is configured, run `pnpm db:push` and `pnpm db:seed`.)*
4. **Start dev servers**:
   ```bash
   pnpm dev
   ```
   - Web: `http://localhost:3000`
   - Real-time Server: `http://localhost:4000`
5. **Verify**:
   ```bash
   pnpm typecheck
   pnpm test
   pnpm build
   ```
