import {
  getBridgeAt,
  getRiverCenterX,
  getRoadFactor,
  getTerrainHeight,
  isInWater,
  WATER_LEVEL,
  type DestructibleCoverState,
} from './simulation';

export interface NavGrid {
  readonly cellSize: number;
  readonly halfExtent: number;
  readonly cols: number;
  readonly rows: number;
  /** 0 = impassable, >0 = traversal cost multiplier (road ~0.72, snow ~1.0) */
  readonly staticCost: Float32Array;
  /** Dynamic cover blocking mask: 0 = clear, 1 = intact/damaged cover */
  readonly dynamicCoverMask: Uint8Array;
}

export interface GridCoord {
  gx: number;
  gz: number;
}

export interface WorldPoint2D {
  x: number;
  z: number;
}

const STATIC_CIRCLE_OBSTACLES: ReadonlyArray<readonly [number, number, number]> = [
  // Command Lighthouse Bastion
  [17.5, -3.5, 3.2],
  // Alpine Cottages
  [22.0, -15.5, 3.2],
  [29.5, -21.0, 2.9],
  [17.5, -23.5, 2.8],
  [25.5, 12.0, 3.0],
  // Stationary heavy base machinery
  [14.2, -12.0, 1.9],
  [23.2, -2.5, 2.4],
  [21.0, -7.8, 1.3],
  // Gorge & valley rock clusters
  [-16.0, -24.0, 3.0],
  [-19.0, -34.0, 4.0],
  [4.0, -28.0, 3.3],
  [-33.0, 16.0, 2.3],
  [22.0, 24.0, 2.5],
  [-32.0, -8.0, 2.8],
  // Outer Outpost Bastions & Towers (Alpha, Beta, Gamma)
  [-56.0, -56.0, 3.0],
  [-62.0, 12.0, 3.0],
  [64.0, 16.0, 3.0],
  // Far 3x canyon rock spires
  [-48.0, -32.0, 3.2],
  [44.0, -48.0, 3.4],
  [-74.0, -18.0, 3.6],
  [76.0, -22.0, 3.4],
  [48.0, 38.0, 3.1],
  [-44.0, 34.0, 3.2],
];

export function isOnStoneBridgeDeck(x: number, z: number): boolean {
  const b = getBridgeAt(x, z, -0.4, -0.55);
  return Boolean(b);
}

export function isWalkableTerrainPoint(x: number, z: number): boolean {
  if (Math.abs(x) > 103.5 || Math.abs(z) > 103.5) return false;
  if (isOnStoneBridgeDeck(x, z)) return true;
  if (isInWater(x, z)) return false;
  const y = getTerrainHeight(x, z);
  if (y < WATER_LEVEL + 0.04 || y > 13.5) return false;
  for (const [ox, oz, rad] of STATIC_CIRCLE_OBSTACLES) {
    if (Math.hypot(x - ox, z - oz) < rad) {
      return false;
    }
  }
  // North flank palisade wall (x: 8..20.5, z ~ -13.5)
  if (x >= 7.6 && x <= 20.8 && Math.abs(z + 13.5) <= 1.15) {
    return false;
  }
  return true;
}

export function createNavGrid(
  covers: ReadonlyArray<DestructibleCoverState> = [],
  halfExtent = 104,
  cellSize = 2.0,
): NavGrid {
  const cols = Math.floor((halfExtent * 2) / cellSize) + 1;
  const rows = cols;
  const staticCost = new Float32Array(cols * rows);
  const dynamicCoverMask = new Uint8Array(cols * rows);

  for (let gz = 0; gz < rows; gz++) {
    const wz = -halfExtent + gz * cellSize;
    for (let gx = 0; gx < cols; gx++) {
      const wx = -halfExtent + gx * cellSize;
      const idx = gz * cols + gx;

      if (!isWalkableTerrainPoint(wx, wz)) {
        staticCost[idx] = 0;
        continue;
      }

      if (isOnStoneBridgeDeck(wx, wz)) {
        staticCost[idx] = 0.68;
        continue;
      }

      const road = getRoadFactor(wx, wz);
      const h = getTerrainHeight(wx, wz);
      const hx = getTerrainHeight(wx + 1.0, wz);
      const hz = getTerrainHeight(wx, wz + 1.0);
      const slope = Math.hypot(hx - h, hz - h);

      // Steep terrain (> 1.15 gradient) blocked; moderate hills add mild cost
      if (slope > 1.2) {
        staticCost[idx] = 0;
        continue;
      }

      const baseCost = 1.0 + slope * 0.45 - road * 0.28;
      staticCost[idx] = Math.max(0.68, baseCost);
    }
  }

  const grid: NavGrid = {
    cellSize,
    halfExtent,
    cols,
    rows,
    staticCost,
    dynamicCoverMask,
  };
  updateNavGridCovers(grid, covers);
  return grid;
}

