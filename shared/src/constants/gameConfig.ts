import type {
  CharacterPresetId,
  ItemDefinition,
  MonsterTypeId,
  PlayerAppearance,
  Vec3,
  ZoneDefinition,
  ZoneId,
} from '../types/game';

export interface CharacterPresetDef {
  id: CharacterPresetId;
  name: string;
  icon: string;
  title: string;
  appearance: PlayerAppearance;
}

export const CHARACTER_PRESETS: CharacterPresetDef[] = [
  {
    id: 'knight',
    name: 'Crimson Knight',
    icon: '🛡️',
    title: 'Armored Vanguard',
    appearance: { presetId: 'knight', tunicColor: '#dc2626', hairColor: '#3f2e21', skinColor: '#f1c27d' },
  },
  {
    id: 'ranger',
    name: 'Forest Ranger',
    icon: '🏹',
    title: 'Emerald Scout',
    appearance: { presetId: 'ranger', tunicColor: '#16a34a', hairColor: '#78350f', skinColor: '#f5cfa0' },
  },
  {
    id: 'mage',
    name: 'Arcane Mage',
    icon: '🔮',
    title: 'Mystic Scholar',
    appearance: { presetId: 'mage', tunicColor: '#7c3aed', hairColor: '#e2e8f0', skinColor: '#fde68a' },
  },
  {
    id: 'rogue',
    name: 'Shadow Rogue',
    icon: '🗡️',
    title: 'Nightblade',
    appearance: { presetId: 'rogue', tunicColor: '#1e293b', hairColor: '#0f172a', skinColor: '#e0ac69' },
  },
  {
    id: 'paladin',
    name: 'Sun Paladin',
    icon: '✨',
    title: 'Radiant Guardian',
    appearance: { presetId: 'paladin', tunicColor: '#eab308', hairColor: '#facc15', skinColor: '#f1c27d' },
  },
];

export const WORLD_BOUNDS = {
  minX: -140,
  maxX: 140,
  minZ: -140,
  maxZ: 140,
};

export const SAFE_ZONE_CENTER: Vec3 = { x: 0, y: 0, z: 0 };
export const SAFE_ZONE_RADIUS = 18;

/**
 * Deterministic 3D terrain heightmap shared by client world, entities, and physics.
 * Keeps Greenfield Village (r < 24) flat and creates gentle rolling hills outside.
 */
export function getTerrainHeight(x: number, z: number): number {
  const distOrigin = Math.hypot(x, z);
  if (distOrigin < 22) return 0;
  const blend = Math.min(1, (distOrigin - 22) / 18);
  const h =
    Math.sin(x * 0.045) * Math.cos(z * 0.045) * 2.4 +
    Math.sin(x * 0.11 + z * 0.09) * 0.75;
  // Keep Dragon Territory crater slightly depressed in the center
  const distDragon = Math.hypot(x, z - 105);
  const crater = distDragon < 24 ? -1.8 * (1 - distDragon / 24) : 0;
  return (h * blend + crater);
}

export const UPGRADE_NPC_POS: Vec3 = { x: -7, y: 0, z: -6 };
export const QUEST_NPC_POS: Vec3 = { x: 7, y: 0, z: -6 };
export const PLAYER_SPAWN_POS: Vec3 = { x: 0, y: 0, z: 4 };

export const BASE_PLAYER_STATS = {
  level: 1,
  maxHp: 150,
  attack: 12,
  defense: 6,
  moveSpeed: 9.0,
  currency: 50,
};

export const LEVEL_UP_BONUS = {
  hpPerLevel: 30,
  attackPerLevel: 5,
  defensePerLevel: 2,
};

export const COMBAT_CONFIG = {
  attackCooldownMs: 550,
  skillCooldownMs: 3500,
  dodgeCooldownMs: 2200,
  playerHitGraceMs: 600,
  attackRange: 4.2,
  skillRange: 5.5,
  skillMultiplier: 1.85,
  critChance: 0.15,
  critMultiplier: 1.6,
  maxMoveSpeedTolerance: 15.0,
};

