import * as THREE from 'three';
import {
  createHorrorEnemyMesh,
  HORROR_ARCHETYPE_LIST,
  HORROR_ARCHETYPES,
  type HorrorEnemyInstance,
} from './EnemyMeshFactory';
import type { HorrorArchetypeId } from './HeroKits';
import {
  applySnowAccumulationAndFrostRim,
  createAnomalyRingMaterial,
  createVolumetricConeMaterial,
} from './HorrorShaders';
import { getTerrainHeight, isInWater, WATER_LEVEL } from './simulation';

export type OutpostPropKind =
  | 'watchtower'
  | 'brazier'
  | 'barricade'
  | 'floodlight'
  | 'crate'
  | 'totem';

export interface OutpostPropCatalogItem {
  kind: OutpostPropKind;
  label: string;
  costScrap: number;
  lightRadius: number;
  providesResolve: boolean;
  description: string;
  r2ModelUrl?: string; // Optional Cloudflare R2 .glb override hook
}

export const OUTPOST_PROP_CATALOG: OutpostPropCatalogItem[] = [
  {
    kind: 'brazier',
    label: 'Thermal Brazier',
    costScrap: 45,
    lightRadius: 15,
    providesResolve: true,
    description: 'Melts snow & grants Illuminated Resolve (+ATB, panic immunity) nearby.',
  },
  {
    kind: 'watchtower',
    label: 'Siren Watchtower',
    costScrap: 80,
    lightRadius: 22,
    providesResolve: true,
    description: 'Rotating amber/red searchlight & loudspeaker; grants Illuminated Resolve.',
  },
  {
    kind: 'barricade',
    label: 'Barricade Wall',
    costScrap: 25,
    lightRadius: 0,
    providesResolve: false,
    description: 'Reinforced timber-and-steel perimeter defense.',
  },
  {
    kind: 'floodlight',
    label: 'Floodlight Tripod',
    costScrap: 35,
    lightRadius: 14,
    providesResolve: false,
    description: 'Directional halogen cone piercing abyssal fog.',
  },
  {
    kind: 'totem',
    label: 'Warning Totem',
    costScrap: 15,
    lightRadius: 6,
    providesResolve: false,
    description: 'Reflective lantern stake marking anomaly borders.',
  },
];

export interface PlacedDefenseProp {
  id: string;
  kind: OutpostPropKind;
  x: number;
  z: number;
  lightRadius: number;
  providesResolve: boolean;
  group: THREE.Group;
  rotator?: THREE.Object3D;
  light?: THREE.PointLight;
  beamMat?: THREE.ShaderMaterial;
  flameMesh?: THREE.Mesh;
}

export interface ActiveAnomalySnapshot {
  id: string;
  archetypeId: HorrorArchetypeId;
  archetypeName: string;
  subtitle: string;
  x: number;
  z: number;
  radius: number;
  fireRadius: number;
  breachProgress: number; // 0..1 as anomaly approaches settlement
  nearIlluminatedDefense: boolean;
}

export interface SirenSnapshot {
  active: boolean;
  countdownSec: number;
  darknessFactor: number; // 0..1
  cycleCount: number;
  anomaly: ActiveAnomalySnapshot | null;
  defenseCount: number;
  illuminatedCount: number;
}

const ANOMALY_SPAWN_SLOTS: ReadonlyArray<readonly [number, number]> = [
  [-58, -54],
  [-64, 14],
  [62, 16],
  [-32, -48],
  [48, -36],
  [-48, 44],
  [52, -12],
  [-26, 18],
  [28, -22],
];

const SETTLEMENT_CENTER_X = 17.5;
const SETTLEMENT_CENTER_Z = -3.5;
export const SIREN_CYCLE_SECONDS = 90;

/** Pure helper checking if a coordinate lies within an Illuminated Resolve defense radius */
export function hasIlluminatedResolveAt(
  x: number,
  z: number,
  defenses: ReadonlyArray<{ x: number; z: number; lightRadius: number; providesResolve: boolean }>,
): boolean {
  for (const d of defenses) {
    if (!d.providesResolve || d.lightRadius <= 0) continue;
    const dx = x - d.x;
    const dz = z - d.z;
    if (dx * dx + dz * dz <= d.lightRadius * d.lightRadius) {
      return true;
    }
  }
  return false;
}

