import { getRiverCenterX } from './simulation';

export const R2_BASE_URL = 'https://pub-ef1e999e30fa47c19d101dcc49951511.r2.dev';

export type CharacterId = 'andree' | 'hanako' | 'julu' | 'mika' | 'nuku' | 'yuka';
export type AnimPackId = 'female' | 'pistol' | 'rifle' | 'crouch';
export type SquadStance = 'patrol' | 'pistol' | 'rifle' | 'crouch';
export type UnitGender = 'male' | 'female';
export type AssetKind = 'character' | 'animation';

export type AssetLoadStatus =
  | 'queued'
  | 'downloading'
  | 'parsing'
  | 'ready'
  | 'error';

export interface R2CharacterSpec {
  id: CharacterId;
  label: string;
  role: string;
  gender: UnitGender;
  filename: string;
  url: string;
  expectedBytes: number;
  priority: number;
  defaultPatrolPack: AnimPackId;
  allowedAnimPacks: readonly AnimPackId[];
  accentHex: number;
  baseSpeed: number;
  waypoints: ReadonlyArray<readonly [number, number]>;
}

export interface R2AnimPackSpec {
  id: AnimPackId;
  label: string;
  filename: string;
  url: string;
  expectedBytes: number;
  priority: number;
  maleSafe: boolean;
}

export interface R2AssetManifestItem {
  id: string;
  label: string;
  kind: AssetKind;
  filename: string;
  url: string;
  proxyUrl: string;
  expectedBytes: number;
  priority: number;
  characterId?: CharacterId;
  animPackId?: AnimPackId;
}

export interface AssetProgressItem {
  id: string;
  label: string;
  kind: AssetKind;
  filename: string;
  status: AssetLoadStatus;
  loadedBytes: number;
  totalBytes: number;
  progress: number; // 0..1
  error: string | null;
}

export interface AssetLoadingSummary {
  totalAssets: number;
  readyCount: number;
  errorCount: number;
  activeDownloads: number;
  loadedBytes: number;
  totalBytes: number;
  overallProgress: number; // 0..1
  allReady: boolean;
}

export const R2_ANIMATION_PACKS: Record<AnimPackId, R2AnimPackSpec> = {
  pistol: {
    id: 'pistol',
    label: 'Pistol Animations',
    filename: 'Pistol_Animations.glb',
    url: `${R2_BASE_URL}/Pistol_Animations.glb`,
    expectedBytes: 19_340_000,
    priority: 1,
    maleSafe: true,
  },
  female: {
    id: 'female',
    label: 'Female Animations',
    filename: 'Female_Animations.glb',
    url: `${R2_BASE_URL}/Female_Animations.glb`,
    expectedBytes: 45_731_672,
    priority: 2,
    maleSafe: false,
  },
  crouch: {
    id: 'crouch',
    label: 'Crouch Animations',
    filename: 'Crouch_Animations.glb',
    url: `${R2_BASE_URL}/Crouch_Animations.glb`,
    expectedBytes: 117_309_836,
    priority: 9,
    maleSafe: true,
  },
  rifle: {
    id: 'rifle',
    label: 'Rifle Animations',
    filename: 'Rifle_Animations.glb',
    url: `${R2_BASE_URL}/Rifle_Animations.glb`,
    expectedBytes: 124_413_880,
    priority: 10,
    maleSafe: true,
  },
};

const BRIDGE_X = getRiverCenterX(-4.0);

