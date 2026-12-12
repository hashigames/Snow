import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { HorrorArchetypeId, StatusEffectId } from './HeroKits';
import { applySnowAccumulationAndFrostRim } from './HorrorShaders';

export interface EnemyPartBlueprint {
  id: string;
  label: string;
  isCore?: boolean;
  hpRatio: number; // fraction of core HP (or 1.0 for core)
  armor: number; // 0..0.5 damage reduction (bypassed by armorPierce)
  severRemovesAttackId?: string;
  severLabel?: string;
  r2NodeName?: string; // optional node name inside custom R2 GLB
}

export interface EnemyAttackDef {
  id: string;
  name: string;
  power: number;
  isAoE?: boolean;
  isMelee?: boolean; // triggers Yuka's Proximity Mine!
  isScreech?: boolean; // triggers screen distortion shockwave + cast bar!
  castSeconds?: number; // if > 0, shows interruptible cast bar
  dreadDelta?: number;
  applyStatus?: StatusEffectId;
  requiresPartId?: string; // permanently removed if part is severed
}

export interface HorrorArchetypeSpec {
  id: HorrorArchetypeId;
  name: string;
  subtitle: string;
  baseHp: number;
  baseAtk: number;
  atbSpeed: number;
  staggerThreshold: number;
  passiveDreadPerSec: number;
  hasPhase2Mutation?: boolean;
  scale: number;
  rewardExp: number;
  rewardScrap: number;
  rewardCores: number;
  r2ModelUrl?: string; // Drop-in Cloudflare R2 .glb/.gltf override URL
  accentHex: number;
  parts: EnemyPartBlueprint[];
  attacks: EnemyAttackDef[];
}

