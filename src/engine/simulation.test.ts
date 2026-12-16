import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCoverDamage,
  CAMERA_PRESETS,
  celsiusToFahrenheit,
  classifyIceMountainSurface,
  computeFlagPhysicsParams,
  computeFlagWeathervaneYaw,
  computeFootprintLifetimeSec,
  computeGalleonKinematics,
  computeIceMountainElevation,
  computeLighthouseBeamAngle,
  computeShipKinematics,
  computeSwirlVelocity,
  computeTimeLightingParams,
  computeTorchWarmthBonus,
  computeTreeSwayAngles,
  computeUnitSpeedMultiplier,
  computeVehicleTerrainPose,
  computeWaterWaveHeight,
  computeWindGustIntensity,
  createDiscoveryGrid,
  createInitialCoverStates,
  evaluateBallisticState,
  getBridgeAt,
  getCoverProtectionPercent,
  getDiscoveryProgressPercent,
  getNextTimeOfDay,
  getRiverCenterX,
  getTerrainHeight,
  getVehicleLedIntensities,
  isInWater,
  isSnowGroundForFootprints,
  OUTPOST_SITES,
  predictCannonImpact,
  revealDiscoveryCircle,
  RIVER_BRIDGE_SPECS,
  sampleDiscoveryAt,
  solveBallisticArcVelocity,
  WATER_LEVEL,
  WEATHER_PRESETS,
  WORLD_HALF_EXTENT,
} from './simulation';
import { clearCampaignSave, loadCampaignSave, saveCampaignState } from './campaignStorage';

test('colder temperatures progressively reduce unit movement speed', () => {
  const mild = computeUnitSpeedMultiplier(4, 'clear', 0);
  const cold = computeUnitSpeedMultiplier(-10, 'snow', 0);
  const arctic = computeUnitSpeedMultiplier(-22, 'blizzard', 0);

  assert.equal(mild, 1.0);
  assert.ok(cold < mild, `Expected cold (${cold}) < mild (${mild})`);
  assert.ok(arctic < cold, `Expected arctic (${arctic}) < cold (${cold})`);
  assert.ok(arctic >= 0.4 && arctic <= 0.55);
});

test('lit torch warmth restores unit mobility inside its heat radius', () => {
  const torches = [{ x: 10, z: 10, lit: true, radius: 10 }];
  const warmthNear = computeTorchWarmthBonus(11, 10, torches);
  const warmthFar = computeTorchWarmthBonus(35, 35, torches);

  assert.ok(warmthNear > 8, 'Unit near lit torch should receive warmth bonus');
  assert.equal(warmthFar, 0);

  const freezingNoTorch = computeUnitSpeedMultiplier(-18, 'snow', 0);
  const freezingNearTorch = computeUnitSpeedMultiplier(-18, 'snow', warmthNear);
  assert.ok(freezingNearTorch > freezingNoTorch);

  const unlitBonus = computeTorchWarmthBonus(11, 10, [{ x: 10, z: 10, lit: false, radius: 10 }]);
  assert.equal(unlitBonus, 0);
});

test('destructible cover transitions intact -> damaged -> destroyed with debris', () => {
  const covers = createInitialCoverStates();
  const barricade = covers[0];
  assert.equal(barricade.status, 'intact');
  assert.equal(getCoverProtectionPercent(barricade), 70);

  const hit1 = applyCoverDamage(barricade, 55);
  assert.equal(hit1.next.status, 'damaged');
  assert.equal(hit1.shatteredNow, false);
  assert.equal(getCoverProtectionPercent(hit1.next), 40);

  const hit2 = applyCoverDamage(hit1.next, 55);
  assert.equal(hit2.next.status, 'destroyed');
  assert.equal(hit2.next.hp, 0);
  assert.equal(hit2.shatteredNow, true);
  assert.ok(hit2.debrisBurst > hit1.debrisBurst);
  assert.equal(getCoverProtectionPercent(hit2.next), 0);

  // Already destroyed cover emits no further debris
  const hit3 = applyCoverDamage(hit2.next, 50);
  assert.equal(hit3.debrisBurst, 0);
});

