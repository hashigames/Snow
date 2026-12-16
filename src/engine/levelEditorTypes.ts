export type LevelEditorCategory =
  | 'vehicles'
  | 'boats'
  | 'tanks'
  | 'humans'
  | 'buildings'
  | 'props'
  | 'spawn-flags';

export type EditorGizmoMode = 'translate' | 'rotate' | 'scale';

export type ShaderPresetId =
  | 'default'
  | 'frost-rim'
  | 'bio-pulse'
  | 'thermal-core'
  | 'stealth-cloak';

export type ParticlePresetId =
  | 'none'
  | 'real-fire'
  | 'cryo-mist'
  | 'diesel-smoke'
  | 'electric-arc'
  | 'spores'
  | 'healing-aura';

export type SpawnFlagTargetKind = 'human' | 'vehicle' | 'tank' | 'boat' | 'enemy';

export type BuilderSpawnKind =
  | 'tank'
  | 'boat'
  | 'vehicle'
  | 'human'
  | 'pet-wolf'
  | 'pet-crow'
  | 'pet-dolphin';

export type HumanInteractionKind =
  | 'push-button'
  | 'pickup-food'
  | 'pickup-secret'
  | 'pickup-ammo';

export type VehicleGateKind = 'sliding-gate' | 'retracting-grid' | 'bridge-barrier';

export interface EntityFxConfig {
  shaderPreset: ShaderPresetId;
  snowAmount: number; // 0..1
  emissiveIntensity: number; // 0..2.5
  accentColor: string; // #rrggbb
  metallicBoost: number; // 0..1
  roughnessShift: number; // -0.4..0.4
  particlePreset: ParticlePresetId;
  particleRate: number; // 0.2..2.5
  particleSize: number; // 0.3..2.2
  particleColor: string; // #rrggbb
}

export interface DestructibleBehaviorConfig {
  enabled: boolean;
  maxHp: number;
  hp: number;
  explosionDamage: number;
  shatterDebris: boolean;
}

export interface FireableBehaviorConfig {
  enabled: boolean;
  triggerOn: 'collision' | 'destruction' | 'both';
  burnDurationSec: number;
  flameRadius: number;
}

export interface BuilderBehaviorConfig {
  enabled: boolean;
  spawnKind: BuilderSpawnKind;
  intervalSec: number;
  autoProduce: boolean;
  rallyOffset: number;
}

export interface ProtectorBehaviorConfig {
  enabled: boolean;
  defenseRadius: number;
  damageReductionPct: number;
}

export interface HumanInteractionConfig {
  enabled: boolean;
  actionKind: HumanInteractionKind;
  rewardAmount: number;
  targetEntityId?: string;
  triggered: boolean;
}

export interface VehicleInteractionConfig {
  enabled: boolean;
  gateKind: VehicleGateKind;
  allowedKinds: Array<'vehicle' | 'tank' | 'boat'>;
  openDistance: number;
  isOpen: boolean;
}

export interface InteractiveBehaviorConfig {
  destructible: DestructibleBehaviorConfig;
  fireable: FireableBehaviorConfig;
  builder: BuilderBehaviorConfig;
  protector: ProtectorBehaviorConfig;
  interactionHuman: HumanInteractionConfig;
  interactionVehicle: VehicleInteractionConfig;
}

export interface LevelEntityRecord {
  id: string;
  templateId: string;
  category: LevelEditorCategory;
  label: string;
  position: [number, number, number];
  rotationY: number;
  scale: number;
  r2ModelUrl: string;
  spawnFlagKind?: SpawnFlagTargetKind;
  fx: EntityFxConfig;
  interactive: InteractiveBehaviorConfig;
}

export interface LevelDesignDocument {
  id: string;
  name: string;
  version: number;
  updatedAt: string;
  entities: LevelEntityRecord[];
}

export interface LevelEntityTemplate {
  templateId: string;
  category: LevelEditorCategory;
  label: string;
  subtitle: string;
  waterOnly?: boolean;
  defaultScale: number;
  spawnFlagKind?: SpawnFlagTargetKind;
  defaultFx: EntityFxConfig;
  defaultInteractive: InteractiveBehaviorConfig;
}

