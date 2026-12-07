import type {
  AnimationState,
  ChatMessage,
  DamageEvent,
  FullPlayerState,
  InventoryItemDTO,
  LeaderboardEntry,
  LevelUpEvent,
  LootDropEvent,
  MonsterSnapshot,
  PlayerSnapshot,
  QuestProgressDTO,
  WeaponState,
} from './game';

export interface MoveInputPayload {
  x: number;
  y: number;
  z: number;
  rotationY: number;
  animState: AnimationState;
  seq: number;
  clientTime: number;
}

export interface AttackPayload {
  targetMonsterId?: string;
  facingRotationY: number;
}

export interface WorldInitPayload {
  self: FullPlayerState;
  players: PlayerSnapshot[];
  monsters: MonsterSnapshot[];
  serverTime: number;
  tickRate: number;
}

export interface WorldSnapshotPayload {
  players: PlayerSnapshot[];
  monsters: MonsterSnapshot[];
  serverTime: number;
}

export interface ClientToServerEvents {
  'player:move': (payload: MoveInputPayload) => void;
  'player:attack': (payload: AttackPayload) => void;
  'player:skill': (payload: AttackPayload) => void;
  'player:dodge': (payload: { rotationY: number }) => void;
  'player:respawn': () => void;
  'weapon:upgrade': () => void;
  'inventory:use': (payload: { itemId: string }) => void;
  'inventory:delete': (payload: { itemId: string; quantity: number }) => void;
  'quest:accept': (payload: { questId: string }) => void;
  'quest:claim': (payload: { questId: string }) => void;
  'chat:send': (payload: { text: string }) => void;
  'ping:measure': (payload: { clientSentAt: number }) => void;
}

export interface ServerToClientEvents {
  'world:init': (payload: WorldInitPayload) => void;
  'world:snapshot': (payload: WorldSnapshotPayload) => void;
  'player:joined': (payload: PlayerSnapshot) => void;
  'player:left': (payload: { playerId: string }) => void;
  'player:stats': (payload: Partial<FullPlayerState>) => void;
  'player:levelup': (payload: LevelUpEvent) => void;
  'player:respawned': (payload: { playerId: string; hp: number; maxHp: number; x: number; y: number; z: number }) => void;
  'combat:damage': (payload: DamageEvent) => void;
  'combat:action': (payload: { playerId: string; action: 'attack' | 'skill' | 'dodge'; rotationY: number }) => void;
  'monster:death': (payload: { monsterId: string; killerId: string }) => void;
  'monster:respawn': (payload: MonsterSnapshot) => void;
  'loot:received': (payload: LootDropEvent) => void;
  'weapon:upgraded': (payload: {
    success: boolean;
    weapon: WeaponState;
    currency: number;
    message: string;
  }) => void;
  'inventory:update': (payload: { inventory: InventoryItemDTO[] }) => void;
  'quest:update': (payload: { quests: QuestProgressDTO[] }) => void;
  'leaderboard:update': (payload: { entries: LeaderboardEntry[] }) => void;
  'chat:message': (payload: ChatMessage) => void;
  'pong:measure': (payload: { clientSentAt: number; serverTime: number }) => void;
  'error:toast': (payload: { message: string }) => void;
}