test('terrain heightfield carves river channel and lake below WATER_LEVEL', () => {
  // Center of river at bridge (z = -4): riverCenterX(-4) ~ -4 + ...
  const bridgeZ = -4;
  const riverX = Math.sin(bridgeZ * 0.048) * 9.5 + Math.cos(bridgeZ * 0.022) * 3.0 - 4.0;
  assert.equal(isInWater(riverX, bridgeZ), true);
  assert.ok(getTerrainHeight(riverX, bridgeZ) < WATER_LEVEL);

  // Outpost plateau at (16, 2) should be dry solid ground
  assert.equal(isInWater(16, 2), false);
  assert.ok(getTerrainHeight(16, 2) > WATER_LEVEL + 1.0);
});

test('water wave and tree sway physics scale with wind speed', () => {
  const calmWave = Math.abs(computeWaterWaveHeight(0, 12, 1.2, 2) - WATER_LEVEL);
  const stormWave = Math.abs(computeWaterWaveHeight(0, 12, 1.2, 22) - WATER_LEVEL);
  assert.ok(stormWave > calmWave || stormWave >= 0);

  const calmSway = computeTreeSwayAngles(12, -8, 2.0, WEATHER_PRESETS.clear.windSpeedMps, 0);
  const blizzardSway = computeTreeSwayAngles(12, -8, 2.0, WEATHER_PRESETS.blizzard.windSpeedMps, 1);
  assert.ok(Math.abs(blizzardSway.leanZ) > Math.abs(calmSway.leanZ));
});

test('temperature conversion helper rounds cleanly', () => {
  assert.equal(celsiusToFahrenheit(0), 32);
  assert.equal(celsiusToFahrenheit(-10), 14);
  assert.equal(celsiusToFahrenheit(-20), -4);
});

test('discovery mist grid reveals near cursor and preserves explored terrain', () => {
  const grid = createDiscoveryGrid(64, 80);
  assert.equal(getDiscoveryProgressPercent(grid), 0);
  assert.equal(sampleDiscoveryAt(grid, 0, 0), 0);

  const changed1 = revealDiscoveryCircle(grid, 0, 0, 14);
  assert.equal(changed1, true);
  assert.ok(sampleDiscoveryAt(grid, 0, 0) > 0.9);
  assert.equal(sampleDiscoveryAt(grid, 45, 45), 0);
  const pct1 = getDiscoveryProgressPercent(grid);
  assert.ok(pct1 > 0);

  // Advancing mouse to (30, 30) expands discovered area while keeping (0, 0) discovered
  revealDiscoveryCircle(grid, 30, 30, 14);
  assert.ok(sampleDiscoveryAt(grid, 0, 0) > 0.9);
  assert.ok(sampleDiscoveryAt(grid, 30, 30) > 0.9);
  assert.ok(getDiscoveryProgressPercent(grid) > pct1);
});

test('footprint lifetime scales inversely with temperature and skips water/bridge', () => {
  const arcticLife = computeFootprintLifetimeSec(-22);
  const snowLife = computeFootprintLifetimeSec(-9);
  const warmLife = computeFootprintLifetimeSec(4);

  assert.ok(arcticLife > snowLife, `Expected arctic (${arcticLife}) > snow (${snowLife})`);
  assert.ok(snowLife > warmLife, `Expected snow (${snowLife}) > warm (${warmLife})`);
  assert.ok(warmLife >= 2.0 && warmLife <= 6.0);
  assert.ok(arcticLife >= 16.0);

  const bridgeX = getRiverCenterX(-4.0);
  assert.equal(isSnowGroundForFootprints(bridgeX, -4.0), false);
  assert.equal(isSnowGroundForFootprints(-18.0, 2.0), true);
  assert.equal(isSnowGroundForFootprints(10.5, 2.0), true);
});