export interface EditorEntityRuntimeStatus {
  id: string;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  burning: boolean;
  gateOpen: boolean;
  humanTriggered: boolean;
  buildProgressSec: number;
  r2Status: 'procedural' | 'loading' | 'loaded' | 'error';
  r2Error?: string;
}

export interface EditorTelemetryReport {
  entityCount: number;
  spawnFlagCount: number;
  statuses: Record<string, EditorEntityRuntimeStatus>;
  spawnedRuntimeCount: number;
  activeFiresCount: number;
  recentEventText: string | null;
  scrapBonusDelta: number;
  coreBonusDelta: number;
}

export function createDefaultEntityFx(overrides?: Partial<EntityFxConfig>): EntityFxConfig {
  return {
    shaderPreset: 'default',
    snowAmount: 0.45,
    emissiveIntensity: 0.25,
    accentColor: '#38bdf8',
    metallicBoost: 0.0,
    roughnessShift: 0.0,
    particlePreset: 'none',
    particleRate: 1.0,
    particleSize: 1.0,
    particleColor: '#f97316',
    ...overrides,
  };
}

export function createDefaultInteractiveConfig(
  overrides?: Partial<{
    destructible: Partial<DestructibleBehaviorConfig>;
    fireable: Partial<FireableBehaviorConfig>;
    builder: Partial<BuilderBehaviorConfig>;
    protector: Partial<ProtectorBehaviorConfig>;
    interactionHuman: Partial<HumanInteractionConfig>;
    interactionVehicle: Partial<VehicleInteractionConfig>;
  }>,
): InteractiveBehaviorConfig {
  return {
    destructible: {
      enabled: false,
      maxHp: 240,
      hp: 240,
      explosionDamage: 60,
      shatterDebris: true,
      ...overrides?.destructible,
    },
    fireable: {
      enabled: false,
      triggerOn: 'both',
      burnDurationSec: 18,
      flameRadius: 5.5,
      ...overrides?.fireable,
    },
    builder: {
      enabled: false,
      spawnKind: 'tank',
      intervalSec: 12,
      autoProduce: true,
      rallyOffset: 5.5,
      ...overrides?.builder,
    },
    protector: {
      enabled: false,
      defenseRadius: 10,
      damageReductionPct: 45,
      ...overrides?.protector,
    },
    interactionHuman: {
      enabled: false,
      actionKind: 'pickup-ammo',
      rewardAmount: 30,
      targetEntityId: '',
      triggered: false,
      ...overrides?.interactionHuman,
    },
    interactionVehicle: {
      enabled: false,
      gateKind: 'sliding-gate',
      allowedKinds: ['vehicle', 'tank', 'boat'],
      openDistance: 9.5,
      isOpen: false,
      ...overrides?.interactionVehicle,
    },
  };
}

export const LEVEL_EDITOR_CATEGORIES: ReadonlyArray<{
  id: LevelEditorCategory;
  label: string;
}> = [
  { id: 'vehicles', label: 'Vehicles' },
  { id: 'boats', label: 'Boats' },
  { id: 'tanks', label: 'Tanks' },
  { id: 'humans', label: 'Humans' },
  { id: 'buildings', label: 'Buildings' },
  { id: 'props', label: 'Props' },
  { id: 'spawn-flags', label: 'Spawn Flags' },
];

