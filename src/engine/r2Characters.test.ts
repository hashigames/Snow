import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProxyChunkUrl,
  computeAssetLoadingSummary,
  createInitialAssetProgressItems,
  formatAssetDownloadError,
  getCharacterSpec,
  getPreferredClipCandidates,
  JBIP_TO_CC_BONE_MAP,
  PROXY_CHUNK_BYTES,
  R2_ANIMATION_PACKS,
  R2_ASSET_MANIFEST,
  R2_BASE_URL,
  R2_CHARACTER_SPECS,
  resolvePackPriorityForCharacter,
  selectLoadedPackForCharacter,
  type SquadStance,
} from './r2Characters';
import { getRiverCenterX, getTerrainHeight, isInWater, WATER_LEVEL } from './simulation';

test('R2 manifest contains exact 6 characters and 4 animation packs with valid R2 URLs', () => {
  assert.equal(R2_CHARACTER_SPECS.length, 6);
  assert.equal(Object.keys(R2_ANIMATION_PACKS).length, 4);
  assert.equal(R2_ASSET_MANIFEST.length, 10);

  const expectedFilenames = new Set([
    'ANDREE_pbr.glb',
    'Hanako_.glb',
    'JULU_pbr.glb',
    'MIKA.glb',
    'NUKU.glb',
    'YUKA.glb',
    'Female_Animations.glb',
    'Pistol_Animations.glb',
    'Rifle_Animations.glb',
    'Crouch_Animations.glb',
  ]);

  const actualFilenames = new Set(R2_ASSET_MANIFEST.map((i) => i.filename));
  assert.deepEqual(actualFilenames, expectedFilenames);

  for (const item of R2_ASSET_MANIFEST) {
    assert.equal(item.url, `${R2_BASE_URL}/${item.filename}`);
    assert.equal(item.proxyUrl, `/api/r2/${encodeURIComponent(item.filename)}`);
    assert.ok(item.expectedBytes > 10_000_000);
  }

  // Hanako filename keeps exact trailing underscore
  assert.equal(getCharacterSpec('hanako').filename, 'Hanako_.glb');
});

test('proxy chunk size stays well below Cloud Run 32 MiB ceiling and builds clean range URLs', () => {
  assert.ok(PROXY_CHUNK_BYTES > 0 && PROXY_CHUNK_BYTES <= 16 * 1024 * 1024);
  assert.equal(
    buildProxyChunkUrl('/api/r2/Female_Animations.glb', 0, PROXY_CHUNK_BYTES - 1),
    `/api/r2/Female_Animations.glb?start=0&end=${PROXY_CHUNK_BYTES - 1}`,
  );
});

test('formatAssetDownloadError produces concise human-readable failure reasons', () => {
  assert.equal(
    formatAssetDownloadError(new TypeError('Failed to fetch'), new Error('HTTP 502 (Bad Gateway)')),
    'CORS blocked · Proxy HTTP 502',
  );
  assert.equal(
    formatAssetDownloadError(new Error('HTTP 403 (Forbidden)'), new TypeError('Failed to fetch')),
    'R2 HTTP 403 · Network error',
  );
  assert.equal(
    formatAssetDownloadError(new TypeError('Failed to fetch'), null),
    'CORS blocked',
  );
});

test('strict gender animation rule: Andree NEVER resolves or selects Female_Animations', () => {
  const stances: SquadStance[] = ['patrol', 'pistol', 'rifle', 'crouch'];

  for (const stance of stances) {
    const order = resolvePackPriorityForCharacter('andree', stance);
    assert.ok(order.length >= 3, `Expected male packs for stance=${stance}`);
    assert.equal(order.includes('female'), false, `Andree must NEVER include female pack (${stance})`);
  }

  // Even when ONLY Female_Animations is loaded, Andree MUST NOT bind it
  const onlyFemale = new Set(['female'] as const);
  assert.equal(selectLoadedPackForCharacter('andree', 'patrol', onlyFemale), null);

  // Female units DO bind Female_Animations in patrol
  assert.equal(selectLoadedPackForCharacter('hanako', 'patrol', onlyFemale), 'female');
  assert.equal(selectLoadedPackForCharacter('julu', 'patrol', onlyFemale), 'female');
  assert.equal(selectLoadedPackForCharacter('mika', 'patrol', onlyFemale), 'female');
  assert.equal(selectLoadedPackForCharacter('nuku', 'patrol', onlyFemale), 'female');
  assert.equal(selectLoadedPackForCharacter('yuka', 'patrol', onlyFemale), 'female');

  // Andree binds Pistol/Rifle/Crouch cleanly when available
  const maleLoaded = new Set(['female', 'pistol', 'rifle', 'crouch'] as const);
  assert.equal(selectLoadedPackForCharacter('andree', 'pistol', maleLoaded), 'pistol');
  assert.equal(selectLoadedPackForCharacter('andree', 'rifle', maleLoaded), 'rifle');
  assert.equal(selectLoadedPackForCharacter('andree', 'crouch', maleLoaded), 'crouch');
});