export const R2_CHARACTER_SPECS: readonly R2CharacterSpec[] = [
  {
    id: 'andree',
    label: 'Andree',
    role: 'Pointman',
    gender: 'male',
    filename: 'ANDREE_pbr.glb',
    url: `${R2_BASE_URL}/ANDREE_pbr.glb`,
    expectedBytes: 53_710_032,
    priority: 3,
    // Strictly male-safe packs only (NEVER 'female')
    defaultPatrolPack: 'pistol',
    allowedAnimPacks: ['pistol', 'rifle', 'crouch'],
    accentHex: 0x38bdf8,
    baseSpeed: 2.35,
    waypoints: [
      [-17.5, -10.2],
      [-13.8, -12.6],
      [-15.2, -16.8],
      [-21.5, -13.2],
    ],
  },
  {
    id: 'hanako',
    label: 'Hanako',
    role: 'Vanguard',
    gender: 'female',
    filename: 'Hanako_.glb',
    url: `${R2_BASE_URL}/Hanako_.glb`,
    expectedBytes: 58_800_000,
    priority: 4,
    defaultPatrolPack: 'female',
    allowedAnimPacks: ['female', 'pistol', 'rifle', 'crouch'],
    accentHex: 0xf472b6,
    baseSpeed: 2.45,
    waypoints: [
      [11.2, 1.8],
      [15.6, 5.0],
      [18.2, 0.8],
      [12.4, -2.4],
    ],
  },
  {
    id: 'julu',
    label: 'Julu',
    role: 'Pathfinder',
    gender: 'female',
    filename: 'JULU_pbr.glb',
    url: `${R2_BASE_URL}/JULU_pbr.glb`,
    expectedBytes: 60_920_000,
    priority: 5,
    defaultPatrolPack: 'female',
    allowedAnimPacks: ['female', 'pistol', 'rifle', 'crouch'],
    accentHex: 0xfbbf24,
    baseSpeed: 2.4,
    waypoints: [
      [21.2, -13.4],
      [26.5, -10.5],
      [23.2, -5.4],
      [18.6, -11.6],
    ],
  },
  {
    id: 'mika',
    label: 'Mika',
    role: 'Bridge Guard',
    gender: 'female',
    filename: 'MIKA.glb',
    url: `${R2_BASE_URL}/MIKA.glb`,
    expectedBytes: 54_380_000,
    priority: 6,
    defaultPatrolPack: 'female',
    allowedAnimPacks: ['female', 'pistol', 'rifle', 'crouch'],
    accentHex: 0x34d399,
    baseSpeed: 2.38,
    waypoints: [
      [BRIDGE_X - 6.8, -4.0],
      [BRIDGE_X + 6.8, -4.0],
      [8.2, -1.6],
      [4.2, -5.0],
    ],
  },
  {
    id: 'nuku',
    label: 'Nuku',
    role: 'Shore Recon',
    gender: 'female',
    filename: 'NUKU.glb',
    url: `${R2_BASE_URL}/NUKU.glb`,
    expectedBytes: 54_380_000,
    priority: 7,
    defaultPatrolPack: 'female',
    allowedAnimPacks: ['female', 'pistol', 'rifle', 'crouch'],
    accentHex: 0xa78bfa,
    baseSpeed: 2.32,
    waypoints: [
      [9.4, 9.2],
      [14.5, 11.4],
      [16.2, 6.2],
      [10.6, 5.5],
    ],
  },
  {
    id: 'yuka',
    label: 'Yuka',
    role: 'Flank Scout',
    gender: 'female',
    filename: 'YUKA.glb',
    url: `${R2_BASE_URL}/YUKA.glb`,
    expectedBytes: 53_830_000,
    priority: 8,
    defaultPatrolPack: 'female',
    allowedAnimPacks: ['female', 'pistol', 'rifle', 'crouch'],
    accentHex: 0xfb7185,
    baseSpeed: 2.42,
    waypoints: [
      [-16.8, 11.2],
      [-13.6, 14.2],
      [-13.2, 7.6],
      [-17.2, 7.2],
    ],
  },
];

export function getCharacterSpec(charId: CharacterId): R2CharacterSpec {
  const found = R2_CHARACTER_SPECS.find((c) => c.id === charId);
  if (!found) {
    throw new Error(`Unknown R2 character: ${charId}`);
  }
  return found;
}

