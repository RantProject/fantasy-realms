import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import {
  BASE_PLAYER_STATS,
  PLAYER_SPAWN_POS,
  WEAPON_UPGRADE_TABLE,
  type PlayerAppearance,
} from '@fantasy-realms/shared';
import { CONFIG } from '../config';

export interface AuthTokenPayload {
  userId: string;
  username: string;
}

const USERNAME_REGEX = /^[a-zA-Z0-9_ ]{3,18}$/;

export function signAuthToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, CONFIG.jwtSecret, { expiresIn: '7d' });
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  return jwt.verify(token, CONFIG.jwtSecret) as AuthTokenPayload;
}

/**
 * Passwordless name-only entry:
 * - If username already exists, updates chosen appearance and resumes saved progress.
 * - If new, creates User + Player + Basic Sword +0 + starter items.
 */
export async function enterWorldWithName(
  prisma: PrismaClient,
  usernameRaw: string,
  appearance?: Partial<PlayerAppearance>,
) {
  const username = usernameRaw.trim();
  if (!USERNAME_REGEX.test(username)) {
    throw new Error('Name must be 3-18 characters (letters, numbers, spaces, underscore).');
  }

  const existing = await prisma.user.findUnique({
    where: { username },
    include: { player: true },
  });

  if (existing && existing.player) {
    if (appearance) {
      await prisma.player.update({
        where: { id: existing.player.id },
        data: {
          presetId: appearance.presetId || existing.player.presetId,
          hairColor: appearance.hairColor || existing.player.hairColor,
          tunicColor: appearance.tunicColor || existing.player.tunicColor,
          skinColor: appearance.skinColor || existing.player.skinColor,
        },
      });
    }
    const token = signAuthToken({ userId: existing.id, username: existing.username });
    return {
      token,
      user: { id: existing.id, username: existing.username },
      playerId: existing.player.id,
      isNew: false,
    };
  }

  const starterTier = WEAPON_UPGRADE_TABLE[0];

  const user = await prisma.$transaction(async (tx) => {
    const createdUser = await tx.user.create({
      data: {
        username,
        passwordHash: '',
      },
    });

    const createdPlayer = await tx.player.create({
      data: {
        userId: createdUser.id,
        level: BASE_PLAYER_STATS.level,
        exp: 0,
        hp: BASE_PLAYER_STATS.maxHp,
        maxHp: BASE_PLAYER_STATS.maxHp,
        attack: BASE_PLAYER_STATS.attack,
        defense: BASE_PLAYER_STATS.defense,
        currency: BASE_PLAYER_STATS.currency,
        positionX: PLAYER_SPAWN_POS.x,
        positionY: PLAYER_SPAWN_POS.y,
        positionZ: PLAYER_SPAWN_POS.z,
        presetId: appearance?.presetId || 'knight',
        hairColor: appearance?.hairColor || '#3f2e21',
        tunicColor: appearance?.tunicColor || '#dc2626',
        skinColor: appearance?.skinColor || '#f1c27d',
      },
    });

    await tx.weapon.create({
      data: {
        playerId: createdPlayer.id,
        weaponType: 'Basic Sword',
        upgradeLevel: 0,
        attackBonus: starterTier.attackBonus,
      },
    });

    await tx.inventory.createMany({
      data: [
        { playerId: createdPlayer.id, itemId: 'health_potion', quantity: 2 },
        { playerId: createdPlayer.id, itemId: 'upgrade_stone', quantity: 1 },
      ],
    });

    return { createdUser, createdPlayer };
  });

  const token = signAuthToken({ userId: user.createdUser.id, username: user.createdUser.username });
  return {
    token,
    user: { id: user.createdUser.id, username: user.createdUser.username },
    playerId: user.createdPlayer.id,
    isNew: true,
  };
}
