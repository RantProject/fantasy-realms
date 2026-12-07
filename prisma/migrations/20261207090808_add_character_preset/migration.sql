-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Player" (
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
    "presetId" TEXT NOT NULL DEFAULT 'knight',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Player_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Player" ("attack", "createdAt", "currency", "defense", "exp", "hairColor", "hp", "id", "level", "maxHp", "positionX", "positionY", "positionZ", "skinColor", "tunicColor", "updatedAt", "userId") SELECT "attack", "createdAt", "currency", "defense", "exp", "hairColor", "hp", "id", "level", "maxHp", "positionX", "positionY", "positionZ", "skinColor", "tunicColor", "updatedAt", "userId" FROM "Player";
DROP TABLE "Player";
ALTER TABLE "new_Player" RENAME TO "Player";
CREATE UNIQUE INDEX "Player_userId_key" ON "Player"("userId");
CREATE INDEX "Player_level_idx" ON "Player"("level");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