export class SirenManager {
  public readonly root = new THREE.Group();
  public readonly defensesGroup = new THREE.Group();
  public readonly anomalyGroup = new THREE.Group();
  public readonly flashlightGroup = new THREE.Group();

  private active = false;
  private countdownSec = SIREN_CYCLE_SECONDS;
  private darknessFactor = 0;
  private cycleCount = 0;
  private nextPropId = 1;

  private defenses: PlacedDefenseProp[] = [];
  private trackedGeos: THREE.BufferGeometry[] = [];
  private trackedMats: THREE.Material[] = [];

  // Single-Anomaly state (strictly at most 1 at any time!)
  private anomalyId: string | null = null;
  private anomalyArchetypeId: HorrorArchetypeId = 'tentacle-abomination';
  private anomalyX = -58;
  private anomalyZ = -54;
  private anomalyStartDist = 80;
  private readonly anomalyRadius = 5.4;
  public readonly anomalyFireRadius = 10.5;
  private anomalyRingMesh: THREE.Mesh | null = null;
  private anomalyRingMat: THREE.ShaderMaterial | null = null;
  private anomalySpores: THREE.Points | null = null;
  private anomalyLight: THREE.PointLight | null = null;
  private anomalySilhouette: HorrorEnemyInstance | null = null;
  private anomalyTorchGroup: THREE.Group | null = null;
  private anomalyTorchFlames: THREE.Mesh[] = [];
  private anomalyFireLight: THREE.PointLight | null = null;

  // Dynamic cursor flashlight cone visible during Siren darkness
  private cursorConeMesh: THREE.Mesh;
  private cursorConeMat: THREE.ShaderMaterial;
  private cursorLight: THREE.PointLight;

  // Shared materials for outpost defenses
  private matSteel: THREE.MeshStandardMaterial;
  private matTimber: THREE.MeshStandardMaterial;
  private matAmberGlow: THREE.MeshStandardMaterial;
  private matCrimsonGlow: THREE.MeshStandardMaterial;
  private matIceCrate: THREE.MeshStandardMaterial;