test('all 6 character patrol waypoints stay on walkable dry land or stone bridge deck', () => {
  const bridgeX = getRiverCenterX(-4.0);
  for (const spec of R2_CHARACTER_SPECS) {
    for (const [wx, wz] of spec.waypoints) {
      const onBridge = Math.abs(wz + 4.0) < 2.2 && Math.abs(wx - bridgeX) < 8.8;
      if (!onBridge) {
        assert.equal(
          isInWater(wx, wz),
          false,
          `${spec.label} waypoint (${wx}, ${wz}) must not be submerged in water`,
        );
        assert.ok(
          getTerrainHeight(wx, wz) >= WATER_LEVEL - 0.05,
          `${spec.label} waypoint (${wx}, ${wz}) ground height too low`,
        );
      }
    }
  }
});

test('humanoid bone mapping and clip candidates cover core VRoid J_Bip rig joints', () => {
  const coreTargets = [
    'J_Bip_C_Hips',
    'J_Bip_C_Spine',
    'J_Bip_C_Chest',
    'J_Bip_C_UpperChest',
    'J_Bip_C_Neck',
    'J_Bip_C_Head',
    'J_Bip_L_UpperArm',
    'J_Bip_L_LowerArm',
    'J_Bip_L_Hand',
    'J_Bip_R_UpperArm',
    'J_Bip_R_LowerArm',
    'J_Bip_R_Hand',
    'J_Bip_L_UpperLeg',
    'J_Bip_L_LowerLeg',
    'J_Bip_L_Foot',
    'J_Bip_R_UpperLeg',
    'J_Bip_R_LowerLeg',
    'J_Bip_R_Foot',
  ];

  for (const joint of coreTargets) {
    assert.ok(
      JBIP_TO_CC_BONE_MAP[joint]?.startsWith('CC_Base_'),
      `Missing CC_Base mapping for ${joint}`,
    );
  }

  assert.ok(getPreferredClipCandidates('pistol', false).includes('Pistol_Idle_Relaxed'));
  assert.ok(getPreferredClipCandidates('pistol', true).includes('Pistol_WalkFwdLoop'));
  assert.ok(getPreferredClipCandidates('rifle', false).includes('Rifle_Idle'));
  assert.ok(getPreferredClipCandidates('rifle', true).includes('Rifle_WalkFwdLoop'));
  assert.ok(getPreferredClipCandidates('crouch', true).includes('Rifle_Crouch_WalkFwd'));
  assert.ok(getPreferredClipCandidates('female', true).includes('WalkFwd'));
});

test('progressive asset loading summary accurately aggregates bytes, ready counts, and errors', () => {
  const items = createInitialAssetProgressItems();
  assert.equal(items.length, 10);

  const initialSummary = computeAssetLoadingSummary(items);
  assert.equal(initialSummary.totalAssets, 10);
  assert.equal(initialSummary.readyCount, 0);
  assert.equal(initialSummary.overallProgress, 0);
  assert.equal(initialSummary.allReady, false);

  items[0].status = 'ready';
  items[0].loadedBytes = items[0].totalBytes;
  items[1].status = 'downloading';
  items[1].loadedBytes = Math.floor(items[1].totalBytes * 0.5);
  items[2].status = 'error';
  items[2].error = 'Network reset';

  const partial = computeAssetLoadingSummary(items);
  assert.equal(partial.readyCount, 1);
  assert.equal(partial.activeDownloads, 1);
  assert.equal(partial.errorCount, 1);
  assert.ok(partial.overallProgress > 0 && partial.overallProgress < 0.3);

  for (const item of items) {
    item.status = 'ready';
    item.loadedBytes = item.totalBytes;
  }
  const done = computeAssetLoadingSummary(items);
  assert.equal(done.readyCount, 10);
  assert.equal(done.overallProgress, 1);
  assert.equal(done.allReady, true);
});
