import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canExitBattleFSM,
  computeAtbDelta,
  getAvailableEnemyAttacks,
  type EnemyPartState,
} from './BattleSystemRPG';
import { HORROR_ARCHETYPES, HORROR_ARCHETYPE_LIST } from './EnemyMeshFactory';
import {
  ACTIVE_PARTY_IDS,
  getHeroWeaponBonus,
  HERO_KITS,
  INITIAL_SALVAGE_INVENTORY,
  RESERVE_PARTY_ID,
  SECRET_WEAPON_CATALOG,
  type HorrorArchetypeId,
} from './HeroKits';
import { hasIlluminatedResolveAt, OUTPOST_PROP_CATALOG } from './SirenManager';

test('FSM battle lock prevents exiting MODE_RPG_BATTLE while ongoing', () => {
  assert.equal(canExitBattleFSM('ongoing'), false);
  assert.equal(canExitBattleFSM('victory'), true);
  assert.equal(canExitBattleFSM('defeat'), true);
});

test('Wait-mode ATB pauses completely when sub-menus are open', () => {
  const pausedDelta = computeAtbDelta({
    baseSpeed: 1.2,
    dt: 0.5,
    atbPaused: true,
    hasHaste: true,
    illuminatedResolve: true,
  });
  assert.equal(pausedDelta, 0);
});

test('Illuminated Resolve grants +28% ATB fill and neutralizes Fear penalty', () => {
  const base = computeAtbDelta({ baseSpeed: 1.0, dt: 1.0, atbPaused: false });
  const illuminated = computeAtbDelta({
    baseSpeed: 1.0,
    dt: 1.0,
    atbPaused: false,
    illuminatedResolve: true,
  });
  const feared = computeAtbDelta({
    baseSpeed: 1.0,
    dt: 1.0,
    atbPaused: false,
    hasFear: true,
  });
  const fearedAndIlluminated = computeAtbDelta({
    baseSpeed: 1.0,
    dt: 1.0,
    atbPaused: false,
    hasFear: true,
    illuminatedResolve: true,
  });

  assert.ok(Math.abs(illuminated / base - 1.28) < 1e-6);
  assert.ok(feared < base);
  assert.ok(Math.abs(fearedAndIlluminated - illuminated) < 1e-6);
});

test('Severing an enemy sub-part permanently removes its bound attack', () => {
  const spec = HORROR_ARCHETYPES['tentacle-abomination'];
  const parts: EnemyPartState[] = spec.parts.map((bp) => ({
    id: bp.id,
    label: bp.label,
    isCore: Boolean(bp.isCore),
    hp: Math.round(spec.baseHp * bp.hpRatio),
    maxHp: Math.round(spec.baseHp * bp.hpRatio),
    armor: bp.armor,
    severed: false,
    severRemovesAttackId: bp.severRemovesAttackId,
    severLabel: bp.severLabel,
  }));

  const beforeIds = getAvailableEnemyAttacks(spec, parts).map((a) => a.id);
  assert.ok(beforeIds.includes('whip-lash'));
  assert.ok(beforeIds.includes('ichor-spray'));

  parts.find((p) => p.id === 'left-tendril')!.severed = true;
  parts.find((p) => p.id === 'acid-sac')!.severed = true;

  const afterIds = getAvailableEnemyAttacks(spec, parts).map((a) => a.id);
  assert.ok(!afterIds.includes('whip-lash'));
  assert.ok(!afterIds.includes('ichor-spray'));
  assert.ok(afterIds.includes('flesh-ram'));
});

test('All 7 survival-horror archetypes are registered with valid parts, attacks, and secret weapons', () => {
  const expectedIds: HorrorArchetypeId[] = [
    'tentacle-abomination',
    'giant-deformed-brute',
    'multi-headed-chimera',
    'multi-eye-stalker',
    'multi-extremity-mutant',
    'mutant-bird-dinosaur',
    'spire-walker',
  ];

  assert.equal(HORROR_ARCHETYPE_LIST.length, 7);
  for (const id of expectedIds) {
    const spec = HORROR_ARCHETYPES[id];
    assert.ok(spec, `Missing archetype spec for ${id}`);
    assert.ok(spec.parts.length >= 3, `${id} should have at least 3 targetable parts`);
    assert.ok(spec.parts.some((p) => p.isCore), `${id} must have a core part`);
    assert.ok(spec.attacks.length >= 3, `${id} should have at least 3 attacks`);
    assert.ok(
      SECRET_WEAPON_CATALOG[id] && SECRET_WEAPON_CATALOG[id].archetypeSource === id,
      `Missing secret blueprint weapon for ${id}`,
    );
  }

  assert.equal(HORROR_ARCHETYPES['multi-extremity-mutant'].hasPhase2Mutation, true);
});

test('hasIlluminatedResolveAt detects Watchtower & Brazier radii and ignores non-resolve props', () => {
  const defenses = [
    { x: 10, z: 10, lightRadius: 15, providesResolve: true },
    { x: -40, z: -40, lightRadius: 20, providesResolve: false },
  ];

  assert.equal(hasIlluminatedResolveAt(10, 10, defenses), true);
  assert.equal(hasIlluminatedResolveAt(22, 10, defenses), true);
  assert.equal(hasIlluminatedResolveAt(30, 10, defenses), false);
  assert.equal(hasIlluminatedResolveAt(-40, -40, defenses), false);

  const brazier = OUTPOST_PROP_CATALOG.find((p) => p.kind === 'brazier');
  const watchtower = OUTPOST_PROP_CATALOG.find((p) => p.kind === 'watchtower');
  assert.equal(brazier?.providesResolve, true);
  assert.equal(watchtower?.providesResolve, true);
});

test('HERO_KITS preserves confirmed animal transformations and reserve Nuku mapping', () => {
  assert.deepEqual([...ACTIVE_PARTY_IDS], ['andree', 'hanako', 'julu', 'mika', 'yuka']);
  assert.equal(RESERVE_PARTY_ID, 'nuku');

  assert.equal(HERO_KITS.andree.animalSpecies, 'white-wolf');
  assert.equal(HERO_KITS.hanako.animalSpecies, 'purple-wolf');
  assert.equal(HERO_KITS.julu.animalSpecies, 'black-crow');
  assert.equal(HERO_KITS.mika.animalSpecies, 'dolphin');
  assert.equal(HERO_KITS.yuka.animalSpecies, null);
  assert.equal(HERO_KITS.nuku.isDefaultReserve, true);

  // Secret weapon bonus calculation
  const sampleWeapon = SECRET_WEAPON_CATALOG['tentacle-abomination'];
  const inv = {
    ...INITIAL_SALVAGE_INVENTORY,
    secretWeapons: [sampleWeapon],
  };
  assert.equal(getHeroWeaponBonus(sampleWeapon.forHero, inv), sampleWeapon.atkBonus);
});
