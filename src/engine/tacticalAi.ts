import {
  findNearestWalkableCell,
  findPath,
  gridToWorldX,
  gridToWorldZ,
  isWalkableTerrainPoint,
  type NavGrid,
  type WorldPoint2D,
} from './pathfinding';
import {
  computeTorchWarmthBonus,
  computeUnitSpeedMultiplier,
  getRiverCenterX,
  type DestructibleCoverState,
  type TimeOfDayKind,
  type WeatherKind,
} from './simulation';
import type { CharacterId, SquadStance } from './r2Characters';

export type EnemyArchetype = 'shambler' | 'stalker' | 'colossus';
export type EnemyAiPhase = 'seek' | 'flank' | 'windup' | 'active' | 'recover' | 'ko';
export type NpcUtilityState = 'patrol' | 'engage' | 'take-cover' | 'seek-warmth' | 'evade-slam';

export const MAX_CONCURRENT_ATTACK_TOKENS = 3;
export const MAX_ACTIVE_ENEMIES = 12;

export interface EnemyUnitState {
  id: string;
  archetype: EnemyArchetype;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  hp: number;
  maxHp: number;
  baseSpeed: number;
  radius: number;
  attackRange: number;
  telegraphRadius: number;
  windupDuration: number;
  activeDuration: number;
  recoverDuration: number;
  aiPhase: EnemyAiPhase;
  phaseTimer: number;
  koTimer: number;
  hitFlashTimer: number;
  attackTargetId: string | null;
  attackTargetKind: 'npc' | 'cover' | 'bastion' | null;
  attackImpactApplied: boolean;
  path: WorldPoint2D[];
  pathIndex: number;
  repathTimer: number;
  lungeDirX: number;
  lungeDirZ: number;
  alive: boolean;
}

export interface NpcManualOrder {
  type: 'move' | 'hold' | 'attack';
  x: number;
  z: number;
  targetEnemyId?: string | null;
}

export interface NpcAgentState {
  id: CharacterId;
  x: number;
  z: number;
  facing: number;
  baseSpeed: number;
  lastSpeedMult: number;
  waypoints: ReadonlyArray<readonly [number, number]>;
  waypointIdx: number;
  pauseTimer: number;
  isMoving: boolean;
  aiState: NpcUtilityState;
  targetEnemyId: string | null;
  coverId: string | null;
  fireCooldown: number;
  repathTimer: number;
  path: WorldPoint2D[];
  pathIndex: number;
  inCombatPose: boolean;
  knockbackVx: number;
  knockbackVz: number;
  manualOrder?: NpcManualOrder | null;
}

export interface TorchWarmthSource {
  id: string;
  x: number;
  z: number;
  lit: boolean;
  radius?: number;
}

export interface NpcShotEvent {
  shooterId: CharacterId;
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  targetEnemyId: string;
  damage: number;
  isRifle: boolean;
}

export interface EnemyStrikeEvent {
  enemyId: string;
  archetype: EnemyArchetype;
  x: number;
  z: number;
  radius: number;
  coverDamage: Array<{ coverId: string; damage: number }>;
  isHeavySlam: boolean;
}

export interface TacticalStepInput {
  dt: number;
  elapsed: number;
  navGrid: NavGrid;
  enemies: EnemyUnitState[];
  npcs: NpcAgentState[];
  covers: ReadonlyArray<DestructibleCoverState>;
  torches: ReadonlyArray<TorchWarmthSource>;
  stance: SquadStance;
  tempC: number;
  weather: WeatherKind;
  timeOfDay: TimeOfDayKind;
}

export interface TacticalStepResult {
  shotsFired: NpcShotEvent[];
  enemyStrikes: EnemyStrikeEvent[];
  eliminatedNow: number;
  avgUnitSpeedMult: number;
}

interface ArchetypeConfig {
  maxHp: number;
  baseSpeed: number;
  radius: number;
  attackRange: number;
  telegraphRadius: number;
  windupDuration: number;
  activeDuration: number;
  recoverDuration: number;
}

export const ENEMY_ARCHETYPE_CONFIG: Record<EnemyArchetype, ArchetypeConfig> = {
  shambler: {
    maxHp: 90,
    baseSpeed: 2.15,
    radius: 0.55,
    attackRange: 1.9,
    telegraphRadius: 1.35,
    windupDuration: 0.42,
    activeDuration: 0.2,
    recoverDuration: 0.85,
  },
  stalker: {
    maxHp: 68,
    baseSpeed: 3.2,
    radius: 0.48,
    attackRange: 2.75,
    telegraphRadius: 1.65,
    windupDuration: 0.46,
    activeDuration: 0.24,
    recoverDuration: 0.72,
  },
  colossus: {
    maxHp: 310,
    baseSpeed: 1.48,
    radius: 1.05,
    attackRange: 3.7,
    telegraphRadius: 4.2,
    windupDuration: 0.68,
    activeDuration: 0.28,
    recoverDuration: 1.25,
  },
};