export const R2_ASSET_MANIFEST: readonly R2AssetManifestItem[] = [
  ...Object.values(R2_ANIMATION_PACKS).map((pack) => ({
    id: `anim:${pack.id}`,
    label: pack.label,
    kind: 'animation' as const,
    filename: pack.filename,
    url: pack.url,
    proxyUrl: `/api/r2/${encodeURIComponent(pack.filename)}`,
    expectedBytes: pack.expectedBytes,
    priority: pack.priority,
    animPackId: pack.id,
  })),
  ...R2_CHARACTER_SPECS.map((char) => ({
    id: `char:${char.id}`,
    label: char.label,
    kind: 'character' as const,
    filename: char.filename,
    url: char.url,
    proxyUrl: `/api/r2/${encodeURIComponent(char.filename)}`,
    expectedBytes: char.expectedBytes,
    priority: char.priority,
    characterId: char.id,
  })),
].sort((a, b) => a.priority - b.priority);

/**
 * Resolves the animation pack priority list for a given character and tactical stance.
 * Enforces the strict gender rule: Andree (male) NEVER receives Female_Animations clips.
 */
export function resolvePackPriorityForCharacter(
  charId: CharacterId,
  stance: SquadStance,
): AnimPackId[] {
  const spec = getCharacterSpec(charId);

  if (spec.gender === 'male') {
    const maleOrder: Record<SquadStance, AnimPackId[]> = {
      patrol: ['rifle', 'pistol', 'crouch'],
      pistol: ['pistol', 'rifle', 'crouch'],
      rifle: ['rifle', 'pistol', 'crouch'],
      crouch: ['crouch', 'rifle', 'pistol'],
    };
    return maleOrder[stance].filter((p) => spec.allowedAnimPacks.includes(p) && p !== 'female');
  }

  const femaleOrder: Record<SquadStance, AnimPackId[]> = {
    patrol: ['female', 'pistol', 'rifle', 'crouch'],
    pistol: ['pistol', 'female', 'rifle', 'crouch'],
    rifle: ['rifle', 'pistol', 'female', 'crouch'],
    crouch: ['crouch', 'pistol', 'rifle', 'female'],
  };
  return femaleOrder[stance].filter((p) => spec.allowedAnimPacks.includes(p));
}

/**
 * Picks the best-matching pack ID currently loaded for the character, or null if none ready yet.
 */
export function selectLoadedPackForCharacter(
  charId: CharacterId,
  stance: SquadStance,
  loadedPacks: ReadonlySet<AnimPackId>,
): AnimPackId | null {
  const priority = resolvePackPriorityForCharacter(charId, stance);
  for (const packId of priority) {
    if (loadedPacks.has(packId)) {
      return packId;
    }
  }
  return null;
}

/**
 * Returns preferred clip names inside each CC_Base pack for idle and locomotion states.
 */
export function getPreferredClipCandidates(
  packId: AnimPackId,
  isMoving: boolean,
): readonly string[] {
  switch (packId) {
    case 'female':
      return isMoving
        ? ['WalkFwd', 'SlowWalkLoop', 'RunFwd']
        : ['Idle', 'Idle2', 'Idle3'];
    case 'pistol':
      return isMoving
        ? ['Pistol_WalkFwdLoop', 'Pistol_RunFwdLoop', 'Pistol_Crouch_WalkFwd']
        : ['Pistol_Idle_Relaxed', 'Pistol_Idle', 'Pistol_CrouchLoop'];
    case 'rifle':
      return isMoving
        ? ['Rifle_WalkFwdLoop', 'Rifle_RunFwdLoop']
        : ['Rifle_Idle', 'Rifle_Idle_GunDown'];
    case 'crouch':
      return isMoving
        ? ['Rifle_Crouch_WalkFwd', 'Rifle_Crouch_WalkRt', 'Rifle_Crouch_WalkLt']
        : ['Rifle_CrouchLoop', 'Rifle_Idle'];
  }
}

