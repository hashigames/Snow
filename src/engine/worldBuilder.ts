import * as THREE from 'three';
import {
  applyCoverDamage,
  classifyIceMountainSurface,
  computeIceMountainElevation,
  computeLighthouseBeamAngle,
  computeTorchWarmthBonus,
  computeTreeSwayAngles,
  computeUnitSpeedMultiplier,
  computeWaterWaveHeight,
  getBridgeAt,
  getRiverCenterX,
  getRiverChannelFactor,
  getRoadFactor,
  getTerrainHeight,
  getWaterHalfWidth,
  isInWater,
  isSnowGroundForFootprints,
  OUTPOST_SITES,
  RIVER_BRIDGE_SPECS,
  smoothstep,
  TIME_OF_DAY_PRESETS,
  WATER_LEVEL,
  WORLD_MESH_SIZE,
  WORLD_PLAY_HALF_EXTENT,
  type DestructibleCoverState,
  type TimeOfDayKind,
  type WeatherKind,
} from './simulation';
import { HERO_KITS } from './HeroKits';
import type { ActiveAnomalySnapshot } from './SirenManager';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { ProceduralTexturePack } from './textures';
import {
  createAnimeGradientMap,
  createAnimeToonMaterial,
  type MistUniforms,
} from './toonMaterials';
import {
  buildFrostholdGalleon,
  buildShipOfTheLine,
  createClothFlagMesh,
  updateClothFlagNodes,
  type BuiltShip,
  type ClothFlagNode,
} from './shipBuilder';
import { buildVehicleFleet, type VehicleFleetHandle } from './vehicleBuilder';
import {
  getBuiltInClipCandidates,
  getCharacterSpec,
  getPreferredClipCandidates,
  selectLoadedPackForCharacter,
  type AnimPackId,
  type CharacterId,
  type SquadStance,
} from './r2Characters';
import {
  prepareAnimationPack,
  prepareCharacterRig,
  retargetClipForCharacter,
  type PreparedAnimationPack,
  type PreparedCharacterRig,
} from './glbStreamingLoader';
import { createNavGrid, updateNavGridCovers } from './pathfinding';
import {
  stepTacticalAi,
  type EnemyUnitState,
  type NpcAgentState,
  type NpcShotEvent,
  type NpcUtilityState,
} from './tacticalAi';
import {
  applySelectionClick,
  canSpeciesFly,
  canSpeciesSwim,
  clampBoatWaterTarget,
  computeFormationOffsets,
  filterUnitsInMarquee,
  findNearestAvailableTransport,
  getCharacterAnimalSpecies,
  mergeMarqueeSelection,
  normalizeMarqueeRect,
  resolveDisembarkPosition,
  SelectableEntityRegistry,
  type AnimalActionState,
  type AnimalSpecies,
  type ProjectedSelectableUnit,
  type SeatRole,
  type SelectableUnitKind,
  type SelectableUnitSummary,
  type ShapeshiftForm,
  type UnitCommandMode,
} from './rtsSelection';
import { buildAnimalRig, updateAnimalRigAnimation, type AnimalRig } from './animalBuilder';
import { getSpeciesVfxPalette, ShapeshiftVfxPool } from './transformVfx';
import { attachTransportSeats, type TransportSeatController } from './vehicleSeats';

export interface TorchNode {
  id: string;
  x: number;
  y: number;
  z: number;
  lit: boolean;
  flameGroup: THREE.Group;
  flameMat: THREE.ShaderMaterial;
  light: THREE.PointLight | null;
  baseIntensity: number;
  phase: number;
}

export interface DynamicTreeNode {
  id: string;
  group: THREE.Group;
  upperBoughs: THREE.Group;
  flameGroup: THREE.Group;
  x: number;
  z: number;
  baseRotY: number;
  stiffness: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  burnFlashTimer: number;
}

export interface RockPropNode {
  id: string;
  mesh: THREE.Mesh;
  rubbleMesh: THREE.Mesh;
  flameGroup: THREE.Group;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  burnFlashTimer: number;
}

export interface WorldBuildingNode {
  id: string;
  siteId: 'main-base' | 'outpost-alpha' | 'outpost-beta' | 'outpost-gamma';
  label: string;
  isMainBase: boolean;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  burnFlashTimer: number;
  group: THREE.Group;
  intactGroup: THREE.Group;
  rubbleGroup: THREE.Group;
  flameGroup: THREE.Group;
}

export interface CampaignWorldSnapshot {
  mainBaseHp: number;
  outposts: Record<string, { hp: number; maxHp: number; destroyed: boolean }>;
  destroyedTreeIds: string[];
  destroyedRockIds: string[];
  destroyedCoverIds: string[];
  covers: Array<{ id: string; hp: number; maxHp: number; status: DestructibleCoverState['status'] }>;
  heroes: Record<string, { hp: number; maxHp: number; dead: boolean; x: number; z: number }>;
  vehicles: Record<string, { x: number; z: number; facing: number; hp: number; destroyed: boolean }>;
}

export interface AnomalyBurnTickResult {
  mainBaseHp: number;
  mainBaseMaxHp: number;
  outposts: Array<{
    id: string;
    label: string;
    hp: number;
    maxHp: number;
    destroyed: boolean;
    isMainBase: boolean;
  }>;
  aliveHeroCount: number;
  totalHeroCount: number;
  destroyedCounts: {
    trees: number;
    rocks: number;
    covers: number;
    buildings: number;
    vehicles: number;
  };
  anyHeroBurning: boolean;
  gameOverReason: 'main-base-destroyed' | 'all-heroes-dead' | null;
}

export interface CoverVisualNode {
  id: string;
  group: THREE.Group;
  intactGroup: THREE.Group;
  damagedGroup: THREE.Group;
  rubbleGroup: THREE.Group;
  hitProxy: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  isStone: boolean;
}

export interface SquadUnitNode {
  id: CharacterId;
  group: THREE.Group;
  rig: PreparedCharacterRig;
  warmthRing: THREE.Mesh;
  selectionRing: THREE.Mesh;
  aiAgent: NpcAgentState;
  hp: number;
  maxHp: number;
  dead: boolean;
  burnFlashTimer: number;
  stepAccum: number;
  stepSide: 1 | -1;
  activeClipKey: string | null;
  activeAction: THREE.AnimationAction | null;
  animalSpecies: AnimalSpecies | null;
  activeForm: ShapeshiftForm;
  animalRig: AnimalRig | null;
  morphTimer: number;
  morphDirection: 'to-animal' | 'to-human' | null;
  animalAction: AnimalActionState;
  idleVariant: 0 | 1 | 2;
  idleCycleTimer: number;
  actionTimer: number;
  actionDuration: number;
  flightAltitude: number;
  curFlightY: number;
  bankAngle: number;
  boardedTransportId: string | null;
  seatRole: SeatRole | null;
}

export interface BuoyantProp {
  mesh: THREE.Object3D;
  baseX: number;
  baseZ: number;
  baseRotY: number;
  bobAmplitude: number;
  phase: number;
}

export type FootstepCallback = (
  x: number,
  y: number,
  z: number,
  facing: number,
  slopePitch: number,
  slopeRoll: number,
) => void;

export interface LighthouseHandle {
  group: THREE.Group;
  flagMesh: THREE.Mesh;
  flagNode: ClothFlagNode;
  update: (elapsed: number, timeOfDay: TimeOfDayKind) => void;
}

export interface TacticalTelemetry {
  waveNumber: number;
  enemiesActive: number;
  enemiesEliminated: number;
  npcStates: Partial<Record<CharacterId, NpcUtilityState>>;
}

export interface WorldSelectableAdapter {
  id: string;
  label: string;
  kind: SelectableUnitKind;
  subType: string;
  selectionRadius: number;
  hitRadius: number;
  canMoveOnLand: boolean;
  canMoveOnWater: boolean;
  canFireBroadside?: boolean;
  seatController?: TransportSeatController;
  getHitTargets: () => THREE.Object3D[];
  getWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  setSelected: (selected: boolean) => void;
  getCommandMode: () => UnitCommandMode;
  issueMoveOrder: (x: number, z: number) => void;
  issueAttackOrder?: (enemyId: string, x: number, z: number) => void;
  setHoldPosition: () => void;
  resumePatrol: () => void;
}

export interface RtsOrderDispatchResult {
  orderKind: 'move' | 'attack' | null;
  x: number;
  z: number;
  targetEnemyId?: string;
  selected: SelectableUnitSummary[];
}

export interface BuiltWorld {
  root: THREE.Group;
  terrainMesh: THREE.Mesh;
  terrainMat: THREE.MeshToonMaterial;
  waterMat: THREE.MeshToonMaterial;
  torches: TorchNode[];
  trees: DynamicTreeNode[];
  rocks: RockPropNode[];
  buildings: WorldBuildingNode[];
  covers: Map<string, CoverVisualNode>;
  coverHitProxies: THREE.Mesh[];
  squadUnits: Map<CharacterId, SquadUnitNode>;
  buoyantProps: BuoyantProp[];
  flagMesh: THREE.Mesh;
  ship: BuiltShip;
  galleon: BuiltShip;
  lighthouse: LighthouseHandle;
  vehicleFleet: VehicleFleetHandle;
  mountLoadedCharacter: (charId: CharacterId, gltf: GLTF) => void;
  registerAnimationPack: (packId: AnimPackId, gltf: GLTF) => void;
  setSquadStance: (stance: SquadStance) => void;
  getSquadMemberPose: (charId: CharacterId) => { x: number; y: number; z: number } | null;
  registerSelectableUnit: (adapter: WorldSelectableAdapter) => void;
  unregisterSelectableUnit: (id: string) => void;
  getSelectedUnitIds: () => string[];
  getSelectedUnitSummaries: () => SelectableUnitSummary[];
  setSelectedUnitIds: (ids: ReadonlyArray<string>) => SelectableUnitSummary[];
  selectAllByKind: (kind: SelectableUnitKind | 'all') => SelectableUnitSummary[];
  clickSelectUnitAtPoint: (
    camera: THREE.Camera,
    raycaster: THREE.Raycaster,
    clientX: number,
    clientY: number,
    canvasRect: { left: number; top: number; width: number; height: number },
    additive: boolean,
  ) => { hitId: string | null; selected: SelectableUnitSummary[] };
  selectUnitsByMarquee: (
    camera: THREE.Camera,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    canvasRect: { left: number; top: number; width: number; height: number },
    additive: boolean,
  ) => SelectableUnitSummary[];
  issueRtsOrderAtRay: (raycaster: THREE.Raycaster) => RtsOrderDispatchResult;
  commandSelectedUnits: (action: 'patrol' | 'hold') => SelectableUnitSummary[];
  toggleTransformSelected: (
    onSound?: (toAnimal: boolean, species: AnimalSpecies) => void,
  ) => SelectableUnitSummary[];
  triggerAnimalAction: (
    action: 'attack' | 'hurt' | 'call-team' | 'toggle-fly',
    onCallSound?: (species: AnimalSpecies) => void,
  ) => SelectableUnitSummary[];
  toggleBoardExitSelected: (
    onBoardSound?: (boarding: boolean) => void,
  ) => SelectableUnitSummary[];
  focusUnitById: (id: string) => { x: number; y: number; z: number } | null;
  getTacticalTelemetry: () => TacticalTelemetry;
  update: (
    dt: number,
    elapsed: number,
    tempC: number,
    weather: WeatherKind,
    windSpeedMps: number,
    wetness: number,
    gustPulse: number,
    onFootstep?: FootstepCallback,
    timeOfDay?: TimeOfDayKind,
    runCombatAi?: boolean,
    onNpcShot?: (shot: NpcShotEvent) => void,
  ) => { avgUnitSpeedMult: number };
  syncCoverVisual: (state: DestructibleCoverState) => void;
  setTorchesLit: (lit: boolean) => void;
  applyAnomalyBurnTick: (
    dt: number,
    anomaly: ActiveAnomalySnapshot | null,
    onCoverStateChanged?: (cover: DestructibleCoverState) => void,
  ) => AnomalyBurnTickResult;
  getCampaignStatusSummary: () => AnomalyBurnTickResult;
  getCampaignWorldSnapshot: () => CampaignWorldSnapshot;
  restoreCampaignWorldSnapshot: (snap: CampaignWorldSnapshot) => void;
  resetCampaignWorld: (initialCoversReset: DestructibleCoverState[]) => void;
  dispose: () => void;
}

function createFlameShaderMaterial(seed: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: seed },
      uWindTilt: { value: new THREE.Vector2(0, 0) },
      uLit: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uSeed;
      uniform vec2 uWindTilt;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float h = clamp(uv.y, 0.0, 1.0);
        float flicker = sin(uTime * 11.0 + uSeed + h * 5.0) * 0.08 * h;
        float flickerZ = cos(uTime * 9.3 + uSeed * 1.7 + h * 4.0) * 0.08 * h;
        pos.x += flicker + uWindTilt.x * h * h * 0.45;
        pos.z += flickerZ + uWindTilt.y * h * h * 0.45;
        pos.x *= (1.0 - h * 0.25 + sin(uTime * 14.0 + h * 6.0) * 0.06);
        pos.z *= (1.0 - h * 0.25 + cos(uTime * 12.5 + h * 6.0) * 0.06);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uSeed;
      uniform float uLit;
      void main() {
        if (uLit < 0.05) discard;
        float h = vUv.y;
        float wave = sin(vUv.x * 10.0 + uTime * 9.5 + uSeed) * 0.09;
        float alpha = smoothstep(0.98, 0.24, h + wave) * smoothstep(0.0, 0.10, h);
        // Anime stepped flame gradient
        float stepH = mix(h, floor(h * 4.0) / 4.0, 0.45);
        vec3 core = vec3(1.0, 0.94, 0.45);
        vec3 mid = vec3(1.0, 0.50, 0.08);
        vec3 tip = vec3(0.88, 0.16, 0.03);
        vec3 col = mix(core, mid, smoothstep(0.06, 0.48, stepH));
        col = mix(col, tip, smoothstep(0.48, 0.92, stepH));
        gl_FragColor = vec4(col, alpha * 0.96 * uLit);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
}

function buildTerrainGeometry(): THREE.BufferGeometry {
  const size = WORLD_MESH_SIZE;
  const segs = 176;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cSnowCrest = new THREE.Color(0xf6fafe);
  const cSnowShadow = new THREE.Color(0xa9c9e8);
  const cRoadCenter = new THREE.Color(0x6e5846);
  const cRoadRut = new THREE.Color(0x453428);
  const cShoreWet = new THREE.Color(0x3a4046);
  const cShoreFrost = new THREE.Color(0x889cab);
  const cRock = new THREE.Color(0x4a535e);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    let y = getTerrainHeight(x, z);

    const road = getRoadFactor(x, z);
    const riverDist = Math.abs(z - (-4.0 + Math.sin(x * 0.065) * 3.2));
    // Subtle wheel-rut micro-depression along packed tactical road
    if (road > 0.2 && y > WATER_LEVEL + 0.35) {
      const rutWave = Math.pow(Math.sin(riverDist * 2.5), 2);
      y -= road * 0.09 * (0.45 + rutWave * 0.55);
    }
    pos.setY(i, y);

    const driftWave =
      Math.sin(x * 0.16 + z * 0.08) * Math.cos(z * 0.15 - x * 0.05) * 0.5 + 0.5;
    const microDrift = Math.sin(x * 0.42 - z * 0.37) * 0.25 + 0.25;
    const snowMix = Math.min(1, driftWave * 0.72 + microDrift * 0.28);
    tmp.copy(cSnowCrest).lerp(cSnowShadow, snowMix * 0.58);

    // Steep rocky high ridges
    if (y > 6.8) {
      const rockT = Math.min(1, (y - 6.8) / 7.2);
      tmp.lerp(cRock, rockT * 0.72);
    }

    // Wheel-rutted muddy dirt road carving through snow
    if (road > 0.05 && y > WATER_LEVEL + 0.2) {
      const rutStripe = Math.sin(riverDist * 2.9) * 0.5 + 0.5;
      const roadCol = tmp.clone().copy(cRoadCenter).lerp(cRoadRut, rutStripe * 0.72);
      tmp.lerp(roadCol, road * 0.88);
    }

    // Frosted gravel & wet stone shoreline around river & lake banks
    if (y < WATER_LEVEL + 0.68) {
      const bankT = Math.min(1, Math.max(0, (WATER_LEVEL + 0.68 - y) / 1.15));
      const shoreCol = y > WATER_LEVEL - 0.12 ? cShoreFrost : cShoreWet;
      tmp.lerp(shoreCol, bankT * 0.9);
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildWaterGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(350, 350, 112, 112);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const depthAttr = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    depthAttr[i] = getRiverChannelFactor(x, z);
  }
  geo.setAttribute('aChannelDepth', new THREE.BufferAttribute(depthAttr, 1));
  return geo;
}

function createAnimeWaterMaterial(
  gradientMap: THREE.DataTexture,
  mistUniforms: MistUniforms,
): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({
    color: 0x2f697f,
    gradientMap,
    transparent: true,
    opacity: 0.92,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    shader.uniforms.uWind = { value: 8.0 };
    shader.uniforms.uRain = { value: 0.0 };
    shader.uniforms.uDiscoveryMap = mistUniforms.uDiscoveryMap;
    shader.uniforms.uMouseWorld = mistUniforms.uMouseWorld;
    shader.uniforms.uVisionRadius = mistUniforms.uVisionRadius;
    shader.uniforms.uWorldHalfExtent = mistUniforms.uWorldHalfExtent;
    shader.uniforms.uMistEnabled = mistUniforms.uMistEnabled;
    shader.uniforms.uMistColor = mistUniforms.uMistColor;
    mat.userData.shader = shader;

    shader.vertexShader =
      `
      attribute float aChannelDepth;
      uniform float uTime;
      uniform float uWind;
      varying vec3 vWorldPosW;
      varying float vChannelDepth;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vChannelDepth = aChannelDepth;
      vec4 wp = modelMatrix * vec4(transformed, 1.0);
      float amp = (0.035 + min(0.14, uWind * 0.0055)) * smoothstep(0.02, 0.35, aChannelDepth);
      float flow = uTime * 1.85;
      float waveY = sin(wp.z * 0.55 - flow + wp.x * 0.25) * amp
                  + cos(wp.x * 0.42 + wp.z * 0.31 - uTime * 1.1) * (amp * 0.65);
      transformed.y += waveY;
      vWorldPosW = (modelMatrix * vec4(transformed, 1.0)).xyz;
      `,
    );

    shader.fragmentShader =
      `
      uniform float uTime;
      uniform float uRain;
      uniform sampler2D uDiscoveryMap;
      uniform vec2 uMouseWorld;
      uniform float uVisionRadius;
      uniform float uWorldHalfExtent;
      uniform float uMistEnabled;
      uniform vec3 uMistColor;
      varying vec3 vWorldPosW;
      varying float vChannelDepth;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      // Realistic glacial river & lake water: depth absorption + downstream ripples + Fresnel sky sheen
      float flowT = uTime * 2.15;
      float ripple1 = sin(vWorldPosW.x * 1.7 + sin(vWorldPosW.z * 0.45 - flowT) * 2.4);
      float ripple2 = cos(vWorldPosW.x * 2.9 - vWorldPosW.z * 0.72 + uTime * 1.55);
      float ripple3 = sin((vWorldPosW.x + vWorldPosW.z) * 4.4 - uTime * 3.1);
      float currentRipple = ripple1 * 0.45 + ripple2 * 0.35 + ripple3 * 0.2;

      // Depth color gradient: shallow icy turquoise -> glacial slate-teal -> deep sapphire lake
      vec3 shallowTeal = vec3(0.32, 0.62, 0.67);
      vec3 midGlacial = vec3(0.15, 0.40, 0.52);
      vec3 deepSapphire = vec3(0.06, 0.20, 0.31);
      vec3 baseWater = mix(shallowTeal, midGlacial, smoothstep(0.12, 0.52, vChannelDepth));
      baseWater = mix(baseWater, deepSapphire, smoothstep(0.50, 0.92, vChannelDepth));

      // Subtle cel-stepped current bands + glistening sun/sky reflection streaks
      float band = mix(0.5 + 0.5 * currentRipple, floor((0.5 + 0.5 * currentRipple) * 4.0) / 4.0, 0.32);
      vec3 waterTint = mix(baseWater * 0.88, baseWater * 1.18, band);

      // Fresnel sky reflection & crisp sun-glint highlights on wave crests
      vec3 viewDirW = normalize(vViewPosition);
      vec3 rippleNormal = normalize(vec3(ripple1 * 0.14 + ripple3 * 0.08, 1.0, ripple2 * 0.14));
      float ndotvW = clamp(dot(rippleNormal, viewDirW), 0.0, 1.0);
      float fresnelW = pow(1.0 - ndotvW, 2.6);
      vec3 skyReflect = mix(vec3(0.70, 0.83, 0.93), uMistColor, 0.45);
      waterTint = mix(waterTint, skyReflect, fresnelW * 0.58);

      // Sun shimmer glints along river currents
      float glint = smoothstep(0.72, 0.96, currentRipple) * (0.22 + fresnelW * 0.35);
      waterTint += vec3(0.85, 0.94, 1.0) * glint;

      // Shoreline icy edge foam & 3-bridge pier rapids
      float shoreMask = smoothstep(0.04, 0.14, vChannelDepth) * (1.0 - smoothstep(0.18, 0.36, vChannelDepth));
      float shoreNoise = smoothstep(-0.15, 0.45, ripple2 * 0.6 + ripple3 * 0.4);
      float bridgeDist = min(abs(vWorldPosW.z + 4.0), min(abs(vWorldPosW.z + 54.0), abs(vWorldPosW.z - 12.5)));
      float bridgeRapids = (1.0 - smoothstep(1.2, 6.2, bridgeDist)) * smoothstep(0.25, 0.75, currentRipple);
      float foam = clamp(shoreMask * (0.45 + shoreNoise * 0.55) + bridgeRapids * 0.45 + uRain * 0.08 * shoreNoise, 0.0, 1.0);

      vec3 icyFoam = vec3(0.84, 0.94, 0.99);
      diffuseColor.rgb = mix(waterTint, icyFoam, foam * 0.72);
      diffuseColor.a = mix(0.68, 0.94, smoothstep(0.05, 0.55, vChannelDepth));
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      if (uMistEnabled > 0.5) {
        vec2 dUv = (vWorldPosW.xz + uWorldHalfExtent) / (uWorldHalfExtent * 2.0);
        float explored = texture2D(uDiscoveryMap, clamp(dUv, 0.0, 1.0)).r;
        float mouseDist = distance(vWorldPosW.xz, uMouseWorld);
        float activeVision = 1.0 - smoothstep(uVisionRadius * 0.42, uVisionRadius, mouseDist);
        float visibility = max(explored, activeVision);
        vec3 shroudedTint = uMistColor * 0.74;
        gl_FragColor.rgb = mix(shroudedTint, gl_FragColor.rgb, smoothstep(0.15, 0.85, visibility));
      }
      #include <dithering_fragment>
      `,
    );
  };

  return mat;
}

