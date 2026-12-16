export type WeatherKind = 'clear' | 'snow' | 'blizzard' | 'rain';

export type CameraModeId =
  | 'free-orbit'
  | 'auto-orbit'
  | 'command-overlook'
  | 'river-bridge'
  | 'torchlight-outpost'
  | 'ridge-panorama'
  | 'lake-warship'
  | 'base-yard'
  | 'combat-convoy';

export interface CameraPresetSpec {
  id: CameraModeId;
  label: string;
  kind: 'rotational' | 'fixed';
  hotkey: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  description: string;
}

export const WORLD_MESH_SIZE = 380;
export const WORLD_HALF_EXTENT = 165;
export const WORLD_PLAY_HALF_EXTENT = 112;

export interface RiverBridgeSpec {
  id: string;
  label: string;
  kind: 'timber' | 'stone' | 'steel';
  z: number;
  halfSpanX: number;
  halfWidthZ: number;
  deckY: number;
}

export interface OutpostSiteSpec {
  id: 'main-base' | 'outpost-alpha' | 'outpost-beta' | 'outpost-gamma';
  label: string;
  x: number;
  z: number;
  maxHp: number;
  plateauRadius: number;
}

export const OUTPOST_SITES: readonly OutpostSiteSpec[] = [
  { id: 'main-base', label: 'Main Base Citadel', x: 17.5, z: -3.5, maxHp: 2500, plateauRadius: 16 },
  { id: 'outpost-alpha', label: 'Outpost Alpha (North Gorge)', x: -56.0, z: -56.0, maxHp: 900, plateauRadius: 14 },
  { id: 'outpost-beta', label: 'Outpost Beta (West Canyon)', x: -62.0, z: 12.0, maxHp: 900, plateauRadius: 14 },
  { id: 'outpost-gamma', label: 'Outpost Gamma (East Ridge)', x: 64.0, z: 16.0, maxHp: 900, plateauRadius: 14 },
];

export const CAMERA_PRESETS: readonly CameraPresetSpec[] = [
  {
    id: 'free-orbit',
    label: 'Free Orbit',
    kind: 'rotational',
    hotkey: '1',
    position: [44, 30, 48],
    target: [0, 2, 0],
    fov: 50,
    description: 'Drag to rotate 360°, scroll to zoom, right-drag or WASD to pan across the 3x frontier',
  },
  {
    id: 'auto-orbit',
    label: 'Auto-Orbit',
    kind: 'rotational',
    hotkey: '2',
    position: [36, 20, -28],
    target: [0, 2.5, 0],
    fov: 46,
    description: 'Continuous scenic turntable rotation (drag anytime to steer)',
  },
  {
    id: 'command-overlook',
    label: 'Overlook',
    kind: 'fixed',
    hotkey: '3',
    position: [-39, 23, 50],
    target: [3.5, 4.2, 4.5],
    fov: 50,
    description: 'Fixed elevated strategic vista across glacial lake warship, bridge, village, and ice peaks',
  },
  {
    id: 'river-bridge',
    label: 'River Watch',
    kind: 'fixed',
    hotkey: '4',
    position: [-11.5, 4.5, 16.5],
    target: [-3.5, 4.8, -24.0],
    fov: 50,
    description: 'Fixed gorge-level view of river rapids, stone bridge, ice shelves, and northern peaks',
  },
  {
    id: 'torchlight-outpost',
    label: 'Outpost Fire',
    kind: 'fixed',
    hotkey: '5',
    position: [19.5, 6.8, 15.8],
    target: [10.8, 2.0, 2.2],
    fov: 46,
    description: 'Fixed tactical view of destructible cover, scouts, and brazier warmth',
  },
  {
    id: 'ridge-panorama',
    label: 'Ridge Sun',
    kind: 'fixed',
    hotkey: '6',
    position: [38, 11.0, 22],
    target: [12, 5.5, -24],
    fov: 50,
    description: 'Fixed village and alpine ridge panorama framing cottages, watchtower, and ice peaks',
  },
  {
    id: 'lake-warship',
    label: 'Warship',
    kind: 'fixed',
    hotkey: '7',
    position: [-25.5, 12.0, 54.5],
    target: [-2.0, 3.6, 36.0],
    fov: 50,
    description: 'Fixed lakeside maritime view framing the Frosthold Galleon and 74-gun Ship of the Line under full sail',
  },
  {
    id: 'base-yard',
    label: 'Base Yard',
    kind: 'fixed',
    hotkey: '8',
    position: [36.8, 15.2, 11.2],
    target: [18.5, 5.8, -5.2],
    fov: 50,
    description: 'Fixed base-building view framing the Command Lighthouse and active construction fleet',
  },
  {
    id: 'combat-convoy',
    label: 'Convoy',
    kind: 'fixed',
    hotkey: '9',
    position: [-13.0, 9.8, 16.5],
    target: [-23.0, 2.4, 2.5],
    fov: 50,
    description: 'Fixed patrol vantage framing post-apocalyptic combat and exploration vehicles',
  },
];

export interface WeatherPreset {
  kind: WeatherKind;
  label: string;
  baseTempC: number;
  windSpeedMps: number;
  snowIntensity: number;
  rainIntensity: number;
  fogDensity: number;
  wetness: number;
  skyTopHex: number;
  skyHorizonHex: number;
  sunIntensity: number;
}

export const WEATHER_PRESETS: Record<WeatherKind, WeatherPreset> = {
  clear: {
    kind: 'clear',
    label: 'Clear Frost',
    baseTempC: -3,
    windSpeedMps: 4.5,
    snowIntensity: 0.08,
    rainIntensity: 0,
    fogDensity: 0.0032,
    wetness: 0.1,
    skyTopHex: 0x5c7fa3,
    skyHorizonHex: 0xd9c8b4,
    sunIntensity: 2.35,
  },
  snow: {
    kind: 'snow',
    label: 'Heavy Snowfall',
    baseTempC: -9,
    windSpeedMps: 9.5,
    snowIntensity: 0.72,
    rainIntensity: 0,
    fogDensity: 0.0082,
    wetness: 0.05,
    skyTopHex: 0x627385,
    skyHorizonHex: 0xc2ccd6,
    sunIntensity: 1.45,
  },
  blizzard: {
    kind: 'blizzard',
    label: 'Arctic Blizzard',
    baseTempC: -21,
    windSpeedMps: 21.0,
    snowIntensity: 1.0,
    rainIntensity: 0,
    fogDensity: 0.0155,
    wetness: 0.0,
    skyTopHex: 0x435160,
    skyHorizonHex: 0x9aa9b8,
    sunIntensity: 0.85,
  },
  rain: {
    kind: 'rain',
    label: 'Freezing Rain',
    baseTempC: 2,
    windSpeedMps: 12.5,
    snowIntensity: 0,
    rainIntensity: 0.95,
    fogDensity: 0.0105,
    wetness: 0.92,
    skyTopHex: 0x3b4958,
    skyHorizonHex: 0x8997a3,
    sunIntensity: 0.95,
  },
};

