import { PrismaClient } from '@prisma/client';
import { QUEST_DEFINITIONS, type LevelUpEvent, type MonsterTypeId } from '@fantasy-realms/shared';
import type { ActivePlayer } from '../players/playerManager';
import { grantExpAndCurrency } from '../progression/progressionService';

export async function acceptQuest(
  prisma: PrismaClient,
  player: ActivePlayer,
  questId: string,
): Promise<void> {
  const def = QUEST_DEFINITIONS.find((q) => q.id === questId);
  if (!def) throw new Error('Quest not found.');
  if (player.level < def.requiredLevel) {
    throw new Error(`Requires Level ${def.requiredLevel} to accept this quest.`);
  }

  const existing = await prisma.playerQuest.findUnique({
    where: { playerId_questId: { playerId: player.id, questId } },
  });
  if (existing) {
    throw new Error('Quest already accepted.');
  }

  await prisma.playerQuest.create({
    data: {
      playerId: player.id,
      questId,
      progress: 0,
      completed: false,
      claimed: false,
    },
  });

  const qDto = player.quests.find((q) => q.questId === questId);
  if (qDto) {
    qDto.progress = 0;
    qDto.completed = false;
    qDto.claimed = false;
  }
}

export async function recordMonsterKillForQuests(
  prisma: PrismaClient,
  player: ActivePlayer,
  monsterType: MonsterTypeId,
): Promise<boolean> {
  let changed = false;

  for (const qDto of player.quests) {
    if (qDto.targetMonsterType !== monsterType || qDto.completed || qDto.claimed) {
      continue;
    }

    const dbQuest = await prisma.playerQuest.findUnique({
      where: { playerId_questId: { playerId: player.id, questId: qDto.questId } },
    });

    if (!dbQuest || dbQuest.completed) continue;

    const nextProgress = Math.min(qDto.targetCount, dbQuest.progress + 1);
    const completed = nextProgress >= qDto.targetCount;

    await prisma.playerQuest.update({
      where: { id: dbQuest.id },
      data: { progress: nextProgress, completed },
    });

    qDto.progress = nextProgress;
    qDto.completed = completed;
    changed = true;
  }

  return changed;
}

export async function claimQuestReward(
  prisma: PrismaClient,
  player: ActivePlayer,
  questId: string,
): Promise<{ levelUps: LevelUpEvent[]; expGained: number; currencyGained: number }> {
  const qDto = player.quests.find((q) => q.questId === questId);
  if (!qDto) throw new Error('Quest not found.');

  const dbQuest = await prisma.playerQuest.findUnique({
    where: { playerId_questId: { playerId: player.id, questId } },
  });

  if (!dbQuest || !dbQuest.completed) {
    throw new Error('Quest is not completed yet.');
  }
  if (dbQuest.claimed) {
    throw new Error('Quest reward already claimed.');
  }

  await prisma.playerQuest.update({
    where: { id: dbQuest.id },
    data: { claimed: true },
  });

  qDto.claimed = true;
  const levelUps = await grantExpAndCurrency(prisma, player, qDto.rewardExp, qDto.rewardCurrency);

  return {
    levelUps,
    expGained: qDto.rewardExp,
    currencyGained: qDto.rewardCurrency,
  };
}
