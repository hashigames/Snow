import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySelectionClick,
  canCharacterTransform,
  canSpeciesFly,
  canSpeciesSwim,
  clampBoatWaterTarget,
  computeFormationOffsets,
  filterUnitsInMarquee,
  findNearestAvailableTransport,
  getAnimalSpeciesLabel,
  getCharacterAnimalSpecies,
  MAX_BIG_VEHICLE_SEATS,
  MAX_SMALL_VEHICLE_SEATS,
  MAX_VEHICLE_SEATS,
  mergeMarqueeSelection,
  normalizeMarqueeRect,
  resolveDisembarkPosition,
  SelectableEntityRegistry,
  summarizeSelectionByKind,
  type SelectableUnitKind,
} from './rtsSelection';
import { getRiverCenterX, getWaterHalfWidth, isInWater } from './simulation';

test('normalizeMarqueeRect handles reverse drag corners', () => {
  const r = normalizeMarqueeRect(420, 310, 120, 90);
  assert.equal(r.minX, 120);
  assert.equal(r.maxX, 420);
  assert.equal(r.minY, 90);
  assert.equal(r.maxY, 310);
  assert.equal(r.width, 300);
  assert.equal(r.height, 220);
});

test('filterUnitsInMarquee selects mixed humans, vehicles, boats, and future robots while culling behind-camera units', () => {
  const rect = normalizeMarqueeRect(100, 100, 500, 400);
  const projected = [
    { id: 'andree', kind: 'human' as const, screenX: 220, screenY: 240, ndcZ: 0.2 },
    { id: 'ravager-8x8', kind: 'vehicle' as const, screenX: 340, screenY: 290, ndcZ: 0.45 },
    { id: 'ship-gorgo', kind: 'boat' as const, screenX: 495, screenY: 180, ndcZ: 0.6 },
    { id: 'sentinel-bot-01', kind: 'robot' as const, screenX: 150, screenY: 380, ndcZ: 0.1 },
    { id: 'behind-camera', kind: 'human' as const, screenX: 250, screenY: 250, ndcZ: 1.2 },
    { id: 'outside-box', kind: 'vehicle' as const, screenX: 720, screenY: 250, ndcZ: 0.3 },
  ];

  const selected = filterUnitsInMarquee(projected, rect);
  assert.deepEqual(selected, ['andree', 'ravager-8x8', 'ship-gorgo', 'sentinel-bot-01']);
});

test('applySelectionClick supports single selection, deselect on empty, and Shift+Click toggling', () => {
  assert.deepEqual(applySelectionClick([], 'hanako', false), ['hanako']);
  assert.deepEqual(applySelectionClick(['hanako'], 'ravager-8x8', false), ['ravager-8x8']);
  assert.deepEqual(applySelectionClick(['hanako'], null, false), []);

  // Shift+Click adds and toggles off cleanly
  assert.deepEqual(applySelectionClick(['hanako'], 'ravager-8x8', true), ['hanako', 'ravager-8x8']);
  assert.deepEqual(applySelectionClick(['hanako', 'ravager-8x8'], 'hanako', true), ['ravager-8x8']);
  assert.deepEqual(applySelectionClick(['hanako'], null, true), ['hanako']);
});

test('mergeMarqueeSelection combines existing selection when Shift is held', () => {
  assert.deepEqual(mergeMarqueeSelection(['andree'], ['ship-gorgo', 'andree'], true), [
    'andree',
    'ship-gorgo',
  ]);
  assert.deepEqual(mergeMarqueeSelection(['andree'], ['ship-gorgo'], false), ['ship-gorgo']);
});

test('computeFormationOffsets spreads multi-unit destinations without overlap', () => {
  assert.deepEqual(computeFormationOffsets(1, 3), [{ dx: 0, dz: 0 }]);
  const quad = computeFormationOffsets(4, 3);
  assert.equal(quad.length, 4);
  const uniqueKeys = new Set(quad.map((o) => `${o.dx},${o.dz}`));
  assert.equal(uniqueKeys.size, 4);
});