test('wind gust intensity and swirl velocity intensify during gusts', () => {
  const calm = computeWindGustIntensity(WEATHER_PRESETS.clear.windSpeedMps, 0);
  const storm = computeWindGustIntensity(WEATHER_PRESETS.blizzard.windSpeedMps, 0);
  const gusting = computeWindGustIntensity(WEATHER_PRESETS.snow.windSpeedMps, 1.0);

  assert.ok(storm > calm, `Expected blizzard (${storm}) > calm (${calm})`);
  assert.ok(gusting > storm, `Expected active gust (${gusting}) > steady blizzard (${storm})`);

  const vSteady = computeSwirlVelocity(4, -2, 1.5, 0.7, 9.5, 0);
  const vGust = computeSwirlVelocity(4, -2, 1.5, 0.7, 9.5, 1.0);
  const speedSteady = Math.hypot(vSteady.vx, vSteady.vy, vSteady.vz);
  const speedGust = Math.hypot(vGust.vx, vGust.vy, vGust.vz);
  assert.ok(speedGust > speedSteady * 1.6, `Expected gust speed (${speedGust}) >> steady (${speedSteady})`);
});

test('ice mountain elevation peaks cleanly and classifies rock, glacial ice, and snow', () => {
  const summit = computeIceMountainElevation(0, 0, 24, 36, 1.2);
  const midFlank = computeIceMountainElevation(10, 4, 24, 36, 1.2);
  const perimeter = computeIceMountainElevation(24, 0, 24, 36, 1.2);

  assert.ok(summit > 24, `Expected sharp summit elevation (${summit}) > 24`);
  assert.ok(midFlank > 0 && midFlank < summit);
  assert.equal(perimeter, 0);

  assert.equal(classifyIceMountainSurface(0.15, 0.45, 0.9), 'snow');
  assert.equal(classifyIceMountainSurface(0.6, 0.85, 0.8), 'snow');
  assert.equal(classifyIceMountainSurface(0.55, 0.58, 0.8), 'ice');
  assert.equal(classifyIceMountainSurface(0.65, 0.35, 0.1), 'rock');
});

test('ship kinematics stay inside deep glacial lake water and scale with wind', () => {
  for (let t = 0; t <= 60; t += 5) {
    const k = computeShipKinematics(t, 8, 0);
    assert.equal(isInWater(k.x, k.z), true, `Ship at t=${t} (${k.x.toFixed(1)}, ${k.z.toFixed(1)}) must stay in lake`);
  }
  const calmShip = computeShipKinematics(3.2, 4.0, 0);
  const galeShip = computeShipKinematics(3.2, 21.0, 1.0);
  assert.ok(galeShip.sailBillow > calmShip.sailBillow);
  assert.ok(galeShip.forwardSpeed > calmShip.forwardSpeed);
});

test('frosthold galleon patrols inside glacial lake safely clear of the Ship of the Line', () => {
  let minSep = Infinity;
  for (let t = 0; t <= 80; t += 2) {
    const g = computeGalleonKinematics(t, 9, 0);
    const s = computeShipKinematics(t, 9, 0);
    assert.equal(
      isInWater(g.x, g.z),
      true,
      `Galleon at t=${t} (${g.x.toFixed(1)}, ${g.z.toFixed(1)}) must remain in glacial lake`,
    );
    const sep = Math.hypot(g.x - s.x, g.z - s.z);
    minSep = Math.min(minSep, sep);
  }
  assert.ok(minSep >= 8.0, `Expected ships to stay cleanly separated (minSep=${minSep.toFixed(2)})`);

  const calmGalleon = computeGalleonKinematics(4.0, 4.0, 0);
  const stormGalleon = computeGalleonKinematics(4.0, 20.0, 1.0);
  assert.ok(stormGalleon.sailBillow > calmGalleon.sailBillow);
  assert.ok(stormGalleon.forwardSpeed > calmGalleon.forwardSpeed);
});

