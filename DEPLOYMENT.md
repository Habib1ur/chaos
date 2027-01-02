# Deployment Guide

## 1. Failover Backup Server (`apps/server` → Render)
- **Build Command**:
  ```bash
  pnpm install --frozen-lockfile && pnpm db:generate && pnpm --filter @chaos/shared build && pnpm --filter @chaos/server build
  ```
- **Start Command**:
  ```bash
  pnpm --filter @chaos/server start
  ```
- **Required Env Vars**:
  - `NODE_ENV=production`
  - `SESSION_SECRET` (32+ random chars; server exits on startup if unset/default in production)
  - `FRONTEND_URL` (comma-separated allowed web origins, e.g. `https://chaos.habib.ninja`)
  - `DATABASE_URL` (Supabase PostgreSQL connection string)
  - `GOOGLE_CLIENT_ID` (comma-separated Web + Android OAuth client IDs)
  - `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` (for `POST /api/auth/supabase`)
  - Optional: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (Web Push), `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`

## 2. Primary Backend (`apps/cf-worker` → Cloudflare Workers)
```bash
cd apps/cf-worker
npx wrangler login
npx wrangler secret put SESSION_SECRET            # EXACT same value as Render
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put CF_CALLS_APP_ID
npx wrangler secret put CF_CALLS_APP_SECRET
pnpm deploy
```

## 3. Web Frontend (`apps/web` → Vercel)
- **Root Directory**: `apps/web`
- **Env Vars**:
  - `NEXT_PUBLIC_APP_URL` (`https://chaos.habib.ninja`)
  - `NEXT_PUBLIC_API_URL` (`https://chaos-xagx.onrender.com`)
  - `NEXT_PUBLIC_CF_WORKER_URL` (`https://chaos-cf-worker.<subdomain>.workers.dev`)
  - `NEXT_PUBLIC_GOOGLE_CLIENT_ID`

## 4. Mobile App (`apps/mobile` → Expo EAS)
- **Android Build / Submit**:
  ```bash
  cd apps/mobile
  npx eas-cli build --platform android --profile production
  ```
- **OTA Update (JS/UI changes)**:
  ```bash
  npx eas-cli update --channel production --environment production --platform android --message "release notes"
  ```
- **Security recommendation**: Migrate `apps/mobile/google-services.json` out of git into an EAS File Secret (`GOOGLE_SERVICES_JSON`) and reference `process.env.GOOGLE_SERVICES_JSON` in `app.config.js`.

## 5. Supabase Keep-Alive
`.github/workflows/supabase-keepalive.yml` pings Cloudflare Worker `/health/db` every 3 days and automatically falls back to Render `/health/db` if Cloudflare Worker is unavailable.
