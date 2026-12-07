import { PrismaClient } from '@prisma/client';
import {
  COMBAT_CONFIG,
  ITEM_CATALOG,
  MONSTER_TEMPLATES,
  type DamageEvent,
  type LevelUpEvent,
  type LootDropEvent,
} from '@fantasy-realms/shared';
import type { ActivePlayer } from '../players/playerManager';
import type { ActiveMonster, MonsterManager } from '../monsters/monsterManager';
import { grantExpAndCurrency } from '../progression/progressionService';
import { addItemToInventory } from '../inventory/inventoryService';
import { recordMonsterKillForQuests } from '../quests/questService';

export function calculateDamage(
  attackerAtk: number,
  defenderDef: number,
  multiplier = 1.0,
  rng: () => number = Math.random,
): { damage: number; isCrit: boolean } {
  const isCrit = rng() < COMBAT_CONFIG.critChance;
  const variance = 0.9 + rng() * 0.2;
  const raw = Math.max(1, attackerAtk * multiplier - defenderDef * 0.55) * variance;
  const finalDmg = Math.max(1, Math.round(isCrit ? raw * COMBAT_CONFIG.critMultiplier : raw));
  return { damage: finalDmg, isCrit };
}

export interface PlayerAttackResult {
  damageEvent: DamageEvent;
  killed: boolean;
  loot?: LootDropEvent;
  levelUps: LevelUpEvent[];
  questUpdated: boolean;
}

export async function processPlayerAttack(
  prisma: PrismaClient,
  player: ActivePlayer,
  monsterManager: MonsterManager,
  targetMonsterId: string | undefined,
  isSkill: boolean,
  rng: () => number = Math.random,
): Promise<PlayerAttackResult | null> {
  if (player.hp <= 0) {
    throw new Error('You cannot attack while defeated.');
  }

  const now = Date.now();
  const cooldown = isSkill ? COMBAT_CONFIG.skillCooldownMs : COMBAT_CONFIG.attackCooldownMs;
  const lastAt = isSkill ? player.lastSkillAt : player.lastAttackAt;

  if (now - lastAt < cooldown - 60) {
    return null; // Rate-limit / cooldown guard
  }

  if (isSkill) {
    player.lastSkillAt = now;
  } else {
    player.lastAttackAt = now;
  }

  const maxRange = (isSkill ? COMBAT_CONFIG.skillRange : COMBAT_CONFIG.attackRange) + 1.8;

  let target: ActiveMonster | undefined;
  if (targetMonsterId) {
    const candidate = monsterManager.getById(targetMonsterId);
    if (candidate && candidate.aiState !== 'dead') {
      const dist = Math.hypot(candidate.x - player.x, candidate.z - player.z);
      if (dist <= maxRange) {
        target = candidate;
      }
    }
  }

  // Fallback: find closest alive monster in range
  if (!target) {
    let bestDist = maxRange;
    for (const m of monsterManager.getAll()) {
      if (m.aiState === 'dead') continue;
      const dist = Math.hypot(m.x - player.x, m.z - player.z);
      if (dist <= bestDist) {
        bestDist = dist;
        target = m;
      }
    }
  }

  if (!target) {
    return null;
  }

  const totalAtk = player.attack + player.weapon.attackBonus;
  const multiplier = isSkill ? COMBAT_CONFIG.skillMultiplier : 1.0;
  const { damage, isCrit } = calculateDamage(totalAtk, target.defense, multiplier, rng);

  target.hp = Math.max(0, target.hp - damage);
  if (!target.targetPlayerId) {
    target.targetPlayerId = player.id;
  }

  const damageEvent: DamageEvent = {
    attackerId: player.id,
    attackerType: 'player',
    targetId: target.id,
    targetType: 'monster',
    amount: damage,
    isCrit,
    x: target.x,
    y: 1.5,
    z: target.z,
    targetHp: target.hp,
    targetMaxHp: target.maxHp,
  };

  if (target.hp > 0) {
    return {
      damageEvent,
      killed: false,
      levelUps: [],
      questUpdated: false,
    };
  }

  // Monster died: mark dead immediately to prevent duplicate kills
  target.aiState = 'dead';
  target.targetPlayerId = null;
  target.respawnAt = now + target.respawnTimeMs;

  const goldGained =
    target.goldMin + Math.floor(rng() * (target.goldMax - target.goldMin + 1));

  const tpl = MONSTER_TEMPLATES[target.monsterType];
  const droppedItems: { itemId: string; name: string; quantity: number; icon: string }[] = [];

  for (const drop of tpl.drops) {
    if (rng() <= drop.chance) {
      const qty = drop.minQty + Math.floor(rng() * (drop.maxQty - drop.minQty + 1));
      const itemDef = ITEM_CATALOG[drop.itemId];
      if (itemDef && qty > 0) {
        await addItemToInventory(prisma, player, drop.itemId, qty);
        droppedItems.push({
          itemId: drop.itemId,
          name: itemDef.name,
          quantity: qty,
          icon: itemDef.icon,
        });
      }
    }
  }

  const levelUps = await grantExpAndCurrency(prisma, player, target.expReward, goldGained);
  const questUpdated = await recordMonsterKillForQuests(prisma, player, target.monsterType);

  return {
    damageEvent,
    killed: true,
    loot: {
      playerId: player.id,
      expGained: target.expReward,
      currencyGained: goldGained,
      items: droppedItems,
    },
    levelUps,
    questUpdated,
  };
}

export function processMonsterAttackOnPlayer(
  monster: ActiveMonster,
  player: ActivePlayer,
  rng: () => number = Math.random,
): DamageEvent | null {
  if (player.hp <= 0 || monster.aiState === 'dead') return null;

  const now = Date.now();
  if (now - player.lastDamagedAt < COMBAT_CONFIG.playerHitGraceMs) {
    return null;
  }
  player.lastDamagedAt = now;

  const { damage, isCrit } = calculateDamage(monster.attack, player.defense, 1.0, rng);
  // Prevent unfair single-hit instant KO from full HP unless player is vastly underleveled against World Boss
  const maxSingleHit = Math.max(10, Math.floor(player.maxHp * 0.45));
  const clampedDamage = Math.min(damage, maxSingleHit);
  player.hp = Math.max(0, player.hp - clampedDamage);

  return {
    attackerId: monster.id,
    attackerType: 'monster',
    targetId: player.id,
    targetType: 'player',
    amount: clampedDamage,
    isCrit,
    x: player.x,
    y: 1.8,
    z: player.z,
    targetHp: player.hp,
    targetMaxHp: player.maxHp,
  };
}