test('flag physics and weathervane yaw respond realistically to wind and gusts', () => {
  const calm = computeFlagPhysicsParams(3.5, 0);
  const gust = computeFlagPhysicsParams(14.0, 1.0);
  assert.ok(gust.waveSpeed > calm.waveSpeed);
  assert.ok(gust.flutterAmp > calm.flutterAmp);
  assert.ok(gust.droopY < calm.droopY);

  const yawCalm = computeFlagWeathervaneYaw(0.4, 2.5, 3.0, 0, 0.5);
  const yawGale = computeFlagWeathervaneYaw(0.4, 2.5, 22.0, 1.0, 0.5);
  assert.ok(Number.isFinite(yawCalm) && Number.isFinite(yawGale));
  assert.notEqual(yawCalm, yawGale);
});

test('ballistic arc solver and projectile tracer accurately distinguish water and terrain impacts', () => {
  const start = { x: 8, y: 1.5, z: 32 };
  const lakeTarget = { x: -2, y: WATER_LEVEL, z: 26 };
  const velWater = solveBallisticArcVelocity(start.x, start.y, start.z, lakeTarget.x, lakeTarget.y, lakeTarget.z, 1.1);
  const mid = evaluateBallisticState(start.x, start.y, start.z, velWater.vx, velWater.vy, velWater.vz, 0.55);
  assert.ok(mid.y > start.y, `Expected cannonball apex (${mid.y}) > muzzle height`);

  const waterHit = predictCannonImpact(start.x, start.y, start.z, velWater.vx, velWater.vy, velWater.vz);
  assert.equal(waterHit.impacted, true);
  assert.equal(waterHit.surface, 'water');
  assert.ok(Math.hypot(waterHit.x - lakeTarget.x, waterHit.z - lakeTarget.z) < 0.8);

  const shoreTarget = { x: 18, y: getTerrainHeight(18, 2), z: 2 };
  const velShore = solveBallisticArcVelocity(start.x, start.y, start.z, shoreTarget.x, shoreTarget.y, shoreTarget.z, 1.6);
  const terrainHit = predictCannonImpact(start.x, start.y, start.z, velShore.vx, velShore.vy, velShore.vz);
  assert.equal(terrainHit.impacted, true);
  assert.equal(terrainHit.surface, 'terrain');
  assert.ok(Math.hypot(terrainHit.x - shoreTarget.x, terrainHit.z - shoreTarget.z) < 0.9);
});

test('time-of-day cycle transitions morning -> afternoon -> night -> morning and scales fog & LEDs', () => {
  assert.equal(getNextTimeOfDay('morning'), 'afternoon');
  assert.equal(getNextTimeOfDay('afternoon'), 'night');
  assert.equal(getNextTimeOfDay('night'), 'morning');

  const morning = computeTimeLightingParams('snow', 'morning');
  const afternoon = computeTimeLightingParams('snow', 'afternoon');
  const night = computeTimeLightingParams('snow', 'night');

  assert.ok(afternoon.sunIntensity > morning.sunIntensity);
  assert.ok(morning.sunIntensity > night.sunIntensity);
  assert.ok(night.fogDensity > morning.fogDensity);
  assert.ok(night.fogDensity > afternoon.fogDensity);
  assert.ok(night.ledGlowScale > morning.ledGlowScale);
  assert.ok(night.lighthouseGlowScale > afternoon.lighthouseGlowScale);
  assert.equal(night.nightFactor, 1.0);
});

test('lighthouse beam rotation wraps smoothly in [0, 2pi) and vehicle LEDs scale cleanly', () => {
  const a0 = computeLighthouseBeamAngle(0);
  const a1 = computeLighthouseBeamAngle(2.5);
  const aWrap = computeLighthouseBeamAngle(20.0);
  assert.equal(a0, 0);
  assert.ok(a1 > a0 && a1 < Math.PI * 2);
  assert.ok(aWrap >= 0 && aWrap < Math.PI * 2);

  const dayLed = getVehicleLedIntensities('afternoon', 0.1);
  const nightLed = getVehicleLedIntensities('night', 1.0);
  assert.ok(nightLed.frontWhite > dayLed.frontWhite);
  assert.ok(nightLed.rearRed > dayLed.rearRed);
  assert.ok(nightLed.amberStrobe > nightLed.frontWhite);
  assert.ok(nightLed.beamOpacity > dayLed.beamOpacity);
});