export const WATER_LEVEL = 0.0;

/**
 * Deterministic river centerline X coordinate for a given Z coordinate.
 * Winds from the rocky northern gorge (z = -80) down past the stone bridge (z = -4)
 * into the wide glacial lake basin (z > 14).
 */
export function getRiverCenterX(z: number): number {
  return Math.sin(z * 0.048) * 9.5 + Math.cos(z * 0.022) * 3.0 - 4.0;
}

/**
 * Computes half-width of the water channel at Z.
 * Expands dramatically for z > 12 to form the glacial lake.
 */
export function getWaterHalfWidth(z: number): number {
  const baseRiverHalfWidth = 5.4 + Math.sin(z * 0.09) * 0.9;
  // Lake expansion in the south-west / south quadrant
  const lakeT = smoothstep(10, 34, z);
  return baseRiverHalfWidth + lakeT * 26.0;
}

/**
 * Smoothstep helper matching GLSL smoothstep.
 */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Returns 0..1 depth factor inside river/lake channel (1 = center of deep water).
 */
export function getRiverChannelFactor(x: number, z: number): number {
  const centerX = getRiverCenterX(z) + smoothstep(10, 40, z) * -6.0;
  const halfW = getWaterHalfWidth(z);
  const dist = Math.abs(x - centerX);
  if (dist >= halfW + 3.5) return 0;
  return 1 - smoothstep(halfW * 0.45, halfW + 3.5, dist);
}

export const RIVER_BRIDGE_SPECS: readonly RiverBridgeSpec[] = [
  {
    id: 'bridge-north-timber',
    label: 'North Gorge Timber Bridge',
    kind: 'timber',
    z: -54.0,
    halfSpanX: 10.5,
    halfWidthZ: 2.35,
    deckY: WATER_LEVEL + 3.05,
  },
  {
    id: 'bridge-central-stone',
    label: 'Central Stone Arch Bridge',
    kind: 'stone',
    z: -4.0,
    halfSpanX: 9.5,
    halfWidthZ: 2.35,
    deckY: WATER_LEVEL + 3.05,
  },
  {
    id: 'bridge-south-steel',
    label: 'South Steel Tactical Span',
    kind: 'steel',
    z: 12.5,
    halfSpanX: 10.8,
    halfWidthZ: 2.45,
    deckY: WATER_LEVEL + 3.1,
  },
];

export function getBridgeAt(x: number, z: number, padX = 0, padZ = 0): RiverBridgeSpec | null {
  for (const b of RIVER_BRIDGE_SPECS) {
    const cx = getRiverCenterX(b.z);
    if (Math.abs(z - b.z) <= b.halfWidthZ + padZ && Math.abs(x - cx) <= b.halfSpanX + padX) {
      return b;
    }
  }
  return null;
}

/**
 * Deterministic heightfield for the expanded 3x winter alpine canyon & outer outposts.
 * Shared across terrain geometry, tree/rock grounding, cover placement, road paths, and patrols.
 */
export function getTerrainHeight(x: number, z: number): number {
  // Base gentle valley bowl rising toward distant outer mountain ridges (3x wider valley floor)
  const distFromCenter = Math.hypot(x, z);
  const outerRidge = smoothstep(88, 175, distFromCenter) * 22.0;

  // Canyon gorge cliffs flanking the far northern river entrance (z < -76)
  const northGorgeCliffs =
    smoothstep(-72, -135, z) *
    (Math.sin(x * 0.065) * 2.6 + smoothstep(11, 44, Math.abs(x - getRiverCenterX(z))) * 12.0);

  // Rolling snowdrifts & tactical canyon ridges
  const hills =
    Math.sin(x * 0.048 + 0.4) * Math.cos(z * 0.045 - 0.3) * 1.55 +
    Math.sin(x * 0.11 - z * 0.08) * 0.44 +
    Math.cos(x * 0.025 + z * 0.028) * 1.75;

  // Flatten Central Main Base plateau + Three Outer Outpost plateaus
  let outpostFlatten = 1.0;
  for (const site of OUTPOST_SITES) {
    const d = Math.hypot(x - site.x, z - site.z);
    const f = 1 - smoothstep(site.plateauRadius * 0.55, site.plateauRadius * 1.3, d) * 0.78;
    outpostFlatten = Math.min(outpostFlatten, f);
  }

  // Flatten eastern village meadow around (x: 18..40, z: -28..-8)
  const villageDist = Math.hypot(x - 26, z + 18);
  const villageFlatten = 1 - smoothstep(10, 22, villageDist) * 0.75;

  let h = 2.15 + hills * outpostFlatten * villageFlatten + outerRidge + northGorgeCliffs;

  // Carve river channel & glacial lake basin below WATER_LEVEL (0.0)
  const waterFactor = getRiverChannelFactor(x, z);
  if (waterFactor > 0) {
    const bedDepth = -2.45 * waterFactor;
    h = h * (1 - waterFactor * 0.92) + bedDepth;
  }

  return h;
}

export function isInWater(x: number, z: number): boolean {
  return getTerrainHeight(x, z) < WATER_LEVEL - 0.05;
}

/**
 * Returns 0..1 mask indicating if (x, z) lies on the packed tactical road network
 * linking all 3 bridges, Main Base Citadel, and all 3 Outer Outposts.
 */
