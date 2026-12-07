import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { PrismaClient } from '@prisma/client';
import {
  COMBAT_CONFIG,
  PLAYER_SPAWN_POS,
  getRequiredExp,
  type ClientToServerEvents,
  type LeaderboardEntry,
  type ServerToClientEvents,
} from '@fantasy-realms/shared';
import { CONFIG } from '../config';
import { verifyAuthToken } from '../auth/authService';
import { PlayerManager } from '../players/playerManager';
import { MonsterManager } from '../monsters/monsterManager';
import { processMonsterAttackOnPlayer, processPlayerAttack } from '../combat/combatService';
import { upgradePlayerWeapon } from '../progression/progressionService';
import { deleteInventoryItem, useInventoryItem } from '../inventory/inventoryService';
import { acceptQuest, claimQuestReward } from '../quests/questService';

export type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

export function createSocketServer(
  httpServer: HttpServer,
  prisma: PrismaClient,
  playerManager: PlayerManager,
  monsterManager: MonsterManager,
) {
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: {
      origin: CONFIG.clientOrigin === '*' ? true : CONFIG.clientOrigin,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingInterval: 10000,
    pingTimeout: 5000,
  });

  async function broadcastLeaderboard() {
    try {
      const topPlayers = await prisma.player.findMany({
        take: 10,
        orderBy: [{ level: 'desc' }, { exp: 'desc' }],
        include: { user: true, weapons: true },
      });
      const onlineIds = new Set(playerManager.getAll().map((p) => p.id));
      const entries: LeaderboardEntry[] = topPlayers.map((p) => ({
        playerId: p.id,
        username: p.user.username,
        level: p.level,
        weaponLevel: p.weapons[0]?.upgradeLevel ?? 0,
        online: onlineIds.has(p.id),
      }));
      io.emit('leaderboard:update', { entries });
    } catch (err) {
      console.error('Leaderboard broadcast error:', err);
    }
  }

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string' || !token) {
      return next(new Error('Authentication required.'));
    }
    try {
      const payload = verifyAuthToken(token);
      socket.data.user = payload;
      return next();
    } catch {
      return next(new Error('Invalid or expired authentication token.'));
    }
  });

  io.on('connection', async (socket: GameSocket) => {
    const user = socket.data.user as { userId: string; username: string };
    let activePlayer;

    try {
      activePlayer = await playerManager.loadPlayer(prisma, user.userId, socket.id);
    } catch (err) {
      socket.emit('error:toast', {
        message: err instanceof Error ? err.message : 'Failed to load character.',
      });
      socket.disconnect();
      return;
    }

    // Send initial world state to connecting client
    socket.emit('world:init', {
      self: playerManager.toFullState(activePlayer),
      players: playerManager
        .getAll()
        .filter((p) => p.id !== activePlayer.id)
        .map((p) => playerManager.toSnapshot(p)),
      monsters: monsterManager.getSnapshots(),
      serverTime: Date.now(),
      tickRate: CONFIG.serverTickRate,
    });

    // Notify other players
    socket.broadcast.emit('player:joined', playerManager.toSnapshot(activePlayer));
    io.emit('chat:message', {
      id: `sys-${Date.now()}-${Math.random()}`,
      sender: 'System',
      text: `${activePlayer.username} (Lv.${activePlayer.level}) entered Greenfield.`,
      timestamp: Date.now(),
      channel: 'system',
    });
    void broadcastLeaderboard();

    socket.on('player:move', (payload) => {
      const player = playerManager.getBySocketId(socket.id);
      if (!player) return;
      playerManager.validateAndApplyMove(
        player,
        payload.x,
        payload.y,
        payload.z,
        payload.rotationY,
        payload.animState,
        payload.seq,
      );
    });

    const handleCombatInput = async (
      isSkill: boolean,
      payload: { targetMonsterId?: string; facingRotationY: number },
    ) => {
      const player = playerManager.getBySocketId(socket.id);
      if (!player) return;

      player.rotationY = payload.facingRotationY;
      io.emit('combat:action', {
        playerId: player.id,
        action: isSkill ? 'skill' : 'attack',
        rotationY: payload.facingRotationY,
      });

      try {
        const result = await processPlayerAttack(
          prisma,
          player,
          monsterManager,
          payload.targetMonsterId,
          isSkill,
        );
        if (!result) return;

        io.emit('combat:damage', result.damageEvent);

        if (result.killed) {
          io.emit('monster:death', {
            monsterId: result.damageEvent.targetId,
            killerId: player.id,
          });
        }

        if (result.loot) {
          socket.emit('loot:received', result.loot);
          socket.emit('inventory:update', { inventory: player.inventory });
          socket.emit('player:stats', {
            exp: player.exp,
            requiredExp: getRequiredExp(player.level),
            currency: player.currency,
            level: player.level,
            hp: player.hp,
            maxHp: player.maxHp,
            attack: player.attack,
            defense: player.defense,
          });
        }

        if (result.questUpdated) {
          socket.emit('quest:update', { quests: player.quests });
        }

        for (const lvl of result.levelUps) {
          io.emit('player:levelup', lvl);
          void broadcastLeaderboard();
        }
      } catch (err) {
        socket.emit('error:toast', {
          message: err instanceof Error ? err.message : 'Combat action failed.',
        });
      }
    };

    socket.on('player:attack', (payload) => void handleCombatInput(false, payload));
    socket.on('player:skill', (payload) => void handleCombatInput(true, payload));

    socket.on('player:dodge', ({ rotationY }) => {
      const player = playerManager.getBySocketId(socket.id);
      if (!player || player.hp <= 0) return;
      const now = Date.now();
      if (now - player.lastDodgeAt < COMBAT_CONFIG.dodgeCooldownMs - 100) return;
      player.lastDodgeAt = now;
      io.emit('combat:action', { playerId: player.id, action: 'dodge', rotationY });
    });

    socket.on('player:respawn', async () => {
      const player = playerManager.getBySocketId(socket.id);
      if (!player) return;
      player.hp = player.maxHp;
      player.x = PLAYER_SPAWN_POS.x;
      player.y = PLAYER_SPAWN_POS.y;
      player.z = PLAYER_SPAWN_POS.z;
      player.animState = 'idle';
      await playerManager.persistPlayerState(prisma, player);
      io.emit('player:respawned', {
        playerId: player.id,
        hp: player.hp,
        maxHp: player.maxHp,
        x: player.x,
        y: player.y,
        z: player.z,
      });
    });

    socket.on('weapon:upgrade', async () => {
      const player = playerManager.getBySocketId(socket.id);
      if (!player) return;
      try {
        const res = await upgradePlayerWeapon(prisma, player);
        socket.emit('weapon:upgraded', res);
        socket.emit('inventory:update', { inventory: player.inventory });
        socket.emit('player:stats', {
          currency: player.currency,
          weapon: player.weapon,
        });
        void broadcastLeaderboard();
      } catch (err) {
        socket.emit('error:toast', {
          message: err instanceof Error ? err.message : 'Weapon upgrade failed.',
        });
      }
    });

    socket.on('inventory:use', async ({ itemId }) => {
      const player = playerManager.getBySocketId(socket.id);
      if (!player) return;
      try {
        await useInventoryItem(prisma, player, itemId);
        socket.emit('inventory:update', { inventory: player.inventory });
        socket.emit('player:stats', { hp: player.hp, maxHp: player.maxHp });
      } catch (err) {
        socket.emit('error:toast', {
          message: err instanceof Error ? err.message : 'Cannot use item.',
        });
      }
    });

    socket.on('inventory:delete', async ({ itemId, quantity }) => {
      const player = playerManager.getBySocketId(socket.id);
      if (!player) return;
      try {
        await deleteInventoryItem(prisma, player, itemId, quantity);
        socket.emit('inventory:update', { inventory: player.inventory });
      } catch (err) {
        socket.emit('error:toast', {
          message: err instanceof Error ? err.message : 'Cannot delete item.',
        });
      }
    });

    socket.on('quest:accept', async ({ questId }) => {
      const player = playerManager.getBySocketId(socket.id);
      if (!player) return;
      try {
        await acceptQuest(prisma, player, questId);
        socket.emit('quest:update', { quests: player.quests });
      } catch (err) {
        socket.emit('error:toast', {
          message: err instanceof Error ? err.message : 'Cannot accept quest.',
        });
      }
    });

    socket.on('quest:claim', async ({ questId }) => {
      const player = playerManager.getBySocketId(socket.id);
      if (!player) return;
      try {
        const res = await claimQuestReward(prisma, player, questId);
        socket.emit('quest:update', { quests: player.quests });
        socket.emit('player:stats', {
          exp: player.exp,
          requiredExp: getRequiredExp(player.level),
          currency: player.currency,
          level: player.level,
          hp: player.hp,
          maxHp: player.maxHp,
          attack: player.attack,
          defense: player.defense,
        });
        socket.emit('loot:received', {
          playerId: player.id,
          expGained: res.expGained,
          currencyGained: res.currencyGained,
          items: [],
        });
        for (const lvl of res.levelUps) {
          io.emit('player:levelup', lvl);
          void broadcastLeaderboard();
        }
      } catch (err) {
        socket.emit('error:toast', {
          message: err instanceof Error ? err.message : 'Cannot claim quest reward.',
        });
      }
    });

    socket.on('chat:send', ({ text }) => {
      const player = playerManager.getBySocketId(socket.id);
      if (!player) return;
      const clean = String(text ?? '').trim().slice(0, 180);
      if (!clean) return;
      io.emit('chat:message', {
        id: `msg-${Date.now()}-${Math.random()}`,
        sender: player.username,
        text: clean,
        timestamp: Date.now(),
        channel: 'global',
      });
    });

    socket.on('ping:measure', ({ clientSentAt }) => {
      socket.emit('pong:measure', { clientSentAt, serverTime: Date.now() });
    });

    socket.on('disconnect', async () => {
      const removed = await playerManager.removeBySocketId(prisma, socket.id);
      if (removed) {
        socket.broadcast.emit('player:left', { playerId: removed.id });
        io.emit('chat:message', {
          id: `sys-${Date.now()}-${Math.random()}`,
          sender: 'System',
          text: `${removed.username} left the realm.`,
          timestamp: Date.now(),
          channel: 'system',
        });
        void broadcastLeaderboard();
      }
    });
  });

  // Snapshot broadcast loop
  const snapshotIntervalMs = Math.round(1000 / CONFIG.serverTickRate);
  const snapshotTimer = setInterval(() => {
    const players = playerManager.getAll();
    if (players.length === 0) return;

    io.emit('world:snapshot', {
      players: players.map((p) => playerManager.toSnapshot(p)),
      monsters: monsterManager.getSnapshots(),
      serverTime: Date.now(),
    });
  }, snapshotIntervalMs);

  // Monster AI loop
  const aiIntervalMs = Math.round(1000 / CONFIG.aiTickRate);
  const aiTimer = setInterval(() => {
    const players = playerManager.getAll();
    const { respawned, attacks } = monsterManager.updateAI(aiIntervalMs, players);

    for (const m of respawned) {
      io.emit('monster:respawn', m);
    }

    for (const atk of attacks) {
      const dmg = processMonsterAttackOnPlayer(atk.monster, atk.targetPlayer);
      if (dmg) {
        io.emit('combat:damage', dmg);
        if (atk.targetPlayer.hp <= 0) {
          atk.targetPlayer.dirtyPosition = true;
        }
      }
    }
  }, aiIntervalMs);

  // Periodic position/HP persistence
  const persistTimer = setInterval(() => {
    for (const p of playerManager.getAll()) {
      if (p.dirtyPosition) {
        void playerManager.persistPlayerState(prisma, p).catch(() => {});
      }
    }
  }, 10000);

  return {
    io,
    cleanup: () => {
      clearInterval(snapshotTimer);
      clearInterval(aiTimer);
      clearInterval(persistTimer);
    },
  };
}