const BASTION_X = 17.5;
const BASTION_Z = -3.5;

const BRIDGE_X = getRiverCenterX(-4.0);

const WAVE_SPAWN_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [-24.5, -5.5], // West road beyond bridge
  [-21.5, 8.5],  // Southwest snow ridge
  [-18.0, -17.5], // Northwest pine approach
  [BRIDGE_X - 11.5, -3.5], // Bridge west apron
  [4.5, -19.5],  // Northern gorge road
  [33.5, -8.0],  // Eastern forest flank
  [-28.0, 1.5],  // Far west convoy overlook
  [27.5, 4.5],   // Southeast timberline
];

let enemySeq = 1;

export function createEnemyUnit(
  archetype: EnemyArchetype,
  x: number,
  z: number,
  navGrid?: NavGrid,
): EnemyUnitState {
  const cfg = ENEMY_ARCHETYPE_CONFIG[archetype];
  let spawnX = x;
  let spawnZ = z;
  if (navGrid) {
    const cell = findNearestWalkableCell(navGrid, x, z, true, 8);
    if (cell) {
      spawnX = gridToWorldX(navGrid, cell.gx);
      spawnZ = gridToWorldZ(navGrid, cell.gz);
    }
  }

  return {
    id: `enemy-${archetype}-${enemySeq++}`,
    archetype,
    x: spawnX,
    z: spawnZ,
    vx: 0,
    vz: 0,
    facing: Math.atan2(10 - spawnX, -2 - spawnZ),
    hp: cfg.maxHp,
    maxHp: cfg.maxHp,
    baseSpeed: cfg.baseSpeed,
    radius: cfg.radius,
    attackRange: cfg.attackRange,
    telegraphRadius: cfg.telegraphRadius,
    windupDuration: cfg.windupDuration,
    activeDuration: cfg.activeDuration,
    recoverDuration: cfg.recoverDuration,
    aiPhase: archetype === 'stalker' ? 'flank' : 'seek',
    phaseTimer: 0,
    koTimer: 0,
    hitFlashTimer: 0,
    attackTargetId: null,
    attackTargetKind: null,
    attackImpactApplied: false,
    path: [],
    pathIndex: 0,
    repathTimer: 0,
    lungeDirX: 0,
    lungeDirZ: 1,
    alive: true,
  };
}

export function spawnEnemyWave(
  waveNumber: number,
  navGrid: NavGrid,
  existingEnemies: EnemyUnitState[],
): EnemyUnitState[] {
  const living = existingEnemies.filter((e) => e.alive && e.aiPhase !== 'ko').length;
  const availableSlots = Math.max(0, MAX_ACTIVE_ENEMIES - living);
  if (availableSlots <= 0) return [];

  const desiredCount = Math.min(availableSlots, Math.min(8, 4 + waveNumber));
  const spawned: EnemyUnitState[] = [];

  for (let i = 0; i < desiredCount; i++) {
    let archetype: EnemyArchetype = 'shambler';
    if (i === desiredCount - 1 || (waveNumber >= 2 && i === 2)) {
      archetype = 'colossus';
    } else if (i % 3 === 1) {
      archetype = 'stalker';
    }

    const anchor = WAVE_SPAWN_ANCHORS[(waveNumber * 3 + i) % WAVE_SPAWN_ANCHORS.length];
    const jitterX = Math.sin(waveNumber * 2.1 + i * 1.7) * 1.4;
    const jitterZ = Math.cos(waveNumber * 1.3 + i * 2.3) * 1.4;
    const unit = createEnemyUnit(archetype, anchor[0] + jitterX, anchor[1] + jitterZ, navGrid);
    spawned.push(unit);
    existingEnemies.push(unit);
  }

  return spawned;
}

export function resolveEnemySpeedModifier(
  archetype: EnemyArchetype,
  timeOfDay: TimeOfDayKind,
  weather: WeatherKind,
): number {
  if (archetype === 'stalker') {
    const nightBoost = timeOfDay === 'night' ? 1.24 : timeOfDay === 'morning' ? 1.08 : 1.0;
    const mistBoost = weather === 'blizzard' ? 1.12 : 1.0;
    return nightBoost * mistBoost;
  }
  if (archetype === 'shambler') {
    return weather === 'blizzard' ? 0.9 : 1.0;
  }
  return 1.0;
}

export function getWeaponProfileForStance(stance: SquadStance): {
  range: number;
  damage: number;
  cooldown: number;
  isRifle: boolean;
} {
  switch (stance) {
    case 'rifle':
      return { range: 15.0, damage: 29, cooldown: 0.72, isRifle: true };
    case 'crouch':
      return { range: 13.5, damage: 26, cooldown: 0.84, isRifle: true };
    case 'pistol':
      return { range: 10.5, damage: 22, cooldown: 0.62, isRifle: false };
    case 'patrol':
    default:
      return { range: 12.2, damage: 24, cooldown: 0.78, isRifle: true };
  }
}

