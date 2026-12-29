import path from 'path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  FRONTEND_URL: z.string().default('http://localhost:3000'),
  DATABASE_URL: z.string().optional(),
  SESSION_SECRET: z
    .string()
    .min(16)
    .default('chaos-dev-session-secret-change-in-production-32'),
  REDIS_URL: z.string().optional(),
  TURN_URL: z.string().optional(),
  TURN_USERNAME: z.string().optional(),
  TURN_CREDENTIAL: z.string().optional(),
  CF_TURN_KEY_ID: z.string().optional(),
  CF_TURN_API_TOKEN: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid server environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const DEV_DEFAULT_SECRET = 'chaos-dev-session-secret-change-in-production-32';
if (
  parsed.data.NODE_ENV === 'production' &&
  (!process.env.SESSION_SECRET ||
    parsed.data.SESSION_SECRET.length < 32 ||
    parsed.data.SESSION_SECRET === DEV_DEFAULT_SECRET)
) {
  console.error(
    'FATAL: In production, SESSION_SECRET must be explicitly set to a unique secret of at least 32 characters.'
  );
  process.exit(1);
}

export const env = parsed.data;
