import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config();

export const CONFIG = {
  port: Number(process.env.PORT ?? 3001),
  host: process.env.HOST ?? '0.0.0.0',
  clientOrigin: process.env.CLIENT_ORIGIN ?? '*',
  jwtSecret: process.env.JWT_SECRET ?? 'fantasy-realms-local-dev-secret-2026',
  serverTickRate: Math.max(5, Math.min(60, Number(process.env.SERVER_TICK_RATE ?? 20))),
  aiTickRate: Math.max(1, Math.min(20, Number(process.env.AI_TICK_RATE ?? 5))),
  expMultiplier: Math.max(0.1, Number(process.env.EXP_MULTIPLIER ?? 1.0)),
};
