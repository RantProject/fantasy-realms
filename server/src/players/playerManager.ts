import { PrismaClient } from '@prisma/client';
import {
  BASE_PLAYER_STATS,
  COMBAT_CONFIG,
  ITEM_CATALOG,
  QUEST_DEFINITIONS,
  WORLD_BOUNDS,
  getRequiredExp,
  type AnimationState,
  type FullPlayerState,
  type InventoryItemDTO,
  type PlayerSnapshot,
  type QuestProgressDTO,
  type WeaponState,
} from '@fantasy-realms/shared';

export interface ActivePlayer {
  id: string;
  userId: string;
  username: string;
  socketId: string;
  level: number;
  exp: number;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  moveSpeed: number;
  currency: number;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  animState: AnimationState;
  appearance: {
    presetId?: 'knight' | 'ranger' | 'mage' | 'rogue' | 'paladin';
    hairColor: string;
    tunicColor: string;
    skinColor: string;
  };
  weapon: WeaponState;
  inventory: InventoryItemDTO[];
  quests: QuestProgressDTO[];
  lastAttackAt: number;
  lastSkillAt: number;
  lastDodgeAt: number;
  lastDamagedAt: number;
  lastMoveAt: number;
  lastProcessedSeq: number;
  dirtyPosition: boolean;
}

export class PlayerManager {
  private players = new Map<string, ActivePlayer>();
  private socketToPlayer = new Map<string, string>();

  getAll(): ActivePlayer[] {
    return Array.from(this.players.values());
  }

  getById(playerId: string): ActivePlayer | undefined {
    return this.players.get(playerId);
  }

  getBySocketId(socketId: string): ActivePlayer | undefined {
    const id = this.socketToPlayer.get(socketId);
    return id ? this.players.get(id) : undefined;
  }

  async loadPlayer(prisma: PrismaClient, userId: string, socketId: string): Promise<ActivePlayer> {
    const dbPlayer = await prisma.player.findUnique({
      where: { userId },
      include: {
        user: true,
        weapons: true,
        inventory: { include: { item: true } },
        quests: { include: { quest: true } },
      },
    });

    if (!dbPlayer) {
      throw new Error('Player profile not found.');
    }

    // If player was already connected on another socket, replace socket mapping
    const existing = this.players.get(dbPlayer.id);
    if (existing) {
      this.socketToPlayer.delete(existing.socketId);
    }

    const dbWeapon = dbPlayer.weapons[0] ?? {
      id: 'default',
      weaponType: 'Basic Sword',
      upgradeLevel: 0,
      attackBonus: 18,
    };

    const inventory: InventoryItemDTO[] = dbPlayer.inventory.map((inv) => {
      const cat = ITEM_CATALOG[inv.itemId];
      return {
        id: inv.id,
        itemId: inv.itemId,
        name: inv.item.name,
        description: inv.item.description,
        itemType: inv.item.itemType as InventoryItemDTO['itemType'],
        rarity: inv.item.rarity as InventoryItemDTO['rarity'],
        baseValue: inv.item.baseValue,
        icon: cat?.icon ?? '📦',
        quantity: inv.quantity,
        healAmount: cat?.healAmount,
      };
    });

    const questMap = new Map(dbPlayer.quests.map((q) => [q.questId, q]));
    const quests: QuestProgressDTO[] = QUEST_DEFINITIONS.map((qDef) => {
      const pq = questMap.get(qDef.id);
      return {
        questId: qDef.id,
        name: qDef.name,
        description: qDef.description,
        requiredLevel: qDef.requiredLevel,
        targetMonsterType: qDef.targetMonsterType,
        targetCount: qDef.targetCount,
        progress: pq?.progress ?? 0,
        completed: pq?.completed ?? false,
        claimed: pq?.claimed ?? false,
        rewardExp: qDef.rewardExp,
        rewardCurrency: qDef.rewardCurrency,
      };
    });

    const hp = dbPlayer.hp > 0 ? Math.min(dbPlayer.hp, dbPlayer.maxHp) : dbPlayer.maxHp;

    const active: ActivePlayer = {
      id: dbPlayer.id,
      userId: dbPlayer.userId,
      username: dbPlayer.user.username,
      socketId,
      level: dbPlayer.level,
      exp: dbPlayer.exp,
      hp,
      maxHp: dbPlayer.maxHp,
      attack: dbPlayer.attack,
      defense: dbPlayer.defense,
      moveSpeed: BASE_PLAYER_STATS.moveSpeed,
      currency: dbPlayer.currency,
      x: dbPlayer.positionX,
      y: dbPlayer.positionY,
      z: dbPlayer.positionZ,
      rotationY: 0,
      animState: 'idle',
      appearance: {
        presetId: (dbPlayer.presetId as ActivePlayer['appearance']['presetId']) || 'knight',
        hairColor: dbPlayer.hairColor,
        tunicColor: dbPlayer.tunicColor,
        skinColor: dbPlayer.skinColor,
      },
      weapon: {
        id: dbWeapon.id,
        weaponType: dbWeapon.weaponType,
        name: `${dbWeapon.weaponType} +${dbWeapon.upgradeLevel}`,
        upgradeLevel: dbWeapon.upgradeLevel,
        attackBonus: dbWeapon.attackBonus,
      },
      inventory,
      quests,
      lastAttackAt: 0,
      lastSkillAt: 0,
      lastDodgeAt: 0,
      lastDamagedAt: 0,
      lastMoveAt: Date.now(),
      lastProcessedSeq: 0,
      dirtyPosition: false,
    };

    this.players.set(active.id, active);
    this.socketToPlayer.set(socketId, active.id);
    return active;
  }

