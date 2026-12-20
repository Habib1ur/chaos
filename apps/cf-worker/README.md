# CHAOS Cloudflare Workers Backup Backend

Free-tier SQLite-backed **Durable Objects** fallback backend for CHAOS.
Reuses all **9 game engines** directly from `apps/server/src/games/*` so Render (`apps/server`) remains untouched and both backends run identical game logic.

## Deploy (3 steps)

```bash
cd apps/cf-worker

# 1. Sign in to Cloudflare (one time)
npx wrangler login

# 2. Set the EXACT same SESSION_SECRET used on Render
#    (so existing user login tokens work seamlessly on both Render & Cloudflare!)
npx wrangler secret put SESSION_SECRET

# 3. Deploy to Cloudflare Workers (Free Tier)
pnpm deploy
```

After deploying, Wrangler prints your Worker URL:
`https://chaos-cf-worker.<your-subdomain>.workers.dev`

## Wire Automatic Failover (Render → Cloudflare → Render next month)

- **Website (Vercel)**: Add environment variable:
  ```env
  NEXT_PUBLIC_CF_WORKER_URL=https://chaos-cf-worker.<your-subdomain>.workers.dev
  ```
  and redeploy Vercel.

- **Mobile App (`versionCode 7` — NO Play Store rebuild needed!)**: Add `EXPO_PUBLIC_CF_WORKER_URL` to your EAS production env (or `apps/mobile/eas.json`) and run:
  ```bash
  cd apps/mobile
  npx eas-cli update --channel production --environment production --platform android --message "feat: add Cloudflare Workers automatic failover"
  ```

## How Failover Works
1. On app start / page load, clients check `https://chaos-xagx.onrender.com/health`.
2. If Render responds with valid JSON `{"ok": true}` → uses **Render (`socket.io`)**.
3. If Render is suspended / out of monthly hours (503, suspended HTML page, or unreachable) → automatically switches to **Cloudflare Workers (`wss://.../ws`)**.
4. Next month when Render's 750 free hours reset and `/health` returns `{"ok": true}` again → clients automatically return to **Render**.
