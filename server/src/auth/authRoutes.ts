import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { enterWorldWithName, verifyAuthToken } from './authService';

export function createAuthRouter(prisma: PrismaClient): Router {
  const router = Router();

  router.post('/enter', async (req, res) => {
    try {
      const { username, appearance } = req.body ?? {};
      if (typeof username !== 'string') {
        res.status(400).json({ error: 'Hero name is required.' });
        return;
      }
      const result = await enterWorldWithName(prisma, username, appearance);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to enter world.';
      res.status(400).json({ error: message });
    }
  });

  router.get('/me', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader?.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Missing token.' });
        return;
      }
      const payload = verifyAuthToken(authHeader.slice(7));
      const user = await prisma.user.findUnique({
        where: { id: payload.userId },
        include: { player: true },
      });
      if (!user || !user.player) {
        res.status(404).json({ error: 'Player not found.' });
        return;
      }
      res.json({ user: { id: user.id, username: user.username }, playerId: user.player.id });
    } catch {
      res.status(401).json({ error: 'Invalid or expired token.' });
    }
  });

  return router;
}
