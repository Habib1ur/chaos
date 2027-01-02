import http from 'node:http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { Server } from 'socket.io';
import { GAME_CATALOG, type ClientToServerEvents, type ServerToClientEvents } from '@chaos/shared';
import { env } from './config/env';
import { prisma } from './db/prisma';
import { authRouter } from './auth/authRouter';
import { friendsRouter, setFriendsSocketServer } from './auth/friendsRouter';
import { initSocialStoreFromDb } from './auth/socialStore';
import { RoomManager } from './rooms/roomManager';
import { registerSocketHandlers } from './sockets/socketHandler';

export function createChaosServer() {
  const app = express();
  app.set('trust proxy', 1);
  const server = http.createServer(app);

  const allowedOrigins = env.FRONTEND_URL.split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const corsOrigin = (
    origin: string | undefined,
    callback: (err: Error | null, allow?: boolean) => void
  ) => {
    // Allow native mobile clients (no Origin header) and configured web origins
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }
    if (
      env.NODE_ENV !== 'production' &&
      /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?$/.test(
        origin
      )
    ) {
      callback(null, true);
      return;
    }
    callback(null, false);
  };

  app.use(helmet());
  app.use(
    cors({
      origin: corsOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '256kb' }));

  const roomManager = new RoomManager();

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'chaos-server',
      apiVersion: 2,
      supabaseAuth: Boolean(env.SUPABASE_URL?.trim() && env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/health/db', async (_req, res) => {
    if (!prisma) {
      res.json({ ok: true, db: 'disabled' });
      return;
    }
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ ok: true, db: 'connected', timestamp: new Date().toISOString() });
    } catch {
      res.status(503).json({ ok: false, db: 'unavailable' });
    }
  });

  app.get('/api/games', (_req, res) => {
    res.json({ ok: true, games: GAME_CATALOG });
  });

  app.get('/api/rooms/public', (_req, res) => {
    res.json({ ok: true, rooms: roomManager.listPublicRooms() });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/friends', friendsRouter);

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
    cors: {
      origin: corsOrigin,
      credentials: true,
    },
    pingTimeout: 20_000,
    pingInterval: 25_000,
  });

  setFriendsSocketServer(io);
  registerSocketHandlers(io, roomManager);

  return { app, server, io, roomManager };
}

if (require.main === module) {
  void (async () => {
    await initSocialStoreFromDb();
    const { server, io, roomManager } = createChaosServer();
    const purged = await roomManager.purgeStaleDbRooms();
    if (purged > 0) {
      console.log(`[CHAOS Server] Purged ${purged} stale room(s) from database.`);
    }
    server.listen(env.PORT, () => {
      console.log(`[CHAOS Server] Listening on http://localhost:${env.PORT}`);
    });

    const shutdown = () => {
      roomManager.destroy();
      io.close();
      server.close(() => {
        void prisma?.$disconnect().finally(() => process.exit(0));
      });
    };
    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  })();
}