const EARLY_EXP_CURVE = [10, 25, 45, 75, 100];

/**
 * Configurable EXP progression formula without a fixed level cap.
 * Levels 1-5: 10 / 25 / 45 / 75 / 100 EXP, then scales smoothly.
 */
export function getRequiredExp(level: number): number {
  if (level >= 1 && level <= EARLY_EXP_CURVE.length) {
    return EARLY_EXP_CURVE[level - 1];
  }
  return Math.floor(100 + (level - 5) * 45 + Math.pow(level - 5, 1.65) * 18);
}

export const MAX_WEAPON_UPGRADE = 100;

export interface WeaponUpgradeTier {
  level: number;
  attackBonus: number;
  goldCost: number;
  requiredPlayerLevel: number;
  materialId: string;
  materialName: string;
  materialCount: number;
  successRate: number; // 0..1
}

export const WEAPON_UPGRADE_TABLE: WeaponUpgradeTier[] = [
  { level: 0, attackBonus: 18, goldCost: 0, requiredPlayerLevel: 1, materialId: 'upgrade_stone', materialName: 'Upgrade Stone', materialCount: 0, successRate: 1.0 },
  { level: 1, attackBonus: 22, goldCost: 25, requiredPlayerLevel: 1, materialId: 'upgrade_stone', materialName: 'Upgrade Stone', materialCount: 1, successRate: 1.0 },
  { level: 2, attackBonus: 27, goldCost: 50, requiredPlayerLevel: 1, materialId: 'upgrade_stone', materialName: 'Upgrade Stone', materialCount: 2, successRate: 1.0 },
  { level: 3, attackBonus: 33, goldCost: 90, requiredPlayerLevel: 2, materialId: 'upgrade_stone', materialName: 'Upgrade Stone', materialCount: 3, successRate: 1.0 },
  { level: 4, attackBonus: 40, goldCost: 140, requiredPlayerLevel: 3, materialId: 'upgrade_stone', materialName: 'Upgrade Stone', materialCount: 4, successRate: 0.95 },
  { level: 5, attackBonus: 49, goldCost: 200, requiredPlayerLevel: 4, materialId: 'greater_upgrade_stone', materialName: 'Greater Upgrade Stone', materialCount: 2, successRate: 0.92 },
];

/**
 * Returns upgrade requirements and attack bonus for any level +0 .. +100.
 * At +100, attackBonus reaches 5000+ (capable of one-hitting monsters & World Boss).
 */
export function getWeaponUpgradeTier(level: number): WeaponUpgradeTier {
  if (level < WEAPON_UPGRADE_TABLE.length) {
    return WEAPON_UPGRADE_TABLE[level];
  }
  const clamped = Math.min(MAX_WEAPON_UPGRADE, level);
  const attackBonus = Math.round(49 + (clamped - 5) * 18 + Math.pow(clamped - 5, 1.65) * 1.85);
  const usesDragon = clamped >= 50;
  const usesGreater = clamped >= 10 && !usesDragon;
  return {
    level: clamped,
    attackBonus,
    goldCost: Math.round(200 + (clamped - 5) * 65),
    requiredPlayerLevel: Math.max(1, Math.floor(clamped * 0.4)),
    materialId: usesDragon ? 'dragon_scale' : usesGreater ? 'greater_upgrade_stone' : 'upgrade_stone',
    materialName: usesDragon
      ? 'Dragon Scale'
      : usesGreater
        ? 'Greater Upgrade Stone'
        : 'Upgrade Stone',
    materialCount: usesDragon ? Math.min(5, 1 + Math.floor((clamped - 50) / 15)) : Math.min(8, 2 + Math.floor(clamped / 12)),
    successRate: Math.max(0.65, 0.95 - (clamped - 5) * 0.003),
  };
}