function clampAngleDiff(diff: number): number {
  let d = diff;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function lerpAngle(current: number, target: number, alpha: number): number {
  const diff = clampAngleDiff(target - current);
  return current + diff * Math.max(0, Math.min(1, alpha));
}

function moveAlongPath(
  navGrid: NavGrid,
  x: number,
  z: number,
  path: WorldPoint2D[],
  pathIndex: number,
  stepDist: number,
  treatCoversAsBlocked: boolean,
): { x: number; z: number; pathIndex: number; moved: boolean; dirX: number; dirZ: number } {
  let curIdx = pathIndex;
  while (curIdx < path.length) {
    const wp = path[curIdx];
    if (Math.hypot(wp.x - x, wp.z - z) < 0.55) {
      curIdx += 1;
    } else {
      break;
    }
  }
  if (curIdx >= path.length) {
    return { x, z, pathIndex: curIdx, moved: false, dirX: 0, dirZ: 0 };
  }

  const wp = path[curIdx];
  const dx = wp.x - x;
  const dz = wp.z - z;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-4) {
    return { x, z, pathIndex: curIdx, moved: false, dirX: 0, dirZ: 0 };
  }

  const move = Math.min(dist, stepDist);
  const ux = dx / dist;
  const uz = dz / dist;
  const nx = x + ux * move;
  const nz = z + uz * move;

  if (isWalkableTerrainPoint(nx, nz)) {
    return { x: nx, z: nz, pathIndex: curIdx, moved: move > 1e-4, dirX: ux, dirZ: uz };
  }

  // Fallback recovery toward nearest walkable cell if nudged near cliff/water edge
  const safe = findNearestWalkableCell(navGrid, nx, nz, treatCoversAsBlocked, 4);
  if (safe) {
    const sx = gridToWorldX(navGrid, safe.gx);
    const sz = gridToWorldZ(navGrid, safe.gz);
    const sdx = sx - x;
    const sdz = sz - z;
    const sdist = Math.hypot(sdx, sdz);
    if (sdist > 1e-3) {
      const m = Math.min(sdist, stepDist);
      return {
        x: x + (sdx / sdist) * m,
        z: z + (sdz / sdist) * m,
        pathIndex: curIdx,
        moved: true,
        dirX: sdx / sdist,
        dirZ: sdz / sdist,
      };
    }
  }

  return { x, z, pathIndex: curIdx, moved: false, dirX: ux, dirZ: uz };
}

function selectEnemyObjective(
  enemy: EnemyUnitState,
  npcs: ReadonlyArray<NpcAgentState>,
  covers: ReadonlyArray<DestructibleCoverState>,
): { targetX: number; targetZ: number; targetId: string | null; targetKind: 'npc' | 'cover' | 'bastion'; dist: number } {
  let nearestNpc: NpcAgentState | null = null;
  let nearestNpcDist = Infinity;
  for (const n of npcs) {
    const d = Math.hypot(n.x - enemy.x, n.z - enemy.z);
    if (d < nearestNpcDist) {
      nearestNpcDist = d;
      nearestNpc = n;
    }
  }

  let nearestCover: DestructibleCoverState | null = null;
  let nearestCoverDist = Infinity;
  for (const c of covers) {
    if (c.status === 'destroyed') continue;
    const d = Math.hypot(c.x - enemy.x, c.z - enemy.z);
    if (d < nearestCoverDist) {
      nearestCoverDist = d;
      nearestCover = c;
    }
  }

  if (enemy.archetype === 'colossus') {
    // Colossus prioritizes fortifications first, then Command Lighthouse bastion
    if (nearestCover && nearestCoverDist < 24) {
      return {
        targetX: nearestCover.x,
        targetZ: nearestCover.z,
        targetId: nearestCover.id,
        targetKind: 'cover',
        dist: nearestCoverDist,
      };
    }
    if (nearestNpc && nearestNpcDist < 9) {
      return {
        targetX: nearestNpc.x,
        targetZ: nearestNpc.z,
        targetId: nearestNpc.id,
        targetKind: 'npc',
        dist: nearestNpcDist,
      };
    }
    return {
      targetX: BASTION_X,
      targetZ: BASTION_Z,
      targetId: 'lighthouse-bastion',
      targetKind: 'bastion',
      dist: Math.hypot(BASTION_X - enemy.x, BASTION_Z - enemy.z),
    };
  }

  if (enemy.archetype === 'stalker') {
    if (nearestNpc) {
      return {
        targetX: nearestNpc.x,
        targetZ: nearestNpc.z,
        targetId: nearestNpc.id,
        targetKind: 'npc',
        dist: nearestNpcDist,
      };
    }
  }

  // Shambler: engage close NPC or breach nearest barricade obstructing approach
  if (nearestCover && (!nearestNpc || nearestCoverDist + 2.5 < nearestNpcDist)) {
    return {
      targetX: nearestCover.x,
      targetZ: nearestCover.z,
      targetId: nearestCover.id,
      targetKind: 'cover',
      dist: nearestCoverDist,
    };
  }
  if (nearestNpc) {
    return {
      targetX: nearestNpc.x,
      targetZ: nearestNpc.z,
      targetId: nearestNpc.id,
      targetKind: 'npc',
      dist: nearestNpcDist,
    };
  }
  return {
    targetX: BASTION_X,
    targetZ: BASTION_Z,
    targetId: 'lighthouse-bastion',
    targetKind: 'bastion',
    dist: Math.hypot(BASTION_X - enemy.x, BASTION_Z - enemy.z),
  };
}