/**
 * Returns fallback built-in clip candidates (present inside Hanako_.glb) when external packs are still streaming.
 */
export function getBuiltInClipCandidates(isMoving: boolean): readonly string[] {
  return isMoving
    ? ['catwalk-loop-378982', 'hold_gun_fastrun_forward_loop_279387']
    : ['Idle1', 'Idle2', 'Idle3', 'Idle4'];
}

/**
 * Target (`J_Bip_*`) -> Source (`CC_Base_*`) bone mapping used by Three.js SkeletonUtils.retargetClip.
 */
export const JBIP_TO_CC_BONE_MAP: Readonly<Record<string, string>> = {
  J_Bip_C_Hips: 'CC_Base_Hip',
  J_Bip_C_Spine: 'CC_Base_Waist',
  J_Bip_C_Chest: 'CC_Base_Spine01',
  J_Bip_C_UpperChest: 'CC_Base_Spine02',
  J_Bip_C_Neck: 'CC_Base_NeckTwist01',
  J_Bip_C_Head: 'CC_Base_Head',

  J_Bip_L_Shoulder: 'CC_Base_L_Clavicle',
  J_Bip_L_UpperArm: 'CC_Base_L_Upperarm',
  J_Bip_L_LowerArm: 'CC_Base_L_Forearm',
  J_Bip_L_Hand: 'CC_Base_L_Hand',
  J_Bip_L_Thumb1: 'CC_Base_L_Thumb1',
  J_Bip_L_Thumb2: 'CC_Base_L_Thumb2',
  J_Bip_L_Thumb3: 'CC_Base_L_Thumb3',
  J_Bip_L_Index1: 'CC_Base_L_Index1',
  J_Bip_L_Index2: 'CC_Base_L_Index2',
  J_Bip_L_Index3: 'CC_Base_L_Index3',
  J_Bip_L_Middle1: 'CC_Base_L_Mid1',
  J_Bip_L_Middle2: 'CC_Base_L_Mid2',
  J_Bip_L_Middle3: 'CC_Base_L_Mid3',
  J_Bip_L_Ring1: 'CC_Base_L_Ring1',
  J_Bip_L_Ring2: 'CC_Base_L_Ring2',
  J_Bip_L_Ring3: 'CC_Base_L_Ring3',
  J_Bip_L_Little1: 'CC_Base_L_Pinky1',
  J_Bip_L_Little2: 'CC_Base_L_Pinky2',
  J_Bip_L_Little3: 'CC_Base_L_Pinky3',

  J_Bip_R_Shoulder: 'CC_Base_R_Clavicle',
  J_Bip_R_UpperArm: 'CC_Base_R_Upperarm',
  J_Bip_R_LowerArm: 'CC_Base_R_Forearm',
  J_Bip_R_Hand: 'CC_Base_R_Hand',
  J_Bip_R_Thumb1: 'CC_Base_R_Thumb1',
  J_Bip_R_Thumb2: 'CC_Base_R_Thumb2',
  J_Bip_R_Thumb3: 'CC_Base_R_Thumb3',
  J_Bip_R_Index1: 'CC_Base_R_Index1',
  J_Bip_R_Index2: 'CC_Base_R_Index2',
  J_Bip_R_Index3: 'CC_Base_R_Index3',
  J_Bip_R_Middle1: 'CC_Base_R_Mid1',
  J_Bip_R_Middle2: 'CC_Base_R_Mid2',
  J_Bip_R_Middle3: 'CC_Base_R_Mid3',
  J_Bip_R_Ring1: 'CC_Base_R_Ring1',
  J_Bip_R_Ring2: 'CC_Base_R_Ring2',
  J_Bip_R_Ring3: 'CC_Base_R_Ring3',
  J_Bip_R_Little1: 'CC_Base_R_Pinky1',
  J_Bip_R_Little2: 'CC_Base_R_Pinky2',
  J_Bip_R_Little3: 'CC_Base_R_Pinky3',

  J_Bip_L_UpperLeg: 'CC_Base_L_Thigh',
  J_Bip_L_LowerLeg: 'CC_Base_L_Calf',
  J_Bip_L_Foot: 'CC_Base_L_Foot',
  J_Bip_L_ToeBase: 'CC_Base_L_ToeBase',

  J_Bip_R_UpperLeg: 'CC_Base_R_Thigh',
  J_Bip_R_LowerLeg: 'CC_Base_R_Calf',
  J_Bip_R_Foot: 'CC_Base_R_Foot',
  J_Bip_R_ToeBase: 'CC_Base_R_ToeBase',
};