export const ITEM_CATALOG: Record<string, ItemDefinition> = {
  health_potion: {
    id: 'health_potion',
    name: 'Health Potion',
    description: 'Restores 60 HP immediately.',
    itemType: 'consumable',
    rarity: 'common',
    baseValue: 20,
    icon: '🧪',
    healAmount: 60,
  },
  greater_health_potion: {
    id: 'greater_health_potion',
    name: 'Greater Health Potion',
    description: 'Restores 160 HP immediately.',
    itemType: 'consumable',
    rarity: 'uncommon',
    baseValue: 65,
    icon: '⚗️',
    healAmount: 160,
  },
  upgrade_stone: {
    id: 'upgrade_stone',
    name: 'Upgrade Stone',
    description: 'Enhances weapons from +0 up to +4 at Blacksmith Gareth.',
    itemType: 'material',
    rarity: 'uncommon',
    baseValue: 30,
    icon: '💎',
  },
  greater_upgrade_stone: {
    id: 'greater_upgrade_stone',
    name: 'Greater Upgrade Stone',
    description: 'Radiant ore used to temper weapons from +4 to +8.',
    itemType: 'material',
    rarity: 'rare',
    baseValue: 90,
    icon: '🔷',
  },
  slime_gel: {
    id: 'slime_gel',
    name: 'Slime Gel',
    description: 'Bouncy emerald gel dropped by Green Slimes.',
    itemType: 'monster_drop',
    rarity: 'common',
    baseValue: 8,
    icon: '🟢',
  },
  goblin_ear: {
    id: 'goblin_ear',
    name: 'Goblin Ear',
    description: 'Trophy taken from a Forest Goblin.',
    itemType: 'monster_drop',
    rarity: 'common',
    baseValue: 15,
    icon: '👺',
  },
  wolf_fang: {
    id: 'wolf_fang',
    name: 'Dark Wolf Fang',
    description: 'Razor-sharp fang from a Dark Wolf.',
    itemType: 'monster_drop',
    rarity: 'uncommon',
    baseValue: 25,
    icon: '🦷',
  },
  stone_core: {
    id: 'stone_core',
    name: 'Stone Core',
    description: 'Pulsing mineral heart of a Stone Golem.',
    itemType: 'monster_drop',
    rarity: 'rare',
    baseValue: 55,
    icon: '🪨',
  },
  ancient_shard: {
    id: 'ancient_shard',
    name: 'Ancient Shard',
    description: 'Runed fragment dropped by Ancient Guardians.',
    itemType: 'quest',
    rarity: 'epic',
    baseValue: 140,
    icon: '🔱',
  },
  dragon_scale: {
    id: 'dragon_scale',
    name: 'Dragon Scale',
    description: 'Legendary scale required for +9 and +10 weapon forging.',
    itemType: 'material',
    rarity: 'legendary',
    baseValue: 350,
    icon: '🐉',
  },
};

export interface MonsterTemplate {
  type: MonsterTypeId;
  name: string;
  level: number;
  maxHp: number;
  attack: number;
  defense: number;
  moveSpeed: number;
  expReward: number;
  goldMin: number;
  goldMax: number;
  respawnTimeMs: number;
  aggroRange: number;
  attackRange: number;
  attackCooldownMs: number;
  scale: number;
  color: string;
  drops: { itemId: string; chance: number; minQty: number; maxQty: number }[];
}

