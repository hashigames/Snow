import * as THREE from 'three';
import { buildAnimalRig, updateAnimalRigAnimation, type AnimalRig } from './animalBuilder';
import {
  createHorrorEnemyMesh,
  HORROR_ARCHETYPES,
  type EnemyAttackDef,
  type HorrorArchetypeSpec,
  type HorrorEnemyInstance,
} from './EnemyMeshFactory';
import {
  ACTIVE_PARTY_IDS,
  getHeroWeaponBonus,
  HERO_KITS,
  RESERVE_PARTY_ID,
  SECRET_WEAPON_CATALOG,
  type HeroSkillDef,
  type HorrorArchetypeId,
  type SalvageInventory,
  type SecretWeaponItem,
  type StatusEffectId,
} from './HeroKits';
import { applySnowAccumulationAndFrostRim, createVolumetricConeMaterial } from './HorrorShaders';
import type { CharacterId } from './r2Characters';
import { createAnimeGradientMap, type MistUniforms } from './toonMaterials';
import { ShapeshiftVfxPool } from './transformVfx';

export type BattleOutcome = 'ongoing' | 'victory' | 'defeat';

export interface EnemyPartState {
  id: string;
  label: string;
  isCore: boolean;
  hp: number;
  maxHp: number;
  armor: number;
  severed: boolean;
  severRemovesAttackId?: string;
  severLabel?: string;
}

export interface BattleHeroState {
  id: CharacterId;
  displayName: string;
  title: string;
  accentColor: string;
  animalLabel: string | null;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  atk: number;
  def: number;
  spd: number;
  atb: number; // 0..100
  limit: number; // 0..100
  activeForm: 'human' | 'animal';
  statuses: StatusEffectId[];
  ko: boolean;
  doubleStealReady: boolean;
}

export interface BattleLootSummary {
  exp: number;
  scrap: number;
  mutagenCores: number;
  stolenScrap: number;
  stolenCores: number;
  severedPartsCount: number;
  stolenWeapon: SecretWeaponItem | null;
  archetypeName: string;
}

export interface FloatingPopup {
  id: number;
  text: string;
  color: string;
  screenX: number; // 0..100 percent
  screenY: number; // 0..100 percent
  age: number;
  maxAge: number;
  worldPos: THREE.Vector3;
  isCrit?: boolean;
}

export interface BattleUiSnapshot {
  active: boolean;
  outcome: BattleOutcome;
  atbPaused: boolean;
  dread: number; // 0..100
  illuminatedResolve: boolean;
  activeHeroId: CharacterId | null;
  readyQueue: CharacterId[];
  frontline: BattleHeroState[];
  reserve: BattleHeroState;
  enemy: {
    archetypeId: HorrorArchetypeId;
    name: string;
    subtitle: string;
    hp: number;
    maxHp: number;
    atb: number;
    stagger: number;
    staggerMax: number;
    staggered: boolean;
    phase2Mutated: boolean;
    statuses: StatusEffectId[];
    parts: EnemyPartState[];
    casting: { attackName: string; progress: number; isScreech: boolean } | null;
  };
  barrierWall: { active: boolean; hp: number; maxHp: number };
  activeMines: number;
  bannerText: string | null;
  combatLog: string[];
  popups: Array<{ id: number; text: string; color: string; x: number; y: number; alpha: number; isCrit?: boolean }>;
  lootSummary: BattleLootSummary | null;
}

export interface BattleAudioCallbacks {
  onHit: (heavy: boolean) => void;
  onTransform: (toAnimal: boolean, heroId: CharacterId) => void;
  onScreech: () => void;
  onMineBoom: () => void;
  onBarrierHit: () => void;
  onSteal: (secret: boolean) => void;
  onHeal: () => void;
  onVictory: () => void;
}

/** Strict Battle Lock rule: player CANNOT return to MODE_RTS until victory or defeat */
export function canExitBattleFSM(outcome: BattleOutcome): boolean {
  return outcome === 'victory' || outcome === 'defeat';
}

/** Filters enemy attacks, permanently removing any attack tied to a severed sub-part */
export function getAvailableEnemyAttacks(
  spec: HorrorArchetypeSpec,
  parts: ReadonlyArray<EnemyPartState>,
): EnemyAttackDef[] {
  const severed = new Set(parts.filter((p) => p.severed).map((p) => p.id));
  const filtered = spec.attacks.filter((a) => !a.requiresPartId || !severed.has(a.requiresPartId));
  return filtered.length > 0 ? filtered : [spec.attacks[0]];
}

/** Deterministic Wait-mode ATB step helper (unit-tested) */
export function computeAtbDelta(params: {
  baseSpeed: number;
  dt: number;
  atbPaused: boolean;
  hasHaste?: boolean;
  hasChill?: boolean;
  hasFear?: boolean;
  illuminatedResolve?: boolean;
}): number {
  if (params.atbPaused) return 0;
  let rate = 20.5 * params.baseSpeed;
  if (params.hasHaste) rate *= 1.35;
  if (params.illuminatedResolve) rate *= 1.28;
  if (params.hasChill) rate *= 0.62;
  if (params.hasFear && !params.illuminatedResolve) rate *= 0.72;
  return rate * params.dt;
}

/** Curved 5-hero FFVII tactical formation slots facing the boss at z = -4.2 */
const HERO_SLOTS: ReadonlyArray<{ x: number; z: number; yaw: number }> = [
  { x: -4.2, z: 4.5, yaw: Math.PI - 0.34 },
  { x: -2.15, z: 5.35, yaw: Math.PI - 0.16 },
  { x: 0.0, z: 5.7, yaw: Math.PI },
  { x: 2.15, z: 5.35, yaw: Math.PI + 0.16 },
  { x: 4.2, z: 4.5, yaw: Math.PI + 0.34 },
];

const ENEMY_POS = new THREE.Vector3(0, 0, -4.4);
const ARENA_OFFSET_Y = 240; // Isolated stage vertically separated from RTS world

interface HeroStageSlotVisual {
  root: THREE.Group;
  fallbackRig: THREE.Group;
  animalRig: AnimalRig | null;
  selectRing: THREE.Mesh;
  breathPts: THREE.Points;
  lungeT: number;
  formVisual: 'human' | 'animal';
}

export interface AttachedRtsHero {
  id: CharacterId;
  group: THREE.Group;
  origParent: THREE.Object3D;
  origPos: THREE.Vector3;
  origRotY: number;
  origVisible: boolean;
  origScale: THREE.Vector3;
}

export class BattleSystemRPG {
  public readonly stageRoot = new THREE.Group();
  private readonly gradientMap: THREE.DataTexture;
  private readonly vfxPool: ShapeshiftVfxPool;

  private active = false;
  private outcome: BattleOutcome = 'ongoing';
  private atbPaused = false;
  private dread = 18;
  private illuminatedResolve = false;
  private inventoryRef: SalvageInventory | null = null;
  private activeHeroId: CharacterId | null = null;
  private readyQueue: CharacterId[] = [];
  private frontline: BattleHeroState[] = [];
  private reserve!: BattleHeroState;

  private spec: HorrorArchetypeSpec = HORROR_ARCHETYPES['tentacle-abomination'];
  private enemyParts: EnemyPartState[] = [];
  private enemyAtb = 0;
  private enemyStagger = 0;
  private enemyStaggerTimer = 0;
  private enemyStatuses: StatusEffectId[] = [];
  private enemyPhase2 = false;
  private enemyCasting: { attack: EnemyAttackDef; elapsed: number; duration: number } | null = null;
  private enemyVisual: HorrorEnemyInstance | null = null;
  private enemyTurnCounter = 0;

  // Yuka's physical 3D battlefield props
  private barrierHp = 0;
  private readonly barrierMaxHp = 320;
  private barrierMesh: THREE.Group | null = null;
  private mineMeshes: THREE.Group[] = [];

  // Battle loot accumulator
  private stolenScrap = 0;
  private stolenCores = 0;
  private stolenWeapon: SecretWeaponItem | null = null;
  private blueprintAttempted = false;
  private lootSummary: BattleLootSummary | null = null;