export const LEVEL_ENTITY_CATALOG: ReadonlyArray<LevelEntityTemplate> = [
  // VEHICLES
  {
    templateId: 'veh-ravager',
    category: 'vehicles',
    label: 'Ravager 8x8',
    subtitle: 'Armored Recon Truck',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#ef4444' }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 320, hp: 320 },
      fireable: { enabled: true, triggerOn: 'destruction', burnDurationSec: 16, flameRadius: 5 },
    }),
  },
  {
    templateId: 'veh-nomad',
    category: 'vehicles',
    label: 'Nomad #418 Buggy',
    subtitle: 'Fast Assault Buggy',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#f59e0b' }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 210, hp: 210 },
      fireable: { enabled: true, triggerOn: 'collision', burnDurationSec: 12, flameRadius: 4.5 },
    }),
  },
  {
    templateId: 'veh-ironclad',
    category: 'vehicles',
    label: 'Ironclad Behemoth',
    subtitle: 'Heavy Polar War Rig',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#38bdf8', particlePreset: 'diesel-smoke', particleColor: '#64748b' }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 480, hp: 480 },
      protector: { enabled: true, defenseRadius: 8, damageReductionPct: 30 },
    }),
  },
  {
    templateId: 'veh-sentinel-apc',
    category: 'vehicles',
    label: 'Sentinel APC',
    subtitle: 'Tracked Troop Carrier',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#38bdf8' }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 360, hp: 360 },
    }),
  },
  {
    templateId: 'veh-excavator',
    category: 'vehicles',
    label: 'Excavator PC-602',
    subtitle: 'Arctic Tracked Dig Rig',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#f59e0b' }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 280, hp: 280 },
    }),
  },
  {
    templateId: 'veh-frog-buggy',
    category: 'vehicles',
    label: 'The FROG #1 Buggy',
    subtitle: '2-Seat Dune Interceptor',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#ec4899' }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 260, hp: 260 },
      fireable: { enabled: true, triggerOn: 'destruction', burnDurationSec: 14, flameRadius: 4.5 },
    }),
  },
  {
    templateId: 'veh-solaris-interceptor',
    category: 'vehicles',
    label: 'Solaris Interceptor',
    subtitle: '2-Seat Cyber Coupe',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#f59e0b' }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 290, hp: 290 },
      fireable: { enabled: true, triggerOn: 'destruction', burnDurationSec: 15, flameRadius: 4.8 },
    }),
  },
  {
    templateId: 'veh-expedition-4x4',
    category: 'vehicles',
    label: 'Expedition 4x4 Rig',
    subtitle: '5-Seat Tactical Van (Flagged)',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#f59e0b', particlePreset: 'diesel-smoke', particleColor: '#64748b' }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 560, hp: 560 },
      protector: { enabled: true, defenseRadius: 9, damageReductionPct: 35 },
      fireable: { enabled: true, triggerOn: 'destruction', burnDurationSec: 18, flameRadius: 5.5 },
    }),
  },
  {
    templateId: 'veh-valkyrie-bike',
    category: 'vehicles',
    label: 'Valkyrie Superbike',
    subtitle: '2-Seat Cyber Moto',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#c084fc' }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 210, hp: 210 },
      fireable: { enabled: true, triggerOn: 'collision', burnDurationSec: 12, flameRadius: 4.0 },
    }),
  },

  // BOATS
  {
    templateId: 'boat-ice-cutter',
    category: 'boats',
    label: 'Patrol Ice Cutter',
    subtitle: 'Armed River Gunboat',
    waterOnly: true,
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#38bdf8', snowAmount: 0.25 }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 340, hp: 340 },
    }),
  },
  {
    templateId: 'boat-zodiac',
    category: 'boats',
    label: 'Zodiac Assault Skiff',
    subtitle: 'Fast Amphibious Craft',
    waterOnly: true,
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#14b8a6', snowAmount: 0.15 }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 180, hp: 180 },
    }),
  },
  {
    templateId: 'boat-galleon',
    category: 'boats',
    label: 'Frosthold Escort Frigate',
    subtitle: 'Armored Wolf-Banner Ship',
    waterOnly: true,
    defaultScale: 0.85,
    defaultFx: createDefaultEntityFx({ accentColor: '#f59e0b', snowAmount: 0.3 }),
    defaultInteractive: createDefaultInteractiveConfig({
      protector: { enabled: true, defenseRadius: 12, damageReductionPct: 35 },
    }),
  },

  // TANKS
  {
    templateId: 'tank-frostfang',
    category: 'tanks',
    label: 'Frostfang Heavy Tank',
    subtitle: 'Tracked Main Battle Tank',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({
      shaderPreset: 'frost-rim',
      accentColor: '#38bdf8',
      particlePreset: 'diesel-smoke',
      particleColor: '#475569',
    }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 560, hp: 560, explosionDamage: 95 },
      fireable: { enabled: true, triggerOn: 'destruction', burnDurationSec: 20, flameRadius: 6.5 },
      protector: { enabled: true, defenseRadius: 7.5, damageReductionPct: 35 },
    }),
  },
  {
    templateId: 'tank-aegis',
    category: 'tanks',
    label: 'Aegis Siege Tank',
    subtitle: 'Snowplow Mortar Tank',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({
      shaderPreset: 'thermal-core',
      accentColor: '#f97316',
      particlePreset: 'cryo-mist',
      particleColor: '#7dd3fc',
    }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 640, hp: 640, explosionDamage: 110 },
      fireable: { enabled: true, triggerOn: 'both', burnDurationSec: 18, flameRadius: 6 },
    }),
  },
  {
    templateId: 'tank-aegis-6x6',
    category: 'tanks',
    label: 'Aegis 6x6 Heavy Tank',
    subtitle: '5-Seat Articulated MBT (Flagged)',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({
      shaderPreset: 'frost-rim',
      accentColor: '#ef4444',
      particlePreset: 'diesel-smoke',
      particleColor: '#64748b',
    }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 780, hp: 780, explosionDamage: 130 },
      fireable: { enabled: true, triggerOn: 'destruction', burnDurationSec: 22, flameRadius: 7.0 },
      protector: { enabled: true, defenseRadius: 9, damageReductionPct: 40 },
    }),
  },

  // HUMANS & COMPANIONS
  {
    templateId: 'human-rifleman',
    category: 'humans',
    label: 'Frosthold Rifleman',
    subtitle: 'Arctic Patrol Operative',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#22c55e' }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 180, hp: 180 },
    }),
  },
  {
    templateId: 'human-engineer',
    category: 'humans',
    label: 'Combat Engineer',
    subtitle: 'Demolitions & Repair Specialist',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#f43f5e' }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 190, hp: 190 },
    }),
  },
  {
    templateId: 'human-medic',
    category: 'humans',
    label: 'Cryo Field Medic',
    subtitle: 'Squad Support Operative',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({
      accentColor: '#10b981',
      particlePreset: 'healing-aura',
      particleColor: '#34d399',
    }),
    defaultInteractive: createDefaultInteractiveConfig({
      protector: { enabled: true, defenseRadius: 8, damageReductionPct: 30 },
    }),
  },

  // BUILDINGS
  {
    templateId: 'bldg-tank-foundry',
    category: 'buildings',
    label: 'Tank Foundry',
    subtitle: 'Builder: Trains Heavy Tanks',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({
      shaderPreset: 'thermal-core',
      accentColor: '#f59e0b',
      particlePreset: 'diesel-smoke',
      particleColor: '#94a3b8',
    }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 750, hp: 750 },
      fireable: { enabled: true, triggerOn: 'destruction', burnDurationSec: 24, flameRadius: 7 },
      builder: { enabled: true, spawnKind: 'tank', intervalSec: 14, autoProduce: true, rallyOffset: 6.5 },
    }),
  },
  {
    templateId: 'bldg-naval-drydock',
    category: 'buildings',
    label: 'Naval Drydock',
    subtitle: 'Builder: Launches Patrol Boats',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#38bdf8' }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 680, hp: 680 },
      builder: { enabled: true, spawnKind: 'boat', intervalSec: 16, autoProduce: true, rallyOffset: 8.5 },
    }),
  },
  {
    templateId: 'bldg-pet-kennel',
    category: 'buildings',
    label: 'Wolf & Pet Kennel',
    subtitle: 'Builder: Spawns Companion Wolves/Crows',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({
      shaderPreset: 'frost-rim',
      accentColor: '#a855f7',
      particlePreset: 'cryo-mist',
      particleColor: '#c084fc',
    }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 460, hp: 460 },
      builder: { enabled: true, spawnKind: 'pet-wolf', intervalSec: 10, autoProduce: true, rallyOffset: 5 },
    }),
  },
  {
    templateId: 'bldg-watchtower',
    category: 'buildings',
    label: 'Siren Watchtower',
    subtitle: 'Illuminated Protector Outpost',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({
      shaderPreset: 'thermal-core',
      accentColor: '#f97316',
      particlePreset: 'electric-arc',
      particleColor: '#fbbf24',
    }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 540, hp: 540 },
      protector: { enabled: true, defenseRadius: 15, damageReductionPct: 50 },
    }),
  },
  {
    templateId: 'bldg-gatehouse',
    category: 'buildings',
    label: 'Steel Vehicle Gatehouse',
    subtitle: 'Automated Gate for Vehicles & Tanks',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#38bdf8' }),
    defaultInteractive: createDefaultInteractiveConfig({
      protector: { enabled: true, defenseRadius: 6, damageReductionPct: 40 },
      interactionVehicle: {
        enabled: true,
        gateKind: 'sliding-gate',
        allowedKinds: ['vehicle', 'tank', 'boat'],
        openDistance: 10,
        isOpen: false,
      },
    }),
  },

  // PROPS (Vegetation, Rocks, Grids, Pickups, Buttons, Explosive Barrels)
  {
    templateId: 'prop-pine-tree',
    category: 'props',
    label: 'Alpine Pine Tree',
    subtitle: 'Snow-Laden Vegetation',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ snowAmount: 0.72, accentColor: '#22c55e' }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 140, hp: 140 },
      fireable: { enabled: true, triggerOn: 'both', burnDurationSec: 15, flameRadius: 4.5 },
    }),
  },
  {
    templateId: 'prop-boulder',
    category: 'props',
    label: 'Glacial Rock Outcrop',
    subtitle: 'Destructible Hard Cover',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ snowAmount: 0.6, accentColor: '#94a3b8' }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 320, hp: 320 },
      protector: { enabled: true, defenseRadius: 6.5, damageReductionPct: 55 },
    }),
  },
  {
    templateId: 'prop-security-grid',
    category: 'props',
    label: 'Retractable Security Grid',
    subtitle: 'Vehicle/Tank Gate & Protector Grid',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({
      shaderPreset: 'frost-rim',
      accentColor: '#06b6d4',
      emissiveIntensity: 0.9,
    }),
    defaultInteractive: createDefaultInteractiveConfig({
      protector: { enabled: true, defenseRadius: 5.5, damageReductionPct: 45 },
      interactionVehicle: {
        enabled: true,
        gateKind: 'retracting-grid',
        allowedKinds: ['vehicle', 'tank'],
        openDistance: 9.0,
        isOpen: false,
      },
    }),
  },
  {
    templateId: 'prop-fuel-barrel',
    category: 'props',
    label: 'Explosive Fuel Barrel',
    subtitle: 'Fireable Collision Hazard',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({
      shaderPreset: 'thermal-core',
      accentColor: '#ef4444',
      particlePreset: 'real-fire',
      particleColor: '#f97316',
      particleRate: 0.6,
    }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 80, hp: 80, explosionDamage: 120 },
      fireable: { enabled: true, triggerOn: 'both', burnDurationSec: 22, flameRadius: 6.5 },
    }),
  },
  {
    templateId: 'prop-ration-crate',
    category: 'props',
    label: 'Thermal Ration Crate',
    subtitle: 'Human Interaction: Pick Up Food',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#10b981' }),
    defaultInteractive: createDefaultInteractiveConfig({
      interactionHuman: { enabled: true, actionKind: 'pickup-food', rewardAmount: 20, triggered: false },
    }),
  },
  {
    templateId: 'prop-ammo-cache',
    category: 'props',
    label: 'Heavy Ammo Cache',
    subtitle: 'Human Interaction: Pick Up Ammo & Scrap',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({ accentColor: '#f59e0b' }),
    defaultInteractive: createDefaultInteractiveConfig({
      destructible: { enabled: true, maxHp: 120, hp: 120 },
      interactionHuman: { enabled: true, actionKind: 'pickup-ammo', rewardAmount: 45, triggered: false },
    }),
  },
  {
    templateId: 'prop-secret-relic',
    category: 'props',
    label: 'Secret Relic Terminal',
    subtitle: 'Human Interaction: Claim Mutagen Core',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({
      shaderPreset: 'bio-pulse',
      accentColor: '#a855f7',
      emissiveIntensity: 1.1,
      particlePreset: 'spores',
      particleColor: '#c084fc',
    }),
    defaultInteractive: createDefaultInteractiveConfig({
      interactionHuman: { enabled: true, actionKind: 'pickup-secret', rewardAmount: 1, triggered: false },
    }),
  },
  {
    templateId: 'prop-push-button',
    category: 'props',
    label: 'Control Push Button',
    subtitle: 'Human Interaction: Trigger Gate/Builder',
    defaultScale: 1,
    defaultFx: createDefaultEntityFx({
      shaderPreset: 'frost-rim',
      accentColor: '#38bdf8',
      emissiveIntensity: 0.8,
    }),
    defaultInteractive: createDefaultInteractiveConfig({
      interactionHuman: { enabled: true, actionKind: 'push-button', rewardAmount: 15, triggered: false },
    }),
  },

  // SPAWN AREA FLAGS
  {
    templateId: 'flag-spawn-human',
    category: 'spawn-flags',
    label: 'Human Squad Spawn Flag',
    subtitle: 'Sets Human Operative Deployment Zone',
    defaultScale: 1,
    spawnFlagKind: 'human',
    defaultFx: createDefaultEntityFx({ accentColor: '#10b981', emissiveIntensity: 0.7 }),
    defaultInteractive: createDefaultInteractiveConfig(),
  },
  {
    templateId: 'flag-spawn-vehicle',
    category: 'spawn-flags',
    label: 'Vehicle Motorpool Flag',
    subtitle: 'Sets Truck/APC Spawn Position',
    defaultScale: 1,
    spawnFlagKind: 'vehicle',
    defaultFx: createDefaultEntityFx({ accentColor: '#f59e0b', emissiveIntensity: 0.7 }),
    defaultInteractive: createDefaultInteractiveConfig(),
  },
  {
    templateId: 'flag-spawn-tank',
    category: 'spawn-flags',
    label: 'Tank Battalion Spawn Flag',
    subtitle: 'Sets Heavy Tank Deployment Point',
    defaultScale: 1,
    spawnFlagKind: 'tank',
    defaultFx: createDefaultEntityFx({ accentColor: '#38bdf8', emissiveIntensity: 0.8 }),
    defaultInteractive: createDefaultInteractiveConfig(),
  },
  {
    templateId: 'flag-spawn-boat',
    category: 'spawn-flags',
    label: 'Naval Harbor Spawn Flag',
    subtitle: 'Sets Boat Water Deployment Zone',
    waterOnly: true,
    defaultScale: 1,
    spawnFlagKind: 'boat',
    defaultFx: createDefaultEntityFx({ accentColor: '#0ea5e9', emissiveIntensity: 0.7 }),
    defaultInteractive: createDefaultInteractiveConfig(),
  },
  {
    templateId: 'flag-spawn-anomaly',
    category: 'spawn-flags',
    label: 'Anomaly Horror Spawn Flag',
    subtitle: 'Sets Siren Anomaly Breach Origin',
    defaultScale: 1,
    spawnFlagKind: 'enemy',
    defaultFx: createDefaultEntityFx({
      shaderPreset: 'bio-pulse',
      accentColor: '#ef4444',
      emissiveIntensity: 1.0,
      particlePreset: 'spores',
      particleColor: '#f43f5e',
    }),
    defaultInteractive: createDefaultInteractiveConfig(),
  },
];

export function cloneInteractiveConfig(src: InteractiveBehaviorConfig): InteractiveBehaviorConfig {
  return {
    destructible: { ...src.destructible },
    fireable: { ...src.fireable },
    builder: { ...src.builder },
    protector: { ...src.protector },
    interactionHuman: { ...src.interactionHuman },
    interactionVehicle: {
      ...src.interactionVehicle,
      allowedKinds: [...src.interactionVehicle.allowedKinds],
    },
  };
}

export function createEntityFromTemplate(
  template: LevelEntityTemplate,
  position: [number, number, number],
  id?: string,
): LevelEntityRecord {
  return {
    id: id ?? `${template.templateId}-${Math.random().toString(36).slice(2, 8)}`,
    templateId: template.templateId,
    category: template.category,
    label: template.label,
    position: [
      Number(position[0].toFixed(2)),
      Number(position[1].toFixed(2)),
      Number(position[2].toFixed(2)),
    ],
    rotationY: 0,
    scale: template.defaultScale,
    r2ModelUrl: '',
    spawnFlagKind: template.spawnFlagKind,
    fx: { ...template.defaultFx },
    interactive: cloneInteractiveConfig(template.defaultInteractive),
  };
}
