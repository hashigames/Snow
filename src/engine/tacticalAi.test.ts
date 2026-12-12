import test from 'node:test';
import assert from 'node:assert/strict';
import { createNavGrid } from './pathfinding';
import { createInitialCoverStates } from './simulation';
import {
  applyCannonExplosionToEnemies,
  createEnemyUnit,
  MAX_CONCURRENT_ATTACK_TOKENS,
  resolveEnemySpeedModifier,
  spawnEnemyWave,
  stepTacticalAi,
  type NpcAgentState,
} from './tacticalAi';

function makeNpc(id: NpcAgentState['id'], x: number, z: number): NpcAgentState {
  return {
    id,
    x,
    z,
    facing: 0,
    baseSpeed: 2.4,
    lastSpeedMult: 1.0,
    waypoints: [
      [x, z],
      [x + 3, z],
    ],
    waypointIdx: 1,
    pauseTimer: 0,
    isMoving: false,
    aiState: 'patrol',
    targetEnemyId: null,
    coverId: null,
    fireCooldown: 0,
    repathTimer: 0,
    path: [],
    pathIndex: 0,
    inCombatPose: false,
    knockbackVx: 0,
    knockbackVz: 0,
  };
}

test('Enemy attack token pool caps concurrent attackers and Colossus triggers AoE cover slam', () => {
  const covers = createInitialCoverStates();
  const grid = createNavGrid(covers);
  const npc = makeNpc('hanako', 12, -1);

  // Place 5 shamblers right next to the NPC to contest the attack token pool
  const enemies = Array.from({ length: 5 }, (_, idx) =>
    createEnemyUnit('shambler', 11.4 + idx * 0.25, -1.5, grid),
  );

  stepTacticalAi({
    dt: 0.1,
    elapsed: 1,
    navGrid: grid,
    enemies,
    npcs: [npc],
    covers,
    torches: [],
    stance: 'rifle',
    tempC: -4,
    weather: 'clear',
    timeOfDay: 'afternoon',
  });

  const windupCount = enemies.filter((e) => e.aiPhase === 'windup' || e.aiPhase === 'active').length;
  assert.ok(
    windupCount <= MAX_CONCURRENT_ATTACK_TOKENS,
    `Expected <= ${MAX_CONCURRENT_ATTACK_TOKENS} concurrent attackers, got ${windupCount}`,
  );

  // Colossus slam test against cover-1 at (8.6, -1.4)
  const colossus = createEnemyUnit('colossus', 7.2, -1.4, grid);
  let sawSlam = false;
  for (let i = 0; i < 16; i++) {
    const res = stepTacticalAi({
      dt: 0.1,
      elapsed: 2 + i * 0.1,
      navGrid: grid,
      enemies: [colossus],
      npcs: [],
      covers,
      torches: [],
      stance: 'rifle',
      tempC: -4,
      weather: 'clear',
      timeOfDay: 'afternoon',
    });
    if (res.enemyStrikes.some((s) => s.isHeavySlam && s.coverDamage.length > 0)) {
      sawSlam = true;
      break;
    }
  }
  assert.equal(sawSlam, true, 'Colossus should telegraph and slam nearby barricade');
});

test('Stalker accelerates at night/blizzard and uses lateral flank phase beyond 7.5m', () => {
  assert.ok(
    resolveEnemySpeedModifier('stalker', 'night', 'blizzard') >
      resolveEnemySpeedModifier('stalker', 'afternoon', 'clear'),
    'Stalker must move faster in night/blizzard mist',
  );

  const covers = createInitialCoverStates();
  const grid = createNavGrid(covers);
  const stalker = createEnemyUnit('stalker', -18, -4, grid);
  const npc = makeNpc('andree', 12, -2);

  stepTacticalAi({
    dt: 0.08,
    elapsed: 0.5,
    navGrid: grid,
    enemies: [stalker],
    npcs: [npc],
    covers,
    torches: [],
    stance: 'pistol',
    tempC: -6,
    weather: 'snow',
    timeOfDay: 'night',
  });

  assert.equal(stalker.aiPhase, 'flank');
  assert.ok(stalker.path.length >= 1, 'Stalker should generate an A* flanking path');
});

