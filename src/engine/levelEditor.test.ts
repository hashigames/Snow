import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LEVEL_EDITOR_CATEGORIES,
  LEVEL_ENTITY_CATALOG,
  createEntityFromTemplate,
} from './levelEditorTypes';
import {
  createEmptyLevelDocument,
  parseLevelDocumentJson,
  serializeLevelDocument,
  snapPanelToNearestBorder,
} from './levelEditorStorage';
import { computeProtectedDamage, shouldVehicleGateOpen } from './LevelEditorEngine';

test('snapPanelToNearestBorder snaps to closest edge and clamps bounds', () => {
  const vp = { width: 1280, height: 800 };
  const panel = { width: 300, height: 200 };

  const nearLeft = snapPanelToNearestBorder(24, 300, panel, vp, 10);
  assert.equal(nearLeft.edge, 'left');
  assert.equal(nearLeft.x, 10);

  const nearRight = snapPanelToNearestBorder(960, 300, panel, vp, 10);
  assert.equal(nearRight.edge, 'right');
  assert.equal(nearRight.x, vp.width - panel.width - 10);

  const nearTop = snapPanelToNearestBorder(500, 18, panel, vp, 10);
  assert.equal(nearTop.edge, 'top');
  assert.equal(nearTop.y, 10);

  const nearBottom = snapPanelToNearestBorder(500, 585, panel, vp, 10);
  assert.equal(nearBottom.edge, 'bottom');
  assert.equal(nearBottom.y, vp.height - panel.height - 10);
});

test('computeProtectedDamage applies protector shield radius and skips inactive/distant zones', () => {
  const protectors = [
    { x: 10, z: 10, radius: 8, reductionPct: 50, active: true },
    { x: 30, z: 30, radius: 12, reductionPct: 75, active: false },
  ];

  // Inside active zone (dist = 5 <= 8) -> 50% reduction
  assert.equal(computeProtectedDamage(100, 13, 14, protectors), 50);

  // Outside active zone and inside inactive zone -> full damage
  assert.equal(computeProtectedDamage(100, 31, 31, protectors), 100);

  // Even extreme reduction clamps at minimum 10% damage floor
  assert.equal(
    computeProtectedDamage(100, 0, 0, [{ x: 0, z: 0, radius: 10, reductionPct: 99, active: true }]),
    10,
  );
});

test('shouldVehicleGateOpen unlocks for vehicle/tank/boat within range or forced button, never humans', () => {
  const gatePos = { x: 0, z: 0 };

  assert.equal(
    shouldVehicleGateOpen(gatePos.x, gatePos.z, 9, ['vehicle', 'tank', 'boat'], [
      { id: 'h1', kind: 'human', x: 1, z: 1 },
    ]),
    false,
  );

  assert.equal(
    shouldVehicleGateOpen(gatePos.x, gatePos.z, 9, ['vehicle', 'tank', 'boat'], [
      { id: 't1', kind: 'tank', x: 5, z: 4 },
    ]),
    true,
  );

  assert.equal(
    shouldVehicleGateOpen(gatePos.x, gatePos.z, 9, ['tank'], [
      { id: 'v1', kind: 'vehicle', x: 2, z: 2 },
    ]),
    false,
  );

  assert.equal(
    shouldVehicleGateOpen(gatePos.x, gatePos.z, 9, ['tank'], [], true),
    true,
  );
});

test('serializeLevelDocument and parseLevelDocumentJson round-trip custom R2 URLs, FX, Spawn Flags & 6 behaviors', () => {
  const doc = createEmptyLevelDocument('Sector 7 Citadel');
  const tankTpl = LEVEL_ENTITY_CATALOG.find((t) => t.templateId === 'tank-frostfang')!;
  const flagTpl = LEVEL_ENTITY_CATALOG.find((t) => t.templateId === 'flag-spawn-tank')!;
  const gateTpl = LEVEL_ENTITY_CATALOG.find((t) => t.templateId === 'bldg-gatehouse')!;

  const tank = createEntityFromTemplate(tankTpl, [12, 1.4, -8], 'tank-custom-1');
  tank.r2ModelUrl = 'https://cdn.example.com/frostfang-tank.glb';
  tank.fx.shaderPreset = 'thermal-core';
  tank.fx.particlePreset = 'real-fire';

  const flag = createEntityFromTemplate(flagTpl, [18, 1.4, -12], 'flag-tank-1');
  const gate = createEntityFromTemplate(gateTpl, [0, 1.2, 6], 'gate-main-1');
  doc.entities.push(tank, flag, gate);

  const json = serializeLevelDocument(doc);
  const parsed = parseLevelDocumentJson(json);

  assert.equal(parsed.ok, true);
  assert.ok(parsed.doc);
  assert.equal(parsed.doc.name, 'Sector 7 Citadel');
  assert.equal(parsed.doc.entities.length, 3);
  assert.equal(parsed.doc.entities[0].r2ModelUrl, 'https://cdn.example.com/frostfang-tank.glb');
  assert.equal(parsed.doc.entities[0].fx.shaderPreset, 'thermal-core');
  assert.equal(parsed.doc.entities[0].fx.particlePreset, 'real-fire');
  assert.equal(parsed.doc.entities[1].spawnFlagKind, 'tank');
  assert.equal(parsed.doc.entities[2].interactive.interactionVehicle.enabled, true);

  const invalid = parseLevelDocumentJson('{not valid json');
  assert.equal(invalid.ok, false);
});

test('LEVEL_ENTITY_CATALOG populates all 7 studio categories and all 6 interactive behaviors', () => {
  const categoriesInCatalog = new Set(LEVEL_ENTITY_CATALOG.map((t) => t.category));
  for (const cat of LEVEL_EDITOR_CATEGORIES) {
    assert.ok(categoriesInCatalog.has(cat.id), `Missing catalog templates for ${cat.id}`);
  }

  assert.ok(LEVEL_ENTITY_CATALOG.some((t) => t.defaultInteractive?.destructible?.enabled));
  assert.ok(LEVEL_ENTITY_CATALOG.some((t) => t.defaultInteractive?.fireable?.enabled));
  assert.ok(LEVEL_ENTITY_CATALOG.some((t) => t.defaultInteractive?.builder?.enabled));
  assert.ok(LEVEL_ENTITY_CATALOG.some((t) => t.defaultInteractive?.protector?.enabled));
  assert.ok(LEVEL_ENTITY_CATALOG.some((t) => t.defaultInteractive?.interactionHuman?.enabled));
  assert.ok(LEVEL_ENTITY_CATALOG.some((t) => t.defaultInteractive?.interactionVehicle?.enabled));
});
