import { PrismaClient } from '@prisma/client';
import { ITEM_CATALOG, MONSTER_TEMPLATES, QUEST_DEFINITIONS } from '@fantasy-realms/shared';

export async function seedDatabase(client: PrismaClient): Promise<void> {
  for (const item of Object.values(ITEM_CATALOG)) {
    await client.item.upsert({
      where: { id: item.id },
      update: {
        name: item.name,
        description: item.description,
        itemType: item.itemType,
        rarity: item.rarity,
        baseValue: item.baseValue,
      },
      create: {
        id: item.id,
        name: item.name,
        description: item.description,
        itemType: item.itemType,
        rarity: item.rarity,
        baseValue: item.baseValue,
      },
    });
  }

  for (const monster of Object.values(MONSTER_TEMPLATES)) {
    await client.monster.upsert({
      where: { monsterType: monster.type },
      update: {
        level: monster.level,
        maxHp: monster.maxHp,
        attack: monster.attack,
        expReward: monster.expReward,
        respawnTime: monster.respawnTimeMs,
      },
      create: {
        id: monster.type,
        monsterType: monster.type,
        level: monster.level,
        maxHp: monster.maxHp,
        attack: monster.attack,
        expReward: monster.expReward,
        respawnTime: monster.respawnTimeMs,
      },
    });
  }

  for (const quest of QUEST_DEFINITIONS) {
    await client.quest.upsert({
      where: { id: quest.id },
      update: {
        name: quest.name,
        description: quest.description,
        requiredLevel: quest.requiredLevel,
        targetMonsterType: quest.targetMonsterType,
        targetCount: quest.targetCount,
        rewardExp: quest.rewardExp,
        rewardCurrency: quest.rewardCurrency,
      },
      create: {
        id: quest.id,
        name: quest.name,
        description: quest.description,
        requiredLevel: quest.requiredLevel,
        targetMonsterType: quest.targetMonsterType,
        targetCount: quest.targetCount,
        rewardExp: quest.rewardExp,
        rewardCurrency: quest.rewardCurrency,
      },
    });
  }
}

// Allow running directly via `npm run db:seed`
const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].replace(/\\/g, '/').endsWith('seed.ts');

if (isDirectRun) {
  const client = new PrismaClient();
  seedDatabase(client)
    .then(async () => {
      console.log('Database seeded successfully.');
      await client.$disconnect();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await client.$disconnect();
      process.exit(1);
    });
}
