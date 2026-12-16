import * as THREE from 'three';
import {
  cloneInteractiveConfig,
  createDefaultEntityFx,
  createDefaultInteractiveConfig,
  createEntityFromTemplate,
  LEVEL_ENTITY_CATALOG,
  type BuilderSpawnKind,
  type EditorEntityRuntimeStatus,
  type EditorGizmoMode,
  type EditorTelemetryReport,
  type LevelDesignDocument,
  type LevelEntityRecord,
} from './levelEditorTypes';
import {
  buildCompanionPetMesh,
  createProceduralEntityVisual,
  loadR2MeshReplacement,
  snapWorldGroundY,
  type BuiltEntityVisual,
} from './levelMeshBuilders';
import { applyEntityFxToObject, EntityFxParticlePool, type EmitterSource } from './entityFxManager';
import { getTerrainHeight, isInWater, WATER_LEVEL } from './simulation';
import type { SelectableUnitKind, UnitCommandMode } from './rtsSelection';

interface ManagedEditorEntity {
  record: LevelEntityRecord;
  root: THREE.Group;
  visualHolder: THREE.Group;
  built: BuiltEntityVisual;
  r2Group: THREE.Group | null;
  r2Status: 'procedural' | 'loading' | 'loaded' | 'error';
  r2Error?: string;
  selectionRing: THREE.Mesh;
  // Live RTS / Interactive runtime state
  hp: number;
  maxHp: number;
  destroyed: boolean;
  burningRemaining: number;
  gateOpenProgress: number; // 0 = closed, 1 = open
  humanTriggered: boolean;
  buildProgressSec: number;
  // Movable RTS kinematics (for tanks, vehicles, boats, humans, pets)
  movable: boolean;
  rtsKind: SelectableUnitKind;
  commandMode: UnitCommandMode;
  selected: boolean;
  manualOrder: { x: number; z: number } | null;
  vx: number;
  vz: number;
  facing: number;
  petUpdate?: (elapsed: number, moving: boolean) => void;
  petDispose?: () => void;
}

interface ActiveFireTorchNode {
  id: string;
  x: number;
  y: number;
  z: number;
  remainingSec: number;
  radius: number;
  group: THREE.Group;
  flameMesh: THREE.Mesh;
  light: THREE.PointLight | null;
}

export interface ActorPositionProbe {
  id: string;
  kind: 'human' | 'vehicle' | 'tank' | 'boat';
  x: number;
  z: number;
  label?: string;
}

export interface LevelEditorAudioCallbacks {
  onExplosion: (heavy: boolean) => void;
  onPickup: () => void;
  onGateToggle: () => void;
  onSpawnUnit: () => void;
  onFireIgnite: () => void;
}

/**
 * Pure damage reduction helper for Protector behavior (unit-testable).
 */
export function computeProtectedDamage(
  rawDamage: number,
  targetX: number,
  targetZ: number,
  protectors: ReadonlyArray<{ x: number; z: number; radius: number; reductionPct: number; active: boolean }>,
): number {
  let maxReduction = 0;
  for (const p of protectors) {
    if (!p.active || p.radius <= 0) continue;
    const d = Math.hypot(targetX - p.x, targetZ - p.z);
    if (d <= p.radius) {
      maxReduction = Math.max(maxReduction, p.reductionPct);
    }
  }
  const factor = Math.max(0.1, 1 - Math.min(90, maxReduction) / 100);
  return Math.max(1, Math.round(rawDamage * factor));
}

/**
 * Pure gate authorization helper for Interaction-Vehicles (unit-testable).
 */
export function shouldVehicleGateOpen(
  gateX: number,
  gateZ: number,
  openDistance: number,
  allowedKinds: ReadonlyArray<'vehicle' | 'tank' | 'boat'>,
  actors: ReadonlyArray<ActorPositionProbe>,
  forcedOpenByButton = false,
): boolean {
  if (forcedOpenByButton) return true;
  for (const a of actors) {
    if (a.kind === 'human') continue;
    if (!allowedKinds.includes(a.kind)) continue;
    if (Math.hypot(a.x - gateX, a.z - gateZ) <= openDistance) {
      return true;
    }
  }
  return false;
}

export class LevelEditorEngine {
  public readonly root = new THREE.Group();
  private readonly entitiesGroup = new THREE.Group();
  private readonly firesGroup = new THREE.Group();
  private readonly gizmoGroup = new THREE.Group();
  private readonly particlePool: EntityFxParticlePool;

  private readonly managed = new Map<string, ManagedEditorEntity>();
  private readonly spawnedRuntimeIds = new Set<string>();
  private readonly activeFires: ActiveFireTorchNode[] = [];
  private readonly buttonForcedOpenGates = new Set<string>();

  private selectedEntityId: string | null = null;
  private gizmoMode: EditorGizmoMode = 'translate';
  private editorActive = false;

  // 3D Gizmo handles
  private readonly gizmoHandles: Array<{
    axis: 'x' | 'y' | 'z' | 'rotY' | 'scale';
    mesh: THREE.Mesh;
  }> = [];
  private activeGizmoAxis: 'x' | 'y' | 'z' | 'rotY' | 'scale' | null = null;
  private readonly dragStartGround = new THREE.Vector3();
  private readonly dragStartPos = new THREE.Vector3();
  private dragStartRotY = 0;
  private dragStartScale = 1;

  // Scratch math
  private readonly _raycaster = new THREE.Raycaster();
  private readonly _ndc = new THREE.Vector2();
  private readonly _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly _hitVec = new THREE.Vector3();
  private readonly _emitterCache: EmitterSource[] = [];

  private recentEventText: string | null = null;
  private recentEventTimer = 0;
  private scrapBonusDelta = 0;
  private coreBonusDelta = 0;