export function updateNavGridCovers(
  grid: NavGrid,
  covers: ReadonlyArray<DestructibleCoverState>,
): void {
  grid.dynamicCoverMask.fill(0);
  for (const cov of covers) {
    if (cov.status === 'destroyed') continue;
    const minGx = Math.max(0, worldToGridX(grid, cov.x - 1.5));
    const maxGx = Math.min(grid.cols - 1, worldToGridX(grid, cov.x + 1.5));
    const minGz = Math.max(0, worldToGridZ(grid, cov.z - 1.5));
    const maxGz = Math.min(grid.rows - 1, worldToGridZ(grid, cov.z + 1.5));
    for (let gz = minGz; gz <= maxGz; gz++) {
      const wz = gridToWorldZ(grid, gz);
      for (let gx = minGx; gx <= maxGx; gx++) {
        const wx = gridToWorldX(grid, gx);
        if (Math.hypot(wx - cov.x, wz - cov.z) <= 1.55) {
          grid.dynamicCoverMask[gz * grid.cols + gx] = 1;
        }
      }
    }
  }
}

export function worldToGridX(grid: NavGrid, wx: number): number {
  return Math.max(
    0,
    Math.min(grid.cols - 1, Math.round((wx + grid.halfExtent) / grid.cellSize)),
  );
}

export function worldToGridZ(grid: NavGrid, wz: number): number {
  return Math.max(
    0,
    Math.min(grid.rows - 1, Math.round((wz + grid.halfExtent) / grid.cellSize)),
  );
}

export function gridToWorldX(grid: NavGrid, gx: number): number {
  return -grid.halfExtent + gx * grid.cellSize;
}

export function gridToWorldZ(grid: NavGrid, gz: number): number {
  return -grid.halfExtent + gz * grid.cellSize;
}

export function getCellTraversalCost(
  grid: NavGrid,
  gx: number,
  gz: number,
  treatCoversAsBlocked: boolean,
): number {
  if (gx < 0 || gx >= grid.cols || gz < 0 || gz >= grid.rows) return 0;
  const idx = gz * grid.cols + gx;
  const base = grid.staticCost[idx];
  if (base <= 0) return 0;
  if (grid.dynamicCoverMask[idx] > 0) {
    return treatCoversAsBlocked ? 0 : base + 4.5;
  }
  return base;
}

export function findNearestWalkableCell(
  grid: NavGrid,
  wx: number,
  wz: number,
  treatCoversAsBlocked: boolean,
  maxRadiusCells = 6,
): GridCoord | null {
  const startGx = worldToGridX(grid, wx);
  const startGz = worldToGridZ(grid, wz);
  if (getCellTraversalCost(grid, startGx, startGz, treatCoversAsBlocked) > 0) {
    return { gx: startGx, gz: startGz };
  }

  let best: GridCoord | null = null;
  let bestDist = Infinity;
  for (let r = 1; r <= maxRadiusCells; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const gx = startGx + dx;
        const gz = startGz + dz;
        if (getCellTraversalCost(grid, gx, gz, treatCoversAsBlocked) > 0) {
          const d = dx * dx + dz * dz;
          if (d < bestDist) {
            bestDist = d;
            best = { gx, gz };
          }
        }
      }
    }
    if (best) return best;
  }
  return null;
}

export function hasWalkableLineOfSight(
  grid: NavGrid,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  treatCoversAsBlocked: boolean,
): boolean {
  const dist = Math.hypot(x1 - x0, z1 - z0);
  if (dist < 0.25) return true;
  const steps = Math.max(4, Math.ceil(dist / 0.65));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const sx = x0 + (x1 - x0) * t;
    const sz = z0 + (z1 - z0) * t;
    if (!isWalkableTerrainPoint(sx, sz)) {
      return false;
    }
    const gx = worldToGridX(grid, sx);
    const gz = worldToGridZ(grid, sz);
    if (getCellTraversalCost(grid, gx, gz, treatCoversAsBlocked) <= 0) {
      return false;
    }
  }
  return true;
}

const NEIGHBOR_DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

class MinHeap {
  private readonly items: Array<{ idx: number; f: number }> = [];

  public get size(): number {
    return this.items.length;
  }

  public push(idx: number, f: number): void {
    this.items.push({ idx, f });
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.items[parent].f <= this.items[i].f) break;
      const tmp = this.items[parent];
      this.items[parent] = this.items[i];
      this.items[i] = tmp;
      i = parent;
    }
  }

  public pop(): number {
    const top = this.items[0].idx;
    const last = this.items.pop()!;
    if (this.items.length > 0) {
      this.items[0] = last;
      let i = 0;
      const len = this.items.length;
      while (true) {
        const left = i * 2 + 1;
        const right = i * 2 + 2;
        let smallest = i;
        if (left < len && this.items[left].f < this.items[smallest].f) smallest = left;
        if (right < len && this.items[right].f < this.items[smallest].f) smallest = right;
        if (smallest === i) break;
        const tmp = this.items[i];
        this.items[i] = this.items[smallest];
        this.items[smallest] = tmp;
        i = smallest;
      }
    }
    return top;
  }
}

