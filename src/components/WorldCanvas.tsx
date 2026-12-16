import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MultiCameraRig } from '../engine/cameras';
import {
  CAMERA_PRESETS,
  CANNON_GRAVITY,
  computeTimeLightingParams,
  createDiscoveryGrid,
  getDiscoveryProgressPercent,
  getTerrainHeight,
  predictCannonImpact,
  revealDiscoveryCircle,
  solveBallisticArcVelocity,
  TIME_OF_DAY_PRESETS,
  WATER_LEVEL,
  WEATHER_PRESETS,
  WORLD_HALF_EXTENT,
  WORLD_PLAY_HALF_EXTENT,
  type CameraModeId,
  type DestructibleCoverState,
  type TimeOfDayKind,
  type WeatherKind,
} from '../engine/simulation';
import { createProceduralTexturePack } from '../engine/textures';
import {
  createAnimeSkyDome,
  createExplorationMistCanopy,
  createMistUniforms,
} from '../engine/toonMaterials';
import { WeatherAndPhysicsParticles } from '../engine/weatherSystem';
import {
  buildWinterWorld,
  type AnomalyBurnTickResult,
  type CampaignWorldSnapshot,
  type TacticalTelemetry,
} from '../engine/worldBuilder';
import { WinterAudioEngine } from '../engine/audio';
import { R2AssetStreamer } from '../engine/glbStreamingLoader';
import type { AssetProgressItem, CharacterId, SquadStance } from '../engine/r2Characters';
import {
  normalizeMarqueeRect,
  type SelectableUnitKind,
  type SelectableUnitSummary,
} from '../engine/rtsSelection';
import {
  BattleSystemRPG,
  type BattleLootSummary,
  type BattleUiSnapshot,
} from '../engine/BattleSystemRPG';
import type {
  GameModeFSM,
  HeroSkillDef,
  HorrorArchetypeId,
  SalvageInventory,
} from '../engine/HeroKits';
import { createHorrorScreenOverlay } from '../engine/HorrorShaders';
import {
  SirenManager,
  type OutpostPropKind,
  type SirenSnapshot,
} from '../engine/SirenManager';
import {
  LevelEditorEngine,
  type ActorPositionProbe,
} from '../engine/LevelEditorEngine';
import {
  createEntityFromTemplate,
  LEVEL_ENTITY_CATALOG,
  type EditorGizmoMode,
  type EditorTelemetryReport,
  type LevelDesignDocument,
  type LevelEntityRecord,
} from '../engine/levelEditorTypes';
import { snapWorldGroundY } from '../engine/levelMeshBuilders';

export interface WorldHandle {
  selectCamera: (mode: CameraModeId) => void;
  focusCharacter: (charId: CharacterId) => void;
  focusUnit: (unitId: string) => void;
  selectAllByKind: (kind: SelectableUnitKind | 'all') => void;
  clearSelection: () => void;
  setSelectedUnitIds: (ids: string[]) => void;
  commandSelectedUnits: (action: 'patrol' | 'hold') => void;
  toggleTransformSelected: () => void;
  triggerAnimalAction: (action: 'attack' | 'hurt' | 'call-team' | 'toggle-fly') => void;
  toggleBoardSelected: () => void;
  setSquadStance: (stance: SquadStance) => void;
  retryAsset: (id: string) => void;
  retryAllFailed: () => void;
  spawnCoverDebris: (x: number, y: number, z: number, count: number, isStone: boolean) => void;
  syncCover: (cover: DestructibleCoverState) => void;
  syncAllCovers: (covers: DestructibleCoverState[]) => void;
  triggerWindGust: () => void;
  setTorchesLit: (lit: boolean) => void;
  resetMist: () => void;
  playImpactSound: (heavy: boolean) => void;
  fireShipCannons: () => void;
  setMuted: (muted: boolean) => void;
  unlockAudio: () => void;
  // Siren & Survival-Horror RTS Controls
  triggerSiren: (archetypeId?: HorrorArchetypeId) => void;
  clearSiren: () => void;
  focusAnomaly: () => void;
  // Isolated FFVII RPG Battle Controls
  startRpgBattle: (params: {
    archetypeId: HorrorArchetypeId;
    illuminatedResolve: boolean;
    inventory: SalvageInventory;
  }) => void;
  battleSetAtbPaused: (paused: boolean) => void;
  battleSelectHero: (heroId: CharacterId) => void;
  battleExecuteSkill: (heroId: CharacterId, skill: HeroSkillDef, targetPartId?: string) => void;
  battleDefend: (heroId: CharacterId) => void;
  battleSwapReserve: (frontHeroId: CharacterId) => void;
  exitRpgBattle: () => BattleLootSummary | null;
  // Level Editor Studio Controls
  editorLoadDocument: (doc: LevelDesignDocument) => void;
  editorUpsertEntity: (rec: LevelEntityRecord) => void;
  editorSpawnTemplateAtFocus: (templateId: string) => LevelEntityRecord | null;
  editorDuplicateEntity: (id: string) => LevelEntityRecord | null;
  editorDeleteEntity: (id: string) => void;
  editorSelectEntity: (id: string | null) => void;
  editorSetGizmoMode: (mode: EditorGizmoMode) => void;
  editorLoadR2Mesh: (id: string, url: string) => void;
  editorApplyPlayTestSpawns: () => void;
  editorTestStrikeEntity: (id: string) => void;
  editorTestBuildNow: (id: string) => LevelEntityRecord | null;
  editorTestHumanInteract: (id: string) => void;
  // Campaign Persistence & Game Over Controls
  getCampaignSnapshot: () => CampaignWorldSnapshot | null;
  restoreCampaignSnapshot: (snap: CampaignWorldSnapshot, sirenCycleCount?: number) => void;
  resetCampaignWorld: (freshCovers: DestructibleCoverState[]) => void;
  getSirenCycleCount: () => number;
}

