export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type AnimationState = 'idle' | 'walk' | 'attack' | 'skill' | 'dodge' | 'dead';

export type CharacterPresetId = 'knight' | 'ranger' | 'mage' | 'rogue' | 'paladin';

export interface PlayerAppearance {
  presetId?: CharacterPresetId;
  hairColor: string;
  tunicColor: string;
  skinColor: string;
}

export interface WeaponState {
  id: string;
  weaponType: string;
  name: string;
  upgradeLevel: number;
  attackBonus: number;
}

export type ItemCategory =
  | 'weapon'
  | 'material'
  | 'monster_drop'
  | 'consumable'
  | 'armor'
  | 'accessory'
  | 'quest';

export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export interface ItemDefinition {
  id: string;
  name: string;
  description: string;
  itemType: ItemCategory;
  rarity: ItemRarity;
  baseValue: number;
  icon: string;
  healAmount?: number;
  attackBonus?: number;
  defenseBonus?: number;
}

export interface InventoryItemDTO {
  id: string;
  itemId: string;
  name: string;
  description: string;
  itemType: ItemCategory;
  rarity: ItemRarity;
  baseValue: number;
  icon: string;
  quantity: number;
  healAmount?: number;
}

export type MonsterTypeId =
  | 'green_slime'
  | 'forest_goblin'
  | 'stone_golem'
  | 'dark_wolf'
  | 'forest_beast'
  | 'ancient_guardian'
  | 'world_boss';

export type MonsterAIState = 'idle' | 'patrol' | 'chase' | 'attack' | 'dead';

export interface MonsterSnapshot {
  id: string;
  monsterType: MonsterTypeId;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  aiState: MonsterAIState;
  targetPlayerId: string | null;
  zoneId: ZoneId;
}

export interface PlayerSnapshot {
  id: string;
  username: string;
  level: number;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  animState: AnimationState;
  weaponLevel: number;
  weaponType: string;
  appearance: PlayerAppearance;
  lastProcessedSeq?: number;
}

export interface FullPlayerState extends PlayerSnapshot {
  userId: string;
  exp: number;
  requiredExp: number;
  attack: number;
  defense: number;
  moveSpeed: number;
  currency: number;
  weapon: WeaponState;
  inventory: InventoryItemDTO[];
  quests: QuestProgressDTO[];
}

export type ZoneId =
  | 'greenfield'
  | 'whispering_forest'
  | 'goblin_valley'
  | 'ancient_ruins'
  | 'dark_mountain'
  | 'dragon_territory';

export interface ZoneDefinition {
  id: ZoneId;
  name: string;
  recommendedLevel: number;
  center: Vec3;
  radius: number;
  isSafeZone?: boolean;
  description: string;
  color: string;
}

export interface QuestProgressDTO {
  questId: string;
  name: string;
  description: string;
  requiredLevel: number;
  targetMonsterType: MonsterTypeId;
  targetCount: number;
  progress: number;
  completed: boolean;
  claimed: boolean;
  rewardExp: number;
  rewardCurrency: number;
}

export interface DamageEvent {
  attackerId: string;
  attackerType: 'player' | 'monster';
  targetId: string;
  targetType: 'player' | 'monster';
  amount: number;
  isCrit: boolean;
  x: number;
  y: number;
  z: number;
  targetHp: number;
  targetMaxHp: number;
}

export interface LevelUpEvent {
  playerId: string;
  username: string;
  newLevel: number;
  newMaxHp: number;
  newAttack: number;
  newDefense: number;
  exp: number;
  requiredExp: number;
}

export interface LootDropEvent {
  playerId: string;
  expGained: number;
  currencyGained: number;
  items: { itemId: string; name: string; quantity: number; icon: string }[];
}

export interface LeaderboardEntry {
  playerId: string;
  username: string;
  level: number;
  weaponLevel: number;
  online: boolean;
}

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  timestamp: number;
  channel: 'global' | 'system';
}