export const HORROR_ARCHETYPES: Record<HorrorArchetypeId, HorrorArchetypeSpec> = {
  'tentacle-abomination': {
    id: 'tentacle-abomination',
    name: 'Tentacle Abomination',
    subtitle: 'Writhing Biomass Horror',
    baseHp: 1380,
    baseAtk: 68,
    atbSpeed: 0.95,
    staggerThreshold: 110,
    passiveDreadPerSec: 1.1,
    scale: 1.0,
    rewardExp: 320,
    rewardScrap: 95,
    rewardCores: 2,
    accentHex: 0xe11d48,
    parts: [
      { id: 'core', label: 'Core Mass', isCore: true, hpRatio: 1.0, armor: 0.14 },
      {
        id: 'left-tendril',
        label: 'Left Whip Tendril',
        hpRatio: 0.28,
        armor: 0.05,
        severRemovesAttackId: 'whip-lash',
        severLabel: 'Whip Lash disabled',
      },
      {
        id: 'right-tendril',
        label: 'Right Grasp Tendril',
        hpRatio: 0.28,
        armor: 0.05,
        severRemovesAttackId: 'crushing-sweep',
        severLabel: 'Crushing Sweep disabled',
      },
      {
        id: 'acid-sac',
        label: 'Bioluminescent Acid Sac',
        hpRatio: 0.22,
        armor: 0.0,
        severRemovesAttackId: 'ichor-spray',
        severLabel: 'Ichor Spray disabled',
      },
    ],
    attacks: [
      { id: 'flesh-ram', name: 'Biomass Lunge', power: 0.95, isMelee: true, dreadDelta: 5 },
      { id: 'whip-lash', name: 'Tentacle Whip Lash', power: 1.25, isMelee: true, requiresPartId: 'left-tendril', dreadDelta: 7 },
      { id: 'crushing-sweep', name: 'Crushing Sweep', power: 0.85, isAoE: true, isMelee: true, requiresPartId: 'right-tendril', dreadDelta: 9 },
      { id: 'ichor-spray', name: 'Corrosive Ichor Spray', power: 0.9, isAoE: true, applyStatus: 'poison', requiresPartId: 'acid-sac', castSeconds: 3.0, dreadDelta: 8 },
    ],
  },

  'giant-deformed-brute': {
    id: 'giant-deformed-brute',
    name: 'Giant Deformed Brute',
    subtitle: 'Asymmetrical Siege Colossus',
    baseHp: 1720,
    baseAtk: 84,
    atbSpeed: 0.78,
    staggerThreshold: 140,
    passiveDreadPerSec: 1.3,
    scale: 1.15,
    rewardExp: 410,
    rewardScrap: 120,
    rewardCores: 2,
    accentHex: 0xf97316,
    parts: [
      { id: 'core', label: 'Hulking Torso', isCore: true, hpRatio: 1.0, armor: 0.28 },
      {
        id: 'maul-arm',
        label: 'Dragging Maul Limb',
        hpRatio: 0.32,
        armor: 0.18,
        severRemovesAttackId: 'seismic-slam',
        severLabel: 'Seismic Slam disabled',
      },
      {
        id: 'pustule-cluster',
        label: 'Glowing Pustule Cluster',
        hpRatio: 0.22,
        armor: 0.0,
        severRemovesAttackId: 'blight-rupture',
        severLabel: 'Blight Rupture disabled',
      },
    ],
    attacks: [
      { id: 'heavy-stomp', name: 'Crushing Footfall', power: 1.0, isMelee: true, dreadDelta: 6 },
      { id: 'seismic-slam', name: 'Dragging Maul Slam', power: 1.45, isAoE: true, isMelee: true, requiresPartId: 'maul-arm', castSeconds: 3.2, dreadDelta: 12 },
      { id: 'blight-rupture', name: 'Pustule Rupture', power: 1.05, isAoE: true, applyStatus: 'poison', requiresPartId: 'pustule-cluster', dreadDelta: 10 },
    ],
  },

  'multi-headed-chimera': {
    id: 'multi-headed-chimera',
    name: 'Multi-Headed Chimera',
    subtitle: 'Fused Tri-Maw Aberration',
    baseHp: 1520,
    baseAtk: 74,
    atbSpeed: 1.04,
    staggerThreshold: 120,
    passiveDreadPerSec: 1.45,
    scale: 1.05,
    rewardExp: 380,
    rewardScrap: 110,
    rewardCores: 2,
    accentHex: 0xc026d3,
    parts: [
      { id: 'core', label: 'Chimera Body', isCore: true, hpRatio: 1.0, armor: 0.16 },
      {
        id: 'left-head',
        label: 'Left Shriek Head',
        hpRatio: 0.25,
        armor: 0.08,
        severRemovesAttackId: 'tri-screech',
        severLabel: 'Staggered Screech disabled',
      },
      {
        id: 'right-head',
        label: 'Right Venom Head',
        hpRatio: 0.25,
        armor: 0.08,
        severRemovesAttackId: 'venom-spit',
        severLabel: 'Venom Spit disabled',
      },
      {
        id: 'alpha-head',
        label: 'Alpha Maw',
        hpRatio: 0.3,
        armor: 0.1,
        severRemovesAttackId: 'rending-bite',
        severLabel: 'Rending Tri-Bite disabled',
      },
    ],
    attacks: [
      { id: 'claw-swipe', name: 'Feral Swipe', power: 0.92, isMelee: true, dreadDelta: 5 },
      { id: 'tri-screech', name: 'Staggered Screech', power: 0.92, isAoE: true, isScreech: true, applyStatus: 'fear', requiresPartId: 'left-head', castSeconds: 3.1, dreadDelta: 15 },
      { id: 'venom-spit', name: 'Necrotic Venom', power: 1.15, applyStatus: 'poison', requiresPartId: 'right-head', dreadDelta: 7 },
      { id: 'rending-bite', name: 'Rending Alpha Bite', power: 1.38, isMelee: true, requiresPartId: 'alpha-head', dreadDelta: 9 },
    ],
  },

  'multi-eye-stalker': {
    id: 'multi-eye-stalker',
    name: 'Multi-Eye Stalker',
    subtitle: 'Ocular Mannequin-Arachnid',
    baseHp: 1340,
    baseAtk: 72,
    atbSpeed: 1.18,
    staggerThreshold: 100,
    passiveDreadPerSec: 1.65,
    scale: 1.0,
    rewardExp: 360,
    rewardScrap: 105,
    rewardCores: 2,
    accentHex: 0x38bdf8,
    parts: [
      { id: 'core', label: 'Chitin Carapace', isCore: true, hpRatio: 1.0, armor: 0.14 },
      {
        id: 'eye-cluster',
        label: 'Reflective Eye Cluster',
        hpRatio: 0.24,
        armor: 0.0,
        severRemovesAttackId: 'panic-gaze',
        severLabel: 'Unblinking Gaze disabled',
      },
      {
        id: 'front-legs',
        label: 'Front Scythe Legs',
        hpRatio: 0.28,
        armor: 0.12,
        severRemovesAttackId: 'twitch-flurry',
        severLabel: 'Twitch Flurry disabled',
      },
    ],
    attacks: [
      { id: 'skitter-jab', name: 'Erratic Skitter Jab', power: 0.9, isMelee: true, dreadDelta: 6 },
      { id: 'panic-gaze', name: 'Unblinking Gaze', power: 0.78, isAoE: true, applyStatus: 'fear', requiresPartId: 'eye-cluster', castSeconds: 2.8, dreadDelta: 18 },
      { id: 'twitch-flurry', name: 'Scythe-Limb Flurry', power: 1.32, isMelee: true, requiresPartId: 'front-legs', dreadDelta: 8 },
    ],
  },

  'multi-extremity-mutant': {
    id: 'multi-extremity-mutant',
    name: 'Multi-Extremity Mutant',
    subtitle: 'Adaptive Phase-2 Bio-Horror',
    baseHp: 1620,
    baseAtk: 78,
    atbSpeed: 1.06,
    staggerThreshold: 125,
    passiveDreadPerSec: 1.5,
    hasPhase2Mutation: true,
    scale: 1.08,
    rewardExp: 440,
    rewardScrap: 130,
    rewardCores: 3,
    accentHex: 0xef4444,
    parts: [
      { id: 'core', label: 'Mutant Torso', isCore: true, hpRatio: 1.0, armor: 0.18 },
      {
        id: 'bone-blade',
        label: 'Bone Blade Arm',
        hpRatio: 0.28,
        armor: 0.14,
        severRemovesAttackId: 'marrow-cleave',
        severLabel: 'Marrow Cleave disabled',
      },
      {
        id: 'grasp-rig',
        label: 'Grasping Arm Cluster',
        hpRatio: 0.26,
        armor: 0.08,
        severRemovesAttackId: 'frenzy-grab',
        severLabel: 'Frenzy Grab disabled',
      },
      {
        id: 'heart-valve',
        label: 'Exposed Muscle Valve',
        hpRatio: 0.2,
        armor: 0.0,
        severRemovesAttackId: 'crimson-surge',
        severLabel: 'Crimson Surge disabled',
      },
    ],
    attacks: [
      { id: 'slash-lunge', name: 'Mutant Slash', power: 0.95, isMelee: true, dreadDelta: 6 },
      { id: 'marrow-cleave', name: 'Bone-Blade Cleave', power: 1.42, isMelee: true, requiresPartId: 'bone-blade', dreadDelta: 10 },
      { id: 'frenzy-grab', name: 'Multi-Arm Rend', power: 0.94, isAoE: true, isMelee: true, requiresPartId: 'grasp-rig', dreadDelta: 11 },
      { id: 'crimson-surge', name: 'Crimson Bio-Surge', power: 1.05, isAoE: true, applyStatus: 'poison', requiresPartId: 'heart-valve', castSeconds: 3.0, dreadDelta: 12 },
    ],
  },

  'mutant-bird-dinosaur': {
    id: 'mutant-bird-dinosaur',
    name: 'Screaming Avian-Saurian',
    subtitle: 'Prehistoric Membrane Predator',
    baseHp: 1440,
    baseAtk: 76,
    atbSpeed: 1.15,
    staggerThreshold: 105,
    passiveDreadPerSec: 1.4,
    scale: 1.06,
    rewardExp: 395,
    rewardScrap: 115,
    rewardCores: 2,
    accentHex: 0x06b6d4,
    parts: [
      { id: 'core', label: 'Predator Thorax', isCore: true, hpRatio: 1.0, armor: 0.12 },
      {
        id: 'left-wing',
        label: 'Left Membrane Wing',
        hpRatio: 0.26,
        armor: 0.06,
        severRemovesAttackId: 'gale-talons',
        severLabel: 'Razor Wing Gust disabled',
      },
      {
        id: 'screech-sac',
        label: 'Resonance Screech Sac',
        hpRatio: 0.22,
        armor: 0.0,
        severRemovesAttackId: 'sonic-screech',
        severLabel: 'Sonic Screech disabled',
      },
    ],
    attacks: [
      { id: 'beak-snap', name: 'Jagged Beak Snap', power: 1.02, isMelee: true, dreadDelta: 6 },
      { id: 'gale-talons', name: 'Razor Wing Gust', power: 0.92, isAoE: true, requiresPartId: 'left-wing', dreadDelta: 9 },
      { id: 'sonic-screech', name: 'Sonic Distortion Screech', power: 1.12, isAoE: true, isScreech: true, applyStatus: 'fear', requiresPartId: 'screech-sac', castSeconds: 3.3, dreadDelta: 17 },
    ],
  },

  'spire-walker': {
    id: 'spire-walker',
    name: 'The Spire Walker',
    subtitle: 'Colossal Fog Deformity',
    baseHp: 1960,
    baseAtk: 88,
    atbSpeed: 0.86,
    staggerThreshold: 150,
    passiveDreadPerSec: 2.35,
    scale: 1.22,
    rewardExp: 540,
    rewardScrap: 160,
    rewardCores: 4,
    accentHex: 0x818cf8,
    parts: [
      { id: 'core', label: 'Spire Conduit', isCore: true, hpRatio: 1.0, armor: 0.22 },
      {
        id: 'spire-crown',
        label: 'Upper Fog Crown',
        hpRatio: 0.26,
        armor: 0.08,
        severRemovesAttackId: 'abyssal-toll',
        severLabel: 'Abyssal Dread Toll disabled',
      },
      {
        id: 'hanging-left',
        label: 'Left Pendulum Limb',
        hpRatio: 0.26,
        armor: 0.12,
        severRemovesAttackId: 'pendulum-sweep',
        severLabel: 'Pendulum Sweep disabled',
      },
      {
        id: 'hanging-right',
        label: 'Right Pendulum Limb',
        hpRatio: 0.26,
        armor: 0.12,
        severRemovesAttackId: 'spire-impale',
        severLabel: 'Spire Impale disabled',
      },
    ],
    attacks: [
      { id: 'dread-step', name: 'Monolith Tremor', power: 0.96, isAoE: true, isMelee: true, dreadDelta: 10 },
      { id: 'abyssal-toll', name: 'Abyssal Dread Toll', power: 1.05, isAoE: true, isScreech: true, applyStatus: 'fear', requiresPartId: 'spire-crown', castSeconds: 3.5, dreadDelta: 24 },
      { id: 'pendulum-sweep', name: 'Pendulum Limb Sweep', power: 1.08, isAoE: true, isMelee: true, requiresPartId: 'hanging-left', dreadDelta: 11 },
      { id: 'spire-impale', name: 'Spire Impale', power: 1.48, isMelee: true, requiresPartId: 'hanging-right', dreadDelta: 12 },
    ],
  },
};