function buildStoneBridge(
  textures: ProceduralTexturePack,
  stoneMat: THREE.MeshToonMaterial,
  snowMat: THREE.MeshToonMaterial,
  gradientMap: THREE.DataTexture,
  mistUniforms: MistUniforms,
): THREE.Group {
  const bridge = new THREE.Group();
  const bridgeZ = -4.0;
  const riverX = getRiverCenterX(bridgeZ);
  bridge.position.set(riverX, WATER_LEVEL, bridgeZ);

  const deckWidth = 15.5;
  const deckDepth = 4.6;
  const deckY = 2.65;

  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckWidth, 0.75, deckDepth), stoneMat);
  deck.position.set(0, deckY, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  bridge.add(deck);

  const snowStripGeo = new THREE.BoxGeometry(deckWidth - 0.6, 0.14, 0.7);
  for (const side of [-1, 1]) {
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(deckWidth, 1.05, 0.55), stoneMat);
    parapet.position.set(0, deckY + 0.85, side * (deckDepth * 0.5 - 0.28));
    parapet.castShadow = true;
    parapet.receiveShadow = true;
    bridge.add(parapet);

    const snowCap = new THREE.Mesh(snowStripGeo, snowMat);
    snowCap.position.set(0, deckY + 1.42, side * (deckDepth * 0.5 - 0.28));
    snowCap.receiveShadow = true;
    bridge.add(snowCap);
  }

  for (const side of [-1, 1]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(3.4, 5.2, deckDepth + 0.5), stoneMat);
    pier.position.set(side * (deckWidth * 0.5 - 1.2), 0.3, 0);
    pier.castShadow = true;
    pier.receiveShadow = true;
    bridge.add(pier);

    const ramp = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.6, deckDepth - 0.2), stoneMat);
    ramp.position.set(side * (deckWidth * 0.5 + 1.8), deckY - 0.55, 0);
    ramp.rotation.z = side * -0.25;
    ramp.receiveShadow = true;
    bridge.add(ramp);
  }

  const archRing = new THREE.Mesh(
    new THREE.TorusGeometry(4.2, 0.5, 8, 20, Math.PI),
    stoneMat,
  );
  archRing.position.set(0, -2.05, deckDepth * 0.44);
  archRing.castShadow = true;
  bridge.add(archRing);

  const archRingBack = archRing.clone();
  archRingBack.position.z = -deckDepth * 0.44;
  bridge.add(archRingBack);

  const cobbleMat = createAnimeToonMaterial(
    {
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.06,
      color: 0xc2c8cf,
      gradientMap,
    },
    mistUniforms,
    { rimStrength: 0.18, inkStrength: 0.28 },
  );
  const deckSurface = new THREE.Mesh(
    new THREE.BoxGeometry(deckWidth - 0.2, 0.08, deckDepth - 1.2),
    cobbleMat,
  );
  deckSurface.position.set(0, deckY + 0.41, 0);
  deckSurface.receiveShadow = true;
  bridge.add(deckSurface);

  return bridge;
}

function buildTimberBridge(
  bridgeZ: number,
  woodMat: THREE.MeshToonMaterial,
  stoneMat: THREE.MeshToonMaterial,
  snowMat: THREE.MeshToonMaterial,
): THREE.Group {
  const bridge = new THREE.Group();
  const riverX = getRiverCenterX(bridgeZ);
  bridge.position.set(riverX, WATER_LEVEL, bridgeZ);

  const deckWidth = 19.2;
  const deckDepth = 4.6;
  const deckY = 2.65;

  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckWidth, 0.52, deckDepth), woodMat);
  deck.position.set(0, deckY, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  bridge.add(deck);

  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(deckWidth, 0.85, 0.22), woodMat);
    rail.position.set(0, deckY + 0.68, side * (deckDepth * 0.5 - 0.18));
    rail.castShadow = true;
    bridge.add(rail);

    const snowCap = new THREE.Mesh(new THREE.BoxGeometry(deckWidth - 0.4, 0.12, 0.42), snowMat);
    snowCap.position.set(0, deckY + 1.14, side * (deckDepth * 0.5 - 0.18));
    bridge.add(snowCap);

    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.6, 5.2, deckDepth + 0.4), stoneMat);
    pier.position.set(side * (deckWidth * 0.5 - 1.2), 0.3, 0);
    pier.castShadow = true;
    bridge.add(pier);

    const ramp = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.5, deckDepth - 0.2), woodMat);
    ramp.position.set(side * (deckWidth * 0.5 + 1.7), deckY - 0.52, 0);
    ramp.rotation.z = side * -0.24;
    bridge.add(ramp);
  }
  return bridge;
}

function buildSteelTacticalBridge(
  bridgeZ: number,
  metalMat: THREE.MeshToonMaterial,
  stoneMat: THREE.MeshToonMaterial,
  snowMat: THREE.MeshToonMaterial,
): THREE.Group {
  const bridge = new THREE.Group();
  const riverX = getRiverCenterX(bridgeZ);
  bridge.position.set(riverX, WATER_LEVEL, bridgeZ);

  const deckWidth = 20.4;
  const deckDepth = 4.8;
  const deckY = 2.7;

  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckWidth, 0.6, deckDepth), metalMat);
  deck.position.set(0, deckY, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  bridge.add(deck);

  for (const side of [-1, 1]) {
    const girder = new THREE.Mesh(new THREE.BoxGeometry(deckWidth, 1.35, 0.35), metalMat);
    girder.position.set(0, deckY + 0.88, side * (deckDepth * 0.5 - 0.22));
    girder.castShadow = true;
    bridge.add(girder);

    const snowStrip = new THREE.Mesh(new THREE.BoxGeometry(deckWidth - 0.5, 0.12, 0.44), snowMat);
    snowStrip.position.set(0, deckY + 1.6, side * (deckDepth * 0.5 - 0.22));
    bridge.add(snowStrip);

    const abutment = new THREE.Mesh(new THREE.BoxGeometry(3.2, 5.4, deckDepth + 0.4), stoneMat);
    abutment.position.set(side * (deckWidth * 0.5 - 1.2), 0.3, 0);
    bridge.add(abutment);

    const ramp = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.52, deckDepth - 0.2), metalMat);
    ramp.position.set(side * (deckWidth * 0.5 + 1.8), deckY - 0.52, 0);
    ramp.rotation.z = side * -0.24;
    bridge.add(ramp);
  }
  return bridge;
}

/**
 * Builds an authentic half-timbered alpine winter cottage with stone foundation,
 * plaster walls, timber framing, pitched gable shingle roof, thick snow mantle,
 * stone chimney, warm paned windows, and optional wooden yard fence & firewood stack.
 */
function buildCottage(
  woodMat: THREE.MeshToonMaterial,
  stoneMat: THREE.MeshToonMaterial,
  plasterMat: THREE.MeshToonMaterial,
  shingleMat: THREE.MeshToonMaterial,
  snowMat: THREE.MeshToonMaterial,
  glowMat: THREE.MeshStandardMaterial,
  scale = 1,
  withYardFence = true,
): THREE.Group {
  const g = new THREE.Group();

  const w = 4.6;
  const d = 3.6;
  const wallH = 2.25;
  const roofH = 1.95;

  // 1. Rough-hewn stone foundation plinth
  const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.36, 0.75, d + 0.36), stoneMat);
  base.position.y = 0.37;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  // 2. Warm weathered plaster main body + triangular gable ends
  const walls = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), plasterMat);
  walls.position.y = 0.75 + wallH * 0.5;
  walls.castShadow = true;
  walls.receiveShadow = true;
  g.add(walls);

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-d * 0.5, 0);
  gableShape.lineTo(d * 0.5, 0);
  gableShape.lineTo(0, roofH);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, {
    depth: w,
    bevelEnabled: false,
  });
  gableGeo.rotateY(Math.PI / 2);
  gableGeo.translate(-w * 0.5, 0.75 + wallH, 0);
  const gableBody = new THREE.Mesh(gableGeo, plasterMat);
  gableBody.castShadow = true;
  gableBody.receiveShadow = true;
  g.add(gableBody);

  // 3. Half-timbered corner posts, sill/lintel beams & gable cross-beams
  const postGeo = new THREE.BoxGeometry(0.22, wallH + 0.1, 0.22);
  for (const sx of [-w * 0.5, w * 0.5]) {
    for (const sz of [-d * 0.5, d * 0.5]) {
      const post = new THREE.Mesh(postGeo, woodMat);
      post.position.set(sx, 0.75 + wallH * 0.5, sz);
      post.castShadow = true;
      g.add(post);
    }
  }
  // Horizontal timber tie beams along front/back walls
  const hBeamGeo = new THREE.BoxGeometry(w + 0.14, 0.18, d + 0.14);
  const topBeam = new THREE.Mesh(hBeamGeo, woodMat);
  topBeam.position.y = 0.75 + wallH;
  g.add(topBeam);
  const midBeam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.14, d + 0.1), woodMat);
  midBeam.position.y = 0.75 + wallH * 0.52;
  g.add(midBeam);

  // Gable vertical king-post & side studs
  for (const sx of [-w * 0.5 - 0.04, w * 0.5 + 0.04]) {
    const kingPost = new THREE.Mesh(new THREE.BoxGeometry(0.14, roofH * 0.9, 0.18), woodMat);
    kingPost.position.set(sx, 0.75 + wallH + roofH * 0.45, 0);
    g.add(kingPost);
  }

  // 4. Pitched Gable Shingle Roof with overhanging eaves + snow roof mantle
  const slopeLen = Math.hypot(d * 0.5 + 0.45, roofH + 0.28);
  const slopeAngle = Math.atan2(roofH, d * 0.5);
  const roofOverhangW = w + 0.78;
  const roofYBase = 0.75 + wallH + roofH * 0.42;

  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(roofOverhangW, 0.16, slopeLen),
      shingleMat,
    );
    panel.position.set(0, roofYBase, side * (d * 0.26));
    panel.rotation.x = side * slopeAngle;
    panel.castShadow = true;
    panel.receiveShadow = true;
    g.add(panel);

    // Sculpted thick snow cap resting on upper roof slope
    const snowPanel = new THREE.Mesh(
      new THREE.BoxGeometry(roofOverhangW - 0.12, 0.14, slopeLen * 0.88),
      snowMat,
    );
    snowPanel.position.set(0, roofYBase + 0.12, side * (d * 0.24));
    snowPanel.rotation.x = side * slopeAngle;
    snowPanel.receiveShadow = true;
    g.add(snowPanel);
  }

  // Ridge beam + snow ridge crest
  const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(roofOverhangW + 0.08, 0.2, 0.24), woodMat);
  ridgeCap.position.set(0, 0.75 + wallH + roofH + 0.06, 0);
  g.add(ridgeCap);
  const ridgeSnow = new THREE.Mesh(new THREE.BoxGeometry(roofOverhangW - 0.1, 0.18, 0.34), snowMat);
  ridgeSnow.position.set(0, 0.75 + wallH + roofH + 0.18, 0);
  g.add(ridgeSnow);

  // 5. Stone chimney with cap & ember warmth
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.68, 2.35, 0.68), stoneMat);
  chimney.position.set(1.25, 0.75 + wallH + 1.05, -0.75);
  chimney.castShadow = true;
  g.add(chimney);
  const chimneySnow = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.12, 0.76), snowMat);
  chimneySnow.position.set(1.25, 0.75 + wallH + 2.25, -0.75);
  g.add(chimneySnow);

  // 6. Timber doorway + porch awning + warm paned windows
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.55, 0.18), woodMat);
  doorFrame.position.set(0, 1.52, d * 0.5 + 0.05);
  g.add(doorFrame);
  const porchAwning = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.14, 0.68), woodMat);
  porchAwning.position.set(0, 2.42, d * 0.5 + 0.28);
  porchAwning.rotation.x = 0.28;
  g.add(porchAwning);
  const porchSnow = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.1, 0.64), snowMat);
  porchSnow.position.set(0, 2.5, d * 0.5 + 0.28);
  porchSnow.rotation.x = 0.28;
  g.add(porchSnow);

  const winGeo = new THREE.BoxGeometry(0.58, 0.68, 0.12);
  const mullionGeo = new THREE.BoxGeometry(0.66, 0.08, 0.16);
  for (const wx of [-1.25, 1.25]) {
    const win = new THREE.Mesh(winGeo, glowMat);
    win.position.set(wx, 1.92, d * 0.5 + 0.03);
    g.add(win);
    const frame = new THREE.Mesh(mullionGeo, woodMat);
    frame.position.set(wx, 1.92, d * 0.5 + 0.05);
    g.add(frame);
  }
  // Back & side glowing windows for 360-degree view
  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.62, 0.55), glowMat);
  sideWin.position.set(w * 0.5 + 0.03, 1.95, 0.1);
  g.add(sideWin);

  // 7. Firewood stack + rustic split-rail yard fence
  const logGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.85, 6);
  logGeo.rotateZ(Math.PI / 2);
  for (let row = 0; row < 2; row++) {
    for (let c = 0; c < 3 - row; c++) {
      const log = new THREE.Mesh(logGeo, woodMat);
      log.position.set(-w * 0.5 - 0.35, 0.24 + row * 0.18, -0.45 + c * 0.22 + row * 0.11);
      log.castShadow = true;
      g.add(log);
    }
  }

  if (withYardFence) {
    const fPostGeo = new THREE.CylinderGeometry(0.06, 0.08, 0.85, 5);
    const fRailGeo = new THREE.BoxGeometry(1.7, 0.09, 0.08);
    for (const fx of [-2.4, -0.8, 1.1, 2.4]) {
      const fp = new THREE.Mesh(fPostGeo, woodMat);
      fp.position.set(fx, 0.42, d * 0.5 + 1.45);
      fp.castShadow = true;
      g.add(fp);
    }
    for (const fzOff of [-1.6, 1.75]) {
      const railTop = new THREE.Mesh(fRailGeo, woodMat);
      railTop.position.set(fzOff, 0.64, d * 0.5 + 1.45);
      g.add(railTop);
      const railMid = new THREE.Mesh(fRailGeo, woodMat);
      railMid.position.set(fzOff, 0.38, d * 0.5 + 1.45);
      g.add(railMid);
    }
  }

  g.scale.setScalar(scale);
  return g;
}

function buildCommandLighthouseBastion(
  textures: ProceduralTexturePack,
  woodMat: THREE.MeshToonMaterial,
  stoneMat: THREE.MeshToonMaterial,
  shingleMat: THREE.MeshToonMaterial,
  snowMat: THREE.MeshToonMaterial,
  metalMat: THREE.MeshToonMaterial,
  glowMat: THREE.MeshStandardMaterial,
  gradientMap: THREE.DataTexture,
  mistUniforms: MistUniforms,
  isSoftwareGl: boolean,
): LighthouseHandle {
  const tower = new THREE.Group();

  // 1. Fortified Stone & Reinforced Bunker Base
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.65, 5.2), stoneMat);
  plinth.position.y = 0.82;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  tower.add(plinth);

  const bunkerWalls = new THREE.Mesh(new THREE.BoxGeometry(3.9, 2.25, 3.9), stoneMat);
  bunkerWalls.position.y = 2.75;
  bunkerWalls.castShadow = true;
  bunkerWalls.receiveShadow = true;
  tower.add(bunkerWalls);

  // Glowing survivor shelter slit windows, corner LED flood beacons & framed Frosthold Wolves Emblem plaques
  const floodWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf4fbff,
    emissive: 0xe6f6ff,
    emissiveIntensity: 1.9,
    roughness: 0.2,
  });
  const beaconRedMat = new THREE.MeshStandardMaterial({
    color: 0xff3b46,
    emissive: 0xff1624,
    emissiveIntensity: 1.65,
    roughness: 0.25,
  });

  const emblemGoldMat = createAnimeToonMaterial(
    { color: 0xdeb453, gradientMap },
    mistUniforms,
    { rimColor: 0xfff0c2, rimStrength: 0.35, inkStrength: 0.3 },
  );
  const emblemMat = createAnimeToonMaterial(
    { map: textures.wolvesEmblemMap, color: 0xffffff, gradientMap },
    mistUniforms,
    { rimColor: 0xe6f0ff, rimStrength: 0.2, inkStrength: 0.16 },
  );
  const emblemBackGeo = new THREE.BoxGeometry(2.14, 1.44, 0.06);
  const emblemRimGeo = new THREE.BoxGeometry(2.26, 1.56, 0.04);
  const emblemFaceGeo = new THREE.PlaneGeometry(2.02, 1.32);

  const slitGeo = new THREE.BoxGeometry(1.4, 0.3, 0.14);
  for (const [nx, nz, ry] of [
    [0, 1, 0],
    [0, -1, Math.PI],
    [1, 0, Math.PI / 2],
    [-1, 0, -Math.PI / 2],
  ] as Array<[number, number, number]>) {
    const win = new THREE.Mesh(slitGeo, glowMat);
    win.position.set(nx * 1.98, 3.55, nz * 1.98);
    win.rotation.y = ry;
    tower.add(win);

    const floodLed = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.14), floodWhiteMat);
    floodLed.position.set(nx * 2.28, 1.68, nz * 2.28);
    floodLed.rotation.y = ry;
    tower.add(floodLed);

    const emblemRim = new THREE.Mesh(emblemRimGeo, emblemGoldMat);
    emblemRim.position.set(nx * 1.965, 2.55, nz * 1.965);
    emblemRim.rotation.y = ry;
    emblemRim.castShadow = true;
    tower.add(emblemRim);

    const emblemBack = new THREE.Mesh(emblemBackGeo, metalMat);
    emblemBack.position.set(nx * 1.985, 2.55, nz * 1.985);
    emblemBack.rotation.y = ry;
    tower.add(emblemBack);

    const emblemFace = new THREE.Mesh(emblemFaceGeo, emblemMat);
    emblemFace.position.set(nx * 2.025, 2.55, nz * 2.025);
    emblemFace.rotation.y = ry;
    tower.add(emblemFace);
  }

  // Timber structural framing posts & diagonal bracing rising to Lighthouse gallery
  const postGeo = new THREE.CylinderGeometry(0.22, 0.27, 6.8, 8);
  for (const sx of [-1.62, 1.62]) {
    for (const sz of [-1.62, 1.62]) {
      const post = new THREE.Mesh(postGeo, woodMat);
      post.position.set(sx, 4.3, sz);
      post.castShadow = true;
      tower.add(post);

      const cornerRedLed = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), beaconRedMat);
      cornerRedLed.position.set(sx * 1.38, 6.95, sz * 1.38);
      tower.add(cornerRedLed);
    }
  }

  const braceGeo = new THREE.BoxGeometry(0.14, 3.4, 0.14);
  for (const sz of [-1.62, 1.62]) {
    for (const dir of [-1, 1]) {
      const brace = new THREE.Mesh(braceGeo, woodMat);
      brace.position.set(0, 4.65, sz);
      brace.rotation.z = dir * 0.72;
      tower.add(brace);
    }
  }

  // Observation Gallery Deck & Guard Rails
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.45, 4.8), woodMat);
  deck.position.y = 6.95;
  deck.castShadow = true;
  deck.receiveShadow = true;
  tower.add(deck);

  const railGeo = new THREE.BoxGeometry(4.8, 0.75, 0.22);
  for (const sz of [-2.28, 2.28]) {
    const r = new THREE.Mesh(railGeo, woodMat);
    r.position.set(0, 7.52, sz);
    tower.add(r);
  }
  const sideRailGeo = new THREE.BoxGeometry(0.22, 0.75, 4.56);
  for (const sx of [-2.28, 2.28]) {
    const r = new THREE.Mesh(sideRailGeo, woodMat);
    r.position.set(sx, 7.52, 0);
    tower.add(r);
  }

  // 2. Lighthouse Lantern Room (Steel Cage + Glowing Fresnel Core + Dome Roof)
  const lanternBase = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.56, 1.1, 12), metalMat);
  lanternBase.position.y = 7.7;
  tower.add(lanternBase);

  const lanternCoreMat = new THREE.MeshStandardMaterial({
    color: 0xfff7dc,
    emissive: 0xffe49e,
    emissiveIntensity: 3.2,
    roughness: 0.12,
  });
  const lanternCore = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 1.35, 14), lanternCoreMat);
  lanternCore.position.y = 8.95;
  tower.add(lanternCore);

  const lanternGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.18, 1.45, 12),
    new THREE.MeshBasicMaterial({
      color: 0xdff5ff,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    }),
  );
  lanternGlass.position.y = 8.95;
  tower.add(lanternGlass);

  // Vertical mullions around the lantern glass
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const mullion = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.5, 6), metalMat);
    mullion.position.set(Math.cos(ang) * 1.18, 8.95, Math.sin(ang) * 1.18);
    tower.add(mullion);
  }

  // Conical Lighthouse Cupola Dome + Snow Cap + Crimson Flag
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.78, 1.8, 12), shingleMat);
  roof.position.y = 10.55;
  roof.castShadow = true;
  tower.add(roof);

  const roofSnow = new THREE.Mesh(new THREE.ConeGeometry(1.72, 1.72, 12), snowMat);
  roofSnow.position.y = 10.72;
  tower.add(roofSnow);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.5, 6), metalMat);
  pole.position.set(0, 12.25, 0);
  tower.add(pole);

  const flagNode = createClothFlagMesh(
    2.25,
    1.36,
    14,
    7,
    textures.flagEnsignMap,
    gradientMap,
    mistUniforms,
    0.85,
    1.28,
    false,
  );
  flagNode.mesh.position.set(0, 12.82, 0);
  tower.add(flagNode.mesh);
  const flagMesh = flagNode.mesh;

  // 3. 360° Rotating Searchlight Rotor (Dual Volumetric Light Cones + Real Sweeping SpotLight)
  const beamRotor = new THREE.Group();
  beamRotor.position.y = 8.98;
  tower.add(beamRotor);

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff3c4,
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const coneLen = 20.5;
  const coneGeo = new THREE.CylinderGeometry(0.36, 2.55, coneLen, 16, 1, true);
  coneGeo.translate(0, -coneLen * 0.5, 0);
  coneGeo.rotateX(-Math.PI / 2); // Extends along +Z

  const primaryBeam = new THREE.Mesh(coneGeo, beamMat);
  primaryBeam.position.set(0, 0, 0.85);
  primaryBeam.rotation.x = 0.28; // Angled downward toward yard & approach road
  primaryBeam.renderOrder = 11;
  beamRotor.add(primaryBeam);

  const counterBeam = new THREE.Mesh(coneGeo, beamMat);
  counterBeam.position.set(0, 0, -0.85);
  counterBeam.rotation.y = Math.PI;
  counterBeam.rotation.x = 0.28;
  counterBeam.renderOrder = 11;
  beamRotor.add(counterBeam);

  const spotLight = new THREE.SpotLight(
    0xffe9b5,
    isSoftwareGl ? 32 : 42,
    72,
    Math.PI / 5.4,
    0.45,
    1.15,
  );
  spotLight.position.set(0, 0, 0.9);
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(0, -7.2, 26.0);
  beamRotor.add(spotLight, spotTarget);
  spotLight.target = spotTarget;

  const update = (elapsed: number, timeOfDay: TimeOfDayKind) => {
    const yaw = computeLighthouseBeamAngle(elapsed, 0.62);
    beamRotor.rotation.y = yaw;

    const tp = TIME_OF_DAY_PRESETS[timeOfDay];
    const scale = tp.lighthouseIntensity;
    lanternCoreMat.emissiveIntensity = 1.65 + scale * 2.1;
    beamMat.opacity = Math.min(0.24, 0.05 + scale * 0.13);
    floodWhiteMat.emissiveIntensity = 0.9 + tp.ledBoost * 1.1;
    beaconRedMat.emissiveIntensity = 0.85 + tp.ledBoost * 1.05;
    spotLight.intensity = (isSoftwareGl ? 24 : 34) * scale;
  };

  return { group: tower, flagMesh, flagNode, update };
}

