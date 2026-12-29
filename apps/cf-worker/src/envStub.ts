/**
 * Lightweight stub aliased in place of apps/server/src/config/env.ts when
 * bundling shared game engines inside Cloudflare Workers (no dotenv/process.exit).
 */
export const env = {
  PORT: 4000,
  NODE_ENV: 'production' as const,
  FRONTEND_URL: 'https://chaos.habib.ninja',
  SESSION_SECRET: '',
  DATABASE_URL: undefined as string | undefined,
  REDIS_URL: undefined as string | undefined,
  TURN_URL: undefined as string | undefined,
  TURN_USERNAME: undefined as string | undefined,
  TURN_CREDENTIAL: undefined as string | undefined,
  CF_TURN_KEY_ID: undefined as string | undefined,
  CF_TURN_API_TOKEN: undefined as string | undefined,
  GOOGLE_CLIENT_ID: undefined as string | undefined,
  VAPID_PUBLIC_KEY: undefined as string | undefined,
  VAPID_PRIVATE_KEY: undefined as string | undefined,
};