export function stepTacticalAi(input: TacticalStepInput): TacticalStepResult {
  const {
    dt,
    navGrid,
    enemies,
    npcs,
    covers,
    torches,
    stance,
    tempC,
    weather,
    timeOfDay,
  } = input;

  const shotsFired: NpcShotEvent[] = [];
  const enemyStrikes: EnemyStrikeEvent[] = [];
  let eliminatedNow = 0;

  // Count how many enemies currently occupy the attack token pool
  let activeAttackTokens = 0;
  for (const e of enemies) {
    if (e.alive && (e.aiPhase === 'windup' || e.aiPhase === 'active')) {
      activeAttackTokens += 1;
    }
  }

  // 1. Update Enemy Pathfinding AI & Telegraph FSM
  for (const enemy of enemies) {
    if (!enemy.alive) continue;

    if (enemy.hitFlashTimer > 0) {
      enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);
    }

    // Immediate KO transition if health depleted
    if (enemy.hp <= 0 && enemy.aiPhase !== 'ko') {
      if (enemy.aiPhase === 'windup' || enemy.aiPhase === 'active') {
        activeAttackTokens = Math.max(0, activeAttackTokens - 1);
      }
      enemy.aiPhase = 'ko';
      enemy.koTimer = 0.42;
      enemy.vx = 0;
      enemy.vz = 0;
      eliminatedNow += 1;
      continue;
    }

    if (enemy.aiPhase === 'ko') {
      enemy.koTimer -= dt;
      if (enemy.koTimer <= 0) {
        enemy.alive = false;
      }
      continue;
    }

    const objective = selectEnemyObjective(enemy, npcs, covers);
    const dxObj = objective.targetX - enemy.x;
    const dzObj = objective.targetZ - enemy.z;
    const objDist = Math.hypot(dxObj, dzObj);

    if (enemy.aiPhase === 'windup') {
      enemy.phaseTimer -= dt;
      if (objDist > 0.05) {
        enemy.facing = lerpAngle(enemy.facing, Math.atan2(dxObj, dzObj), dt * 10);
      }
      if (enemy.phaseTimer <= 0) {
        enemy.aiPhase = 'active';
        enemy.phaseTimer = enemy.activeDuration;
        enemy.attackImpactApplied = false;
        if (objDist > 0.05) {
          enemy.lungeDirX = dxObj / objDist;
          enemy.lungeDirZ = dzObj / objDist;
        }
      }
      continue;
    }

    if (enemy.aiPhase === 'active') {
      enemy.phaseTimer -= dt;

      // Stalker leaps forward during active pounce
      if (enemy.archetype === 'stalker') {
        const leapStep = 8.2 * dt;
        const lx = enemy.x + enemy.lungeDirX * leapStep;
        const lz = enemy.z + enemy.lungeDirZ * leapStep;
        if (isWalkableTerrainPoint(lx, lz)) {
          enemy.x = lx;
          enemy.z = lz;
        }
      }

      if (!enemy.attackImpactApplied) {
        enemy.attackImpactApplied = true;
        const hitX =
          enemy.archetype === 'colossus'
            ? enemy.x + Math.sin(enemy.facing) * 1.1
            : enemy.x + Math.sin(enemy.facing) * 0.7;
        const hitZ =
          enemy.archetype === 'colossus'
            ? enemy.z + Math.cos(enemy.facing) * 1.1
            : enemy.z + Math.cos(enemy.facing) * 0.7;

        const coverHits: Array<{ coverId: string; damage: number }> = [];
        const baseCoverDmg =
          enemy.archetype === 'colossus' ? 38 : enemy.archetype === 'shambler' ? 16 : 10;
        const hitRadius = enemy.telegraphRadius;

        for (const cov of covers) {
          if (cov.status === 'destroyed') continue;
          if (Math.hypot(cov.x - hitX, cov.z - hitZ) <= hitRadius + 0.9) {
            coverHits.push({ coverId: cov.id, damage: baseCoverDmg });
          }
        }

        // Push back survivor NPCs caught inside active strike zone
        for (const npc of npcs) {
          const ndx = npc.x - hitX;
          const ndz = npc.z - hitZ;
          const ndist = Math.hypot(ndx, ndz);
          if (ndist <= hitRadius) {
            const pushStrength = enemy.archetype === 'colossus' ? 7.5 : 4.2;
            const px = ndist > 0.05 ? ndx / ndist : Math.sin(enemy.facing);
            const pz = ndist > 0.05 ? ndz / ndist : Math.cos(enemy.facing);
            npc.knockbackVx += px * pushStrength;
            npc.knockbackVz += pz * pushStrength;
          }
        }

        enemyStrikes.push({
          enemyId: enemy.id,
          archetype: enemy.archetype,
          x: hitX,
          z: hitZ,
          radius: hitRadius,
          coverDamage: coverHits,
          isHeavySlam: enemy.archetype === 'colossus',
        });
      }

      if (enemy.phaseTimer <= 0) {
        activeAttackTokens = Math.max(0, activeAttackTokens - 1);
        enemy.aiPhase = 'recover';
        enemy.phaseTimer = enemy.recoverDuration;
      }
      continue;
    }

    if (enemy.aiPhase === 'recover') {
      enemy.phaseTimer -= dt;
      if (enemy.phaseTimer <= 0) {
        enemy.aiPhase = enemy.archetype === 'stalker' ? 'flank' : 'seek';
      }
      continue;
    }

    // Movement Phase ('seek' or 'flank')
    // Check attack trigger distance + attack token pool
    const strikeTrigger = enemy.attackRange + (objective.targetKind === 'cover' ? 0.9 : 0);
    if (objDist <= strikeTrigger && activeAttackTokens < MAX_CONCURRENT_ATTACK_TOKENS) {
      activeAttackTokens += 1;
      enemy.aiPhase = 'windup';
      enemy.phaseTimer = enemy.windupDuration;
      enemy.attackTargetId = objective.targetId;
      enemy.attackTargetKind = objective.targetKind;
      enemy.attackImpactApplied = false;
      enemy.vx = 0;
      enemy.vz = 0;
      continue;
    }

    // Recompute A* path periodically
    enemy.repathTimer -= dt;
    if (enemy.repathTimer <= 0 || enemy.pathIndex >= enemy.path.length) {
      enemy.repathTimer = enemy.archetype === 'stalker' ? 0.55 : 0.85;

      let goalX = objective.targetX;
      let goalZ = objective.targetZ;

      // Stalker flanks around the target's lateral perpendicular when > 7.5m away
      if (enemy.archetype === 'stalker' && objDist > 7.5) {
        enemy.aiPhase = 'flank';
        const ux = dxObj / Math.max(0.01, objDist);
        const uz = dzObj / Math.max(0.01, objDist);
        const sideSign = enemy.id.charCodeAt(enemy.id.length - 1) % 2 === 0 ? 1 : -1;
        const flankX = objective.targetX - uz * 6.5 * sideSign - ux * 2.0;
        const flankZ = objective.targetZ + ux * 6.5 * sideSign - uz * 2.0;
        const flankCell = findNearestWalkableCell(navGrid, flankX, flankZ, true, 5);
        if (flankCell) {
          goalX = gridToWorldX(navGrid, flankCell.gx);
          goalZ = gridToWorldZ(navGrid, flankCell.gz);
        }
      } else {
        enemy.aiPhase = 'seek';
      }

      // Colossus treats covers as soft-weighted obstacles it will smash through if needed
      const treatCovers = enemy.archetype !== 'colossus';
      enemy.path = findPath(navGrid, enemy.x, enemy.z, goalX, goalZ, {
        treatCoversAsBlocked: treatCovers,
        smooth: true,
        maxExpansions: 1600,
      });
      enemy.pathIndex = 0;
    }

    const speedMod = resolveEnemySpeedModifier(enemy.archetype, timeOfDay, weather);
    const step = enemy.baseSpeed * speedMod * dt;
    const moved = moveAlongPath(
      navGrid,
      enemy.x,
      enemy.z,
      enemy.path,
      enemy.pathIndex,
      step,
      enemy.archetype !== 'colossus',
    );
    enemy.x = moved.x;
    enemy.z = moved.z;
    enemy.pathIndex = moved.pathIndex;

    // Boid separation steering against other active enemies
    let sepX = 0;
    let sepZ = 0;
    for (const other of enemies) {
      if (other === enemy || !other.alive || other.aiPhase === 'ko') continue;
      const sdx = enemy.x - other.x;
      const sdz = enemy.z - other.z;
      const sdist = Math.hypot(sdx, sdz);
      const minGap = enemy.radius + other.radius + 0.45;
      if (sdist > 1e-4 && sdist < minGap) {
        const push = ((minGap - sdist) / minGap) * 1.4 * dt;
        sepX += (sdx / sdist) * push;
        sepZ += (sdz / sdist) * push;
      }
    }
    if (sepX !== 0 || sepZ !== 0) {
      const sx = enemy.x + sepX;
      const sz = enemy.z + sepZ;
      if (isWalkableTerrainPoint(sx, sz)) {
        enemy.x = sx;
        enemy.z = sz;
      }
    }

    if (moved.moved) {
      enemy.vx = moved.dirX * enemy.baseSpeed * speedMod;
      enemy.vz = moved.dirZ * enemy.baseSpeed * speedMod;
      enemy.facing = lerpAngle(enemy.facing, Math.atan2(moved.dirX, moved.dirZ), dt * 9);
    } else if (objDist > 0.1) {
      enemy.facing = lerpAngle(enemy.facing, Math.atan2(dxObj, dzObj), dt * 6);
    }
  }

  // 2. Update Intelligent Survivor NPC AI (Utility Brain + A* Pathfinding + Combat)
  const weapon = getWeaponProfileForStance(stance);
  const stanceSpeedFactor = stance === 'crouch' ? 0.56 : 1.0;
  const visionRadius = timeOfDay === 'night' ? 19.5 : 22.5;
  let speedSum = 0;

  for (const npc of npcs) {
    // Apply decaying knockback first if struck
    if (Math.hypot(npc.knockbackVx, npc.knockbackVz) > 0.05) {
      const kx = npc.x + npc.knockbackVx * dt;
      const kz = npc.z + npc.knockbackVz * dt;
      if (isWalkableTerrainPoint(kx, kz)) {
        npc.x = kx;
        npc.z = kz;
      }
      const damp = Math.exp(-8.5 * dt);
      npc.knockbackVx *= damp;
      npc.knockbackVz *= damp;
    }

    const warmthBonus = computeTorchWarmthBonus(npc.x, npc.z, torches);
    const speedMult = computeUnitSpeedMultiplier(tempC, weather, warmthBonus);
    npc.lastSpeedMult = speedMult;
    speedSum += speedMult;

    if (npc.fireCooldown > 0) {
      npc.fireCooldown = Math.max(0, npc.fireCooldown - dt);
    }

    // Priority 1: Check active enemy slam / pounce telegraph rings
    let dangerEnemy: EnemyUnitState | null = null;
    let dangerDist = Infinity;
    for (const e of enemies) {
      if (!e.alive || e.aiPhase === 'ko') continue;
      if (e.aiPhase === 'windup' || e.aiPhase === 'active') {
        const d = Math.hypot(npc.x - e.x, npc.z - e.z);
        if (d <= e.telegraphRadius + 0.7 && d < dangerDist) {
          dangerDist = d;
          dangerEnemy = e;
        }
      }
    }

    // Find nearest living threat within tactical detection radius
    let nearestThreat: EnemyUnitState | null = null;
    let nearestThreatDist = Infinity;
    for (const e of enemies) {
      if (!e.alive || e.aiPhase === 'ko') continue;
      const d = Math.hypot(e.x - npc.x, e.z - npc.z);
      if (d <= visionRadius && d < nearestThreatDist) {
        nearestThreatDist = d;
        nearestThreat = e;
      }
    }

    const effectiveTemp = tempC + warmthBonus;
    const isColdStrained = effectiveTemp < -8.0 && speedMult < 0.74;
    const hasLitTorch = torches.some((t) => t.lit);

    // Clear manual attack order if target enemy is dead/gone
    if (npc.manualOrder?.type === 'attack') {
      const targetExists = enemies.some(
        (e) => e.id === npc.manualOrder?.targetEnemyId && e.alive && e.aiPhase !== 'ko',
      );
      if (!targetExists) {
        npc.manualOrder = null;
      }
    }

    // Prioritize ordered attack target when in detection/weapon range
    const orderedEnemy =
      npc.manualOrder?.type === 'attack' && npc.manualOrder.targetEnemyId
        ? enemies.find(
            (e) => e.id === npc.manualOrder?.targetEnemyId && e.alive && e.aiPhase !== 'ko',
          ) ?? null
        : null;
    if (orderedEnemy) {
      nearestThreat = orderedEnemy;
      nearestThreatDist = Math.hypot(orderedEnemy.x - npc.x, orderedEnemy.z - npc.z);
    }

    // Decision Evaluation
    let desiredState: NpcUtilityState = 'patrol';
    let goalX = npc.waypoints[npc.waypointIdx][0];
    let goalZ = npc.waypoints[npc.waypointIdx][1];
    let chosenCoverId: string | null = null;
    const activeManual = npc.manualOrder ?? null;

    if (dangerEnemy) {
      desiredState = 'evade-slam';
      const dx = npc.x - dangerEnemy.x;
      const dz = npc.z - dangerEnemy.z;
      const d = Math.hypot(dx, dz) || 1;
      const evadeTargetX = npc.x + (dx / d) * 5.2;
      const evadeTargetZ = npc.z + (dz / d) * 5.2;
      const safeCell = findNearestWalkableCell(navGrid, evadeTargetX, evadeTargetZ, true, 5);
      if (safeCell) {
        goalX = gridToWorldX(navGrid, safeCell.gx);
        goalZ = gridToWorldZ(navGrid, safeCell.gz);
      }
    } else if (activeManual && activeManual.type === 'attack' && orderedEnemy) {
      desiredState = 'engage';
      npc.targetEnemyId = orderedEnemy.id;
      const idealRange = weapon.range * 0.72;
      const dx = npc.x - orderedEnemy.x;
      const dz = npc.z - orderedEnemy.z;
      const d = Math.hypot(dx, dz) || 1;
      goalX = orderedEnemy.x + (dx / d) * idealRange;
      goalZ = orderedEnemy.z + (dz / d) * idealRange;
    } else if (activeManual && (activeManual.type === 'move' || activeManual.type === 'hold')) {
      desiredState = nearestThreat ? 'engage' : 'patrol';
      npc.targetEnemyId = nearestThreat ? nearestThreat.id : null;
      goalX = activeManual.x;
      goalZ = activeManual.z;
    } else if (isColdStrained && hasLitTorch && (!nearestThreat || nearestThreatDist > 6.5)) {
      // Priority 2: Seek warmth at nearest lit torch when freezing
      let bestTorch: TorchWarmthSource | null = null;
      let bestTorchDist = Infinity;
      for (const t of torches) {
        if (!t.lit) continue;
        const d = Math.hypot(t.x - npc.x, t.z - npc.z);
        if (d < bestTorchDist) {
          bestTorchDist = d;
          bestTorch = t;
        }
      }
      if (bestTorch) {
        desiredState = 'seek-warmth';
        const dx = npc.x - bestTorch.x;
        const dz = npc.z - bestTorch.z;
        const d = Math.hypot(dx, dz) || 1;
        goalX = bestTorch.x + (dx / d) * 2.1;
        goalZ = bestTorch.z + (dz / d) * 2.1;
      }
    } else if (nearestThreat) {
      // Priority 3: Tactical Combat ('take-cover' or 'engage' / kiting)
      npc.targetEnemyId = nearestThreat.id;
      if (nearestThreatDist < 4.6) {
        // Kite backward away from close melee rush
        desiredState = 'engage';
        const dx = npc.x - nearestThreat.x;
        const dz = npc.z - nearestThreat.z;
        const d = Math.hypot(dx, dz) || 1;
        const kiteX = npc.x + (dx / d) * 5.8;
        const kiteZ = npc.z + (dz / d) * 5.8;
        const safe = findNearestWalkableCell(navGrid, kiteX, kiteZ, true, 5);
        if (safe) {
          goalX = gridToWorldX(navGrid, safe.gx);
          goalZ = gridToWorldZ(navGrid, safe.gz);
        }
      } else {
        // Evaluate best nearby intact/damaged fortification to shelter behind
        let bestCover: DestructibleCoverState | null = null;
        let bestCoverScore = -Infinity;
        for (const c of covers) {
          if (c.status === 'destroyed') continue;
          const distNpcToCov = Math.hypot(c.x - npc.x, c.z - npc.z);
          const distCovToEnemy = Math.hypot(c.x - nearestThreat.x, c.z - nearestThreat.z);
          if (distNpcToCov > 12.5 || distCovToEnemy < 2.2) continue;
          const rangeFitness = distCovToEnemy <= weapon.range + 1.5 ? 5.0 : -distCovToEnemy * 0.25;
          const score = rangeFitness - distNpcToCov * 0.45 + (c.status === 'intact' ? 2.0 : 0.6);
          if (score > bestCoverScore) {
            bestCoverScore = score;
            bestCover = c;
          }
        }

        if (bestCover && bestCoverScore > 0.5) {
          desiredState = 'take-cover';
          chosenCoverId = bestCover.id;
          // Position on the safe side of cover opposite the threat
          const dx = bestCover.x - nearestThreat.x;
          const dz = bestCover.z - nearestThreat.z;
          const d = Math.hypot(dx, dz) || 1;
          goalX = bestCover.x + (dx / d) * 1.85;
          goalZ = bestCover.z + (dz / d) * 1.85;
        } else {
          desiredState = 'engage';
          // Hold at standoff weapon range
          const idealRange = weapon.range * 0.72;
          const dx = npc.x - nearestThreat.x;
          const dz = npc.z - nearestThreat.z;
          const d = Math.hypot(dx, dz) || 1;
          goalX = nearestThreat.x + (dx / d) * idealRange;
          goalZ = nearestThreat.z + (dz / d) * idealRange;
        }
      }
    } else {
      desiredState = 'patrol';
      npc.targetEnemyId = null;
    }

    const stateChanged = desiredState !== npc.aiState;
    npc.aiState = desiredState;
    npc.coverId = chosenCoverId;

    // Ranged Combat Fire Evaluation (works during engage, take-cover, and even while kiting/evading)
    if (
      nearestThreat &&
      nearestThreatDist <= weapon.range &&
      npc.fireCooldown <= 0
    ) {
      npc.fireCooldown = weapon.cooldown;
      nearestThreat.hp -= weapon.damage;
      nearestThreat.hitFlashTimer = 0.16;
      const tdx = nearestThreat.x - npc.x;
      const tdz = nearestThreat.z - npc.z;
      const td = Math.hypot(tdx, tdz) || 1;
      // Mild stagger push on lighter enemies
      if (nearestThreat.archetype !== 'colossus') {
        const pushX = nearestThreat.x + (tdx / td) * 0.22;
        const pushZ = nearestThreat.z + (tdz / td) * 0.22;
        if (isWalkableTerrainPoint(pushX, pushZ)) {
          nearestThreat.x = pushX;
          nearestThreat.z = pushZ;
        }
      }
      shotsFired.push({
        shooterId: npc.id,
        fromX: npc.x,
        fromZ: npc.z,
        toX: nearestThreat.x,
        toZ: nearestThreat.z,
        targetEnemyId: nearestThreat.id,
        damage: weapon.damage,
        isRifle: weapon.isRifle,
      });
    }

    // Recompute A* path cleanly when goal changes or timer elapses
    npc.repathTimer -= dt;
    const goalDistFromCur = Math.hypot(goalX - npc.x, goalZ - npc.z);

    if (desiredState === 'patrol') {
      if (npc.pauseTimer > 0) {
        npc.pauseTimer = Math.max(0, npc.pauseTimer - dt);
        npc.isMoving = false;
        npc.inCombatPose = false;
        continue;
      }
      if (goalDistFromCur < 0.65) {
        npc.waypointIdx = (npc.waypointIdx + 1) % npc.waypoints.length;
        if (npc.waypointIdx % 2 === 0) {
          npc.pauseTimer = 1.4;
          npc.isMoving = false;
          continue;
        }
        goalX = npc.waypoints[npc.waypointIdx][0];
        goalZ = npc.waypoints[npc.waypointIdx][1];
        npc.repathTimer = 0;
      }
    }

    const arriveTolerance =
      desiredState === 'take-cover' || desiredState === 'seek-warmth'
        ? 0.95
        : activeManual?.type === 'move' || activeManual?.type === 'hold'
          ? 0.85
          : 0.75;

    if (goalDistFromCur <= arriveTolerance && (desiredState !== 'patrol' || Boolean(activeManual))) {
      if (activeManual?.type === 'move') {
        activeManual.type = 'hold';
      }
      npc.isMoving = false;
      npc.inCombatPose = Boolean(nearestThreat);
      if (nearestThreat) {
        const lookAngle = Math.atan2(nearestThreat.x - npc.x, nearestThreat.z - npc.z);
        npc.facing = lerpAngle(npc.facing, lookAngle, dt * 10);
      }
      continue;
    }

    if (stateChanged || npc.repathTimer <= 0 || npc.pathIndex >= npc.path.length) {
      npc.repathTimer = desiredState === 'evade-slam' ? 0.18 : 0.45;
      npc.path = findPath(navGrid, npc.x, npc.z, goalX, goalZ, {
        treatCoversAsBlocked: true,
        smooth: true,
        maxExpansions: 1400,
      });
      npc.pathIndex = 0;
    }

    const evadeBoost = desiredState === 'evade-slam' ? 1.32 : 1.0;
    const step = npc.baseSpeed * speedMult * stanceSpeedFactor * evadeBoost * dt;
    const moved = moveAlongPath(navGrid, npc.x, npc.z, npc.path, npc.pathIndex, step, true);
    npc.x = moved.x;
    npc.z = moved.z;
    npc.pathIndex = moved.pathIndex;
    npc.isMoving = moved.moved;
    npc.inCombatPose = Boolean(nearestThreat);

    if (nearestThreat && (desiredState === 'engage' || desiredState === 'take-cover')) {
      const aimAngle = Math.atan2(nearestThreat.x - npc.x, nearestThreat.z - npc.z);
      npc.facing = lerpAngle(npc.facing, aimAngle, dt * 10);
    } else if (moved.moved) {
      npc.facing = lerpAngle(npc.facing, Math.atan2(moved.dirX, moved.dirZ), dt * 9);
    }
  }

  return {
    shotsFired,
    enemyStrikes,
    eliminatedNow,
    avgUnitSpeedMult:
      npcs.length > 0 ? speedSum / npcs.length : computeUnitSpeedMultiplier(tempC, weather, 0),
  };
}

export function applyCannonExplosionToEnemies(
  enemies: EnemyUnitState[],
  impactX: number,
  impactZ: number,
  blastRadius = 5.5,
  damage = 95,
): number {
  let hitCount = 0;
  for (const e of enemies) {
    if (!e.alive || e.aiPhase === 'ko') continue;
    const dist = Math.hypot(e.x - impactX, e.z - impactZ);
    if (dist <= blastRadius + e.radius) {
      const falloff = 1 - Math.min(0.6, (dist / (blastRadius + 0.5)) * 0.6);
      e.hp -= Math.round(damage * falloff);
      e.hitFlashTimer = 0.25;
      hitCount += 1;
    }
  }
  return hitCount;
}
