-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Player" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 1,
    "exp" INTEGER NOT NULL DEFAULT 0,
    "hp" INTEGER NOT NULL DEFAULT 120,
    "maxHp" INTEGER NOT NULL DEFAULT 120,
    "attack" INTEGER NOT NULL DEFAULT 12,
    "defense" INTEGER NOT NULL DEFAULT 5,
    "currency" INTEGER NOT NULL DEFAULT 50,
    "positionX" REAL NOT NULL DEFAULT 0,
    "positionY" REAL NOT NULL DEFAULT 0,
    "positionZ" REAL NOT NULL DEFAULT 4,
    "hairColor" TEXT NOT NULL DEFAULT '#4a3728',
    "tunicColor" TEXT NOT NULL DEFAULT '#2563eb',
    "skinColor" TEXT NOT NULL DEFAULT '#f1c27d',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Player_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Weapon" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "playerId" TEXT NOT NULL,
    "weaponType" TEXT NOT NULL DEFAULT 'Basic Sword',
    "upgradeLevel" INTEGER NOT NULL DEFAULT 0,
    "attackBonus" INTEGER NOT NULL DEFAULT 18,
    CONSTRAINT "Weapon_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Item" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "itemType" TEXT NOT NULL,
    "rarity" TEXT NOT NULL,
    "baseValue" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "Inventory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "playerId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "Inventory_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Inventory_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Monster" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "monsterType" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "maxHp" INTEGER NOT NULL,
    "attack" INTEGER NOT NULL,
    "expReward" INTEGER NOT NULL,
    "respawnTime" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "Quest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "requiredLevel" INTEGER NOT NULL,
    "targetMonsterType" TEXT NOT NULL,
    "targetCount" INTEGER NOT NULL,
    "rewardExp" INTEGER NOT NULL,
    "rewardCurrency" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "PlayerQuest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "playerId" TEXT NOT NULL,
    "questId" TEXT NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "claimed" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "PlayerQuest_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "Player" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PlayerQuest_questId_fkey" FOREIGN KEY ("questId") REFERENCES "Quest" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "Player_userId_key" ON "Player"("userId");

-- CreateIndex
CREATE INDEX "Player_level_idx" ON "Player"("level");

-- CreateIndex
CREATE INDEX "Weapon_playerId_idx" ON "Weapon"("playerId");

-- CreateIndex
CREATE INDEX "Inventory_playerId_idx" ON "Inventory"("playerId");

-- CreateIndex
CREATE UNIQUE INDEX "Inventory_playerId_itemId_key" ON "Inventory"("playerId", "itemId");

-- CreateIndex
CREATE UNIQUE INDEX "Monster_monsterType_key" ON "Monster"("monsterType");

-- CreateIndex
CREATE INDEX "PlayerQuest_playerId_idx" ON "PlayerQuest"("playerId");

-- CreateIndex
CREATE UNIQUE INDEX "PlayerQuest_playerId_questId_key" ON "PlayerQuest"("playerId", "questId");