export const MONSTER_TEMPLATES: Record<MonsterTypeId, MonsterTemplate> = {
  green_slime: {
    type: 'green_slime',
    name: 'Green Slime',
    level: 1,
    maxHp: 65,
    attack: 7,
    defense: 2,
    moveSpeed: 3.0,
    expReward: 28,
    goldMin: 8,
    goldMax: 16,
    respawnTimeMs: 7000,
    aggroRange: 9,
    attackRange: 2.2,
    attackCooldownMs: 1600,
    scale: 1.0,
    color: '#4ade80',
    drops: [
      { itemId: 'slime_gel', chance: 0.7, minQty: 1, maxQty: 2 },
      { itemId: 'upgrade_stone', chance: 0.32, minQty: 1, maxQty: 1 },
      { itemId: 'health_potion', chance: 0.25, minQty: 1, maxQty: 1 },
    ],
  },
  forest_goblin: {
    type: 'forest_goblin',
    name: 'Forest Goblin',
    level: 3,
    maxHp: 135,
    attack: 14,
    defense: 4,
    moveSpeed: 4.5,
    expReward: 55,
    goldMin: 18,
    goldMax: 34,
    respawnTimeMs: 9000,
    aggroRange: 12,
    attackRange: 2.4,
    attackCooldownMs: 1400,
    scale: 1.1,
    color: '#65a30d',
    drops: [
      { itemId: 'goblin_ear', chance: 0.65, minQty: 1, maxQty: 2 },
      { itemId: 'upgrade_stone', chance: 0.45, minQty: 1, maxQty: 2 },
      { itemId: 'health_potion', chance: 0.3, minQty: 1, maxQty: 1 },
    ],
  },
  dark_wolf: {
    type: 'dark_wolf',
    name: 'Dark Wolf',
    level: 5,
    maxHp: 210,
    attack: 22,
    defense: 6,
    moveSpeed: 5.8,
    expReward: 95,
    goldMin: 28,
    goldMax: 50,
    respawnTimeMs: 10000,
    aggroRange: 14,
    attackRange: 2.5,
    attackCooldownMs: 1200,
    scale: 1.2,
    color: '#475569',
    drops: [
      { itemId: 'wolf_fang', chance: 0.7, minQty: 1, maxQty: 2 },
      { itemId: 'upgrade_stone', chance: 0.55, minQty: 1, maxQty: 2 },
      { itemId: 'greater_upgrade_stone', chance: 0.18, minQty: 1, maxQty: 1 },
    ],
  },
  stone_golem: {
    type: 'stone_golem',
    name: 'Stone Golem',
    level: 7,
    maxHp: 380,
    attack: 30,
    defense: 12,
    moveSpeed: 2.8,
    expReward: 165,
    goldMin: 48,
    goldMax: 85,
    respawnTimeMs: 14000,
    aggroRange: 11,
    attackRange: 3.0,
    attackCooldownMs: 2000,
    scale: 1.6,
    color: '#94a3b8',
    drops: [
      { itemId: 'stone_core', chance: 0.65, minQty: 1, maxQty: 1 },
      { itemId: 'greater_upgrade_stone', chance: 0.4, minQty: 1, maxQty: 2 },
      { itemId: 'greater_health_potion', chance: 0.35, minQty: 1, maxQty: 1 },
    ],
  },
  forest_beast: {
    type: 'forest_beast',
    name: 'Forest Beast',
    level: 10,
    maxHp: 560,
    attack: 42,
    defense: 15,
    moveSpeed: 5.2,
    expReward: 260,
    goldMin: 80,
    goldMax: 135,
    respawnTimeMs: 16000,
    aggroRange: 15,
    attackRange: 3.2,
    attackCooldownMs: 1450,
    scale: 1.75,
    color: '#15803d',
    drops: [
      { itemId: 'greater_upgrade_stone', chance: 0.55, minQty: 1, maxQty: 2 },
      { itemId: 'greater_health_potion', chance: 0.45, minQty: 1, maxQty: 2 },
    ],
  },
  ancient_guardian: {
    type: 'ancient_guardian',
    name: 'Ancient Guardian',
    level: 14,
    maxHp: 950,
    attack: 58,
    defense: 22,
    moveSpeed: 3.6,
    expReward: 480,
    goldMin: 150,
    goldMax: 240,
    respawnTimeMs: 22000,
    aggroRange: 16,
    attackRange: 3.6,
    attackCooldownMs: 1700,
    scale: 2.1,
    color: '#a855f7',
    drops: [
      { itemId: 'ancient_shard', chance: 0.65, minQty: 1, maxQty: 2 },
      { itemId: 'greater_upgrade_stone', chance: 0.75, minQty: 1, maxQty: 3 },
      { itemId: 'dragon_scale', chance: 0.2, minQty: 1, maxQty: 1 },
    ],
  },
  world_boss: {
    type: 'world_boss',
    name: 'Ignis Wyrm (World Boss)',
    level: 20,
    maxHp: 2600,
    attack: 88,
    defense: 30,
    moveSpeed: 4.2,
    expReward: 1500,
    goldMin: 500,
    goldMax: 850,
    respawnTimeMs: 45000,
    aggroRange: 20,
    attackRange: 4.5,
    attackCooldownMs: 1800,
    scale: 3.0,
    color: '#ef4444',
    drops: [
      { itemId: 'dragon_scale', chance: 1.0, minQty: 1, maxQty: 2 },
      { itemId: 'greater_upgrade_stone', chance: 1.0, minQty: 2, maxQty: 4 },
      { itemId: 'greater_health_potion', chance: 0.9, minQty: 2, maxQty: 3 },
    ],
  },
};

