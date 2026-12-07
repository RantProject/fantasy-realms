import { PrismaClient } from '@prisma/client';
import { ITEM_CATALOG, type InventoryItemDTO } from '@fantasy-realms/shared';
import type { ActivePlayer } from '../players/playerManager';

export async function addItemToInventory(
  prisma: PrismaClient,
  player: ActivePlayer,
  itemId: string,
  quantity: number,
): Promise<InventoryItemDTO> {
  const itemDef = ITEM_CATALOG[itemId];
  if (!itemDef || quantity <= 0) {
    throw new Error('Invalid item or quantity.');
  }

  const record = await prisma.inventory.upsert({
    where: { playerId_itemId: { playerId: player.id, itemId } },
    update: { quantity: { increment: quantity } },
    create: { playerId: player.id, itemId, quantity },
  });

  const existing = player.inventory.find((i) => i.itemId === itemId);
  if (existing) {
    existing.quantity = record.quantity;
    return existing;
  }

  const dto: InventoryItemDTO = {
    id: record.id,
    itemId: itemDef.id,
    name: itemDef.name,
    description: itemDef.description,
    itemType: itemDef.itemType,
    rarity: itemDef.rarity,
    baseValue: itemDef.baseValue,
    icon: itemDef.icon,
    quantity: record.quantity,
    healAmount: itemDef.healAmount,
  };
  player.inventory.push(dto);
  return dto;
}

export async function useInventoryItem(
  prisma: PrismaClient,
  player: ActivePlayer,
  itemId: string,
): Promise<{ healed: number; hp: number }> {
  const itemDef = ITEM_CATALOG[itemId];
  if (!itemDef || itemDef.itemType !== 'consumable' || !itemDef.healAmount) {
    throw new Error('This item cannot be used.');
  }
  if (player.hp <= 0) {
    throw new Error('Cannot use items while defeated.');
  }
  if (player.hp >= player.maxHp) {
    throw new Error('HP is already full.');
  }

  const invItem = player.inventory.find((i) => i.itemId === itemId);
  if (!invItem || invItem.quantity <= 0) {
    throw new Error('Item not in inventory.');
  }

  const newHp = Math.min(player.maxHp, player.hp + itemDef.healAmount);
  const healed = newHp - player.hp;

  await prisma.$transaction(async (tx) => {
    const dbInv = await tx.inventory.findUnique({
      where: { playerId_itemId: { playerId: player.id, itemId } },
    });
    if (!dbInv || dbInv.quantity <= 0) {
      throw new Error('Item not in inventory.');
    }
    if (dbInv.quantity <= 1) {
      await tx.inventory.delete({ where: { id: dbInv.id } });
    } else {
      await tx.inventory.update({
        where: { id: dbInv.id },
        data: { quantity: dbInv.quantity - 1 },
      });
    }
    await tx.player.update({
      where: { id: player.id },
      data: { hp: newHp },
    });
  });

  player.hp = newHp;
  if (invItem.quantity <= 1) {
    player.inventory = player.inventory.filter((i) => i.itemId !== itemId);
  } else {
    invItem.quantity -= 1;
  }

  return { healed, hp: newHp };
}

export async function deleteInventoryItem(
  prisma: PrismaClient,
  player: ActivePlayer,
  itemId: string,
  quantity: number,
): Promise<void> {
  if (quantity <= 0) throw new Error('Quantity must be positive.');
  const invItem = player.inventory.find((i) => i.itemId === itemId);
  if (!invItem || invItem.quantity < quantity) {
    throw new Error('Not enough items to delete.');
  }

  await prisma.$transaction(async (tx) => {
    const dbInv = await tx.inventory.findUnique({
      where: { playerId_itemId: { playerId: player.id, itemId } },
    });
    if (!dbInv || dbInv.quantity < quantity) {
      throw new Error('Not enough items to delete.');
    }
    const left = dbInv.quantity - quantity;
    if (left <= 0) {
      await tx.inventory.delete({ where: { id: dbInv.id } });
    } else {
      await tx.inventory.update({
        where: { id: dbInv.id },
        data: { quantity: left },
      });
    }
  });

  const remaining = invItem.quantity - quantity;
  if (remaining <= 0) {
    player.inventory = player.inventory.filter((i) => i.itemId !== itemId);
  } else {
    invItem.quantity = remaining;
  }
}