export function createInitialAssetProgressItems(): AssetProgressItem[] {
  return R2_ASSET_MANIFEST.map((item) => ({
    id: item.id,
    label: item.label,
    kind: item.kind,
    filename: item.filename,
    status: 'queued',
    loadedBytes: 0,
    totalBytes: item.expectedBytes,
    progress: 0,
    error: null,
  }));
}

export function computeAssetLoadingSummary(
  items: ReadonlyArray<AssetProgressItem>,
): AssetLoadingSummary {
  let readyCount = 0;
  let errorCount = 0;
  let activeDownloads = 0;
  let loadedBytes = 0;
  let totalBytes = 0;

  for (const item of items) {
    const itemTotal = Math.max(1, item.totalBytes);
    const clampedLoaded =
      item.status === 'ready'
        ? itemTotal
        : Math.min(itemTotal, Math.max(0, item.loadedBytes));
    loadedBytes += clampedLoaded;
    totalBytes += itemTotal;

    if (item.status === 'ready') readyCount += 1;
    else if (item.status === 'error') errorCount += 1;
    else if (item.status === 'downloading' || item.status === 'parsing') activeDownloads += 1;
  }

  const totalAssets = items.length;
  const overallProgress =
    totalBytes > 0 ? Math.min(1, loadedBytes / totalBytes) : totalAssets === 0 ? 1 : 0;

  return {
    totalAssets,
    readyCount,
    errorCount,
    activeDownloads,
    loadedBytes,
    totalBytes,
    overallProgress,
    allReady: totalAssets > 0 && readyCount === totalAssets,
  };
}

export function formatMegabytes(bytes: number): string {
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

function summarizeShortReason(err: unknown, isDirectR2: boolean): string {
  if (!(err instanceof Error)) {
    return isDirectR2 ? 'CORS/network error' : 'Proxy failed';
  }
  const msg = err.message.trim();
  if (/^HTTP \d+/i.test(msg)) {
    const codeMatch = msg.match(/^HTTP \d+/i);
    return isDirectR2 ? `R2 ${codeMatch![0]}` : `Proxy ${codeMatch![0]}`;
  }
  if (/failed to fetch|networkerror|load failed|cors/i.test(msg)) {
    return isDirectR2 ? 'CORS blocked' : 'Network error';
  }
  const clipped = msg.length > 28 ? `${msg.slice(0, 25)}...` : msg;
  return isDirectR2 ? `R2: ${clipped}` : `Proxy: ${clipped}`;
}

export const PROXY_CHUNK_BYTES = 8 * 1024 * 1024; // 8 MiB per request (safely below Cloud Run 32 MiB limit)

export function buildProxyChunkUrl(proxyUrl: string, start: number, end: number): string {
  return `${proxyUrl}?start=${start}&end=${end}`;
}

export function formatAssetDownloadError(directErr: unknown, proxyErr: unknown): string {
  const directShort = summarizeShortReason(directErr, true);
  if (!proxyErr) {
    return directShort;
  }
  const proxyShort = summarizeShortReason(proxyErr, false);
  return `${directShort} · ${proxyShort}`;
}
