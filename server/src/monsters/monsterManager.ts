import {
  MONSTER_SPAWNS,
  MONSTER_TEMPLATES,
  SAFE_ZONE_CENTER,
  SAFE_ZONE_RADIUS,
  type MonsterAIState,
  type MonsterSnapshot,
  type MonsterTypeId,
  type ZoneId,
} from '@fantasy-realms/shared';
import type { ActivePlayer } from '../players/playerManager';

export interface ActiveMonster {
  id: string;
  monsterType: MonsterTypeId;
  name: string;
  level: number;
  hp: number;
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
  spawnX: number;
  spawnZ: number;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  aiState: MonsterAIState;
  targetPlayerId: string | null;
  zoneId: ZoneId;
  patrolTargetX: number;
  patrolTargetZ: number;
  nextPatrolAt: number;
  lastAttackAt: number;
  respawnAt: number;
}

export interface MonsterAttackEvent {
  monster: ActiveMonster;
  targetPlayer: ActivePlayer;
}

export class MonsterManager {
  private monsters = new Map<string, ActiveMonster>();

  constructor() {
    this.initMonsters();
  }

  private initMonsters(): void {
    const now = Date.now();
    for (const spawn of MONSTER_SPAWNS) {
      const tpl = MONSTER_TEMPLATES[spawn.type];
      this.monsters.set(spawn.id, {
        id: spawn.id,
        monsterType: spawn.type,
        name: tpl.name,
        level: tpl.level,
        hp: tpl.maxHp,
        maxHp: tpl.maxHp,
        attack: tpl.attack,
        defense: tpl.defense,
        moveSpeed: tpl.moveSpeed,
        expReward: tpl.expReward,
        goldMin: tpl.goldMin,
        goldMax: tpl.goldMax,
        respawnTimeMs: tpl.respawnTimeMs,
        aggroRange: tpl.aggroRange,
        attackRange: tpl.attackRange,
        attackCooldownMs: tpl.attackCooldownMs,
        spawnX: spawn.x,
        spawnZ: spawn.z,
        x: spawn.x,
        y: 0,
        z: spawn.z,
        rotationY: Math.random() * Math.PI * 2,
        aiState: 'idle',
        targetPlayerId: null,
        zoneId: spawn.zoneId,
        patrolTargetX: spawn.x,
        patrolTargetZ: spawn.z,
        nextPatrolAt: now + 1500 + Math.random() * 3000,
        lastAttackAt: 0,
        respawnAt: 0,
      });
    }
  }

  getAll(): ActiveMonster[] {
    return Array.from(this.monsters.values());
  }

  getById(id: string): ActiveMonster | undefined {
    return this.monsters.get(id);
  }

  getSnapshots(): MonsterSnapshot[] {
    return this.getAll().map((m) => this.toSnapshot(m));
  }

  toSnapshot(m: ActiveMonster): MonsterSnapshot {
    return {
      id: m.id,
      monsterType: m.monsterType,
      name: m.name,
      level: m.level,
      hp: m.hp,
      maxHp: m.maxHp,
      x: Number(m.x.toFixed(2)),
      y: m.y,
      z: Number(m.z.toFixed(2)),
      rotationY: Number(m.rotationY.toFixed(2)),
      aiState: m.aiState,
      targetPlayerId: m.targetPlayerId,
      zoneId: m.zoneId,
    };
  }

  private isInSafeZone(x: number, z: number): boolean {
    return Math.hypot(x - SAFE_ZONE_CENTER.x, z - SAFE_ZONE_CENTER.z) < SAFE_ZONE_RADIUS;
  }

  updateAI(
    dtMs: number,
    players: ActivePlayer[],
  ): { respawned: MonsterSnapshot[]; attacks: MonsterAttackEvent[] } {
    const now = Date.now();
    const dtSec = dtMs / 1000;
    const respawned: MonsterSnapshot[] = [];
    const attacks: MonsterAttackEvent[] = [];
    const playerMap = new Map(players.map((p) => [p.id, p]));

    for (const m of this.monsters.values()) {
      if (m.aiState === 'dead') {
        if (now >= m.respawnAt) {
          m.hp = m.maxHp;
          m.x = m.spawnX;
          m.z = m.spawnZ;
          m.aiState = 'idle';
          m.targetPlayerId = null;
          m.nextPatrolAt = now + 2000;
          respawned.push(this.toSnapshot(m));
        }
        continue;
      }

      // Validate current target
      let target = m.targetPlayerId ? playerMap.get(m.targetPlayerId) : undefined;
      if (
        !target ||
        target.hp <= 0 ||
        target.y > 4 ||
        this.isInSafeZone(target.x, target.z) ||
        Math.hypot(target.x - m.spawnX, target.z - m.spawnZ) > 32
      ) {
        m.targetPlayerId = null;
        target = undefined;
      }

      // Acquire nearest target if none
      if (!target) {
        let bestDist = m.aggroRange;
        for (const p of players) {
          if (p.hp <= 0 || p.y > 4 || this.isInSafeZone(p.x, p.z)) continue;
          const dist = Math.hypot(p.x - m.x, p.z - m.z);
          if (dist < bestDist) {
            bestDist = dist;
            target = p;
          }
        }
        if (target) {
          m.targetPlayerId = target.id;
        }
      }

      if (target) {
        const dx = target.x - m.x;
        const dz = target.z - m.z;
        const dist = Math.hypot(dx, dz);
        m.rotationY = Math.atan2(dx, dz);

        if (dist <= m.attackRange) {
          m.aiState = 'attack';
          if (now - m.lastAttackAt >= m.attackCooldownMs) {
            m.lastAttackAt = now;
            attacks.push({ monster: m, targetPlayer: target });
          }
        } else {
          m.aiState = 'chase';
          const step = Math.min(dist - m.attackRange * 0.7, m.moveSpeed * dtSec);
          if (step > 0) {
            const nx = m.x + (dx / dist) * step;
            const nz = m.z + (dz / dist) * step;
            if (!this.isInSafeZone(nx, nz)) {
              m.x = nx;
              m.z = nz;
            }
          }
        }
      } else {
        // Patrol / Idle near spawn
        const distToPatrol = Math.hypot(m.patrolTargetX - m.x, m.patrolTargetZ - m.z);
        if (distToPatrol > 0.4) {
          m.aiState = 'patrol';
          const dx = m.patrolTargetX - m.x;
          const dz = m.patrolTargetZ - m.z;
          m.rotationY = Math.atan2(dx, dz);
          const step = Math.min(distToPatrol, m.moveSpeed * 0.5 * dtSec);
          m.x += (dx / distToPatrol) * step;
          m.z += (dz / distToPatrol) * step;
        } else {
          m.aiState = 'idle';
          if (now >= m.nextPatrolAt) {
            const angle = Math.random() * Math.PI * 2;
            const r = 2 + Math.random() * 6;
            const px = m.spawnX + Math.cos(angle) * r;
            const pz = m.spawnZ + Math.sin(angle) * r;
            if (!this.isInSafeZone(px, pz)) {
              m.patrolTargetX = px;
              m.patrolTargetZ = pz;
            }
            m.nextPatrolAt = now + 2500 + Math.random() * 3500;
          }
        }
      }
    }

    return { respawned, attacks };
  }
}