export function getRoadFactor(x: number, z: number): number {
  // Central east-west corridor crossing Stone Arch Bridge (z = -4)
  const centralCurveZ = -4.0 + Math.sin(x * 0.055) * 3.0;
  const centralRoad = x > -78 && x < 76 ? 1 - smoothstep(1.3, 3.0, Math.abs(z - centralCurveZ)) : 0;

  // North Gorge corridor crossing North Timber Bridge (z = -54) -> Outpost Alpha (-56, -56)
  const northCurveZ = -54.0 + Math.sin(x * 0.045) * 2.4;
  const northRoad = x > -76 && x < 68 ? 1 - smoothstep(1.2, 2.8, Math.abs(z - northCurveZ)) : 0;

  // South Steel corridor crossing South Steel Span (z = +12.5) -> Outpost Beta (-62, 12) & Outpost Gamma (64, 16)
  const southCurveZ = 12.5 + smoothstep(12, 68, x) * 3.5 + Math.sin(x * 0.05) * 1.8;
  const southRoad = x > -76 && x < 78 ? 1 - smoothstep(1.2, 2.8, Math.abs(z - southCurveZ)) : 0;

  // East tactical highway linking Outpost Gamma (64,16) -> Main Base (18,-4) -> NE Ridge
  const eastX = 24.0 + smoothstep(-20, 28, z) * 36.0 + Math.sin(z * 0.08) * 1.6;
  const eastSpur = z > -58 && z < 44 ? 1 - smoothstep(1.2, 2.7, Math.abs(x - eastX)) : 0;

  // West canyon convoy road linking Outpost Alpha (-56,-56) <-> Outpost Beta (-62, 12) <-> Tank Yard
  const westX = -56.0 + Math.sin(z * 0.06) * 3.5;
  const westSpur = z > -64 && z < 36 ? 1 - smoothstep(1.2, 2.8, Math.abs(x - westX)) : 0;

  return Math.max(centralRoad, northRoad, southRoad, eastSpur, westSpur);
}

/**
 * Computes unit movement speed multiplier (0.42 .. 1.12) from ambient temperature (°C),
 * active weather wetness/blizzard drag, and proximity to lit torches.
 *
 * - Warm/mild (> 0°C): ~1.00x (slight mud/rain drag in freezing rain)
 * - Moderate cold (-10°C): ~0.78x
 * - Severe frost (-25°C): ~0.46x
 * - Standing within torch warmth radius (+8°C effective microclimate) boosts speed up toward 1.0x.
 */
export function computeTorchWarmthBonus(
  unitX: number,
  unitZ: number,
  torches: ReadonlyArray<{ x: number; z: number; lit: boolean; radius?: number }>,
): number {
  let maxWarmthC = 0;
  for (const t of torches) {
    if (!t.lit) continue;
    const radius = t.radius ?? 9.5;
    const dist = Math.hypot(unitX - t.x, unitZ - t.z);
    if (dist < radius) {
      const falloff = 1 - smoothstep(1.5, radius, dist);
      maxWarmthC = Math.max(maxWarmthC, falloff * 12.0);
    }
  }
  return maxWarmthC;
}

export function computeUnitSpeedMultiplier(
  ambientTempC: number,
  weather: WeatherKind,
  torchWarmthC: number = 0,
): number {
  const effectiveTemp = ambientTempC + torchWarmthC;
  // Above 2°C -> 1.0; down to -25°C -> drops smoothly to 0.44
  let coldFactor = 1.0;
  if (effectiveTemp < 2) {
    const t = Math.min(1, Math.max(0, (2 - effectiveTemp) / 27));
    coldFactor = 1.0 - t * 0.56;
  }
  // Blizzard wind drag vs mild rain mud drag
  const weatherDrag = weather === 'blizzard' ? 0.9 : weather === 'rain' ? 0.94 : 1.0;
  return Number(Math.max(0.4, Math.min(1.08, coldFactor * weatherDrag)).toFixed(3));
}

export type CoverKind = 'barricade' | 'stone-wall' | 'supply-crates';
export type CoverStatus = 'intact' | 'damaged' | 'destroyed';

export interface DestructibleCoverState {
  id: string;
  label: string;
  kind: CoverKind;
  x: number;
  z: number;
  rotationY: number;
  hp: number;
  maxHp: number;
  status: CoverStatus;
}

export function createInitialCoverStates(): DestructibleCoverState[] {
  return [
    {
      id: 'cover-1',
      label: 'Bridgehead Timber Barricade',
      kind: 'barricade',
      x: 8.6,
      z: -1.4,
      rotationY: 0.45,
      hp: 100,
      maxHp: 100,
      status: 'intact',
    },
    {
      id: 'cover-2',
      label: 'Outpost Stone Breastwork',
      kind: 'stone-wall',
      x: 10.5,
      z: 4.5,
      rotationY: -0.45,
      hp: 140,
      maxHp: 140,
      status: 'intact',
    },
    {
      id: 'cover-3',
      label: 'Munitions & Timber Crates',
      kind: 'supply-crates',
      x: 16.5,
      z: 8.5,
      rotationY: 0.2,
      hp: 80,
      maxHp: 80,
      status: 'intact',
    },
    {
      id: 'cover-4',
      label: 'North Flank Palisade',
      kind: 'barricade',
      x: 12.2,
      z: -10.5,
      rotationY: 0.8,
      hp: 100,
      maxHp: 100,
      status: 'intact',
    },
    {
      id: 'cover-5',
      label: 'Lakeshore Stone Cover',
      kind: 'stone-wall',
      x: 8.6,
      z: 13.0,
      rotationY: -0.18,
      hp: 140,
      maxHp: 140,
      status: 'intact',
    },
    {
      id: 'cover-6',
      label: 'West Ford Barricade',
      kind: 'barricade',
      x: -14.0,
      z: -2.2,
      rotationY: -0.5,
      hp: 100,
      maxHp: 100,
      status: 'intact',
    },
  ];
}

export function deriveCoverStatus(hp: number, maxHp: number): CoverStatus {
  if (hp <= 0) return 'destroyed';
  if (hp < maxHp * 0.6) return 'damaged';
  return 'intact';
}

