import { PrismaClient } from '@prisma/client';
import {
  LEVEL_UP_BONUS,
  MAX_WEAPON_UPGRADE,
  getRequiredExp,
  getWeaponUpgradeTier,
  type LevelUpEvent,
  type WeaponState,
} from '@fantasy-realms/shared';
import type { ActivePlayer } from '../players/playerManager';
import { CONFIG } from '../config';

export async function grantExpAndCurrency(
  prisma: PrismaClient,
  player: ActivePlayer,
  rawExpGain: number,
  currencyGain: number,
): Promise<LevelUpEvent[]> {
  const expGain = Math.max(0, Math.round(rawExpGain * CONFIG.expMultiplier));
  const goldGain = Math.max(0, Math.round(currencyGain));

  let newLevel = player.level;
  let newExp = player.exp + expGain;
  let newMaxHp = player.maxHp;
  let newAttack = player.attack;
  let newDefense = player.defense;
  let newHp = player.hp;
  const levelUps: LevelUpEvent[] = [];

  while (newExp >= getRequiredExp(newLevel)) {
    newExp -= getRequiredExp(newLevel);
    newLevel += 1;
    newMaxHp += LEVEL_UP_BONUS.hpPerLevel;
    newAttack += LEVEL_UP_BONUS.attackPerLevel;
    newDefense += LEVEL_UP_BONUS.defensePerLevel;
    newHp = newMaxHp; // Full heal on level up

    levelUps.push({
      playerId: player.id,
      username: player.username,
      newLevel,
      newMaxHp,
      newAttack,
      newDefense,
      exp: newExp,
      requiredExp: getRequiredExp(newLevel),
    });
  }

  const newCurrency = player.currency + goldGain;

  await prisma.player.update({
    where: { id: player.id },
    data: {
      level: newLevel,
      exp: newExp,
      hp: newHp,
      maxHp: newMaxHp,
      attack: newAttack,
      defense: newDefense,
      currency: newCurrency,
    },
  });

  player.level = newLevel;
  player.exp = newExp;
  player.hp = newHp;
  player.maxHp = newMaxHp;
  player.attack = newAttack;
  player.defense = newDefense;
  player.currency = newCurrency;

  return levelUps;
}

export interface UpgradeResult {
  success: boolean;
  weapon: WeaponState;
  currency: number;
  message: string;
}

export async function upgradePlayerWeapon(
  prisma: PrismaClient,
  player: ActivePlayer,
  rng: () => number = Math.random,
): Promise<UpgradeResult> {
  const currentLevel = player.weapon.upgradeLevel;
  const nextLevel = currentLevel + 1;

  if (nextLevel > MAX_WEAPON_UPGRADE) {
    throw new Error(`Your weapon is already at maximum upgrade level (+${MAX_WEAPON_UPGRADE}).`);
  }

  const tier = getWeaponUpgradeTier(nextLevel);

  if (player.level < tier.requiredPlayerLevel) {
    throw new Error(`Requires Player Level ${tier.requiredPlayerLevel} to forge +${nextLevel}.`);
  }

  if (player.currency < tier.goldCost) {
    throw new Error(`Not enough gold. Need ${tier.goldCost} G.`);
  }

  const matItem = player.inventory.find((i) => i.itemId === tier.materialId);
  if (!matItem || matItem.quantity < tier.materialCount) {
    throw new Error(`Need ${tier.materialCount}x ${tier.materialName} to forge +${nextLevel}.`);
  }

  const succeeded = rng() <= tier.successRate;

  const updated = await prisma.$transaction(async (tx) => {
    const dbPlayer = await tx.player.findUnique({ where: { id: player.id } });
    if (!dbPlayer || dbPlayer.currency < tier.goldCost) {
      throw new Error('Insufficient gold.');
    }

    const dbInv = await tx.inventory.findUnique({
      where: { playerId_itemId: { playerId: player.id, itemId: tier.materialId } },
    });
    if (!dbInv || dbInv.quantity < tier.materialCount) {
      throw new Error('Insufficient upgrade materials.');
    }

    const remainingQty = dbInv.quantity - tier.materialCount;
    if (remainingQty <= 0) {
      await tx.inventory.delete({ where: { id: dbInv.id } });
    } else {
      await tx.inventory.update({
        where: { id: dbInv.id },
        data: { quantity: remainingQty },
      });
    }

    const updatedPlayer = await tx.player.update({
      where: { id: player.id },
      data: { currency: dbPlayer.currency - tier.goldCost },
    });

    let updatedWeapon = await tx.weapon.findUnique({ where: { id: player.weapon.id } });
    if (!updatedWeapon) {
      throw new Error('Weapon not found.');
    }

    if (succeeded) {
      updatedWeapon = await tx.weapon.update({
        where: { id: player.weapon.id },
        data: {
          upgradeLevel: nextLevel,
          attackBonus: tier.attackBonus,
        },
      });
    }

    return { updatedPlayer, updatedWeapon, remainingQty };
  });

  // Sync in-memory player state
  player.currency = updated.updatedPlayer.currency;
  if (updated.remainingQty <= 0) {
    player.inventory = player.inventory.filter((i) => i.itemId !== tier.materialId);
  } else {
    matItem.quantity = updated.remainingQty;
  }

  player.weapon = {
    id: updated.updatedWeapon.id,
    weaponType: updated.updatedWeapon.weaponType,
    name: `${updated.updatedWeapon.weaponType} +${updated.updatedWeapon.upgradeLevel}`,
    upgradeLevel: updated.updatedWeapon.upgradeLevel,
    attackBonus: updated.updatedWeapon.attackBonus,
  };

  return {
    success: succeeded,
    weapon: player.weapon,
    currency: player.currency,
    message: succeeded
      ? `Success! Forged ${player.weapon.name} (${player.weapon.attackBonus} ATK)!`
      : `Upgrade failed! Materials and gold were consumed, weapon remains at +${currentLevel}.`,
  };
}