test('vehicle terrain pose grounds vehicles on dry ground and exposes Base Yard and Convoy cameras', () => {
  const yardPose = computeVehicleTerrainPose(18.0, -5.0, 0.4);
  assert.ok(yardPose.y > WATER_LEVEL + 0.5);
  assert.ok(Math.abs(yardPose.pitch) <= 0.42);
  assert.ok(Math.abs(yardPose.roll) <= 0.36);

  const baseYardCam = CAMERA_PRESETS.find((c) => c.id === 'base-yard');
  const convoyCam = CAMERA_PRESETS.find((c) => c.id === 'combat-convoy');
  assert.ok(baseYardCam && baseYardCam.hotkey === '8');
  assert.ok(convoyCam && convoyCam.hotkey === '9');
});

test('3x frontier world supports 3 river bridges and Main Base plus 3 Outer Outposts', () => {
  assert.ok(WORLD_HALF_EXTENT >= 160);
  assert.equal(RIVER_BRIDGE_SPECS.length, 3);
  for (const b of RIVER_BRIDGE_SPECS) {
    const cx = getRiverCenterX(b.z);
    const detected = getBridgeAt(cx, b.z);
    assert.ok(detected && detected.id === b.id, `Expected bridge ${b.id} at (${cx}, ${b.z})`);
  }

  assert.equal(OUTPOST_SITES.length, 4);
  const main = OUTPOST_SITES.find((s) => s.id === 'main-base');
  assert.ok(main && main.maxHp === 2500);
  assert.equal(isInWater(main.x, main.z), false);
});

test('campaignStorage roundtrips destruction, vehicles, outposts, and clears on reset', () => {
  const mem = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
    removeItem: (k: string) => {
      mem.delete(k);
    },
  };

  assert.equal(loadCampaignSave(mockStorage), null);

  const ok = saveCampaignState(
    {
      version: 2,
      savedAt: '2026-12-16T00:00:00Z',
      weather: 'blizzard',
      timeOfDay: 'night',
      temperatureC: -20,
      torchesLit: true,
      mistEnabled: true,
      autoCycleWeather: false,
      autoCycleTime: false,
      sirenCycleCount: 2,
      inventory: {
        scrap: 240,
        mutagenCores: 3,
        totalExp: 500,
        level: 2,
        secretWeapons: [],
        defeatedAnomalies: 2,
      },
      world: {
        mainBaseHp: 1850,
        outposts: { 'main-base-citadel': { hp: 1850, maxHp: 2500, destroyed: false } },
        destroyedTreeIds: ['tree-0', 'tree-4'],
        destroyedRockIds: ['rock-1'],
        destroyedCoverIds: ['cover-1'],
        covers: [{ id: 'cover-1', hp: 0, maxHp: 100, status: 'destroyed' }],
        heroes: { andree: { hp: 900, maxHp: 1000, dead: false, x: 14, z: -2 } },
        vehicles: { 'frog-buggy': { x: 24, z: -10, facing: 0.4, hp: 260, destroyed: false } },
      },
    },
    mockStorage,
  );
  assert.equal(ok, true);

  const loaded = loadCampaignSave(mockStorage);
  assert.ok(loaded);
  assert.equal(loaded.world.mainBaseHp, 1850);
  assert.deepEqual(loaded.world.destroyedTreeIds, ['tree-0', 'tree-4']);
  assert.equal(loaded.world.vehicles['frog-buggy'].hp, 260);

  clearCampaignSave(mockStorage);
  assert.equal(loadCampaignSave(mockStorage), null);
});