export function applyCoverDamage(
  cover: DestructibleCoverState,
  damage: number,
): { next: DestructibleCoverState; debrisBurst: number; shatteredNow: boolean } {
  if (cover.status === 'destroyed' || damage <= 0) {
    return { next: cover, debrisBurst: 0, shatteredNow: false };
  }
  const nextHp = Math.max(0, cover.hp - damage);
  const nextStatus = deriveCoverStatus(nextHp, cover.maxHp);
  const shatteredNow = nextStatus === 'destroyed';
  const debrisBurst = shatteredNow ? 22 : 9;
  return {
    next: {
      ...cover,
      hp: nextHp,
      status: nextStatus,
    },
    debrisBurst,
    shatteredNow,
  };
}

export function getCoverProtectionPercent(cover: DestructibleCoverState): number {
  if (cover.status === 'destroyed') return 0;
  if (cover.status === 'damaged') return 40;
  return cover.kind === 'stone-wall' ? 85 : 70;
}

/**
 * Computes water surface wave displacement at world (x, z) and elapsed time t.
 * Used for both buoyant boats/ice floes and matching shader wave motion.
 */
export function computeWaterWaveHeight(
  x: number,
  z: number,
  time: number,
  windSpeedMps: number,
): number {
  const ampScale = 0.04 + Math.min(0.14, windSpeedMps * 0.0055);
  // River flows toward +Z (north gorge -> south lake)
  const riverFlow = time * 1.85;
  const w1 = Math.sin(z * 0.55 - riverFlow + x * 0.25) * ampScale;
  const w2 = Math.cos(x * 0.42 + z * 0.31 - time * 1.1) * (ampScale * 0.65);
  return WATER_LEVEL + w1 + w2;
}

/**
 * Computes wind-driven tree trunk lean and bough sway angles (in radians).
 * Incorporates steady wind lean + traveling gust turbulence + local blast impulse.
 */
export function computeTreeSwayAngles(
  treeX: number,
  treeZ: number,
  time: number,
  windSpeedMps: number,
  gustPulse: number = 0,
): { leanX: number; leanZ: number } {
  const effectiveWind = windSpeedMps + gustPulse * 14.0;
  const baseLean = Math.min(0.16, effectiveWind * 0.0042);
  const phase = treeX * 0.21 + treeZ * 0.17;
  const harmonic =
    Math.sin(time * (1.4 + effectiveWind * 0.08) + phase) * 0.45 +
    Math.sin(time * 3.1 + phase * 1.7) * 0.2;
  const totalBend = baseLean * (1 + harmonic);
  // Wind blows predominantly toward +X, +Z diagonal
  return {
    leanX: totalBend * 0.45,
    leanZ: -totalBend * 0.85,
  };
}

export function celsiusToFahrenheit(c: number): number {
  return Math.round((c * 9) / 5 + 32);
}

/**
 * Advances dynamic weather cycle smoothly over elapsed simulation time.
 */
export function getNextDynamicWeather(current: WeatherKind): WeatherKind {
  const order: WeatherKind[] = ['clear', 'snow', 'blizzard', 'rain'];
  const idx = order.indexOf(current);
  return order[(idx + 1) % order.length];
}

export interface DiscoveryMistGrid {
  size: number;
  worldHalfExtent: number;
  data: Uint8Array;
  revealedCount: number;
}

export function createDiscoveryGrid(size = 160, worldHalfExtent = WORLD_HALF_EXTENT): DiscoveryMistGrid {
  return {
    size,
    worldHalfExtent,
    data: new Uint8Array(size * size),
    revealedCount: 0,
  };
}

/**
 * Permanently reveals terrain cells inside a circular brush around (worldX, worldZ).
 * Returns true if any new cell was discovered or brightened.
 */
export function revealDiscoveryCircle(
  grid: DiscoveryMistGrid,
  worldX: number,
  worldZ: number,
  radius: number,
): boolean {
  const { size, worldHalfExtent, data } = grid;
  const cellSize = (worldHalfExtent * 2) / size;
  const cx = ((worldX + worldHalfExtent) / (worldHalfExtent * 2)) * size;
  const cz = ((worldZ + worldHalfExtent) / (worldHalfExtent * 2)) * size;
  const cellRadius = radius / cellSize;

  const minX = Math.max(0, Math.floor(cx - cellRadius - 1));
  const maxX = Math.min(size - 1, Math.ceil(cx + cellRadius + 1));
  const minZ = Math.max(0, Math.floor(cz - cellRadius - 1));
  const maxZ = Math.min(size - 1, Math.ceil(cz + cellRadius + 1));

  let changed = false;
  for (let gz = minZ; gz <= maxZ; gz++) {
    for (let gx = minX; gx <= maxX; gx++) {
      const dx = gx - cx;
      const dz = gz - cz;
      const dist = Math.hypot(dx, dz);
      if (dist > cellRadius) continue;

      const falloff = 1 - smoothstep(cellRadius * 0.45, cellRadius, dist);
      const targetVal = Math.min(255, Math.round(falloff * 255));
      const idx = gz * size + gx;
      if (targetVal > data[idx]) {
        if (data[idx] < 128 && targetVal >= 128) {
          grid.revealedCount += 1;
        }
        data[idx] = targetVal;
        changed = true;
      }
    }
  }
  return changed;
}

export function sampleDiscoveryAt(
  grid: DiscoveryMistGrid,
  worldX: number,
  worldZ: number,
): number {
  const { size, worldHalfExtent, data } = grid;
  const gx = Math.max(
    0,
    Math.min(size - 1, Math.round(((worldX + worldHalfExtent) / (worldHalfExtent * 2)) * (size - 1))),
  );
  const gz = Math.max(
    0,
    Math.min(size - 1, Math.round(((worldZ + worldHalfExtent) / (worldHalfExtent * 2)) * (size - 1))),
  );
  return data[gz * size + gx] / 255;
}

export function getDiscoveryProgressPercent(grid: DiscoveryMistGrid): number {
  const total = grid.size * grid.size;
  if (total === 0) return 0;
  return Math.min(100, Math.round((grid.revealedCount / total) * 100));
}

/**
 * Computes temporary snow footprint lifetime duration (in seconds) from ambient temperature (°C).
 * Colder freezing air preserves tracks much longer (~22s at -25°C),
 * while warmer temperatures melt and erase tracks rapidly (~2.4s at +8°C).
 */