  // FX, particles & camera choreography
  private ichorParticles: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; life: number }> = [];
  private muzzleLight: THREE.PointLight;
  private muzzleTimer = 0;
  private bannerText: string | null = null;
  private bannerTimer = 0;
  private combatLog: string[] = [];
  private popups: FloatingPopup[] = [];
  private nextPopupId = 1;
  private hitStopTimer = 0;
  private cameraShake = 0;
  private screechShock = 0;
  private entryTimer = 0;
  private actionCamTimer = 0;
  private actionCamPos = new THREE.Vector3();
  private actionCamLook = new THREE.Vector3();
  private dotTickTimer = 0;

  private heroVisuals = new Map<CharacterId, HeroStageSlotVisual>();
  private attachedRtsHeroes: AttachedRtsHero[] = [];
  private stageGeos: THREE.BufferGeometry[] = [];
  private stageMats: THREE.Material[] = [];
  private arenaBlizzard: THREE.Points;
  private camPosCur = new THREE.Vector3(0, 6, 16);
  private camLookCur = new THREE.Vector3(0, 2, -2);
  private _projScratch = new THREE.Vector3();
  private _partPosScratch = new THREE.Vector3();
  private _shakeScratch = new THREE.Vector3();

  private audio?: BattleAudioCallbacks;

  constructor(
    private readonly mistUniforms: MistUniforms,
    private readonly isSoftwareGl: boolean,
    audio?: BattleAudioCallbacks,
  ) {
    this.audio = audio;
    this.stageRoot.name = 'rpg-battle-stage';
    this.stageRoot.position.set(0, ARENA_OFFSET_Y, 0);
    this.stageRoot.visible = false;

    this.gradientMap = createAnimeGradientMap();
    this.vfxPool = new ShapeshiftVfxPool();
    this.stageRoot.add(this.vfxPool.group);

    // Dramatic survival-horror snow battleground disk
    const groundGeo = this.trackStageGeo(new THREE.CircleGeometry(28, 36));
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = this.trackStageMat(
      applySnowAccumulationAndFrostRim(
        new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          roughness: 0.86,
          metalness: 0.08,
        }),
        { snowStrength: 0.65, snowColor: 0xcbd5e1, rimColor: 0x38bdf8, rimStrength: 0.18 },
      ),
    );
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = !isSoftwareGl;
    this.stageRoot.add(ground);

    // Jagged perimeter ice monoliths framing the battle arena silhouette
    const rockMat = this.trackStageMat(
      applySnowAccumulationAndFrostRim(
        new THREE.MeshStandardMaterial({ color: 0x162032, roughness: 0.78, metalness: 0.2 }),
        { snowStrength: 0.55, rimColor: 0x7dd3fc, rimStrength: 0.35 },
      ),
    );
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.15;
      const dist = 14.5 + (i % 3) * 2.8;
      const h = 4.2 + (i % 4) * 2.1;
      const g = this.trackStageGeo(new THREE.ConeGeometry(1.8 + (i % 2) * 0.9, h, 5));
      const m = new THREE.Mesh(g, rockMat);
      m.position.set(Math.cos(a) * dist, h * 0.42, Math.sin(a) * dist);
      m.rotation.y = i * 0.9;
      this.stageRoot.add(m);
    }

    // Isolated 3-point horror battle lighting (flashlight key + crimson anomaly rim + cool fill)
    const hemi = new THREE.HemisphereLight(0x475569, 0x0f172a, 0.9);
    this.stageRoot.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.85);
    keyLight.position.set(6, 14, 12);
    this.stageRoot.add(keyLight);

    const bossRim = new THREE.PointLight(0xef4444, 6.5, 22, 1.3);
    bossRim.position.set(0, 5.2, -7.8);
    this.stageRoot.add(bossRim);

    const squadWarm = new THREE.PointLight(0xffb36b, 4.2, 16, 1.4);
    squadWarm.position.set(0, 3.8, 7.6);
    this.stageRoot.add(squadWarm);

    // Twin overhead volumetric flashlight beams shining onto the boss
    const coneGeo = this.trackStageGeo(new THREE.ConeGeometry(3.4, 13.5, 14, 1, true));
    coneGeo.rotateX(-Math.PI * 0.5);
    coneGeo.translate(0, 0, 6.75);
    const coneMat = this.trackStageMat(createVolumetricConeMaterial(0xdbeafe, 0.08));
    for (const sx of [-3.2, 3.2]) {
      const c = new THREE.Mesh(coneGeo, coneMat);
      c.position.set(sx, 2.2, 4.6);
      c.lookAt(0, ARENA_OFFSET_Y + 2.0, -4.4);
      this.stageRoot.add(c);
    }

    this.muzzleLight = new THREE.PointLight(0xffe4a0, 0, 12, 1.5);
    this.stageRoot.add(this.muzzleLight);

    // Swirling blizzard particles inside the battle arena
    const snowCount = isSoftwareGl ? 140 : 340;
    const sp = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      sp[i * 3] = (Math.random() - 0.5) * 30;
      sp[i * 3 + 1] = Math.random() * 14;
      sp[i * 3 + 2] = (Math.random() - 0.5) * 28;
    }
    const snowGeo = this.trackStageGeo(new THREE.BufferGeometry());
    snowGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const snowMat = this.trackStageMat(
      new THREE.PointsMaterial({
        color: 0xe2e8f0,
        size: 0.14,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      }),
    );
    this.arenaBlizzard = new THREE.Points(snowGeo, snowMat);
    this.stageRoot.add(this.arenaBlizzard);

    // Build persistent lightweight hero slots (fallback stylized rigs + real animal rigs + frost breath)
    const allIds: CharacterId[] = [...ACTIVE_PARTY_IDS, RESERVE_PARTY_ID];
    for (const id of allIds) {
      const kit = HERO_KITS[id];
      const slotRoot = new THREE.Group();
      slotRoot.visible = false;

      const fallbackRig = this.createFallbackHeroRig(kit.accentHex);
      slotRoot.add(fallbackRig);

      const animalRig = kit.animalSpecies
        ? buildAnimalRig(kit.animalSpecies, this.gradientMap, this.mistUniforms)
        : null;
      if (animalRig) {
        animalRig.root.visible = false;
        slotRoot.add(animalRig.root);
      }

      const ringGeo = this.trackStageGeo(new THREE.RingGeometry(0.62, 0.78, 24));
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = this.trackStageMat(
        new THREE.MeshBasicMaterial({
          color: kit.accentHex,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      const selectRing = new THREE.Mesh(ringGeo, ringMat);
      selectRing.position.y = 0.05;
      selectRing.visible = false;
      slotRoot.add(selectRing);

      // Frost breath plume particle puff in front of each hero's face
      const bPos = new Float32Array(12 * 3);
      for (let i = 0; i < 12; i++) {
        bPos[i * 3] = (Math.random() - 0.5) * 0.14;
        bPos[i * 3 + 1] = 1.45 + Math.random() * 0.25;
        bPos[i * 3 + 2] = 0.25 + (i / 12) * 0.75;
      }
      const bGeo = this.trackStageGeo(new THREE.BufferGeometry());
      bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
      const bMat = this.trackStageMat(
        new THREE.PointsMaterial({
          color: 0xe0f2fe,
          size: 0.16,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
        }),
      );
      const breathPts = new THREE.Points(bGeo, bMat);
      slotRoot.add(breathPts);

      this.stageRoot.add(slotRoot);
      this.heroVisuals.set(id, {
        root: slotRoot,
        fallbackRig,
        animalRig,
        selectRing,
        breathPts,
        lungeT: 0,
        formVisual: 'human',
      });
    }
  }

  private createFallbackHeroRig(accentHex: number): THREE.Group {
    const g = new THREE.Group();
    const coatMat = this.trackStageMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.15 }),
    );
    const accentMat = this.trackStageMat(
      new THREE.MeshStandardMaterial({
        color: accentHex,
        emissive: new THREE.Color(accentHex),
        emissiveIntensity: 0.35,
        roughness: 0.4,
      }),
    );
    const skinMat = this.trackStageMat(
      new THREE.MeshStandardMaterial({ color: 0xf1cbb0, roughness: 0.6 }),
    );
    const legs = new THREE.Mesh(this.trackStageGeo(new THREE.BoxGeometry(0.42, 0.78, 0.26)), coatMat);
    legs.position.y = 0.39;
    g.add(legs);
    const torso = new THREE.Mesh(this.trackStageGeo(new THREE.BoxGeometry(0.52, 0.66, 0.32)), coatMat);
    torso.position.y = 1.08;
    g.add(torso);
    const scarf = new THREE.Mesh(this.trackStageGeo(new THREE.CylinderGeometry(0.22, 0.26, 0.14, 8)), accentMat);
    scarf.position.y = 1.44;
    g.add(scarf);
    const head = new THREE.Mesh(this.trackStageGeo(new THREE.SphereGeometry(0.2, 10, 10)), skinMat);
    head.position.y = 1.66;
    g.add(head);
    const visor = new THREE.Mesh(this.trackStageGeo(new THREE.BoxGeometry(0.32, 0.08, 0.12)), accentMat);
    visor.position.set(0, 1.68, 0.16);
    g.add(visor);
    return g;
  }

  private trackStageGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.stageGeos.push(g);
    return g;
  }

  private trackStageMat<T extends THREE.Material>(m: T): T {
    this.stageMats.push(m);
    return m;
  }

  private makeHeroState(id: CharacterId, inventory: SalvageInventory): BattleHeroState {
    const kit = HERO_KITS[id];
    const lvlScale = 1 + (inventory.level - 1) * 0.1;
    const weaponBonus = getHeroWeaponBonus(id, inventory);
    const maxHp = Math.round(kit.baseHp * lvlScale);
    const maxMp = Math.round(kit.baseMp * (1 + (inventory.level - 1) * 0.06));
    const statuses: StatusEffectId[] = this.illuminatedResolve ? ['illuminated-resolve'] : [];
    return {
      id,
      displayName: kit.displayName,
      title: kit.title,
      accentColor: kit.accentColor,
      animalLabel: kit.animalLabel,
      hp: maxHp,
      maxHp,
      mp: maxMp,
      maxMp,
      atk: Math.round(kit.baseAtk * lvlScale) + weaponBonus,
      def: Math.round(kit.baseDef * lvlScale),
      spd: kit.baseSpd,
      atb: 28 + Math.random() * 28,
      limit: 20,
      activeForm: 'human',
      statuses,
      ko: false,
      doubleStealReady: false,
    };
  }

  public startBattle(params: {
    archetypeId: HorrorArchetypeId;
    r2ModelUrl?: string;
    illuminatedResolve: boolean;
    inventory: SalvageInventory;
    rtsHeroGroups?: Map<CharacterId, THREE.Group>;
  }): void {
    this.cleanupTransientBattleObjects();

    this.active = true;
    this.outcome = 'ongoing';
    this.atbPaused = false;
    this.illuminatedResolve = params.illuminatedResolve;
    this.inventoryRef = params.inventory;
    this.dread = params.illuminatedResolve ? 6 : 24;
    this.spec = HORROR_ARCHETYPES[params.archetypeId];
    this.enemyAtb = 18;
    this.enemyStagger = 0;
    this.enemyStaggerTimer = 0;
    this.enemyStatuses = [];
    this.enemyPhase2 = false;
    this.enemyCasting = null;
    this.enemyTurnCounter = 0;
    this.barrierHp = 0;
    this.stolenScrap = 0;
    this.stolenCores = 0;
    this.stolenWeapon = null;
    this.blueprintAttempted = false;
    this.lootSummary = null;
    this.combatLog = [];
    this.popups = [];
    this.readyQueue = [];
    this.activeHeroId = null;
    this.hitStopTimer = 0;
    this.cameraShake = 0;
    this.screechShock = 0;
    this.entryTimer = 1.25;
    this.actionCamTimer = 0;

    // Initialize enemy core + severable sub-parts
    const levelMult = 1 + (params.inventory.level - 1) * 0.14;
    const coreHp = Math.round(this.spec.baseHp * levelMult);
    this.enemyParts = this.spec.parts.map((bp) => {
      const mhp = bp.isCore ? coreHp : Math.round(coreHp * bp.hpRatio);
      return {
        id: bp.id,
        label: bp.label,
        isCore: Boolean(bp.isCore),
        hp: mhp,
        maxHp: mhp,
        armor: bp.armor,
        severed: false,
        severRemovesAttackId: bp.severRemovesAttackId,
        severLabel: bp.severLabel,
      };
    });

    // Spawn 3D horror enemy (procedural or optional Cloudflare R2 GLB)
    this.enemyVisual = createHorrorEnemyMesh({
      archetypeId: params.archetypeId,
      r2ModelUrl: params.r2ModelUrl,
    });
    this.enemyVisual.root.position.copy(ENEMY_POS);
    this.stageRoot.add(this.enemyVisual.root);

    // Initialize 5 active heroes + Nuku reserve
    this.frontline = ACTIVE_PARTY_IDS.map((id) => this.makeHeroState(id, params.inventory));
    this.reserve = this.makeHeroState(RESERVE_PARTY_ID, params.inventory);

    // Give Andree an immediate quick-start ATB feel (78%) so player sees live bar & can act quickly
    this.frontline[0].atb = 84;

    // Optionally attach already-loaded R2 hero meshes onto battle slots
    this.attachedRtsHeroes = [];
    if (params.rtsHeroGroups) {
      for (const [id, grp] of params.rtsHeroGroups.entries()) {
        if (!grp.parent) continue;
        this.attachedRtsHeroes.push({
          id,
          group: grp,
          origParent: grp.parent,
          origPos: grp.position.clone(),
          origRotY: grp.rotation.y,
          origVisible: grp.visible,
          origScale: grp.scale.clone(),
        });
        const slotVis = this.heroVisuals.get(id);
        if (slotVis) {
          slotVis.root.add(grp);
          grp.position.set(0, 0, 0);
          grp.rotation.set(0, 0, 0);
          grp.scale.setScalar(1.0);
          grp.visible = true;
          slotVis.fallbackRig.visible = false;
        }
      }
    }

    this.syncHeroSlotPositions();
    this.stageRoot.visible = true;

    this.pushLog(
      `Anomaly Engaged: ${this.spec.name} (${this.spec.subtitle}).` +
        (this.illuminatedResolve ? ' Illuminated Resolve active (+28% ATB, Panic Immunity)!' : ''),
    );
    this.showBanner(
      this.illuminatedResolve ? `ILLUMINATED RESOLVE — ${this.spec.name}` : `ENCOUNTER — ${this.spec.name}`,
      2.4,
    );

    // FFVII dramatic entry camera start
    this.camPosCur.set(-10.5, ARENA_OFFSET_Y + 5.2, 14.5);
    this.camLookCur.set(0, ARENA_OFFSET_Y + 2.4, -4.2);
  }

  private syncHeroSlotPositions(): void {
    // Hide all first
    for (const vis of this.heroVisuals.values()) {
      vis.root.visible = false;
    }
    this.frontline.forEach((hero, idx) => {
      const slot = HERO_SLOTS[idx];
      const vis = this.heroVisuals.get(hero.id);
      if (!slot || !vis) return;
      vis.root.visible = true;
      vis.root.position.set(slot.x, hero.ko ? -0.42 : 0, slot.z);
      vis.root.rotation.set(hero.ko ? -1.2 : 0, slot.yaw, 0);
      vis.selectRing.visible = hero.id === this.activeHeroId && !hero.ko;
      this.syncHeroFormVisual(hero);
    });
  }

  private syncHeroFormVisual(hero: BattleHeroState): void {
    const vis = this.heroVisuals.get(hero.id);
    if (!vis) return;
    const showAnimal = hero.activeForm === 'animal' && Boolean(vis.animalRig);
    if (vis.animalRig) vis.animalRig.root.visible = showAnimal;
    const attached = this.attachedRtsHeroes.find((a) => a.id === hero.id);
    if (attached) {
      attached.group.visible = !showAnimal;
      vis.fallbackRig.visible = false;
    } else {
      vis.fallbackRig.visible = !showAnimal;
    }
    vis.formVisual = hero.activeForm;
  }

  public setAtbPaused(paused: boolean): void {
    this.atbPaused = paused;
  }

  public selectActiveHero(heroId: CharacterId): void {
    if (this.readyQueue.includes(heroId)) {
      this.activeHeroId = heroId;
      this.syncHeroSlotPositions();
    }
  }

  public isActive(): boolean {
    return this.active;
  }

  public getOutcome(): BattleOutcome {
    return this.outcome;
  }

  public getDreadRatio(): number {
    return this.active ? THREE.MathUtils.clamp(this.dread / 100, 0, 1) : 0;
  }

  public getLowHpRatio(): number {
    if (!this.active || this.frontline.length === 0) return 0;
    let total = 0;
    let max = 0;
    for (const h of this.frontline) {
      total += h.hp;
      max += h.maxHp;
    }
    const ratio = max > 0 ? total / max : 1;
    return ratio < 0.45 ? (0.45 - ratio) / 0.45 : 0;
  }

  public getScreechShock(): number {
    return this.screechShock;
  }

  public canExit(): boolean {
    return canExitBattleFSM(this.outcome);
  }

  public executeHeroSkill(heroId: CharacterId, skill: HeroSkillDef, targetPartId = 'core'): boolean {
    if (!this.active || this.outcome !== 'ongoing') return false;
    const hero = this.frontline.find((h) => h.id === heroId);
    if (!hero || hero.ko || hero.atb < 100) return false;
    if (skill.category === 'limit' && hero.limit < 100) return false;
    if (hero.mp < skill.mpCost) return false;

    // Consume costs & ATB
    hero.mp = Math.max(0, hero.mp - skill.mpCost);
    hero.atb = 0;
    if (skill.category === 'limit') hero.limit = 0;
    else hero.limit = Math.min(100, hero.limit + 12);
    hero.statuses = hero.statuses.filter((s) => s !== 'defending');

    // Remove from ready queue & pick next ready hero
    this.readyQueue = this.readyQueue.filter((id) => id !== heroId);
    this.activeHeroId = this.readyQueue[0] ?? null;
    this.atbPaused = false;

    const vis = this.heroVisuals.get(heroId);
    const kit = HERO_KITS[heroId];

    // Live Animal Transformation VFX + Action-Cam Swoop when using animal/limit form!
    if (skill.usesAnimalForm && kit.animalSpecies && vis) {
      if (hero.activeForm !== 'animal') {
        hero.activeForm = 'animal';
        this.syncHeroFormVisual(hero);
        this.vfxPool.spawnTransformBurst(vis.root.position.x, 0.2, vis.root.position.z, kit.animalSpecies, true);
        this.audio?.onTransform(true, heroId);
      }
      this.triggerActionCam(vis.root.position, skill.category === 'limit' ? 1.2 : 0.85);
    } else if (!skill.usesAnimalForm && hero.activeForm === 'animal' && kit.animalSpecies && vis) {
      hero.activeForm = 'human';
      this.syncHeroFormVisual(hero);
      this.vfxPool.spawnTransformBurst(vis.root.position.x, 0.2, vis.root.position.z, kit.animalSpecies, false);
      this.audio?.onTransform(false, heroId);
    } else if (skill.category === 'limit' && vis) {
      this.triggerActionCam(vis.root.position, 1.15);
    }

    if (vis) vis.lungeT = 0.55;
    this.showBanner(`${hero.displayName} — ${skill.name}`, 1.45);

    // Muzzle flash light burst
    if (vis) {
      this.muzzleLight.position.set(vis.root.position.x, 1.8, vis.root.position.z - 0.8);
      this.muzzleLight.color.setHex(kit.accentHex);
      this.muzzleLight.intensity = 8.5;
      this.muzzleTimer = 0.18;
    }

    // 1. Tactical Engineering: Deploy Physical 3D Proximity Mine
    if (skill.deployMine) {
      this.spawnProximityMine();
      this.pushLog(`${hero.displayName} deployed a 3D Proximity Mine (${this.mineMeshes.length} armed).`);
      this.spawnPopup('MINE ARMED', '#fbbf24', new THREE.Vector3(0, ARENA_OFFSET_Y + 0.9, 1.4));
    }

    // 2. Tactical Engineering: Erect Physical 3D Reinforced Barrier Wall
    if (skill.erectBarrierHp && skill.erectBarrierHp > 0) {
      this.barrierHp = Math.min(this.barrierMaxHp, this.barrierHp + skill.erectBarrierHp);
      this.ensureBarrierWallMesh();
      this.pushLog(`${hero.displayName} erected a Reinforced Snow/Steel Barrier (${this.barrierHp} HP).`);
      this.spawnPopup(`BARRIER +${skill.erectBarrierHp}`, '#38bdf8', new THREE.Vector3(0, ARENA_OFFSET_Y + 1.6, 2.7));
    }

    // 3. Healing / Cleanse / Party Buffs
    if (skill.isHeal || skill.applyStatusToAlly || skill.cleanseDread || skill.cleanseStatuses) {
      if (skill.cleanseDread) {
        this.dread = Math.max(0, this.dread - skill.cleanseDread);
        this.spawnPopup(`DREAD -${skill.cleanseDread}`, '#a78bfa', new THREE.Vector3(0, ARENA_OFFSET_Y + 2.6, 4.4));
      }
      if (skill.targetType === 'ally-all' || skill.targetType === 'self') {
        const recipients =
          skill.targetType === 'self'
            ? [hero]
            : this.frontline.filter((h) => !h.ko);
        for (const r of recipients) {
          if (skill.isHeal && skill.power > 0) {
            const healAmt = Math.round(skill.power * (0.94 + Math.random() * 0.12));
            r.hp = Math.min(r.maxHp, r.hp + healAmt);
            const rv = this.heroVisuals.get(r.id);
            if (rv) {
              this.spawnPopup(
                `+${healAmt}`,
                '#34d399',
                new THREE.Vector3(rv.root.position.x, ARENA_OFFSET_Y + 2.1, rv.root.position.z),
              );
            }
          }
          if (skill.healMp) {
            r.mp = Math.min(r.maxMp, r.mp + skill.healMp);
          }
          if (skill.cleanseStatuses) {
            r.statuses = r.statuses.filter((s) => s !== 'fear' && s !== 'poison');
          }
          if (skill.applyStatusToAlly && !r.statuses.includes(skill.applyStatusToAlly)) {
            r.statuses.push(skill.applyStatusToAlly);
          }
        }
        this.audio?.onHeal();
        this.pushLog(`${hero.displayName} used ${skill.name} on the squad.`);
      } else if (skill.applyStatusToAlly && !hero.statuses.includes(skill.applyStatusToAlly)) {
        hero.statuses.push(skill.applyStatusToAlly);
      }
    }

    // 4. Offensive Skill Resolution (Enemy Part or All Parts)
    if ((skill.targetType === 'enemy-part' || skill.targetType === 'enemy-all') && skill.power > 0) {
      const targetParts: EnemyPartState[] =
        skill.targetType === 'enemy-all'
          ? this.enemyParts.filter((p) => !p.severed)
          : [this.resolveTargetPart(targetPartId)];

      let totalDealtToCore = 0;
      const hits = skill.hits ?? 1;
      const isStaggered = this.enemyStaggerTimer > 0;
      const isWeakExposed = this.enemyStatuses.includes('weak-exposed');

      for (const part of targetParts) {
        const armorMult = skill.armorPierce ? 1.0 : 1.0 - part.armor;
        const weakMult = isWeakExposed ? 1.3 : 1.0;
        const stagMult = isStaggered ? (skill.bonusVsStagger ?? 1.45) : 1.0;
        const critChance = 0.12 + (skill.critBonus ?? 0);
        const isCrit = Math.random() < critChance;
        const critMult = isCrit ? 1.55 : 1.0;
        const aoeScale = skill.targetType === 'enemy-all' && !part.isCore ? 0.72 : 1.0;

        const raw = hero.atk * skill.power * armorMult * weakMult * stagMult * critMult * aoeScale;
        const dmg = Math.max(12, Math.round(raw * (0.92 + Math.random() * 0.16)));

        part.hp = Math.max(0, part.hp - dmg);
        if (part.isCore) {
          totalDealtToCore += dmg;
        } else {
          // Damaging a limb also deals 45% bleed-through damage to core HP
          const corePart = this.enemyParts.find((p) => p.isCore);
          if (corePart) {
            const bleed = Math.round(dmg * 0.45);
            corePart.hp = Math.max(0, corePart.hp - bleed);
            totalDealtToCore += bleed;
          }
        }

        const pPos = this.enemyVisual
          ? this.enemyVisual.getPartWorldPosition(part.id, this._partPosScratch).clone()
          : new THREE.Vector3(0, ARENA_OFFSET_Y + 2.2, -4.4);
        this.spawnPopup(
          hits > 1 ? `${dmg} (${hits}x)` : `${dmg}`,
          isCrit ? '#fbbf24' : '#f8fafc',
          pPos,
          isCrit,
        );
        this.spawnIchorBurst(pPos, isCrit ? 14 : 8, this.spec.accentHex);

        // Check Limb Severing!
        if (!part.isCore && part.hp <= 0 && !part.severed) {
          part.severed = true;
          const severedPos = this.enemyVisual?.severPart(part.id) ?? pPos;
          this.spawnIchorBurst(severedPos, 22, 0xef4444);
          this.enemyStagger = Math.min(this.spec.staggerThreshold, this.enemyStagger + 34);
          this.spawnPopup(`SEVERED!`, '#ef4444', severedPos.clone().add(new THREE.Vector3(0, 0.7, 0)), true);
          this.pushLog(`LIMB SEVERED: ${part.label} destroyed — ${part.severLabel ?? 'special attack removed'}!`);
          this.cameraShake = Math.max(this.cameraShake, 0.35);
          this.hitStopTimer = 0.085;
        }
      }

      // Hit flash + hit-stop + directional camera shake
      this.enemyVisual?.triggerHitFlash();
      const heavy = skill.category === 'limit' || skill.power >= 1.65;
      this.audio?.onHit(heavy);
      if (heavy) {
        this.hitStopTimer = Math.max(this.hitStopTimer, 0.065);
        this.cameraShake = Math.max(this.cameraShake, skill.category === 'limit' ? 0.38 : 0.2);
      }

      // Stagger buildup
      if (skill.staggerPower && !isStaggered) {
        this.enemyStagger += skill.staggerPower;
        if (this.enemyStagger >= this.spec.staggerThreshold) {
          this.enemyStagger = this.spec.staggerThreshold;
          this.enemyStaggerTimer = 7.5;
          this.enemyCasting = null;
          this.enemyAtb = Math.max(0, this.enemyAtb - 35);
          this.spawnPopup('STAGGERED!', '#38bdf8', new THREE.Vector3(0, ARENA_OFFSET_Y + 3.6, -4.0), true);
          this.pushLog(`${this.spec.name} is STAGGERED (+45% damage taken, cast interrupted)!`);
        }
      }

      // ATB delay & cast interrupt
      if (skill.delayEnemyAtb) {
        this.enemyAtb = Math.max(0, this.enemyAtb - skill.delayEnemyAtb);
        this.spawnPopup(`ATB -${skill.delayEnemyAtb}%`, '#7dd3fc', new THREE.Vector3(1.2, ARENA_OFFSET_Y + 3.0, -4.0));
      }
      if (skill.interruptCast && this.enemyCasting) {
        this.pushLog(`INTERRUPTED: ${hero.displayName} cancelled ${this.enemyCasting.attack.name}!`);
        this.spawnPopup('INTERRUPTED!', '#22d3ee', new THREE.Vector3(0, ARENA_OFFSET_Y + 3.9, -4.2), true);
        this.enemyCasting = null;
        this.enemyAtb = 0;
      }

      // Enemy status / dispel
      if (skill.stripEnemyBuffs) {
        this.pushLog(`${hero.displayName} stripped enemy mutations & defensive buffs!`);
      }
      if (skill.applyStatusToEnemy && !this.enemyStatuses.includes(skill.applyStatusToEnemy)) {
        this.enemyStatuses.push(skill.applyStatusToEnemy);
      }

      // Mika's Steal / Pilfer / Secret Blueprint Mechanics
      if (skill.doubleStealSetup) {
        hero.doubleStealReady = true;
        this.pushLog(`${hero.displayName} primed Predator Steal (2x blueprint odds next turn)!`);
      }
      if (skill.stealKind === 'hp' && totalDealtToCore > 0) {
        const drain = Math.round(totalDealtToCore * 0.65);
        hero.hp = Math.min(hero.maxHp, hero.hp + drain);
        if (vis) {
          this.spawnPopup(
            `+${drain} HP`,
            '#2dd4bf',
            new THREE.Vector3(vis.root.position.x, ARENA_OFFSET_Y + 2.2, vis.root.position.z),
          );
        }
        this.audio?.onSteal(false);
      } else if (skill.stealKind === 'scrap-core') {
        const gScrap = 22 + Math.floor(Math.random() * 24);
        const gCore = Math.random() < (isStaggered || hero.doubleStealReady ? 0.85 : 0.45) ? 1 : 0;
        this.stolenScrap += gScrap;
        this.stolenCores += gCore;
        hero.doubleStealReady = false;
        const msg = gCore > 0 ? `+${gScrap} SCRAP · +1 CORE` : `+${gScrap} SCRAP`;
        this.spawnPopup(msg, '#fbbf24', new THREE.Vector3(0, ARENA_OFFSET_Y + 3.2, -3.5), true);
        this.pushLog(`${hero.displayName} pilfered ${msg}!`);
        this.audio?.onSteal(false);
      } else if (skill.stealKind === 'blueprint') {
        const alreadyOwned = this.inventoryRef?.secretWeapons.some(
          (w) => w.archetypeSource === this.spec.id,
        );
        if (this.stolenWeapon || alreadyOwned) {
          const bonusScrap = 40;
          this.stolenScrap += bonusScrap;
          this.stolenCores += 1;
          this.spawnPopup(`+${bonusScrap} SCRAP · +1 CORE`, '#fbbf24', new THREE.Vector3(0, ARENA_OFFSET_Y + 3.3, -3.6));
          this.pushLog(`Blueprint already logged — extracted +${bonusScrap} Scrap & +1 Mutagen Core!`);
          this.audio?.onSteal(false);
        } else {
          let chance = 0.34;
          if (isStaggered) chance *= 2.0;
          if (hero.doubleStealReady) chance *= 2.0;
          if (skill.category === 'limit') chance = 0.92;
          if (this.blueprintAttempted) chance += 0.18;
          this.blueprintAttempted = true;
          hero.doubleStealReady = false;
          if (Math.random() < Math.min(0.96, chance)) {
            const wpn = SECRET_WEAPON_CATALOG[this.spec.id];
            this.stolenWeapon = wpn;
            this.spawnPopup(`SECRET: ${wpn.name}!`, '#f59e0b', new THREE.Vector3(0, ARENA_OFFSET_Y + 4.1, -3.8), true);
            this.pushLog(`SECRET WEAPON EXTRACTED: ${wpn.name} (+${wpn.atkBonus} ATK)!`);
            this.audio?.onSteal(true);
          } else {
            const consolation = 15;
            this.stolenScrap += consolation;
            this.spawnPopup(`BLUEPRINT MISSED (+${consolation} SCRAP)`, '#94a3b8', new THREE.Vector3(0, ARENA_OFFSET_Y + 3.3, -3.8));
            this.pushLog(`Blueprint extraction failed — stagger or use Tidal Pounce to double odds!`);
          }
        }
      }

      // Check Resident-Evil Multi-Extremity Mutant Phase-2 Mutation (<50% HP)!
      const core = this.enemyParts.find((p) => p.isCore);
      if (core && this.spec.hasPhase2Mutation && !this.enemyPhase2 && core.hp > 0 && core.hp <= core.maxHp * 0.5) {
        this.enemyPhase2 = true;
        this.enemyVisual?.setPhase2Mutated(true);
        this.dread = Math.min(100, this.dread + 14);
        this.cameraShake = 0.42;
        this.showBanner('MUTATION! EXTRA EXTREMITIES SPROUTING!', 2.4);
        this.pushLog(`${this.spec.name} mutated below 50% HP — extra bone blades & exposed muscle erupted!`);
        this.audio?.onScreech();
      }

      // Check Victory!
      if (core && core.hp <= 0) {
        this.handleVictory();
      }
    }

    this.syncHeroSlotPositions();
    return true;
  }

  public executeHeroDefend(heroId: CharacterId): boolean {
    if (!this.active || this.outcome !== 'ongoing') return false;
    const hero = this.frontline.find((h) => h.id === heroId);
    if (!hero || hero.ko || hero.atb < 100) return false;
    hero.atb = 0;
    hero.mp = Math.min(hero.maxMp, hero.mp + 10);
    if (!hero.statuses.includes('defending')) hero.statuses.push('defending');
    this.readyQueue = this.readyQueue.filter((id) => id !== heroId);
    this.activeHeroId = this.readyQueue[0] ?? null;
    this.atbPaused = false;
    this.pushLog(`${hero.displayName} takes a defensive stance (+10 MP, -50% damage taken).`);
    this.syncHeroSlotPositions();
    return true;
  }

  /** Swap a frontline hero with Reserve Operative (Nuku) */
  public swapWithReserve(frontHeroId: CharacterId): boolean {
    if (!this.active || this.outcome !== 'ongoing') return false;
    if (this.reserve.ko) return false;
    const idx = this.frontline.findIndex((h) => h.id === frontHeroId);
    if (idx < 0) return false;
    const outgoing = this.frontline[idx];
    if (!outgoing.ko && outgoing.atb < 100) return false;

    const incoming = this.reserve;
    incoming.atb = 55;
    outgoing.atb = 0;
    this.frontline[idx] = incoming;
    this.reserve = outgoing;
    this.readyQueue = this.readyQueue.filter((id) => id !== outgoing.id);
    this.activeHeroId = this.readyQueue[0] ?? null;
    this.atbPaused = false;
    this.syncHeroSlotPositions();
    this.pushLog(`RESERVE SWAP: ${incoming.displayName} deployed replacing ${outgoing.displayName}!`);
    this.showBanner(`RESERVE DEPLOYED — ${incoming.displayName}`, 1.6);
    return true;
  }

  private resolveTargetPart(partId: string): EnemyPartState {
    const found = this.enemyParts.find((p) => p.id === partId && !p.severed);
    if (found) return found;
    return this.enemyParts.find((p) => p.isCore) ?? this.enemyParts[0];
  }

  private spawnProximityMine(): void {
    if (this.mineMeshes.length >= 3) return;
    const g = new THREE.Group();
    const idx = this.mineMeshes.length;
    const x = (idx - 1) * 1.45;
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.42, 0.14, 12),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 }),
    );
    disc.position.y = 0.07;
    g.add(disc);
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 8),
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: new THREE.Color(0xef4444),
        emissiveIntensity: 2.2,
      }),
    );
    beacon.position.y = 0.16;
    g.add(beacon);
    g.position.set(x, 0, 1.35);
    this.stageRoot.add(g);
    this.mineMeshes.push(g);
  }

  private ensureBarrierWallMesh(): void {
    if (this.barrierMesh) {
      this.barrierMesh.visible = this.barrierHp > 0;
      return;
    }
    const g = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.4 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.85, metalness: 0.05 });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: new THREE.Color(0x0284c7),
      emissiveIntensity: 0.95,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.95, 0.45), steelMat);
    base.position.y = 0.48;
    g.add(base);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(8.9, 0.22, 0.54), snowMat);
    cap.position.y = 1.05;
    g.add(cap);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.09, 0.52), trimMat);
    strip.position.y = 0.72;
    g.add(strip);
    g.position.set(0, 0, 2.85);
    this.stageRoot.add(g);
    this.barrierMesh = g;
  }

  private executeEnemyAttack(attack: EnemyAttackDef): void {
    const alive = this.frontline.filter((h) => !h.ko);
    if (alive.length === 0) return;

    this.enemyVisual?.triggerAttackPose(
      attack.isScreech ? 'screech' : attack.isMelee ? 'melee' : 'ranged',
    );
    this.showBanner(`${this.spec.name} — ${attack.name}`, 1.65);

    // Check Yuka's 3D Proximity Mine auto-trigger on melee lunges!
    if (attack.isMelee && this.mineMeshes.length > 0) {
      const mine = this.mineMeshes.pop()!;
      const mPos = mine.position.clone().add(new THREE.Vector3(0, ARENA_OFFSET_Y + 0.5, 0));
      this.disposeObject3D(mine);
      this.stageRoot.remove(mine);
      this.audio?.onMineBoom();
      this.cameraShake = Math.max(this.cameraShake, 0.36);
      this.spawnIchorBurst(mPos, 18, 0xf97316);

      const core = this.enemyParts.find((p) => p.isCore);
      const mineDmg = 145;
      if (core) core.hp = Math.max(0, core.hp - mineDmg);
      this.enemyStagger = Math.min(this.spec.staggerThreshold, this.enemyStagger + 42);
      this.spawnPopup(`MINE -${mineDmg}!`, '#fb923c', mPos, true);
      this.pushLog(`PROXIMITY MINE triggered on ${attack.name}: ${mineDmg} dmg + heavy stagger!`);
      if (core && core.hp <= 0) {
        this.handleVictory();
        return;
      }
    }

    // Sonic Screech triggers screen distortion shockwave!
    if (attack.isScreech) {
      this.screechShock = 1.0;
      this.cameraShake = Math.max(this.cameraShake, 0.34);
      this.audio?.onScreech();
    } else {
      this.audio?.onHit(Boolean(attack.isAoE));
      this.cameraShake = Math.max(this.cameraShake, attack.isAoE ? 0.24 : 0.14);
    }

    // Raise party Dread (reduced by Illuminated Resolve)
    if (attack.dreadDelta) {
      const dd = this.illuminatedResolve ? Math.round(attack.dreadDelta * 0.45) : attack.dreadDelta;
      this.dread = Math.min(100, this.dread + dd);
    }

    const targets = attack.isAoE
      ? alive
      : [alive[Math.floor(Math.random() * alive.length)]];
    const isBlinded = this.enemyStatuses.includes('blind');
    const phaseMult = this.enemyPhase2 ? 1.2 : 1.0;

    for (const t of targets) {
      const tv = this.heroVisuals.get(t.id);
      const popPos = tv
        ? new THREE.Vector3(tv.root.position.x, ARENA_OFFSET_Y + 2.0, tv.root.position.z)
        : new THREE.Vector3(0, ARENA_OFFSET_Y + 2.0, 5.0);

      // Evade / Blind miss check
      if (t.statuses.includes('evade')) {
        t.statuses = t.statuses.filter((s) => s !== 'evade');
        this.spawnPopup('EVADED', '#c084fc', popPos);
        continue;
      }
      if (isBlinded && Math.random() < 0.36) {
        this.spawnPopup('MISS (BLIND)', '#94a3b8', popPos);
        continue;
      }

      let dmg = Math.max(
        10,
        Math.round((this.spec.baseAtk * attack.power * phaseMult - t.def * 0.42) * (0.9 + Math.random() * 0.2)),
      );
      if (t.statuses.includes('ward')) dmg = Math.round(dmg * 0.65);
      if (t.statuses.includes('defending')) dmg = Math.round(dmg * 0.5);

      // Yuka's physical 3D Barrier Wall absorbs incoming damage first!
      if (this.barrierHp > 0) {
        const absorbed = Math.min(this.barrierHp, dmg);
        this.barrierHp -= absorbed;
        dmg -= absorbed;
        this.audio?.onBarrierHit();
        if (this.barrierHp <= 0 && this.barrierMesh) {
          this.barrierMesh.visible = false;
          this.pushLog('Tactical Barrier Wall shattered absorbing the blow!');
          this.spawnPopup('BARRIER BROKEN', '#38bdf8', new THREE.Vector3(0, ARENA_OFFSET_Y + 1.5, 2.8));
        } else if (dmg === 0) {
          this.spawnPopup(`BLOCKED (${absorbed})`, '#38bdf8', popPos);
          continue;
        }
      }

      t.hp = Math.max(0, t.hp - dmg);
      t.limit = Math.min(100, t.limit + Math.round((dmg / t.maxHp) * 55));
      this.spawnPopup(`-${dmg}`, '#f87171', popPos);

      if (attack.applyStatus) {
        const blockedFear = attack.applyStatus === 'fear' && this.illuminatedResolve;
        if (!blockedFear && !t.statuses.includes(attack.applyStatus)) {
          t.statuses.push(attack.applyStatus);
        }
      }

      if (t.hp <= 0) {
        t.ko = true;
        t.atb = 0;
        this.readyQueue = this.readyQueue.filter((id) => id !== t.id);
        if (this.activeHeroId === t.id) {
          this.activeHeroId = this.readyQueue[0] ?? null;
        }
        this.pushLog(`${t.displayName} has fallen!`);
      }
    }

    this.pushLog(`${this.spec.name} used ${attack.name}.`);
    this.syncHeroSlotPositions();

    // Check Defeat (only when all frontline AND reserve are KO'd; if reserve Nuku is alive, auto-deploy her!)
    const anyFrontAlive = this.frontline.some((h) => !h.ko);
    if (!anyFrontAlive) {
      if (!this.reserve.ko) {
        this.swapWithReserve(this.frontline[0].id);
        this.pushLog(`${this.reserve.displayName} fell — Nuku rushed in from reserve!`);
      } else {
        this.outcome = 'defeat';
        this.showBanner('SQUAD WIPED OUT', 4.0);
        this.pushLog('All operatives have fallen. Regroup at the outpost.');
      }
    }
  }

  private handleVictory(): void {
    this.outcome = 'victory';
    this.enemyCasting = null;
    const severedCount = this.enemyParts.filter((p) => !p.isCore && p.severed).length;
    const severBonusScrap = severedCount * 22;
    this.lootSummary = {
      exp: this.spec.rewardExp + severedCount * 45,
      scrap: this.spec.rewardScrap + severBonusScrap + this.stolenScrap,
      mutagenCores: this.spec.rewardCores + this.stolenCores,
      stolenScrap: this.stolenScrap,
      stolenCores: this.stolenCores,
      severedPartsCount: severedCount,
      stolenWeapon: this.stolenWeapon,
      archetypeName: this.spec.name,
    };
    this.showBanner(`VICTORY — ${this.spec.name} ELIMINATED`, 4.0);
    this.pushLog(`Victory! Earned ${this.lootSummary.exp} EXP & ${this.lootSummary.scrap} Scrap.`);
    this.audio?.onVictory();
  }

  private triggerActionCam(heroPos: THREE.Vector3, duration: number): void {
    this.actionCamTimer = duration;
    this.actionCamPos.set(heroPos.x * 0.72 + (heroPos.x >= 0 ? 1.8 : -1.8), ARENA_OFFSET_Y + 2.35, heroPos.z - 2.9);
    this.actionCamLook.set(heroPos.x * 0.65, ARENA_OFFSET_Y + 1.3, heroPos.z);
  }

  private spawnIchorBurst(worldPos: THREE.Vector3, count: number, colorHex: number): void {
    const localY = worldPos.y - ARENA_OFFSET_Y;
    const geo = new THREE.OctahedronGeometry(0.11, 0);
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(worldPos.x, Math.max(0.2, localY), worldPos.z);
      const a = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.8;
      this.stageRoot.add(m);
      this.ichorParticles.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(a) * spd, 1.8 + Math.random() * 3.2, Math.sin(a) * spd),
        life: 0.45 + Math.random() * 0.35,
      });
    }
  }

  private spawnPopup(text: string, color: string, worldPos: THREE.Vector3, isCrit = false): void {
    this.popups.push({
      id: this.nextPopupId++,
      text,
      color,
      screenX: 50,
      screenY: 42,
      age: 0,
      maxAge: 1.35,
      worldPos: worldPos.clone(),
      isCrit,
    });
    if (this.popups.length > 18) this.popups.shift();
  }

  private showBanner(text: string, duration: number): void {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  private pushLog(line: string): void {
    this.combatLog.unshift(line);
    if (this.combatLog.length > 8) this.combatLog.pop();
  }

  public update(dtRaw: number, elapsed: number, camera: THREE.PerspectiveCamera): void {
    if (!this.active) return;

    // Hit-stop freeze frame on heavy impacts
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dtRaw);
      return;
    }

    const dt = Math.min(dtRaw, 0.05);
    this.screechShock = Math.max(0, this.screechShock - dt * 1.45);
    this.cameraShake = Math.max(0, this.cameraShake - dt * 1.6);
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerText = null;
    }
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) this.muzzleLight.intensity = 0;
    }

    // Update Wait-mode ATB & status ticks when battle is ongoing
    if (this.outcome === 'ongoing' && !this.atbPaused) {
      // Passive Dread rise (Spire Walker pressures fastest!)
      const dreadRate = this.spec.passiveDreadPerSec * (this.illuminatedResolve ? 0.32 : 1.0);
      this.dread = Math.min(100, this.dread + dreadRate * dt);

      // Advance frontline hero ATB bars
      for (const h of this.frontline) {
        if (h.ko || h.atb >= 100) continue;
        const delta = computeAtbDelta({
          baseSpeed: h.spd,
          dt,
          atbPaused: this.atbPaused,
          hasHaste: h.statuses.includes('haste'),
          hasFear: h.statuses.includes('fear'),
          illuminatedResolve: this.illuminatedResolve,
        });
        h.atb = Math.min(100, h.atb + delta);
        if (h.atb >= 100 && !this.readyQueue.includes(h.id)) {
          this.readyQueue.push(h.id);
          if (!this.activeHeroId) {
            this.activeHeroId = h.id;
            this.syncHeroSlotPositions();
          }
        }
      }

      // Periodic Bleed / Poison / Regen tick every 2.8s
      this.dotTickTimer += dt;
      if (this.dotTickTimer >= 2.8) {
        this.dotTickTimer = 0;
        if (this.enemyStatuses.includes('bleed')) {
          const core = this.enemyParts.find((p) => p.isCore);
          if (core && core.hp > 0) {
            const bleedDmg = 34;
            core.hp = Math.max(0, core.hp - bleedDmg);
            this.spawnPopup(`${bleedDmg} BLEED`, '#fb7185', new THREE.Vector3(-0.7, ARENA_OFFSET_Y + 2.6, -4.2));
            if (core.hp <= 0) this.handleVictory();
          }
        }
        for (const h of this.frontline) {
          if (h.ko) continue;
          if (h.statuses.includes('regen')) {
            h.hp = Math.min(h.maxHp, h.hp + 26);
          }
          if (h.statuses.includes('poison')) {
            h.hp = Math.max(1, h.hp - 18);
          }
        }
      }

      // Enemy stagger timer or ATB / Cast Bar progression
      if (this.outcome === 'ongoing') {
        if (this.enemyStaggerTimer > 0) {
          this.enemyStaggerTimer = Math.max(0, this.enemyStaggerTimer - dt);
          if (this.enemyStaggerTimer <= 0) {
            this.enemyStagger = 0;
          }
        } else if (this.enemyCasting) {
          this.enemyCasting.elapsed += dt * (this.enemyStatuses.includes('chill') ? 0.68 : 1.0);
          if (this.enemyCasting.elapsed >= this.enemyCasting.duration) {
            const atk = this.enemyCasting.attack;
            this.enemyCasting = null;
            this.enemyAtb = 0;
            this.executeEnemyAttack(atk);
          }
        } else {
          const eDelta = computeAtbDelta({
            baseSpeed: this.spec.atbSpeed * (this.enemyPhase2 ? 1.24 : 0.82),
            dt,
            atbPaused: this.atbPaused,
            hasChill: this.enemyStatuses.includes('chill'),
          });
          this.enemyAtb = Math.min(100, this.enemyAtb + eDelta);
          if (this.enemyAtb >= 100) {
            const pool = getAvailableEnemyAttacks(this.spec, this.enemyParts);
            const chosen = pool[this.enemyTurnCounter++ % pool.length];
            if (chosen.castSeconds && chosen.castSeconds > 0) {
              this.enemyCasting = { attack: chosen, elapsed: 0, duration: chosen.castSeconds };
              this.pushLog(`WARNING: ${this.spec.name} is charging ${chosen.name}!`);
              this.showBanner(`CHARGING: ${chosen.name}`, 1.6);
            } else {
              this.enemyAtb = 0;
              this.executeEnemyAttack(chosen);
            }
          }
        }
      }
    }

    // Update 3D enemy organic animation & brute footstep micro-shake
    if (this.enemyVisual) {
      const { footstepShake } = this.enemyVisual.update(elapsed, dt, this.enemyStaggerTimer > 0);
      if (footstepShake > 0) this.cameraShake = Math.max(this.cameraShake, footstepShake);
    }

    // Update hero lunges, animal rig animations, and frost breath plumes
    this.frontline.forEach((h, idx) => {
      const vis = this.heroVisuals.get(h.id);
      const slot = HERO_SLOTS[idx];
      if (!vis || !slot) return;
      if (vis.lungeT > 0) {
        vis.lungeT = Math.max(0, vis.lungeT - dt);
        const f = Math.sin((vis.lungeT / 0.55) * Math.PI);
        vis.root.position.set(slot.x * (1 - f * 0.25), h.ko ? -0.42 : f * 0.35, slot.z - f * 2.6);
      } else {
        vis.root.position.set(slot.x, h.ko ? -0.42 : 0, slot.z);
      }
      if (vis.animalRig && vis.animalRig.root.visible) {
        updateAnimalRigAnimation(vis.animalRig, {
          action: vis.lungeT > 0 ? 'attack' : 'idle',
          idleVariant: 0,
          actionTimer: vis.lungeT,
          actionDuration: 0.55,
          elapsed,
          dt,
          moveSpeed: vis.lungeT > 0 ? 5.0 : 0,
          flightAltitude: vis.animalRig.species === 'black-crow' ? 1.1 : 0,
          bankAngle: 0,
        });
      }
      // Subtle animated frost breath plume
      const bp = vis.breathPts.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < bp.count; i++) {
        let bz = bp.getZ(i) + dt * 0.48;
        if (bz > 1.05) bz = 0.22;
        bp.setZ(i, bz);
        bp.setY(i, 1.48 + (bz - 0.22) * 0.24);
      }
      bp.needsUpdate = true;
      vis.breathPts.visible = !h.ko && h.activeForm === 'human';
    });

    // Update shapeshift VFX & ichor bursts
    this.vfxPool.update(dt, elapsed);
    for (let i = this.ichorParticles.length - 1; i >= 0; i--) {
      const p = this.ichorParticles[i];
      p.life -= dt;
      p.vel.y -= 9.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += dt * 7;
      if (p.life <= 0) {
        this.stageRoot.remove(p.mesh);
        this.ichorParticles.splice(i, 1);
      }
    }

    // Swirling battle blizzard snow
    const sp = this.arenaBlizzard.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      let sx = sp.getX(i) + dt * 2.2;
      let sy = sp.getY(i) - dt * 2.6;
      if (sy < 0) sy = 14;
      if (sx > 15) sx = -15;
      sp.setX(i, sx);
      sp.setY(i, sy);
    }
    sp.needsUpdate = true;

    // FFVII Cinematic Camera Choreography
    const targetCamPos = this._partPosScratch;
    const targetLook = this._shakeScratch;
    if (this.entryTimer > 0) {
      this.entryTimer = Math.max(0, this.entryTimer - dt);
      const t = 1 - this.entryTimer / 1.25;
      const angle = -0.95 * (1 - t) + 0.14;
      targetCamPos.set(Math.sin(angle) * 14.5, ARENA_OFFSET_Y + 5.6 - t * 0.9, Math.cos(angle) * 13.8);
      targetLook.set(0, ARENA_OFFSET_Y + 2.1, -2.5);
    } else if (this.actionCamTimer > 0) {
      this.actionCamTimer = Math.max(0, this.actionCamTimer - dt);
      targetCamPos.copy(this.actionCamPos);
      targetLook.copy(this.actionCamLook);
    } else {
      const swayX = Math.sin(elapsed * 0.34) * 1.65;
      const swayY = Math.cos(elapsed * 0.48) * 0.25;
      const bossTall = this.spec.id === 'spire-walker' ? 1.8 : 0;
      targetCamPos.set(2.4 + swayX, ARENA_OFFSET_Y + 5.75 + swayY + bossTall * 0.4, 16.2 + bossTall * 0.7);
      targetLook.set(0, ARENA_OFFSET_Y + 1.15 + bossTall * 0.4, -0.35);
    }

    this.camPosCur.lerp(targetCamPos, Math.min(1, dt * 4.2));
    this.camLookCur.lerp(targetLook, Math.min(1, dt * 5.2));
    camera.position.copy(this.camPosCur);
    if (this.cameraShake > 0.005) {
      camera.position.x += (Math.random() - 0.5) * this.cameraShake * 1.2;
      camera.position.y += (Math.random() - 0.5) * this.cameraShake * 0.9;
    }
    camera.lookAt(this.camLookCur);
    camera.updateMatrixWorld();

    // Project floating damage popups into viewport percentages
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.age += dt;
      if (pop.age >= pop.maxAge) {
        this.popups.splice(i, 1);
        continue;
      }
      this._projScratch.copy(pop.worldPos);
      this._projScratch.y += pop.age * 1.15;
      this._projScratch.project(camera);
      pop.screenX = THREE.MathUtils.clamp((this._projScratch.x * 0.5 + 0.5) * 100, 12, 88);
      pop.screenY = THREE.MathUtils.clamp((-this._projScratch.y * 0.5 + 0.5) * 100, 10, 72);
    }
  }

  public getSnapshot(): BattleUiSnapshot {
    const core = this.enemyParts.find((p) => p.isCore);
    return {
      active: this.active,
      outcome: this.outcome,
      atbPaused: this.atbPaused,
      dread: Math.round(this.dread),
      illuminatedResolve: this.illuminatedResolve,
      activeHeroId: this.activeHeroId,
      readyQueue: [...this.readyQueue],
      frontline: this.frontline.map((h) => ({ ...h, statuses: [...h.statuses] })),
      reserve: this.reserve
        ? { ...this.reserve, statuses: [...this.reserve.statuses] }
        : this.makeHeroState(RESERVE_PARTY_ID, {
            scrap: 0,
            mutagenCores: 0,
            totalExp: 0,
            level: 1,
            secretWeapons: [],
            defeatedAnomalies: 0,
          }),
      enemy: {
        archetypeId: this.spec.id,
        name: this.spec.name,
        subtitle: this.spec.subtitle,
        hp: core?.hp ?? 0,
        maxHp: core?.maxHp ?? this.spec.baseHp,
        atb: Math.round(this.enemyAtb),
        stagger: Math.round(this.enemyStagger),
        staggerMax: this.spec.staggerThreshold,
        staggered: this.enemyStaggerTimer > 0,
        phase2Mutated: this.enemyPhase2,
        statuses: [...this.enemyStatuses],
        parts: this.enemyParts.map((p) => ({ ...p })),
        casting: this.enemyCasting
          ? {
              attackName: this.enemyCasting.attack.name,
              progress: THREE.MathUtils.clamp(
                this.enemyCasting.elapsed / this.enemyCasting.duration,
                0,
                1,
              ),
              isScreech: Boolean(this.enemyCasting.attack.isScreech),
            }
          : null,
      },
      barrierWall: {
        active: this.barrierHp > 0,
        hp: this.barrierHp,
        maxHp: this.barrierMaxHp,
      },
      activeMines: this.mineMeshes.length,
      bannerText: this.bannerText,
      combatLog: [...this.combatLog],
      popups: this.popups.map((p) => ({
        id: p.id,
        text: p.text,
        color: p.color,
        x: p.screenX,
        y: p.screenY,
        alpha: 1 - Math.pow(p.age / p.maxAge, 2),
        isCrit: p.isCrit,
      })),
      lootSummary: this.lootSummary ? { ...this.lootSummary } : null,
    };
  }

  /** Ends battle (ONLY when victory or defeat), restores R2 heroes to RTS, and disposes temporary GPU buffers */
  public exitBattle(): BattleLootSummary | null {
    if (!this.canExit()) return null;
    const loot = this.outcome === 'victory' ? this.lootSummary : null;
    this.restoreRtsHeroes();
    this.cleanupTransientBattleObjects();
    this.active = false;
    this.stageRoot.visible = false;
    return loot;
  }

  private restoreRtsHeroes(): void {
    for (const a of this.attachedRtsHeroes) {
      a.origParent.add(a.group);
      a.group.position.copy(a.origPos);
      a.group.rotation.set(0, a.origRotY, 0);
      a.group.scale.copy(a.origScale);
      a.group.visible = a.origVisible;
      const vis = this.heroVisuals.get(a.id);
      if (vis) vis.fallbackRig.visible = true;
    }
    this.attachedRtsHeroes = [];
  }

  private cleanupTransientBattleObjects(): void {
    if (this.enemyVisual) {
      this.stageRoot.remove(this.enemyVisual.root);
      this.enemyVisual.dispose();
      this.enemyVisual = null;
    }
    if (this.barrierMesh) {
      this.disposeObject3D(this.barrierMesh);
      this.stageRoot.remove(this.barrierMesh);
      this.barrierMesh = null;
    }
    for (const m of this.mineMeshes) {
      this.disposeObject3D(m);
      this.stageRoot.remove(m);
    }
    this.mineMeshes = [];
    for (const p of this.ichorParticles) {
      this.stageRoot.remove(p.mesh);
    }
    this.ichorParticles = [];
  }

  private disposeObject3D(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        const arr = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of arr) m.dispose();
      }
    });
  }

  public dispose(): void {
    this.restoreRtsHeroes();
    this.cleanupTransientBattleObjects();
    this.vfxPool.dispose();
    this.gradientMap.dispose();
    for (const g of this.stageGeos) g.dispose();
    for (const m of this.stageMats) m.dispose();
  }
}