/**
 * Generates a sharp jagged alpine ICE mountain mesh inspired by craggy snow/ice peaks:
 * dark fractured basalt ridges, luminous cyan glacial ice faces, and deep bright snow gullies.
 * Uses a circular polar grid whose outer skirt conforms directly to getTerrainHeight(wx, wz)
 * so there are zero floating square corners or seams.
 */
function createIceMountainMesh(
  worldX: number,
  worldZ: number,
  baseRadius: number,
  peakHeight: number,
  seed: number,
  mat: THREE.MeshToonMaterial,
): THREE.Mesh {
  const rings = 22;
  const sectors = 40;
  const positions: number[] = [];
  const indices: number[] = [];

  // Center summit vertex
  positions.push(0, getTerrainHeight(worldX, worldZ) + computeIceMountainElevation(0, 0, baseRadius, peakHeight, seed), 0);

  for (let r = 1; r <= rings; r++) {
    const u = r / rings;
    const rad = u * baseRadius;
    const skirtSink = smoothstep(0.74, 1.0, u) * 2.6;
    for (let s = 0; s < sectors; s++) {
      const ang = (s / sectors) * Math.PI * 2;
      const lx = Math.cos(ang) * rad;
      const lz = Math.sin(ang) * rad;
      const elev = computeIceMountainElevation(lx, lz, baseRadius, peakHeight, seed);
      const baseTerrainY = getTerrainHeight(worldX + lx, worldZ + lz);
      const wy = baseTerrainY + elev - skirtSink;
      positions.push(lx, wy, lz);
    }
  }

  // Center fan triangles
  for (let s = 0; s < sectors; s++) {
    const next = (s + 1) % sectors;
    indices.push(0, 1 + next, 1 + s);
  }
  // Concentric ring quads
  for (let r = 1; r < rings; r++) {
    const ringStart = 1 + (r - 1) * sectors;
    const nextStart = 1 + r * sectors;
    for (let s = 0; s < sectors; s++) {
      const next = (s + 1) % sectors;
      const a = ringStart + s;
      const b = ringStart + next;
      const c = nextStart + s;
      const d = nextStart + next;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const uvs = new Float32Array(pos.count * 2);
  const cRockDark = new THREE.Color(0x28303b);
  const cRockLight = new THREE.Color(0x465260);
  const cIceDeep = new THREE.Color(0x5eb2db);
  const cIceBright = new THREE.Color(0xa8e4fc);
  const cSnowSun = new THREE.Color(0xf4f8fe);
  const cSnowShadow = new THREE.Color(0xc2dcf2);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const ly = pos.getY(i);
    const lz = pos.getZ(i);
    const ny = norm.getY(i);
    const baseTerrainY = getTerrainHeight(worldX + lx, worldZ + lz);
    const relElev = Math.max(0, ly - baseTerrainY);
    const elevNorm = Math.min(1, relElev / Math.max(1, peakHeight));
    const iceMask = Math.sin(lx * 0.22 - lz * 0.18 + seed * 1.9) * 0.5 + 0.5;
    const shadeNoise = Math.cos(lx * 0.31 + lz * 0.27 + seed) * 0.5 + 0.5;

    const surface = classifyIceMountainSurface(elevNorm, ny, iceMask);
    if (surface === 'rock') {
      tmp.copy(cRockDark).lerp(cRockLight, shadeNoise * 0.7);
      if (Math.sin(Math.atan2(lz, lx) * 7.0 + seed * 0.7) > 0.7) {
        tmp.lerp(cSnowShadow, 0.7);
      }
    } else if (surface === 'ice') {
      tmp.copy(cIceDeep).lerp(cIceBright, shadeNoise * 0.85);
    } else {
      tmp.copy(cSnowShadow).lerp(cSnowSun, Math.min(1, 0.35 + shadeNoise * 0.65));
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
    uvs[i * 2] = (lx + baseRadius) / (baseRadius * 2);
    uvs[i * 2 + 1] = (lz + baseRadius) / (baseRadius * 2);
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  const facetedGeo = geo.toNonIndexed();
  facetedGeo.computeVertexNormals();
  geo.dispose();
  const mesh = new THREE.Mesh(facetedGeo, mat);
  mesh.position.set(worldX, 0, worldZ);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Creates a beveled irregular polygonal glacial ice plate / shoreline ice shelf geometry.
 */
function createIrregularIcePlateGeometry(
  radius: number,
  thickness: number,
  seed: number,
  sides = 7,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const r = radius * (0.72 + Math.abs(Math.sin(i * 2.17 + seed)) * 0.42);
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: Math.min(0.05, thickness * 0.35),
    bevelSize: Math.min(0.08, radius * 0.08),
    bevelSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Shared organic foliage puff geometry for realistic multi-branch alpine pines.
 */
function createOrganicFoliageGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.0, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Flatten slightly vertically & droop bottom edges like real pine boughs
    const droop = y < 0 ? 0.55 : 0.85;
    const ripple = 1.0 + Math.sin(x * 4.2 + z * 3.7) * 0.18;
    pos.setXYZ(i, x * ripple, y * droop, z * ripple);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a realistic multi-limb snow-laden Alpine Pine / Spruce tree:
 * - Flared buttress roots + gently curved 3-segment textured bark trunk
 * - Visible angled wooden side branches extending outward
 * - 14 irregular organic needle foliage clusters + snow mantles draped on upper boughs
 */
function buildRealisticPineTree(
  barkMat: THREE.MeshToonMaterial,
  pineMat: THREE.MeshToonMaterial,
  snowMat: THREE.MeshToonMaterial,
  foliageGeo: THREE.BufferGeometry,
  scale: number,
  seed: number,
): { group: THREE.Group; upperBoughs: THREE.Group } {
  const group = new THREE.Group();

  // 1. Flared root collar & 3-segment subtly curved trunk
  const rootFlare = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.52, 0.75, 7), barkMat);
  rootFlare.position.y = 0.35;
  rootFlare.castShadow = true;
  rootFlare.receiveShadow = true;
  group.add(rootFlare);

  const lowerTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.29, 2.3, 7), barkMat);
  lowerTrunk.position.set(0, 1.65, 0);
  lowerTrunk.rotation.z = Math.sin(seed) * 0.04;
  lowerTrunk.castShadow = true;
  group.add(lowerTrunk);

  const upperBoughs = new THREE.Group();
  upperBoughs.position.set(Math.sin(seed) * 0.06, 2.4, 0);
  group.add(upperBoughs);

  const upperTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.21, 4.4, 7), barkMat);
  upperTrunk.position.y = 2.0;
  upperTrunk.castShadow = true;
  upperBoughs.add(upperTrunk);

  // 2. Visible extending wooden branches + asymmetrical needle boughs & snow mantles
  const branchGeo = new THREE.CylinderGeometry(0.035, 0.085, 1.35, 5);
  const tierHeights = [0.25, 1.2, 2.15, 3.05, 3.85];

  tierHeights.forEach((ty, tierIdx) => {
    const branchesInTier = tierIdx < 3 ? 3 : 2;
    const radiusScale = 1.0 - tierIdx * 0.16;

    for (let b = 0; b < branchesInTier; b++) {
      const angle =
        (b / branchesInTier) * Math.PI * 2 + tierIdx * 0.85 + Math.sin(seed + b) * 0.35;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      // Visible wood limb jutting out from trunk
      const limb = new THREE.Mesh(branchGeo, barkMat);
      const limbLen = 1.15 * radiusScale;
      limb.position.set(cosA * limbLen * 0.55, ty, sinA * limbLen * 0.55);
      limb.rotation.y = -angle;
      limb.rotation.z = -Math.PI * 0.36; // Angled slightly upward/outward
      limb.scale.set(1, radiusScale, 1);
      limb.castShadow = true;
      upperBoughs.add(limb);

      // Organic pine needle tuft cluster on the limb
      const cluster = new THREE.Mesh(foliageGeo, pineMat);
      const dist = 0.82 * radiusScale;
      cluster.position.set(cosA * dist, ty + 0.12, sinA * dist);
      cluster.rotation.set(
        Math.sin(seed + b) * 0.12,
        angle + b * 0.4,
        Math.cos(seed + tierIdx) * 0.1,
      );
      const sXZ = (1.15 + ((tierIdx + b) % 2) * 0.18) * radiusScale;
      const sY = 0.68 * radiusScale;
      cluster.scale.set(sXZ, sY, sXZ * 0.92);
      cluster.castShadow = true;
      cluster.receiveShadow = true;
      upperBoughs.add(cluster);

      // Natural draped snow mantle resting on top of the bough cluster
      const snowMantle = new THREE.Mesh(foliageGeo, snowMat);
      snowMantle.position.set(cosA * dist, ty + 0.12 + 0.16 * radiusScale, sinA * dist);
      snowMantle.rotation.copy(cluster.rotation);
      snowMantle.scale.set(sXZ * 0.9, sY * 0.55, sXZ * 0.84);
      snowMantle.receiveShadow = true;
      upperBoughs.add(snowMantle);
    }
  });

  // Crown spire tuft
  const crown = new THREE.Mesh(foliageGeo, pineMat);
  crown.position.y = 4.45;
  crown.scale.set(0.52, 0.72, 0.52);
  crown.castShadow = true;
  upperBoughs.add(crown);

  const crownSnow = new THREE.Mesh(foliageGeo, snowMat);
  crownSnow.position.y = 4.58;
  crownSnow.scale.set(0.46, 0.45, 0.46);
  upperBoughs.add(crownSnow);

  group.scale.setScalar(scale);
  return { group, upperBoughs };
}

/**
 * Builds a gnarled Winter Alpine Birch / Oak with forked limbs and frost-dusted twig clusters.
 */
function buildWinterBirchTree(
  birchBarkMat: THREE.MeshToonMaterial,
  snowMat: THREE.MeshToonMaterial,
  foliageGeo: THREE.BufferGeometry,
  scale: number,
  seed: number,
): { group: THREE.Group; upperBoughs: THREE.Group } {
  const group = new THREE.Group();

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 2.3, 7), birchBarkMat);
  trunk.position.y = 1.15;
  trunk.rotation.z = Math.sin(seed) * 0.07;
  trunk.castShadow = true;
  group.add(trunk);

  const upperBoughs = new THREE.Group();
  upperBoughs.position.y = 1.85;
  group.add(upperBoughs);

  const limbAngles = [0.2, 1.7, 3.3, 4.9];
  limbAngles.forEach((ang, idx) => {
    const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 1.75, 6), birchBarkMat);
    const tilt = 0.36 + (idx % 2) * 0.08;
    limb.position.set(Math.cos(ang) * 0.32, 0.75, Math.sin(ang) * 0.32);
    limb.rotation.y = -ang;
    limb.rotation.z = -tilt;
    limb.castShadow = true;
    upperBoughs.add(limb);

    const frostCanopy = new THREE.Mesh(foliageGeo, snowMat);
    frostCanopy.position.set(Math.cos(ang) * 0.68, 1.45 + (idx % 2) * 0.22, Math.sin(ang) * 0.68);
    frostCanopy.scale.set(0.75, 0.58, 0.72);
    frostCanopy.castShadow = true;
    upperBoughs.add(frostCanopy);
  });

  const crownCanopy = new THREE.Mesh(foliageGeo, snowMat);
  crownCanopy.position.set(0, 1.95, 0);
  crownCanopy.scale.set(0.82, 0.62, 0.8);
  crownCanopy.castShadow = true;
  upperBoughs.add(crownCanopy);

  group.scale.setScalar(scale);
  return { group, upperBoughs };
}

function buildWoodenSkiff(
  textures: ProceduralTexturePack,
  woodMat: THREE.MeshToonMaterial,
  snowMat: THREE.MeshToonMaterial,
  gradientMap: THREE.DataTexture,
  mistUniforms: MistUniforms,
): { group: THREE.Group; flagNode: ClothFlagNode } {
  const boat = new THREE.Group();

  const hull = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.52, 3.8), woodMat);
  hull.position.y = 0.1;
  hull.castShadow = true;
  hull.receiveShadow = true;
  boat.add(hull);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.3, 4), woodMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.scale.set(1.0, 1.0, 0.45);
  bow.position.set(0, 0.14, 2.45);
  boat.add(bow);

  for (const bz of [-0.8, 0.4]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 0.35), woodMat);
    bench.position.set(0, 0.36, bz);
    boat.add(bench);
  }

  const snowPatch = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.06, 0.9), snowMat);
  snowPatch.position.set(0, 0.38, 1.25);
  boat.add(snowPatch);

  // Stern mast with dynamic wind-rippling Frosthold Wolves pennant
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.036, 2.05, 6), woodMat);
  mast.position.set(0, 1.18, -1.45);
  mast.castShadow = true;
  boat.add(mast);

  const flagNode = createClothFlagMesh(
    1.45,
    0.38,
    14,
    4,
    textures.flagPennantMap,
    gradientMap,
    mistUniforms,
    2.7,
    1.32,
    true,
  );
  flagNode.mesh.position.set(0, 2.02, -1.45);
  boat.add(flagNode.mesh);

  return { group: boat, flagNode };
}

function buildDestructibleCoverNode(
  spec: DestructibleCoverState,
  woodMat: THREE.MeshToonMaterial,
  stoneMat: THREE.MeshToonMaterial,
  snowMat: THREE.MeshToonMaterial,
  metalMat: THREE.MeshToonMaterial,
): CoverVisualNode {
  const y = getTerrainHeight(spec.x, spec.z);
  const group = new THREE.Group();
  group.position.set(spec.x, y, spec.z);
  group.rotation.y = spec.rotationY;

  const intactGroup = new THREE.Group();
  const damagedGroup = new THREE.Group();
  const rubbleGroup = new THREE.Group();
  damagedGroup.visible = false;
  rubbleGroup.visible = false;

  const isStone = spec.kind === 'stone-wall';

  if (spec.kind === 'barricade') {
    for (let i = -1.2; i <= 1.2; i += 0.8) {
      const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 1.55, 6), woodMat);
      stake.position.set(i, 0.72, 0);
      stake.rotation.x = -0.22;
      stake.castShadow = true;
      intactGroup.add(stake);
    }
    const plankTop = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.36, 0.18), woodMat);
    plankTop.position.set(0, 1.0, 0.05);
    plankTop.castShadow = true;
    intactGroup.add(plankTop);

    const plankBot = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.38, 0.22), woodMat);
    plankBot.position.set(0, 0.45, 0.1);
    plankBot.castShadow = true;
    intactGroup.add(plankBot);

    const snowCap = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.12, 0.24), snowMat);
    snowCap.position.set(0, 1.23, 0.04);
    intactGroup.add(snowCap);

    const dPlank1 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.32, 0.18), woodMat);
    dPlank1.position.set(-0.65, 0.65, 0.12);
    dPlank1.rotation.z = -0.28;
    damagedGroup.add(dPlank1);
    const dStake = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.1, 6), woodMat);
    dStake.position.set(0.75, 0.45, -0.1);
    dStake.rotation.z = 0.55;
    damagedGroup.add(dStake);

    for (let i = 0; i < 4; i++) {
      const spl = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 0.22), woodMat);
      spl.position.set((i - 1.5) * 0.7, 0.08, (i % 2) * 0.25);
      spl.rotation.y = i * 0.7;
      rubbleGroup.add(spl);
    }
  } else if (spec.kind === 'stone-wall') {
    const wallBase = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.75, 0.9), stoneMat);
    wallBase.position.y = 0.37;
    wallBase.castShadow = true;
    wallBase.receiveShadow = true;
    intactGroup.add(wallBase);

    for (const bx of [-1.05, 0, 1.05]) {
      const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 0.85), stoneMat);
      merlon.position.set(bx, 1.02, 0);
      merlon.castShadow = true;
      intactGroup.add(merlon);
    }
    const snowCap = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.14, 0.88), snowMat);
    snowCap.position.set(0, 0.81, 0);
    intactGroup.add(snowCap);

    const leftStump = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.78, 0.88), stoneMat);
    leftStump.position.set(-1.05, 0.39, 0);
    leftStump.rotation.z = 0.12;
    damagedGroup.add(leftStump);
    const rightStump = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.58, 0.85), stoneMat);
    rightStump.position.set(1.0, 0.29, 0.08);
    rightStump.rotation.z = -0.18;
    damagedGroup.add(rightStump);

    for (let i = 0; i < 5; i++) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), stoneMat);
      rock.position.set((i - 2) * 0.6, 0.14, ((i % 2) - 0.5) * 0.45);
      rock.scale.set(1.2, 0.65, 1.0);
      rubbleGroup.add(rock);
    }
  } else {
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.05, 1.1), woodMat);
    c1.position.set(-0.65, 0.52, 0);
    c1.castShadow = true;
    intactGroup.add(c1);

    const c2 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 1.05), woodMat);
    c2.position.set(0.68, 0.45, 0.12);
    c2.rotation.y = 0.22;
    c2.castShadow = true;
    intactGroup.add(c2);

    const c3 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.8, 0.95), metalMat);
    c3.position.set(-0.1, 1.38, 0.05);
    c3.rotation.y = -0.18;
    c3.castShadow = true;
    intactGroup.add(c3);

    const snowTop = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.1, 0.92), snowMat);
    snowTop.position.set(-0.1, 1.82, 0.05);
    intactGroup.add(snowTop);

    const dCrate = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.85, 1.05), woodMat);
    dCrate.position.set(-0.4, 0.4, 0.1);
    dCrate.rotation.set(0.25, 0.4, -0.3);
    damagedGroup.add(dCrate);
    const dCan = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.6, 0.85), metalMat);
    dCan.position.set(0.75, 0.28, -0.2);
    dCan.rotation.z = 0.45;
    damagedGroup.add(dCan);

    for (let i = 0; i < 4; i++) {
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.1, 0.28), woodMat);
      board.position.set((i - 1.5) * 0.55, 0.06, (i % 2) * 0.35);
      board.rotation.y = i * 0.9;
      rubbleGroup.add(board);
    }
  }

  const hitProxy = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 2.0, 1.8),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitProxy.position.y = 0.9;
  hitProxy.userData.coverId = spec.id;

  group.add(intactGroup, damagedGroup, rubbleGroup, hitProxy);

  return {
    id: spec.id,
    group,
    intactGroup,
    damagedGroup,
    rubbleGroup,
    hitProxy,
    x: spec.x,
    y,
    z: spec.z,
    isStone,
  };
}