export function computeFootprintLifetimeSec(ambientTempC: number): number {
  const clamped = Math.max(-25, Math.min(8, ambientTempC));
  const warmT = (clamped + 25) / 33;
  return Number((22.0 - Math.pow(warmT, 0.82) * 19.6).toFixed(2));
}

/**
 * Returns true if world (x, z) is snow-covered ground where walking units leave footprints
 * (excludes river/lake water and the stone bridge deck).
 */
export function isSnowGroundForFootprints(x: number, z: number): boolean {
  if (isInWater(x, z)) return false;
  if (getBridgeAt(x, z, 0.2, 0)) {
    return false;
  }
  return true;
}

/**
 * Computes normalized visual wind-swirl intensity from steady wind speed and transient gustPulse (0..1).
 * Scales smoothly from calm frost (~0.18) through blizzard (~0.88) up to ~1.75 during active wind gusts.
 */
export function computeWindGustIntensity(windSpeedMps: number, gustPulse: number): number {
  const base = Math.max(0, windSpeedMps) / 24.0;
  const gust = Math.max(0, gustPulse) * 0.92;
  return Number(Math.min(1.85, base + gust).toFixed(3));
}

/**
 * Computes 3D swirling snow/dust particle velocity combining prevailing valley wind
 * with rotating curl eddies and upward gust turbulence.
 */
export function computeSwirlVelocity(
  x: number,
  z: number,
  time: number,
  seed: number,
  windSpeedMps: number,
  gustPulse: number,
): { vx: number; vy: number; vz: number } {
  const effectiveWind = windSpeedMps + gustPulse * 14.0;
  const baseVx = effectiveWind * 0.48;
  const baseVz = -effectiveWind * 0.78;

  // Rotating spatial eddy field (swirl vortices across terrain)
  const swirlFreq = 0.14;
  const phase = x * swirlFreq + z * swirlFreq * 0.85 + time * (1.4 + gustPulse * 2.1) + seed;
  const eddyStrength = 1.35 + effectiveWind * 0.16 + gustPulse * 4.4;

  const swirlX = Math.cos(phase) * eddyStrength - Math.sin(z * 0.19 - time * 1.6 + seed) * (eddyStrength * 0.55);
  const swirlZ = Math.sin(phase) * eddyStrength + Math.cos(x * 0.19 + time * 1.5 + seed) * (eddyStrength * 0.55);
  const liftY =
    (Math.sin(phase * 1.35 + seed) * 0.85 + gustPulse * 1.45) * (0.65 + effectiveWind * 0.05);

  return {
    vx: baseVx + swirlX,
    vy: liftY,
    vz: baseVz + swirlZ,
  };
}

export type IceMountainSurface = 'rock' | 'ice' | 'snow';

/**
 * Deterministic ridged-multifractal elevation profile for jagged alpine ICE mountains.
 * Produces sharp central & secondary crests, carved snow couloirs/gullies, and smooth talus aprons.
 */
export function computeIceMountainElevation(
  localX: number,
  localZ: number,
  baseRadius: number,
  peakHeight: number,
  seed: number,
): number {
  const r = Math.hypot(localX, localZ);
  if (r >= baseRadius) return 0;

  const u = r / baseRadius; // 0 at peak, 1 at skirt edge
  const falloff = Math.pow(1 - u, 1.55);
  const angle = Math.atan2(localZ, localX);

  // Star-shaped primary arêtes radiating from summit
  const ridgeA = 1 - Math.abs(Math.sin(angle * 3.0 + seed * 1.1));
  const ridgeB = 1 - Math.abs(Math.sin(angle * 5.0 - seed * 1.7 + u * 2.4));
  const ridgeC = 1 - Math.abs(Math.cos(localX * 0.24 + localZ * 0.19 + seed));

  // Secondary sub-peak shoulder offset from center
  const subX = localX - Math.cos(seed * 2.1) * baseRadius * 0.28;
  const subZ = localZ - Math.sin(seed * 2.1) * baseRadius * 0.28;
  const subU = Math.min(1, Math.hypot(subX, subZ) / (baseRadius * 0.58));
  const subPeak = Math.pow(1 - subU, 1.9) * 0.52;

  // Sharp ridged crag modulation concentrated in mid-to-upper flanks
  const flankMask = smoothstep(0.05, 0.3, u) * (1 - smoothstep(0.65, 0.98, u));
  const crag = (ridgeA * 0.48 + ridgeB * 0.34 + ridgeC * 0.18) * flankMask;

  // Vertical snow-filled gullies carved down upper faces
  const gully = Math.pow(Math.max(0, Math.sin(angle * 7.0 + seed * 0.7)), 3) * flankMask * 0.14;

  const heightNorm = Math.max(0, falloff * (0.72 + crag * 0.42 - gully) + subPeak * 0.45);
  return Math.min(peakHeight * 1.15, heightNorm * peakHeight);
}

/**
 * Classifies an ICE mountain vertex into dark craggy basalt rock, luminous glacial blue ice,
 * or bright alpine snow based on slope flatness (normalY), normalized elevation, and ridge exposure.
 */
export function classifyIceMountainSurface(
  elevationNorm: number,
  normalY: number,
  iceMask: number,
): IceMountainSurface {
  // Lower sweeping snow aprons & flat shelves accumulate thick snow
  if (elevationNorm < 0.22 || normalY >= 0.72) {
    return 'snow';
  }
  // Exposed wind-scoured mid/upper ridges & fractured serac faces show glacial blue ice
  if (elevationNorm > 0.28 && normalY >= 0.5 && normalY < 0.72 && iceMask > 0.52) {
    return 'ice';
  }
  // Steep vertical cliffs & sharp dark granite ridges
  if (normalY < 0.58 && elevationNorm > 0.24) {
    return 'rock';
  }
  return 'snow';
}

export interface ShipKinematics {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  forwardSpeed: number;
  sailBillow: number;
}

/**
 * Computes real-time 6-DOF sailing hydrodynamics for the 74-gun Ship of the Line
 * cruising an elliptical patrol course across the deep glacial lake basin.
 */
