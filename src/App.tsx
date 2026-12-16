import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Crosshair, Flame, Hammer, Package, Radio, RotateCcw, Skull, Swords, X } from 'lucide-react';
import { DockablePanel } from './components/DockablePanel';
import { GameHud } from './components/GameHud';
import { LevelEditorHUD } from './components/LevelEditorHUD';
import { LoadingStatusOverlay } from './components/LoadingStatusOverlay';
import { StormTransitionOverlay, UIBattleHUD } from './components/UIBattleHUD';
import { WorldCanvas, type WorldHandle } from './components/WorldCanvas';
import {
  canExitBattleFSM,
  type BattleUiSnapshot,
} from './engine/BattleSystemRPG';
import { HORROR_ARCHETYPE_LIST, HORROR_ARCHETYPES } from './engine/EnemyMeshFactory';
import {
  INITIAL_SALVAGE_INVENTORY,
  type GameModeFSM,
  type HeroSkillDef,
  type HorrorArchetypeId,
  type SalvageInventory,
} from './engine/HeroKits';
import {
  OUTPOST_PROP_CATALOG,
  SIREN_CYCLE_SECONDS,
  type OutpostPropKind,
  type SirenSnapshot,
} from './engine/SirenManager';
import {
  clearCampaignSave,
  loadCampaignSave,
  saveCampaignState,
  type CampaignSaveData,
} from './engine/campaignStorage';
import {
  cloneLevelDocument,
  createEmptyLevelDocument,
  deleteLevelSlotFromBrowser,
  listSavedLevelSlots,
  parseLevelDocumentJson,
  saveLevelSlotToBrowser,
  serializeLevelDocument,
} from './engine/levelEditorStorage';
import type {
  EditorGizmoMode,
  EditorTelemetryReport,
  LevelDesignDocument,
  LevelEntityRecord,
} from './engine/levelEditorTypes';
import {
  createInitialAssetProgressItems,
  type AssetProgressItem,
  type CharacterId,
  type SquadStance,
} from './engine/r2Characters';
import {
  applyCoverDamage,
  CAMERA_PRESETS,
  createInitialCoverStates,
  getNextDynamicWeather,
  getNextTimeOfDay,
  getTerrainHeight,
  WEATHER_PRESETS,
  type CameraModeId,
  type DestructibleCoverState,
  type TimeOfDayKind,
  type WeatherKind,
} from './engine/simulation';
import type { SelectableUnitKind, SelectableUnitSummary } from './engine/rtsSelection';
import type { AnomalyBurnTickResult, TacticalTelemetry } from './engine/worldBuilder';

function getInitialGameState(): 'title' | 'playing' {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      return 'playing';
    }
  }
  return 'title';
}

function hydrateInitialCovers(saved: CampaignSaveData | null): DestructibleCoverState[] {
  const base = createInitialCoverStates();
  if (!saved?.world?.covers) return base;
  return base.map((c) => {
    const match = saved.world.covers.find((sc) => sc.id === c.id);
    if (!match) return c;
    return { ...c, hp: match.hp, status: match.status };
  });
}

