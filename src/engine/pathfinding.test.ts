import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createNavGrid,
  findPath,
  getCellTraversalCost,
  isOnStoneBridgeDeck,
  isWalkableTerrainPoint,
  updateNavGridCovers,
  worldToGridX,
  worldToGridZ,
} from './pathfinding';
import { createInitialCoverStates, getRiverCenterX, isInWater } from './simulation';

test('A* routes across the Stone Arch Bridge between west bank and east outpost without entering deep water', () => {
  const covers = createInitialCoverStates();
  const grid = createNavGrid(covers);

  // Start south-west of river & end north-east of bridge so path must turn to cross the bridge deck
  const path = findPath(grid, -18, 6, 14, -8, { treatCoversAsBlocked: true, smooth: true });
  assert.ok(path.length >= 2, `Expected multi-step bridge path, got ${path.length}`);

  const bridgeX = getRiverCenterX(-4.0);
  let prevX = -18;
  let prevZ = 6;
  let crossedBridgeBand = false;

  for (const pt of path) {
    // Check sub-steps along segment so no chord clips through river/lake water
    for (let s = 1; s <= 12; s++) {
      const t = s / 12;
      const sx = prevX + (pt.x - prevX) * t;
      const sz = prevZ + (pt.z - prevZ) * t;
      if (isOnStoneBridgeDeck(sx, sz) || Math.abs(sz + 4.0) < 3.5) {
        crossedBridgeBand = true;
      }
      if (!isOnStoneBridgeDeck(sx, sz)) {
        assert.equal(
          isInWater(sx, sz),
          false,
          `Path segment point (${sx.toFixed(1)}, ${sz.toFixed(1)}) fell into deep water`,
        );
      }
    }
    prevX = pt.x;
    prevZ = pt.z;
  }

  assert.ok(
    crossedBridgeBand,
    `Expected path from (-18,6) to (14,-8) to cross near Stone Bridge (${bridgeX.toFixed(2)}, -4)`,
  );
});

test('NavGrid blocks lighthouse bastion, cottages, and north palisade obstacles', () => {
  assert.equal(isWalkableTerrainPoint(17.5, -3.5), false, 'Lighthouse center must be blocked');
  assert.equal(isWalkableTerrainPoint(22.0, -15.5), false, 'Cottage must be blocked');
  assert.equal(isWalkableTerrainPoint(14.0, -13.5), false, 'North palisade must be blocked');
  assert.equal(isWalkableTerrainPoint(getRiverCenterX(-4), -4.0), true, 'Bridge deck must remain walkable');
});

test('updateNavGridCovers unblocks cells once a cover barricade is destroyed', () => {
  const covers = createInitialCoverStates();
  const grid = createNavGrid(covers);
  const cover = covers[0]; // cover-1 at (8.6, -1.4)
  const gx = worldToGridX(grid, cover.x);
  const gz = worldToGridZ(grid, cover.z);

  assert.equal(
    getCellTraversalCost(grid, gx, gz, true),
    0,
    'Intact cover cell should block paths when treatCoversAsBlocked=true',
  );

  cover.hp = 0;
  cover.status = 'destroyed';
  updateNavGridCovers(grid, covers);

  assert.ok(
    getCellTraversalCost(grid, gx, gz, true) > 0,
    'Destroyed cover cell should reopen as walkable ground',
  );
});