export function computeShipKinematics(
  elapsed: number,
  windSpeedMps: number,
  gustPulse: number,
): ShipKinematics {
  const centerX = 1.5;
  const centerZ = 31.0;
  const rx = 9.5;
  const rz = 6.2;

  // Sailing speed responds realistically to wind & gusts
  const effectiveWind = Math.max(2.0, windSpeedMps + gustPulse * 12.0);
  const angularSpeed = 0.095 + Math.min(0.11, effectiveWind * 0.0042);
  const theta = elapsed * angularSpeed + 0.35;

  const x = centerX + Math.cos(theta) * rx;
  const z = centerZ + Math.sin(theta) * rz;

  // Velocity tangent (+Z forward ship frame -> atan2(vx, vz))
  const vx = -Math.sin(theta) * rx * angularSpeed;
  const vz = Math.cos(theta) * rz * angularSpeed;
  const forwardSpeed = Math.hypot(vx, vz);
  const yaw = Math.atan2(vx, vz);

  // Sample water surface across bow/stern & port/starboard for authentic pitch/roll/heave
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const halfLen = 4.6;
  const halfBeam = 1.45;
  const hBow = computeWaterWaveHeight(x + sinY * halfLen, z + cosY * halfLen, elapsed, windSpeedMps);
  const hStern = computeWaterWaveHeight(x - sinY * halfLen, z - cosY * halfLen, elapsed, windSpeedMps);
  const hPort = computeWaterWaveHeight(x + cosY * halfBeam, z - sinY * halfBeam, elapsed, windSpeedMps);
  const hStbd = computeWaterWaveHeight(x - cosY * halfBeam, z + sinY * halfBeam, elapsed, windSpeedMps);
  const hCenter = (hBow + hStern + hPort + hStbd) * 0.25;

  // Hydrodynamic pitch + wind-driven heel/roll (gentle realistic lean during turns & gusts)
  const wavePitch = Math.atan2(hStern - hBow, halfLen * 2) * 0.85;
  const waveRoll = Math.atan2(hStbd - hPort, halfBeam * 2) * 0.65;
  const windHeel = (0.045 + Math.min(0.14, effectiveWind * 0.0045)) * Math.sin(theta * 1.0 + 0.6);
  const gustRock = Math.sin(elapsed * 2.2) * (0.015 + gustPulse * 0.04);

  const sailBillow = Number(Math.min(1.45, 0.72 + effectiveWind * 0.025 + gustPulse * 0.28).toFixed(3));

  return {
    x,
    y: hCenter - 0.08,
    z,
    yaw,
    pitch: wavePitch + Math.sin(elapsed * 1.45) * 0.018,
    roll: waveRoll + windHeel + gustRock,
    forwardSpeed,
    sailBillow,
  };
}

/**
 * Computes real-time 6-DOF sailing hydrodynamics for the 3-masted Frosthold Galleon
 * patrolling the southern glacial lake basin clear of the 74-gun Ship of the Line.
 */
export function computeGalleonKinematics(
  elapsed: number,
  windSpeedMps: number,
  gustPulse: number,
): ShipKinematics {
  const centerX = -5.5;
  const centerZ = 45.2;
  const rx = 8.4;
  const rz = 4.0;

  const effectiveWind = Math.max(2.0, windSpeedMps + gustPulse * 12.0);
  const angularSpeed = 0.082 + Math.min(0.095, effectiveWind * 0.0036);
  // Opposite patrol phase & slightly offset direction so both warships frame the lake vista cleanly
  const theta = -elapsed * angularSpeed + 2.45;

  const x = centerX + Math.cos(theta) * rx;
  const z = centerZ + Math.sin(theta) * rz;

  const vx = Math.sin(theta) * rx * angularSpeed;
  const vz = -Math.cos(theta) * rz * angularSpeed;
  const forwardSpeed = Math.hypot(vx, vz);
  const yaw = Math.atan2(vx, vz);

  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const halfLen = 4.4;
  const halfBeam = 1.4;
  const hBow = computeWaterWaveHeight(x + sinY * halfLen, z + cosY * halfLen, elapsed, windSpeedMps);
  const hStern = computeWaterWaveHeight(x - sinY * halfLen, z - cosY * halfLen, elapsed, windSpeedMps);
  const hPort = computeWaterWaveHeight(x + cosY * halfBeam, z - sinY * halfBeam, elapsed, windSpeedMps);
  const hStbd = computeWaterWaveHeight(x - cosY * halfBeam, z + sinY * halfBeam, elapsed, windSpeedMps);
  const hCenter = (hBow + hStern + hPort + hStbd) * 0.25;

  const wavePitch = Math.atan2(hStern - hBow, halfLen * 2) * 0.88;
  const waveRoll = Math.atan2(hStbd - hPort, halfBeam * 2) * 0.68;
  const windHeel = (0.04 + Math.min(0.13, effectiveWind * 0.0042)) * Math.cos(theta + 0.4);
  const gustRock = Math.sin(elapsed * 2.0 + 1.2) * (0.015 + gustPulse * 0.038);

  const sailBillow = Number(Math.min(1.45, 0.74 + effectiveWind * 0.024 + gustPulse * 0.26).toFixed(3));

  return {
    x,
    y: hCenter - 0.06,
    z,
    yaw,
    pitch: wavePitch + Math.sin(elapsed * 1.3 + 0.9) * 0.018,
    roll: waveRoll + windHeel + gustRock,
    forwardSpeed,
    sailBillow,
  };
}

export interface FlagPhysicsParams {
  waveSpeed: number;
  waveFreq: number;
  flutterAmp: number;
  droopY: number;
  extensionX: number;
}

/**
 * Computes cloth wave parameters for naval flags and commissioning pennants
 * based on ambient wind speed and transient gusts.
 */
export function computeFlagPhysicsParams(
  windSpeedMps: number,
  gustPulse: number,
): FlagPhysicsParams {
  const eff = Math.max(0.5, windSpeedMps + gustPulse * 15.0);
  const t = Math.min(1.4, eff / 22.0);
  return {
    waveSpeed: Number((4.8 + t * 9.5).toFixed(3)),
    waveFreq: Number((4.2 + t * 2.6).toFixed(3)),
    flutterAmp: Number((0.06 + t * 0.16).toFixed(3)),
    droopY: Number(Math.max(0.02, 0.28 - t * 0.24).toFixed(3)),
    extensionX: Number(Math.min(1.06, 0.86 + t * 0.18).toFixed(3)),
  };
}