export const HORROR_ARCHETYPE_LIST: HorrorArchetypeSpec[] = Object.values(HORROR_ARCHETYPES);

export interface EnemyMeshConfig {
  archetypeId: HorrorArchetypeId;
  r2ModelUrl?: string;
  scale?: number;
  silhouetteOnly?: boolean;
}

export interface HorrorEnemyInstance {
  archetypeId: HorrorArchetypeId;
  spec: HorrorArchetypeSpec;
  root: THREE.Group;
  partGroups: Map<string, THREE.Object3D>;
  severedParts: Set<string>;
  phase2Mutated: boolean;
  setPhase2Mutated: (active: boolean) => void;
  severPart: (partId: string) => THREE.Vector3 | null;
  triggerHitFlash: () => void;
  triggerAttackPose: (kind: 'melee' | 'screech' | 'ranged') => void;
  getPartWorldPosition: (partId: string, out: THREE.Vector3) => THREE.Vector3;
  update: (elapsed: number, dt: number, staggered: boolean) => { footstepShake: number };
  dispose: () => void;
}

/** Deterministic organic vertex displacement for procedural horror geometry */
function displaceOrganicGeometry(
  geo: THREE.BufferGeometry,
  amplitude: number,
  frequency: number,
  seed: number,
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  geo.computeVertexNormals();
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(norm, i);
    const wave =
      Math.sin(v.x * frequency + seed) *
      Math.cos(v.y * frequency * 1.15 - seed * 0.7) *
      Math.sin(v.z * frequency * 0.9 + seed * 1.3);
    const ridge = Math.abs(Math.sin((v.x + v.y + v.z) * frequency * 0.65 + seed));
    v.addScaledVector(n, (wave * 0.65 + (ridge - 0.5) * 0.35) * amplitude);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function buildSegmentedTendril(
  segments: number,
  length: number,
  baseRadius: number,
  mat: THREE.Material,
  geos: THREE.BufferGeometry[],
): { root: THREE.Group; joints: THREE.Group[] } {
  const root = new THREE.Group();
  const joints: THREE.Group[] = [];
  let parent: THREE.Object3D = root;
  const segLen = length / segments;
  for (let i = 0; i < segments; i++) {
    const t = i / segments;
    const r0 = baseRadius * (1 - t * 0.78);
    const r1 = baseRadius * (1 - (t + 1 / segments) * 0.85);
    const j = new THREE.Group();
    if (i > 0) j.position.y = segLen;
    const g = new THREE.CylinderGeometry(Math.max(0.025, r1), Math.max(0.035, r0), segLen * 1.06, 7);
    g.translate(0, segLen * 0.5, 0);
    geos.push(g);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    j.add(m);
    parent.add(j);
    joints.push(j);
    parent = j;
  }
  return { root, joints };
}

/**
 * Modular Procedural 3D Horror Mesh Generator with optional Cloudflare R2 GLB override.
 */
export function createHorrorEnemyMesh(config: EnemyMeshConfig): HorrorEnemyInstance {
  const spec = HORROR_ARCHETYPES[config.archetypeId];
  const root = new THREE.Group();
  root.name = `horror-enemy-${config.archetypeId}`;
  const scale = (config.scale ?? 1.0) * spec.scale;
  root.scale.setScalar(scale);

  const trackedGeos: THREE.BufferGeometry[] = [];
  const trackedMats: THREE.Material[] = [];
  const partGroups = new Map<string, THREE.Object3D>();
  const severedParts = new Set<string>();
  const pulseUniform = { value: 0 };

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    trackedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    trackedMats.push(m);
    return m;
  };

  // Wet dark chitin / flesh PBR palette with top-facing snow buildup & icy Fresnel rim
  const matFlesh = trackMat(
    applySnowAccumulationAndFrostRim(
      new THREE.MeshStandardMaterial({
        color: config.silhouetteOnly ? 0x16121b : 0x2c1b22,
        roughness: 0.28,
        metalness: 0.14,
        emissive: new THREE.Color(config.silhouetteOnly ? spec.accentHex : 0x1a080c),
        emissiveIntensity: config.silhouetteOnly ? 0.18 : 0.35,
      }),
      {
        snowStrength: config.silhouetteOnly ? 0.18 : 0.34,
        rimColor: spec.accentHex,
        rimStrength: config.silhouetteOnly ? 0.65 : 0.42,
        veinEmissiveColor: spec.accentHex,
        veinPulseUniform: pulseUniform,
      },
    ),
  );

  const matChitin = trackMat(
    applySnowAccumulationAndFrostRim(
      new THREE.MeshStandardMaterial({
        color: 0x181c24,
        roughness: 0.22,
        metalness: 0.58,
      }),
      { snowStrength: 0.46, rimColor: 0xa5d8ff, rimStrength: 0.45 },
    ),
  );

  const matBone = trackMat(
    applySnowAccumulationAndFrostRim(
      new THREE.MeshStandardMaterial({
        color: 0xc9c2b2,
        roughness: 0.62,
        metalness: 0.08,
      }),
      { snowStrength: 0.28, rimColor: 0xe2e8f0, rimStrength: 0.3 },
    ),
  );

  const matGlow = trackMat(
    new THREE.MeshStandardMaterial({
      color: spec.accentHex,
      emissive: new THREE.Color(spec.accentHex),
      emissiveIntensity: 1.55,
      roughness: 0.18,
      metalness: 0.1,
    }),
  );

  const matEye = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: new THREE.Color(0xbae6fd),
      emissiveIntensity: 1.8,
      roughness: 0.05,
      metalness: 0.9,
    }),
  );

  const matMuscle = trackMat(
    applySnowAccumulationAndFrostRim(
      new THREE.MeshStandardMaterial({
        color: 0x6b121b,
        roughness: 0.24,
        metalness: 0.12,
        emissive: new THREE.Color(0x991b1b),
        emissiveIntensity: 0.45,
      }),
      { snowStrength: 0.12, rimColor: 0xfca5a5, rimStrength: 0.48 },
    ),
  );

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);
  partGroups.set('core', bodyPivot);

  const tendrils: { joints: THREE.Group[]; phase: number; amp: number; axis: 'x' | 'z' }[] = [];
  const heads: THREE.Group[] = [];
  const legs: { pivot: THREE.Group; phase: number; side: number }[] = [];
  const phase2Extras: THREE.Object3D[] = [];
  let wingLeft: THREE.Group | null = null;
  let wingRight: THREE.Group | null = null;
  let maulArm: THREE.Group | null = null;

  // Build archetype-specific multi-part procedural horror rig
  switch (config.archetypeId) {
    case 'tentacle-abomination': {
      const coreGeo = displaceOrganicGeometry(trackGeo(new THREE.IcosahedronGeometry(1.18, 2)), 0.28, 3.1, 1.4);
      const coreMesh = new THREE.Mesh(coreGeo, matFlesh);
      coreMesh.position.y = 1.65;
      coreMesh.castShadow = true;
      bodyPivot.add(coreMesh);

      const mawRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.46, 0.14, 8, 14)), matMuscle);
      mawRing.position.set(0, 1.72, 1.05);
      bodyPivot.add(mawRing);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const fang = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.06, 0.28, 5)), matBone);
        fang.position.set(Math.cos(a) * 0.36, 1.72 + Math.sin(a) * 0.36, 1.12);
        fang.rotation.z = a + Math.PI * 0.5;
        fang.rotation.x = 0.55;
        bodyPivot.add(fang);
      }

      // 6 writhing background tendrils
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const t = buildSegmentedTendril(5, 2.3, 0.22, matFlesh, trackedGeos);
        t.root.position.set(Math.cos(a) * 0.72, 1.15, Math.sin(a) * 0.65);
        t.root.rotation.z = -Math.cos(a) * 0.85;
        t.root.rotation.x = Math.sin(a) * 0.55;
        bodyPivot.add(t.root);
        tendrils.push({ joints: t.joints, phase: i * 1.1, amp: 0.26, axis: 'z' });
      }

      // Severable Left & Right primary whip tendrils
      const leftG = new THREE.Group();
      leftG.position.set(-1.05, 1.65, 0.35);
      const lt = buildSegmentedTendril(6, 3.1, 0.3, matMuscle, trackedGeos);
      lt.root.rotation.z = 1.05;
      lt.root.rotation.x = 0.45;
      leftG.add(lt.root);
      bodyPivot.add(leftG);
      partGroups.set('left-tendril', leftG);
      tendrils.push({ joints: lt.joints, phase: 0.4, amp: 0.34, axis: 'x' });

      const rightG = new THREE.Group();
      rightG.position.set(1.05, 1.65, 0.35);
      const rt = buildSegmentedTendril(6, 3.1, 0.3, matMuscle, trackedGeos);
      rt.root.rotation.z = -1.05;
      rt.root.rotation.x = 0.45;
      rightG.add(rt.root);
      bodyPivot.add(rightG);
      partGroups.set('right-tendril', rightG);
      tendrils.push({ joints: rt.joints, phase: 2.2, amp: 0.34, axis: 'x' });

      // Severable Bioluminescent Acid Sac
      const sacG = new THREE.Group();
      sacG.position.set(0, 2.85, -0.1);
      const sacMesh = new THREE.Mesh(
        displaceOrganicGeometry(trackGeo(new THREE.SphereGeometry(0.54, 12, 10)), 0.08, 4.5, 3.2),
        matGlow,
      );
      sacG.add(sacMesh);
      bodyPivot.add(sacG);
      partGroups.set('acid-sac', sacG);
      break;
    }

    case 'giant-deformed-brute': {
      const torsoGeo = displaceOrganicGeometry(trackGeo(new THREE.DodecahedronGeometry(1.32, 1)), 0.24, 2.6, 4.1);
      const torso = new THREE.Mesh(torsoGeo, matChitin);
      torso.scale.set(1.15, 1.32, 0.92);
      torso.position.set(0, 2.35, 0);
      torso.castShadow = true;
      bodyPivot.add(torso);

      // Asymmetrical hunched skull
      const head = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.62, 0.72)), matBone);
      head.position.set(-0.28, 3.65, 0.58);
      head.rotation.z = 0.22;
      bodyPivot.add(head);
      const eyeL = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 8, 8)), matGlow);
      eyeL.position.set(-0.42, 3.72, 0.92);
      bodyPivot.add(eyeL);

      // Thick pillar legs
      for (const side of [-1, 1]) {
        const legPivot = new THREE.Group();
        legPivot.position.set(side * 0.74, 1.25, 0);
        const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.38, 0.46, 1.45, 8)), matFlesh);
        leg.position.y = -0.62;
        leg.castShadow = true;
        legPivot.add(leg);
        bodyPivot.add(legPivot);
        legs.push({ pivot: legPivot, phase: side > 0 ? 0 : Math.PI, side });
      }

      // Withered left arm
      const smallArm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.12, 1.3, 7)), matFlesh);
      smallArm.position.set(-1.35, 2.1, 0.25);
      smallArm.rotation.z = 0.42;
      bodyPivot.add(smallArm);

      // Oversized dragging right maul limb (severable)
      maulArm = new THREE.Group();
      maulArm.position.set(1.32, 2.85, 0.15);
      const upper = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.54, 1.8, 8)), matMuscle);
      upper.position.set(0.35, -0.82, 0.2);
      upper.rotation.z = -0.22;
      maulArm.add(upper);
      const fist = new THREE.Mesh(
        displaceOrganicGeometry(trackGeo(new THREE.IcosahedronGeometry(0.76, 1)), 0.18, 3.5, 2.1),
        matChitin,
      );
      fist.position.set(0.55, -2.02, 0.55);
      fist.castShadow = true;
      maulArm.add(fist);
      for (let i = 0; i < 4; i++) {
        const sp = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.11, 0.52, 5)), matBone);
        sp.position.set(0.55 + (i - 1.5) * 0.26, -2.1, 1.15);
        sp.rotation.x = Math.PI * 0.45;
        maulArm.add(sp);
      }
      bodyPivot.add(maulArm);
      partGroups.set('maul-arm', maulArm);

      // Exposed glowing weak-point pustules (severable)
      const pustuleG = new THREE.Group();
      pustuleG.position.set(-0.62, 3.35, -0.15);
      for (let i = 0; i < 4; i++) {
        const p = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28 + (i % 2) * 0.1, 10, 8)), matGlow);
        p.position.set((i - 1.5) * 0.24, Math.sin(i * 1.4) * 0.22, Math.cos(i * 2.1) * 0.18);
        pustuleG.add(p);
      }
      bodyPivot.add(pustuleG);
      partGroups.set('pustule-cluster', pustuleG);
      break;
    }

    case 'multi-headed-chimera': {
      const torso = new THREE.Mesh(
        displaceOrganicGeometry(trackGeo(new THREE.SphereGeometry(1.15, 14, 12)), 0.22, 3.2, 6.2),
        matFlesh,
      );
      torso.scale.set(1.22, 1.0, 1.38);
      torso.position.set(0, 1.55, -0.15);
      torso.castShadow = true;
      bodyPivot.add(torso);

      // 4 crouching beast legs
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const lp = new THREE.Group();
          lp.position.set(sx * 0.92, 1.12, sz * 0.85);
          const lm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.16, 1.3, 7)), matChitin);
          lm.position.y = -0.58;
          lp.add(lm);
          bodyPivot.add(lp);
          legs.push({ pivot: lp, phase: (sx + sz) * 0.8, side: sx });
        }
      }

      // 3 fused distorted heads (all severable!)
      const headSpecs: { id: string; x: number; y: number; z: number; s: number }[] = [
        { id: 'left-head', x: -0.95, y: 2.55, z: 0.72, s: 0.88 },
        { id: 'alpha-head', x: 0.0, y: 3.12, z: 0.88, s: 1.12 },
        { id: 'right-head', x: 0.95, y: 2.55, z: 0.72, s: 0.88 },
      ];
      for (const hs of headSpecs) {
        const hg = new THREE.Group();
        hg.position.set(hs.x, hs.y, hs.z);
        const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.34, 1.1, 7)), matMuscle);
        neck.position.set(-hs.x * 0.25, -0.45, -0.25);
        neck.rotation.z = hs.x * 0.38;
        hg.add(neck);
        const skull = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.42 * hs.s, 0.95 * hs.s, 7)), matBone);
        skull.rotation.x = Math.PI * 0.5;
        skull.position.z = 0.28;
        hg.add(skull);
        for (const ex of [-0.15, 0.15]) {
          const eye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.08 * hs.s, 7, 7)), matGlow);
          eye.position.set(ex * hs.s, 0.14 * hs.s, 0.38 * hs.s);
          hg.add(eye);
        }
        bodyPivot.add(hg);
        heads.push(hg);
        partGroups.set(hs.id, hg);
      }
      break;
    }

    case 'multi-eye-stalker': {
      // Inverted mannequin-arachnid carapace
      const abdomen = new THREE.Mesh(
        displaceOrganicGeometry(trackGeo(new THREE.SphereGeometry(0.95, 14, 12)), 0.18, 4.2, 9.1),
        matChitin,
      );
      abdomen.scale.set(1.12, 0.85, 1.35);
      abdomen.position.set(0, 1.78, 0);
      abdomen.castShadow = true;
      bodyPivot.add(abdomen);

      // Severable Eye Cluster (18 reflective unblinking eyes glinting in flashlight!)
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(0, 2.05, 0.92);
      const brow = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.55, 10, 8)), matFlesh);
      brow.scale.set(1.2, 0.9, 0.7);
      eyeGroup.add(brow);
      for (let i = 0; i < 18; i++) {
        const row = Math.floor(i / 6);
        const col = (i % 6) - 2.5;
        const r = 0.055 + ((i * 7) % 3) * 0.022;
        const e = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(r, 7, 7)), matEye);
        e.position.set(col * 0.17, (row - 1) * 0.16 + Math.sin(i) * 0.04, 0.34 - Math.abs(col) * 0.045);
        eyeGroup.add(e);
      }
      bodyPivot.add(eyeGroup);
      partGroups.set('eye-cluster', eyeGroup);

      // 8 twitchy spider/mannequin limbs (front pair severable)
      const frontLegsG = new THREE.Group();
      bodyPivot.add(frontLegsG);
      partGroups.set('front-legs', frontLegsG);
      for (let i = 0; i < 8; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const row = Math.floor(i / 2);
        const lp = new THREE.Group();
        lp.position.set(side * 0.78, 1.65, 0.78 - row * 0.52);
        const femur = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.07, 1.45, 6)), matBone);
        femur.position.set(side * 0.62, 0.45, 0);
        femur.rotation.z = -side * 0.95;
        lp.add(femur);
        const tibia = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.07, 0.02, 2.15, 6)), matChitin);
        tibia.position.set(side * 1.38, -0.58, 0.08);
        tibia.rotation.z = side * 0.18;
        lp.add(tibia);
        if (row === 0) frontLegsG.add(lp);
        else bodyPivot.add(lp);
        legs.push({ pivot: lp, phase: i * 1.35, side });
      }
      break;
    }

    case 'multi-extremity-mutant': {
      const torso = new THREE.Mesh(
        displaceOrganicGeometry(trackGeo(new THREE.CylinderGeometry(0.75, 0.62, 2.15, 10)), 0.22, 3.8, 2.9),
        matFlesh,
      );
      torso.position.set(0, 2.15, 0);
      torso.castShadow = true;
      bodyPivot.add(torso);

      const skull = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(0.45, 0)), matBone);
      skull.position.set(0.08, 3.45, 0.22);
      bodyPivot.add(skull);
      for (const sx of [-0.14, 0.16]) {
        const eye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.08, 7, 7)), matGlow);
        eye.position.set(sx + 0.08, 3.52, 0.6);
        bodyPivot.add(eye);
      }

      for (const side of [-1, 1]) {
        const lp = new THREE.Group();
        lp.position.set(side * 0.48, 1.15, 0);
        const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.2, 1.25, 7)), matChitin);
        leg.position.y = -0.58;
        lp.add(leg);
        bodyPivot.add(lp);
        legs.push({ pivot: lp, phase: side > 0 ? 0 : Math.PI, side });
      }

      // Severable Bone Blade Arm
      const bladeG = new THREE.Group();
      bladeG.position.set(0.88, 2.65, 0.15);
      const bladeArm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.2, 0.16, 1.1, 7)), matMuscle);
      bladeArm.position.set(0.42, -0.25, 0.2);
      bladeArm.rotation.z = 0.85;
      bladeG.add(bladeArm);
      const blade = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.22, 1.95, 4)), matBone);
      blade.position.set(0.95, -0.55, 0.85);
      blade.rotation.x = Math.PI * 0.42;
      blade.rotation.z = -0.25;
      bladeG.add(blade);
      bodyPivot.add(bladeG);
      partGroups.set('bone-blade', bladeG);

      // Severable Grasping Arm Cluster
      const graspG = new THREE.Group();
      graspG.position.set(-0.88, 2.45, 0.15);
      for (let i = 0; i < 3; i++) {
        const t = buildSegmentedTendril(4, 1.85, 0.15, matMuscle, trackedGeos);
        t.root.position.set(0, (i - 1) * 0.32, 0);
        t.root.rotation.z = 1.15 + (i - 1) * 0.28;
        graspG.add(t.root);
        tendrils.push({ joints: t.joints, phase: i * 1.5, amp: 0.24, axis: 'x' });
      }
      bodyPivot.add(graspG);
      partGroups.set('grasp-rig', graspG);

      // Severable Heart Valve
      const valveG = new THREE.Group();
      valveG.position.set(0, 2.35, 0.72);
      const heart = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.36, 10, 8)), matGlow);
      valveG.add(heart);
      bodyPivot.add(valveG);
      partGroups.set('heart-valve', valveG);

      // PHASE-2 (<50% HP) MUTATION EXTRAS (hidden until triggered!)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const spike = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.14, 1.55, 4)), matBone);
        spike.position.set(Math.cos(a) * 0.72, 2.95, Math.sin(a) * 0.55 - 0.15);
        spike.rotation.z = -Math.cos(a) * 0.85;
        spike.rotation.x = Math.sin(a) * 0.55 - 0.3;
        spike.visible = false;
        bodyPivot.add(spike);
        phase2Extras.push(spike);
      }
      for (const side of [-1, 1]) {
        const extra = buildSegmentedTendril(4, 2.15, 0.18, matMuscle, trackedGeos);
        extra.root.position.set(side * 0.65, 3.1, -0.2);
        extra.root.rotation.z = -side * 0.65;
        extra.root.visible = false;
        bodyPivot.add(extra.root);
        phase2Extras.push(extra.root);
        tendrils.push({ joints: extra.joints, phase: side * 2.1, amp: 0.35, axis: 'z' });
      }
      break;
    }

    case 'mutant-bird-dinosaur': {
      const thorax = new THREE.Mesh(
        displaceOrganicGeometry(trackGeo(new THREE.SphereGeometry(0.88, 12, 10)), 0.16, 3.4, 5.2),
        matChitin,
      );
      thorax.scale.set(0.85, 0.95, 1.55);
      thorax.position.set(0, 2.15, 0);
      thorax.castShadow = true;
      bodyPivot.add(thorax);

      // Elongated avian-saurian neck & jagged beak head
      const neckHead = new THREE.Group();
      neckHead.position.set(0, 2.65, 1.05);
      const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.34, 1.35, 7)), matFlesh);
      neck.position.set(0, 0.48, 0.32);
      neck.rotation.x = 0.45;
      neckHead.add(neck);
      const beakTop = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.28, 1.35, 5)), matBone);
      beakTop.rotation.x = Math.PI * 0.5;
      beakTop.position.set(0, 1.08, 1.05);
      neckHead.add(beakTop);
      const beakBot = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.2, 1.05, 5)), matBone);
      beakBot.rotation.x = Math.PI * 0.58;
      beakBot.position.set(0, 0.82, 0.92);
      neckHead.add(beakBot);
      for (const ex of [-0.18, 0.18]) {
        const eye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.08, 7, 7)), matGlow);
        eye.position.set(ex, 1.18, 0.62);
        neckHead.add(eye);
      }
      bodyPivot.add(neckHead);
      heads.push(neckHead);

      // Severable Resonance Screech Sac under throat
      const sacG = new THREE.Group();
      sacG.position.set(0, 2.55, 1.32);
      const sac = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.42, 10, 8)), matGlow);
      sacG.add(sac);
      bodyPivot.add(sacG);
      partGroups.set('screech-sac', sacG);

      // Tattered Membrane Wings (left wing severable)
      const makeWing = (side: -1 | 1) => {
        const wg = new THREE.Group();
        wg.position.set(side * 0.72, 2.45, 0.1);
        const spar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.05, 2.85, 6)), matBone);
        spar.position.set(side * 1.35, 0.32, -0.1);
        spar.rotation.z = -side * 1.32;
        wg.add(spar);
        const mem = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.8, 1.35, 4, 2)), matMuscle);
        mem.position.set(side * 1.4, -0.15, -0.25);
        mem.rotation.y = side * 0.15;
        mem.material = trackMat(
          new THREE.MeshStandardMaterial({
            color: 0x3b1824,
            roughness: 0.45,
            metalness: 0.1,
            side: THREE.DoubleSide,
          }),
        );
        wg.add(mem);
        return wg;
      };
      wingLeft = makeWing(-1);
      wingRight = makeWing(1);
      bodyPivot.add(wingLeft, wingRight);
      partGroups.set('left-wing', wingLeft);

      // Raptor legs + bony tail
      for (const side of [-1, 1]) {
        const lp = new THREE.Group();
        lp.position.set(side * 0.48, 1.55, -0.1);
        const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.11, 1.55, 6)), matChitin);
        leg.position.y = -0.78;
        lp.add(leg);
        bodyPivot.add(lp);
        legs.push({ pivot: lp, phase: side > 0 ? 0 : Math.PI, side });
      }
      const tail = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.28, 2.2, 6)), matChitin);
      tail.rotation.x = -Math.PI * 0.46;
      tail.position.set(0, 1.85, -1.95);
      bodyPivot.add(tail);
      break;
    }

    case 'spire-walker': {
      // Towering unnaturally elongated silhouette barely visible in upper snow fog
      const stalk = new THREE.Mesh(
        displaceOrganicGeometry(trackGeo(new THREE.CylinderGeometry(0.42, 0.68, 5.4, 9)), 0.14, 2.2, 7.7),
        matChitin,
      );
      stalk.position.set(0, 4.15, 0);
      stalk.castShadow = true;
      bodyPivot.add(stalk);

      // Stilted ultra-tall legs
      for (const side of [-1, 1]) {
        const lp = new THREE.Group();
        lp.position.set(side * 0.55, 2.1, 0);
        const stilt = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.08, 2.35, 6)), matBone);
        stilt.position.y = -1.08;
        lp.add(stilt);
        bodyPivot.add(lp);
        legs.push({ pivot: lp, phase: side > 0 ? 0 : Math.PI, side });
      }

      // Severable Upper Fog Crown
      const crownG = new THREE.Group();
      crownG.position.set(0, 6.9, 0);
      const halo = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.95, 0.1, 8, 18)), matGlow);
      halo.rotation.x = Math.PI * 0.35;
      crownG.add(halo);
      const headCore = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.58, 0)), matBone);
      crownG.add(headCore);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const antler = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.08, 1.45, 5)), matChitin);
        antler.position.set(Math.cos(a) * 0.52, 0.72, Math.sin(a) * 0.52);
        antler.rotation.z = -Math.cos(a) * 0.42;
        crownG.add(antler);
      }
      bodyPivot.add(crownG);
      partGroups.set('spire-crown', crownG);
      heads.push(crownG);

      // Two long hanging pendulum limbs (severable)
      for (const side of [-1, 1] as const) {
        const hg = new THREE.Group();
        hg.position.set(side * 0.72, 5.2, 0.15);
        const limb = buildSegmentedTendril(5, 4.1, 0.16, matFlesh, trackedGeos);
        limb.root.rotation.z = Math.PI + side * 0.12;
        hg.add(limb.root);
        bodyPivot.add(hg);
        partGroups.set(side < 0 ? 'hanging-left' : 'hanging-right', hg);
        tendrils.push({ joints: limb.joints, phase: side < 0 ? 0.2 : 2.6, amp: 0.16, axis: 'z' });
      }
      break;
    }
  }

  // Optional Cloudflare R2 GLB/GLTF drop-in override
  const effectiveUrl = config.r2ModelUrl ?? spec.r2ModelUrl;
  let customGlbRoot: THREE.Object3D | null = null;
  if (effectiveUrl) {
    const loader = new GLTFLoader();
    loader.load(
      effectiveUrl,
      (gltf) => {
        customGlbRoot = gltf.scene;
        bodyPivot.visible = false;
        root.add(customGlbRoot);
        for (const bp of spec.parts) {
          if (bp.r2NodeName) {
            const found = customGlbRoot.getObjectByName(bp.r2NodeName);
            if (found) partGroups.set(bp.id, found);
          }
        }
      },
      undefined,
      () => {
        // Fallback silently to procedural horror mesh
      },
    );
  }

  let hitFlashTimer = 0;
  let attackTimer = 0;
  let attackKind: 'melee' | 'screech' | 'ranged' = 'melee';
  let phase2Mutated = false;
  let lastStepSign = 1;

  const setPhase2Mutated = (active: boolean) => {
    phase2Mutated = active;
    for (const obj of phase2Extras) {
      obj.visible = active;
    }
    if (active) {
      matGlow.emissiveIntensity = 2.4;
      matFlesh.emissive.setHex(0x6b0c15);
      matFlesh.emissiveIntensity = 0.65;
    }
  };

  const severPart = (partId: string): THREE.Vector3 | null => {
    if (partId === 'core' || severedParts.has(partId)) return null;
    severedParts.add(partId);
    const obj = partGroups.get(partId);
    if (!obj) return null;
    const worldPos = new THREE.Vector3();
    obj.getWorldPosition(worldPos);
    obj.visible = false;
    return worldPos;
  };

  const getPartWorldPosition = (partId: string, out: THREE.Vector3): THREE.Vector3 => {
    const obj = partGroups.get(partId) ?? bodyPivot;
    obj.getWorldPosition(out);
    if (partId === 'core') {
      out.y += config.archetypeId === 'spire-walker' ? 3.4 : 1.75;
    }
    return out;
  };

  const update = (elapsed: number, dt: number, staggered: boolean): { footstepShake: number } => {
    pulseUniform.value = elapsed;
    const speedMult = staggered ? 0.35 : phase2Mutated ? 1.45 : 1.0;
    const t = elapsed * speedMult;

    // Breathing & organic hover/sway
    bodyPivot.position.y = Math.sin(t * 2.1) * (staggered ? 0.04 : 0.1) - (staggered ? 0.25 : 0);
    bodyPivot.rotation.z = Math.sin(t * 1.15) * (staggered ? 0.14 : 0.045);

    // Attack lunge / screech animation
    if (attackTimer > 0) {
      attackTimer = Math.max(0, attackTimer - dt);
      const p = Math.sin((attackTimer / 0.65) * Math.PI);
      if (attackKind === 'melee') {
        bodyPivot.position.z = p * 1.85;
        bodyPivot.rotation.x = p * 0.28;
      } else if (attackKind === 'screech') {
        bodyPivot.position.z = -p * 0.35;
        bodyPivot.rotation.x = -p * 0.32;
        const s = 1 + p * 0.12;
        bodyPivot.scale.set(s, s, s);
      } else {
        bodyPivot.position.z = p * 0.65;
      }
    } else {
      bodyPivot.position.z = THREE.MathUtils.lerp(bodyPivot.position.z, 0, Math.min(1, dt * 8));
      bodyPivot.rotation.x = THREE.MathUtils.lerp(bodyPivot.rotation.x, staggered ? 0.22 : 0, Math.min(1, dt * 6));
      bodyPivot.scale.lerp(_oneVec, Math.min(1, dt * 8));
    }

    // Animate tendrils with travelling sine wave
    for (const tr of tendrils) {
      for (let i = 0; i < tr.joints.length; i++) {
        const w = Math.sin(t * 3.4 + tr.phase - i * 0.65) * tr.amp;
        if (tr.axis === 'x') tr.joints[i].rotation.x = w;
        else tr.joints[i].rotation.z = w;
      }
    }

    // Multi-head staggered gaze tracking
    for (let i = 0; i < heads.length; i++) {
      heads[i].rotation.y = Math.sin(t * 1.8 + i * 2.1) * 0.28;
      heads[i].rotation.x = Math.cos(t * 2.4 + i * 1.7) * 0.16;
    }

    // Leg twitch / stomp
    let footstepShake = 0;
    const isStalker = config.archetypeId === 'multi-eye-stalker';
    for (const lg of legs) {
      const freq = isStalker ? 7.5 : 2.3;
      const amp = isStalker ? 0.18 : 0.1;
      lg.pivot.rotation.x = Math.sin(t * freq + lg.phase) * amp;
    }
    if (config.archetypeId === 'giant-deformed-brute' && !staggered) {
      const sign = Math.sin(t * 2.3) >= 0 ? 1 : -1;
      if (sign !== lastStepSign) {
        lastStepSign = sign;
        footstepShake = 0.08;
      }
    }

    if (maulArm) {
      maulArm.rotation.x = Math.sin(t * 2.0) * 0.22 + (attackTimer > 0 && attackKind === 'melee' ? -0.9 : 0);
    }
    if (wingLeft && wingRight) {
      const flap = Math.sin(t * 4.4) * 0.34;
      wingLeft.rotation.z = flap;
      wingRight.rotation.z = -flap;
    }

    // Hit flash emissive pulse
    if (hitFlashTimer > 0) {
      hitFlashTimer = Math.max(0, hitFlashTimer - dt);
      const f = hitFlashTimer / 0.2;
      matFlesh.emissive.setRGB(0.95 * f + 0.12, 0.28 * f + 0.03, 0.28 * f + 0.04);
      matFlesh.emissiveIntensity = 0.4 + f * 1.4;
    } else if (!config.silhouetteOnly) {
      matFlesh.emissive.setHex(phase2Mutated ? 0x6b0c15 : 0x1a080c);
      matFlesh.emissiveIntensity = phase2Mutated ? 0.65 : 0.35;
    }

    return { footstepShake };
  };

  const dispose = () => {
    for (const g of trackedGeos) g.dispose();
    for (const m of trackedMats) m.dispose();
    if (customGlbRoot) {
      customGlbRoot.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const arr = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mt of arr) mt.dispose();
        }
      });
    }
  };

  return {
    archetypeId: config.archetypeId,
    spec,
    root,
    partGroups,
    severedParts,
    get phase2Mutated() {
      return phase2Mutated;
    },
    setPhase2Mutated,
    severPart,
    triggerHitFlash: () => {
      hitFlashTimer = 0.2;
    },
    triggerAttackPose: (kind) => {
      attackKind = kind;
      attackTimer = 0.65;
    },
    getPartWorldPosition,
    update,
    dispose,
  };
}

const _oneVec = new THREE.Vector3(1, 1, 1);