interface WorldCanvasProps {
  gameState: 'title' | 'playing' | 'paused';
  gameMode: GameModeFSM;
  placingPropKind: OutpostPropKind | null;
  armedTemplateId: string | null;
  weather: WeatherKind;
  timeOfDay: TimeOfDayKind;
  temperatureC: number;
  torchesLit: boolean;
  mistEnabled: boolean;
  squadStance: SquadStance;
  covers: DestructibleCoverState[];
  initialCampaignWorld?: CampaignWorldSnapshot | null;
  initialSirenCycleCount?: number;
  onCoverClick: (coverId: string) => void;
  onCoverDamage: (coverId: string, damage: number) => void;
  onCoversBatchSync?: (updated: DestructibleCoverState[]) => void;
  onUnitSpeedReport: (speedMult: number) => void;
  onDiscoveryReport: (percent: number) => void;
  onTacticalReport: (telemetry: TacticalTelemetry) => void;
  onSelectionChange: (selected: SelectableUnitSummary[]) => void;
  onAssetsProgress: (items: AssetProgressItem[], loadedChars: CharacterId[]) => void;
  onCameraUserInteract: () => void;
  onSirenReport: (snapshot: SirenSnapshot) => void;
  onAnomalyIntercept: (archetypeId: HorrorArchetypeId, illuminatedResolve: boolean) => void;
  onBattleReport: (snapshot: BattleUiSnapshot) => void;
  onDefensePlaced: (kind: OutpostPropKind) => void;
  onCampaignStatusChange?: (status: AnomalyBurnTickResult) => void;
  onGameOver?: (reason: 'main-base-destroyed' | 'all-heroes-dead') => void;
  onEditorSelectEntity?: (id: string | null) => void;
  onEditorPlaceEntity?: (rec: LevelEntityRecord) => void;
  onEditorTransformEntity?: (rec: LevelEntityRecord) => void;
  onEditorTelemetry?: (report: EditorTelemetryReport) => void;
  onEditorResourceBonus?: (scrapDelta: number, coreDelta: number) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const WorldCanvas = forwardRef<WorldHandle, WorldCanvasProps>(function WorldCanvas(
  {
    gameState,
    gameMode,
    placingPropKind,
    armedTemplateId,
    weather,
    timeOfDay,
    temperatureC,
    torchesLit,
    mistEnabled,
    squadStance,
    covers,
    initialCampaignWorld = null,
    initialSirenCycleCount = 0,
    onCoverClick,
    onCoverDamage,
    onCoversBatchSync,
    onUnitSpeedReport,
    onDiscoveryReport,
    onTacticalReport,
    onSelectionChange,
    onAssetsProgress,
    onCameraUserInteract,
    onSirenReport,
    onAnomalyIntercept,
    onBattleReport,
    onDefensePlaced,
    onCampaignStatusChange,
    onGameOver,
    onEditorSelectEntity,
    onEditorPlaceEntity,
    onEditorTransformEntity,
    onEditorTelemetry,
    onEditorResourceBonus,
  },
  ref,
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const marqueeRef = useRef<HTMLDivElement | null>(null);

  // Mutable refs so React prop changes never tear down the WebGLRenderer
  const stateRef = useRef({
    gameState,
    gameMode,
    placingPropKind,
    armedTemplateId,
    weather,
    timeOfDay,
    temperatureC,
    torchesLit,
    mistEnabled,
    squadStance,
    gustPulse: 0,
    sirenShake: 0,
  });
  stateRef.current.gameState = gameState;
  stateRef.current.gameMode = gameMode;
  stateRef.current.placingPropKind = placingPropKind;
  stateRef.current.armedTemplateId = armedTemplateId;
  stateRef.current.weather = weather;
  stateRef.current.timeOfDay = timeOfDay;
  stateRef.current.temperatureC = temperatureC;
  stateRef.current.torchesLit = torchesLit;
  stateRef.current.mistEnabled = mistEnabled;
  stateRef.current.squadStance = squadStance;

  const callbacksRef = useRef({
    onCoverClick,
    onCoverDamage,
    onCoversBatchSync,
    onUnitSpeedReport,
    onDiscoveryReport,
    onTacticalReport,
    onSelectionChange,
    onAssetsProgress,
    onCameraUserInteract,
    onSirenReport,
    onAnomalyIntercept,
    onBattleReport,
    onDefensePlaced,
    onCampaignStatusChange,
    onGameOver,
    onEditorSelectEntity,
    onEditorPlaceEntity,
    onEditorTransformEntity,
    onEditorTelemetry,
    onEditorResourceBonus,
  });
  callbacksRef.current.onCoverClick = onCoverClick;
  callbacksRef.current.onCoverDamage = onCoverDamage;
  callbacksRef.current.onCoversBatchSync = onCoversBatchSync;
  callbacksRef.current.onUnitSpeedReport = onUnitSpeedReport;
  callbacksRef.current.onDiscoveryReport = onDiscoveryReport;
  callbacksRef.current.onTacticalReport = onTacticalReport;
  callbacksRef.current.onSelectionChange = onSelectionChange;
  callbacksRef.current.onAssetsProgress = onAssetsProgress;
  callbacksRef.current.onCameraUserInteract = onCameraUserInteract;
  callbacksRef.current.onSirenReport = onSirenReport;
  callbacksRef.current.onAnomalyIntercept = onAnomalyIntercept;
  callbacksRef.current.onBattleReport = onBattleReport;
  callbacksRef.current.onDefensePlaced = onDefensePlaced;
  callbacksRef.current.onCampaignStatusChange = onCampaignStatusChange;
  callbacksRef.current.onGameOver = onGameOver;
  callbacksRef.current.onEditorSelectEntity = onEditorSelectEntity;
  callbacksRef.current.onEditorPlaceEntity = onEditorPlaceEntity;
  callbacksRef.current.onEditorTransformEntity = onEditorTransformEntity;
  callbacksRef.current.onEditorTelemetry = onEditorTelemetry;
  callbacksRef.current.onEditorResourceBonus = onEditorResourceBonus;

  const engineRef = useRef<{
    cameraRig: MultiCameraRig;
    particles: WeatherAndPhysicsParticles;
    world: ReturnType<typeof buildWinterWorld>;
    mistUniforms: ReturnType<typeof createMistUniforms>;
    audio: WinterAudioEngine;
    streamer: R2AssetStreamer;
    siren: SirenManager;
    battle: BattleSystemRPG;
    levelEditor: LevelEditorEngine;
    mistCanopyGroup: THREE.Group;
    mistCursorRing: THREE.Mesh;
    resetMist: () => void;
    fireShipCannons: () => void;
  } | null>(null);

  useImperativeHandle(ref, () => ({
    selectCamera: (mode) => {
      engineRef.current?.cameraRig.selectCamera(mode);
      const spec = CAMERA_PRESETS.find((c) => c.id === mode);
      if (spec && spec.kind === 'fixed' && engineRef.current) {
        engineRef.current.mistUniforms.uMouseWorld.value.set(spec.target[0], spec.target[2]);
      }
    },
    focusCharacter: (charId) => {
      const eng = engineRef.current;
      if (!eng) return;
      const pose = eng.world.getSquadMemberPose(charId);
      if (pose) {
        eng.cameraRig.focusOnWorldPoint(pose.x, pose.y, pose.z);
      }
    },
    focusUnit: (unitId) => {
      const eng = engineRef.current;
      if (!eng) return;
      const pose = eng.world.focusUnitById(unitId);
      if (pose) {
        eng.cameraRig.focusOnWorldPoint(pose.x, pose.y, pose.z);
        return;
      }
      const edUnit = eng.levelEditor.getSelectableProxies().find((p) => p.id === unitId);
      if (edUnit) {
        eng.cameraRig.focusOnWorldPoint(edUnit.x, edUnit.y, edUnit.z);
      }
    },
    selectAllByKind: (kind) => {
      const eng = engineRef.current;
      if (!eng) return;
      const worldSelected = eng.world.selectAllByKind(kind);
      const proxies = eng.levelEditor.getSelectableProxies();
      const extra: SelectableUnitSummary[] = [];
      for (const p of proxies) {
        const matches = kind === 'all' || p.kind === kind;
        eng.levelEditor.setMovableSelected(p.id, matches);
        if (matches) {
          extra.push({
            id: p.id,
            label: p.label,
            kind: p.kind,
            subType: p.subType,
            x: p.x,
            y: p.y,
            z: p.z,
            commandMode: p.commandMode,
          });
        }
      }
      callbacksRef.current.onSelectionChange([...worldSelected, ...extra]);
    },
    clearSelection: () => {
      const eng = engineRef.current;
      if (!eng) return;
      const selected = eng.world.setSelectedUnitIds([]);
      for (const p of eng.levelEditor.getSelectableProxies()) {
        if (p.selected) eng.levelEditor.setMovableSelected(p.id, false);
      }
      callbacksRef.current.onSelectionChange(selected);
    },
    setSelectedUnitIds: (ids) => {
      const eng = engineRef.current;
      if (!eng) return;
      const selected = eng.world.setSelectedUnitIds(ids);
      callbacksRef.current.onSelectionChange(selected);
    },
    commandSelectedUnits: (action) => {
      const eng = engineRef.current;
      if (!eng) return;
      const worldSelected = eng.world.commandSelectedUnits(action);
      const extra: SelectableUnitSummary[] = [];
      for (const p of eng.levelEditor.getSelectableProxies()) {
        if (p.selected) {
          eng.levelEditor.commandMovableMode(p.id, action);
          extra.push({
            id: p.id,
            label: p.label,
            kind: p.kind,
            subType: p.subType,
            x: p.x,
            y: p.y,
            z: p.z,
            commandMode: action,
          });
        }
      }
      callbacksRef.current.onSelectionChange([...worldSelected, ...extra]);
    },
    toggleTransformSelected: () => {
      const eng = engineRef.current;
      if (!eng) return;
      const selected = eng.world.toggleTransformSelected((toAnimal) => {
        eng.audio.playTransformSound(toAnimal);
      });
      callbacksRef.current.onSelectionChange(selected);
    },
    triggerAnimalAction: (action) => {
      const eng = engineRef.current;
      if (!eng) return;
      const selected = eng.world.triggerAnimalAction(action, (species) => {
        eng.audio.playAnimalCallSound(species);
      });
      callbacksRef.current.onSelectionChange(selected);
    },
    toggleBoardSelected: () => {
      const eng = engineRef.current;
      if (!eng) return;
      const selected = eng.world.toggleBoardExitSelected((boarding) => {
        eng.audio.playBoardVehicleSound(boarding);
      });
      callbacksRef.current.onSelectionChange(selected);
    },
    setSquadStance: (stance) => {
      engineRef.current?.world.setSquadStance(stance);
    },
    retryAsset: (id) => {
      engineRef.current?.streamer.retryAsset(id);
    },
    retryAllFailed: () => {
      engineRef.current?.streamer.retryAllFailed();
    },
    spawnCoverDebris: (x, y, z, count, isStone) => {
      engineRef.current?.particles.spawnDebrisBurst(x, y, z, count, isStone);
    },
    syncCover: (cover) => {
      engineRef.current?.world.syncCoverVisual(cover);
    },
    syncAllCovers: (allCovers) => {
      for (const c of allCovers) {
        engineRef.current?.world.syncCoverVisual(c);
      }
    },
    triggerWindGust: () => {
      stateRef.current.gustPulse = 1.0;
    },
    setTorchesLit: (lit) => {
      engineRef.current?.world.setTorchesLit(lit);
    },
    resetMist: () => {
      engineRef.current?.resetMist();
    },
    playImpactSound: (heavy) => {
      engineRef.current?.audio.playImpactCrunch(heavy);
    },
    fireShipCannons: () => {
      engineRef.current?.fireShipCannons();
    },
    setMuted: (muted) => {
      engineRef.current?.audio.setMuted(muted);
    },
    unlockAudio: () => {
      engineRef.current?.audio.unlock();
    },
    triggerSiren: (archetypeId) => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.siren.triggerSiren(archetypeId);
      eng.audio.playSirenFoghorn();
      stateRef.current.sirenShake = 1.0;
      callbacksRef.current.onSirenReport(eng.siren.getSnapshot());
    },
    clearSiren: () => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.siren.clearSiren();
      callbacksRef.current.onSirenReport(eng.siren.getSnapshot());
    },
    focusAnomaly: () => {
      const eng = engineRef.current;
      if (!eng) return;
      const a = eng.siren.getAnomalySnapshot();
      if (a) {
        const y = Math.max(WATER_LEVEL, getTerrainHeight(a.x, a.z));
        eng.cameraRig.focusOnWorldPoint(a.x, y, a.z);
        eng.mistUniforms.uMouseWorld.value.set(a.x, a.z);
      }
    },
    startRpgBattle: ({ archetypeId, illuminatedResolve, inventory }) => {
      const eng = engineRef.current;
      if (!eng) return;
      const rtsGroups = new Map<CharacterId, THREE.Group>();
      for (const [id, member] of eng.world.squadUnits.entries()) {
        if (!member.boardedTransportId) {
          rtsGroups.set(id, member.group);
        }
      }
      eng.world.root.visible = false;
      eng.mistCanopyGroup.visible = false;
      eng.mistCursorRing.visible = false;
      eng.particles.group.visible = false;
      eng.battle.startBattle({
        archetypeId,
        illuminatedResolve,
        inventory,
        rtsHeroGroups: rtsGroups,
      });
      callbacksRef.current.onBattleReport(eng.battle.getSnapshot());
    },
    battleSetAtbPaused: (paused) => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.battle.setAtbPaused(paused);
      callbacksRef.current.onBattleReport(eng.battle.getSnapshot());
    },
    battleSelectHero: (heroId) => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.battle.selectActiveHero(heroId);
      callbacksRef.current.onBattleReport(eng.battle.getSnapshot());
    },
    battleExecuteSkill: (heroId, skill, targetPartId) => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.battle.executeHeroSkill(heroId, skill, targetPartId);
      callbacksRef.current.onBattleReport(eng.battle.getSnapshot());
    },
    battleDefend: (heroId) => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.battle.executeHeroDefend(heroId);
      callbacksRef.current.onBattleReport(eng.battle.getSnapshot());
    },
    battleSwapReserve: (frontHeroId) => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.battle.swapWithReserve(frontHeroId);
      callbacksRef.current.onBattleReport(eng.battle.getSnapshot());
    },
    exitRpgBattle: () => {
      const eng = engineRef.current;
      if (!eng || !eng.battle.canExit()) return null;
      const loot = eng.battle.exitBattle();
      eng.siren.clearSiren();
      eng.world.root.visible = true;
      eng.mistCanopyGroup.visible = true;
      eng.particles.group.visible = true;
      callbacksRef.current.onSirenReport(eng.siren.getSnapshot());
      return loot;
    },
    editorLoadDocument: (doc) => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.levelEditor.loadDocument(doc);
      callbacksRef.current.onEditorTelemetry?.(eng.levelEditor.getTelemetryReport());
    },
    editorUpsertEntity: (rec) => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.levelEditor.addOrUpdateEntityRecord(rec);
      callbacksRef.current.onEditorTelemetry?.(eng.levelEditor.getTelemetryReport());
    },
    editorSpawnTemplateAtFocus: (templateId) => {
      const eng = engineRef.current;
      if (!eng) return null;
      const tpl = LEVEL_ENTITY_CATALOG.find((t) => t.templateId === templateId);
      const focus = eng.cameraRig.getFocusPoint();
      let sx = focus.x + (Math.random() - 0.5) * 3.5;
      let sz = focus.z + (Math.random() - 0.5) * 3.5;
      if (tpl?.waterOnly) {
        sx = 0;
        sz = 22;
      }
      const placed = eng.levelEditor.spawnAtPoint(templateId, sx, sz);
      if (placed) {
        const y = snapWorldGroundY(placed.position[0], placed.position[2], tpl?.waterOnly);
        eng.cameraRig.focusOnWorldPoint(placed.position[0], y, placed.position[2]);
        callbacksRef.current.onEditorTelemetry?.(eng.levelEditor.getTelemetryReport());
      }
      return placed;
    },
    editorDuplicateEntity: (id) => {
      const eng = engineRef.current;
      if (!eng) return null;
      const copy = eng.levelEditor.duplicateEntity(id);
      callbacksRef.current.onEditorTelemetry?.(eng.levelEditor.getTelemetryReport());
      return copy;
    },
    editorDeleteEntity: (id) => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.levelEditor.removeEntity(id);
      callbacksRef.current.onEditorTelemetry?.(eng.levelEditor.getTelemetryReport());
    },
    editorSelectEntity: (id) => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.levelEditor.selectEntity(id);
    },
    editorSetGizmoMode: (mode) => {
      engineRef.current?.levelEditor.setGizmoMode(mode);
    },
    editorLoadR2Mesh: (id, url) => {
      const eng = engineRef.current;
      if (!eng) return;
      void eng.levelEditor.applyR2MeshReplacement(id, url).then(() => {
        callbacksRef.current.onEditorTelemetry?.(eng.levelEditor.getTelemetryReport());
      });
    },
    editorApplyPlayTestSpawns: () => {
      const eng = engineRef.current;
      if (!eng) return;
      const flags = eng.levelEditor.getSpawnFlagPositions();
      const humanFlag = flags.find((f) => f.kind === 'human');
      if (humanFlag) {
        let idx = 0;
        for (const m of eng.world.squadUnits.values()) {
          const ox = humanFlag.x + ((idx % 3) - 1) * 1.9;
          const oz = humanFlag.z + Math.floor(idx / 3) * 1.9;
          const oy = Math.max(WATER_LEVEL, getTerrainHeight(ox, oz));
          m.group.position.set(ox, oy, oz);
          m.aiAgent.x = ox;
          m.aiAgent.z = oz;
          idx += 1;
        }
      }
      const vehFlag = flags.find((f) => f.kind === 'vehicle');
      if (vehFlag && eng.world.vehicleFleet.vehicles[0]) {
        const v = eng.world.vehicleFleet.vehicles[0];
        v.x = vehFlag.x;
        v.z = vehFlag.z;
        v.facing = vehFlag.rotationY;
      }
      for (const f of flags) {
        if (f.kind === 'tank') {
          const tpl = LEVEL_ENTITY_CATALOG.find((t) => t.templateId === 'tank-frostfang');
          if (tpl) {
            const rec = createEntityFromTemplate(
              tpl,
              [f.x, snapWorldGroundY(f.x, f.z), f.z],
              `spawned-tank-${Math.random().toString(36).slice(2, 6)}`,
            );
            rec.rotationY = f.rotationY;
            eng.levelEditor.addOrUpdateEntityRecord(rec, true);
          }
        } else if (f.kind === 'boat') {
          const tpl = LEVEL_ENTITY_CATALOG.find((t) => t.templateId === 'boat-ice-cutter');
          if (tpl) {
            const rec = createEntityFromTemplate(
              tpl,
              [f.x, snapWorldGroundY(f.x, f.z, true), f.z],
              `spawned-boat-${Math.random().toString(36).slice(2, 6)}`,
            );
            rec.rotationY = f.rotationY;
            eng.levelEditor.addOrUpdateEntityRecord(rec, true);
          }
        }
      }
      callbacksRef.current.onEditorTelemetry?.(eng.levelEditor.getTelemetryReport());
    },
    editorTestStrikeEntity: (id) => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.levelEditor.damageEntity(id, 90);
      callbacksRef.current.onEditorTelemetry?.(eng.levelEditor.getTelemetryReport());
    },
    editorTestBuildNow: (id) => {
      const eng = engineRef.current;
      if (!eng) return null;
      const built = eng.levelEditor.triggerBuilderNow(id);
      callbacksRef.current.onEditorTelemetry?.(eng.levelEditor.getTelemetryReport());
      return built;
    },
    editorTestHumanInteract: (id) => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.levelEditor.triggerHumanInteraction(id);
      const deltas = eng.levelEditor.consumeResourceDeltas();
      if (deltas.scrap > 0 || deltas.cores > 0) {
        callbacksRef.current.onEditorResourceBonus?.(deltas.scrap, deltas.cores);
      }
      callbacksRef.current.onEditorTelemetry?.(eng.levelEditor.getTelemetryReport());
    },
    getCampaignSnapshot: () => {
      return engineRef.current?.world.getCampaignWorldSnapshot() ?? null;
    },
    restoreCampaignSnapshot: (snap, sirenCycleCount) => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.world.restoreCampaignWorldSnapshot(snap);
      if (typeof sirenCycleCount === 'number') {
        eng.siren.setCycleCount(sirenCycleCount);
      }
      callbacksRef.current.onCampaignStatusChange?.(eng.world.getCampaignStatusSummary());
      callbacksRef.current.onSirenReport(eng.siren.getSnapshot());
    },
    resetCampaignWorld: (freshCovers) => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.siren.clearSiren();
      eng.siren.setCycleCount(0);
      eng.world.resetCampaignWorld(freshCovers);
      eng.resetMist();
      callbacksRef.current.onSelectionChange([]);
      callbacksRef.current.onSirenReport(eng.siren.getSnapshot());
      callbacksRef.current.onCampaignStatusChange?.(eng.world.getCampaignStatusSummary());
    },
    getSirenCycleCount: () => {
      return engineRef.current?.siren.getCycleCount() ?? 0;
    },
  }));

  // Update title-tour state when gameState changes
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.cameraRig.setTitleTour(gameState === 'title');
    if (gameState !== 'playing') {
      eng.audio.updateAmbience(stateRef.current.weather, 0, false);
    }
  }, [gameState]);

  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.levelEditor.setEditorMode(gameMode === 'MODE_EDITOR');
    eng.levelEditor.root.visible = gameMode !== 'MODE_RPG_BATTLE';
  }, [gameMode]);

  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.world.setTorchesLit(torchesLit);
    eng.particles.setTorches(eng.world.torches);
  }, [torchesLit]);

  useEffect(() => {
    engineRef.current?.world.setSquadStance(squadStance);
  }, [squadStance]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: isSoftwareGl,
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const initialPreset = WEATHER_PRESETS[stateRef.current.weather];
    const initialTimePreset = TIME_OF_DAY_PRESETS[stateRef.current.timeOfDay];
    const initialLighting = computeTimeLightingParams(
      stateRef.current.weather,
      stateRef.current.timeOfDay,
    );
    const bgColor = new THREE.Color(initialPreset.skyHorizonHex).lerp(
      new THREE.Color(initialTimePreset.skyHorizonHex),
      0.72,
    );
    const topSkyColor = new THREE.Color(initialPreset.skyTopHex).lerp(
      new THREE.Color(initialTimePreset.skyTopHex),
      0.72,
    );
    const fog = new THREE.FogExp2(bgColor.getHex(), initialLighting.fogDensity);
    scene.fog = fog;
    scene.background = bgColor;

    // Studio IBL Environment Reflection
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // Anime Sky Dome + Sun Halo
    const animeSky = createAnimeSkyDome();
    animeSky.material.uniforms.uTopColor.value.copy(topSkyColor);
    animeSky.material.uniforms.uHorizonColor.value.copy(bgColor);
    animeSky.material.uniforms.uSunIntensity.value = initialPreset.sunIntensity;
    scene.add(animeSky.mesh);

    // Three-point alpine winter lighting rig (warm winter sun + crisp sky fill + cool rim)
    const hemiLight = new THREE.HemisphereLight(0xaad0f5, 0x303c4d, 0.9);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xffe7c4, initialPreset.sunIntensity);
    sunLight.position.set(42, 34, -30);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 5;
    sunLight.shadow.camera.far = 140;
    const d = 48;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x8ec5fc, 0.65);
    rimLight.position.set(-36, 18, 32);
    scene.add(rimLight);

    // Fog-of-War Exploration Mist Grid & GPU DataTexture (aligned to 3x frontier extent)
    const discoveryGrid = createDiscoveryGrid(160, WORLD_HALF_EXTENT);
    revealDiscoveryCircle(discoveryGrid, 12, 0, 22);
    const discoveryTex = new THREE.DataTexture(
      discoveryGrid.data,
      discoveryGrid.size,
      discoveryGrid.size,
      THREE.RedFormat,
    );
    discoveryTex.minFilter = THREE.LinearFilter;
    discoveryTex.magFilter = THREE.LinearFilter;
    discoveryTex.wrapS = THREE.ClampToEdgeWrapping;
    discoveryTex.wrapT = THREE.ClampToEdgeWrapping;
    discoveryTex.needsUpdate = true;

    const mistUniforms = createMistUniforms(discoveryTex);
    mistUniforms.uWorldHalfExtent.value = WORLD_HALF_EXTENT;
    mistUniforms.uMistColor.value.copy(bgColor);
    mistUniforms.uMistEnabled.value =
      stateRef.current.gameState === 'playing' && stateRef.current.mistEnabled ? 1.0 : 0.0;

    // Procedural Textures, Anime World, Mist Canopy & Weather Particles
    const textures = createProceduralTexturePack(renderer);
    const world = buildWinterWorld(textures, mistUniforms, covers, isSoftwareGl);
    for (const c of covers) {
      world.syncCoverVisual(c);
    }
    if (initialCampaignWorld) {
      world.restoreCampaignWorldSnapshot(initialCampaignWorld);
    }
    scene.add(world.root);

    const mistCanopy = createExplorationMistCanopy(mistUniforms);
    mistCanopy.cursorRing.scale.setScalar(7.5);
    mistCanopy.cursorRing.position.set(8, Math.max(WATER_LEVEL, getTerrainHeight(8, 0)) + 0.16, 0);
    mistCanopy.cursorRing.visible =
      stateRef.current.gameState === 'playing' && stateRef.current.mistEnabled;
    scene.add(mistCanopy.mesh);
    scene.add(mistCanopy.cursorRing);

    // Survival-Horror Siren Manager, Single Anomaly Zone & Outpost Defenses
    const siren = new SirenManager(isSoftwareGl);
    if (initialSirenCycleCount > 0) {
      siren.setCycleCount(initialSirenCycleCount);
    }
    world.root.add(siren.root);

    // Lightweight full-screen GLSL Horror Distortion, Heartbeat Vignette & Screech Shockwave
    const horrorOverlay = createHorrorScreenOverlay(isSoftwareGl);
    scene.add(horrorOverlay.mesh);

    const particles = new WeatherAndPhysicsParticles(
      textures.particleSoft,
      textures.footprintMap,
      mistUniforms,
    );
    particles.setTorches(world.torches);
    scene.add(particles.group);

    // Multi-Camera Rig
    const cameraRig = new MultiCameraRig(width / height, renderer.domElement, isSoftwareGl);
    cameraRig.setTitleTour(stateRef.current.gameState === 'title');
    cameraRig.setOnInteract(() => {
      callbacksRef.current.onCameraUserInteract();
    });

    const audio = new WinterAudioEngine();

    const resetMist = () => {
      discoveryGrid.data.fill(0);
      discoveryGrid.revealedCount = 0;
      const mx = mistUniforms.uMouseWorld.value.x;
      const mz = mistUniforms.uMouseWorld.value.y;
      revealDiscoveryCircle(discoveryGrid, mx, mz, 15);
      discoveryTex.needsUpdate = true;
      callbacksRef.current.onDiscoveryReport(getDiscoveryProgressPercent(discoveryGrid));
    };

    const shoreTargets: Array<[number, number]> = [
      [-19.5, 20.5],
      [-23.5, 29.0],
      [-15.5, 14.5],
      [15.5, 11.5],
      [19.5, 21.0],
      [21.5, 29.5],
    ];

    const fireShipCannons = () => {
      if (stateRef.current.gameState !== 'playing') return;
      audio.unlock();
      audio.playCannonBroadside();

      const ships = [world.ship, world.galleon];
      const upVec = new THREE.Vector3(0, 1, 0);

      ships.forEach((vessel, shipIdx) => {
        const side = vessel.getCameraFacingSide(cameraRig.camera.position);
        vessel.triggerCannonRecoil(side);
        const muzzles = vessel.getBroadsideMuzzles(side);

        muzzles.forEach((m, idx) => {
          const horizOut = new THREE.Vector3(m.outward.x, 0, m.outward.z).normalize();
          const fanAngle = (idx - 1.5) * 0.14;
          horizOut.applyAxisAngle(upVec, fanAngle);

          let vx0: number;
          let vy0: number;
          let vz0: number;

          if (idx % 2 === 0) {
            // Near-water salvo: clean parabolic arc splashing directly into the glacial lake
            const speedH = 12.5 + idx * 1.4;
            vx0 = horizOut.x * speedH;
            vy0 = 6.2 + idx * 0.9;
            vz0 = horizOut.z * speedH;
          } else {
            // High-arc shore salvo: try outward long-range shot, fallback to visible shore bank if it would land in water
            const speedH = 22.5 + idx * 1.6;
            vx0 = horizOut.x * speedH;
            vy0 = 11.4 + idx * 0.9;
            vz0 = horizOut.z * speedH;

            const probe = predictCannonImpact(
              m.origin.x,
              m.origin.y,
              m.origin.z,
              vx0,
              vy0,
              vz0,
              CANNON_GRAVITY,
            );
            if (!probe.impacted || probe.surface !== 'terrain') {
              let bestTarget: [number, number] | null = null;
              let bestDist = Infinity;
              for (const [tx, tz] of shoreTargets) {
                const dx = tx - m.origin.x;
                const dz = tz - m.origin.z;
                const dist = Math.hypot(dx, dz);
                if (dist < 1e-3) continue;
                const dot = (dx * horizOut.x + dz * horizOut.z) / dist;
                if (dot > 0.1 && dist < bestDist) {
                  bestDist = dist;
                  bestTarget = [tx, tz];
                }
              }
              const [tx, tz] = bestTarget ?? [-20.5, 22.0];
              const ty = Math.max(WATER_LEVEL + 0.4, getTerrainHeight(tx, tz));
              const solved = solveBallisticArcVelocity(
                m.origin.x,
                m.origin.y,
                m.origin.z,
                tx,
                ty,
                tz,
                1.15 + idx * 0.08,
                CANNON_GRAVITY,
              );
              vx0 = solved.vx;
              vy0 = solved.vy;
              vz0 = solved.vz;
            }
          }

          particles.spawnShipCannonShot(
            m.origin.x,
            m.origin.y,
            m.origin.z,
            vx0,
            vy0,
            vz0,
            m.outward.x,
            m.outward.y,
            m.outward.z,
            idx * 0.08 + shipIdx * 0.14,
            (surface, ix, _iy, iz) => {
              audio.playCannonImpact(surface === 'water');
              if (surface === 'terrain') {
                for (const [cId, node] of world.covers) {
                  if (Math.hypot(node.x - ix, node.z - iz) <= 4.2) {
                    callbacksRef.current.onCoverClick(cId);
                  }
                }
              }
            },
          );
        });
      });
    };

    const streamer = new R2AssetStreamer({
      onProgress: (items) => {
        callbacksRef.current.onAssetsProgress(items, [...world.squadUnits.keys()]);
      },
      onCharacterLoaded: (charId, gltf) => {
        world.mountLoadedCharacter(charId, gltf);
        callbacksRef.current.onAssetsProgress(
          streamer.getSnapshot(),
          [...world.squadUnits.keys()],
        );
      },
      onAnimationPackLoaded: (packId, gltf) => {
        world.registerAnimationPack(packId, gltf);
        callbacksRef.current.onAssetsProgress(
          streamer.getSnapshot(),
          [...world.squadUnits.keys()],
        );
      },
    });
    world.setSquadStance(stateRef.current.squadStance);
    streamer.start();

    // Isolated FFVII-Inspired Wait-Mode ATB Battle Stage (shares single WebGLRenderer)
    const battle = new BattleSystemRPG(mistUniforms, isSoftwareGl, {
      onHit: (heavy) => audio.playImpactCrunch(heavy),
      onTransform: (toAnimal) => audio.playTransformSound(toAnimal),
      onScreech: () => audio.playHorrorScreech(),
      onMineBoom: () => audio.playMineExplosion(),
      onBarrierHit: () => audio.playImpactCrunch(false),
      onSteal: (secret) => audio.playStealChime(secret),
      onHeal: () => audio.playHealShimmer(),
      onVictory: () => audio.playVictoryFanfare(),
    });
    scene.add(battle.stageRoot);

    // Level Editor & Interactive World Blueprint Engine (vehicles, tanks, boats, buildings, FX, 6 interactive behaviors)
    const levelEditor = new LevelEditorEngine(isSoftwareGl, {
      onExplosion: (heavy) => audio.playImpactCrunch(heavy),
      onPickup: () => audio.playStealChime(false),
      onGateToggle: () => audio.playBoardVehicleSound(true),
      onSpawnUnit: () => audio.playBoardVehicleSound(false),
      onFireIgnite: () => audio.playImpactCrunch(true),
    });
    scene.add(levelEditor.root);

    engineRef.current = {
      cameraRig,
      particles,
      world,
      mistUniforms,
      audio,
      streamer,
      siren,
      battle,
      levelEditor,
      mistCanopyGroup: mistCanopy.mesh,
      mistCursorRing: mistCanopy.cursorRing,
      resetMist,
      fireShipCannons,
    };
    callbacksRef.current.onSirenReport(siren.getSnapshot());
    callbacksRef.current.onDiscoveryReport(getDiscoveryProgressPercent(discoveryGrid));
    callbacksRef.current.onCampaignStatusChange?.(world.getCampaignStatusSummary());
    callbacksRef.current.onEditorTelemetry?.(levelEditor.getTelemetryReport());

    if (!isSoftwareGl) {
      renderer.compile(scene, cameraRig.camera);
    }

    // Raycast & RTS Marquee Selection handlers + mouse-area mist discovery
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const fallbackPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -2.0);
    const planeHit = new THREE.Vector3();
    let leftDown = false;
    let leftDownX = 0;
    let leftDownY = 0;
    let rightDown = false;
    let rightDownX = 0;
    let rightDownY = 0;

    const hideMarqueeBox = () => {
      if (marqueeRef.current) {
        marqueeRef.current.style.display = 'none';
      }
    };

    const updateMouseDiscovery = (clientX: number, clientY: number) => {
      if (stateRef.current.gameState !== 'playing') return;
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, cameraRig.camera);

      const terrainHits = raycaster.intersectObject(world.terrainMesh, false);
      let wx = 0;
      let wy = 0;
      let wz = 0;

      if (terrainHits.length > 0) {
        const pt = terrainHits[0].point;
        wx = pt.x;
        wy = Math.max(WATER_LEVEL, pt.y);
        wz = pt.z;
      } else if (raycaster.ray.intersectPlane(fallbackPlane, planeHit)) {
        wx = THREE.MathUtils.clamp(planeHit.x, -WORLD_PLAY_HALF_EXTENT, WORLD_PLAY_HALF_EXTENT);
        wz = THREE.MathUtils.clamp(planeHit.z, -WORLD_PLAY_HALF_EXTENT, WORLD_PLAY_HALF_EXTENT);
        wy = Math.max(WATER_LEVEL, getTerrainHeight(wx, wz));
      } else {
        return;
      }

      mistUniforms.uMouseWorld.value.set(wx, wz);
      mistCanopy.cursorRing.position.set(wx, wy + 0.16, wz);

      if (stateRef.current.mistEnabled) {
        const changed = revealDiscoveryCircle(
          discoveryGrid,
          wx,
          wz,
          mistUniforms.uVisionRadius.value * 0.94,
        );
        if (changed) {
          discoveryTex.needsUpdate = true;
        }
      }
    };

    const emitCombinedSelection = () => {
      const base = world.getSelectedUnitSummaries();
      const edProxies = levelEditor.getSelectableProxies();
      if (edProxies.length === 0) {
        callbacksRef.current.onSelectionChange(base);
        return;
      }
      const extra: SelectableUnitSummary[] = [];
      for (const p of edProxies) {
        if (!p.selected) continue;
        extra.push({
          id: p.id,
          label: p.label,
          kind: p.kind,
          subType: p.subType,
          x: p.x,
          y: p.y,
          z: p.z,
          commandMode: p.commandMode,
        });
      }
      callbacksRef.current.onSelectionChange(extra.length > 0 ? [...base, ...extra] : base);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (stateRef.current.gameMode === 'MODE_EDITOR' && levelEditor.isDraggingGizmo()) {
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          const updated = levelEditor.handleEditorPointerMove(ndcX, ndcY, cameraRig.camera);
          if (updated) {
            callbacksRef.current.onEditorTransformEntity?.(updated);
          }
        }
        return;
      }

      updateMouseDiscovery(e.clientX, e.clientY);
      if (
        leftDown &&
        stateRef.current.gameState === 'playing' &&
        stateRef.current.gameMode === 'MODE_RTS' &&
        marqueeRef.current
      ) {
        const moved = Math.hypot(e.clientX - leftDownX, e.clientY - leftDownY);
        if (moved > 6) {
          const box = normalizeMarqueeRect(leftDownX, leftDownY, e.clientX, e.clientY);
          const el = marqueeRef.current;
          el.style.display = 'block';
          el.style.left = `${box.minX}px`;
          el.style.top = `${box.minY}px`;
          el.style.width = `${box.width}px`;
          el.style.height = `${box.height}px`;
        } else {
          hideMarqueeBox();
        }
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (stateRef.current.gameMode === 'MODE_EDITOR') {
        if (e.button === 0) {
          const rect = renderer.domElement.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
            const res = levelEditor.handleEditorPointerDown(
              ndcX,
              ndcY,
              cameraRig.camera,
              stateRef.current.armedTemplateId,
            );
            if (res.startedGizmoDrag) {
              cameraRig.controls.enabled = false;
            }
            if (res.placed) {
              callbacksRef.current.onEditorPlaceEntity?.(res.placed);
              callbacksRef.current.onEditorTelemetry?.(levelEditor.getTelemetryReport());
            }
            callbacksRef.current.onEditorSelectEntity?.(res.hitEntityId);
          }
        }
        return;
      }

      if (e.button === 0) {
        leftDown = true;
        leftDownX = e.clientX;
        leftDownY = e.clientY;
        hideMarqueeBox();
      } else if (e.button === 2) {
        rightDown = true;
        rightDownX = e.clientX;
        rightDownY = e.clientY;
      }
      updateMouseDiscovery(e.clientX, e.clientY);
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (stateRef.current.gameMode === 'MODE_EDITOR') {
        if (levelEditor.isDraggingGizmo()) {
          levelEditor.handleEditorPointerUp();
          const preset = CAMERA_PRESETS.find((c) => c.id === cameraRig.getMode());
          cameraRig.controls.enabled = preset ? preset.kind === 'rotational' : true;
          callbacksRef.current.onEditorTelemetry?.(levelEditor.getTelemetryReport());
        }
        return;
      }

      const gs = stateRef.current.gameState;
      if (e.button === 0 && leftDown) {
        leftDown = false;
        hideMarqueeBox();
        if (gs !== 'playing' || stateRef.current.gameMode !== 'MODE_RTS') return;

        const rect = renderer.domElement.getBoundingClientRect();
        const moved = Math.hypot(e.clientX - leftDownX, e.clientY - leftDownY);

        // Outpost defense placement mode (Yuka's structures)
        const placeKind = stateRef.current.placingPropKind;
        if (placeKind && moved <= 6) {
          pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
          raycaster.setFromCamera(pointerNdc, cameraRig.camera);
          const hits = raycaster.intersectObject(world.terrainMesh, false);
          if (hits.length > 0) {
            const pt = hits[0].point;
            const placed = siren.placeDefenseProp(placeKind, pt.x, pt.z, Math.random() * Math.PI * 2);
            if (placed) {
              audio.playBoardVehicleSound(true);
              callbacksRef.current.onDefensePlaced(placeKind);
              callbacksRef.current.onSirenReport(siren.getSnapshot());
            }
          }
          return;
        }

        const additive = e.shiftKey || e.ctrlKey || e.metaKey;
        if (moved > 6) {
          if (!additive) {
            for (const p of levelEditor.getSelectableProxies()) {
              if (p.selected) levelEditor.setMovableSelected(p.id, false);
            }
          }
          world.selectUnitsByMarquee(
            cameraRig.camera,
            leftDownX,
            leftDownY,
            e.clientX,
            e.clientY,
            rect,
            additive,
          );
          emitCombinedSelection();
          return;
        }

        // Single Left-Click: select built-in unit or placed Tank/Boat/Vehicle/Pet, else check cover strike
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, cameraRig.camera);

        const clickRes = world.clickSelectUnitAtPoint(
          cameraRig.camera,
          raycaster,
          e.clientX,
          e.clientY,
          rect,
          additive,
        );
        if (clickRes.hitId) {
          if (!additive) {
            for (const p of levelEditor.getSelectableProxies()) {
              if (p.selected) levelEditor.setMovableSelected(p.id, false);
            }
          }
          emitCombinedSelection();
          return;
        }

        // Check placed Level Editor movable units (Tanks, Vehicles, Boats, Humans, Pets)
        const edProxies = levelEditor.getSelectableProxies();
        if (edProxies.length > 0) {
          const edRoots = edProxies.map((p) => p.object);
          const edHits = raycaster.intersectObjects(edRoots, true);
          if (edHits.length > 0) {
            const edId = edHits[0].object.userData.__editorEntityId as string | undefined;
            if (edId) {
              if (!additive) {
                world.setSelectedUnitIds([]);
                for (const p of edProxies) {
                  levelEditor.setMovableSelected(p.id, p.id === edId);
                }
              } else {
                const cur = edProxies.find((p) => p.id === edId);
                levelEditor.setMovableSelected(edId, !cur?.selected);
              }
              emitCombinedSelection();
              return;
            }
          }
        }

        if (!additive) {
          for (const p of edProxies) {
            if (p.selected) levelEditor.setMovableSelected(p.id, false);
          }
        }
        emitCombinedSelection();

        const coverHits = raycaster.intersectObjects(world.coverHitProxies, false);
        if (coverHits.length > 0) {
          const coverId = coverHits[0].object.userData.coverId as string | undefined;
          if (coverId) {
            callbacksRef.current.onCoverClick(coverId);
          }
        }
        return;
      }

      if (e.button === 2 && rightDown) {
        rightDown = false;
        if (gs !== 'playing' || stateRef.current.gameMode !== 'MODE_RTS') return;
        const moved = Math.hypot(e.clientX - rightDownX, e.clientY - rightDownY);
        if (moved > 6) return; // Ignore camera orbit drags

        const edSelected = levelEditor.getSelectableProxies().filter((p) => p.selected);
        if (world.getSelectedUnitIds().length === 0 && edSelected.length === 0) return;

        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, cameraRig.camera);

        let orderedAny = false;
        if (world.getSelectedUnitIds().length > 0) {
          const orderRes = world.issueRtsOrderAtRay(raycaster);
          if (orderRes.orderKind) orderedAny = true;
        }
        if (edSelected.length > 0) {
          const terrainHits = raycaster.intersectObject(world.terrainMesh, false);
          let tx: number | null = null;
          let tz: number | null = null;
          if (terrainHits.length > 0) {
            tx = terrainHits[0].point.x;
            tz = terrainHits[0].point.z;
          } else if (raycaster.ray.intersectPlane(fallbackPlane, planeHit)) {
            tx = THREE.MathUtils.clamp(planeHit.x, -WORLD_PLAY_HALF_EXTENT, WORLD_PLAY_HALF_EXTENT);
            tz = THREE.MathUtils.clamp(planeHit.z, -WORLD_PLAY_HALF_EXTENT, WORLD_PLAY_HALF_EXTENT);
          }
          if (tx !== null && tz !== null) {
            edSelected.forEach((p, idx) => {
              const ox = (idx - (edSelected.length - 1) * 0.5) * 2.6;
              levelEditor.issueMovableOrder(p.id, tx! + ox, tz!);
            });
            orderedAny = true;
          }
        }
        if (orderedAny) {
          audio.unlock();
          emitCombinedSelection();
        }
      }
    };

    const handleCancelDrag = () => {
      leftDown = false;
      rightDown = false;
      if (levelEditor.isDraggingGizmo()) {
        levelEditor.handleEditorPointerUp();
        const preset = CAMERA_PRESETS.find((c) => c.id === cameraRig.getMode());
        cameraRig.controls.enabled = preset ? preset.kind === 'rotational' : true;
      }
      hideMarqueeBox();
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('blur', handleCancelDrag);
    renderer.domElement.addEventListener('contextmenu', handleContextMenu);

    // ResizeObserver for crisp viewport sizing
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(1, entry.contentRect.width);
      const h = Math.max(1, entry.contentRect.height);
      cameraRig.resize(w / h);
      renderer.setSize(w, h);
      renderer.render(scene, cameraRig.camera);
    });
    resizeObserver.observe(container);

    // Smooth interpolated weather & Time-of-Day state
    let curWind = initialPreset.windSpeedMps;
    let curSnow = initialPreset.snowIntensity;
    let curRain = initialPreset.rainIntensity;
    let curFog = initialLighting.fogDensity;
    let curWet = initialPreset.wetness;
    let curSun = initialLighting.sunIntensity;
    let curAmbient = initialLighting.ambientIntensity;
    let curRim = initialTimePreset.rimIntensity;
    let curNight = initialLighting.nightFactor;
    const curSunDir = new THREE.Vector3(...initialTimePreset.sunDir);
    const targetSunDir = new THREE.Vector3(...initialTimePreset.sunDir);
    const weatherHorizonCol = new THREE.Color(initialPreset.skyHorizonHex);
    const weatherTopCol = new THREE.Color(initialPreset.skyTopHex);
    const timeHorizonCol = new THREE.Color(initialTimePreset.skyHorizonHex);
    const timeTopCol = new THREE.Color(initialTimePreset.skyTopHex);
    const targetSkyColor = new THREE.Color();
    const targetTopColor = new THREE.Color();
    const targetSunColor = new THREE.Color(initialTimePreset.sunColorHex);
    const abyssalHorizonCol = new THREE.Color(0x0d1322);
    const abyssalTopCol = new THREE.Color(0x050812);

    let lastTime = performance.now();
    let simElapsed = 0;
    let lastReportTime = 0;
    let frameId = 0;
    let disposed = false;
    const actorProbes: ActorPositionProbe[] = [];
    const pendingCoverSync = new Map<string, DestructibleCoverState>();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(0.12, Math.max(0.001, rawDt));

      const {
        gameState: gs,
        weather: wKind,
        timeOfDay: tod,
        temperatureC: tempC,
        mistEnabled: mistOn,
      } = stateRef.current;
      const targetPreset = WEATHER_PRESETS[wKind];
      const timePreset = TIME_OF_DAY_PRESETS[tod];
      const computedLight = computeTimeLightingParams(wKind, tod);

      // Smoothly transition atmosphere, time-of-day sky & survival horror fog
      const blend = isSoftwareGl ? Math.min(1, dt * 6.5) : 1 - Math.exp(-3.6 * dt);
      curWind = THREE.MathUtils.lerp(curWind, targetPreset.windSpeedMps, blend);
      curSnow = THREE.MathUtils.lerp(curSnow, targetPreset.snowIntensity, blend);
      curRain = THREE.MathUtils.lerp(curRain, targetPreset.rainIntensity, blend);
      curFog = THREE.MathUtils.lerp(curFog, computedLight.fogDensity, blend);
      curWet = THREE.MathUtils.lerp(curWet, targetPreset.wetness, blend);
      curSun = THREE.MathUtils.lerp(curSun, computedLight.sunIntensity, blend);
      curAmbient = THREE.MathUtils.lerp(curAmbient, computedLight.ambientIntensity, blend);
      curRim = THREE.MathUtils.lerp(curRim, timePreset.rimIntensity, blend);
      curNight = THREE.MathUtils.lerp(curNight, computedLight.nightFactor, blend);

      targetSunDir.set(...timePreset.sunDir);
      curSunDir.lerp(targetSunDir, blend);
      sunLight.position.copy(curSunDir);

      weatherHorizonCol.setHex(targetPreset.skyHorizonHex);
      weatherTopCol.setHex(targetPreset.skyTopHex);
      timeHorizonCol.setHex(timePreset.skyHorizonHex);
      timeTopCol.setHex(timePreset.skyTopHex);

      // Blend weather sky with morning/afternoon/night mood (night dominates sky darkness)
      const timeWeight = tod === 'night' ? 0.88 : tod === 'morning' ? 0.65 : 0.45;
      targetSkyColor.copy(weatherHorizonCol).lerp(timeHorizonCol, timeWeight);
      targetTopColor.copy(weatherTopCol).lerp(timeTopCol, timeWeight);
      bgColor.lerp(targetSkyColor, blend);
      topSkyColor.lerp(targetTopColor, blend);

      const isRpgBattle = stateRef.current.gameMode === 'MODE_RPG_BATTLE' && battle.isActive();
      const darkFactor = isRpgBattle ? 0.92 : siren.getDarknessFactor();
      if (darkFactor > 0.01) {
        bgColor.lerp(abyssalHorizonCol, darkFactor * 0.92);
        topSkyColor.lerp(abyssalTopCol, darkFactor * 0.94);
      }

      fog.color.copy(bgColor);
      fog.density = isRpgBattle
        ? 0.028
        : THREE.MathUtils.lerp(curFog, Math.max(curFog, 0.026), darkFactor);
      sunLight.intensity = isRpgBattle ? 0.08 : THREE.MathUtils.lerp(curSun, 0.14, darkFactor);
      hemiLight.intensity = isRpgBattle ? 0.12 : THREE.MathUtils.lerp(curAmbient, 0.24, darkFactor);
      rimLight.intensity = isRpgBattle ? 0.1 : THREE.MathUtils.lerp(curRim, 0.32, darkFactor);
      renderer.toneMappingExposure = THREE.MathUtils.lerp(
        renderer.toneMappingExposure,
        isRpgBattle ? 1.02 : THREE.MathUtils.lerp(timePreset.exposure, 0.86, darkFactor),
        blend,
      );

      if (tod === 'night') targetSunColor.setHex(0x88b0e6);
      else if (tod === 'morning') targetSunColor.setHex(0xffc68f);
      else if (wKind === 'rain') targetSunColor.setHex(0xb8cee2);
      else targetSunColor.setHex(0xffe7c4);
      sunLight.color.lerp(targetSunColor, blend);

      animeSky.material.uniforms.uTopColor.value.copy(topSkyColor);
      animeSky.material.uniforms.uHorizonColor.value.copy(bgColor);
      animeSky.material.uniforms.uSunDir.value.copy(curSunDir).normalize();
      animeSky.material.uniforms.uSunIntensity.value = sunLight.intensity;
      animeSky.material.uniforms.uNightFactor.value = Math.max(curNight, darkFactor);
      animeSky.material.uniforms.uTime.value = simElapsed;

      mistUniforms.uMistColor.value.copy(bgColor);
      mistUniforms.uNightFactor.value = Math.max(curNight, darkFactor);
      mistUniforms.uMistEnabled.value =
        gs === 'playing' && !isRpgBattle && mistOn ? 1.0 : 0.0;
      mistCanopy.cursorRing.visible = gs === 'playing' && !isRpgBattle && mistOn;

      if (stateRef.current.gustPulse > 0.001) {
        stateRef.current.gustPulse = Math.max(0, stateRef.current.gustPulse - dt * 0.45);
      }
      if (stateRef.current.sirenShake > 0.001) {
        stateRef.current.sirenShake = Math.max(0, stateRef.current.sirenShake - dt * 0.4);
      }

      if (gs !== 'paused') {
        simElapsed += dt;
        mistUniforms.uTime.value = simElapsed;

        if (isRpgBattle) {
          battle.update(dt, simElapsed, cameraRig.camera);
          if (now - lastReportTime > 90) {
            lastReportTime = now;
            callbacksRef.current.onBattleReport(battle.getSnapshot());
          }
        } else {
          const { avgUnitSpeedMult } = world.update(
            dt,
            simElapsed,
            tempC,
            wKind,
            curWind,
            curWet,
            stateRef.current.gustPulse,
            (fx, fy, fz, facing, slopePitch, slopeRoll) => {
              particles.spawnFootprint(fx, fy, fz, facing, slopePitch, slopeRoll);
            },
            tod,
            gs === 'playing',
            (shot) => {
              const fromY = Math.max(WATER_LEVEL, getTerrainHeight(shot.fromX, shot.fromZ)) + 1.32;
              const toY = Math.max(WATER_LEVEL, getTerrainHeight(shot.toX, shot.toZ)) + 1.08;
              particles.spawnNpcTracer(
                shot.fromX,
                fromY,
                shot.fromZ,
                shot.toX,
                toY,
                shot.toZ,
                shot.isRifle,
              );
              audio.playGunshot(shot.isRifle);
            },
          );

          const squadPositions: Array<{ x: number; z: number }> = [];
          actorProbes.length = 0;
          for (const m of world.squadUnits.values()) {
            const pose = world.getSquadMemberPose(m.id);
            if (pose) {
              squadPositions.push({ x: pose.x, z: pose.z });
              actorProbes.push({
                id: m.id,
                kind: 'human',
                x: pose.x,
                z: pose.z,
              });
            }
          }
          for (const veh of world.vehicleFleet.vehicles) {
            actorProbes.push({
              id: veh.id,
              kind: 'vehicle',
              x: veh.x,
              z: veh.z,
              label: veh.label,
            });
          }
          actorProbes.push(
            {
              id: 'ship-flagship',
              kind: 'boat',
              x: world.ship.group.position.x,
              z: world.ship.group.position.z,
            },
            {
              id: 'ship-galleon',
              kind: 'boat',
              x: world.galleon.group.position.x,
              z: world.galleon.group.position.z,
            },
          );

          levelEditor.update(
            dt,
            simElapsed,
            actorProbes,
            gs === 'playing' && stateRef.current.gameMode === 'MODE_RTS',
          );
          const edDeltas = levelEditor.consumeResourceDeltas();
          if (edDeltas.scrap > 0 || edDeltas.cores > 0) {
            callbacksRef.current.onEditorResourceBonus?.(edDeltas.scrap, edDeltas.cores);
          }

          const sirenRes = siren.update({
            dt,
            elapsed: simElapsed,
            inRtsPlaying: gs === 'playing' && stateRef.current.gameMode === 'MODE_RTS',
            cursorWorldX: mistUniforms.uMouseWorld.value.x,
            cursorWorldZ: mistUniforms.uMouseWorld.value.y,
            squadPositions,
          });
          if (sirenRes.autoTriggeredNow) {
            audio.playSirenFoghorn();
            stateRef.current.sirenShake = 1.0;
          }
          if (sirenRes.squadEnteredAnomaly && stateRef.current.gameMode === 'MODE_RTS') {
            const snap = siren.getAnomalySnapshot();
            if (snap) {
              callbacksRef.current.onAnomalyIntercept(snap.archetypeId, sirenRes.illuminatedResolve);
            }
          }

          let campaignStatus: AnomalyBurnTickResult | null = null;
          if (gs === 'playing' && stateRef.current.gameMode === 'MODE_RTS') {
            campaignStatus = world.applyAnomalyBurnTick(
              dt,
              siren.getAnomalySnapshot(),
              (cov) => {
                pendingCoverSync.set(cov.id, cov);
              },
            );
            if (campaignStatus.gameOverReason) {
              if (pendingCoverSync.size > 0) {
                callbacksRef.current.onCoversBatchSync?.(Array.from(pendingCoverSync.values()));
                pendingCoverSync.clear();
              }
              callbacksRef.current.onCampaignStatusChange?.(campaignStatus);
              callbacksRef.current.onGameOver?.(campaignStatus.gameOverReason);
            }
          }

          const focus = cameraRig.getFocusPoint();
          particles.update(
            dt,
            simElapsed,
            focus.x,
            focus.z,
            Math.max(curSnow, darkFactor * 0.9),
            curRain,
            curWind + darkFactor * 4.0,
            tempC,
            stateRef.current.gustPulse,
          );

          if (gs === 'playing') {
            audio.updateAmbience(wKind, curWind + stateRef.current.gustPulse * 8 + darkFactor * 4, true);
          }

          if (now - lastReportTime > 180) {
            lastReportTime = now;
            callbacksRef.current.onUnitSpeedReport(avgUnitSpeedMult);
            callbacksRef.current.onDiscoveryReport(getDiscoveryProgressPercent(discoveryGrid));
            callbacksRef.current.onTacticalReport(world.getTacticalTelemetry());
            callbacksRef.current.onSirenReport(siren.getSnapshot());
            callbacksRef.current.onEditorTelemetry?.(levelEditor.getTelemetryReport());
            if (pendingCoverSync.size > 0) {
              callbacksRef.current.onCoversBatchSync?.(Array.from(pendingCoverSync.values()));
              pendingCoverSync.clear();
            }
            if (campaignStatus) {
              callbacksRef.current.onCampaignStatusChange?.(campaignStatus);
            }
            if (
              world.getSelectedUnitIds().length > 0 ||
              levelEditor.getSelectableProxies().some((p) => p.selected)
            ) {
              emitCombinedSelection();
            }
          }
        }
      }

      if (!isRpgBattle) {
        cameraRig.update(dt, simElapsed);
        // Subtle breathing/handheld sway & foghorn micro-shake during active Siren event
        if (darkFactor > 0.05 && gs === 'playing') {
          const sway = 0.06 * darkFactor;
          cameraRig.camera.position.x +=
            Math.sin(simElapsed * 1.15) * sway +
            (Math.random() - 0.5) * stateRef.current.sirenShake * 0.24;
          cameraRig.camera.position.y +=
            Math.cos(simElapsed * 0.85) * sway * 0.65 +
            (Math.random() - 0.5) * stateRef.current.sirenShake * 0.18;
        }
      }

      horrorOverlay.update({
        elapsed: simElapsed,
        sirenIntensity: isRpgBattle ? 0.55 : darkFactor * 0.88,
        dreadRatio: isRpgBattle ? battle.getDreadRatio() : darkFactor * 0.35,
        lowHpRatio: isRpgBattle ? battle.getLowHpRatio() : 0,
        screechShock: isRpgBattle ? battle.getScreechShock() : 0,
      });

      renderer.render(scene, cameraRig.camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (isSoftwareGl) {
      renderer.render(scene, cameraRig.camera);
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('blur', handleCancelDrag);
      renderer.domElement.removeEventListener('contextmenu', handleContextMenu);
      streamer.dispose();
      cameraRig.dispose();
      particles.dispose();
      battle.dispose();
      levelEditor.dispose();
      siren.dispose();
      horrorOverlay.dispose();
      world.dispose();
      animeSky.mesh.geometry.dispose();
      animeSky.material.dispose();
      mistCanopy.dispose();
      discoveryTex.dispose();
      textures.dispose();
      envTex.dispose();
      audio.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
    // Intentionally mounted once so HUD state updates never recreate WebGLRenderer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <div
        ref={mountRef}
        data-testid="world-canvas"
        className="fixed inset-0 w-full h-full cursor-crosshair select-none"
      />
      <div
        ref={marqueeRef}
        data-testid="rts-marquee-box"
        aria-hidden="true"
        className="fixed pointer-events-none z-20 hidden border-2 border-cyan-300 bg-cyan-400/20 shadow-[0_0_0_1px_rgba(8,145,178,0.65)]"
      />
    </>
  );
});