/**
 * Computes a local flag Y-rotation (radians) so boat flags weathervane dynamically
 * toward the prevailing arctic wind (+X/+Z diagonal) relative to the boat's heading,
 * blended with gusts and organic aerodynamic tail swirl.
 */
export function computeFlagWeathervaneYaw(
  boatYaw: number,
  elapsed: number,
  windSpeedMps: number,
  gustPulse: number,
  phaseOffset: number = 0,
): number {
  // Prevailing winter wind blows toward (+X, +Z) ~ +0.98 rad in world space;
  // flag cloth mesh extends along local +X when rotation.y === 0.
  const worldWindBlowAngle = Math.atan2(0.55, 0.85) + Math.sin(elapsed * 0.35) * 0.08;
  // Blend steady wind direction with aft relative airflow (-boatYaw - PI/2 aligns +X toward -Z stern)
  const localWindX = Math.cos(worldWindBlowAngle + boatYaw);
  const localWindZ = Math.sin(worldWindBlowAngle + boatYaw);
  const windWeight = Math.min(0.85, 0.35 + (windSpeedMps + gustPulse * 12.0) * 0.025);
  const aftDirX = 0; // local -Z is aft -> in plane rotation.y = PI/2 sends +X to -Z
  const aftDirZ = 1;
  const dirX = localWindX * windWeight + aftDirX * (1 - windWeight);
  const dirZ = localWindZ * windWeight + aftDirZ * (1 - windWeight);
  const baseLocalYaw = Math.atan2(-dirZ, dirX);
  const gustSwirl =
    Math.sin(elapsed * (3.1 + windSpeedMps * 0.16) + phaseOffset) *
    (0.06 + Math.min(0.18, windSpeedMps * 0.006 + gustPulse * 0.12));
  return baseLocalYaw + gustSwirl;
}

export const CANNON_GRAVITY = 18.0;

