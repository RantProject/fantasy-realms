import http from 'http';
import express from 'express';
import cors from 'cors';
import os from 'os';
import { CONFIG } from './config';
import { prisma } from './database/prisma';
import { seedDatabase } from './database/seed';
import { createAuthRouter } from './auth/authRoutes';
import { PlayerManager } from './players/playerManager';
import { MonsterManager } from './monsters/monsterManager';
import { createSocketServer } from './networking/socketServer';

function getLocalIPv4(): string | null {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] ?? []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

async function bootstrap() {
  await prisma.$connect();
  await seedDatabase(prisma);

  const app = express();
  app.use(
    cors({
      origin: CONFIG.clientOrigin === '*' ? true : CONFIG.clientOrigin,
      credentials: true,
    }),
  );
  app.use(express.json());

  app.get('/', (req, res) => {
    const host = req.hostname || 'localhost';
    res.redirect(`http://${host}:3000`);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', time: Date.now() });
  });

  app.use('/api/auth', createAuthRouter(prisma));

  const playerManager = new PlayerManager();
  const monsterManager = new MonsterManager();

  app.get('/api/leaderboard', async (_req, res) => {
    try {
      const top = await prisma.player.findMany({
        take: 15,
        orderBy: [{ level: 'desc' }, { exp: 'desc' }],
        include: { user: true, weapons: true },
      });
      const onlineIds = new Set(playerManager.getAll().map((p) => p.id));
      res.json({
        entries: top.map((p) => ({
          playerId: p.id,
          username: p.user.username,
          level: p.level,
          weaponLevel: p.weapons[0]?.upgradeLevel ?? 0,
          online: onlineIds.has(p.id),
        })),
      });
    } catch {
      res.status(500).json({ error: 'Failed to load leaderboard.' });
    }
  });

  const httpServer = http.createServer(app);
  const { cleanup } = createSocketServer(httpServer, prisma, playerManager, monsterManager);

  httpServer.listen(CONFIG.port, CONFIG.host, () => {
    const lanIp = getLocalIPv4();
    console.log(`Fantasy Realms Online Server running on:`);
    console.log(`  Local: http://localhost:${CONFIG.port}`);
    if (lanIp) {
      console.log(`  LAN:   http://${lanIp}:${CONFIG.port}`);
    }
  });

  const shutdown = async () => {
    cleanup();
    for (const p of playerManager.getAll()) {
      await playerManager.persistPlayerState(prisma, p).catch(() => {});
    }
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