  validateAndApplyMove(
    player: ActivePlayer,
    x: number,
    y: number,
    z: number,
    rotationY: number,
    animState: AnimationState,
    seq: number,
  ): boolean {
    if (player.hp <= 0) return false;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(rotationY)) {
      return false;
    }

    const clampedX = Math.max(WORLD_BOUNDS.minX, Math.min(WORLD_BOUNDS.maxX, x));
    const clampedZ = Math.max(WORLD_BOUNDS.minZ, Math.min(WORLD_BOUNDS.maxZ, z));

    const now = Date.now();
    const dtSec = Math.max(0.03, Math.min(1.0, (now - player.lastMoveAt) / 1000));
    const dx = clampedX - player.x;
    const dz = clampedZ - player.z;
    const dist = Math.hypot(dx, dz);
    const maxAllowed = COMBAT_CONFIG.maxMoveSpeedTolerance * dtSec + 2.5;

    if (dist > maxAllowed) {
      // Reject teleport/speedhack; client will reconcile to server position
      player.lastProcessedSeq = seq;
      return false;
    }

    player.x = clampedX;
    player.y = Math.max(0, Math.min(80, y));
    player.z = clampedZ;
    player.rotationY = rotationY;
    player.animState = animState;
    player.lastMoveAt = now;
    player.lastProcessedSeq = seq;
    player.dirtyPosition = true;
    return true;
  }

  async persistPlayerState(prisma: PrismaClient, player: ActivePlayer): Promise<void> {
    await prisma.player.update({
      where: { id: player.id },
      data: {
        hp: player.hp,
        positionX: player.x,
        positionY: player.y,
        positionZ: player.z,
      },
    });
    player.dirtyPosition = false;
  }

  async removeBySocketId(prisma: PrismaClient, socketId: string): Promise<ActivePlayer | undefined> {
    const player = this.getBySocketId(socketId);
    if (!player) return undefined;
    this.socketToPlayer.delete(socketId);
    if (player.socketId === socketId) {
      this.players.delete(player.id);
      await this.persistPlayerState(prisma, player).catch(() => {});
    }
    return player;
  }

  toSnapshot(player: ActivePlayer): PlayerSnapshot {
    return {
      id: player.id,
      username: player.username,
      level: player.level,
      hp: player.hp,
      maxHp: player.maxHp,
      x: Number(player.x.toFixed(3)),
      y: Number(player.y.toFixed(3)),
      z: Number(player.z.toFixed(3)),
      rotationY: Number(player.rotationY.toFixed(3)),
      animState: player.hp <= 0 ? 'dead' : player.animState,
      weaponLevel: player.weapon.upgradeLevel,
      weaponType: player.weapon.weaponType,
      appearance: player.appearance,
      lastProcessedSeq: player.lastProcessedSeq,
    };
  }

  toFullState(player: ActivePlayer): FullPlayerState {
    return {
      ...this.toSnapshot(player),
      userId: player.userId,
      exp: player.exp,
      requiredExp: getRequiredExp(player.level),
      attack: player.attack,
      defense: player.defense,
      moveSpeed: player.moveSpeed,
      currency: player.currency,
      weapon: player.weapon,
      inventory: player.inventory,
      quests: player.quests,
    };
  }
}