export interface BallisticSample {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

/**
 * Evaluates exact projectile position & velocity under constant gravity at elapsed flight time t.
 */
export function evaluateBallisticState(
  x0: number,
  y0: number,
  z0: number,
  vx0: number,
  vy0: number,
  vz0: number,
  t: number,
  gravity: number = CANNON_GRAVITY,
): BallisticSample {
  return {
    x: x0 + vx0 * t,
    y: y0 + vy0 * t - 0.5 * gravity * t * t,
    z: z0 + vz0 * t,
    vx: vx0,
    vy: vy0 - gravity * t,
    vz: vz0,
  };
}

/**
 * Solves initial launch velocity to follow a parabolic arc from start to target in flightDuration seconds.
 */
export function solveBallisticArcVelocity(
  startX: number,
  startY: number,
  startZ: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  flightDuration: number,
  gravity: number = CANNON_GRAVITY,
): { vx: number; vy: number; vz: number } {
  const T = Math.max(0.25, flightDuration);
  return {
    vx: (targetX - startX) / T,
    vy: (targetY - startY + 0.5 * gravity * T * T) / T,
    vz: (targetZ - startZ) / T,
  };
}

export interface CannonImpactPrediction {
  impacted: boolean;
  surface: 'water' | 'terrain';
  x: number;
  y: number;
  z: number;
  flightTime: number;
}

/**
 * Traces a projectile trajectory until it strikes either glacial lake/river water (WATER_LEVEL)
 * or elevated snow/rock terrain (getTerrainHeight).
 */
export function predictCannonImpact(
  x0: number,
  y0: number,
  z0: number,
  vx0: number,
  vy0: number,
  vz0: number,
  gravity: number = CANNON_GRAVITY,
  maxTime: number = 6.0,
  stepSec: number = 0.03,
): CannonImpactPrediction {
  let prevT = 0;
  let prevState = evaluateBallisticState(x0, y0, z0, vx0, vy0, vz0, 0, gravity);
  let prevClearance = prevState.y - Math.max(WATER_LEVEL, getTerrainHeight(prevState.x, prevState.z));

  for (let t = stepSec; t <= maxTime + 1e-6; t += stepSec) {
    const s = evaluateBallisticState(x0, y0, z0, vx0, vy0, vz0, t, gravity);
    const groundY = getTerrainHeight(s.x, s.z);
    const hitFloorY = Math.max(WATER_LEVEL, groundY);
    const clearance = s.y - hitFloorY;

    if (clearance <= 0) {
      const denom = prevClearance - clearance;
      const frac = denom > 1e-5 ? Math.max(0, Math.min(1, prevClearance / denom)) : 0.5;
      const hitT = prevT + (t - prevT) * frac;
      const hitState = evaluateBallisticState(x0, y0, z0, vx0, vy0, vz0, hitT, gravity);
      const finalGround = getTerrainHeight(hitState.x, hitState.z);
      const isWater = finalGround < WATER_LEVEL - 0.04;
      return {
        impacted: true,
        surface: isWater ? 'water' : 'terrain',
        x: hitState.x,
        y: isWater ? WATER_LEVEL : finalGround,
        z: hitState.z,
        flightTime: hitT,
      };
    }

    prevT = t;
    prevState = s;
    prevClearance = clearance;
  }

  const end = evaluateBallisticState(x0, y0, z0, vx0, vy0, vz0, maxTime, gravity);
  const endGround = getTerrainHeight(end.x, end.z);
  return {
    impacted: false,
    surface: endGround < WATER_LEVEL - 0.04 ? 'water' : 'terrain',
    x: end.x,
    y: Math.max(WATER_LEVEL, endGround),
    z: end.z,
    flightTime: maxTime,
  };
}
export type TimeOfDayKind = 'morning' | 'afternoon' | 'night';

export interface TimeOfDayPreset {
  kind: TimeOfDayKind;
  label: string;
  sunDir: [number, number, number];
  sunColorHex: number;
  sunIntensityMult: number;
  ambientIntensity: number;
  rimIntensity: number;
  skyTopHex: number;
  skyHorizonHex: number;
  fogMultiplier: number;
  nightFactor: number;
  ledBoost: number;
  lighthouseIntensity: number;
  exposure: number;
}

export const TIME_OF_DAY_PRESETS: Record<TimeOfDayKind, TimeOfDayPreset> = {
  morning: {
    kind: 'morning',
    label: 'Morning',
    sunDir: [54, 18, -24],
    sunColorHex: 0xffba7a,
    sunIntensityMult: 0.96,
    ambientIntensity: 0.78,
    rimIntensity: 0.58,
    skyTopHex: 0x3f628c,
    skyHorizonHex: 0xebb58e,
    fogMultiplier: 1.12,
    nightFactor: 0.05,
    ledBoost: 0.95,
    lighthouseIntensity: 0.75,
    exposure: 1.06,
  },
  afternoon: {
    kind: 'afternoon',
    label: 'Afternoon',
    sunDir: [34, 42, -26],
    sunColorHex: 0xffebd1,
    sunIntensityMult: 1.12,
    ambientIntensity: 0.96,
    rimIntensity: 0.7,
    skyTopHex: 0x52759b,
    skyHorizonHex: 0xc8d4e0,
    fogMultiplier: 1.0,
    nightFactor: 0.0,
    ledBoost: 0.6,
    lighthouseIntensity: 0.35,
    exposure: 1.08,
  },
  night: {
    kind: 'night',
    label: 'Night',
    sunDir: [-28, 38, 22],
    sunColorHex: 0x7ba4d9,
    sunIntensityMult: 0.24,
    ambientIntensity: 0.3,
    rimIntensity: 0.42,
    skyTopHex: 0x050912,
    skyHorizonHex: 0x101928,
    fogMultiplier: 1.62,
    nightFactor: 1.0,
    ledBoost: 1.75,
    lighthouseIntensity: 1.55,
    exposure: 0.95,
  },
};

export function getNextTimeOfDay(current: TimeOfDayKind): TimeOfDayKind {
  const order: TimeOfDayKind[] = ['morning', 'afternoon', 'night'];
  const idx = order.indexOf(current);
  return order[(idx + 1) % order.length];
}

export interface ComputedTimeLighting {
  sunIntensity: number;
  fogDensity: number;
  ambientIntensity: number;
  ledGlowScale: number;
  lighthouseGlowScale: number;
  nightFactor: number;
}

/**
 * Combines active weather preset with active Morning / Afternoon / Night time-of-day
 * to drive survival-horror fog thickness, lighting intensity, and vehicle/lighthouse LEDs.
 */
export function computeTimeLightingParams(
  weather: WeatherKind,
  timeOfDay: TimeOfDayKind,
): ComputedTimeLighting {
  const wp = WEATHER_PRESETS[weather];
  const tp = TIME_OF_DAY_PRESETS[timeOfDay];
  const fogBase = Math.max(0.0068, wp.fogDensity);
  return {
    sunIntensity: Number((wp.sunIntensity * tp.sunIntensityMult).toFixed(3)),
    fogDensity: Number((fogBase * tp.fogMultiplier).toFixed(5)),
    ambientIntensity: tp.ambientIntensity,
    ledGlowScale: tp.ledBoost,
    lighthouseGlowScale: tp.lighthouseIntensity,
    nightFactor: tp.nightFactor,
  };
}

/**
 * Computes sweeping 360-degree angular rotation (in radians) for the Main Base Lighthouse beam.
 */
export function computeLighthouseBeamAngle(elapsedSec: number, angularSpeedRad = 0.62): number {
  const raw = elapsedSec * angularSpeedRad;
  const twoPi = Math.PI * 2;
  return ((raw % twoPi) + twoPi) % twoPi;
}

/**
 * Returns realistic white front LED, red rear LED, and amber strobe emission strengths
 * scaled dynamically by Time of Day.
 */
export function getVehicleLedIntensities(
  timeOfDay: TimeOfDayKind,
  beaconPulse01: number,
): {
  frontWhite: number;
  rearRed: number;
  amberStrobe: number;
  beamOpacity: number;
} {
  const scale = TIME_OF_DAY_PRESETS[timeOfDay].ledBoost;
  const clampedPulse = Math.max(0, Math.min(1, beaconPulse01));
  return {
    frontWhite: Number((1.75 * scale).toFixed(3)),
    rearRed: Number((1.55 * scale).toFixed(3)),
    amberStrobe: Number(((0.35 + clampedPulse * 1.95) * scale).toFixed(3)),
    beamOpacity: Number(Math.min(0.46, 0.14 * scale).toFixed(3)),
  };
}

export interface VehicleTerrainPose {
  y: number;
  pitch: number;
  roll: number;
}

/**
 * Computes terrain-grounded elevation + slope pitch & roll across a vehicle's wheelbase and track width
 * so wheels/tracks stay planted cleanly on alpine drifts without hovering or sinking.
 */
export function computeVehicleTerrainPose(
  x: number,
  z: number,
  headingYaw: number,
  halfWheelBase = 1.35,
  halfTrack = 0.78,
): VehicleTerrainPose {
  const sinY = Math.sin(headingYaw);
  const cosY = Math.cos(headingYaw);

  const sampleGround = (sx: number, sz: number) => {
    let gy = getTerrainHeight(sx, sz);
    const bridge = getBridgeAt(sx, sz, 0, -0.1);
    if (bridge) {
      gy = Math.max(gy, bridge.deckY);
    }
    return Math.max(WATER_LEVEL + 0.05, gy);
  };

  const hCenter = sampleGround(x, z);
  const hFwd = sampleGround(x + sinY * halfWheelBase, z + cosY * halfWheelBase);
  const hBack = sampleGround(x - sinY * halfWheelBase, z - cosY * halfWheelBase);
  const hRight = sampleGround(x + cosY * halfTrack, z - sinY * halfTrack);
  const hLeft = sampleGround(x - cosY * halfTrack, z + sinY * halfTrack);

  const pitch = -Math.atan2(hFwd - hBack, halfWheelBase * 2);
  const roll = Math.atan2(hRight - hLeft, halfTrack * 2);
  const blendedY = (hCenter * 2 + hFwd + hBack + hRight + hLeft) / 6;

  return {
    y: blendedY,
    pitch: Math.max(-0.42, Math.min(0.42, pitch)),
    roll: Math.max(-0.36, Math.min(0.36, roll)),
  };
}