export default function App() {
  const worldRef = useRef<WorldHandle | null>(null);
  const [initialSave] = useState<CampaignSaveData | null>(() => loadCampaignSave());

  const [gameState, setGameState] = useState<'title' | 'playing' | 'paused'>(getInitialGameState);
  const [weather, setWeather] = useState<WeatherKind>(() => initialSave?.weather ?? 'snow');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDayKind>(() => initialSave?.timeOfDay ?? 'afternoon');
  const [autoCycleTime, setAutoCycleTime] = useState<boolean>(() => initialSave?.autoCycleTime ?? false);
  const [temperatureC, setTemperatureC] = useState<number>(
    () => initialSave?.temperatureC ?? WEATHER_PRESETS.snow.baseTempC,
  );
  const [autoCycleWeather, setAutoCycleWeather] = useState<boolean>(
    () => initialSave?.autoCycleWeather ?? false,
  );
  const [cameraMode, setCameraMode] = useState<CameraModeId>('free-orbit');
  const [unitSpeedMult, setUnitSpeedMult] = useState<number>(0.8);
  const [covers, setCovers] = useState<DestructibleCoverState[]>(() => hydrateInitialCovers(initialSave));
  const [lastHitCoverLabel, setLastHitCoverLabel] = useState<string | null>(null);
  const [torchesLit, setTorchesLit] = useState<boolean>(() => initialSave?.torchesLit ?? true);
  const [mistEnabled, setMistEnabled] = useState<boolean>(() => initialSave?.mistEnabled ?? true);
  const [discoveredPercent, setDiscoveredPercent] = useState<number>(3);
  const [muted, setMuted] = useState<boolean>(false);
  const [dockOpen, setDockOpen] = useState<boolean>(true);
  const [assetItems, setAssetItems] = useState<AssetProgressItem[]>(() =>
    createInitialAssetProgressItems(),
  );
  const [loadedCharacterIds, setLoadedCharacterIds] = useState<CharacterId[]>([]);
  const [squadStance, setSquadStance] = useState<SquadStance>('patrol');
  const [assetsDrawerOpen, setAssetsDrawerOpen] = useState<boolean>(true);
  const [tacticalTelemetry, setTacticalTelemetry] = useState<TacticalTelemetry>({
    waveNumber: 0,
    enemiesActive: 0,
    enemiesEliminated: 0,
    npcStates: {},
  });
  const [selectedUnits, setSelectedUnits] = useState<SelectableUnitSummary[]>([]);

  // Strict FSM isolation between RTS exploration and locked FFVII RPG battle
  const [gameMode, setGameMode] = useState<GameModeFSM>('MODE_RTS');
  const [transitionLabel, setTransitionLabel] = useState<string>('');
  const [sirenSnapshot, setSirenSnapshot] = useState<SirenSnapshot>({
    active: false,
    countdownSec: SIREN_CYCLE_SECONDS,
    darknessFactor: 0,
    cycleCount: initialSave?.sirenCycleCount ?? 0,
    anomaly: null,
    defenseCount: 12,
    illuminatedCount: 3,
  });
  const [selectedArchetype, setSelectedArchetype] = useState<HorrorArchetypeId>('tentacle-abomination');
  const [fortifyOpen, setFortifyOpen] = useState<boolean>(false);
  const [inventoryOpen, setInventoryOpen] = useState<boolean>(false);
  const [placingPropKind, setPlacingPropKind] = useState<OutpostPropKind | null>(null);
  const [inventory, setInventory] = useState<SalvageInventory>(
    () => initialSave?.inventory ?? INITIAL_SALVAGE_INVENTORY,
  );
  const [battleSnapshot, setBattleSnapshot] = useState<BattleUiSnapshot | null>(null);
  const [campaignStatus, setCampaignStatus] = useState<AnomalyBurnTickResult | null>(null);
  const [gameOverReason, setGameOverReason] = useState<'main-base-destroyed' | 'all-heroes-dead' | null>(null);
  const [saveStatusText, setSaveStatusText] = useState<string | null>(null);
  const saveToastTimerRef = useRef<number | null>(null);
  const transitionTimerRef = useRef<number | null>(null);

  // Zen View (collapse/restore all dockable HUD panels via [Z])
  const [zenActive, setZenActive] = useState<boolean>(false);
  const [zenCollapsedSeq, setZenCollapsedSeq] = useState<{ collapsed: boolean; seq: number } | null>(
    null,
  );

  // 4-Panel Level Editor Studio State
  const [levelDoc, setLevelDoc] = useState<LevelDesignDocument>(() => createEmptyLevelDocument());
  const [savedSlots, setSavedSlots] = useState<LevelDesignDocument[]>(() => listSavedLevelSlots());
  const [selectedEditorEntityId, setSelectedEditorEntityId] = useState<string | null>(null);
  const [armedTemplateId, setArmedTemplateId] = useState<string | null>(null);
  const [gizmoMode, setGizmoMode] = useState<EditorGizmoMode>('translate');
  const [editorTelemetry, setEditorTelemetry] = useState<EditorTelemetryReport>({
    entityCount: 0,
    spawnFlagCount: 0,
    statuses: {},
    spawnedRuntimeCount: 0,
    activeFiresCount: 0,
    recentEventText: null,
    scrapBonusDelta: 0,
    coreBonusDelta: 0,
  });
  const [isPlayTestingLevel, setIsPlayTestingLevel] = useState<boolean>(false);
  const prePlayTestSnapshotRef = useRef<LevelDesignDocument | null>(null);

  // Sync document.body.dataset.state & mode for deterministic observability
  useEffect(() => {
    document.body.dataset.state = gameState;
    document.body.dataset.mode = gameMode;
  }, [gameState, gameMode]);

  useEffect(() => {
    return () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
      if (saveToastTimerRef.current !== null) {
        window.clearTimeout(saveToastTimerRef.current);
      }
    };
  }, []);

  const persistCampaignNow = useCallback(
    (showToast: boolean) => {
      const worldSnap = worldRef.current?.getCampaignSnapshot();
      if (!worldSnap) return;
      saveCampaignState({
        version: 2,
        savedAt: new Date().toISOString(),
        weather,
        timeOfDay,
        temperatureC,
        torchesLit,
        mistEnabled,
        autoCycleWeather,
        autoCycleTime,
        sirenCycleCount: worldRef.current?.getSirenCycleCount() ?? sirenSnapshot.cycleCount,
        inventory,
        world: worldSnap,
      });
      if (showToast) {
        setSaveStatusText('Saved to browser database');
        if (saveToastTimerRef.current !== null) {
          window.clearTimeout(saveToastTimerRef.current);
        }
        saveToastTimerRef.current = window.setTimeout(() => {
          setSaveStatusText(null);
          saveToastTimerRef.current = null;
        }, 2000);
      }
    },
    [
      autoCycleTime,
      autoCycleWeather,
      inventory,
      mistEnabled,
      sirenSnapshot.cycleCount,
      temperatureC,
      timeOfDay,
      torchesLit,
      weather,
    ],
  );

  // Periodic background auto-save to browser localStorage database every 8s while playing
  useEffect(() => {
    if (gameState !== 'playing' || gameMode !== 'MODE_RTS') return;
    const timer = window.setInterval(() => {
      persistCampaignNow(false);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [gameMode, gameState, persistCampaignNow]);

  const handleCoversBatchSync = useCallback((updated: DestructibleCoverState[]) => {
    if (updated.length === 0) return;
    const map = new Map(updated.map((c) => [c.id, c]));
    setCovers((prev) => prev.map((c) => map.get(c.id) ?? c));
  }, []);

  const handleGameOver = useCallback(
    (reason: 'main-base-destroyed' | 'all-heroes-dead') => {
      if (gameMode === 'MODE_GAME_OVER') return;
      setPlacingPropKind(null);
      setFortifyOpen(false);
      setInventoryOpen(false);
      setGameOverReason(reason);
      setGameMode('MODE_GAME_OVER');
      persistCampaignNow(false);
    },
    [gameMode, persistCampaignNow],
  );

  const handleRestartCampaign = useCallback(() => {
    clearCampaignSave();
    const fresh = createInitialCoverStates();
    setCovers(fresh);
    setInventory(INITIAL_SALVAGE_INVENTORY);
    setWeather('snow');
    setTimeOfDay('afternoon');
    setTemperatureC(WEATHER_PRESETS.snow.baseTempC);
    setAutoCycleWeather(false);
    setAutoCycleTime(false);
    setTorchesLit(true);
    setMistEnabled(true);
    setLastHitCoverLabel(null);
    setSelectedUnits([]);
    setGameOverReason(null);
    worldRef.current?.resetCampaignWorld(fresh);
    setGameMode('MODE_RTS');
    setGameState('playing');
  }, []);

  const handleTriggerSiren = useCallback(
    (arch?: HorrorArchetypeId) => {
      if (gameMode !== 'MODE_RTS') return;
      worldRef.current?.unlockAudio();
      worldRef.current?.triggerSiren(arch ?? selectedArchetype);
    },
    [gameMode, selectedArchetype],
  );

  const handleClearSiren = useCallback(() => {
    if (gameMode !== 'MODE_RTS') return;
    worldRef.current?.clearSiren();
  }, [gameMode]);

  const handleBeginBattleTransition = useCallback(
    (archetypeId: HorrorArchetypeId, illuminatedResolve: boolean) => {
      if (gameMode !== 'MODE_RTS') return;
      const spec = HORROR_ARCHETYPES[archetypeId];
      setPlacingPropKind(null);
      setFortifyOpen(false);
      setInventoryOpen(false);
      setTransitionLabel(
        `${spec.name} · ${illuminatedResolve ? 'Illuminated Resolve Active' : 'Total Darkness — High Dread'}`,
      );
      setGameMode('TRANSITION_TO_RPG');
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
      transitionTimerRef.current = window.setTimeout(() => {
        worldRef.current?.startRpgBattle({
          archetypeId,
          illuminatedResolve,
          inventory,
        });
        setGameMode('MODE_RPG_BATTLE');
        transitionTimerRef.current = null;
      }, 950);
    },
    [gameMode, inventory],
  );

  const handleFinishBattle = useCallback(() => {
    if (gameMode !== 'MODE_RPG_BATTLE' || !battleSnapshot) return;
    // Strict Battle Lock Rule: never exit until victory or defeat
    if (!canExitBattleFSM(battleSnapshot.outcome)) return;

    setTransitionLabel(
      battleSnapshot.outcome === 'victory'
        ? 'Salvage secured · Clearing Siren storm...'
        : 'Regrouping squad at Thermal Outpost...',
    );
    setGameMode('TRANSITION_TO_RTS');
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
    }
    transitionTimerRef.current = window.setTimeout(() => {
      const loot = worldRef.current?.exitRpgBattle();
      if (loot) {
        setInventory((prev) => {
          const nextExp = prev.totalExp + loot.exp;
          const nextLevel = 1 + Math.floor(nextExp / 450);
          const alreadyHas =
            loot.stolenWeapon &&
            prev.secretWeapons.some((w) => w.id === loot.stolenWeapon!.id);
          return {
            scrap: prev.scrap + loot.scrap,
            mutagenCores: prev.mutagenCores + loot.mutagenCores,
            totalExp: nextExp,
            level: nextLevel,
            secretWeapons:
              loot.stolenWeapon && !alreadyHas
                ? [...prev.secretWeapons, loot.stolenWeapon]
                : prev.secretWeapons,
            defeatedAnomalies: prev.defeatedAnomalies + 1,
          };
        });
      }
      setBattleSnapshot(null);
      setGameMode('MODE_RTS');
      transitionTimerRef.current = null;
      window.setTimeout(() => persistCampaignNow(false), 120);
    }, 900);
  }, [battleSnapshot, gameMode, persistCampaignNow]);

  const handleDefensePlaced = useCallback((kind: OutpostPropKind) => {
    const item = OUTPOST_PROP_CATALOG.find((c) => c.kind === kind);
    if (!item) return;
    setInventory((prev) => ({
      ...prev,
      scrap: Math.max(0, prev.scrap - item.costScrap),
    }));
    setPlacingPropKind(null);
  }, []);

  const handleBattlePauseAtb = useCallback((paused: boolean) => {
    worldRef.current?.battleSetAtbPaused(paused);
  }, []);
  const handleBattleSelectHero = useCallback((heroId: CharacterId) => {
    worldRef.current?.battleSelectHero(heroId);
  }, []);
  const handleBattleExecuteSkill = useCallback(
    (heroId: CharacterId, skill: HeroSkillDef, targetPartId?: string) => {
      worldRef.current?.battleExecuteSkill(heroId, skill, targetPartId);
    },
    [],
  );
  const handleBattleDefend = useCallback((heroId: CharacterId) => {
    worldRef.current?.battleDefend(heroId);
  }, []);
  const handleBattleSwapReserve = useCallback((frontHeroId: CharacterId) => {
    worldRef.current?.battleSwapReserve(frontHeroId);
  }, []);

  const handleStartWorld = useCallback(() => {
    setGameState('playing');
    document.body.dataset.state = 'playing';
    worldRef.current?.unlockAudio();
    worldRef.current?.selectCamera(cameraMode);
  }, [cameraMode]);

  const handleSelectCamera = useCallback((mode: CameraModeId) => {
    setCameraMode(mode);
    worldRef.current?.selectCamera(mode);
  }, []);

  const handleSelectWeather = useCallback((kind: WeatherKind) => {
    setWeather(kind);
    setTemperatureC(WEATHER_PRESETS[kind].baseTempC);
  }, []);

  const handleSelectTimeOfDay = useCallback((tod: TimeOfDayKind) => {
    setTimeOfDay(tod);
  }, []);

  // Auto-cycle weather every 14 seconds when enabled
  useEffect(() => {
    if (!autoCycleWeather || gameState !== 'playing') return;
    const timer = window.setInterval(() => {
      setWeather((prev) => {
        const next = getNextDynamicWeather(prev);
        setTemperatureC(WEATHER_PRESETS[next].baseTempC);
        return next;
      });
    }, 14000);
    return () => window.clearInterval(timer);
  }, [autoCycleWeather, gameState]);

  // Auto-cycle Morning -> Afternoon -> Night every 16 seconds when enabled
  useEffect(() => {
    if (!autoCycleTime || gameState !== 'playing') return;
    const timer = window.setInterval(() => {
      setTimeOfDay((prev) => getNextTimeOfDay(prev));
    }, 16000);
    return () => window.clearInterval(timer);
  }, [autoCycleTime, gameState]);

  const damageCoverById = useCallback((coverId: string, damage: number) => {
    setCovers((prev) =>
      prev.map((c) => {
        if (c.id !== coverId || c.status === 'destroyed') return c;
        const { next, debrisBurst, shatteredNow } = applyCoverDamage(c, damage);
        worldRef.current?.syncCover(next);
        worldRef.current?.spawnCoverDebris(
          c.x,
          getTerrainHeight(c.x, c.z),
          c.z,
          debrisBurst,
          c.kind === 'stone-wall',
        );
        worldRef.current?.playImpactSound(shatteredNow);
        setLastHitCoverLabel(`${c.label} (${next.hp}/${next.maxHp} HP)`);
        return next;
      }),
    );
  }, []);

  const strikeCoverById = useCallback(
    (coverId: string) => {
      damageCoverById(coverId, 55);
    },
    [damageCoverById],
  );

  const handleStrikeNextCover = useCallback(() => {
    const target = covers.find((c) => c.status !== 'destroyed');
    if (target) {
      strikeCoverById(target.id);
    }
  }, [covers, strikeCoverById]);

  const handleRepairCovers = useCallback(() => {
    const fresh = createInitialCoverStates();
    setCovers(fresh);
    setLastHitCoverLabel('All fortifications repaired');
    worldRef.current?.syncAllCovers(fresh);
  }, []);

  const handleToggleTorches = useCallback(() => {
    setTorchesLit((prev) => {
      const next = !prev;
      worldRef.current?.setTorchesLit(next);
      return next;
    });
  }, []);

  const handleTriggerGust = useCallback(() => {
    worldRef.current?.triggerWindGust();
  }, []);

  const handleFireCannons = useCallback(() => {
    worldRef.current?.fireShipCannons();
  }, []);

  const handleToggleMist = useCallback(() => {
    setMistEnabled((prev) => !prev);
  }, []);

  const handleResetMist = useCallback(() => {
    worldRef.current?.resetMist();
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      worldRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleAssetsProgress = useCallback(
    (items: AssetProgressItem[], loadedChars: CharacterId[]) => {
      setAssetItems(items);
      setLoadedCharacterIds(loadedChars);
    },
    [],
  );

  const handleSelectSquadStance = useCallback((stance: SquadStance) => {
    setSquadStance(stance);
    worldRef.current?.setSquadStance(stance);
  }, []);

  const handleFocusCharacter = useCallback((charId: CharacterId) => {
    setCameraMode('free-orbit');
    worldRef.current?.focusCharacter(charId);
  }, []);

  const handleFocusUnit = useCallback((unitId: string) => {
    setCameraMode('free-orbit');
    worldRef.current?.focusUnit(unitId);
  }, []);

  const handleSelectAllByKind = useCallback((kind: SelectableUnitKind | 'all') => {
    worldRef.current?.selectAllByKind(kind);
  }, []);

  const handleClearSelection = useCallback(() => {
    worldRef.current?.clearSelection();
  }, []);

  const handleCommandSelected = useCallback((action: 'patrol' | 'hold') => {
    worldRef.current?.commandSelectedUnits(action);
  }, []);

  const handleToggleTransform = useCallback(() => {
    worldRef.current?.toggleTransformSelected();
  }, []);

  const handleTriggerAnimalAction = useCallback(
    (action: 'attack' | 'hurt' | 'call-team' | 'toggle-fly') => {
      worldRef.current?.triggerAnimalAction(action);
    },
    [],
  );

  const handleToggleBoard = useCallback(() => {
    worldRef.current?.toggleBoardSelected();
  }, []);

  const handleRetryAsset = useCallback((id: string) => {
    worldRef.current?.retryAsset(id);
  }, []);

  const handleRetryAllFailed = useCallback(() => {
    worldRef.current?.retryAllFailed();
  }, []);

  const handleRestart = useCallback(() => {
    const fresh = createInitialCoverStates();
    setCovers(fresh);
    setWeather('snow');
    setTemperatureC(WEATHER_PRESETS.snow.baseTempC);
    setTorchesLit(true);
    setMistEnabled(true);
    setLastHitCoverLabel(null);
    setSelectedUnits([]);
    worldRef.current?.syncAllCovers(fresh);
    worldRef.current?.setTorchesLit(true);
    worldRef.current?.resetMist();
    worldRef.current?.clearSelection();
    setGameState('playing');
  }, []);

  const handleToggleZenView = useCallback(() => {
    setZenActive((prev) => {
      const next = !prev;
      setZenCollapsedSeq((cur) => ({ collapsed: next, seq: (cur?.seq ?? 0) + 1 }));
      return next;
    });
  }, []);

  const handleOpenLevelEditor = useCallback(() => {
    setPlacingPropKind(null);
    setFortifyOpen(false);
    setInventoryOpen(false);
    setIsPlayTestingLevel(false);
    const snap = prePlayTestSnapshotRef.current;
    if (snap) {
      const restored = cloneLevelDocument(snap);
      setLevelDoc(restored);
      worldRef.current?.editorLoadDocument(restored);
      prePlayTestSnapshotRef.current = null;
    } else {
      worldRef.current?.editorLoadDocument(levelDoc);
    }
    setGameMode('MODE_EDITOR');
    const camSpec = CAMERA_PRESETS.find((c) => c.id === cameraMode);
    if (camSpec && camSpec.kind === 'fixed') {
      setCameraMode('free-orbit');
      worldRef.current?.selectCamera('free-orbit');
    }
  }, [cameraMode, levelDoc]);

  const handleExitEditor = useCallback(() => {
    setArmedTemplateId(null);
    setIsPlayTestingLevel(false);
    setGameMode('MODE_RTS');
  }, []);

  const handleStartPlayTest = useCallback(() => {
    prePlayTestSnapshotRef.current = cloneLevelDocument(levelDoc);
    setArmedTemplateId(null);
    setIsPlayTestingLevel(true);
    setGameMode('MODE_RTS');
    worldRef.current?.editorApplyPlayTestSpawns();
  }, [levelDoc]);

  const handleEditorUpsertInDoc = useCallback((rec: LevelEntityRecord) => {
    setLevelDoc((prev) => {
      const exists = prev.entities.some((e) => e.id === rec.id);
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
        entities: exists
          ? prev.entities.map((e) => (e.id === rec.id ? rec : e))
          : [...prev.entities, rec],
      };
    });
  }, []);

  const handleEditorSelectEntity = useCallback((id: string | null) => {
    setSelectedEditorEntityId(id);
    worldRef.current?.editorSelectEntity(id);
  }, []);

  const handleEditorPlaceEntity = useCallback(
    (rec: LevelEntityRecord) => {
      handleEditorUpsertInDoc(rec);
      setSelectedEditorEntityId(rec.id);
    },
    [handleEditorUpsertInDoc],
  );

  const handleEditorDropNow = useCallback(
    (templateId: string) => {
      const placed = worldRef.current?.editorSpawnTemplateAtFocus(templateId);
      if (placed) {
        handleEditorUpsertInDoc(placed);
        setSelectedEditorEntityId(placed.id);
      }
    },
    [handleEditorUpsertInDoc],
  );

  const handleEditorUpdateEntity = useCallback(
    (updated: LevelEntityRecord) => {
      handleEditorUpsertInDoc(updated);
      worldRef.current?.editorUpsertEntity(updated);
    },
    [handleEditorUpsertInDoc],
  );

  const handleEditorDuplicate = useCallback(
    (id: string) => {
      const copy = worldRef.current?.editorDuplicateEntity(id);
      if (copy) {
        handleEditorUpsertInDoc(copy);
        setSelectedEditorEntityId(copy.id);
      }
    },
    [handleEditorUpsertInDoc],
  );

  const handleEditorDelete = useCallback((id: string) => {
    worldRef.current?.editorDeleteEntity(id);
    setLevelDoc((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      entities: prev.entities.filter((e) => e.id !== id),
    }));
    setSelectedEditorEntityId((cur) => (cur === id ? null : cur));
  }, []);

  const handleEditorSetGizmoMode = useCallback((mode: EditorGizmoMode) => {
    setGizmoMode(mode);
    worldRef.current?.editorSetGizmoMode(mode);
  }, []);

  const handleEditorLoadR2 = useCallback(
    (id: string, url: string) => {
      setLevelDoc((prev) => ({
        ...prev,
        updatedAt: new Date().toISOString(),
        entities: prev.entities.map((e) => (e.id === id ? { ...e, r2ModelUrl: url } : e)),
      }));
      worldRef.current?.editorLoadR2Mesh(id, url);
    },
    [],
  );

  const handleEditorSaveSlot = useCallback(() => {
    const nextSlots = saveLevelSlotToBrowser(levelDoc);
    setSavedSlots(nextSlots);
  }, [levelDoc]);

  const handleEditorLoadSlot = useCallback((slot: LevelDesignDocument) => {
    const cloned = cloneLevelDocument(slot);
    setLevelDoc(cloned);
    setSelectedEditorEntityId(cloned.entities[0]?.id ?? null);
    worldRef.current?.editorLoadDocument(cloned);
  }, []);

  const handleEditorDeleteSlot = useCallback((id: string) => {
    setSavedSlots(deleteLevelSlotFromBrowser(id));
  }, []);

  const handleEditorExportJson = useCallback(() => {
    const json = serializeLevelDocument(levelDoc);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = levelDoc.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'frosthold-level';
    a.download = `${slug}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [levelDoc]);

  const handleEditorImportJson = useCallback((raw: string): { ok: boolean; error?: string } => {
    const res = parseLevelDocumentJson(raw);
    if (!res.ok || !res.doc) {
      return { ok: false, error: res.ok ? 'Invalid level JSON.' : res.error };
    }
    setLevelDoc(res.doc);
    setSelectedEditorEntityId(res.doc.entities[0]?.id ?? null);
    worldRef.current?.editorLoadDocument(res.doc);
    return { ok: true };
  }, []);

  const handleEditorResetDocument = useCallback(() => {
    const fresh = createEmptyLevelDocument(levelDoc.name);
    setLevelDoc(fresh);
    setSelectedEditorEntityId(null);
    worldRef.current?.editorLoadDocument(fresh);
  }, [levelDoc.name]);

  const handleEditorResourceBonus = useCallback((scrapDelta: number, coresDelta: number) => {
    if (scrapDelta === 0 && coresDelta === 0) return;
    setInventory((prev) => ({
      ...prev,
      scrap: prev.scrap + scrapDelta,
      mutagenCores: prev.mutagenCores + coresDelta,
    }));
  }, []);

  // Global keyboard shortcuts (Enter/Space on Title, 1-9 cameras, H dock, Z zen view, M mute, P/Esc pause)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (gameState === 'title') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handleStartWorld();
        }
        return;
      }

      if (e.code === 'KeyZ' && !e.repeat && (gameMode === 'MODE_RTS' || gameMode === 'MODE_EDITOR')) {
        handleToggleZenView();
        return;
      }

      if (gameMode === 'MODE_EDITOR') {
        if (e.code === 'Escape' && armedTemplateId) {
          e.preventDefault();
          setArmedTemplateId(null);
        } else if ((e.code === 'Delete' || e.code === 'Backspace') && selectedEditorEntityId) {
          e.preventDefault();
          handleEditorDelete(selectedEditorEntityId);
        }
        return;
      }

      if (gameMode !== 'MODE_RTS') {
        // Strictly lock RTS shortcuts while transitioning or inside RPG battle
        return;
      }

      if (e.code === 'Escape' && placingPropKind) {
        e.preventDefault();
        setPlacingPropKind(null);
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        setGameState((s) => (s === 'playing' ? 'paused' : 'playing'));
        return;
      }

      if (gameState !== 'playing') return;

      if (e.code === 'KeyH') {
        setDockOpen((o) => !o);
        return;
      }
      if (e.code === 'KeyM') {
        handleToggleMute();
        return;
      }
      if (e.code === 'KeyF') {
        handleFireCannons();
        return;
      }
      if (e.code === 'KeyT') {
        setTimeOfDay((prev) => getNextTimeOfDay(prev));
        return;
      }
      if (e.code === 'KeyG' && !e.repeat) {
        handleToggleTransform();
        return;
      }
      if (e.code === 'KeyE' && !e.repeat) {
        handleToggleBoard();
        return;
      }
      if (e.code === 'KeyX') {
        handleClearSelection();
        return;
      }

      const camMatch = CAMERA_PRESETS.find((c) => c.hotkey === e.key);
      if (camMatch) {
        handleSelectCamera(camMatch.id);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    armedTemplateId,
    gameMode,
    gameState,
    handleClearSelection,
    handleEditorDelete,
    handleFireCannons,
    handleSelectCamera,
    handleStartWorld,
    handleToggleBoard,
    handleToggleMute,
    handleToggleTransform,
    handleToggleZenView,
    placingPropKind,
    selectedEditorEntityId,
  ]);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0e141c]">
      <WorldCanvas
        ref={worldRef}
        gameState={gameState}
        gameMode={gameMode}
        placingPropKind={placingPropKind}
        armedTemplateId={armedTemplateId}
        weather={weather}
        timeOfDay={timeOfDay}
        temperatureC={temperatureC}
        torchesLit={torchesLit}
        mistEnabled={mistEnabled}
        squadStance={squadStance}
        covers={covers}
        initialCampaignWorld={initialSave?.world ?? null}
        initialSirenCycleCount={initialSave?.sirenCycleCount ?? 0}
        onCoverClick={strikeCoverById}
        onCoverDamage={damageCoverById}
        onCoversBatchSync={handleCoversBatchSync}
        onUnitSpeedReport={setUnitSpeedMult}
        onDiscoveryReport={setDiscoveredPercent}
        onTacticalReport={setTacticalTelemetry}
        onSelectionChange={setSelectedUnits}
        onAssetsProgress={handleAssetsProgress}
        onCameraUserInteract={() => {
          // If player drags during auto-orbit, keep camera responsive
        }}
        onSirenReport={setSirenSnapshot}
        onAnomalyIntercept={handleBeginBattleTransition}
        onBattleReport={setBattleSnapshot}
        onDefensePlaced={handleDefensePlaced}
        onCampaignStatusChange={setCampaignStatus}
        onGameOver={handleGameOver}
        onEditorSelectEntity={handleEditorSelectEntity}
        onEditorPlaceEntity={handleEditorPlaceEntity}
        onEditorTransformEntity={handleEditorUpsertInDoc}
        onEditorTelemetry={setEditorTelemetry}
        onEditorResourceBonus={handleEditorResourceBonus}
      />

      {gameState !== 'paused' && gameMode === 'MODE_RTS' && (
        <LoadingStatusOverlay
          items={assetItems}
          expanded={assetsDrawerOpen}
          zenCollapsedSeq={zenCollapsedSeq}
          onToggleExpanded={() => setAssetsDrawerOpen((o) => !o)}
          onRetryAsset={handleRetryAsset}
          onRetryAllFailed={handleRetryAllFailed}
        />
      )}

      {/* Compact Top-Center Survival-Horror Siren & Outpost Fortification Strip (Dockable + <>) */}
      {gameState === 'playing' && gameMode === 'MODE_RTS' && (
        <div
          data-testid="siren-control-strip"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 pointer-events-none"
        >
          <DockablePanel
            panelId="siren-bar"
            title={sirenSnapshot.active ? 'SIREN ALERT' : 'Siren & Outpost Armory'}
            accentClassName={sirenSnapshot.active ? 'text-rose-300' : 'text-amber-200'}
            forceCollapsedSignal={zenCollapsedSeq}
            className={sirenSnapshot.active ? 'border-rose-500/65 bg-[#2a0a12eb]' : 'border-slate-500/35'}
          >
            <div
              className={`flex flex-wrap items-center gap-2 px-3 py-1.5 text-xs ${
                sirenSnapshot.active ? 'text-rose-100' : 'text-slate-100'
              }`}
            >
            {sirenSnapshot.active && sirenSnapshot.anomaly ? (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span className="font-semibold text-rose-200 whitespace-nowrap">
                  SIREN: {sirenSnapshot.anomaly.archetypeName}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-orange-950/90 border border-orange-500/60 text-orange-200 font-mono-tabular text-[10px] inline-flex items-center gap-1 whitespace-nowrap">
                  <Flame className="w-3 h-3 text-orange-400" />
                  TORCH FIRE {sirenSnapshot.anomaly.fireRadius}m
                </span>
                <span className="text-slate-300 font-mono-tabular whitespace-nowrap">
                  Breach {Math.round(sirenSnapshot.anomaly.breachProgress * 100)}%
                </span>
                <button
                  type="button"
                  data-testid="siren-focus-btn"
                  onClick={() => worldRef.current?.focusAnomaly()}
                  className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-100 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <Crosshair className="w-3 h-3" />
                  Locate
                </button>
                <button
                  type="button"
                  data-testid="siren-intercept-btn"
                  onClick={() =>
                    handleBeginBattleTransition(
                      sirenSnapshot.anomaly!.archetypeId,
                      sirenSnapshot.anomaly!.nearIlluminatedDefense ||
                        sirenSnapshot.illuminatedCount > 0,
                    )
                  }
                  className="px-2.5 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <Swords className="w-3 h-3" />
                  Intercept Battle
                </button>
                <button
                  type="button"
                  data-testid="siren-clear-btn"
                  onClick={handleClearSiren}
                  className="px-1.5 py-0.5 rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 whitespace-nowrap cursor-pointer"
                >
                  Clear
                </button>
              </>
            ) : (
              <>
                <Radio className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="font-mono-tabular text-slate-200 whitespace-nowrap">
                  Siren {sirenSnapshot.countdownSec}s
                </span>
                <select
                  aria-label="Horror Archetype"
                  data-testid="siren-archetype-select"
                  value={selectedArchetype}
                  onChange={(e) => setSelectedArchetype(e.target.value as HorrorArchetypeId)}
                  className="bg-slate-900 border border-slate-600/60 rounded px-1.5 py-0.5 text-[11px] text-slate-100 cursor-pointer"
                >
                  {HORROR_ARCHETYPE_LIST.map((arch) => (
                    <option key={arch.id} value={arch.id}>
                      {arch.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  data-testid="siren-trigger-btn"
                  onClick={() => handleTriggerSiren()}
                  className="px-2.5 py-0.5 rounded bg-rose-700 hover:bg-rose-600 text-white font-semibold whitespace-nowrap cursor-pointer"
                >
                  Trigger Siren
                </button>
              </>
            )}

            <span aria-hidden="true" className="text-slate-500">
              |
            </span>

            <span className="font-mono-tabular text-[11px] text-amber-200 whitespace-nowrap">
              Lv.{inventory.level} · {inventory.scrap} Scrap · {inventory.mutagenCores} Cores
            </span>

            <button
              type="button"
              data-testid="fortify-toggle-btn"
              onClick={() => {
                setFortifyOpen((o) => !o);
                setInventoryOpen(false);
              }}
              className={`px-2 py-0.5 rounded inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                fortifyOpen || placingPropKind
                  ? 'bg-amber-600 text-slate-950 font-semibold'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
              }`}
            >
              <Hammer className="w-3 h-3" />
              Fortify
            </button>

            <button
              type="button"
              data-testid="inventory-toggle-btn"
              onClick={() => {
                setInventoryOpen((o) => !o);
                setFortifyOpen(false);
              }}
              className={`px-2 py-0.5 rounded inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                inventoryOpen
                  ? 'bg-sky-600 text-white font-semibold'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
              }`}
            >
              <Package className="w-3 h-3" />
              Armory ({inventory.secretWeapons.length})
            </button>
          </div>

          {fortifyOpen && (
            <div
              data-testid="fortify-build-bar"
              className="pointer-events-auto flex flex-wrap items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[rgba(12,20,34,0.94)] border border-amber-400/40 text-xs shadow-lg"
            >
              {OUTPOST_PROP_CATALOG.map((prop) => {
                const canAfford = inventory.scrap >= prop.costScrap;
                const active = placingPropKind === prop.kind;
                return (
                  <button
                    key={prop.kind}
                    type="button"
                    data-testid={`build-prop-${prop.kind}`}
                    disabled={!canAfford}
                    title={prop.description}
                    onClick={() => setPlacingPropKind(active ? null : prop.kind)}
                    className={`px-2 py-1 rounded border text-[11px] whitespace-nowrap cursor-pointer disabled:opacity-40 ${
                      active
                        ? 'bg-amber-500 text-slate-950 border-amber-200 font-semibold'
                        : 'bg-slate-900 hover:bg-slate-800 text-slate-100 border-slate-600/50'
                    }`}
                  >
                    {prop.label} · {prop.costScrap}
                  </button>
                );
              })}
              {placingPropKind && (
                <button
                  type="button"
                  onClick={() => setPlacingPropKind(null)}
                  className="px-1.5 py-1 rounded bg-rose-800/80 text-white inline-flex items-center gap-0.5 text-[11px] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  Click dry snow (Esc cancel)
                </button>
              )}
            </div>
          )}

          {inventoryOpen && (
            <div className="pointer-events-auto max-w-md w-full px-3.5 py-2.5 rounded-lg bg-[rgba(10,20,42,0.95)] border border-sky-400/40 text-xs text-slate-200 shadow-lg">
              <div className="flex justify-between font-semibold text-sky-200 border-b border-slate-600/40 pb-1 mb-1.5">
                <span>Secret Prototype Weapons (Mika Blueprints)</span>
                <span className="font-mono-tabular">
                  {inventory.defeatedAnomalies} Anomalies Cleared
                </span>
              </div>
              {inventory.secretWeapons.length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  No blueprints stolen yet. Use Mika&apos;s Extract Blueprint in RPG battle (double odds after Tidal Pounce or Stagger).
                </p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {inventory.secretWeapons.map((w) => (
                    <li key={w.id} className="flex justify-between gap-2 text-[11px]">
                      <span className="text-amber-200 font-semibold">
                        {w.name} ({w.forHero})
                      </span>
                      <span className="font-mono-tabular text-emerald-300">+{w.atkBonus} ATK</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            )}
          </DockablePanel>
        </div>
      )}

      {gameMode === 'MODE_RTS' && (
        <GameHud
          gameState={gameState}
          weather={weather}
          timeOfDay={timeOfDay}
          autoCycleTime={autoCycleTime}
          temperatureC={temperatureC}
          autoCycleWeather={autoCycleWeather}
          cameraMode={cameraMode}
          unitSpeedMult={unitSpeedMult}
          squadStance={squadStance}
          loadedCharacterIds={loadedCharacterIds}
          tacticalTelemetry={tacticalTelemetry}
          selectedUnits={selectedUnits}
          assetsDrawerOpen={assetsDrawerOpen}
          covers={covers}
          lastHitCoverLabel={lastHitCoverLabel}
          torchesLit={torchesLit}
          mistEnabled={mistEnabled}
          discoveredPercent={discoveredPercent}
          muted={muted}
          dockOpen={dockOpen}
          zenCollapsedSeq={zenCollapsedSeq}
          zenActive={zenActive}
          isPlayTestingLevel={isPlayTestingLevel}
          campaignStatus={campaignStatus}
          saveStatusText={saveStatusText}
          onStartWorld={handleStartWorld}
          onResume={() => setGameState('playing')}
          onPause={() => setGameState('paused')}
          onRestart={handleRestart}
          onReturnTitle={() => setGameState('title')}
          onSelectCamera={handleSelectCamera}
          onSelectSquadStance={handleSelectSquadStance}
          onFocusCharacter={handleFocusCharacter}
          onFocusUnit={handleFocusUnit}
          onSelectAllByKind={handleSelectAllByKind}
          onClearSelection={handleClearSelection}
          onCommandSelected={handleCommandSelected}
          onToggleTransform={handleToggleTransform}
          onTriggerAnimalAction={handleTriggerAnimalAction}
          onToggleBoard={handleToggleBoard}
          onToggleAssetsDrawer={() => setAssetsDrawerOpen((o) => !o)}
          onSelectWeather={handleSelectWeather}
          onSelectTimeOfDay={handleSelectTimeOfDay}
          onToggleAutoTime={() => setAutoCycleTime((a) => !a)}
          onChangeTemperature={setTemperatureC}
          onToggleAutoWeather={() => setAutoCycleWeather((a) => !a)}
          onStrikeNextCover={handleStrikeNextCover}
          onRepairCovers={handleRepairCovers}
          onToggleTorches={handleToggleTorches}
          onTriggerGust={handleTriggerGust}
          onFireCannons={handleFireCannons}
          onToggleMist={handleToggleMist}
          onResetMist={handleResetMist}
          onToggleMute={handleToggleMute}
          onToggleDock={() => setDockOpen((o) => !o)}
          onToggleZenView={handleToggleZenView}
          onOpenLevelEditor={handleOpenLevelEditor}
          onReturnToEditor={handleOpenLevelEditor}
          onSaveCampaign={() => persistCampaignNow(true)}
        />
      )}

      {gameMode === 'MODE_EDITOR' && (
        <LevelEditorHUD
          document={levelDoc}
          savedSlots={savedSlots}
          selectedEntityId={selectedEditorEntityId}
          armedTemplateId={armedTemplateId}
          gizmoMode={gizmoMode}
          telemetry={editorTelemetry}
          zenCollapsedSeq={zenCollapsedSeq}
          onRenameDocument={(name) =>
            setLevelDoc((prev) => ({ ...prev, name, updatedAt: new Date().toISOString() }))
          }
          onSaveSlot={handleEditorSaveSlot}
          onLoadSlot={handleEditorLoadSlot}
          onDeleteSlot={handleEditorDeleteSlot}
          onExportJson={handleEditorExportJson}
          onImportJson={handleEditorImportJson}
          onResetDocument={handleEditorResetDocument}
          onExitEditor={handleExitEditor}
          onStartPlayTest={handleStartPlayTest}
          onSelectCategoryTemplate={setArmedTemplateId}
          onDropTemplateNow={handleEditorDropNow}
          onSelectEntity={handleEditorSelectEntity}
          onSetGizmoMode={handleEditorSetGizmoMode}
          onUpdateEntity={handleEditorUpdateEntity}
          onDuplicateEntity={handleEditorDuplicate}
          onDeleteEntity={handleEditorDelete}
          onLoadR2Mesh={handleEditorLoadR2}
          onTestStrikeEntity={(id) => worldRef.current?.editorTestStrikeEntity(id)}
          onTestBuildNow={(id) => {
            worldRef.current?.editorTestBuildNow(id);
          }}
          onTestHumanInteract={(id) => worldRef.current?.editorTestHumanInteract(id)}
        />
      )}

      {gameMode === 'MODE_RPG_BATTLE' && battleSnapshot && (
        <UIBattleHUD
          snapshot={battleSnapshot}
          onPauseAtb={handleBattlePauseAtb}
          onSelectHero={handleBattleSelectHero}
          onExecuteSkill={handleBattleExecuteSkill}
          onDefend={handleBattleDefend}
          onSwapReserve={handleBattleSwapReserve}
          onFinishBattle={handleFinishBattle}
        />
      )}

      {gameMode === 'MODE_GAME_OVER' && (
        <div
          data-testid="game-over-overlay"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4 pointer-events-auto"
        >
          <div className="w-full max-w-md rounded-xl border border-rose-500/50 bg-[#140a0e] p-6 sm:p-7 shadow-2xl text-slate-100">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-11 h-11 rounded-lg bg-rose-900/60 border border-rose-500/50 flex items-center justify-center shrink-0">
                <Skull className="w-6 h-6 text-rose-300" />
              </div>
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-rose-200">
                  GAME OVER
                </h2>
                <p className="text-xs sm:text-sm text-rose-300/90 font-medium">
                  {gameOverReason === 'main-base-destroyed'
                    ? 'Main Base Citadel Consumed by Red-Darkness Torch Fire'
                    : 'All Six Squad Operatives Fallen in the Frosthold'}
                </p>
              </div>
            </div>

            {campaignStatus && (
              <div className="grid grid-cols-2 gap-2 my-4 text-xs font-mono-tabular">
                <div className="rounded-lg bg-black/45 border border-white/10 p-2.5">
                  <div className="text-slate-400">Trees Burned</div>
                  <div className="text-amber-300 font-semibold mt-0.5">
                    {campaignStatus.destroyedCounts.trees}
                  </div>
                </div>
                <div className="rounded-lg bg-black/45 border border-white/10 p-2.5">
                  <div className="text-slate-400">Rocks Shattered</div>
                  <div className="text-amber-300 font-semibold mt-0.5">
                    {campaignStatus.destroyedCounts.rocks}
                  </div>
                </div>
                <div className="rounded-lg bg-black/45 border border-white/10 p-2.5">
                  <div className="text-slate-400">Buildings Lost</div>
                  <div className="text-rose-300 font-semibold mt-0.5">
                    {campaignStatus.destroyedCounts.buildings}
                  </div>
                </div>
                <div className="rounded-lg bg-black/45 border border-white/10 p-2.5">
                  <div className="text-slate-400">Vehicles Wrecked</div>
                  <div className="text-rose-300 font-semibold mt-0.5">
                    {campaignStatus.destroyedCounts.vehicles}
                  </div>
                </div>
              </div>
            )}

            <p className="text-xs text-slate-300 mb-5 leading-relaxed">
              Environmental destruction remains permanent across saves until you restart the frontier campaign.
            </p>

            <button
              type="button"
              data-testid="restart-campaign-btn"
              onClick={handleRestartCampaign}
              className="w-full py-3 rounded-lg bg-[#c42838] hover:bg-[#d63445] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Restart Campaign</span>
            </button>
          </div>
        </div>
      )}

      <StormTransitionOverlay
        visible={gameMode === 'TRANSITION_TO_RPG' || gameMode === 'TRANSITION_TO_RTS'}
        direction={gameMode === 'TRANSITION_TO_RPG' ? 'to-rpg' : 'to-rts'}
        label={transitionLabel}
      />
    </main>
  );
}