export function buildWinterWorld(
  textures: ProceduralTexturePack,
  mistUniforms: MistUniforms,
  initialCovers: DestructibleCoverState[],
  isSoftwareGl: boolean,
): BuiltWorld {
  const root = new THREE.Group();
  const gradientMap = createAnimeGradientMap();

  // Anime Toon Materials across the entire environment
  const snowMat = createAnimeToonMaterial(
    {
      color: 0xf0f6fc,
      bumpMap: textures.snowBump,
      bumpScale: 0.06,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xffffff, rimStrength: 0.25, inkStrength: 0.24 },
  );

  const terrainMat = createAnimeToonMaterial(
    {
      vertexColors: true,
      bumpMap: textures.snowBump,
      bumpScale: 0.07,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xd9ecff, rimStrength: 0.15, inkStrength: 0.1 },
  );

  const stoneMat = createAnimeToonMaterial(
    {
      color: 0xffffff,
      map: textures.stoneMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.08,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xd0e4f7, rimStrength: 0.28, inkStrength: 0.42 },
  );

  const woodMat = createAnimeToonMaterial(
    {
      color: 0xffffff,
      map: textures.woodMap,
      bumpMap: textures.woodBump,
      bumpScale: 0.06,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xffe0b8, rimStrength: 0.26, inkStrength: 0.42 },
  );

  const barkMat = createAnimeToonMaterial(
    {
      color: 0x4b3525,
      bumpMap: textures.woodBump,
      bumpScale: 0.07,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xc2b5a8, rimStrength: 0.2, inkStrength: 0.45 },
  );

  const birchBarkMat = createAnimeToonMaterial(
    {
      color: 0xd6d9de,
      bumpMap: textures.woodBump,
      bumpScale: 0.05,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xffffff, rimStrength: 0.25, inkStrength: 0.45 },
  );

  const pineMat = createAnimeToonMaterial(
    {
      color: 0x264b3b,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0x9bd1b8, rimStrength: 0.3, inkStrength: 0.4 },
  );

  const plasterMat = createAnimeToonMaterial(
    {
      color: 0xffffff,
      map: textures.plasterMap,
      bumpMap: textures.plasterBump,
      bumpScale: 0.05,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xfff0dc, rimStrength: 0.22, inkStrength: 0.42 },
  );

  const shingleMat = createAnimeToonMaterial(
    {
      color: 0xffffff,
      map: textures.shingleMap,
      bumpMap: textures.shingleBump,
      bumpScale: 0.07,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xd0e4f7, rimStrength: 0.24, inkStrength: 0.44 },
  );

  const iceMat = createAnimeToonMaterial(
    {
      color: 0xdcf4ff,
      map: textures.iceMap,
      bumpMap: textures.iceBump,
      bumpScale: 0.11,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xffffff, rimStrength: 0.65, inkStrength: 0.36 },
  );

  const mountainMat = createAnimeToonMaterial(
    {
      vertexColors: true,
      bumpMap: textures.stoneBump,
      bumpScale: 0.14,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xc6ebff, rimStrength: 0.18, inkStrength: 0.16 },
  );

  const metalMat = createAnimeToonMaterial(
    {
      color: 0x454e5a,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xe6f0ff, rimStrength: 0.55, inkStrength: 0.48 },
  );

  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xffcf82,
    emissive: 0xff9b38,
    emissiveIntensity: 1.75,
    roughness: 0.35,
  });

  // 1. Valley Terrain (sculpted snowdrifts, wheel-rutted road, frosted shore)
  const terrainGeo = buildTerrainGeometry();
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // 1b. Jagged Alpine ICE Mountain Amphitheater framing the 3x valley & northern canyon
  const mountainSpecs: Array<[number, number, number, number, number]> = [
    // Northern Glacial River Gorge Twin Massifs (flanking river entrance)
    [-58, -148, 38, 52, 1.1],
    [48, -150, 40, 56, 2.3],
    // Northwest & West Horizon Range
    [-132, -112, 36, 46, 3.4],
    [-148, -42, 38, 42, 4.2],
    [-146, 44, 36, 40, 5.1],
    [-128, 116, 36, 38, 6.0],
    // Northeast & East Horizon Range
    [128, -118, 38, 48, 2.9],
    [148, -44, 38, 44, 3.8],
    [146, 44, 36, 40, 4.7],
    [126, 118, 36, 38, 5.5],
    // Far Southern Glacier Buttresses
    [-32, 148, 38, 38, 6.4],
    [42, 148, 36, 36, 7.2],
  ];
  for (const [mx, mz, rad, peakH, seed] of mountainSpecs) {
    const peak = createIceMountainMesh(mx, mz, rad, peakH, seed, mountainMat);
    root.add(peak);
  }

  // 2. Glacial River & Lake Water Mesh (depth-aware ripples & Fresnel reflections)
  const waterGeo = buildWaterGeometry();
  const waterMat = createAnimeWaterMaterial(gradientMap, mistUniforms);
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = WATER_LEVEL;
  waterMesh.receiveShadow = true;
  root.add(waterMesh);

  // 3. Three Tactical Bridges across the Glacial River (North Timber, Central Stone, South Steel)
  const bridge = buildStoneBridge(textures, stoneMat, snowMat, gradientMap, mistUniforms);
  root.add(bridge);
  const northBridgeSpec = RIVER_BRIDGE_SPECS.find((b) => b.id === 'bridge-north-timber');
  if (northBridgeSpec) {
    root.add(buildTimberBridge(northBridgeSpec.z, woodMat, stoneMat, snowMat));
  }
  const southBridgeSpec = RIVER_BRIDGE_SPECS.find((b) => b.id === 'bridge-south-steel');
  if (southBridgeSpec) {
    root.add(buildSteelTacticalBridge(southBridgeSpec.z, metalMat, stoneMat, snowMat));
  }

  // Shared burn-fire cone material & helper for Anomaly Torch Fire damage on buildings, rocks, trees
  const hazardFlameMat = new THREE.MeshBasicMaterial({
    color: 0xff5a18,
    transparent: true,
    opacity: 0.84,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const hazardFlameGeo = new THREE.ConeGeometry(0.46, 1.85, 7);
  hazardFlameGeo.translate(0, 0.9, 0);
  const createHazardFlameGroup = (scale = 1, count = 3): THREE.Group => {
    const fg = new THREE.Group();
    fg.visible = false;
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(hazardFlameGeo, hazardFlameMat);
      const ang = (i / count) * Math.PI * 2;
      m.position.set(Math.cos(ang) * 0.45 * scale, 0.25, Math.sin(ang) * 0.45 * scale);
      m.scale.setScalar(scale);
      fg.add(m);
    }
    return fg;
  };

  // 4. Main Base Citadel, Village Cottages & 3 Outer Outposts (all destructible by Anomaly Red-Darkness Fire)
  const buildings: WorldBuildingNode[] = [];
  const registerBuilding = (
    id: string,
    siteId: WorldBuildingNode['siteId'],
    label: string,
    isMainBase: boolean,
    x: number,
    z: number,
    maxHp: number,
    buildIntact: (intact: THREE.Group) => void,
    rubbleScale = 1.0,
  ): WorldBuildingNode => {
    const g = new THREE.Group();
    const gy = getTerrainHeight(x, z);
    g.position.set(x, gy, z);

    const intactGroup = new THREE.Group();
    buildIntact(intactGroup);
    g.add(intactGroup);

    const rubbleGroup = new THREE.Group();
    rubbleGroup.visible = false;
    const charredBase = new THREE.Mesh(
      new THREE.BoxGeometry(3.4 * rubbleScale, 0.42, 2.8 * rubbleScale),
      new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.95 }),
    );
    charredBase.position.y = 0.2;
    rubbleGroup.add(charredBase);
    for (let k = 0; k < 4; k++) {
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(1.9 * rubbleScale, 0.2, 0.25),
        new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.92 }),
      );
      beam.position.set((k - 1.5) * 0.65 * rubbleScale, 0.42, ((k % 2) - 0.5) * 0.7);
      beam.rotation.set(0.18, k * 0.72, (k - 1.5) * 0.22);
      rubbleGroup.add(beam);
    }
    g.add(rubbleGroup);

    const flameGroup = createHazardFlameGroup(rubbleScale * 1.15, isMainBase ? 5 : 3);
    g.add(flameGroup);

    root.add(g);
    const node: WorldBuildingNode = {
      id,
      siteId,
      label,
      isMainBase,
      x,
      z,
      hp: maxHp,
      maxHp,
      destroyed: false,
      burnFlashTimer: 0,
      group: g,
      intactGroup,
      rubbleGroup,
      flameGroup,
    };
    buildings.push(node);
    return node;
  };

  const lighthouse = buildCommandLighthouseBastion(
    textures,
    woodMat,
    stoneMat,
    shingleMat,
    snowMat,
    metalMat,
    glowMat,
    gradientMap,
    mistUniforms,
    isSoftwareGl,
  );
  const flagMesh = lighthouse.flagMesh;
  const mainSite = OUTPOST_SITES[0]; // main-base at (17.5, -3.5), maxHp = 2500
  registerBuilding(
    'main-base-citadel',
    'main-base',
    mainSite.label,
    true,
    mainSite.x,
    mainSite.z,
    mainSite.maxHp,
    (intact) => {
      lighthouse.group.position.set(0, -0.15, 0);
      intact.add(lighthouse.group);
    },
    1.55,
  );

  // Alpine Village Cottages near Main Base
  const cottageSpecs: Array<{
    id: string;
    label: string;
    x: number;
    z: number;
    rotY: number;
    scale: number;
    fence: boolean;
  }> = [
    { id: 'cottage-yard-w', label: 'Base Barracks Cottage', x: 22.0, z: -15.5, rotY: -0.45, scale: 1.08, fence: true },
    { id: 'cottage-yard-e', label: 'East Quarter Lodge', x: 29.5, z: -21.0, rotY: 0.32, scale: 0.96, fence: true },
    { id: 'cottage-north', label: 'North Ridge Cabin', x: 17.5, z: -23.5, rotY: 0.78, scale: 0.94, fence: false },
    { id: 'cottage-south', label: 'Harbor Supply Cabin', x: 25.5, z: 12.0, rotY: -1.1, scale: 1.02, fence: true },
  ];
  for (const cs of cottageSpecs) {
    registerBuilding(
      cs.id,
      'main-base',
      cs.label,
      false,
      cs.x,
      cs.z,
      460,
      (intact) => {
        const cottage = buildCottage(
          woodMat,
          stoneMat,
          plasterMat,
          shingleMat,
          snowMat,
          glowMat,
          cs.scale,
          cs.fence,
        );
        cottage.position.set(0, -0.14, 0);
        cottage.rotation.y = cs.rotY;
        intact.add(cottage);
      },
      1.1,
    );
  }

  // Three Outer Outposts (Alpha North Gorge, Beta West Canyon, Gamma East Ridge)
  for (const site of OUTPOST_SITES) {
    if (site.id === 'main-base') continue;
    registerBuilding(
      site.id,
      site.id,
      site.label,
      false,
      site.x,
      site.z,
      site.maxHp,
      (intact) => {
        const lodge = buildCottage(woodMat, stoneMat, plasterMat, shingleMat, snowMat, glowMat, 1.05, true);
        lodge.position.set(0, -0.12, 0);
        intact.add(lodge);

        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 5.2, 6), metalMat);
        pole.position.set(-2.8, 2.6, 2.2);
        intact.add(pole);

        const outFlag = createClothFlagMesh(
          1.45,
          0.78,
          10,
          5,
          textures.flagEnsignMap,
          gradientMap,
          mistUniforms,
          1.2,
          1.1,
          false,
        );
        outFlag.mesh.position.set(-2.8, 4.95, 2.2);
        intact.add(outFlag.mesh);

        // Perimeter defensive stakes around each outpost
        const pStakeGeo = new THREE.CylinderGeometry(0.12, 0.16, 2.0, 6);
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2 + 0.2;
          const stake = new THREE.Mesh(pStakeGeo, woodMat);
          stake.position.set(Math.cos(ang) * 5.2, 0.9, Math.sin(ang) * 5.2);
          stake.rotation.z = -Math.cos(ang) * 0.2;
          stake.rotation.x = Math.sin(ang) * 0.2;
          stake.castShadow = true;
          intact.add(stake);
        }
      },
      1.25,
    );
  }

  const palisadeGroup = new THREE.Group();
  const stakeGeo = new THREE.CylinderGeometry(0.14, 0.17, 2.3, 6);
  for (let i = 0; i < 14; i++) {
    const px = 8.0 + i * 0.95;
    const pz = -13.5 + Math.sin(i * 0.3) * 0.8;
    const py = getTerrainHeight(px, pz);
    const post = new THREE.Mesh(stakeGeo, woodMat);
    post.position.set(px, py + 1.0, pz);
    post.castShadow = true;
    palisadeGroup.add(post);
  }
  root.add(palisadeGroup);

  // 5. Trackable Rocky Gorge Cliffs & Boulders across 3x Canyon (permanently shatterable by Torch Fire)
  const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);
  const rocks: RockPropNode[] = [];
  const rockClusters: Array<[number, number, number, number]> = [
    [-16, -24, 3.2, 2.6],
    [-19, -34, 4.4, 3.4],
    [4, -28, 3.6, 2.9],
    [7, -40, 4.8, 3.8],
    [-33, 16, 2.5, 1.8],
    [22, 24, 2.8, 1.9],
    [-32, -8, 3.0, 2.2],
    [-46, -42, 3.4, 2.7],
    [-70, -24, 4.1, 3.1],
    [-74, 28, 3.8, 2.8],
    [-44, 48, 3.3, 2.4],
    [46, -42, 4.2, 3.3],
    [76, -18, 3.7, 2.9],
    [74, 32, 3.5, 2.6],
    [36, 46, 3.0, 2.2],
    [-22, -68, 4.4, 3.5],
    [28, -64, 4.0, 3.1],
  ];
  const scorchedStoneMat = new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.95 });
  rockClusters.forEach(([rx, rz, sx, sy], idx) => {
    const ry = getTerrainHeight(rx, rz);
    const rock = new THREE.Mesh(rockGeo, stoneMat);
    rock.position.set(rx, ry + sy * 0.35, rz);
    rock.scale.set(sx, sy, sx * 0.85);
    rock.rotation.set(0.2, rx * 0.4, 0.15);
    rock.castShadow = true;
    rock.receiveShadow = true;
    root.add(rock);

    const rubbleMesh = new THREE.Mesh(rockGeo, scorchedStoneMat);
    rubbleMesh.position.set(rx, ry + 0.2, rz);
    rubbleMesh.scale.set(sx * 0.85, 0.35, sx * 0.78);
    rubbleMesh.visible = false;
    root.add(rubbleMesh);

    const flameGroup = createHazardFlameGroup(1.0, 3);
    flameGroup.position.set(rx, ry + 0.2, rz);
    root.add(flameGroup);

    rocks.push({
      id: `rock-${idx}`,
      mesh: rock,
      rubbleMesh,
      flameGroup,
      x: rx,
      z: rz,
      hp: 220,
      maxHp: 220,
      destroyed: false,
      burnFlashTimer: 0,
    });
  });

  // 5b. Shoreline Glacial Ice Shelves & Crystal Ice Serac Formations
  const shelfSpecs: Array<{ z: number; side: -1 | 1; rad: number; seed: number }> = [
    { z: -22, side: -1, rad: 2.3, seed: 1.2 },
    { z: -15, side: 1, rad: 2.1, seed: 2.4 },
    { z: 6, side: -1, rad: 2.6, seed: 3.1 },
    { z: 12, side: 1, rad: 2.9, seed: 4.0 },
    { z: 20, side: 1, rad: 3.8, seed: 5.2 },
    { z: 26, side: -1, rad: 4.1, seed: 6.1 },
    { z: 33, side: 1, rad: 4.4, seed: 7.3 },
    { z: 38, side: -1, rad: 3.9, seed: 8.2 },
  ];
  shelfSpecs.forEach((sh) => {
    const center = getRiverCenterX(sh.z) + (sh.z > 10 ? -6.0 * Math.min(1, (sh.z - 10) / 30) : 0);
    const halfW = getWaterHalfWidth(sh.z);
    const sx = center + sh.side * (halfW * 0.84);
    const shelfGeo = createIrregularIcePlateGeometry(sh.rad, 0.22, sh.seed, 7);
    const shelf = new THREE.Mesh(shelfGeo, iceMat);
    shelf.position.set(sx, WATER_LEVEL - 0.04, sh.z);
    shelf.rotation.y = sh.seed;
    shelf.receiveShadow = true;
    root.add(shelf);
  });

  // Pressure-heaved glacial ice slab ridges along lake promontories & northern gorge shore
  const iceSlabGeo = createIrregularIcePlateGeometry(1.45, 0.24, 2.7, 6);
  const seracClusters: Array<[number, number, number]> = [
    [getRiverCenterX(-34) - 7.8, -34, 1.1],
    [getRiverCenterX(-29) + 7.4, -29, 0.95],
    [getRiverCenterX(24) - 20.5, 24, 1.3],
    [getRiverCenterX(32) + 20.0, 32, 1.2],
  ];
  seracClusters.forEach(([ix, iz, sc], cIdx) => {
    const cluster = new THREE.Group();
    const gy = Math.max(WATER_LEVEL - 0.08, getTerrainHeight(ix, iz));
    cluster.position.set(ix, gy, iz);
    for (let s = 0; s < 3; s++) {
      const slab = new THREE.Mesh(iceSlabGeo, iceMat);
      slab.position.set((s - 1) * 0.85, 0.12 * sc, ((s % 2) - 0.5) * 0.7);
      slab.scale.set(sc * (0.85 + s * 0.12), sc * 0.9, sc * 0.8);
      slab.rotation.set(0.28 + s * 0.12, cIdx * 0.9 + s * 0.8, (s - 1) * 0.34);
      slab.castShadow = true;
      slab.receiveShadow = true;
      cluster.add(slab);
    }
    root.add(cluster);
  });

  // 5c. Golden-Tan Frosted Winter Reeds along river & lake banks (InstancedMesh)
  const reedPositions: Array<{ x: number; y: number; z: number; scale: number; rot: number }> = [];
  for (let z = -68; z <= 56; z += 2.8) {
    const center = getRiverCenterX(z) + (z > 10 ? -6.0 * Math.min(1, (z - 10) / 30) : 0);
    const halfW = getWaterHalfWidth(z);
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const jitterZ = z + Math.sin(z * 1.7 + k + side) * 1.1;
        const rx = center + side * (halfW + 0.45 + k * 1.15 + Math.cos(jitterZ * 0.9) * 0.45);
        if (Math.abs(jitterZ + 4.0) < 4.5 || Math.abs(jitterZ + 54.0) < 4.5 || Math.abs(jitterZ - 12.5) < 4.5) {
          continue; // Keep all 3 bridge approaches clear
        }
        const ry = getTerrainHeight(rx, jitterZ);
        if (ry >= WATER_LEVEL + 0.05 && ry <= WATER_LEVEL + 1.25 && getRoadFactor(rx, jitterZ) < 0.2) {
          reedPositions.push({
            x: rx,
            y: ry,
            z: jitterZ,
            scale: 0.75 + ((Math.abs(Math.floor(rx * 13 + jitterZ * 7)) % 10) * 0.055),
            rot: rx * 0.7 + jitterZ * 0.3,
          });
        }
      }
    }
  }
  if (reedPositions.length > 0) {
    // Build a realistic multi-blade fanned winter reed cluster geometry
    const bladeCount = 6;
    const positions: number[] = [];
    const normals: number[] = [];
    for (let b = 0; b < bladeCount; b++) {
      const ang = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.25;
      const lean = 0.16 + (b % 3) * 0.08;
      const h = 0.65 + (b % 3) * 0.16;
      const w = 0.045;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const tx = -sinA * w;
      const tz = cosA * w;
      const ox = cosA * 0.06;
      const oz = sinA * 0.06;
      const tipX = ox + cosA * lean;
      const tipZ = oz + sinA * lean;
      // Single slender tapered triangle blade
      positions.push(
        ox - tx, 0, oz - tz,
        ox + tx, 0, oz + tz,
        tipX, h, tipZ,
      );
      normals.push(cosA, 0.4, sinA, cosA, 0.4, sinA, cosA, 0.4, sinA);
    }
    const reedGeo = new THREE.BufferGeometry();
    reedGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    reedGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    reedGeo.computeVertexNormals();

    const reedMat = createAnimeToonMaterial(
      { color: 0xb99c62, gradientMap, side: THREE.DoubleSide },
      mistUniforms,
      { rimColor: 0xf4e4c1, rimStrength: 0.22, inkStrength: 0.18 },
    );
    const reedInst = new THREE.InstancedMesh(reedGeo, reedMat, reedPositions.length);
    const dummy = new THREE.Object3D();
    const reedTint = new THREE.Color();
    reedPositions.forEach((rp, i) => {
      dummy.position.set(rp.x, rp.y - 0.03, rp.z);
      dummy.rotation.set(Math.sin(rp.rot) * 0.08, rp.rot, Math.cos(rp.rot) * 0.08);
      dummy.scale.set(rp.scale * 1.15, rp.scale, rp.scale * 1.15);
      dummy.updateMatrix();
      reedInst.setMatrixAt(i, dummy.matrix);
      reedTint.setHSL(0.1 + (i % 5) * 0.01, 0.34, 0.46 + (i % 4) * 0.05);
      reedInst.setColorAt(i, reedTint);
    });
    reedInst.instanceMatrix.needsUpdate = true;
    if (reedInst.instanceColor) reedInst.instanceColor.needsUpdate = true;
    reedInst.computeBoundingSphere();
    root.add(reedInst);
  }

  // 6. Buoyant Wooden Skiff & Cracked Floating Glacial Ice Plates
  const buoyantProps: BuoyantProp[] = [];
  const skiffBuilt = buildWoodenSkiff(textures, woodMat, snowMat, gradientMap, mistUniforms);
  const skiff = skiffBuilt.group;
  const skiffFlag = skiffBuilt.flagNode;
  const skiffInitX = getRiverCenterX(6.2) - 1.5;
  const skiffInitZ = 6.2;
  skiff.position.set(skiffInitX, WATER_LEVEL, skiffInitZ);
  skiff.rotation.y = 0.55;

  const skiffSelectionRing = new THREE.Mesh(
    new THREE.RingGeometry(1.75, 2.15, 32),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  skiffSelectionRing.rotation.x = -Math.PI / 2;
  skiffSelectionRing.position.y = 0.16;
  skiffSelectionRing.visible = false;
  skiff.add(skiffSelectionRing);

  const skiffSeatController = attachTransportSeats(
    'skiff-river',
    skiff,
    [
      { role: 'driver', localPos: [0, 0.36, -0.82], localYaw: 0, pose: 'driver' },
      { role: 'copilot', localPos: [0, 0.36, 0.38], localYaw: 0.08, pose: 'copilot' },
    ],
    gradientMap,
    mistUniforms,
  );
  root.add(skiff);

  const skiffNav = {
    x: skiffInitX,
    z: skiffInitZ,
    yaw: 0.55,
    mode: 'patrol' as UnitCommandMode,
    target: null as { x: number; z: number } | null,
    selected: false,
  };

  const floeCoords: Array<[number, number, number]> = [
    [getRiverCenterX(8) + 1.4, 8, 1.05],
    [-16.5, 22, 1.45],
    [-19.5, 31, 1.75],
    [18.5, 28, 1.55],
    [getRiverCenterX(-16) - 0.8, -16, 0.85],
    [16.0, 20, 1.2],
    [-15.0, 40, 1.65],
    [getRiverCenterX(12) - 1.2, 12, 1.1],
  ];
  floeCoords.forEach(([fx, fz, fscale], idx) => {
    const floeGroup = new THREE.Group();
    const slabGeo = createIrregularIcePlateGeometry(1.25 * fscale, 0.2, idx * 1.7 + 0.5, 6);
    const slab = new THREE.Mesh(slabGeo, iceMat);
    slab.position.y = -0.06;
    slab.receiveShadow = true;
    floeGroup.add(slab);

    const snowCapGeo = createIrregularIcePlateGeometry(0.88 * fscale, 0.08, idx * 1.7 + 0.5, 6);
    const snowCap = new THREE.Mesh(snowCapGeo, snowMat);
    snowCap.position.y = 0.14;
    snowCap.receiveShadow = true;
    floeGroup.add(snowCap);

    floeGroup.position.set(fx, WATER_LEVEL, fz);
    floeGroup.rotation.y = idx * 1.1;
    root.add(floeGroup);
    buoyantProps.push({
      mesh: floeGroup,
      baseX: fx,
      baseZ: fz,
      baseRotY: idx * 1.1,
      bobAmplitude: 0.85,
      phase: idx * 1.3,
    });
  });

  // 6b. Naval Vessels: 74-Gun Ship of the Line & 3-Masted Crimson Frosthold Galleon
  const ship = buildShipOfTheLine(textures, gradientMap, mistUniforms);
  ship.update(0, 4.5, 0);
  root.add(ship.group);

  const galleon = buildFrostholdGalleon(textures, gradientMap, mistUniforms);
  galleon.update(0, 4.5, 0);
  root.add(galleon.group);

  // 7. Standing Torches & Iron Braziers (capped to 2 PointLights to respect 5-light WebGL budget)
  const torchSpecs: Array<{ id: string; x: number; z: number; hasLight: boolean }> = [
    { id: 'torch-bridge-e', x: getRiverCenterX(-4) + 9.8, z: -1.4, hasLight: true },
    { id: 'torch-bridge-w', x: getRiverCenterX(-4) - 9.8, z: -6.6, hasLight: false },
    { id: 'torch-outpost-1', x: 11.2, z: 1.5, hasLight: true },
    { id: 'torch-outpost-2', x: 15.2, z: 6.2, hasLight: false },
    { id: 'torch-village', x: 19.8, z: -12.8, hasLight: false },
    { id: 'torch-lake', x: 11.5, z: 11.5, hasLight: false },
  ];

  const torches: TorchNode[] = [];
  const meltMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    color: 0x4b3b2c,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const meltGeo = new THREE.CircleGeometry(2.3, 20);
  meltGeo.rotateX(-Math.PI / 2);

  torchSpecs.forEach((ts, idx) => {
    const ty = getTerrainHeight(ts.x, ts.z);
    const tGroup = new THREE.Group();
    tGroup.position.set(ts.x, ty, ts.z);

    const meltDisc = new THREE.Mesh(meltGeo, meltMat);
    meltDisc.position.y = 0.03;
    tGroup.add(meltDisc);

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 2.25, 8), woodMat);
    post.position.y = 1.1;
    post.castShadow = true;
    tGroup.add(post);

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.2, 0.35, 8), metalMat);
    bowl.position.y = 2.25;
    tGroup.add(bowl);

    const emberCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xff7b1a }),
    );
    emberCore.position.y = 2.38;
    tGroup.add(emberCore);

    const flameGroup = new THREE.Group();
    flameGroup.position.y = 2.35;
    const flameMat = createFlameShaderMaterial(idx * 2.7);
    const outerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.15, 10, 6, true), flameMat);
    outerFlame.position.y = 0.55;
    const innerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.85, 8, 4, true), flameMat);
    innerFlame.position.y = 0.42;
    flameGroup.add(outerFlame, innerFlame);
    tGroup.add(flameGroup);

    let light: THREE.PointLight | null = null;
    if (ts.hasLight) {
      light = new THREE.PointLight(0xff9238, isSoftwareGl ? 6.5 : 8.5, 16, 1.6);
      light.position.set(0, 2.9, 0);
      tGroup.add(light);
    }

    root.add(tGroup);
    torches.push({
      id: ts.id,
      x: ts.x,
      y: ty + 2.5,
      z: ts.z,
      lit: true,
      flameGroup,
      flameMat,
      light,
      baseIntensity: isSoftwareGl ? 6.5 : 8.5,
      phase: idx * 1.9,
    });
  });

  // 8. ~185 Realistic Multi-Limb Snow Pines & Winter Birches across 3x Valley (Trackable & Burnable)
  const foliageGeo = createOrganicFoliageGeometry();
  const trees: DynamicTreeNode[] = [];
  const treeCandidates: Array<[number, number, number]> = [];
  for (let i = 0; i < 210; i++) {
    const angle = (i / 210) * Math.PI * 2 + (i % 5) * 0.19;
    const band = i % 4;
    const ring =
      band === 0
        ? 28 + (i % 5) * 3.8
        : band === 1
          ? 48 + (i % 6) * 4.5
          : band === 2
            ? 70 + (i % 6) * 5.2
            : 90 + (i % 5) * 4.8;
    const tx = Math.cos(angle) * ring + Math.sin(i * 1.7) * 5.5;
    const tz = Math.sin(angle) * ring + Math.cos(i * 1.3) * 5.5;
    if (isInWater(tx, tz) || getRoadFactor(tx, tz) > 0.25) continue;
    let nearSite = false;
    for (const s of OUTPOST_SITES) {
      if (Math.hypot(tx - s.x, tz - s.z) < 11.5) {
        nearSite = true;
        break;
      }
    }
    if (nearSite) continue;
    if (Math.hypot(tx - 24, tz + 18) < 11.5) continue;
    if (Math.hypot(tx + 12, tz - 16) < 6.5) continue;
    treeCandidates.push([tx, tz, 0.85 + ((i * 37) % 10) * 0.055]);
  }
  treeCandidates.push(
    [-19, -15, 1.15],
    [-34, -2, 1.05],
    [1, -20, 1.18],
    [32, -8, 1.12],
    [35, 4, 1.2],
  );

  treeCandidates.forEach(([tx, tz, tScale], idx) => {
    const ty = getTerrainHeight(tx, tz);
    if (ty < WATER_LEVEL + 0.35) return;
    const isBirch = idx % 5 === 2;
    const { group, upperBoughs } = isBirch
      ? buildWinterBirchTree(birchBarkMat, snowMat, foliageGeo, tScale * 0.92, idx * 1.3)
      : buildRealisticPineTree(barkMat, pineMat, snowMat, foliageGeo, tScale, idx * 1.7);
    group.position.set(tx, ty - 0.08, tz);
    group.rotation.y = idx * 0.95;
    root.add(group);

    const flameGroup = createHazardFlameGroup(0.82, 2);
    group.add(flameGroup);

    trees.push({
      id: `tree-${idx}`,
      group,
      upperBoughs,
      flameGroup,
      x: tx,
      z: tz,
      baseRotY: idx * 0.95,
      stiffness: 0.85 + (idx % 4) * 0.14,
      hp: 100,
      maxHp: 100,
      destroyed: false,
      burnFlashTimer: 0,
    });
  });

  // 9. Destructible Cover Props
  const covers = new Map<string, CoverVisualNode>();
  const coverHitProxies: THREE.Mesh[] = [];
  for (const spec of initialCovers) {
    const node = buildDestructibleCoverNode(spec, woodMat, stoneMat, snowMat, metalMat);
    root.add(node.group);
    covers.set(spec.id, node);
    coverHitProxies.push(node.hitProxy);
  }

  // 10. Cloudflare R2 GLB Character Roster (Zero procedural/default fallback units)
  const squadUnits = new Map<CharacterId, SquadUnitNode>();
  const loadedPacks = new Map<AnimPackId, PreparedAnimationPack>();
  const loadedPackIds = new Set<AnimPackId>();
  let activeStance: SquadStance = 'patrol';

  // 10b. A* Navigation Grid & Utility NPC Squad Brains (no enemies active)
  const coverStatesSnapshot: DestructibleCoverState[] = initialCovers.map((c) => ({ ...c }));
  const navGrid = createNavGrid(coverStatesSnapshot);
  const enemies: EnemyUnitState[] = [];

  const sampleGroundY = (x: number, z: number): number => {
    let groundY = getTerrainHeight(x, z);
    const bridge = getBridgeAt(x, z, 0.3, 0.2);
    if (bridge) {
      groundY = Math.max(groundY, bridge.deckY);
    }
    return groundY;
  };

  const resolveClipForMember = (
    member: SquadUnitNode,
    isMoving: boolean,
  ): { key: string; clip: THREE.AnimationClip } | null => {
    const desiredStance: SquadStance =
      member.aiAgent.inCombatPose && activeStance === 'patrol' ? 'rifle' : activeStance;
    const chosenPackId = selectLoadedPackForCharacter(member.id, desiredStance, loadedPackIds);
    if (chosenPackId) {
      const pack = loadedPacks.get(chosenPackId);
      if (pack) {
        const candidates = getPreferredClipCandidates(chosenPackId, isMoving);
        for (const clipName of candidates) {
          if (pack.clipsByName.has(clipName)) {
            const retargeted = retargetClipForCharacter(member.rig, pack, clipName);
            if (retargeted) {
              return { key: `${chosenPackId}:${clipName}`, clip: retargeted };
            }
          }
        }
      }
    }

    // Female/built-in fallback clips (e.g. Hanako_.glb baked clips while CC_Base packs stream)
    const spec = getCharacterSpec(member.id);
    if (spec.gender === 'female' && member.rig.builtInClips.size > 0) {
      for (const clipName of getBuiltInClipCandidates(isMoving)) {
        const baked = member.rig.builtInClips.get(clipName);
        if (baked) {
          return { key: `builtin:${clipName}`, clip: baked };
        }
      }
    }

    return null;
  };

  const syncMemberAnimation = (member: SquadUnitNode, forceImmediate: boolean): void => {
    const resolved = resolveClipForMember(member, member.aiAgent.isMoving);
    if (!resolved || resolved.key === member.activeClipKey) return;

    const nextAction = member.rig.mixer.clipAction(resolved.clip);
    nextAction.enabled = true;
    nextAction.setLoop(THREE.LoopRepeat, Infinity);
    nextAction.setEffectiveWeight(1);

    if (member.activeAction && !forceImmediate) {
      nextAction.reset();
      nextAction.play();
      member.activeAction.crossFadeTo(nextAction, 0.28, true);
    } else {
      member.rig.mixer.stopAllAction();
      nextAction.reset().play();
    }

    member.activeAction = nextAction;
    member.activeClipKey = resolved.key;
  };

  // 10c. Extensible RTS Selectable Entity Registry, Shapeshift VFX Pool & Waypoint Ring Marker
  const shapeshiftVfx = new ShapeshiftVfxPool();
  root.add(shapeshiftVfx.group);

  const selectableRegistry = new SelectableEntityRegistry<WorldSelectableAdapter>();
  let selectedUnitIds: string[] = [];

  const orderMarkerGroup = new THREE.Group();
  const orderOuterMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const orderOuterRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 32), orderOuterMat);
  orderOuterRing.rotation.x = -Math.PI / 2;
  const orderInnerRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.42, 24), orderOuterMat);
  orderInnerRing.rotation.x = -Math.PI / 2;
  orderMarkerGroup.add(orderOuterRing, orderInnerRing);
  orderMarkerGroup.visible = false;
  root.add(orderMarkerGroup);
  let orderMarkerTimer = 0;

  const triggerOrderMarker = (x: number, z: number, isAttack: boolean) => {
    const markerY = Math.max(WATER_LEVEL + 0.14, sampleGroundY(x, z) + 0.12);
    orderMarkerGroup.position.set(x, markerY, z);
    orderMarkerGroup.visible = true;
    orderOuterMat.color.setHex(isAttack ? 0xf43f5e : 0x22d3ee);
    orderMarkerTimer = 1.45;
  };

  const registerSelectableUnit = (adapter: WorldSelectableAdapter) => {
    selectableRegistry.register(adapter);
    adapter.setSelected(selectedUnitIds.includes(adapter.id));
  };

  const unregisterSelectableUnit = (id: string) => {
    selectableRegistry.unregister(id);
    if (selectedUnitIds.includes(id)) {
      selectedUnitIds = selectedUnitIds.filter((item) => item !== id);
    }
  };

  const getSelectedUnitIds = () => [...selectedUnitIds];

  const _summaryPosScratch = new THREE.Vector3();
  const getSelectedUnitSummaries = (): SelectableUnitSummary[] => {
    const out: SelectableUnitSummary[] = [];
    for (const id of selectedUnitIds) {
      const adapter = selectableRegistry.get(id);
      if (!adapter) continue;
      adapter.getWorldPosition(_summaryPosScratch);
      const member = squadUnits.get(id as CharacterId);
      const seats = adapter.seatController;
      out.push({
        id: adapter.id,
        label: adapter.label,
        kind: adapter.kind,
        subType: adapter.subType,
        x: _summaryPosScratch.x,
        y: _summaryPosScratch.y,
        z: _summaryPosScratch.z,
        commandMode: adapter.getCommandMode(),
        canFireBroadside: adapter.canFireBroadside,
        animalSpecies: member ? member.animalSpecies : null,
        activeForm: member ? member.activeForm : undefined,
        animalAction: member && member.activeForm === 'animal' ? member.animalAction : undefined,
        canFly: member ? canSpeciesFly(member.animalSpecies) : false,
        canSwim: member ? canSpeciesSwim(member.animalSpecies) : false,
        flightAltitude: member ? member.flightAltitude : undefined,
        boardedTransportId: member ? member.boardedTransportId : undefined,
        seatRole: member ? member.seatRole : undefined,
        occupiedSeats: seats ? seats.getOccupiedCount() : undefined,
        maxSeats: seats ? seats.maxSeats : undefined,
        passengerLabels: seats ? seats.getOccupantLabels() : undefined,
      });
    }
    return out;
  };

  const setSelectedUnitIds = (ids: ReadonlyArray<string>): SelectableUnitSummary[] => {
    const valid = ids.filter((id) => selectableRegistry.has(id));
    selectedUnitIds = Array.from(new Set(valid));
    const selectedSet = new Set(selectedUnitIds);
    for (const adapter of selectableRegistry.listAll()) {
      adapter.setSelected(selectedSet.has(adapter.id));
    }
    return getSelectedUnitSummaries();
  };

  const selectAllByKind = (kind: SelectableUnitKind | 'all'): SelectableUnitSummary[] => {
    const matching = (
      kind === 'all' ? selectableRegistry.listAll() : selectableRegistry.listByKind(kind)
    ).filter((u) => {
      if (u.kind !== 'human') return true;
      return !squadUnits.get(u.id as CharacterId)?.dead;
    });
    return setSelectedUnitIds(matching.map((u) => u.id));
  };

  const _projScratch = new THREE.Vector3();
  const _waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_LEVEL);
  const _planeHitScratch = new THREE.Vector3();

  const clickSelectUnitAtPoint = (
    camera: THREE.Camera,
    raycaster: THREE.Raycaster,
    clientX: number,
    clientY: number,
    canvasRect: { left: number; top: number; width: number; height: number },
    additive: boolean,
  ): { hitId: string | null; selected: SelectableUnitSummary[] } => {
    const allUnits = selectableRegistry.listAll().filter((u) => {
      if (u.kind !== 'human') return true;
      return !squadUnits.get(u.id as CharacterId)?.dead;
    });
    let bestId: string | null = null;
    let bestRayDist = Infinity;

    for (const adapter of allUnits) {
      const targets = adapter.getHitTargets();
      if (targets.length === 0) continue;
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length > 0 && hits[0].distance < bestRayDist) {
        bestRayDist = hits[0].distance;
        bestId = adapter.id;
      }
    }

    // Screen-space proximity fallback for crisp clicks on slender human rigs or distant units
    if (!bestId && canvasRect.width > 0 && canvasRect.height > 0) {
      const localX = clientX - canvasRect.left;
      const localY = clientY - canvasRect.top;
      let bestPxDist = Infinity;

      for (const adapter of allUnits) {
        adapter.getWorldPosition(_projScratch);
        _projScratch.y += adapter.kind === 'human' ? 0.95 : 0.7;
        _projScratch.project(camera);
        if (_projScratch.z < -1 || _projScratch.z > 1) continue;
        const sx = (_projScratch.x * 0.5 + 0.5) * canvasRect.width;
        const sy = (-_projScratch.y * 0.5 + 0.5) * canvasRect.height;
        const pxDist = Math.hypot(sx - localX, sy - localY);
        const maxClickPx = Math.min(44, Math.max(22, adapter.hitRadius * 11));
        if (pxDist <= maxClickPx && pxDist < bestPxDist) {
          bestPxDist = pxDist;
          bestId = adapter.id;
        }
      }
    }

    const nextIds = applySelectionClick(selectedUnitIds, bestId, additive);
    const selected = setSelectedUnitIds(nextIds);
    return { hitId: bestId, selected };
  };

  const selectUnitsByMarquee = (
    camera: THREE.Camera,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    canvasRect: { left: number; top: number; width: number; height: number },
    additive: boolean,
  ): SelectableUnitSummary[] => {
    if (canvasRect.width <= 0 || canvasRect.height <= 0) {
      return getSelectedUnitSummaries();
    }
    const rect = normalizeMarqueeRect(
      x1 - canvasRect.left,
      y1 - canvasRect.top,
      x2 - canvasRect.left,
      y2 - canvasRect.top,
    );

    const projected: ProjectedSelectableUnit[] = [];
    for (const adapter of selectableRegistry.listAll()) {
      if (adapter.kind === 'human' && squadUnits.get(adapter.id as CharacterId)?.dead) {
        continue;
      }
      adapter.getWorldPosition(_projScratch);
      _projScratch.y += adapter.kind === 'human' ? 0.9 : 0.65;
      _projScratch.project(camera);
      const sx = (_projScratch.x * 0.5 + 0.5) * canvasRect.width;
      const sy = (-_projScratch.y * 0.5 + 0.5) * canvasRect.height;
      projected.push({
        id: adapter.id,
        kind: adapter.kind,
        screenX: sx,
        screenY: sy,
        ndcZ: _projScratch.z,
        radiusPx: Math.min(18, adapter.selectionRadius * 4),
      });
    }

    const boxedIds = filterUnitsInMarquee(projected, rect);
    const nextIds = mergeMarqueeSelection(selectedUnitIds, boxedIds, additive);
    return setSelectedUnitIds(nextIds);
  };

  const issueRtsOrderAtRay = (raycaster: THREE.Raycaster): RtsOrderDispatchResult => {
    const selectedAdapters = selectedUnitIds
      .map((id) => selectableRegistry.get(id))
      .filter((a): a is WorldSelectableAdapter => Boolean(a));

    if (selectedAdapters.length === 0) {
      return { orderKind: null, x: 0, z: 0, selected: [] };
    }

    // Raycast terrain or water plane -> Move / Sail Formation Order
    const groundHits = raycaster.intersectObjects([terrainMesh, waterMesh], false);
    let tx = 0;
    let tz = 0;
    if (groundHits.length > 0) {
      tx = THREE.MathUtils.clamp(groundHits[0].point.x, -WORLD_PLAY_HALF_EXTENT, WORLD_PLAY_HALF_EXTENT);
      tz = THREE.MathUtils.clamp(groundHits[0].point.z, -WORLD_PLAY_HALF_EXTENT, WORLD_PLAY_HALF_EXTENT);
    } else if (raycaster.ray.intersectPlane(_waterPlane, _planeHitScratch)) {
      tx = Math.max(-WORLD_PLAY_HALF_EXTENT, Math.min(WORLD_PLAY_HALF_EXTENT, _planeHitScratch.x));
      tz = Math.max(-WORLD_PLAY_HALF_EXTENT, Math.min(WORLD_PLAY_HALF_EXTENT, _planeHitScratch.z));
    } else {
      return { orderKind: null, x: 0, z: 0, selected: getSelectedUnitSummaries() };
    }

    const landUnits = selectedAdapters.filter((a) => a.canMoveOnLand);
    const boatUnits = selectedAdapters.filter((a) => !a.canMoveOnLand && a.canMoveOnWater);

    const landOffsets = computeFormationOffsets(landUnits.length, 2.6);
    landUnits.forEach((adapter, idx) => {
      const off = landOffsets[idx] ?? { dx: 0, dz: 0 };
      adapter.issueMoveOrder(tx + off.dx, tz + off.dz);
    });

    const boatOffsets = computeFormationOffsets(boatUnits.length, 6.2);
    boatUnits.forEach((adapter, idx) => {
      const off = boatOffsets[idx] ?? { dx: 0, dz: 0 };
      adapter.issueMoveOrder(tx + off.dx, tz + off.dz);
    });

    triggerOrderMarker(tx, tz, false);
    return {
      orderKind: 'move',
      x: tx,
      z: tz,
      selected: getSelectedUnitSummaries(),
    };
  };

  const commandSelectedUnits = (action: 'patrol' | 'hold'): SelectableUnitSummary[] => {
    for (const id of selectedUnitIds) {
      const adapter = selectableRegistry.get(id);
      if (!adapter) continue;
      if (action === 'patrol') adapter.resumePatrol();
      else adapter.setHoldPosition();
    }
    return getSelectedUnitSummaries();
  };

  const focusUnitById = (id: string): { x: number; y: number; z: number } | null => {
    const adapter = selectableRegistry.get(id);
    if (!adapter) return null;
    const pos = adapter.getWorldPosition(new THREE.Vector3());
    return { x: pos.x, y: pos.y, z: pos.z };
  };

  // Register Naval Boats ('boat') into extensible RTS registry
  registerSelectableUnit({
    id: 'ship-gorgo',
    label: 'HMS Gorgo',
    kind: 'boat',
    subType: '74-Gun Ship',
    selectionRadius: 5.25,
    hitRadius: 5.5,
    canMoveOnLand: false,
    canMoveOnWater: true,
    canFireBroadside: true,
    seatController: ship.seatController,
    getHitTargets: () => ship.hitTargets,
    getWorldPosition: (out) => out.copy(ship.group.position),
    setSelected: (sel) => ship.setSelected(sel),
    getCommandMode: () => ship.getCommandState().commandMode,
    issueMoveOrder: (x, z) => ship.setSailOrder(x, z),
    setHoldPosition: () => ship.setHoldPosition(),
    resumePatrol: () => ship.resumePatrol(),
  });

  registerSelectableUnit({
    id: 'frosthold-galleon',
    label: 'Frosthold Galleon',
    kind: 'boat',
    subType: 'War Galleon',
    selectionRadius: 5.05,
    hitRadius: 5.4,
    canMoveOnLand: false,
    canMoveOnWater: true,
    canFireBroadside: true,
    seatController: galleon.seatController,
    getHitTargets: () => galleon.hitTargets,
    getWorldPosition: (out) => out.copy(galleon.group.position),
    setSelected: (sel) => galleon.setSelected(sel),
    getCommandMode: () => galleon.getCommandState().commandMode,
    issueMoveOrder: (x, z) => galleon.setSailOrder(x, z),
    setHoldPosition: () => galleon.setHoldPosition(),
    resumePatrol: () => galleon.resumePatrol(),
  });

  registerSelectableUnit({
    id: 'skiff-river',
    label: 'River Skiff',
    kind: 'boat',
    subType: 'Scout Skiff',
    selectionRadius: 2.15,
    hitRadius: 2.4,
    canMoveOnLand: false,
    canMoveOnWater: true,
    canFireBroadside: false,
    seatController: skiffSeatController,
    getHitTargets: () => [skiff],
    getWorldPosition: (out) => out.copy(skiff.position),
    setSelected: (sel) => {
      skiffNav.selected = sel;
      skiffSelectionRing.visible = sel;
    },
    getCommandMode: () => skiffNav.mode,
    issueMoveOrder: (x, z) => {
      skiffNav.target = clampBoatWaterTarget(x, z, getRiverCenterX, getWaterHalfWidth, false, isInWater);
      skiffNav.mode = 'move';
    },
    setHoldPosition: () => {
      skiffNav.target = null;
      skiffNav.mode = 'hold';
    },
    resumePatrol: () => {
      skiffNav.target = null;
      skiffNav.mode = 'patrol';
    },
  });

  const _transportPosScratch = new THREE.Vector3();

  const revertMemberToHumanImmediate = (member: SquadUnitNode, spawnVfx: boolean) => {
    if (member.activeForm !== 'animal' || !member.animalSpecies) return;
    member.activeForm = 'human';
    member.morphTimer = 0;
    member.morphDirection = null;
    member.actionTimer = 0;
    member.animalAction = 'idle';
    member.curFlightY = 0;
    member.bankAngle = 0;
    member.rig.pivot.visible = true;
    member.rig.pivot.scale.setScalar(1);
    if (member.animalRig) {
      member.animalRig.root.visible = false;
      member.animalRig.root.scale.setScalar(1);
    }
    const adapter = selectableRegistry.get(member.id);
    if (adapter) {
      adapter.canMoveOnLand = true;
      adapter.canMoveOnWater = false;
    }
    if (isInWater(member.aiAgent.x, member.aiAgent.z)) {
      const bank = resolveDisembarkPosition(
        member.aiAgent.x,
        member.aiAgent.z,
        0,
        true,
        isInWater,
        getRiverCenterX,
        getWaterHalfWidth,
      );
      member.aiAgent.x = bank.x;
      member.aiAgent.z = bank.z;
    }
    if (spawnVfx) {
      shapeshiftVfx.spawnTransformBurst(
        member.group.position.x,
        member.group.position.y,
        member.group.position.z,
        member.animalSpecies,
        false,
      );
    }
  };

  const toggleTransformSelected = (
    onSound?: (toAnimal: boolean, species: AnimalSpecies) => void,
  ): SelectableUnitSummary[] => {
    let playedSound = false;
    for (const id of selectedUnitIds) {
      const member = squadUnits.get(id as CharacterId);
      if (!member || !member.animalSpecies || !member.animalRig) continue;
      if (member.boardedTransportId) continue;

      const adapter = selectableRegistry.get(member.id);
      const species = member.animalSpecies;

      if (member.activeForm === 'human') {
        member.activeForm = 'animal';
        member.morphTimer = 0.44;
        member.morphDirection = 'to-animal';
        member.actionTimer = 0;
        member.idleVariant = 0;
        member.idleCycleTimer = 0;

        if (canSpeciesFly(species)) {
          member.animalAction = 'fly';
          member.flightAltitude = 5.0;
          member.curFlightY = 0.2;
          if (adapter) {
            adapter.canMoveOnLand = true;
            adapter.canMoveOnWater = true;
          }
        } else if (canSpeciesSwim(species)) {
          const inRiver = isInWater(member.aiAgent.x, member.aiAgent.z);
          member.animalAction = inRiver ? 'swim' : 'walk';
          if (adapter) {
            adapter.canMoveOnLand = false;
            adapter.canMoveOnWater = true;
          }
          if (!inRiver) {
            const waterPt = clampBoatWaterTarget(
              member.aiAgent.x,
              member.aiAgent.z,
              getRiverCenterX,
              getWaterHalfWidth,
              false,
              isInWater,
            );
            member.aiAgent.manualOrder = { type: 'move', x: waterPt.x, z: waterPt.z };
            member.aiAgent.pauseTimer = 0;
          }
        } else {
          member.animalAction = member.aiAgent.isMoving ? 'walk' : 'idle';
          if (adapter) {
            adapter.canMoveOnLand = true;
            adapter.canMoveOnWater = false;
          }
        }

        shapeshiftVfx.spawnTransformBurst(
          member.group.position.x,
          member.group.position.y,
          member.group.position.z,
          species,
          true,
        );
        if (!playedSound) {
          onSound?.(true, species);
          playedSound = true;
        }
      } else {
        member.activeForm = 'human';
        member.morphTimer = 0.44;
        member.morphDirection = 'to-human';
        member.actionTimer = 0;
        member.animalAction = 'idle';
        member.curFlightY = 0;
        member.bankAngle = 0;
        if (adapter) {
          adapter.canMoveOnLand = true;
          adapter.canMoveOnWater = false;
        }
        if (isInWater(member.aiAgent.x, member.aiAgent.z)) {
          const bank = resolveDisembarkPosition(
            member.aiAgent.x,
            member.aiAgent.z,
            0,
            true,
            isInWater,
            getRiverCenterX,
            getWaterHalfWidth,
          );
          member.aiAgent.x = bank.x;
          member.aiAgent.z = bank.z;
        }
        member.aiAgent.manualOrder = null;
        member.aiAgent.repathTimer = 0;

        shapeshiftVfx.spawnTransformBurst(
          member.group.position.x,
          member.group.position.y,
          member.group.position.z,
          species,
          false,
        );
        if (!playedSound) {
          onSound?.(false, species);
          playedSound = true;
        }
      }
    }
    return getSelectedUnitSummaries();
  };

  const triggerAnimalAction = (
    action: 'attack' | 'hurt' | 'call-team' | 'toggle-fly',
    onCallSound?: (species: AnimalSpecies) => void,
  ): SelectableUnitSummary[] => {
    let calledSound = false;
    for (const id of selectedUnitIds) {
      const member = squadUnits.get(id as CharacterId);
      if (!member || member.activeForm !== 'animal' || !member.animalSpecies || member.boardedTransportId) {
        continue;
      }
      if (action === 'toggle-fly') {
        if (canSpeciesFly(member.animalSpecies)) {
          member.flightAltitude = member.flightAltitude > 3.5 ? 2.2 : 5.0;
          member.animalAction = 'fly';
        }
        continue;
      }

      member.animalAction = action;
      member.actionDuration = action === 'call-team' ? 1.65 : action === 'attack' ? 0.78 : 0.72;
      member.actionTimer = member.actionDuration;

      if (action === 'call-team') {
        const pal = getSpeciesVfxPalette(member.animalSpecies);
        shapeshiftVfx.spawnPulseRing(
          member.group.position.x,
          member.group.position.y + 0.16,
          member.group.position.z,
          pal.primaryHex,
          5.8,
          1.25,
        );
        if (!calledSound) {
          onCallSound?.(member.animalSpecies);
          calledSound = true;
        }
      }
    }
    return getSelectedUnitSummaries();
  };

  const toggleBoardExitSelected = (
    onBoardSound?: (boarding: boolean) => void,
  ): SelectableUnitSummary[] => {
    const embarkedSelected: SquadUnitNode[] = [];
    const occupiedTransportSelected: WorldSelectableAdapter[] = [];
    const freeGroundSelected: SquadUnitNode[] = [];
    const selectedVehicles: string[] = [];

    for (const id of selectedUnitIds) {
      const member = squadUnits.get(id as CharacterId);
      if (member) {
        if (member.dead) continue;
        if (member.boardedTransportId) {
          embarkedSelected.push(member);
        } else {
          freeGroundSelected.push(member);
        }
        continue;
      }
      const adapter = selectableRegistry.get(id);
      if (adapter?.kind === 'vehicle') {
        selectedVehicles.push(adapter.id);
      }
      if (adapter?.seatController && adapter.seatController.getOccupiedCount() > 0) {
        occupiedTransportSelected.push(adapter);
      }
    }

    // Priority 1: Disembark any selected embarked units OR clear passengers from selected occupied transports
    if (embarkedSelected.length > 0 || occupiedTransportSelected.length > 0) {
      const disembarkedIds: string[] = [];

      for (let i = 0; i < embarkedSelected.length; i++) {
        const m = embarkedSelected[i];
        const transport = m.boardedTransportId ? selectableRegistry.get(m.boardedTransportId) : undefined;
        transport?.seatController?.removePassenger(m.id);
        const tPos = transport ? transport.getWorldPosition(_transportPosScratch) : m.group.position;
        const exitPt = resolveDisembarkPosition(
          tPos.x,
          tPos.z,
          i,
          transport?.kind === 'boat',
          isInWater,
          getRiverCenterX,
          getWaterHalfWidth,
        );
        m.boardedTransportId = null;
        m.seatRole = null;
        m.group.visible = !m.dead;
        m.aiAgent.x = exitPt.x;
        m.aiAgent.z = exitPt.z;
        m.aiAgent.manualOrder = { type: 'hold', x: exitPt.x, z: exitPt.z };
        m.aiAgent.isMoving = false;
        m.group.position.set(exitPt.x, sampleGroundY(exitPt.x, exitPt.z), exitPt.z);
        disembarkedIds.push(m.id);
      }

      for (const transport of occupiedTransportSelected) {
        const removedIds = transport.seatController?.clearPassengers() ?? [];
        const tPos = transport.getWorldPosition(_transportPosScratch);
        removedIds.forEach((charId, idx) => {
          const m = squadUnits.get(charId);
          if (!m) return;
          const exitPt = resolveDisembarkPosition(
            tPos.x,
            tPos.z,
            idx,
            transport.kind === 'boat',
            isInWater,
            getRiverCenterX,
            getWaterHalfWidth,
          );
          m.boardedTransportId = null;
          m.seatRole = null;
          m.group.visible = !m.dead;
          m.aiAgent.x = exitPt.x;
          m.aiAgent.z = exitPt.z;
          m.aiAgent.manualOrder = { type: 'hold', x: exitPt.x, z: exitPt.z };
          m.aiAgent.isMoving = false;
          m.group.position.set(exitPt.x, sampleGroundY(exitPt.x, exitPt.z), exitPt.z);
          disembarkedIds.push(m.id);
        });
      }

      if (disembarkedIds.length > 0) {
        onBoardSound?.(false);
        return setSelectedUnitIds(disembarkedIds);
      }
    }

    // Priority 2: Board selected human/animal units onto nearest available vehicle/boat/robot (2-seat small / 5-seat big)
    if (freeGroundSelected.length > 0) {
      let boardedAny = false;
      const transportAdapters = selectableRegistry
        .listAll()
        .filter((a) => {
          if (!a.seatController) return false;
          const veh = vehicleFleet.vehicles.find((v) => v.id === a.id);
          return !veh || !veh.destroyed;
        });

      for (const m of freeGroundSelected) {
        const candidates = transportAdapters.map((a) => {
          a.getWorldPosition(_transportPosScratch);
          return {
            adapter: a,
            id: a.id,
            kind: a.kind,
            x: _transportPosScratch.x,
            z: _transportPosScratch.z,
            occupiedSeats: a.seatController!.getOccupiedCount(),
            maxSeats: a.seatController!.maxSeats,
          };
        });

        const chosen = findNearestAvailableTransport(m.aiAgent.x, m.aiAgent.z, candidates);
        if (!chosen || !chosen.adapter.seatController) continue;

        // Revert any animal form to human upon boarding
        if (m.activeForm === 'animal') {
          revertMemberToHumanImmediate(m, true);
        }

        const role = chosen.adapter.seatController.assignPassenger(m.id);
        if (!role) continue;

        m.boardedTransportId = chosen.id;
        m.seatRole = role;
        m.group.visible = false;
        m.aiAgent.manualOrder = null;
        m.aiAgent.isMoving = false;
        boardedAny = true;
      }

      if (boardedAny) {
        onBoardSound?.(true);
        return getSelectedUnitSummaries();
      }
    }

    // Priority 3: Selected empty vehicle(s) pulse doors/hatches open on [E]
    if (selectedVehicles.length > 0) {
      let pulsed = false;
      for (const vid of selectedVehicles) {
        const veh = vehicleFleet.vehicles.find((v) => v.id === vid && !v.destroyed);
        if (veh) {
          veh.triggerDoorsOpen();
          pulsed = true;
        }
      }
      if (pulsed) {
        onBoardSound?.(true);
      }
    }

    return getSelectedUnitSummaries();
  };

  const mountLoadedCharacter = (charId: CharacterId, gltf: GLTF): void => {
    if (squadUnits.has(charId)) return;
    const spec = getCharacterSpec(charId);
    const rig = prepareCharacterRig(charId, gltf, mistUniforms, isSoftwareGl);

    const group = new THREE.Group();
    group.name = `r2-unit-${charId}`;
    group.add(rig.pivot);

    const animalSpecies = getCharacterAnimalSpecies(charId);
    let animalRig: AnimalRig | null = null;
    if (animalSpecies) {
      animalRig = buildAnimalRig(animalSpecies, gradientMap, mistUniforms);
      animalRig.root.visible = false;
      group.add(animalRig.root);
    }

    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.62, 16),
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.03;
    group.add(shadowDisc);

    const warmthRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.54, 24),
      new THREE.MeshBasicMaterial({
        color: spec.accentHex,
        transparent: true,
        opacity: 0.68,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    warmthRing.rotation.x = -Math.PI / 2;
    warmthRing.position.y = 0.05;
    group.add(warmthRing);

    const selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(0.64, 0.8, 28),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    selectionRing.rotation.x = -Math.PI / 2;
    selectionRing.position.y = 0.07;
    selectionRing.visible = false;
    group.add(selectionRing);

    const [sx, sz] = spec.waypoints[0];
    const [nx, nz] = spec.waypoints[1 % spec.waypoints.length];
    const sy = sampleGroundY(sx, sz);
    const initialFacing = Math.atan2(nx - sx, nz - sz);

    group.position.set(sx, sy, sz);
    rig.pivot.rotation.y = initialFacing;
    root.add(group);

    const aiAgent: NpcAgentState = {
      id: charId,
      x: sx,
      z: sz,
      facing: initialFacing,
      baseSpeed: spec.baseSpeed,
      lastSpeedMult: 1.0,
      waypoints: spec.waypoints,
      waypointIdx: 1 % spec.waypoints.length,
      pauseTimer: 0,
      isMoving: true,
      aiState: 'patrol',
      targetEnemyId: null,
      coverId: null,
      fireCooldown: Math.random() * 0.35,
      repathTimer: 0,
      path: [],
      pathIndex: 0,
      inCombatPose: false,
      knockbackVx: 0,
      knockbackVz: 0,
      manualOrder: null,
    };

    const heroMaxHp = HERO_KITS[charId]?.baseHp ?? 1000;
    const member: SquadUnitNode = {
      id: charId,
      group,
      rig,
      warmthRing,
      selectionRing,
      aiAgent,
      hp: heroMaxHp,
      maxHp: heroMaxHp,
      dead: false,
      burnFlashTimer: 0,
      stepAccum: 0,
      stepSide: 1,
      activeClipKey: null,
      activeAction: null,
      animalSpecies,
      activeForm: 'human',
      animalRig,
      morphTimer: 0,
      morphDirection: null,
      animalAction: 'idle',
      idleVariant: 0,
      idleCycleTimer: 0,
      actionTimer: 0,
      actionDuration: 0.75,
      flightAltitude: canSpeciesFly(animalSpecies) ? 5.0 : 0,
      curFlightY: 0,
      bankAngle: 0,
      boardedTransportId: null,
      seatRole: null,
    };

    squadUnits.set(charId, member);
    syncMemberAnimation(member, true);

    registerSelectableUnit({
      id: charId,
      label: spec.label,
      kind: 'human',
      subType: spec.role,
      selectionRadius: 0.8,
      hitRadius: 1.25,
      canMoveOnLand: true,
      canMoveOnWater: false,
      getHitTargets: () => {
        if (member.boardedTransportId) return [];
        if (member.activeForm === 'animal' && member.animalRig) {
          return [member.animalRig.hitTarget];
        }
        return [rig.pivot];
      },
      getWorldPosition: (out) => {
        if (member.boardedTransportId) {
          const transport = selectableRegistry.get(member.boardedTransportId);
          if (transport) {
            return transport.getWorldPosition(out);
          }
        }
        return out.copy(group.position);
      },
      setSelected: (sel) => {
        selectionRing.visible = sel && !member.boardedTransportId;
      },
      getCommandMode: () => {
        const mo = aiAgent.manualOrder;
        if (!mo) return 'patrol';
        return mo.type;
      },
      issueMoveOrder: (x, z) => {
        if (member.boardedTransportId) {
          const transport = selectableRegistry.get(member.boardedTransportId);
          transport?.issueMoveOrder(x, z);
          return;
        }
        if (member.activeForm === 'animal' && canSpeciesSwim(member.animalSpecies)) {
          const clamped = clampBoatWaterTarget(x, z, getRiverCenterX, getWaterHalfWidth, false, isInWater);
          aiAgent.manualOrder = { type: 'move', x: clamped.x, z: clamped.z };
        } else {
          aiAgent.manualOrder = { type: 'move', x, z };
        }
        aiAgent.repathTimer = 0;
        aiAgent.pauseTimer = 0;
      },
      issueAttackOrder: (enemyId, x, z) => {
        aiAgent.manualOrder = { type: 'attack', x, z, targetEnemyId: enemyId };
        aiAgent.repathTimer = 0;
        aiAgent.pauseTimer = 0;
      },
      setHoldPosition: () => {
        if (member.boardedTransportId) {
          const transport = selectableRegistry.get(member.boardedTransportId);
          transport?.setHoldPosition();
          return;
        }
        aiAgent.manualOrder = { type: 'hold', x: aiAgent.x, z: aiAgent.z };
        aiAgent.repathTimer = 0;
      },
      resumePatrol: () => {
        if (member.boardedTransportId) {
          const transport = selectableRegistry.get(member.boardedTransportId);
          transport?.resumePatrol();
          return;
        }
        aiAgent.manualOrder = null;
        aiAgent.repathTimer = 0;
      },
    });
  };

  const registerAnimationPack = (packId: AnimPackId, gltf: GLTF): void => {
    if (loadedPacks.has(packId)) return;
    const prepared = prepareAnimationPack(packId, gltf);
    loadedPacks.set(packId, prepared);
    loadedPackIds.add(packId);

    for (const member of squadUnits.values()) {
      syncMemberAnimation(member, false);
    }
  };

  const setSquadStance = (stance: SquadStance): void => {
    if (activeStance === stance) return;
    activeStance = stance;
    for (const member of squadUnits.values()) {
      syncMemberAnimation(member, false);
    }
  };

  const getSquadMemberPose = (charId: CharacterId): { x: number; y: number; z: number } | null => {
    const member = squadUnits.get(charId);
    if (!member) return null;
    if (member.boardedTransportId) {
      const transport = selectableRegistry.get(member.boardedTransportId);
      if (transport) {
        transport.getWorldPosition(_transportPosScratch);
        return { x: _transportPosScratch.x, y: _transportPosScratch.y, z: _transportPosScratch.z };
      }
    }
    return { x: member.group.position.x, y: member.group.position.y, z: member.group.position.z };
  };

  const getTacticalTelemetry = (): TacticalTelemetry => {
    const npcStates: Partial<Record<CharacterId, NpcUtilityState>> = {};
    for (const m of squadUnits.values()) {
      npcStates[m.id] = m.aiAgent.aiState;
    }
    return {
      waveNumber: 0,
      enemiesActive: 0,
      enemiesEliminated: 0,
      npcStates,
    };
  };

  // 11. Base-Building Construction Vehicles & Post-Apocalyptic Combat/Exploration Fleet
  const vehicleFleet = buildVehicleFleet(textures, gradientMap, mistUniforms, isSoftwareGl);
  root.add(vehicleFleet.group);
  for (const veh of vehicleFleet.vehicles) {
    registerSelectableUnit({
      id: veh.id,
      label: veh.label,
      kind: 'vehicle',
      subType: veh.subType,
      selectionRadius: veh.selectionRadius,
      hitRadius: Math.max(1.8, veh.selectionRadius),
      canMoveOnLand: true,
      canMoveOnWater: false,
      seatController: veh.seatController,
      getHitTargets: () => [veh.root],
      getWorldPosition: (out) => out.copy(veh.root.position),
      setSelected: (sel) => vehicleFleet.setVehicleSelected(veh.id, sel),
      getCommandMode: () => veh.commandMode,
      issueMoveOrder: (x, z) => vehicleFleet.issueVehicleMoveOrder(veh.id, x, z),
      setHoldPosition: () => vehicleFleet.setVehicleHold(veh.id),
      resumePatrol: () => vehicleFleet.resumeVehiclePatrol(veh.id),
    });
  }
  const scoutHeadlightA = vehicleFleet.vehicles.find((v) => v.id === 'ravager-8x8');
  const scoutHeadlightB = vehicleFleet.vehicles.find((v) => v.id === 'ironclad-behemoth');

  const syncCoverVisual = (state: DestructibleCoverState) => {
    const idx = coverStatesSnapshot.findIndex((c) => c.id === state.id);
    if (idx !== -1) {
      coverStatesSnapshot[idx] = { ...state };
      updateNavGridCovers(navGrid, coverStatesSnapshot);
    }
    const node = covers.get(state.id);
    if (!node) return;
    node.intactGroup.visible = state.status === 'intact';
    node.damagedGroup.visible = state.status === 'damaged';
    node.rubbleGroup.visible = state.status === 'destroyed';
  };

  const setTorchesLit = (lit: boolean) => {
    for (const t of torches) {
      t.lit = lit;
      t.flameGroup.visible = lit;
      t.flameMat.uniforms.uLit.value = lit ? 1.0 : 0.0;
      if (t.light) {
        t.light.intensity = lit ? t.baseIntensity : 0;
      }
    }
  };

  const npcAgentsBuffer: NpcAgentState[] = [];

  const update = (
    dt: number,
    elapsed: number,
    tempC: number,
    weather: WeatherKind,
    windSpeedMps: number,
    wetness: number,
    gustPulse: number,
    onFootstep?: FootstepCallback,
    timeOfDay: TimeOfDayKind = 'afternoon',
    runCombatAi: boolean = true,
    onNpcShot?: (shot: NpcShotEvent) => void,
  ): { avgUnitSpeedMult: number } => {
    if (waterMat.userData.shader) {
      waterMat.userData.shader.uniforms.uTime.value = elapsed;
      waterMat.userData.shader.uniforms.uWind.value = windSpeedMps;
      waterMat.userData.shader.uniforms.uRain.value = weather === 'rain' ? 1.0 : 0.0;
    }

    void wetness;

    ship.update(elapsed, windSpeedMps, gustPulse, dt);
    galleon.update(elapsed, windSpeedMps, gustPulse, dt);
    mistUniforms.uShipA.value.set(ship.group.position.x, ship.group.position.z);
    mistUniforms.uShipB.value.set(galleon.group.position.x, galleon.group.position.z);
    lighthouse.update(elapsed, timeOfDay);
    vehicleFleet.update(dt, elapsed, timeOfDay, windSpeedMps, gustPulse);
    if (scoutHeadlightA) {
      mistUniforms.uHeadlightA.value.set(scoutHeadlightA.x, scoutHeadlightA.z);
    }
    if (scoutHeadlightB) {
      mistUniforms.uHeadlightB.value.set(scoutHeadlightB.x, scoutHeadlightB.z);
    }

    for (const bp of buoyantProps) {
      const h = computeWaterWaveHeight(bp.baseX, bp.baseZ, elapsed, windSpeedMps);
      const hX = computeWaterWaveHeight(bp.baseX + 0.8, bp.baseZ, elapsed, windSpeedMps);
      const hZ = computeWaterWaveHeight(bp.baseX, bp.baseZ + 0.8, elapsed, windSpeedMps);
      bp.mesh.position.y = WATER_LEVEL + (h - WATER_LEVEL) * bp.bobAmplitude;
      bp.mesh.rotation.z = (h - hX) * 0.42;
      bp.mesh.rotation.x = (hZ - h) * 0.42;
      bp.mesh.rotation.y = bp.baseRotY + Math.sin(elapsed * 0.6 + bp.phase) * 0.06;
    }

    // Update River Skiff navigation (patrol drift vs RTS sail order vs hold)
    if (skiffNav.mode === 'move' && skiffNav.target) {
      const dx = skiffNav.target.x - skiffNav.x;
      const dz = skiffNav.target.z - skiffNav.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.9) {
        skiffNav.target = null;
        skiffNav.mode = 'hold';
      } else {
        const step = Math.min(dist, 3.2 * dt);
        skiffNav.x += (dx / dist) * step;
        skiffNav.z += (dz / dist) * step;
        const desiredYaw = Math.atan2(dx, dz);
        let diff = desiredYaw - skiffNav.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        skiffNav.yaw += diff * Math.min(1, dt * 3.8);
      }
    } else if (skiffNav.mode === 'patrol') {
      skiffNav.x += (skiffInitX - skiffNav.x) * Math.min(1, dt * 0.8);
      skiffNav.z += (skiffInitZ - skiffNav.z) * Math.min(1, dt * 0.8);
    }
    const skiffH = computeWaterWaveHeight(skiffNav.x, skiffNav.z, elapsed, windSpeedMps);
    const skiffHX = computeWaterWaveHeight(skiffNav.x + 0.8, skiffNav.z, elapsed, windSpeedMps);
    const skiffHZ = computeWaterWaveHeight(skiffNav.x, skiffNav.z + 0.8, elapsed, windSpeedMps);
    skiff.position.set(skiffNav.x, skiffH, skiffNav.z);
    skiff.rotation.z = (skiffH - skiffHX) * 0.42;
    skiff.rotation.x = (skiffHZ - skiffH) * 0.42;
    skiff.rotation.y =
      skiffNav.mode === 'patrol'
        ? 0.55 + Math.sin(elapsed * 0.6 + 0.4) * 0.06
        : skiffNav.yaw;
    if (skiffNav.selected) {
      skiffSelectionRing.scale.setScalar(1 + Math.sin(elapsed * 5.0) * 0.04);
    }
    skiffSeatController.updateAnimations(elapsed, skiffNav.mode === 'move');

    shapeshiftVfx.update(dt, elapsed);

    if (orderMarkerTimer > 0) {
      orderMarkerTimer = Math.max(0, orderMarkerTimer - dt);
      const tNorm = 1 - orderMarkerTimer / 1.45;
      orderOuterRing.scale.setScalar(0.75 + tNorm * 1.15);
      orderInnerRing.scale.setScalar(1.1 - tNorm * 0.55);
      orderOuterMat.opacity = Math.max(0, (1 - tNorm) * 0.92);
      if (orderMarkerTimer <= 0) {
        orderMarkerGroup.visible = false;
      }
    }

    updateClothFlagNodes([skiffFlag], skiff.rotation.y, elapsed, windSpeedMps, gustPulse);
    updateClothFlagNodes([lighthouse.flagNode], null, elapsed, windSpeedMps, gustPulse);

    const windTiltX = windSpeedMps * 0.032 + gustPulse * 0.22;
    const windTiltZ = -(windSpeedMps * 0.048 + gustPulse * 0.3);
    for (const t of torches) {
      t.flameMat.uniforms.uTime.value = elapsed;
      t.flameMat.uniforms.uWindTilt.value.set(windTiltX, windTiltZ);
      if (t.lit && t.light) {
        const flicker =
          Math.sin(elapsed * 13.0 + t.phase) * 0.14 +
          Math.cos(elapsed * 21.3 + t.phase * 1.4) * 0.09;
        t.light.intensity = t.baseIntensity * (1.0 + flicker);
      }
    }

    for (const tr of trees) {
      if (tr.burnFlashTimer > 0) {
        tr.burnFlashTimer = Math.max(0, tr.burnFlashTimer - dt);
      }
      tr.flameGroup.visible = !tr.destroyed && tr.burnFlashTimer > 0;
      if (tr.flameGroup.visible) {
        tr.flameGroup.children.forEach((ch, idx) => {
          const fl = 0.8 + Math.sin(elapsed * 13 + idx * 1.9) * 0.25;
          ch.scale.set(0.85, fl, 0.85);
        });
      }
      if (!tr.destroyed) {
        const { leanX, leanZ } = computeTreeSwayAngles(
          tr.x,
          tr.z,
          elapsed,
          windSpeedMps,
          gustPulse,
        );
        tr.group.rotation.z = -leanX / tr.stiffness;
        tr.group.rotation.x = leanZ / tr.stiffness;
        tr.upperBoughs.rotation.z = (-leanX * 0.65) / tr.stiffness;
        tr.upperBoughs.rotation.x = (leanZ * 0.65) / tr.stiffness;
      }
    }

    for (const rk of rocks) {
      if (rk.burnFlashTimer > 0) {
        rk.burnFlashTimer = Math.max(0, rk.burnFlashTimer - dt);
      }
      rk.flameGroup.visible = !rk.destroyed && rk.burnFlashTimer > 0;
      if (rk.flameGroup.visible) {
        rk.flameGroup.children.forEach((ch, idx) => {
          const fl = 0.82 + Math.sin(elapsed * 14 + idx * 2.1) * 0.26;
          ch.scale.set(1, fl, 1);
        });
      }
    }

    for (const bld of buildings) {
      if (bld.burnFlashTimer > 0) {
        bld.burnFlashTimer = Math.max(0, bld.burnFlashTimer - dt);
      }
      bld.flameGroup.visible = bld.destroyed || bld.burnFlashTimer > 0;
      if (bld.flameGroup.visible) {
        bld.flameGroup.children.forEach((ch, idx) => {
          const fl = 0.86 + Math.sin(elapsed * 11.5 + idx * 1.6) * 0.28;
          ch.scale.set(bld.isMainBase ? 1.55 : 1.15, fl * (bld.isMainBase ? 1.45 : 1.15), bld.isMainBase ? 1.55 : 1.15);
        });
      }
    }

    npcAgentsBuffer.length = 0;
    const prevPos = new Map<CharacterId, { x: number; z: number }>();
    for (const m of squadUnits.values()) {
      prevPos.set(m.id, { x: m.aiAgent.x, z: m.aiAgent.z });
      if (m.dead || m.boardedTransportId) continue;
      if (
        m.activeForm === 'animal' &&
        (canSpeciesFly(m.animalSpecies) || canSpeciesSwim(m.animalSpecies) || m.actionTimer > 0)
      ) {
        continue;
      }
      npcAgentsBuffer.push(m.aiAgent);
    }

    let avgUnitSpeedMult = computeUnitSpeedMultiplier(tempC, weather, 0);
    if (runCombatAi) {
      const stepRes = stepTacticalAi({
        dt,
        elapsed,
        navGrid,
        enemies,
        npcs: npcAgentsBuffer,
        covers: coverStatesSnapshot,
        torches,
        stance: activeStance,
        tempC,
        weather,
        timeOfDay,
      });
      avgUnitSpeedMult = stepRes.avgUnitSpeedMult;

      if (onNpcShot) {
        for (const shot of stepRes.shotsFired) {
          onNpcShot(shot);
        }
      }
    }

    const stanceSpeedFactor = activeStance === 'crouch' ? 0.56 : 1.0;

    for (const m of squadUnits.values()) {
      const agent = m.aiAgent;
      if (m.burnFlashTimer > 0) {
        m.burnFlashTimer = Math.max(0, m.burnFlashTimer - dt);
      }

      if (m.dead) {
        m.group.visible = false;
        m.selectionRing.visible = false;
        continue;
      }

      if (m.boardedTransportId) {
        const transport = selectableRegistry.get(m.boardedTransportId);
        if (transport) {
          transport.getWorldPosition(_transportPosScratch);
          agent.x = _transportPosScratch.x;
          agent.z = _transportPosScratch.z;
          m.group.position.copy(_transportPosScratch);
        }
        m.group.visible = false;
        continue;
      }
      m.group.visible = true;

      // Cross-scale morph visibility transition (Human <-> Animal)
      if (m.morphTimer > 0) {
        m.morphTimer = Math.max(0, m.morphTimer - dt);
        const progress = 1 - m.morphTimer / 0.44;
        if (m.morphDirection === 'to-animal' && m.animalRig) {
          if (progress < 0.45) {
            const sOut = Math.max(0.18, 1 - (progress / 0.45) * 0.82);
            m.rig.pivot.visible = true;
            m.rig.pivot.scale.setScalar(sOut);
            m.animalRig.root.visible = false;
          } else {
            const sIn = 0.25 + ((progress - 0.45) / 0.55) * 0.75;
            m.rig.pivot.visible = false;
            m.rig.pivot.scale.setScalar(1);
            m.animalRig.root.visible = true;
            m.animalRig.root.scale.setScalar(sIn);
          }
        } else if (m.morphDirection === 'to-human' && m.animalRig) {
          if (progress < 0.45) {
            const sOut = Math.max(0.18, 1 - (progress / 0.45) * 0.82);
            m.animalRig.root.visible = true;
            m.animalRig.root.scale.setScalar(sOut);
            m.rig.pivot.visible = false;
          } else {
            const sIn = 0.25 + ((progress - 0.45) / 0.55) * 0.75;
            m.animalRig.root.visible = false;
            m.animalRig.root.scale.setScalar(1);
            m.rig.pivot.visible = true;
            m.rig.pivot.scale.setScalar(sIn);
          }
        }
        if (m.morphTimer <= 0) {
          m.morphDirection = null;
          m.rig.pivot.scale.setScalar(1);
          m.rig.pivot.visible = m.activeForm === 'human';
          if (m.animalRig) {
            m.animalRig.root.scale.setScalar(1);
            m.animalRig.root.visible = m.activeForm === 'animal';
          }
        }
      }

      // Custom Aerial / Aquatic Animal Navigation when Crow (Fly) or Dolphin (Swim) is active
      if (m.activeForm === 'animal' && canSpeciesFly(m.animalSpecies)) {
        const mo = agent.manualOrder;
        let goalX = agent.x;
        let goalZ = agent.z;
        let targetSpeed = 5.4;

        if (mo?.type === 'move') {
          goalX = mo.x;
          goalZ = mo.z;
          targetSpeed = 8.4;
          if (Math.hypot(goalX - agent.x, goalZ - agent.z) < 0.9) {
            agent.manualOrder = { type: 'hold', x: goalX, z: goalZ };
            agent.isMoving = false;
          } else {
            agent.isMoving = true;
          }
        } else if (mo?.type === 'hold') {
          agent.isMoving = false;
        } else {
          // Graceful soaring circle over squad outpost
          const orbitAng = elapsed * 0.42;
          goalX = 4.0 + Math.cos(orbitAng) * 14.0;
          goalZ = -1.5 + Math.sin(orbitAng * 1.15) * 11.5;
          agent.isMoving = true;
          targetSpeed = 5.6;
        }

        if (agent.isMoving && m.actionTimer <= 0) {
          const dx = goalX - agent.x;
          const dz = goalZ - agent.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.05) {
            const step = Math.min(dist, targetSpeed * dt);
            agent.x += (dx / dist) * step;
            agent.z += (dz / dist) * step;
            const desiredFacing = Math.atan2(dx, dz);
            let diff = desiredFacing - agent.facing;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            agent.facing += diff * Math.min(1, dt * 6.5);
            m.bankAngle = THREE.MathUtils.lerp(m.bankAngle, THREE.MathUtils.clamp(-diff * 0.9, -0.55, 0.55), Math.min(1, dt * 7));
          }
        } else {
          m.bankAngle = THREE.MathUtils.lerp(m.bankAngle, 0, Math.min(1, dt * 5));
        }

        const desiredAlt = agent.manualOrder?.type === 'hold' && m.flightAltitude < 2.6 ? 1.1 : m.flightAltitude;
        m.curFlightY = THREE.MathUtils.lerp(m.curFlightY, desiredAlt, Math.min(1, dt * 3.8));
      } else if (m.activeForm === 'animal' && canSpeciesSwim(m.animalSpecies)) {
        const mo = agent.manualOrder;
        let goalX = agent.x;
        let goalZ = agent.z;
        let targetSpeed = 4.8;

        if (mo?.type === 'move') {
          goalX = mo.x;
          goalZ = mo.z;
          targetSpeed = 6.2;
          if (Math.hypot(goalX - agent.x, goalZ - agent.z) < 0.9) {
            agent.manualOrder = { type: 'hold', x: goalX, z: goalZ };
            agent.isMoving = false;
          } else {
            agent.isMoving = true;
          }
        } else if (mo?.type === 'hold') {
          agent.isMoving = false;
        } else {
          // Graceful patrol swim up & down the glacial river channel
          const swimZ = 14.0 + Math.sin(elapsed * 0.22) * 18.0;
          const swimPt = clampBoatWaterTarget(
            getRiverCenterX(swimZ) + Math.cos(elapsed * 0.45) * 3.8,
            swimZ,
            getRiverCenterX,
            getWaterHalfWidth,
            false,
            isInWater,
          );
          goalX = swimPt.x;
          goalZ = swimPt.z;
          agent.isMoving = true;
        }

        if (agent.isMoving && m.actionTimer <= 0) {
          const dx = goalX - agent.x;
          const dz = goalZ - agent.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.05) {
            const step = Math.min(dist, targetSpeed * dt);
            agent.x += (dx / dist) * step;
            agent.z += (dz / dist) * step;
            const desiredFacing = Math.atan2(dx, dz);
            let diff = desiredFacing - agent.facing;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            agent.facing += diff * Math.min(1, dt * 6.0);
          }
        }
        m.curFlightY = 0;
      } else {
        m.curFlightY = THREE.MathUtils.lerp(m.curFlightY, 0, Math.min(1, dt * 8));
      }

      const before = prevPos.get(m.id);
      const moveDist = before ? Math.hypot(agent.x - before.x, agent.z - before.z) : 0;
      const moveSpeed = dt > 0.0001 ? moveDist / dt : 0;

      if (m.activeForm === 'human') {
        syncMemberAnimation(m, false);
        if (onFootstep && moveDist > 0.0005 && isSnowGroundForFootprints(agent.x, agent.z)) {
          m.stepAccum += moveDist;
          if (m.stepAccum >= 0.52) {
            m.stepAccum -= 0.52;
            m.stepSide = m.stepSide === 1 ? -1 : 1;
            const sinF = Math.sin(agent.facing);
            const cosF = Math.cos(agent.facing);
            const fx = agent.x + cosF * 0.16 * m.stepSide - sinF * 0.12;
            const fz = agent.z - sinF * 0.16 * m.stepSide - cosF * 0.12;
            if (isSnowGroundForFootprints(fx, fz)) {
              const fy = getTerrainHeight(fx, fz);
              const hFwd = getTerrainHeight(fx + sinF * 0.35, fz + cosF * 0.35);
              const hBack = getTerrainHeight(fx - sinF * 0.35, fz - cosF * 0.35);
              const hRight = getTerrainHeight(fx + cosF * 0.35, fz - sinF * 0.35);
              const hLeft = getTerrainHeight(fx - cosF * 0.35, fz + sinF * 0.35);
              const slopePitch = -Math.atan2(hFwd - hBack, 0.7);
              const slopeRoll = Math.atan2(hRight - hLeft, 0.7);
              onFootstep(fx, fy, fz, agent.facing, slopePitch, slopeRoll);
            }
          }
        }
      } else if (m.animalRig) {
        if (m.actionTimer > 0) {
          m.actionTimer = Math.max(0, m.actionTimer - dt);
          if (m.actionTimer <= 0) {
            m.animalAction = 'idle';
          }
        }
        if (m.actionTimer <= 0) {
          if (canSpeciesFly(m.animalSpecies)) {
            m.animalAction = m.curFlightY > 0.4 || agent.isMoving ? 'fly' : 'idle';
          } else if (canSpeciesSwim(m.animalSpecies)) {
            const inRiver = isInWater(agent.x, agent.z);
            m.animalAction = inRiver && agent.isMoving ? 'swim' : agent.isMoving ? 'walk' : 'idle';
          } else if (agent.isMoving) {
            m.animalAction = agent.manualOrder?.type === 'move' || moveSpeed > 3.1 ? 'run' : 'walk';
          } else {
            m.animalAction = 'idle';
          }
        }

        if (m.animalAction === 'idle') {
          m.idleCycleTimer += dt;
          if (m.idleCycleTimer >= 3.5) {
            m.idleCycleTimer = 0;
            m.idleVariant = ((m.idleVariant + 1) % 3) as 0 | 1 | 2;
          }
        }

        updateAnimalRigAnimation(m.animalRig, {
          action: m.animalAction,
          idleVariant: m.idleVariant,
          actionTimer: m.actionTimer,
          actionDuration: m.actionDuration,
          elapsed,
          dt,
          moveSpeed,
          flightAltitude: m.curFlightY,
          bankAngle: m.bankAngle,
        });
      }

      const groundY =
        m.activeForm === 'animal' && canSpeciesSwim(m.animalSpecies) && isInWater(agent.x, agent.z)
          ? computeWaterWaveHeight(agent.x, agent.z, elapsed, windSpeedMps) + 0.08
          : Math.max(WATER_LEVEL, sampleGroundY(agent.x, agent.z)) + m.curFlightY;

      m.group.position.set(agent.x, groundY, agent.z);
      m.rig.pivot.rotation.y = agent.facing;
      if (m.animalRig) {
        m.animalRig.root.rotation.y = agent.facing;
      }

      if (m.activeForm === 'human') {
        const animRate = agent.isMoving ? Math.max(0.55, agent.lastSpeedMult * stanceSpeedFactor) : 1.0;
        m.rig.mixer.update(dt * animRate);
      }

      // Ring color communicates live burn hazard, AI state & cold/warmth telemetry
      const ringMat = m.warmthRing.material as THREE.MeshBasicMaterial;
      const warmthBonus = computeTorchWarmthBonus(agent.x, agent.z, torches);
      if (m.burnFlashTimer > 0) {
        ringMat.color.setHex(0xff3b1f);
      } else if (m.activeForm === 'animal' && m.animalSpecies) {
        ringMat.color.setHex(getSpeciesVfxPalette(m.animalSpecies).primaryHex);
      } else if (agent.aiState === 'evade-slam') {
        ringMat.color.setHex(0xf43f5e);
      } else if (agent.aiState === 'take-cover') {
        ringMat.color.setHex(0x38bdf8);
      } else if (agent.aiState === 'engage') {
        ringMat.color.setHex(0xf97316);
      } else if (agent.aiState === 'seek-warmth' || warmthBonus > 3.5) {
        ringMat.color.setHex(0xf59e0b);
      } else if (agent.lastSpeedMult < 0.68) {
        ringMat.color.setHex(0x60a5fa);
      } else {
        ringMat.color.setHex(getCharacterSpec(m.id).accentHex);
      }
    }

    return { avgUnitSpeedMult };
  };

  const getCampaignStatusSummary = (): AnomalyBurnTickResult => {
    const mainBase = buildings.find((b) => b.isMainBase);
    const outposts = OUTPOST_SITES.map((site) => {
      const b = buildings.find((item) => item.siteId === site.id && (site.id === 'main-base' ? item.isMainBase : item.id === site.id));
      return {
        id: site.id,
        label: site.label,
        hp: b ? Math.round(b.hp) : site.maxHp,
        maxHp: site.maxHp,
        destroyed: b ? b.destroyed : false,
        isMainBase: site.id === 'main-base',
      };
    });

    const totalHeroCount = Math.max(6, squadUnits.size);
    let aliveHeroCount = 0;
    let anyHeroBurning = false;
    if (squadUnits.size === 0) {
      aliveHeroCount = 6;
    } else {
      for (const m of squadUnits.values()) {
        if (!m.dead) aliveHeroCount += 1;
        if (m.burnFlashTimer > 0 && !m.dead) anyHeroBurning = true;
      }
    }

    const destroyedTrees = trees.filter((t) => t.destroyed).length;
    const destroyedRocks = rocks.filter((r) => r.destroyed).length;
    const destroyedCovers = coverStatesSnapshot.filter((c) => c.status === 'destroyed').length;
    const destroyedBuildings = buildings.filter((b) => b.destroyed).length;
    const destroyedVehicles = vehicleFleet.vehicles.filter((v) => v.destroyed).length;

    let gameOverReason: AnomalyBurnTickResult['gameOverReason'] = null;
    if (mainBase?.destroyed) {
      gameOverReason = 'main-base-destroyed';
    } else if (squadUnits.size > 0 && aliveHeroCount === 0) {
      gameOverReason = 'all-heroes-dead';
    }

    return {
      mainBaseHp: mainBase ? Math.round(mainBase.hp) : 2500,
      mainBaseMaxHp: mainBase ? mainBase.maxHp : 2500,
      outposts,
      aliveHeroCount,
      totalHeroCount,
      destroyedCounts: {
        trees: destroyedTrees,
        rocks: destroyedRocks,
        covers: destroyedCovers,
        buildings: destroyedBuildings,
        vehicles: destroyedVehicles,
      },
      anyHeroBurning,
      gameOverReason,
    };
  };

  const applyAnomalyBurnTick = (
    dt: number,
    anomaly: ActiveAnomalySnapshot | null,
    onCoverStateChanged?: (cover: DestructibleCoverState) => void,
  ): AnomalyBurnTickResult => {
    if (anomaly && dt > 0) {
      const r = anomaly.fireRadius;

      // 1. Burn & permanently destroy trees inside anomaly Torch Fire radius
      for (const tr of trees) {
        if (tr.destroyed) continue;
        if (Math.hypot(tr.x - anomaly.x, tr.z - anomaly.z) <= r) {
          tr.burnFlashTimer = 0.45;
          tr.hp = Math.max(0, tr.hp - 55 * dt);
          if (tr.hp <= 0) {
            tr.destroyed = true;
            tr.upperBoughs.visible = false;
            tr.group.scale.set(0.85, 0.36, 0.85);
            tr.flameGroup.visible = false;
          }
        }
      }

      // 2. Burn & shatter rocks/stones into permanent rubble
      for (const rk of rocks) {
        if (rk.destroyed) continue;
        if (Math.hypot(rk.x - anomaly.x, rk.z - anomaly.z) <= r + 1.0) {
          rk.burnFlashTimer = 0.45;
          rk.hp = Math.max(0, rk.hp - 48 * dt);
          if (rk.hp <= 0) {
            rk.destroyed = true;
            rk.mesh.visible = false;
            rk.rubbleMesh.visible = true;
            rk.flameGroup.visible = false;
          }
        }
      }

      // 3. Burn destructible cover walls/barricades permanently
      for (let i = 0; i < coverStatesSnapshot.length; i++) {
        const cov = coverStatesSnapshot[i];
        if (cov.status === 'destroyed') continue;
        if (Math.hypot(cov.x - anomaly.x, cov.z - anomaly.z) <= r + 0.8) {
          const { next } = applyCoverDamage(cov, 42 * dt);
          if (next.hp !== cov.hp || next.status !== cov.status) {
            syncCoverVisual(next);
            onCoverStateChanged?.(next);
          }
        }
      }

      // 4. Burn buildings (Main Base Citadel, cottages, and 3 Outer Outposts)
      for (const bld of buildings) {
        if (bld.destroyed) continue;
        if (Math.hypot(bld.x - anomaly.x, bld.z - anomaly.z) <= r + (bld.isMainBase ? 4.2 : 2.5)) {
          bld.burnFlashTimer = 0.45;
          bld.hp = Math.max(0, bld.hp - 65 * dt);
          if (bld.hp <= 0) {
            bld.destroyed = true;
            bld.intactGroup.visible = false;
            bld.rubbleGroup.visible = true;
          }
        }
      }

      // 5. Burn land vehicles (reducing HP; wrecks permanently at 0 HP & ejects crew)
      for (const veh of vehicleFleet.vehicles) {
        if (veh.destroyed) continue;
        if (Math.hypot(veh.x - anomaly.x, veh.z - anomaly.z) <= r + 1.5) {
          const dmgRes = veh.applyDamage(34 * dt);
          if (dmgRes.destroyedNow && dmgRes.ejectedIds.length > 0) {
            dmgRes.ejectedIds.forEach((charId, idx) => {
              const m = squadUnits.get(charId as CharacterId);
              if (!m) return;
              const exitPt = resolveDisembarkPosition(
                veh.x,
                veh.z,
                idx,
                false,
                isInWater,
                getRiverCenterX,
                getWaterHalfWidth,
              );
              m.boardedTransportId = null;
              m.seatRole = null;
              m.group.visible = !m.dead;
              m.aiAgent.x = exitPt.x;
              m.aiAgent.z = exitPt.z;
              m.aiAgent.manualOrder = { type: 'hold', x: exitPt.x, z: exitPt.z };
              m.group.position.set(exitPt.x, sampleGroundY(exitPt.x, exitPt.z), exitPt.z);
            });
          }
        }
      }

      // 6. Burn exposed grounded heroes inside fire radius
      for (const m of squadUnits.values()) {
        if (m.dead || m.boardedTransportId) continue;
        if (Math.hypot(m.aiAgent.x - anomaly.x, m.aiAgent.z - anomaly.z) <= r) {
          m.burnFlashTimer = 0.45;
          m.hp = Math.max(0, m.hp - 52 * dt);
          if (m.hp <= 0) {
            m.dead = true;
            m.group.visible = false;
            m.selectionRing.visible = false;
            if (selectedUnitIds.includes(m.id)) {
              setSelectedUnitIds(selectedUnitIds.filter((id) => id !== m.id));
            }
          }
        }
      }
    }

    return getCampaignStatusSummary();
  };

  const getCampaignWorldSnapshot = (): CampaignWorldSnapshot => {
    const mainBase = buildings.find((b) => b.isMainBase);
    const outposts: CampaignWorldSnapshot['outposts'] = {};
    for (const bld of buildings) {
      outposts[bld.id] = {
        hp: Math.round(bld.hp),
        maxHp: bld.maxHp,
        destroyed: bld.destroyed,
      };
    }

    const heroes: CampaignWorldSnapshot['heroes'] = {};
    for (const m of squadUnits.values()) {
      heroes[m.id] = {
        hp: Math.round(m.hp),
        maxHp: m.maxHp,
        dead: m.dead,
        x: m.aiAgent.x,
        z: m.aiAgent.z,
      };
    }

    const vehicles: CampaignWorldSnapshot['vehicles'] = {};
    for (const v of vehicleFleet.vehicles) {
      vehicles[v.id] = {
        x: Number(v.x.toFixed(2)),
        z: Number(v.z.toFixed(2)),
        facing: Number(v.facing.toFixed(3)),
        hp: Math.round(v.hp),
        destroyed: v.destroyed,
      };
    }

    return {
      mainBaseHp: mainBase ? Math.round(mainBase.hp) : 2500,
      outposts,
      destroyedTreeIds: trees.filter((t) => t.destroyed).map((t) => t.id),
      destroyedRockIds: rocks.filter((r) => r.destroyed).map((r) => r.id),
      destroyedCoverIds: coverStatesSnapshot.filter((c) => c.status === 'destroyed').map((c) => c.id),
      covers: coverStatesSnapshot.map((c) => ({
        id: c.id,
        hp: Math.round(c.hp),
        maxHp: c.maxHp,
        status: c.status,
      })),
      heroes,
      vehicles,
    };
  };

  const restoreCampaignWorldSnapshot = (snap: CampaignWorldSnapshot): void => {
    const deadTrees = new Set(snap.destroyedTreeIds ?? []);
    for (const tr of trees) {
      const isDest = deadTrees.has(tr.id);
      tr.destroyed = isDest;
      tr.hp = isDest ? 0 : tr.maxHp;
      tr.upperBoughs.visible = !isDest;
      tr.group.scale.set(isDest ? 0.85 : 1, isDest ? 0.36 : 1, isDest ? 0.85 : 1);
      tr.flameGroup.visible = false;
    }

    const deadRocks = new Set(snap.destroyedRockIds ?? []);
    for (const rk of rocks) {
      const isDest = deadRocks.has(rk.id);
      rk.destroyed = isDest;
      rk.hp = isDest ? 0 : rk.maxHp;
      rk.mesh.visible = !isDest;
      rk.rubbleMesh.visible = isDest;
      rk.flameGroup.visible = false;
    }

    for (const savedCov of snap.covers ?? []) {
      const existing = coverStatesSnapshot.find((c) => c.id === savedCov.id);
      if (existing) {
        syncCoverVisual({
          ...existing,
          hp: savedCov.hp,
          status: savedCov.status,
        });
      }
    }

    for (const bld of buildings) {
      const st = snap.outposts?.[bld.id];
      if (st) {
        bld.hp = st.hp;
        bld.destroyed = st.destroyed;
        bld.intactGroup.visible = !st.destroyed;
        bld.rubbleGroup.visible = st.destroyed;
      } else if (bld.isMainBase && typeof snap.mainBaseHp === 'number') {
        bld.hp = snap.mainBaseHp;
        bld.destroyed = snap.mainBaseHp <= 0;
        bld.intactGroup.visible = !bld.destroyed;
        bld.rubbleGroup.visible = bld.destroyed;
      }
    }

    for (const v of vehicleFleet.vehicles) {
      const vs = snap.vehicles?.[v.id];
      if (vs) {
        v.restoreState(vs);
      }
    }

    for (const m of squadUnits.values()) {
      const hs = snap.heroes?.[m.id];
      if (hs) {
        m.hp = hs.hp;
        m.dead = hs.dead;
        m.aiAgent.x = hs.x;
        m.aiAgent.z = hs.z;
        m.group.position.set(hs.x, Math.max(WATER_LEVEL, sampleGroundY(hs.x, hs.z)), hs.z);
        m.group.visible = !m.dead && !m.boardedTransportId;
      }
    }
  };

  const resetCampaignWorld = (freshCovers: DestructibleCoverState[]): void => {
    for (const tr of trees) {
      tr.destroyed = false;
      tr.hp = tr.maxHp;
      tr.burnFlashTimer = 0;
      tr.upperBoughs.visible = true;
      tr.group.scale.set(1, 1, 1);
      tr.flameGroup.visible = false;
    }

    for (const rk of rocks) {
      rk.destroyed = false;
      rk.hp = rk.maxHp;
      rk.burnFlashTimer = 0;
      rk.mesh.visible = true;
      rk.rubbleMesh.visible = false;
      rk.flameGroup.visible = false;
    }

    for (const cov of freshCovers) {
      syncCoverVisual(cov);
    }

    for (const bld of buildings) {
      bld.hp = bld.maxHp;
      bld.destroyed = false;
      bld.burnFlashTimer = 0;
      bld.intactGroup.visible = true;
      bld.rubbleGroup.visible = false;
      bld.flameGroup.visible = false;
    }

    vehicleFleet.resetAllVehicles();
    skiffSeatController.clearPassengers();
    ship.seatController.clearPassengers();
    galleon.seatController.clearPassengers();

    for (const m of squadUnits.values()) {
      const spec = getCharacterSpec(m.id);
      const [sx, sz] = spec.waypoints[0];
      m.hp = m.maxHp;
      m.dead = false;
      m.burnFlashTimer = 0;
      m.boardedTransportId = null;
      m.seatRole = null;
      revertMemberToHumanImmediate(m, false);
      m.aiAgent.x = sx;
      m.aiAgent.z = sz;
      m.aiAgent.waypointIdx = 1 % spec.waypoints.length;
      m.aiAgent.manualOrder = null;
      m.group.position.set(sx, sampleGroundY(sx, sz), sz);
      m.group.visible = true;
    }
    setSelectedUnitIds([]);
  };

  const dispose = () => {
    gradientMap.dispose();
    vehicleFleet.dispose();
    shapeshiftVfx.dispose();
    for (const member of squadUnits.values()) {
      member.rig.mixer.stopAllAction();
    }
    squadUnits.clear();
    loadedPacks.clear();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  };

  return {
    root,
    terrainMesh,
    terrainMat,
    waterMat,
    torches,
    trees,
    rocks,
    buildings,
    covers,
    coverHitProxies,
    squadUnits,
    buoyantProps,
    flagMesh,
    ship,
    galleon,
    lighthouse,
    vehicleFleet,
    mountLoadedCharacter,
    registerAnimationPack,
    setSquadStance,
    getSquadMemberPose,
    registerSelectableUnit,
    unregisterSelectableUnit,
    getSelectedUnitIds,
    getSelectedUnitSummaries,
    setSelectedUnitIds,
    selectAllByKind,
    clickSelectUnitAtPoint,
    selectUnitsByMarquee,
    issueRtsOrderAtRay,
    commandSelectedUnits,
    toggleTransformSelected,
    triggerAnimalAction,
    toggleBoardExitSelected,
    focusUnitById,
    getTacticalTelemetry,
    applyAnomalyBurnTick,
    getCampaignStatusSummary,
    getCampaignWorldSnapshot,
    restoreCampaignWorldSnapshot,
    resetCampaignWorld,
    update,
    syncCoverVisual,
    setTorchesLit,
    dispose,
  };
}