export const WORLD_ZONES: ZoneDefinition[] = [
  {
    id: 'greenfield',
    name: 'Greenfield Village & Plains',
    recommendedLevel: 1,
    center: { x: 0, y: 0, z: 0 },
    radius: 45,
    isSafeZone: true,
    description: 'Peaceful starting village surrounded by gentle Green Slimes.',
    color: '#4ade80',
  },
  {
    id: 'whispering_forest',
    name: 'Whispering Forest',
    recommendedLevel: 3,
    center: { x: 60, y: 0, z: -25 },
    radius: 40,
    description: 'Dense woodland patrolled by Forest Goblins and Dark Wolves.',
    color: '#22c55e',
  },
  {
    id: 'goblin_valley',
    name: 'Goblin Valley',
    recommendedLevel: 5,
    center: { x: -65, y: 0, z: -30 },
    radius: 40,
    description: 'Rocky valley overrun by Forest Goblins and Stone Golems.',
    color: '#eab308',
  },
  {
    id: 'ancient_ruins',
    name: 'Ancient Ruins',
    recommendedLevel: 10,
    center: { x: -55, y: 0, z: 65 },
    radius: 42,
    description: 'Crumbling temple guarded by Forest Beasts and Ancient Guardians.',
    color: '#a855f7',
  },
  {
    id: 'dark_mountain',
    name: 'Dark Mountain',
    recommendedLevel: 14,
    center: { x: 65, y: 0, z: 60 },
    radius: 40,
    description: 'Basalt highlands with Stone Golems and Ancient Guardians.',
    color: '#64748b',
  },
  {
    id: 'dragon_territory',
    name: 'Dragon Territory',
    recommendedLevel: 20,
    center: { x: 0, y: 0, z: 105 },
    radius: 35,
    description: 'Scorched crater home to the Ignis Wyrm World Boss.',
    color: '#ef4444',
  },
];

export interface MonsterSpawnDef {
  id: string;
  type: MonsterTypeId;
  zoneId: ZoneId;
  x: number;
  z: number;
}

