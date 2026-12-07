import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { enterWorldWithName, verifyAuthToken } from '../src/auth/authService';
import { seedDatabase } from '../src/database/seed';
import { PlayerManager } from '../src/players/playerManager';
import { MonsterManager } from '../src/monsters/monsterManager';
import { processPlayerAttack, processMonsterAttackOnPlayer } from '../src/combat/combatService';
import { getRequiredExp, getWeaponUpgradeTier } from '@fantasy-realms/shared';
import { upgradePlayerWeapon } from '../src/progression/progressionService';
import { useInventoryItem, addItemToInventory, deleteInventoryItem } from '../src/inventory/inventoryService';
import { acceptQuest, claimQuestReward } from '../src/quests/questService';

const testDbPath = path.resolve(__dirname, '../../prisma/test.db');
const testDbUrl = `file:${testDbPath.replace(/\\/g, '/')}`;

let prisma: PrismaClient;

describe('Fantasy Realms Online - Backend Systems', () => {
  beforeAll(async () => {
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
    process.env.DATABASE_URL = testDbUrl;
    execSync('npx prisma migrate deploy --schema=../prisma/schema.prisma', {
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env, DATABASE_URL: testDbUrl },
      stdio: 'pipe',
    });
    prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
    await prisma.$connect();
    await seedDatabase(prisma);
  }, 30000);

  afterAll(async () => {
    await prisma.$disconnect();
    if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
  });

  it('enters world with hero name & character set, persists, and loads Basic Sword +0 (18 ATK)', async () => {
    const first = await enterWorldWithName(prisma, 'HeroTester', {
      presetId: 'mage',
      tunicColor: '#7c3aed',
      hairColor: '#e2e8f0',
      skinColor: '#fde68a',
    });
    expect(first.user.username).toBe('HeroTester');
    expect(first.isNew).toBe(true);
    expect(verifyAuthToken(first.token).userId).toBe(first.user.id);

    // Re-entering with the same name resumes the same player & updates chosen appearance
    const second = await enterWorldWithName(prisma, 'HeroTester', { presetId: 'paladin' });
    expect(second.isNew).toBe(false);
    expect(second.playerId).toBe(first.playerId);

    const pm = new PlayerManager();
    const active = await pm.loadPlayer(prisma, first.user.id, 'sock-1');
    expect(active.level).toBe(1);
    expect(active.appearance.presetId).toBe('paladin');
    expect(active.weapon.upgradeLevel).toBe(0);
    expect(active.weapon.attackBonus).toBe(18);
    expect(active.inventory.some((i) => i.itemId === 'health_potion' && i.quantity === 2)).toBe(true);
  });

  it('validates movement and rejects impossible teleportation', async () => {
    const reg = await enterWorldWithName(prisma, 'MoveTester');
    const pm = new PlayerManager();
    const active = await pm.loadPlayer(prisma, reg.user.id, 'sock-2');

    expect(pm.validateAndApplyMove(active, 1, 0, 5, 0.5, 'walk', 1)).toBe(true);
    expect(active.x).toBe(1);
    expect(pm.validateAndApplyMove(active, 120, 0, 120, 0.5, 'walk', 2)).toBe(false);
    expect(active.x).toBe(1);
  });

  it('processes sword combat, monster death, EXP gain, level up, and prevents attacking dead monsters', async () => {
    const reg = await enterWorldWithName(prisma, 'CombatHero');
    const pm = new PlayerManager();
    const mm = new MonsterManager();
    const active = await pm.loadPlayer(prisma, reg.user.id, 'sock-3');

    const slime = mm.getById('slime_1')!;
    active.x = slime.x - 1.5;
    active.z = slime.z;
    slime.hp = 10;

    const res = await processPlayerAttack(prisma, active, mm, slime.id, false, () => 0.5);
    expect(res).not.toBeNull();
    expect(res!.killed).toBe(true);
    expect(slime.aiState).toBe('dead');
    expect(active.exp).toBeGreaterThan(0);

    active.lastAttackAt = 0;
    const res2 = await processPlayerAttack(prisma, active, mm, slime.id, false, () => 0.5);
    expect(res2).toBeNull();
  });

  it('upgrades Basic Sword +0 -> +1 (22 ATK) -> +2 (27 ATK) -> +3 (33 ATK) with server validation', async () => {
    const reg = await enterWorldWithName(prisma, 'ForgeHero');
    const pm = new PlayerManager();
    const active = await pm.loadPlayer(prisma, reg.user.id, 'sock-4');

    // Starter player has 50G and 1 Upgrade Stone -> can forge +1, then +2 rejects for missing materials
    const u1 = await upgradePlayerWeapon(prisma, active, () => 0.1);
    expect(u1.success).toBe(true);
    expect(u1.weapon.upgradeLevel).toBe(1);
    expect(u1.weapon.attackBonus).toBe(22);

    await expect(upgradePlayerWeapon(prisma, active, () => 0.1)).rejects.toThrow();

    await prisma.player.update({
      where: { id: active.id },
      data: { level: 5, currency: 1000 },
    });
    active.level = 5;
    active.currency = 1000;
    await addItemToInventory(prisma, active, 'upgrade_stone', 15);

    const u2 = await upgradePlayerWeapon(prisma, active, () => 0.1);
    expect(u2.weapon.upgradeLevel).toBe(2);
    expect(u2.weapon.attackBonus).toBe(27);

    const u3 = await upgradePlayerWeapon(prisma, active, () => 0.1);
    expect(u3.weapon.upgradeLevel).toBe(3);
    expect(u3.weapon.attackBonus).toBe(33);
  });

  it('supports inventory usage/deletion and quest progression/claiming', async () => {
    const reg = await enterWorldWithName(prisma, 'QuestHero');
    const pm = new PlayerManager();
    const mm = new MonsterManager();
    const active = await pm.loadPlayer(prisma, reg.user.id, 'sock-5');

    active.hp = 50;
    const heal = await useInventoryItem(prisma, active, 'health_potion');
    expect(heal.hp).toBe(110);

    await deleteInventoryItem(prisma, active, 'health_potion', 1);
    expect(active.inventory.some((i) => i.itemId === 'health_potion')).toBe(false);

    await acceptQuest(prisma, active, 'quest_slime_cleanup');
    const slimeIds = ['slime_2', 'slime_3', 'slime_4', 'slime_5', 'slime_6'];
    for (const sid of slimeIds) {
      const m = mm.getById(sid)!;
      m.hp = 5;
      active.x = m.x - 1;
      active.z = m.z;
      active.lastAttackAt = 0;
      await processPlayerAttack(prisma, active, mm, sid, false, () => 0.5);
    }

    const qState = active.quests.find((q) => q.questId === 'quest_slime_cleanup')!;
    expect(qState.completed).toBe(true);

    const claim = await claimQuestReward(prisma, active, 'quest_slime_cleanup');
    expect(claim.expGained).toBe(120);
    expect(claim.currencyGained).toBe(75);
    expect(active.level).toBeGreaterThanOrEqual(2);
  });

  it('uses 10/25/45/75/100 EXP curve, +100 one-hit weapon scaling, and prevents monster 1-shot KO', async () => {
    expect([1, 2, 3, 4, 5].map(getRequiredExp)).toEqual([10, 25, 45, 75, 100]);
    const tier100 = getWeaponUpgradeTier(100);
    expect(tier100.attackBonus).toBeGreaterThanOrEqual(2600);

    const reg = await enterWorldWithName(prisma, 'TankTester');
    const pm = new PlayerManager();
    const mm = new MonsterManager();
    const active = await pm.loadPlayer(prisma, reg.user.id, 'sock-6');
    const boss = mm.getById('world_boss_1')!;

    const dmg = processMonsterAttackOnPlayer(boss, active, () => 0.5);
    expect(dmg).not.toBeNull();
    expect(active.hp).toBeGreaterThan(0);

    // Grace period blocks immediate second hit in same tick
    const dmg2 = processMonsterAttackOnPlayer(boss, active, () => 0.5);
    expect(dmg2).toBeNull();
  });
});