function octileHeuristic(dx: number, dz: number): number {
  const ax = Math.abs(dx);
  const az = Math.abs(dz);
  const minD = Math.min(ax, az);
  const maxD = Math.max(ax, az);
  return (maxD - minD) + Math.SQRT2 * minD;
}

/**
 * Deterministic A* grid pathfinding with corner-cutting guards and line-of-sight string-pulling.
 * Routes units across the Stone Bridge and around deep glacial water, buildings, cliffs, and barricades.
 */
export function findPath(
  grid: NavGrid,
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  options?: {
    treatCoversAsBlocked?: boolean;
    smooth?: boolean;
    maxExpansions?: number;
  },
): WorldPoint2D[] {
  const treatCovers = options?.treatCoversAsBlocked ?? true;
  const smooth = options?.smooth ?? true;
  const maxExpansions = options?.maxExpansions ?? 1800;

  const startCell = findNearestWalkableCell(grid, startX, startZ, treatCovers, 7);
  const goalCell = findNearestWalkableCell(grid, goalX, goalZ, treatCovers, 7);
  if (!startCell || !goalCell) {
    return [];
  }

  if (startCell.gx === goalCell.gx && startCell.gz === goalCell.gz) {
    return [{ x: gridToWorldX(grid, goalCell.gx), z: gridToWorldZ(grid, goalCell.gz) }];
  }

  const totalCells = grid.cols * grid.rows;
  const gScore = new Float32Array(totalCells);
  gScore.fill(Infinity);
  const parent = new Int32Array(totalCells);
  parent.fill(-1);
  const closed = new Uint8Array(totalCells);

  const startIdx = startCell.gz * grid.cols + startCell.gx;
  const goalIdx = goalCell.gz * grid.cols + goalCell.gx;

  const open = new MinHeap();
  gScore[startIdx] = 0;
  open.push(startIdx, octileHeuristic(goalCell.gx - startCell.gx, goalCell.gz - startCell.gz));

  let bestPartialIdx = startIdx;
  let bestPartialH = Infinity;
  let expansions = 0;
  let foundGoal = false;

  while (open.size > 0 && expansions < maxExpansions) {
    const curIdx = open.pop();
    if (closed[curIdx]) continue;
    closed[curIdx] = 1;
    expansions += 1;

    if (curIdx === goalIdx) {
      foundGoal = true;
      break;
    }

    const cx = curIdx % grid.cols;
    const cz = (curIdx - cx) / grid.cols;
    const curH = octileHeuristic(goalCell.gx - cx, goalCell.gz - cz);
    if (curH < bestPartialH) {
      bestPartialH = curH;
      bestPartialIdx = curIdx;
    }

    for (const [dx, dz, stepDist] of NEIGHBOR_DIRS) {
      const nx = cx + dx;
      const nz = cz + dz;
      const nCost = getCellTraversalCost(grid, nx, nz, treatCovers);
      if (nCost <= 0) continue;

      // Prevent corner cutting across diagonal blocked tiles
      if (dx !== 0 && dz !== 0) {
        if (
          getCellTraversalCost(grid, cx + dx, cz, treatCovers) <= 0 ||
          getCellTraversalCost(grid, cx, cz + dz, treatCovers) <= 0
        ) {
          continue;
        }
      }

      const nIdx = nz * grid.cols + nx;
      if (closed[nIdx]) continue;

      const tentativeG = gScore[curIdx] + stepDist * nCost;
      if (tentativeG < gScore[nIdx]) {
        gScore[nIdx] = tentativeG;
        parent[nIdx] = curIdx;
        const h = octileHeuristic(goalCell.gx - nx, goalCell.gz - nz) * 0.72;
        open.push(nIdx, tentativeG + h);
      }
    }
  }

  const endIdx = foundGoal ? goalIdx : bestPartialIdx;
  const raw: WorldPoint2D[] = [];
  let trace = endIdx;
  while (trace !== -1 && trace !== startIdx) {
    const gx = trace % grid.cols;
    const gz = (trace - gx) / grid.cols;
    raw.push({ x: gridToWorldX(grid, gx), z: gridToWorldZ(grid, gz) });
    trace = parent[trace];
  }
  raw.reverse();

  if (raw.length === 0) return [];
  if (!smooth || raw.length <= 2) return raw;

  // Greedy line-of-sight string-pulling smoothing
  const smoothed: WorldPoint2D[] = [];
  let anchorX = startX;
  let anchorZ = startZ;
  let i = 0;

  while (i < raw.length) {
    let furthest = i;
    for (let j = raw.length - 1; j > i; j--) {
      if (
        hasWalkableLineOfSight(grid, anchorX, anchorZ, raw[j].x, raw[j].z, treatCovers)
      ) {
        furthest = j;
        break;
      }
    }
    const chosen = raw[furthest];
    smoothed.push(chosen);
    anchorX = chosen.x;
    anchorZ = chosen.z;
    i = furthest + 1;
  }

  return smoothed;
}