test('SelectableEntityRegistry and summarizeSelectionByKind support humans, vehicles, boats, and future robots', () => {
  const registry = new SelectableEntityRegistry<{ id: string; kind: SelectableUnitKind; name: string }>();
  registry.register({ id: 'andree', kind: 'human', name: 'Andree' });
  registry.register({ id: 'war-van-418', kind: 'vehicle', name: 'War Van' });
  registry.register({ id: 'galleon', kind: 'boat', name: 'Frosthold Galleon' });
  registry.register({ id: 'titan-mech-01', kind: 'robot', name: 'Titan Mech' });

  assert.equal(registry.listAll().length, 4);
  assert.equal(registry.listByKind('robot').length, 1);

  const summary = summarizeSelectionByKind(registry.listAll());
  assert.deepEqual(summary, { human: 1, vehicle: 1, boat: 1, robot: 1 });
});

test('clampBoatWaterTarget keeps large ships inside southern lake channel', () => {
  const clamped = clampBoatWaterTarget(95, 32, getRiverCenterX, getWaterHalfWidth, true, isInWater);
  assert.ok(isInWater(clamped.x, clamped.z));
  assert.ok(clamped.z >= 14 && clamped.z <= 50);
});

test('character shapeshift mappings assign White Wolf, Purple Wolf, Flying Black Crow, and Swimming Dolphin', () => {
  assert.equal(getCharacterAnimalSpecies('andree'), 'white-wolf');
  assert.equal(getCharacterAnimalSpecies('hanako'), 'purple-wolf');
  assert.equal(getCharacterAnimalSpecies('julu'), 'black-crow');
  assert.equal(getCharacterAnimalSpecies('mika'), 'dolphin');
  assert.equal(getCharacterAnimalSpecies('nuku'), null);
  assert.equal(getCharacterAnimalSpecies('yuka'), null);

  assert.equal(canCharacterTransform('andree'), true);
  assert.equal(canCharacterTransform('nuku'), false);

  assert.equal(canSpeciesFly('black-crow'), true);
  assert.equal(canSpeciesFly('white-wolf'), false);
  assert.equal(canSpeciesFly('dolphin'), false);

  assert.equal(canSpeciesSwim('dolphin'), true);
  assert.equal(canSpeciesSwim('black-crow'), false);
  assert.equal(canSpeciesSwim('purple-wolf'), false);

  assert.equal(getAnimalSpeciesLabel('white-wolf'), 'White Wolf');
  assert.equal(getAnimalSpeciesLabel('purple-wolf'), 'Purple Wolf');
  assert.equal(getAnimalSpeciesLabel('black-crow'), 'Black Crow');
  assert.equal(getAnimalSpeciesLabel('dolphin'), 'Dolphin');
});

test('findNearestAvailableTransport respects 2-seat small and 5-seat big vehicle capacities', () => {
  assert.equal(MAX_SMALL_VEHICLE_SEATS, 2);
  assert.equal(MAX_BIG_VEHICLE_SEATS, 5);
  assert.equal(MAX_VEHICLE_SEATS, 5);
  const transports = [
    { id: 'small-buggy', kind: 'vehicle' as const, x: 2, z: 2, occupiedSeats: 2, maxSeats: MAX_SMALL_VEHICLE_SEATS },
    { id: 'big-rig', kind: 'vehicle' as const, x: 10, z: 0, occupiedSeats: 3, maxSeats: MAX_BIG_VEHICLE_SEATS },
    { id: 'future-mech', kind: 'robot' as const, x: 6, z: 0, occupiedSeats: 4, maxSeats: MAX_BIG_VEHICLE_SEATS },
    { id: 'boat-skiff', kind: 'boat' as const, x: 24, z: 6, occupiedSeats: 0, maxSeats: MAX_SMALL_VEHICLE_SEATS },
  ];

  const chosen = findNearestAvailableTransport(0, 0, transports);
  assert.equal(chosen?.id, 'future-mech');

  transports[2].occupiedSeats = 5;
  const secondChoice = findNearestAvailableTransport(0, 0, transports);
  assert.equal(secondChoice?.id, 'big-rig');

  transports[1].occupiedSeats = 5;
  transports[3].occupiedSeats = 2;
  assert.equal(findNearestAvailableTransport(0, 0, transports), null);
});

test('resolveDisembarkPosition lands passengers onto dry terrain or riverbank safely', () => {
  const landExit = resolveDisembarkPosition(17.5, -3.5, 0, false, isInWater, getRiverCenterX, getWaterHalfWidth);
  assert.equal(isInWater(landExit.x, landExit.z), false);

  const boatExit = resolveDisembarkPosition(10.5, 31.0, 1, true, isInWater, getRiverCenterX, getWaterHalfWidth);
  assert.equal(isInWater(boatExit.x, boatExit.z), false);
});