  // Shared procedural fire geometry/material
  private readonly fireConeGeo = new THREE.ConeGeometry(0.45, 1.5, 8);
  private readonly fireConeMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.88,
  });
  private readonly selRingGeo = new THREE.RingGeometry(1.45, 1.72, 28);
  private readonly selRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  constructor(
    private readonly isSoftwareGl: boolean,
    private readonly audio?: LevelEditorAudioCallbacks,
  ) {
    this.root.name = 'level-editor-root';
    this.entitiesGroup.name = 'level-editor-entities';
    this.firesGroup.name = 'level-editor-fires';
    this.gizmoGroup.name = 'level-editor-gizmo';

    this.selRingGeo.rotateX(-Math.PI * 0.5);
    this.fireConeGeo.translate(0, 0.75, 0);

    this.particlePool = new EntityFxParticlePool(isSoftwareGl);
    this.root.add(this.entitiesGroup, this.firesGroup, this.gizmoGroup, this.particlePool.group);
    this.buildGizmo();
  }

  private buildGizmo(): void {
    this.gizmoGroup.visible = false;
    const makeArrow = (axis: 'x' | 'y' | 'z', color: number, rotZ: number, rotX: number) => {
      const grp = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 });
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.2, 8), mat);
      shaft.position.y = 1.1;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.55, 10), mat);
      tip.position.y = 2.35;
      grp.add(shaft, tip);
      grp.rotation.z = rotZ;
      grp.rotation.x = rotX;
      shaft.userData.__gizmoAxis = axis;
      tip.userData.__gizmoAxis = axis;
      shaft.renderOrder = 30;
      tip.renderOrder = 30;
      this.gizmoHandles.push({ axis, mesh: shaft }, { axis, mesh: tip });
      this.gizmoGroup.add(grp);
    };

    makeArrow('x', 0xef4444, -Math.PI * 0.5, 0);
    makeArrow('y', 0x22c55e, 0, 0);
    makeArrow('z', 0x38bdf8, 0, Math.PI * 0.5);

    const rotMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      side: THREE.DoubleSide,
      depthTest: false,
      transparent: true,
      opacity: 0.85,
    });
    const rotRing = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.075, 8, 32), rotMat);
    rotRing.rotation.x = Math.PI * 0.5;
    rotRing.position.y = 0.25;
    rotRing.userData.__gizmoAxis = 'rotY';
    rotRing.renderOrder = 30;
    this.gizmoHandles.push({ axis: 'rotY', mesh: rotRing });
    this.gizmoGroup.add(rotRing);

    const scaleMat = new THREE.MeshBasicMaterial({ color: 0xe879f9, depthTest: false });
    const scaleBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), scaleMat);
    scaleBox.position.set(0, 2.85, 0);
    scaleBox.userData.__gizmoAxis = 'scale';
    scaleBox.renderOrder = 31;
    this.gizmoHandles.push({ axis: 'scale', mesh: scaleBox });
    this.gizmoGroup.add(scaleBox);
  }

  private syncGizmoTransform(): void {
    if (!this.editorActive || !this.selectedEntityId) {
      this.gizmoGroup.visible = false;
      return;
    }
    const ent = this.managed.get(this.selectedEntityId);
    if (!ent) {
      this.gizmoGroup.visible = false;
      return;
    }
    this.gizmoGroup.visible = true;
    this.gizmoGroup.position.copy(ent.root.position);
    this.gizmoGroup.position.y += 0.35;

    for (const h of this.gizmoHandles) {
      if (h.axis === 'x' || h.axis === 'y' || h.axis === 'z') {
        h.mesh.visible = this.gizmoMode === 'translate';
      } else if (h.axis === 'rotY') {
        h.mesh.visible = this.gizmoMode === 'rotate';
      } else if (h.axis === 'scale') {
        h.mesh.visible = this.gizmoMode === 'scale';
      }
    }
  }

  public setEditorMode(active: boolean): void {
    this.editorActive = active;
    if (active) {
      // Clear runtime fires & temporary Play Test spawns when returning to Edit mode
      this.clearRuntimeStateForEdit();
    }
    this.syncGizmoTransform();
  }

  public setGizmoMode(mode: EditorGizmoMode): void {
    this.gizmoMode = mode;
    this.syncGizmoTransform();
  }

  public getSelectedEntityId(): string | null {
    return this.selectedEntityId;
  }

  public selectEntity(id: string | null): void {
    this.selectedEntityId = id;
    for (const [eid, ent] of this.managed) {
      const sel = eid === id;
      ent.selectionRing.visible = sel || ent.selected;
    }
    this.syncGizmoTransform();
  }

  public loadDocument(doc: LevelDesignDocument): void {
    this.clearAllEntities();
    for (const rec of doc.entities) {
      this.addOrUpdateEntityRecord(rec);
    }
    if (this.selectedEntityId && !this.managed.has(this.selectedEntityId)) {
      this.selectedEntityId = doc.entities[0]?.id ?? null;
    }
    this.syncGizmoTransform();
  }

  public clearAllEntities(): void {
    this.clearFires();
    this.buttonForcedOpenGates.clear();
    this.spawnedRuntimeIds.clear();
    for (const ent of this.managed.values()) {
      this.entitiesGroup.remove(ent.root);
      ent.built.dispose();
      ent.petDispose?.();
    }
    this.managed.clear();
    this.selectedEntityId = null;
    this.syncGizmoTransform();
  }

  private clearRuntimeStateForEdit(): void {
    this.clearFires();
    this.buttonForcedOpenGates.clear();
    for (const id of Array.from(this.spawnedRuntimeIds)) {
      this.removeEntity(id);
    }
    this.spawnedRuntimeIds.clear();

    for (const ent of this.managed.values()) {
      ent.destroyed = false;
      ent.burningRemaining = 0;
      ent.humanTriggered = false;
      ent.record.interactive.interactionHuman.triggered = false;
      ent.buildProgressSec = 0;
      ent.hp = ent.record.interactive.destructible.maxHp;
      ent.record.interactive.destructible.hp = ent.hp;
      ent.gateOpenProgress = ent.record.interactive.interactionVehicle.isOpen ? 1 : 0;
      ent.visualHolder.visible = true;
      ent.root.position.set(ent.record.position[0], ent.record.position[1], ent.record.position[2]);
      ent.root.rotation.y = ent.record.rotationY;
      ent.root.scale.setScalar(ent.record.scale);
      ent.manualOrder = null;
      ent.commandMode = 'patrol';
      ent.selected = false;
      ent.selectionRing.visible = ent.record.id === this.selectedEntityId;
    }
  }

  public exportDocumentMeta(baseDoc: LevelDesignDocument): LevelDesignDocument {
    const entities: LevelEntityRecord[] = [];
    for (const ent of this.managed.values()) {
      if (this.spawnedRuntimeIds.has(ent.record.id)) continue;
      entities.push({
        ...ent.record,
        position: [
          Number(ent.record.position[0].toFixed(2)),
          Number(ent.record.position[1].toFixed(2)),
          Number(ent.record.position[2].toFixed(2)),
        ],
        fx: { ...ent.record.fx },
        interactive: cloneInteractiveConfig(ent.record.interactive),
      });
    }
    return {
      ...baseDoc,
      updatedAt: new Date().toISOString(),
      entities,
    };
  }

  public addOrUpdateEntityRecord(rec: LevelEntityRecord, isRuntimeSpawn = false): LevelEntityRecord {
    const existing = this.managed.get(rec.id);
    if (existing) {
      const prevUrl = existing.record.r2ModelUrl;
      existing.record = {
        ...rec,
        position: [...rec.position] as [number, number, number],
        fx: { ...rec.fx },
        interactive: cloneInteractiveConfig(rec.interactive),
      };
      existing.root.position.set(rec.position[0], rec.position[1], rec.position[2]);
      existing.root.rotation.y = rec.rotationY;
      existing.root.scale.setScalar(rec.scale);
      existing.hp = rec.interactive.destructible.hp;
      existing.maxHp = rec.interactive.destructible.maxHp;

      if (existing.built.protectorRing) {
        existing.built.protectorRing.visible = rec.interactive.protector.enabled;
        const rad = Math.max(1.5, rec.interactive.protector.defenseRadius);
        existing.built.protectorRing.scale.set(rad, 1, rad);
      }

      if (rec.r2ModelUrl.trim() && rec.r2ModelUrl.trim() !== prevUrl.trim()) {
        void this.applyR2MeshReplacement(rec.id, rec.r2ModelUrl);
      } else if (!rec.r2ModelUrl.trim() && existing.r2Group) {
        existing.visualHolder.remove(existing.r2Group);
        existing.r2Group = null;
        existing.built.visualRoot.visible = true;
        existing.r2Status = 'procedural';
        existing.r2Error = undefined;
      }

      const targetObj = existing.r2Group ?? existing.built.visualRoot;
      applyEntityFxToObject(targetObj, existing.record.fx);
      this.syncGizmoTransform();
      return existing.record;
    }

    const root = new THREE.Group();
    root.name = `editor-ent-${rec.id}`;
    root.userData.__editorEntityId = rec.id;
    root.position.set(rec.position[0], rec.position[1], rec.position[2]);
    root.rotation.y = rec.rotationY;
    root.scale.setScalar(rec.scale);

    const visualHolder = new THREE.Group();
    const built = createProceduralEntityVisual(rec, this.isSoftwareGl);
    visualHolder.add(built.visualRoot);
    root.add(visualHolder);

    const selectionRing = new THREE.Mesh(this.selRingGeo, this.selRingMat);
    selectionRing.position.y = 0.09;
    selectionRing.visible = false;
    root.add(selectionRing);

    const isMovable =
      rec.category === 'vehicles' ||
      rec.category === 'tanks' ||
      rec.category === 'boats' ||
      rec.category === 'humans';
    const rtsKind: SelectableUnitKind =
      rec.category === 'boats' ? 'boat' : rec.category === 'humans' ? 'human' : 'vehicle';

    const ent: ManagedEditorEntity = {
      record: {
        ...rec,
        position: [...rec.position] as [number, number, number],
        fx: { ...rec.fx },
        interactive: cloneInteractiveConfig(rec.interactive),
      },
      root,
      visualHolder,
      built,
      r2Group: null,
      r2Status: 'procedural',
      selectionRing,
      hp: rec.interactive.destructible.hp,
      maxHp: rec.interactive.destructible.maxHp,
      destroyed: false,
      burningRemaining: 0,
      gateOpenProgress: rec.interactive.interactionVehicle.isOpen ? 1 : 0,
      humanTriggered: rec.interactive.interactionHuman.triggered,
      buildProgressSec: 0,
      movable: isMovable,
      rtsKind,
      commandMode: 'patrol',
      selected: false,
      manualOrder: null,
      vx: 0,
      vz: 0,
      facing: rec.rotationY,
    };

    root.traverse((obj) => {
      obj.userData.__editorEntityId = rec.id;
    });

    this.managed.set(rec.id, ent);
    this.entitiesGroup.add(root);
    if (isRuntimeSpawn) {
      this.spawnedRuntimeIds.add(rec.id);
    }

    applyEntityFxToObject(built.visualRoot, ent.record.fx);
    if (rec.r2ModelUrl.trim()) {
      void this.applyR2MeshReplacement(rec.id, rec.r2ModelUrl);
    }

    return ent.record;
  }

  public async applyR2MeshReplacement(entityId: string, url: string): Promise<void> {
    const ent = this.managed.get(entityId);
    if (!ent) return;
    const trimmed = url.trim();
    ent.record.r2ModelUrl = trimmed;

    if (!trimmed) {
      if (ent.r2Group) {
        ent.visualHolder.remove(ent.r2Group);
        ent.r2Group = null;
      }
      ent.built.visualRoot.visible = true;
      ent.r2Status = 'procedural';
      ent.r2Error = undefined;
      return;
    }

    ent.r2Status = 'loading';
    ent.r2Error = undefined;
    try {
      const loadedGroup = await loadR2MeshReplacement(trimmed);
      if (!this.managed.has(entityId)) return;
      if (ent.r2Group) {
        ent.visualHolder.remove(ent.r2Group);
      }
      loadedGroup.traverse((o) => {
        o.userData.__editorEntityId = entityId;
      });
      ent.r2Group = loadedGroup;
      ent.built.visualRoot.visible = false;
      ent.visualHolder.add(loadedGroup);
      ent.r2Status = 'loaded';
      applyEntityFxToObject(loadedGroup, ent.record.fx);
      this.announceEvent(`Loaded R2 GLB mesh for ${ent.record.label}`);
    } catch (err) {
      if (!this.managed.has(entityId)) return;
      ent.r2Status = 'error';
      ent.r2Error = err instanceof Error ? err.message : 'Failed to load R2 GLB.';
      ent.built.visualRoot.visible = true;
    }
  }

  public removeEntity(id: string): void {
    const ent = this.managed.get(id);
    if (!ent) return;
    this.entitiesGroup.remove(ent.root);
    ent.built.dispose();
    ent.petDispose?.();
    this.managed.delete(id);
    if (this.selectedEntityId === id) {
      this.selectedEntityId = null;
      this.syncGizmoTransform();
    }
  }

  public duplicateEntity(id: string): LevelEntityRecord | null {
    const ent = this.managed.get(id);
    if (!ent) return null;
    const copyId = `${ent.record.templateId}-${Math.random().toString(36).slice(2, 7)}`;
    const x = ent.record.position[0] + 3.2;
    const z = ent.record.position[2] + 2.4;
    const tpl = LEVEL_ENTITY_CATALOG.find((t) => t.templateId === ent.record.templateId);
    const y = snapWorldGroundY(x, z, tpl?.waterOnly);
    const cloned: LevelEntityRecord = {
      ...ent.record,
      id: copyId,
      label: `${ent.record.label} Copy`,
      position: [Number(x.toFixed(2)), Number(y.toFixed(2)), Number(z.toFixed(2))],
      fx: { ...ent.record.fx },
      interactive: cloneInteractiveConfig(ent.record.interactive),
    };
    this.addOrUpdateEntityRecord(cloned);
    this.selectEntity(copyId);
    return cloned;
  }

  public spawnAtPoint(templateId: string, x: number, z: number): LevelEntityRecord | null {
    const tpl = LEVEL_ENTITY_CATALOG.find((t) => t.templateId === templateId);
    if (!tpl) return null;
    const y = snapWorldGroundY(x, z, tpl.waterOnly);
    const rec = createEntityFromTemplate(tpl, [x, y, z]);
    this.addOrUpdateEntityRecord(rec);
    this.selectEntity(rec.id);
    this.announceEvent(`Placed ${tpl.label}`);
    return rec;
  }

  // ---- Interactive Editor Viewport Pointer Handlers ----

  public handleEditorPointerDown(
    ndcX: number,
    ndcY: number,
    camera: THREE.Camera,
    armedTemplateId: string | null,
  ): { hitEntityId: string | null; placed: LevelEntityRecord | null; startedGizmoDrag: boolean } {
    this._ndc.set(ndcX, ndcY);
    this._raycaster.setFromCamera(this._ndc, camera);

    // 1. Check 3D Gizmo handles first
    if (this.selectedEntityId && this.gizmoGroup.visible) {
      const visibleHandles = this.gizmoHandles.filter((h) => h.mesh.visible).map((h) => h.mesh);
      const gizHits = this._raycaster.intersectObjects(visibleHandles, false);
      if (gizHits.length > 0) {
        const axis = gizHits[0].object.userData.__gizmoAxis as 'x' | 'y' | 'z' | 'rotY' | 'scale';
        const ent = this.managed.get(this.selectedEntityId);
        if (ent && axis) {
          this.activeGizmoAxis = axis;
          this.dragStartPos.copy(ent.root.position);
          this.dragStartRotY = ent.record.rotationY;
          this.dragStartScale = ent.record.scale;
          this._plane.set(new THREE.Vector3(0, 1, 0), -ent.root.position.y);
          this._raycaster.ray.intersectPlane(this._plane, this.dragStartGround);
          return { hitEntityId: this.selectedEntityId, placed: null, startedGizmoDrag: true };
        }
      }
    }

    // 2. Check existing placed entities
    const roots = Array.from(this.managed.values()).map((m) => m.root);
    const entHits = this._raycaster.intersectObjects(roots, true);
    if (entHits.length > 0) {
      const hitId = entHits[0].object.userData.__editorEntityId as string | undefined;
      if (hitId && this.managed.has(hitId)) {
        this.selectEntity(hitId);
        return { hitEntityId: hitId, placed: null, startedGizmoDrag: false };
      }
    }

    // 3. Place armed template onto terrain/water plane
    if (armedTemplateId) {
      this._plane.set(new THREE.Vector3(0, 1, 0), -WATER_LEVEL);
      if (this._raycaster.ray.intersectPlane(this._plane, this._hitVec)) {
        const gx = THREE.MathUtils.clamp(this._hitVec.x, -68, 68);
        const gz = THREE.MathUtils.clamp(this._hitVec.z, -68, 68);
        const placed = this.spawnAtPoint(armedTemplateId, gx, gz);
        return { hitEntityId: placed?.id ?? null, placed, startedGizmoDrag: false };
      }
    }

    this.selectEntity(null);
    return { hitEntityId: null, placed: null, startedGizmoDrag: false };
  }

  public handleEditorPointerMove(ndcX: number, ndcY: number, camera: THREE.Camera): LevelEntityRecord | null {
    if (!this.activeGizmoAxis || !this.selectedEntityId) return null;
    const ent = this.managed.get(this.selectedEntityId);
    if (!ent) return null;

    this._ndc.set(ndcX, ndcY);
    this._raycaster.setFromCamera(this._ndc, camera);
    this._plane.set(new THREE.Vector3(0, 1, 0), -this.dragStartPos.y);
    if (!this._raycaster.ray.intersectPlane(this._plane, this._hitVec)) return null;

    const dx = this._hitVec.x - this.dragStartGround.x;
    const dz = this._hitVec.z - this.dragStartGround.z;

    if (this.activeGizmoAxis === 'x') {
      const nx = THREE.MathUtils.clamp(this.dragStartPos.x + dx, -68, 68);
      ent.record.position[0] = Number(nx.toFixed(2));
      ent.root.position.x = nx;
    } else if (this.activeGizmoAxis === 'z') {
      const nz = THREE.MathUtils.clamp(this.dragStartPos.z + dz, -68, 68);
      ent.record.position[2] = Number(nz.toFixed(2));
      ent.root.position.z = nz;
    } else if (this.activeGizmoAxis === 'y') {
      const ny = THREE.MathUtils.clamp(this.dragStartPos.y - dz * 0.45, -1, 18);
      ent.record.position[1] = Number(ny.toFixed(2));
      ent.root.position.y = ny;
    } else if (this.activeGizmoAxis === 'rotY') {
      const ry = this.dragStartRotY + dx * 0.35;
      ent.record.rotationY = Number(ry.toFixed(3));
      ent.root.rotation.y = ry;
    } else if (this.activeGizmoAxis === 'scale') {
      const sc = THREE.MathUtils.clamp(this.dragStartScale + (dx - dz) * 0.14, 0.35, 3.2);
      ent.record.scale = Number(sc.toFixed(2));
      ent.root.scale.setScalar(sc);
    }
    this.syncGizmoTransform();
    return ent.record;
  }

  public handleEditorPointerUp(): void {
    this.activeGizmoAxis = null;
  }

  public isDraggingGizmo(): boolean {
    return this.activeGizmoAxis !== null;
  }

  // ---- Interactive Gameplay Actions (Play Test / Live RTS) ----

  public getSpawnFlagPositions(): Array<{
    kind: NonNullable<LevelEntityRecord['spawnFlagKind']>;
    x: number;
    y: number;
    z: number;
    rotationY: number;
  }> {
    const out: Array<{
      kind: NonNullable<LevelEntityRecord['spawnFlagKind']>;
      x: number;
      y: number;
      z: number;
      rotationY: number;
    }> = [];
    for (const ent of this.managed.values()) {
      if (ent.record.category === 'spawn-flags' && ent.record.spawnFlagKind) {
        out.push({
          kind: ent.record.spawnFlagKind,
          x: ent.root.position.x,
          y: ent.root.position.y,
          z: ent.root.position.z,
          rotationY: ent.record.rotationY,
        });
      }
    }
    return out;
  }

  public damageEntity(entityId: string, rawDamage: number): boolean {
    const ent = this.managed.get(entityId);
    if (!ent || ent.destroyed || !ent.record.interactive.destructible.enabled) return false;

    const protectors = this.collectProtectorZones();
    const dmg = computeProtectedDamage(rawDamage, ent.root.position.x, ent.root.position.z, protectors);
    ent.hp = Math.max(0, ent.hp - dmg);
    ent.record.interactive.destructible.hp = ent.hp;

    if (ent.hp <= 0) {
      ent.destroyed = true;
      ent.visualHolder.visible = false;
      this.audio?.onExplosion(true);
      this.announceEvent(`${ent.record.label} destroyed!`);

      // Spawn shatter particles
      for (let i = 0; i < 16; i++) {
        this.particlePool.spawnSingle(
          ent.root.position.x,
          ent.root.position.y + 0.5,
          ent.root.position.z,
          'diesel-smoke',
          '#cbd5e1',
          1.4,
          1.4,
        );
      }

      // Trigger Fireable real fire torch upon destruction
      const f = ent.record.interactive.fireable;
      if (f.enabled && (f.triggerOn === 'destruction' || f.triggerOn === 'both')) {
        this.igniteRealFireAt(
          ent.root.position.x,
          ent.root.position.y,
          ent.root.position.z,
          f.burnDurationSec,
          f.flameRadius,
        );
      }
      return true;
    } else {
      this.audio?.onExplosion(false);
    }
    return false;
  }

  public strikeFirstDestructible(): boolean {
    for (const ent of this.managed.values()) {
      if (!ent.destroyed && ent.record.interactive.destructible.enabled) {
        return this.damageEntity(ent.record.id, Math.max(85, ent.maxHp * 0.45));
      }
    }
    return false;
  }

  public igniteRealFireAt(x: number, y: number, z: number, durationSec = 18, radius = 5.5): void {
    if (this.activeFires.length >= (this.isSoftwareGl ? 6 : 14)) {
      const oldest = this.activeFires.shift();
      if (oldest) {
        this.firesGroup.remove(oldest.group);
        if (oldest.light) oldest.light.dispose();
      }
    }

    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    const flameMesh = new THREE.Mesh(this.fireConeGeo, this.fireConeMat);
    grp.add(flameMesh);

    const light = this.isSoftwareGl ? null : new THREE.PointLight(0xff6b21, 3.2, radius * 2.2, 1.4);
    if (light) {
      light.position.y = 1.4;
      grp.add(light);
    }

    this.firesGroup.add(grp);
    this.activeFires.push({
      id: `fire-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      x,
      y,
      z,
      remainingSec: durationSec,
      radius,
      group: grp,
      flameMesh,
      light,
    });
    this.audio?.onFireIgnite();
    this.announceEvent('Fireable impact ignited a thermal blaze!');
  }

  private clearFires(): void {
    for (const f of this.activeFires) {
      this.firesGroup.remove(f.group);
      if (f.light) f.light.dispose();
    }
    this.activeFires.length = 0;
  }

  public triggerBuilderNow(builderId: string): LevelEntityRecord | null {
    const builder = this.managed.get(builderId);
    if (!builder || builder.destroyed || !builder.record.interactive.builder.enabled) return null;

    const cfg = builder.record.interactive.builder;
    const angle = builder.record.rotationY + (Math.random() - 0.5) * 0.7;
    const dist = Math.max(3.8, cfg.rallyOffset);
    let sx = builder.root.position.x + Math.sin(angle) * dist;
    let sz = builder.root.position.z + Math.cos(angle) * dist;

    if (cfg.spawnKind === 'boat' || cfg.spawnKind === 'pet-dolphin') {
      // Shift into river/lake basin if dry ground
      if (!isInWater(sx, sz)) {
        sz = Math.max(12, sz);
        sx = 0;
      }
    }
    const sy = snapWorldGroundY(sx, sz, cfg.spawnKind === 'boat' || cfg.spawnKind === 'pet-dolphin');

    // Companion Pets (Wolf, Crow, Dolphin)
    if (cfg.spawnKind === 'pet-wolf' || cfg.spawnKind === 'pet-crow' || cfg.spawnKind === 'pet-dolphin') {
      const petId = `${cfg.spawnKind}-${Math.random().toString(36).slice(2, 7)}`;
      const petRig = buildCompanionPetMesh(cfg.spawnKind);
      const petLabel =
        cfg.spawnKind === 'pet-wolf'
          ? 'Frosthold Companion Wolf'
          : cfg.spawnKind === 'pet-crow'
            ? 'Frosthold Storm Crow'
            : 'Frosthold Ice Dolphin';
      const rec: LevelEntityRecord = {
        id: petId,
        templateId: cfg.spawnKind,
        category: 'humans',
        label: petLabel,
        position: [sx, sy, sz],
        rotationY: angle,
        scale: 1,
        r2ModelUrl: '',
        fx: createDefaultEntityFx({ accentColor: '#a855f7' }),
        interactive: createDefaultInteractiveConfig({
          destructible: { enabled: true, maxHp: 150, hp: 150 },
        }),
      };

      const root = new THREE.Group();
      root.position.set(sx, sy, sz);
      root.rotation.y = angle;
      root.add(petRig.root);
      const selRing = new THREE.Mesh(this.selRingGeo, this.selRingMat);
      selRing.position.y = 0.08;
      selRing.visible = false;
      root.add(selRing);

      this.managed.set(petId, {
        record: rec,
        root,
        visualHolder: petRig.root,
        built: { visualRoot: petRig.root, dispose: () => petRig.dispose() },
        r2Group: null,
        r2Status: 'procedural',
        selectionRing: selRing,
        hp: 150,
        maxHp: 150,
        destroyed: false,
        burningRemaining: 0,
        gateOpenProgress: 0,
        humanTriggered: false,
        buildProgressSec: 0,
        movable: true,
        rtsKind: 'human',
        commandMode: 'patrol',
        selected: false,
        manualOrder: null,
        vx: 0,
        vz: 0,
        facing: angle,
        petUpdate: petRig.update,
        petDispose: petRig.dispose,
      });
      this.entitiesGroup.add(root);
      this.spawnedRuntimeIds.add(petId);
      this.audio?.onSpawnUnit();
      this.announceEvent(`${builder.record.label} trained ${petLabel}!`);
      return rec;
    }

    const templateMap: Record<'tank' | 'boat' | 'vehicle' | 'human', string> = {
      tank: 'tank-frostfang',
      boat: 'boat-ice-cutter',
      vehicle: 'veh-ravager',
      human: 'human-rifleman',
    };
    const spawnTplId = templateMap[cfg.spawnKind as 'tank' | 'boat' | 'vehicle' | 'human'];
    const tpl = LEVEL_ENTITY_CATALOG.find((t) => t.templateId === spawnTplId);
    if (!tpl) return null;

    const spawnedId = `built-${tpl.templateId}-${Math.random().toString(36).slice(2, 7)}`;
    const rec = createEntityFromTemplate(tpl, [sx, sy, sz], spawnedId);
    rec.rotationY = angle;
    this.addOrUpdateEntityRecord(rec, true);
    this.audio?.onSpawnUnit();
    this.announceEvent(`${builder.record.label} built ${tpl.label}!`);
    return rec;
  }

  public triggerHumanInteraction(entityId: string): void {
    const ent = this.managed.get(entityId);
    if (!ent || ent.destroyed || !ent.record.interactive.interactionHuman.enabled) return;
    const h = ent.record.interactive.interactionHuman;
    if (h.triggered && h.actionKind !== 'push-button') return;

    if (h.actionKind === 'push-button') {
      h.triggered = !h.triggered;
      ent.humanTriggered = h.triggered;
      // Toggle linked entity OR all Vehicle Gates / Builders
      let linkedAny = false;
      for (const target of this.managed.values()) {
        if (h.targetEntityId && target.record.id !== h.targetEntityId) continue;
        if (target.record.interactive.interactionVehicle.enabled) {
          if (h.triggered) this.buttonForcedOpenGates.add(target.record.id);
          else this.buttonForcedOpenGates.delete(target.record.id);
          linkedAny = true;
        } else if (target.record.interactive.builder.enabled && h.targetEntityId) {
          this.triggerBuilderNow(target.record.id);
          linkedAny = true;
        }
      }
      this.audio?.onGateToggle();
      this.announceEvent(
        linkedAny
          ? `Button toggled ${h.triggered ? 'ON' : 'OFF'} (linked gates/builders)`
          : `Button pressed (+${h.rewardAmount} Scrap)`,
      );
      if (!linkedAny) this.scrapBonusDelta += h.rewardAmount;
    } else if (h.actionKind === 'pickup-food') {
      h.triggered = true;
      ent.humanTriggered = true;
      ent.visualHolder.visible = false;
      this.scrapBonusDelta += Math.round(h.rewardAmount);
      this.audio?.onPickup();
      this.announceEvent(`Squad collected Rations (+${h.rewardAmount} Scrap / Field Heal)`);
    } else if (h.actionKind === 'pickup-ammo') {
      h.triggered = true;
      ent.humanTriggered = true;
      ent.visualHolder.visible = false;
      this.scrapBonusDelta += Math.round(h.rewardAmount);
      this.audio?.onPickup();
      this.announceEvent(`Picked up Heavy Ammo (+${h.rewardAmount} Scrap)`);
    } else if (h.actionKind === 'pickup-secret') {
      h.triggered = true;
      ent.humanTriggered = true;
      ent.visualHolder.visible = false;
      this.coreBonusDelta += Math.max(1, Math.round(h.rewardAmount));
      this.audio?.onPickup();
      this.announceEvent(`Decoded Secret Relic (+${Math.max(1, Math.round(h.rewardAmount))} Mutagen Core)`);
    }
  }

  // ---- RTS Selectable Interface for Placed Movable Units & Tanks ----

  public getSelectableProxies(): Array<{
    id: string;
    label: string;
    kind: SelectableUnitKind;
    subType: string;
    x: number;
    y: number;
    z: number;
    commandMode: UnitCommandMode;
    selected: boolean;
    object: THREE.Object3D;
  }> {
    const out: Array<{
      id: string;
      label: string;
      kind: SelectableUnitKind;
      subType: string;
      x: number;
      y: number;
      z: number;
      commandMode: UnitCommandMode;
      selected: boolean;
      object: THREE.Object3D;
    }> = [];
    for (const ent of this.managed.values()) {
      if (ent.destroyed || !ent.movable) continue;
      out.push({
        id: ent.record.id,
        label: ent.record.label,
        kind: ent.rtsKind,
        subType: ent.record.category === 'tanks' ? 'Heavy Tank' : ent.record.category,
        x: ent.root.position.x,
        y: ent.root.position.y,
        z: ent.root.position.z,
        commandMode: ent.commandMode,
        selected: ent.selected,
        object: ent.root,
      });
    }
    return out;
  }

  public setMovableSelected(id: string, selected: boolean): void {
    const ent = this.managed.get(id);
    if (!ent || !ent.movable) return;
    ent.selected = selected;
    ent.selectionRing.visible = selected || (this.editorActive && this.selectedEntityId === id);
  }

  public issueMovableOrder(id: string, x: number, z: number): boolean {
    const ent = this.managed.get(id);
    if (!ent || !ent.movable || ent.destroyed) return false;
    ent.manualOrder = { x, z };
    ent.commandMode = 'move';
    return true;
  }

  public commandMovableMode(id: string, mode: 'patrol' | 'hold'): void {
    const ent = this.managed.get(id);
    if (!ent || !ent.movable) return;
    ent.commandMode = mode;
    if (mode === 'hold') ent.manualOrder = null;
  }

  // ---- Helpers & Per-Frame Update ----

  private collectProtectorZones(): Array<{
    x: number;
    z: number;
    radius: number;
    reductionPct: number;
    active: boolean;
  }> {
    const zones: Array<{ x: number; z: number; radius: number; reductionPct: number; active: boolean }> = [];
    for (const ent of this.managed.values()) {
      const p = ent.record.interactive.protector;
      if (!ent.destroyed && p.enabled) {
        zones.push({
          x: ent.root.position.x,
          z: ent.root.position.z,
          radius: p.defenseRadius,
          reductionPct: p.damageReductionPct,
          active: true,
        });
      }
    }
    return zones;
  }

  private announceEvent(text: string): void {
    this.recentEventText = text;
    this.recentEventTimer = 4.0;
  }

  public consumeResourceDeltas(): { scrap: number; cores: number } {
    const out = { scrap: this.scrapBonusDelta, cores: this.coreBonusDelta };
    this.scrapBonusDelta = 0;
    this.coreBonusDelta = 0;
    return out;
  }

  public update(
    dt: number,
    elapsed: number,
    externalActors: ReadonlyArray<ActorPositionProbe>,
    isRtsPlaying: boolean,
  ): void {
    if (this.recentEventTimer > 0) {
      this.recentEventTimer = Math.max(0, this.recentEventTimer - dt);
      if (this.recentEventTimer === 0) this.recentEventText = null;
    }

    // Build unified actor probe list (world squad/vehicles/boats + placed movable units/tanks)
    const allActors: ActorPositionProbe[] = [...externalActors];
    for (const ent of this.managed.values()) {
      if (ent.destroyed || !ent.movable) continue;
      allActors.push({
        id: ent.record.id,
        kind:
          ent.record.category === 'tanks'
            ? 'tank'
            : ent.rtsKind === 'robot'
              ? 'vehicle'
              : ent.rtsKind,
        x: ent.root.position.x,
        z: ent.root.position.z,
        label: ent.record.label,
      });
    }

    this._emitterCache.length = 0;

    // Update placed entities
    for (const ent of this.managed.values()) {
      // Animate Spawn Flags cloth wave
      if (ent.built.flagCloth) {
        ent.built.flagCloth.rotation.y = Math.sin(elapsed * 4.5 + ent.root.position.x) * 0.14;
      }

      if (ent.destroyed) continue;

      // 1. Collect Shader/Particle emitters
      if (ent.record.fx.particlePreset !== 'none') {
        this._emitterCache.push({
          id: ent.record.id,
          x: ent.root.position.x,
          y: ent.root.position.y,
          z: ent.root.position.z,
          preset: ent.record.fx.particlePreset,
          rate: ent.record.fx.particleRate,
          size: ent.record.fx.particleSize,
          colorHex: ent.record.fx.particleColor,
          scale: ent.record.scale,
        });
      }

      // Live Tank Turret Idle Scan
      if (ent.built.turretPivot) {
        ent.built.turretPivot.rotation.y = Math.sin(elapsed * 0.65 + ent.root.position.x) * 0.45;
      }

      // Live Movable RTS Order Kinematics
      if (isRtsPlaying && ent.movable && ent.commandMode === 'move' && ent.manualOrder) {
        const dx = ent.manualOrder.x - ent.root.position.x;
        const dz = ent.manualOrder.z - ent.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.45) {
          const speed = ent.record.category === 'tanks' ? 4.4 : ent.rtsKind === 'human' ? 3.8 : 5.6;
          const step = Math.min(dist, speed * dt);
          const nx = ent.root.position.x + (dx / dist) * step;
          const nz = ent.root.position.z + (dz / dist) * step;
          const ny = snapWorldGroundY(nx, nz, ent.rtsKind === 'boat');
          ent.root.position.set(nx, ny, nz);
          const targetYaw = Math.atan2(dx, dz);
          ent.facing = targetYaw;
          ent.root.rotation.y = targetYaw;
          if (ent.built.wheelMeshes) {
            for (const w of ent.built.wheelMeshes) w.rotation.x += step * 1.4;
          }
          ent.petUpdate?.(elapsed, true);
        } else {
          ent.manualOrder = null;
          ent.commandMode = 'hold';
          ent.petUpdate?.(elapsed, false);
        }
      } else {
        ent.petUpdate?.(elapsed, false);
      }

      // 2. Fireable Collision check (vehicles/tanks colliding with fireable props ignite flames!)
      if (isRtsPlaying && ent.record.interactive.fireable.enabled) {
        const fc = ent.record.interactive.fireable;
        if (fc.triggerOn === 'collision' || fc.triggerOn === 'both') {
          if (ent.burningRemaining <= 0) {
            for (const act of allActors) {
              if (act.id === ent.record.id || act.kind === 'human') continue;
              if (Math.hypot(act.x - ent.root.position.x, act.z - ent.root.position.z) < 2.2) {
                ent.burningRemaining = fc.burnDurationSec;
                this.igniteRealFireAt(
                  ent.root.position.x,
                  ent.root.position.y,
                  ent.root.position.z,
                  fc.burnDurationSec,
                  fc.flameRadius,
                );
                break;
              }
            }
          } else {
            ent.burningRemaining = Math.max(0, ent.burningRemaining - dt);
          }
        }
      }

      // 3. Builder Auto-Production (Tanks, Boats, Vehicles, Humans, Pets)
      if (isRtsPlaying && ent.record.interactive.builder.enabled && ent.record.interactive.builder.autoProduce) {
        ent.buildProgressSec += dt;
        const interval = Math.max(4, ent.record.interactive.builder.intervalSec);
        if (ent.buildProgressSec >= interval) {
          ent.buildProgressSec = 0;
          if (this.spawnedRuntimeIds.size < 24) {
            this.triggerBuilderNow(ent.record.id);
          }
        }
      }

      // 4. Interaction-Human proximity triggers (Buttons, Food, Ammo, Secrets)
      if (isRtsPlaying && ent.record.interactive.interactionHuman.enabled) {
        const hi = ent.record.interactive.interactionHuman;
        if (!hi.triggered) {
          for (const act of allActors) {
            if (act.kind !== 'human') continue;
            if (Math.hypot(act.x - ent.root.position.x, act.z - ent.root.position.z) <= 3.6) {
              this.triggerHumanInteraction(ent.record.id);
              break;
            }
          }
        }
      }

      // 5. Interaction-Vehicles Gate/Grid Animation
      if (ent.record.interactive.interactionVehicle.enabled) {
        const vi = ent.record.interactive.interactionVehicle;
        const shouldOpen = isRtsPlaying
          ? shouldVehicleGateOpen(
              ent.root.position.x,
              ent.root.position.z,
              vi.openDistance,
              vi.allowedKinds,
              allActors,
              this.buttonForcedOpenGates.has(ent.record.id) || vi.isOpen,
            )
          : vi.isOpen;

        const targetOpen = shouldOpen ? 1 : 0;
        ent.gateOpenProgress = THREE.MathUtils.damp(ent.gateOpenProgress, targetOpen, 7.5, dt);
        if (ent.built.gatePart && ent.built.gateClosedPos && ent.built.gateOpenOffset) {
          ent.built.gatePart.position
            .copy(ent.built.gateClosedPos)
            .addScaledVector(ent.built.gateOpenOffset, ent.gateOpenProgress);
        }
      }
    }

    // Update active Fireable thermal torches
    for (let i = this.activeFires.length - 1; i >= 0; i--) {
      const f = this.activeFires[i];
      f.remainingSec -= dt;
      if (f.remainingSec <= 0) {
        this.firesGroup.remove(f.group);
        if (f.light) f.light.dispose();
        this.activeFires.splice(i, 1);
        continue;
      }
      const flicker = 0.85 + Math.sin(elapsed * 16 + i * 2.1) * 0.25;
      f.flameMesh.scale.set(flicker, 0.9 + Math.cos(elapsed * 21 + i) * 0.28, flicker);
      if (f.light) f.light.intensity = 2.6 + flicker * 1.1;

      this._emitterCache.push({
        id: f.id,
        x: f.x,
        y: f.y + 0.35,
        z: f.z,
        preset: 'real-fire',
        rate: 2.2,
        size: 1.35,
        colorHex: '#fb923c',
        scale: 1.1,
      });
    }

    this.particlePool.update(dt, elapsed, this._emitterCache);
  }

  public getTelemetryReport(): EditorTelemetryReport {
    const statuses: Record<string, EditorEntityRuntimeStatus> = {};
    let spawnFlagCount = 0;
    for (const ent of this.managed.values()) {
      if (ent.record.category === 'spawn-flags') spawnFlagCount += 1;
      statuses[ent.record.id] = {
        id: ent.record.id,
        hp: ent.hp,
        maxHp: ent.maxHp,
        destroyed: ent.destroyed,
        burning: ent.burningRemaining > 0,
        gateOpen: ent.gateOpenProgress > 0.5,
        humanTriggered: ent.humanTriggered,
        buildProgressSec: ent.buildProgressSec,
        r2Status: ent.r2Status,
        r2Error: ent.r2Error,
      };
    }

    return {
      entityCount: this.managed.size,
      spawnFlagCount,
      statuses,
      spawnedRuntimeCount: this.spawnedRuntimeIds.size,
      activeFiresCount: this.activeFires.length,
      recentEventText: this.recentEventText,
      scrapBonusDelta: this.scrapBonusDelta,
      coreBonusDelta: this.coreBonusDelta,
    };
  }

  public dispose(): void {
    this.clearAllEntities();
    this.particlePool.dispose();
    this.fireConeGeo.dispose();
    this.fireConeMat.dispose();
    this.selRingGeo.dispose();
    this.selRingMat.dispose();
    for (const h of this.gizmoHandles) {
      h.mesh.geometry.dispose();
      (h.mesh.material as THREE.Material).dispose();
    }
  }
}