  constructor(private readonly isSoftwareGl: boolean) {
    this.root.name = 'siren-and-defenses-root';
    this.root.add(this.defensesGroup, this.anomalyGroup, this.flashlightGroup);

    this.matSteel = this.trackMat(
      applySnowAccumulationAndFrostRim(
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.68 }),
        { snowStrength: 0.55, rimColor: 0xbae6fd, rimStrength: 0.35 },
      ),
    );
    this.matTimber = this.trackMat(
      applySnowAccumulationAndFrostRim(
        new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.85, metalness: 0.05 }),
        { snowStrength: 0.62, rimColor: 0xe2e8f0, rimStrength: 0.22 },
      ),
    );
    this.matAmberGlow = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffb347,
        emissive: new THREE.Color(0xf97316),
        emissiveIntensity: 2.1,
        roughness: 0.25,
      }),
    );
    this.matCrimsonGlow = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfca5a5,
        emissive: new THREE.Color(0xef4444),
        emissiveIntensity: 2.2,
        roughness: 0.2,
      }),
    );
    this.matIceCrate = this.trackMat(
      applySnowAccumulationAndFrostRim(
        new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.25 }),
        { snowStrength: 0.72, rimColor: 0x7dd3fc, rimStrength: 0.42 },
      ),
    );

    // Cursor/squad flashlight flare during Siren nights
    const coneGeo = this.trackGeo(new THREE.ConeGeometry(4.2, 11.5, 16, 1, true));
    coneGeo.translate(0, -5.75, 0);
    this.cursorConeMat = this.trackMat(createVolumetricConeMaterial(0xfff1cc, 0.16));
    this.cursorConeMesh = new THREE.Mesh(coneGeo, this.cursorConeMat);
    this.cursorConeMesh.visible = false;
    this.flashlightGroup.add(this.cursorConeMesh);

    this.cursorLight = new THREE.PointLight(0xffe9b5, 0, 18, 1.5);
    this.flashlightGroup.add(this.cursorLight);

    // Build atmospheric starter outpost fortifications
    this.seedStarterOutpost();
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.trackedGeos.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.trackedMats.push(m);
    return m;
  }

  private seedStarterOutpost(): void {
    // 1 Siren Watchtower guarding the outpost ridge
    this.placeDefenseProp('watchtower', 11.2, -10.5, 0.3);
    // 2 Thermal Generator / Brazier Outposts (warm orange firelight & melted snow safe zones)
    this.placeDefenseProp('brazier', 8.5, -2.5, 0);
    this.placeDefenseProp('brazier', -9.2, -6.5, 0.4);
    // Perimeter Barricade Walls
    this.placeDefenseProp('barricade', 4.8, -8.4, 0.52);
    this.placeDefenseProp('barricade', 4.2, 3.2, -0.35);
    this.placeDefenseProp('barricade', -11.5, -1.2, 1.4);
    // Floodlight Tripods
    this.placeDefenseProp('floodlight', 6.5, -6.2, -1.9);
    this.placeDefenseProp('floodlight', -7.2, -9.0, -0.6);
    // Frozen Supply Crates & Warning Totems
    this.placeDefenseProp('crate', 12.6, -6.2, 0.2);
    this.placeDefenseProp('crate', -8.0, -4.5, -0.45);
    this.placeDefenseProp('totem', -13.5, -11.2, 0.1);
    this.placeDefenseProp('totem', 19.5, -12.5, -0.3);
  }

  public placeDefenseProp(kind: OutpostPropKind, x: number, z: number, yaw = 0): PlacedDefenseProp | null {
    if (isInWater(x, z)) return null;
    const groundY = Math.max(WATER_LEVEL, getTerrainHeight(x, z));
    const group = new THREE.Group();
    group.position.set(x, groundY, z);
    group.rotation.y = yaw;

    let rotator: THREE.Object3D | undefined;
    let light: THREE.PointLight | undefined;
    let beamMat: THREE.ShaderMaterial | undefined;
    let flameMesh: THREE.Mesh | undefined;
    const catalog = OUTPOST_PROP_CATALOG.find((c) => c.kind === kind);
    const lightRadius = catalog?.lightRadius ?? 0;
    const providesResolve = catalog?.providesResolve ?? false;

    if (kind === 'watchtower') {
      // 4 angled steel-and-timber support legs
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 7.6, 6)), this.matTimber);
          leg.position.set(sx * 0.92, 3.7, sz * 0.92);
          leg.rotation.z = sx * 0.06;
          leg.rotation.x = -sz * 0.06;
          leg.castShadow = !this.isSoftwareGl;
          group.add(leg);
        }
      }
      // Cross braces & upper observation platform
      const deck = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.7, 0.24, 2.7)), this.matSteel);
      deck.position.y = 6.9;
      group.add(deck);
      const rail = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.8, 0.85, 0.12)), this.matSteel);
      for (const [rx, rz, ry] of [
        [0, 1.32, 0],
        [0, -1.32, 0],
        [1.32, 0, Math.PI / 2],
        [-1.32, 0, Math.PI / 2],
      ]) {
        const r = rail.clone();
        r.position.set(rx, 7.45, rz);
        r.rotation.y = ry;
        group.add(r);
      }
      // Loudspeaker Siren Horns
      const mast = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 2.4, 6)), this.matSteel);
      mast.position.y = 8.4;
      group.add(mast);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const horn = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.24, 0.58, 8, 1, true)), this.matSteel);
        horn.position.set(Math.cos(a) * 0.34, 9.15, Math.sin(a) * 0.34);
        horn.rotation.z = -Math.cos(a) * Math.PI * 0.45;
        horn.rotation.x = Math.sin(a) * Math.PI * 0.45;
        group.add(horn);
      }
      // Rotating emergency amber/red searchlight head + volumetric beam
      rotator = new THREE.Group();
      rotator.position.set(0, 8.05, 0);
      const lamp = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.26, 0.22, 0.48, 8)), this.matCrimsonGlow);
      lamp.rotation.x = Math.PI * 0.5;
      rotator.add(lamp);

      const sConeGeo = this.trackGeo(new THREE.ConeGeometry(2.9, 17.0, 14, 1, true));
      sConeGeo.rotateX(-Math.PI * 0.5);
      sConeGeo.translate(0, 0, 8.5);
      beamMat = this.trackMat(createVolumetricConeMaterial(0xff6b35, 0.14));
      const beam = new THREE.Mesh(sConeGeo, beamMat);
      beam.rotation.x = 0.28;
      rotator.add(beam);
      group.add(rotator);

      light = new THREE.PointLight(0xff7a2f, 2.2, 22, 1.5);
      light.position.set(0, 8.2, 0);
      group.add(light);
    } else if (kind === 'brazier') {
      // Melted dark snow ring decal
      const meltGeo = this.trackGeo(new THREE.CircleGeometry(2.65, 18));
      meltGeo.rotateX(-Math.PI / 2);
      const meltMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x1e293b,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        }),
      );
      const melt = new THREE.Mesh(meltGeo, meltMat);
      melt.position.y = 0.04;
      group.add(melt);

      // Steel thermal generator base & ribbed brazier bowl
      const base = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.72, 0.92, 0.85, 8)), this.matSteel);
      base.position.y = 0.42;
      group.add(base);
      const bowl = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.95, 0.58, 0.52, 8)), this.matSteel);
      bowl.position.y = 1.08;
      group.add(bowl);

      flameMesh = new THREE.Mesh(this.trackGeo(new THREE.DodecahedronGeometry(0.55, 0)), this.matAmberGlow);
      flameMesh.position.y = 1.52;
      group.add(flameMesh);

      light = new THREE.PointLight(0xff9238, 3.2, 17, 1.4);
      light.position.set(0, 1.9, 0);
      group.add(light);
    } else if (kind === 'barricade') {
      const wall = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.2, 1.05, 0.48)), this.matTimber);
      wall.position.y = 0.52;
      group.add(wall);
      const plate = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(3.26, 0.36, 0.54)), this.matSteel);
      plate.position.y = 0.84;
      group.add(plate);
      for (let i = -2; i <= 2; i++) {
        const spike = new THREE.Mesh(this.trackGeo(new THREE.ConeGeometry(0.08, 0.72, 5)), this.matSteel);
        spike.position.set(i * 0.68, 1.24, 0.14);
        spike.rotation.x = 0.45;
        group.add(spike);
      }
    } else if (kind === 'floodlight') {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const leg = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 1.35, 5)), this.matSteel);
        leg.position.set(Math.cos(a) * 0.36, 0.58, Math.sin(a) * 0.36);
        leg.rotation.z = Math.cos(a) * 0.48;
        leg.rotation.x = -Math.sin(a) * 0.48;
        group.add(leg);
      }
      const pole = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.05, 0.06, 2.75, 6)), this.matSteel);
      pole.position.y = 1.55;
      group.add(pole);
      const head = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.58, 0.34, 0.24)), this.matSteel);
      head.position.set(0, 2.95, 0.05);
      group.add(head);
      const fConeGeo = this.trackGeo(new THREE.ConeGeometry(2.4, 10.0, 12, 1, true));
      fConeGeo.rotateX(-Math.PI * 0.5);
      fConeGeo.translate(0, 0, 5.0);
      beamMat = this.trackMat(createVolumetricConeMaterial(0xe0f2fe, 0.16));
      const fBeam = new THREE.Mesh(fConeGeo, beamMat);
      fBeam.position.set(0, 2.95, 0.18);
      fBeam.rotation.x = 0.22;
      group.add(fBeam);
      light = new THREE.PointLight(0xdbeafe, 2.0, 14, 1.6);
      light.position.set(0, 3.0, 1.2);
      group.add(light);
    } else if (kind === 'crate') {
      const c1 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(1.15, 0.78, 0.85)), this.matIceCrate);
      c1.position.y = 0.39;
      group.add(c1);
      const c2 = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.72, 0.55, 0.65)), this.matTimber);
      c2.position.set(0.18, 1.05, -0.04);
      c2.rotation.y = 0.26;
      group.add(c2);
    } else if (kind === 'totem') {
      const stake = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.07, 0.09, 2.4, 6)), this.matTimber);
      stake.position.y = 1.2;
      group.add(stake);
      const cross = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.95, 0.12, 0.08)), this.matTimber);
      cross.position.y = 1.92;
      cross.rotation.z = 0.14;
      group.add(cross);
      const lantern = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.18, 0)), this.matCrimsonGlow);
      lantern.position.set(0.32, 1.65, 0);
      group.add(lantern);
    }

    this.defensesGroup.add(group);
    const prop: PlacedDefenseProp = {
      id: `def-${this.nextPropId++}`,
      kind,
      x,
      z,
      lightRadius,
      providesResolve,
      group,
      rotator,
      light,
      beamMat,
      flameMesh,
    };
    this.defenses.push(prop);
    return prop;
  }

  public getDefenses(): ReadonlyArray<PlacedDefenseProp> {
    return this.defenses;
  }

  public isActive(): boolean {
    return this.active;
  }

  public getDarknessFactor(): number {
    return this.darknessFactor;
  }

  public getCycleCount(): number {
    return this.cycleCount;
  }

  public setCycleCount(count: number): void {
    this.cycleCount = Math.max(0, Math.floor(count));
  }

  /** Spawns ONE concentrated Horror Anomaly Zone and activates the Siren event. */
  public triggerSiren(preferredArchetype?: HorrorArchetypeId): ActiveAnomalySnapshot {
    // Enforce Single-Anomaly Spawn Rule: clear any previous anomaly before creating a new one
    this.clearAnomalyVisuals();

    this.active = true;
    this.cycleCount += 1;
    this.countdownSec = SIREN_CYCLE_SECONDS;

    const archetype =
      preferredArchetype ??
      HORROR_ARCHETYPE_LIST[(this.cycleCount - 1) % HORROR_ARCHETYPE_LIST.length].id;
    const slot = ANOMALY_SPAWN_SLOTS[(this.cycleCount - 1) % ANOMALY_SPAWN_SLOTS.length];

    this.anomalyId = `anomaly-${this.cycleCount}-${archetype}`;
    this.anomalyArchetypeId = archetype;
    this.anomalyX = slot[0];
    this.anomalyZ = slot[1];
    this.anomalyStartDist = Math.max(
      12,
      Math.hypot(this.anomalyX - SETTLEMENT_CENTER_X, this.anomalyZ - SETTLEMENT_CENTER_Z),
    );

    const gy = Math.max(WATER_LEVEL, getTerrainHeight(this.anomalyX, this.anomalyZ));

    // Pulsing crimson / bioluminescent ground distortion ring
    const ringGeo = new THREE.PlaneGeometry(this.anomalyRadius * 2.1, this.anomalyRadius * 2.1, 20, 20);
    ringGeo.rotateX(-Math.PI / 2);
    this.anomalyRingMat = createAnomalyRingMaterial();
    const spec = HORROR_ARCHETYPES[archetype];
    this.anomalyRingMat.uniforms.uSecondaryColor.value.setHex(spec.accentHex);
    this.anomalyRingMesh = new THREE.Mesh(ringGeo, this.anomalyRingMat);
    this.anomalyRingMesh.position.set(this.anomalyX, gy + 0.14, this.anomalyZ);
    this.anomalyRingMesh.renderOrder = 14;
    this.anomalyGroup.add(this.anomalyRingMesh);

    // Swirling glowing anomaly ash/spores
    const sporeCount = this.isSoftwareGl ? 70 : 160;
    const positions = new Float32Array(sporeCount * 3);
    for (let i = 0; i < sporeCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * this.anomalyRadius * 0.95;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = Math.random() * 5.2;
      positions[i * 3 + 2] = Math.sin(a) * r;
    }
    const sporeGeo = new THREE.BufferGeometry();
    sporeGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const sporeMat = new THREE.PointsMaterial({
      color: spec.accentHex,
      size: 0.24,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.anomalySpores = new THREE.Points(sporeGeo, sporeMat);
    this.anomalySpores.position.set(this.anomalyX, gy, this.anomalyZ);
    this.anomalyGroup.add(this.anomalySpores);

    // Eerie crimson anomaly beacon light + warm Radial Torch Fire point light
    this.anomalyLight = new THREE.PointLight(spec.accentHex, 5.2, 22, 1.3);
    this.anomalyLight.position.set(this.anomalyX, gy + 2.8, this.anomalyZ);
    this.anomalyGroup.add(this.anomalyLight);

    this.anomalyFireLight = new THREE.PointLight(0xff5a18, 9.5, 28, 1.25);
    this.anomalyFireLight.position.set(this.anomalyX, gy + 2.2, this.anomalyZ);
    this.anomalyGroup.add(this.anomalyFireLight);

    // Radial Red-Darkness Torch Fire ring (10.5m hazard zone burning trees, stones, bases, vehicles)
    const torchGroup = new THREE.Group();
    torchGroup.position.set(this.anomalyX, gy, this.anomalyZ);
    const hazardRing = new THREE.Mesh(
      new THREE.RingGeometry(this.anomalyFireRadius - 0.55, this.anomalyFireRadius, 36),
      new THREE.MeshBasicMaterial({
        color: 0xff451a,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    hazardRing.rotation.x = -Math.PI * 0.5;
    hazardRing.position.y = 0.16;
    torchGroup.add(hazardRing);

    const flameOuterGeo = new THREE.ConeGeometry(0.62, 2.35, 7);
    flameOuterGeo.translate(0, 1.15, 0);
    const flameCoreGeo = new THREE.ConeGeometry(0.32, 1.45, 6);
    flameCoreGeo.translate(0, 0.72, 0);
    const flameOuterMat = new THREE.MeshBasicMaterial({
      color: 0xff4d14,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flameCoreMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.anomalyTorchFlames = [];
    const plumeCount = this.isSoftwareGl ? 8 : 12;
    for (let i = 0; i < plumeCount; i++) {
      const ang = (i / plumeCount) * Math.PI * 2;
      const rad = i % 2 === 0 ? this.anomalyFireRadius * 0.84 : this.anomalyFireRadius * 0.54;
      const fx = Math.cos(ang) * rad;
      const fz = Math.sin(ang) * rad;
      const outer = new THREE.Mesh(flameOuterGeo, flameOuterMat);
      outer.position.set(fx, 0.08, fz);
      outer.rotation.y = ang;
      const core = new THREE.Mesh(flameCoreGeo, flameCoreMat);
      outer.add(core);
      torchGroup.add(outer);
      this.anomalyTorchFlames.push(outer);
    }
    this.anomalyTorchGroup = torchGroup;
    this.anomalyGroup.add(torchGroup);

    // Distant twitching silhouette of the actual horror boss archetype!
    this.anomalySilhouette = createHorrorEnemyMesh({
      archetypeId: archetype,
      scale: 0.72,
      silhouetteOnly: true,
    });
    this.anomalySilhouette.root.position.set(this.anomalyX, gy, this.anomalyZ);
    this.anomalyGroup.add(this.anomalySilhouette.root);

    return this.getAnomalySnapshot()!;
  }

  public clearSiren(): void {
    this.active = false;
    this.countdownSec = SIREN_CYCLE_SECONDS;
    this.clearAnomalyVisuals();
  }

  private clearAnomalyVisuals(): void {
    if (this.anomalyRingMesh) {
      this.anomalyGroup.remove(this.anomalyRingMesh);
      this.anomalyRingMesh.geometry.dispose();
      this.anomalyRingMesh = null;
    }
    if (this.anomalyRingMat) {
      this.anomalyRingMat.dispose();
      this.anomalyRingMat = null;
    }
    if (this.anomalySpores) {
      this.anomalyGroup.remove(this.anomalySpores);
      this.anomalySpores.geometry.dispose();
      (this.anomalySpores.material as THREE.Material).dispose();
      this.anomalySpores = null;
    }
    if (this.anomalyLight) {
      this.anomalyGroup.remove(this.anomalyLight);
      this.anomalyLight = null;
    }
    if (this.anomalyFireLight) {
      this.anomalyGroup.remove(this.anomalyFireLight);
      this.anomalyFireLight = null;
    }
    if (this.anomalyTorchGroup) {
      this.anomalyGroup.remove(this.anomalyTorchGroup);
      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      this.anomalyTorchGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (!disposedGeos.has(obj.geometry)) {
            disposedGeos.add(obj.geometry);
            obj.geometry.dispose();
          }
          const mList = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mList) {
            if (!disposedMats.has(m)) {
              disposedMats.add(m);
              m.dispose();
            }
          }
        }
      });
      this.anomalyTorchGroup = null;
      this.anomalyTorchFlames = [];
    }
    if (this.anomalySilhouette) {
      this.anomalyGroup.remove(this.anomalySilhouette.root);
      this.anomalySilhouette.dispose();
      this.anomalySilhouette = null;
    }
    this.anomalyId = null;
  }

  public getAnomalySnapshot(): ActiveAnomalySnapshot | null {
    if (!this.active || !this.anomalyId) return null;
    const spec = HORROR_ARCHETYPES[this.anomalyArchetypeId];
    const dist = Math.hypot(this.anomalyX - SETTLEMENT_CENTER_X, this.anomalyZ - SETTLEMENT_CENTER_Z);
    const breachProgress = THREE.MathUtils.clamp(1 - dist / this.anomalyStartDist, 0, 1);
    return {
      id: this.anomalyId,
      archetypeId: this.anomalyArchetypeId,
      archetypeName: spec.name,
      subtitle: spec.subtitle,
      x: this.anomalyX,
      z: this.anomalyZ,
      radius: this.anomalyRadius,
      fireRadius: this.anomalyFireRadius,
      breachProgress,
      nearIlluminatedDefense: hasIlluminatedResolveAt(this.anomalyX, this.anomalyZ, this.defenses),
    };
  }

  public getSnapshot(): SirenSnapshot {
    return {
      active: this.active,
      countdownSec: Math.max(0, Math.ceil(this.countdownSec)),
      darknessFactor: this.darknessFactor,
      cycleCount: this.cycleCount,
      anomaly: this.getAnomalySnapshot(),
      defenseCount: this.defenses.length,
      illuminatedCount: this.defenses.filter((d) => d.providesResolve).length,
    };
  }

  public update(params: {
    dt: number;
    elapsed: number;
    inRtsPlaying: boolean;
    cursorWorldX: number;
    cursorWorldZ: number;
    squadPositions: ReadonlyArray<{ x: number; z: number }>;
  }): {
    autoTriggeredNow: boolean;
    squadEnteredAnomaly: boolean;
    illuminatedResolve: boolean;
  } {
    const { dt, elapsed, inRtsPlaying, cursorWorldX, cursorWorldZ, squadPositions } = params;
    let autoTriggeredNow = false;
    let squadEnteredAnomaly = false;

    if (inRtsPlaying && !this.active) {
      this.countdownSec -= dt;
      if (this.countdownSec <= 0) {
        this.triggerSiren();
        autoTriggeredNow = true;
      }
    }

    // Smooth atmospheric darkness factor transition
    const targetDark = this.active ? 1.0 : 0.0;
    this.darknessFactor = THREE.MathUtils.damp(this.darknessFactor, targetDark, 1.35, dt);

    // Animate outpost watchtowers, thermal braziers, & floodlights
    const lightBoost = 0.35 + this.darknessFactor * 1.45;
    for (const d of this.defenses) {
      if (d.rotator) {
        d.rotator.rotation.y = elapsed * (this.active ? 1.05 : 0.38);
      }
      if (d.beamMat) {
        d.beamMat.uniforms.uTime.value = elapsed;
        d.beamMat.uniforms.uOpacity.value = (d.kind === 'watchtower' ? 0.16 : 0.14) * (0.22 + this.darknessFactor * 1.15);
      }
      if (d.light) {
        const flicker = d.kind === 'brazier' ? 0.88 + Math.sin(elapsed * 9.2 + d.x) * 0.12 : 1.0;
        d.light.intensity = (d.kind === 'brazier' ? 3.0 : 2.1) * lightBoost * flicker;
      }
      if (d.flameMesh) {
        const s = 0.9 + Math.sin(elapsed * 11.0 + d.z) * 0.14;
        d.flameMesh.scale.set(s, s * 1.18, s);
        d.flameMesh.rotation.y = elapsed * 2.4;
      }
    }

    // Cursor flashlight spotlight beam during Siren darkness
    const showFlash = this.darknessFactor > 0.08 && inRtsPlaying;
    this.cursorConeMesh.visible = showFlash;
    if (showFlash) {
      const cy = Math.max(WATER_LEVEL, getTerrainHeight(cursorWorldX, cursorWorldZ));
      this.cursorConeMesh.position.set(cursorWorldX, cy + 9.2, cursorWorldZ);
      this.cursorConeMat.uniforms.uTime.value = elapsed;
      this.cursorConeMat.uniforms.uOpacity.value = 0.18 * this.darknessFactor;
      this.cursorLight.position.set(cursorWorldX, cy + 3.2, cursorWorldZ);
      this.cursorLight.intensity = 4.5 * this.darknessFactor;
    } else {
      this.cursorLight.intensity = 0;
    }

    // Animate single Horror Anomaly Zone & check squad interception
    if (this.active && this.anomalyId && inRtsPlaying) {
      // Slowly creep toward settlement (gentle horror pressure, stops at perimeter)
      const dx = SETTLEMENT_CENTER_X - this.anomalyX;
      const dz = SETTLEMENT_CENTER_Z - this.anomalyZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 7.5) {
        const step = 0.28 * dt;
        const nx = this.anomalyX + (dx / dist) * step;
        const nz = this.anomalyZ + (dz / dist) * step;
        if (!isInWater(nx, nz)) {
          this.anomalyX = nx;
          this.anomalyZ = nz;
        }
      }
      const gy = Math.max(WATER_LEVEL, getTerrainHeight(this.anomalyX, this.anomalyZ));
      if (this.anomalyRingMesh && this.anomalyRingMat) {
        this.anomalyRingMesh.position.set(this.anomalyX, gy + 0.14, this.anomalyZ);
        this.anomalyRingMat.uniforms.uTime.value = elapsed;
      }
      if (this.anomalyLight) {
        this.anomalyLight.position.set(this.anomalyX, gy + 2.8, this.anomalyZ);
        this.anomalyLight.intensity = 4.6 + Math.sin(elapsed * 3.8) * 1.4;
      }
      if (this.anomalyFireLight) {
        this.anomalyFireLight.position.set(this.anomalyX, gy + 2.2, this.anomalyZ);
        this.anomalyFireLight.intensity = 8.6 + Math.sin(elapsed * 13.5) * 2.2;
      }
      if (this.anomalyTorchGroup) {
        this.anomalyTorchGroup.position.set(this.anomalyX, gy, this.anomalyZ);
        for (let i = 0; i < this.anomalyTorchFlames.length; i++) {
          const f = this.anomalyTorchFlames[i];
          const flicker = 0.78 + Math.sin(elapsed * 12.5 + i * 1.7) * 0.28;
          f.scale.set(0.9 + (flicker - 0.8) * 0.4, flicker * 1.25, 0.9 + (flicker - 0.8) * 0.4);
          f.rotation.z = Math.sin(elapsed * 7.2 + i) * 0.14;
        }
      }
      if (this.anomalySpores) {
        this.anomalySpores.position.set(this.anomalyX, gy, this.anomalyZ);
        const pos = this.anomalySpores.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          let py = pos.getY(i) + dt * (0.55 + (i % 4) * 0.15);
          if (py > 5.4) py = 0.1;
          pos.setY(i, py);
        }
        pos.needsUpdate = true;
        this.anomalySpores.rotation.y = elapsed * 0.25;
      }
      if (this.anomalySilhouette) {
        this.anomalySilhouette.root.position.set(this.anomalyX, gy, this.anomalyZ);
        this.anomalySilhouette.root.rotation.y = Math.atan2(dx, dz);
        this.anomalySilhouette.update(elapsed, dt, false);
      }

      // Check if any squad member entered the anomaly radius
      for (const sp of squadPositions) {
        const sdx = sp.x - this.anomalyX;
        const sdz = sp.z - this.anomalyZ;
        if (sdx * sdx + sdz * sdz <= this.anomalyRadius * this.anomalyRadius) {
          squadEnteredAnomaly = true;
          break;
        }
      }
    }

    const illuminatedResolve =
      this.active &&
      (hasIlluminatedResolveAt(this.anomalyX, this.anomalyZ, this.defenses) ||
        squadPositions.some((sp) => hasIlluminatedResolveAt(sp.x, sp.z, this.defenses)));

    return { autoTriggeredNow, squadEnteredAnomaly, illuminatedResolve };
  }

  public dispose(): void {
    this.clearAnomalyVisuals();
    for (const g of this.trackedGeos) g.dispose();
    for (const m of this.trackedMats) m.dispose();
  }
}