export const MONSTER_SPAWNS: MonsterSpawnDef[] = [
  // Greenfield (Slimes around village perimeter)
  { id: 'slime_1', type: 'green_slime', zoneId: 'greenfield', x: 22, z: 12 },
  { id: 'slime_2', type: 'green_slime', zoneId: 'greenfield', x: -24, z: 14 },
  { id: 'slime_3', type: 'green_slime', zoneId: 'greenfield', x: 18, z: -24 },
  { id: 'slime_4', type: 'green_slime', zoneId: 'greenfield', x: -20, z: -25 },
  { id: 'slime_5', type: 'green_slime', zoneId: 'greenfield', x: 0, z: 28 },
  { id: 'slime_6', type: 'green_slime', zoneId: 'greenfield', x: 30, z: -5 },

  // Whispering Forest
  { id: 'goblin_1', type: 'forest_goblin', zoneId: 'whispering_forest', x: 52, z: -18 },
  { id: 'goblin_2', type: 'forest_goblin', zoneId: 'whispering_forest', x: 68, z: -30 },
  { id: 'goblin_3', type: 'forest_goblin', zoneId: 'whispering_forest', x: 58, z: -42 },
  { id: 'wolf_1', type: 'dark_wolf', zoneId: 'whispering_forest', x: 75, z: -15 },
  { id: 'wolf_2', type: 'dark_wolf', zoneId: 'whispering_forest', x: 64, z: -8 },

  // Goblin Valley
  { id: 'goblin_4', type: 'forest_goblin', zoneId: 'goblin_valley', x: -55, z: -20 },
  { id: 'goblin_5', type: 'forest_goblin', zoneId: 'goblin_valley', x: -72, z: -36 },
  { id: 'golem_1', type: 'stone_golem', zoneId: 'goblin_valley', x: -68, z: -18 },
  { id: 'golem_2', type: 'stone_golem', zoneId: 'goblin_valley', x: -82, z: -42 },
  { id: 'wolf_3', type: 'dark_wolf', zoneId: 'goblin_valley', x: -50, z: -45 },

  // Ancient Ruins
  { id: 'beast_1', type: 'forest_beast', zoneId: 'ancient_ruins', x: -45, z: 58 },
  { id: 'beast_2', type: 'forest_beast', zoneId: 'ancient_ruins', x: -65, z: 72 },
  { id: 'guardian_1', type: 'ancient_guardian', zoneId: 'ancient_ruins', x: -58, z: 85 },

  // Dark Mountain
  { id: 'golem_3', type: 'stone_golem', zoneId: 'dark_mountain', x: 55, z: 52 },
  { id: 'beast_3', type: 'forest_beast', zoneId: 'dark_mountain', x: 72, z: 66 },
  { id: 'guardian_2', type: 'ancient_guardian', zoneId: 'dark_mountain', x: 68, z: 82 },

  // Dragon Territory
  { id: 'world_boss_1', type: 'world_boss', zoneId: 'dragon_territory', x: 0, z: 108 },
];

export interface QuestSeedDef {
  id: string;
  name: string;
  description: string;
  requiredLevel: number;
  targetMonsterType: MonsterTypeId;
  targetCount: number;
  rewardExp: number;
  rewardCurrency: number;
}

export const QUEST_DEFINITIONS: QuestSeedDef[] = [
  {
    id: 'quest_slime_cleanup',
    name: 'Slime Cleanup',
    description: 'Defeat 5 Green Slimes around Greenfield Village.',
    requiredLevel: 1,
    targetMonsterType: 'green_slime',
    targetCount: 5,
    rewardExp: 120,
    rewardCurrency: 75,
  },
  {
    id: 'quest_goblin_menace',
    name: 'Goblin Menace',
    description: 'Defeat 5 Forest Goblins in Whispering Forest or Goblin Valley.',
    requiredLevel: 2,
    targetMonsterType: 'forest_goblin',
    targetCount: 5,
    rewardExp: 260,
    rewardCurrency: 150,
  },
  {
    id: 'quest_wolf_pack',
    name: 'Taming the Pack',
    description: 'Defeat 4 Dark Wolves prowling the forest outskirts.',
    requiredLevel: 4,
    targetMonsterType: 'dark_wolf',
    targetCount: 4,
    rewardExp: 420,
    rewardCurrency: 240,
  },
  {
    id: 'quest_stone_titans',
    name: 'Shatter the Titans',
    description: 'Defeat 3 Stone Golems in Goblin Valley or Dark Mountain.',
    requiredLevel: 6,
    targetMonsterType: 'stone_golem',
    targetCount: 3,
    rewardExp: 650,
    rewardCurrency: 400,
  },
  {
    id: 'quest_wyrm_slayer',
    name: 'Dragon Slayer',
    description: 'Defeat the Ignis Wyrm (World Boss) in Dragon Territory.',
    requiredLevel: 12,
    targetMonsterType: 'world_boss',
    targetCount: 1,
    rewardExp: 2200,
    rewardCurrency: 1200,
  },
];