test('Intelligent NPC AI switches between evade-slam, seek-warmth, take-cover, and engage', () => {
  const covers = createInitialCoverStates();
  const grid = createNavGrid(covers);

  // 1. Evade Colossus windup telegraph
  const colossus = createEnemyUnit('colossus', 12, 2, grid);
  colossus.aiPhase = 'windup';
  colossus.phaseTimer = 0.5;
  const npcEvade = makeNpc('mika', 13, 2);

  stepTacticalAi({
    dt: 0.1,
    elapsed: 1,
    navGrid: grid,
    enemies: [colossus],
    npcs: [npcEvade],
    covers,
    torches: [{ id: 't1', x: 11, z: 1.5, lit: true }],
    stance: 'rifle',
    tempC: -4,
    weather: 'clear',
    timeOfDay: 'afternoon',
  });
  assert.equal(npcEvade.aiState, 'evade-slam');

  // 2. Seek warmth in -21C blizzard when no threat nearby
  const npcCold = makeNpc('yuka', 16, 8);
  stepTacticalAi({
    dt: 0.1,
    elapsed: 2,
    navGrid: grid,
    enemies: [],
    npcs: [npcCold],
    covers,
    torches: [{ id: 't-warm', x: 11.2, z: 1.5, lit: true }],
    stance: 'patrol',
    tempC: -21,
    weather: 'blizzard',
    timeOfDay: 'afternoon',
  });
  assert.equal(npcCold.aiState, 'seek-warmth');

  // 3. Take cover behind cover-1 (8.6, -1.4) and shoot threat crossing bridge at (2.0, -4.0)
  const shambler = createEnemyUnit('shambler', 2.0, -4.0, grid);
  const npcGuard = makeNpc('julu', 11.4, -0.8);
  const res = stepTacticalAi({
    dt: 0.1,
    elapsed: 3,
    navGrid: grid,
    enemies: [shambler],
    npcs: [npcGuard],
    covers,
    torches: [],
    stance: 'rifle',
    tempC: 2,
    weather: 'clear',
    timeOfDay: 'afternoon',
  });
  assert.equal(npcGuard.aiState, 'take-cover');
  assert.ok(res.shotsFired.length === 1, 'NPC in range should fire a shot at enemy');
  assert.ok(shambler.hp < shambler.maxHp, 'NPC shot should reduce enemy HP');
});

test('Enemy KO transition and cannon explosion damage behave deterministically', () => {
  const covers = createInitialCoverStates();
  const grid = createNavGrid(covers);
  const spawned = spawnEnemyWave(1, grid, []);
  assert.ok(spawned.length >= 4, 'Wave 1 should spawn mixed hostiles');
  assert.ok(
    spawned.some((e) => e.archetype === 'colossus'),
    'Wave should include a gigantic colossus unit',
  );

  const target = spawned[0];
  target.hp = 30;
  const hit = applyCannonExplosionToEnemies(spawned, target.x, target.z, 5.5, 95);
  assert.ok(hit >= 1 && target.hp <= 0);

  // Step through 0.42s KO topple
  let totalElim = 0;
  for (let i = 0; i < 6; i++) {
    const stepRes = stepTacticalAi({
      dt: 0.1,
      elapsed: i * 0.1,
      navGrid: grid,
      enemies: spawned,
      npcs: [],
      covers,
      torches: [],
      stance: 'patrol',
      tempC: -5,
      weather: 'snow',
      timeOfDay: 'afternoon',
    });
    totalElim += stepRes.eliminatedNow;
  }
  assert.ok(totalElim >= 1 && !target.alive, 'Enemy should finish KO transition and despawn');
});

test('With zero enemies, friendly NPCs patrol and execute manual RTS move/hold orders without combat pose', () => {
  const covers = createInitialCoverStates();
  const grid = createNavGrid(covers);
  const npc = makeNpc('andree', 10, 4);
  npc.waypoints = [
    [10, 4],
    [16, 4],
  ];
  npc.manualOrder = { type: 'move', x: 15, z: 4 };

  for (let i = 0; i < 40; i++) {
    stepTacticalAi({
      dt: 0.1,
      elapsed: i * 0.1,
      navGrid: grid,
      enemies: [],
      npcs: [npc],
      covers,
      torches: [],
      stance: 'patrol',
      tempC: 2,
      weather: 'clear',
      timeOfDay: 'afternoon',
    });
  }

  assert.equal(npc.aiState, 'patrol');
  assert.equal(npc.inCombatPose, false);
  assert.equal(npc.manualOrder?.type, 'hold');
  assert.ok(Math.hypot(npc.x - 15, npc.z - 4) <= 1.0, 'NPC should reach manual RTS destination');
});

