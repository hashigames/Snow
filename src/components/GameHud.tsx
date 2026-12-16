import {
  Anchor,
  Bot,
  Camera,
  ChevronDown,
  ChevronUp,
  CloudFog,
  CloudRain,
  Crosshair,
  Feather,
  Flame,
  Hammer,
  Layers,
  LogIn,
  LogOut,
  Maximize2,
  Minimize2,
  Moon,
  Package,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  Shield,
  ShieldAlert,
  Snowflake,
  Sparkles,
  Square,
  Sun,
  Sunrise,
  ThermometerSnowflake,
  Truck,
  Users,
  Volume2,
  VolumeX,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { DockablePanel } from './DockablePanel';
import {
  CAMERA_PRESETS,
  celsiusToFahrenheit,
  TIME_OF_DAY_PRESETS,
  WEATHER_PRESETS,
  type CameraModeId,
  type DestructibleCoverState,
  type TimeOfDayKind,
  type WeatherKind,
} from '../engine/simulation';
import {
  R2_CHARACTER_SPECS,
  type CharacterId,
  type SquadStance,
} from '../engine/r2Characters';
import {
  getAnimalSpeciesLabel,
  summarizeSelectionByKind,
  type AnimalActionState,
  type SelectableUnitKind,
  type SelectableUnitSummary,
  type UnitCommandMode,
} from '../engine/rtsSelection';
import type { NpcUtilityState } from '../engine/tacticalAi';
import type { AnomalyBurnTickResult, TacticalTelemetry } from '../engine/worldBuilder';

interface GameHudProps {
  gameState: 'title' | 'playing' | 'paused';
  weather: WeatherKind;
  timeOfDay: TimeOfDayKind;
  autoCycleTime: boolean;
  temperatureC: number;
  autoCycleWeather: boolean;
  cameraMode: CameraModeId;
  unitSpeedMult: number;
  squadStance: SquadStance;
  loadedCharacterIds: CharacterId[];
  tacticalTelemetry: TacticalTelemetry;
  selectedUnits: SelectableUnitSummary[];
  assetsDrawerOpen: boolean;
  covers: DestructibleCoverState[];
  lastHitCoverLabel: string | null;
  torchesLit: boolean;
  mistEnabled: boolean;
  discoveredPercent: number;
  muted: boolean;
  dockOpen: boolean;
  onStartWorld: () => void;
  onResume: () => void;
  onPause: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onSelectCamera: (mode: CameraModeId) => void;
  onSelectSquadStance: (stance: SquadStance) => void;
  onFocusCharacter: (charId: CharacterId) => void;
  onFocusUnit: (unitId: string) => void;
  onSelectAllByKind: (kind: SelectableUnitKind | 'all') => void;
  onClearSelection: () => void;
  onCommandSelected: (action: 'patrol' | 'hold') => void;
  onToggleTransform: () => void;
  onTriggerAnimalAction: (action: 'attack' | 'hurt' | 'call-team' | 'toggle-fly') => void;
  onToggleBoard: () => void;
  onToggleAssetsDrawer: () => void;
  onSelectWeather: (kind: WeatherKind) => void;
  onSelectTimeOfDay: (tod: TimeOfDayKind) => void;
  onToggleAutoTime: () => void;
  onChangeTemperature: (tempC: number) => void;
  onToggleAutoWeather: () => void;
  onStrikeNextCover: () => void;
  onRepairCovers: () => void;
  onToggleTorches: () => void;
  onTriggerGust: () => void;
  onFireCannons: () => void;
  onToggleMist: () => void;
  onResetMist: () => void;
  onToggleMute: () => void;
  onToggleDock: () => void;
  zenCollapsedSeq?: { collapsed: boolean; seq: number } | null;
  zenActive?: boolean;
  isPlayTestingLevel?: boolean;
  campaignStatus?: AnomalyBurnTickResult | null;
  saveStatusText?: string | null;
  onToggleZenView?: () => void;
  onOpenLevelEditor?: () => void;
  onReturnToEditor?: () => void;
  onSaveCampaign?: () => void;
}

const WEATHER_ORDER: WeatherKind[] = ['clear', 'snow', 'blizzard', 'rain'];
const TIME_ORDER: TimeOfDayKind[] = ['morning', 'afternoon', 'night'];
const STANCE_ORDER: ReadonlyArray<{ id: SquadStance; label: string; title: string }> = [
  { id: 'patrol', label: 'Patrol', title: 'Standard squad patrol (Andree uses Rifle/Pistol, female operatives use Female animations)' },
  { id: 'pistol', label: 'Pistol', title: 'Draw sidearms across all loaded squad units' },
  { id: 'rifle', label: 'Rifle', title: 'Rifle combat readiness stance across squad' },
  { id: 'crouch', label: 'Crouch', title: 'Low tactical crouch patrol stance' },
];

function TimeOfDayIcon({ tod }: { tod: TimeOfDayKind }) {
  if (tod === 'morning') return <Sunrise className="w-3.5 h-3.5 text-amber-300 shrink-0" />;
  if (tod === 'night') return <Moon className="w-3.5 h-3.5 text-indigo-300 shrink-0" />;
  return <Sun className="w-3.5 h-3.5 text-yellow-200 shrink-0" />;
}

function WeatherIcon({ kind }: { kind: WeatherKind }) {
  if (kind === 'clear') return <Sun className="w-5 h-5 text-amber-300 shrink-0" />;
  if (kind === 'rain') return <CloudRain className="w-5 h-5 text-sky-300 shrink-0" />;
  if (kind === 'blizzard') return <Wind className="w-5 h-5 text-cyan-200 shrink-0" />;
  return <Snowflake className="w-5 h-5 text-sky-100 shrink-0" />;
}

const NPC_STATE_LABEL: Record<NpcUtilityState, string> = {
  patrol: 'Patrol',
  engage: 'Engage',
  'take-cover': 'Cover',
  'seek-warmth': 'Warmth',
  'evade-slam': 'Evade',
};

const UNIT_CMD_LABEL: Record<UnitCommandMode, string> = {
  patrol: 'Patrol',
  move: 'Moving',
  hold: 'Hold',
  attack: 'Attack',
};

const ANIMAL_ACTION_LABEL: Record<AnimalActionState, string> = {
  idle: 'Idle',
  walk: 'Walk',
  run: 'Run',
  attack: 'Attack',
  hurt: 'Hurt',
  'call-team': 'Call Team',
  fly: 'Fly',
  swim: 'Swim',
};

function UnitKindIcon({ kind }: { kind: SelectableUnitKind }) {
  if (kind === 'human') return <Users className="w-3.5 h-3.5 text-emerald-300 shrink-0" />;
  if (kind === 'vehicle') return <Truck className="w-3.5 h-3.5 text-amber-300 shrink-0" />;
  if (kind === 'boat') return <Anchor className="w-3.5 h-3.5 text-sky-300 shrink-0" />;
  return <Bot className="w-3.5 h-3.5 text-violet-300 shrink-0" />;
}

export function GameHud({
  gameState,
  weather,
  timeOfDay,
  autoCycleTime,
  temperatureC,
  autoCycleWeather,
  cameraMode,
  unitSpeedMult,
  squadStance,
  loadedCharacterIds,
  tacticalTelemetry,
  selectedUnits,
  assetsDrawerOpen,
  covers,
  lastHitCoverLabel,
  torchesLit,
  mistEnabled,
  discoveredPercent,
  muted,
  dockOpen,
  onStartWorld,
  onResume,
  onPause,
  onRestart,
  onReturnTitle,
  onSelectCamera,
  onSelectSquadStance,
  onFocusCharacter,
  onFocusUnit,
  onSelectAllByKind,
  onClearSelection,
  onCommandSelected,
  onToggleTransform,
  onTriggerAnimalAction,
  onToggleBoard,
  onToggleAssetsDrawer,
  onSelectWeather,
  onSelectTimeOfDay,
  onToggleAutoTime,
  onChangeTemperature,
  onToggleAutoWeather,
  onStrikeNextCover,
  onRepairCovers,
  onToggleTorches,
  onTriggerGust,
  onFireCannons,
  onToggleMist,
  onResetMist,
  onToggleMute,
  onToggleDock,
  zenCollapsedSeq = null,
  zenActive = false,
  isPlayTestingLevel = false,
  campaignStatus = null,
  saveStatusText = null,
  onToggleZenView,
  onOpenLevelEditor,
  onReturnToEditor,
  onSaveCampaign,
}: GameHudProps) {
  const selectionCounts = summarizeSelectionByKind(selectedUnits);
  const hasSelectedBoat = selectedUnits.some((u) => u.canFireBroadside);
  const hasTransformable = selectedUnits.some(
    (u) => Boolean(u.animalSpecies) && !u.boardedTransportId,
  );
  const singleTransformTarget =
    selectedUnits.length === 1 && selectedUnits[0].animalSpecies && !selectedUnits[0].boardedTransportId
      ? selectedUnits[0].activeForm === 'animal'
        ? 'To Human [G]'
        : `To ${getAnimalSpeciesLabel(selectedUnits[0].animalSpecies)} [G]`
      : 'Transform [G]';
  const hasActiveAnimal = selectedUnits.some(
    (u) => u.activeForm === 'animal' && !u.boardedTransportId,
  );
  const hasFlyingCrow = selectedUnits.some(
    (u) => u.activeForm === 'animal' && u.canFly && !u.boardedTransportId,
  );
  const crowFlyingHigh = selectedUnits.some(
    (u) =>
      u.activeForm === 'animal' &&
      u.canFly &&
      !u.boardedTransportId &&
      (u.flightAltitude ?? 0) > 3.5,
  );
  const hasEmbarkedOrOccupied = selectedUnits.some(
    (u) => Boolean(u.boardedTransportId) || (u.occupiedSeats ?? 0) > 0,
  );
  const hasBoardableGroundUnit = selectedUnits.some(
    (u) => u.kind === 'human' && !u.boardedTransportId,
  );
  const hasSelectedVehicle = selectedUnits.some((u) => u.kind === 'vehicle');
  const mainBaseHpPct = campaignStatus
    ? Math.max(0, Math.min(100, Math.round((campaignStatus.mainBaseHp / Math.max(1, campaignStatus.mainBaseMaxHp)) * 100)))
    : 100;
  const preset = WEATHER_PRESETS[weather];
  const timePreset = TIME_OF_DAY_PRESETS[timeOfDay];
  const tempF = celsiusToFahrenheit(temperatureC);
  const speedPct = Math.round(unitSpeedMult * 100);
  const intactCount = covers.filter((c) => c.status === 'intact').length;
  const damagedCount = covers.filter((c) => c.status === 'damaged').length;
  const destroyedCount = covers.filter((c) => c.status === 'destroyed').length;

  const rotationalCameras = CAMERA_PRESETS.filter((c) => c.kind === 'rotational');
  const fixedCameras = CAMERA_PRESETS.filter((c) => c.kind === 'fixed');
  const activeCam = CAMERA_PRESETS.find((c) => c.id === cameraMode) ?? CAMERA_PRESETS[0];

  return (
    <div className="fixed inset-0 pointer-events-none z-10 flex flex-col justify-between">
      {/* TOP BAR ROW: Top-Left Weather/Temp Label & Top-Right Utilities + Hashy Games Logo */}
      <div className="flex items-start justify-between p-4 sm:p-5 gap-4">
        {/* TOP-LEFT: Temperature & Active Weather Conditions Label */}
        <DockablePanel
          panelId="weather"
          title="Weather & Thermal"
          accentClassName="text-sky-300"
          forceCollapsedSignal={zenCollapsedSeq}
          className="min-w-[260px] max-w-[390px]"
          headerExtra={
            <span className="font-mono-tabular text-[11px] text-white font-semibold">
              {temperatureC > 0 ? `+${temperatureC}` : temperatureC}°C
            </span>
          }
        >
          <section
            aria-label="Current Temperature and Weather Conditions"
            data-testid="weather-hud"
            className="px-4 py-2.5"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <ThermometerSnowflake className="w-5 h-5 text-sky-300 shrink-0" />
                <span
                  data-testid="temperature-readout"
                  className="font-mono-tabular text-2xl sm:text-3xl font-semibold tracking-tight text-white leading-none"
                >
                  {temperatureC > 0 ? `+${temperatureC}` : temperatureC}°C
                </span>
                <span className="font-mono-tabular text-xs text-slate-400">
                  ({tempF}°F)
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-sm font-medium text-sky-100">
                <WeatherIcon kind={weather} />
                <span data-testid="weather-condition" className="whitespace-nowrap">
                  {preset.label}
                </span>
              </div>
            </div>

            <div className="mt-2 pt-2 border-t border-white/10 flex flex-wrap items-center gap-2 text-xs text-slate-300 font-mono-tabular">
              <span>Wind {preset.windSpeedMps.toFixed(0)} m/s</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span
                data-testid="unit-speed-readout"
                className={
                  speedPct < 65
                    ? 'text-sky-300 font-semibold'
                    : speedPct >= 95
                      ? 'text-amber-300 font-semibold'
                      : 'text-slate-200 font-semibold'
                }
              >
                Speed {speedPct}%
              </span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span
                data-testid="time-of-day-readout"
                className="inline-flex items-center gap-1 text-amber-200 font-semibold"
              >
                <TimeOfDayIcon tod={timeOfDay} />
                {timePreset.label}
              </span>
            </div>

            {campaignStatus && (
              <div className="mt-2 pt-2 border-t border-white/10 flex flex-col gap-1 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-amber-200 font-semibold whitespace-nowrap">
                    Main Base Citadel
                  </span>
                  <span
                    data-testid="main-base-hp-readout"
                    className={`font-mono-tabular font-semibold ${
                      mainBaseHpPct <= 30 ? 'text-rose-400' : 'text-emerald-300'
                    }`}
                  >
                    {campaignStatus.mainBaseHp}/{campaignStatus.mainBaseMaxHp} HP
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      mainBaseHpPct <= 30
                        ? 'bg-rose-500'
                        : mainBaseHpPct <= 60
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                    }`}
                    style={{ width: `${mainBaseHpPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-[10px] text-slate-300 font-mono-tabular">
                  <span>
                    Squad Alive: {campaignStatus.aliveHeroCount}/{campaignStatus.totalHeroCount}
                  </span>
                  <span>
                    Outposts:{' '}
                    {campaignStatus.outposts.filter((o) => !o.isMainBase && !o.destroyed).length}/3
                  </span>
                </div>
              </div>
            )}
          </section>
        </DockablePanel>

        {/* TOP-RIGHT: Hashy Games Company Logo + Utility Controls + Level Editor + Zen View */}
        <DockablePanel
          panelId="utilities"
          title="Studio & System"
          accentClassName="text-amber-200"
          forceCollapsedSignal={zenCollapsedSeq}
          headerExtra={
            <div className="flex items-center gap-1">
              {gameState === 'playing' && onOpenLevelEditor && (
                <button
                  type="button"
                  data-testid="open-level-editor-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.currentTarget.blur();
                    onOpenLevelEditor();
                  }}
                  title="Open 3D Level Editor Studio"
                  className="px-1.5 py-0.5 rounded bg-indigo-700/90 hover:bg-indigo-600 text-white inline-flex items-center gap-1 text-[10px] font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Layers className="w-3 h-3" />
                  <span>Level Editor</span>
                </button>
              )}
              {gameState === 'playing' && isPlayTestingLevel && onReturnToEditor && (
                <button
                  type="button"
                  data-testid="return-editor-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.currentTarget.blur();
                    onReturnToEditor();
                  }}
                  title="Return to Level Editor Studio"
                  className="px-1.5 py-0.5 rounded bg-emerald-700/90 hover:bg-emerald-600 text-white text-[10px] font-semibold whitespace-nowrap cursor-pointer"
                >
                  Back to Editor
                </button>
              )}
              {gameState === 'playing' && onToggleZenView && (
                <button
                  type="button"
                  data-testid="toggle-zen-view-btn"
                  aria-pressed={zenActive}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.currentTarget.blur();
                    onToggleZenView();
                  }}
                  title="Minimize or Restore all HUD panels [Z]"
                  className={`px-1.5 py-0.5 rounded inline-flex items-center gap-0.5 text-[10px] font-semibold whitespace-nowrap cursor-pointer ${
                    zenActive
                      ? 'bg-amber-600 text-slate-950'
                      : 'bg-white/10 hover:bg-white/20 text-slate-200'
                  }`}
                >
                  {zenActive ? <Maximize2 className="w-2.5 h-2.5" /> : <Minimize2 className="w-2.5 h-2.5" />}
                  <span>Zen [Z]</span>
                </button>
              )}
            </div>
          }
        >
          <div className="flex items-start gap-2.5 p-2">
            {gameState === 'playing' && (
              <div className="flex items-center gap-1.5 pt-0.5">
                {onSaveCampaign && (
                  <button
                    type="button"
                    data-testid="save-campaign-btn"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSaveCampaign();
                    }}
                    title={saveStatusText ?? 'Save campaign state to browser storage'}
                    className="h-9 px-2.5 rounded-lg border border-emerald-400/35 bg-emerald-800/80 hover:bg-emerald-700 text-white flex items-center gap-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-emerald-300 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 shrink-0" />
                    <span>{saveStatusText ? 'Saved' : 'Save'}</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="toggle-assets-hud-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleAssetsDrawer();
                  }}
                  aria-pressed={assetsDrawerOpen}
                  aria-label={assetsDrawerOpen ? 'Collapse R2 asset loader' : 'Expand R2 asset loader'}
                  title={assetsDrawerOpen ? 'Hide R2 Asset List' : 'Show R2 Asset List'}
                  className={`h-9 px-2.5 rounded-lg border border-white/15 flex items-center gap-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-sky-400 cursor-pointer ${
                    assetsDrawerOpen
                      ? 'bg-sky-700/90 hover:bg-sky-600 text-white'
                      : 'bg-[#0d131ce0] hover:bg-[#182230] text-slate-200'
                  }`}
                >
                  <Package className="w-4 h-4 shrink-0" />
                  <span>Assets</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleMute();
                  }}
                  aria-label={muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
                  title={muted ? 'Unmute [M]' : 'Mute [M]'}
                  className="w-9 h-9 rounded-lg border border-white/15 bg-[#0d131ce0] hover:bg-[#182230] text-slate-200 flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-sky-400 cursor-pointer"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onPause();
                  }}
                  aria-label="Pause simulation (P)"
                  title="Pause [P]"
                  className="w-9 h-9 rounded-lg border border-white/15 bg-[#0d131ce0] hover:bg-[#182230] text-slate-200 flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-sky-400 cursor-pointer"
                >
                  <Pause className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Company Logo Card: Hashy Games */}
            <figure
              data-testid="company-logo"
              className="rounded-lg border border-white/20 bg-[#222222] p-1.5 shadow-xl flex flex-col items-center shrink-0"
            >
              <img
                src="/assets/aistudio/Gemini_Generated_Image_fuhqonfuhqonfuhq_b445dd99.jpg"
                alt="Hashy Games company logo"
                referrerPolicy="no-referrer"
                className="w-20 sm:w-24 h-[60px] sm:h-[72px] object-contain rounded"
              />
              <figcaption className="mt-1 text-[11px] font-semibold tracking-wider text-slate-200 whitespace-nowrap">
                Hashy Games
              </figcaption>
            </figure>
          </div>
        </DockablePanel>
      </div>

      {/* TITLE OVERLAY (when in 'title' state) */}
      {gameState === 'title' && (
        <div className="pointer-events-none flex-1 flex flex-col justify-between px-6 sm:px-12 pb-8 pt-2">
          <div className="my-auto max-w-xl pointer-events-auto rounded-xl border border-white/15 bg-[#0b1119e3] p-6 sm:p-8 shadow-2xl">
            <div className="flex items-center gap-4 mb-4">
              <img
                src="/assets/aistudio/Gemini_Generated_Image_8tphmc8tphmc8tph_ee1b891d.jpg"
                alt="Frosthold Wolves Emblem"
                referrerPolicy="no-referrer"
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg border border-amber-300/40 object-cover shadow-md shrink-0"
              />
              <div>
                <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-wide text-white leading-tight">
                  Frosthold: The Dead Winter&apos;s Wolves
                </h1>
                <p className="text-sm sm:text-base font-medium text-amber-200/95 mt-1">
                  「ふろすとほーるど：ししゃのふゆのおおかみ」
                </p>
                <p className="text-xs text-sky-200/80 mt-0.5">
                  Tactical Snow World · Hashy Games
                </p>
              </div>
            </div>

            <p className="text-sm sm:text-base text-slate-200 leading-relaxed mb-6">
              Lead a 6-operative squad (Andree, Hanako, Julu, Mika, Nuku &amp; Yuka) beneath the
              banner of the Dead Winter&apos;s Wolves alongside two patrolling warships, armored
              rigs, a Wolves-crested Command Lighthouse, Morning–Afternoon–Night cycles, and dynamic
              exploration mist.
            </p>

            <div className="flex items-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={onStartWorld}
                className="px-6 py-3 rounded-lg bg-[#c42838] hover:bg-[#d63445] text-white font-semibold text-sm sm:text-base tracking-wide shadow-lg transition-colors focus-visible:outline-2 focus-visible:outline-white cursor-pointer"
              >
                Enter 3D World
              </button>
            </div>
          </div>

          <p className="mx-auto px-4 py-1.5 rounded-md bg-[#0b1119cc] border border-white/10 text-center text-xs sm:text-sm text-slate-100">
            Left-Click / Drag Box Select · Right-Click Move/Sail · G Transform · E Doors/Board (2/5 Seats) · F Cannons
          </p>
        </div>
      )}

      {/* COLLAPSIBLE BOTTOM CONTROL DOCK + SELECTED UNITS BAR (when in 'playing' state) */}
      {gameState === 'playing' && (
        <div className="flex flex-col items-center pb-4 px-3 pointer-events-none">
          {selectedUnits.length > 0 && (
            <DockablePanel
              panelId="rts-selection"
              title={`Selected Units (${selectedUnits.length})`}
              accentClassName="text-cyan-300"
              forceCollapsedSignal={zenCollapsedSeq}
              className="mb-2 w-full max-w-[1260px] border-cyan-400/40"
            >
              <section
                aria-label="Selected Units Command Bar"
                data-testid="rts-selection-bar"
                className="px-3 py-2 flex flex-col gap-1.5"
              >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    data-testid="rts-selected-count"
                    className="font-mono-tabular font-semibold text-cyan-200 whitespace-nowrap"
                  >
                    Selected: {selectedUnits.length}
                  </span>
                  {selectionCounts.human > 0 && (
                    <span className="px-2 py-0.5 rounded bg-emerald-800/70 text-emerald-100 font-mono-tabular">
                      Humans {selectionCounts.human}
                    </span>
                  )}
                  {selectionCounts.vehicle > 0 && (
                    <span className="px-2 py-0.5 rounded bg-amber-800/70 text-amber-100 font-mono-tabular">
                      Vehicles {selectionCounts.vehicle}
                    </span>
                  )}
                  {selectionCounts.boat > 0 && (
                    <span className="px-2 py-0.5 rounded bg-sky-800/70 text-sky-100 font-mono-tabular">
                      Boats {selectionCounts.boat}
                    </span>
                  )}
                  {selectionCounts.robot > 0 && (
                    <span className="px-2 py-0.5 rounded bg-violet-800/70 text-violet-100 font-mono-tabular">
                      Robots {selectionCounts.robot}
                    </span>
                  )}
                  <span className="text-[11px] text-slate-400 hidden md:inline">
                    Right-click terrain or water to move / sail
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {hasTransformable && (
                    <button
                      type="button"
                      data-testid="rts-cmd-transform"
                      title="Shapeshift between Human and Animal form [G]"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onToggleTransform();
                      }}
                      className="px-2.5 py-1 rounded-md bg-violet-700/90 hover:bg-violet-600 text-white text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{singleTransformTarget}</span>
                    </button>
                  )}
                  {(hasEmbarkedOrOccupied || hasBoardableGroundUnit || hasSelectedVehicle) && (
                    <button
                      type="button"
                      data-testid="rts-cmd-board"
                      title="Board nearest vehicle/boat (2 small / 5 big), disembark, or open doors/hatches [E]"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onToggleBoard();
                      }}
                      className="px-2.5 py-1 rounded-md bg-sky-700/90 hover:bg-sky-600 text-white text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                    >
                      {hasEmbarkedOrOccupied ? (
                        <LogOut className="w-3 h-3" />
                      ) : (
                        <LogIn className="w-3 h-3" />
                      )}
                      <span>
                        {hasEmbarkedOrOccupied
                          ? 'Exit [E]'
                          : hasBoardableGroundUnit
                            ? 'Board [E]'
                            : 'Doors/Hatch [E]'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="rts-cmd-hold"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onCommandSelected('hold');
                    }}
                    className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-slate-100 text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    <Square className="w-3 h-3" />
                    <span>Hold</span>
                  </button>
                  <button
                    type="button"
                    data-testid="rts-cmd-patrol"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onCommandSelected('patrol');
                    }}
                    className="px-2.5 py-1 rounded-md bg-emerald-700/80 hover:bg-emerald-600 text-white text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    <span>Auto Patrol</span>
                  </button>
                  {hasSelectedBoat && (
                    <button
                      type="button"
                      data-testid="rts-cmd-broadside"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onFireCannons();
                      }}
                      className="px-2.5 py-1 rounded-md bg-amber-700/90 hover:bg-amber-600 text-white text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                    >
                      <Crosshair className="w-3 h-3" />
                      <span>Fire Broadside</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="rts-cmd-clear"
                    title="Clear unit selection [X]"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onClearSelection();
                    }}
                    className="px-2 py-1 rounded-md bg-white/10 hover:bg-rose-700/80 text-slate-200 hover:text-white text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear [X]</span>
                  </button>
                </div>
              </div>

              {hasActiveAnimal && (
                <div
                  data-testid="animal-action-strip"
                  className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-violet-400/20 text-xs"
                >
                  <span className="font-semibold text-violet-200 mr-1 whitespace-nowrap">
                    Animal Actions:
                  </span>
                  <button
                    type="button"
                    data-testid="animal-action-attack"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onTriggerAnimalAction('attack');
                    }}
                    className="px-2.5 py-0.5 rounded bg-rose-700/85 hover:bg-rose-600 text-white font-medium flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Zap className="w-3 h-3" />
                    <span>Attack</span>
                  </button>
                  <button
                    type="button"
                    data-testid="animal-action-hurt"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onTriggerAnimalAction('hurt');
                    }}
                    className="px-2.5 py-0.5 rounded bg-amber-700/85 hover:bg-amber-600 text-white font-medium flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ShieldAlert className="w-3 h-3" />
                    <span>Hurt</span>
                  </button>
                  <button
                    type="button"
                    data-testid="animal-action-call"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onTriggerAnimalAction('call-team');
                    }}
                    className="px-2.5 py-0.5 rounded bg-cyan-700/85 hover:bg-cyan-600 text-white font-medium flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Radio className="w-3 h-3" />
                    <span>Call Team</span>
                  </button>
                  {hasFlyingCrow && (
                    <button
                      type="button"
                      data-testid="animal-action-fly"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onTriggerAnimalAction('toggle-fly');
                      }}
                      className="px-2.5 py-0.5 rounded bg-indigo-700/85 hover:bg-indigo-600 text-white font-medium flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Feather className="w-3 h-3" />
                      <span>{crowFlyingHigh ? 'Fly Low' : 'Fly High'}</span>
                    </button>
                  )}
                </div>
              )}

              <div className="flex items-center gap-1.5 pt-1 border-t border-white/10 overflow-x-auto">
                {selectedUnits.slice(0, 16).map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    data-testid={`selected-chip-${u.id}`}
                    title={`Focus camera on ${u.label} (${u.subType})`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onFocusUnit(u.id);
                    }}
                    className="shrink-0 px-2 py-0.5 rounded-md border border-cyan-300/30 bg-cyan-950/55 hover:bg-cyan-900/75 text-xs text-slate-100 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <UnitKindIcon kind={u.kind} />
                    <span className="font-medium">{u.label}</span>
                    {u.activeForm === 'animal' && u.animalSpecies && (
                      <span className="text-[10px] text-violet-200 font-semibold">
                        · {getAnimalSpeciesLabel(u.animalSpecies)}
                        {u.animalAction ? ` (${ANIMAL_ACTION_LABEL[u.animalAction]})` : ''}
                      </span>
                    )}
                    {u.boardedTransportId && u.seatRole && (
                      <span className="text-[10px] text-amber-200 font-semibold">
                        · {u.seatRole === 'driver' ? 'Pilot' : u.seatRole === 'copilot' ? 'Copilot' : 'Watcher'}
                      </span>
                    )}
                    {typeof u.maxSeats === 'number' && (
                      <span className="text-[10px] text-sky-200 font-mono-tabular">
                        · Seats {u.occupiedSeats ?? 0}/{u.maxSeats}
                        {u.passengerLabels && u.passengerLabels.length > 0
                          ? ` (${u.passengerLabels.join(', ')})`
                          : ''}
                      </span>
                    )}
                    {!u.boardedTransportId && typeof u.maxSeats !== 'number' && u.activeForm !== 'animal' && (
                      <span className="text-[10px] text-cyan-200/85 font-mono-tabular">
                        · {UNIT_CMD_LABEL[u.commandMode]}
                      </span>
                    )}
                  </button>
                ))}
                {selectedUnits.length > 16 && (
                  <span className="shrink-0 text-xs text-cyan-200 font-mono-tabular px-1.5 whitespace-nowrap">
                    +{selectedUnits.length - 16} more
                  </span>
                )}
              </div>
              </section>
            </DockablePanel>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleDock();
            }}
            aria-expanded={dockOpen}
            className="pointer-events-auto mb-1.5 px-3.5 py-1.5 rounded-md border border-white/15 bg-[#0d131ce6] hover:bg-[#172130] text-xs font-medium text-slate-200 flex items-center gap-1.5 shadow-md transition-colors cursor-pointer"
          >
            {dockOpen ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Hide Controls [H]</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Show Controls [H]</span>
              </>
            )}
          </button>

          {dockOpen && (
            <DockablePanel
              panelId="control-dock"
              title="Tactical Command Dock"
              accentClassName="text-sky-300"
              forceCollapsedSignal={zenCollapsedSeq}
              className="w-full max-w-[1260px]"
            >
              <div
                data-testid="control-dock"
                className="px-3 py-2 flex flex-col gap-1.5"
              >
              {/* ROW 1: Camera System (Rotational & Fixed) */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="flex items-center gap-1 text-xs font-semibold text-slate-300 mr-0.5 whitespace-nowrap">
                    <RotateCw className="w-3.5 h-3.5 text-sky-300" />
                    Rotational:
                  </span>
                  {rotationalCameras.map((cam) => {
                    const active = cam.id === cameraMode;
                    return (
                      <button
                        key={cam.id}
                        type="button"
                        title={cam.description}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onSelectCamera(cam.id);
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'bg-sky-600 text-white shadow-sm'
                            : 'bg-white/8 text-slate-200 hover:bg-white/15'
                        }`}
                      >
                        {cam.hotkey}. {cam.label}
                      </button>
                    );
                  })}

                  <span className="flex items-center gap-1 text-xs font-semibold text-slate-300 ml-2 mr-0.5 whitespace-nowrap">
                    <Camera className="w-3.5 h-3.5 text-amber-300" />
                    Fixed:
                  </span>
                  {fixedCameras.map((cam) => {
                    const active = cam.id === cameraMode;
                    return (
                      <button
                        key={cam.id}
                        type="button"
                        title={cam.description}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onSelectCamera(cam.id);
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'bg-amber-600 text-white shadow-sm'
                            : 'bg-white/8 text-slate-200 hover:bg-white/15'
                        }`}
                      >
                        {cam.hotkey}. {cam.label}
                      </button>
                    );
                  })}
                </div>

                <span className="text-[11px] text-slate-400 hidden xl:inline whitespace-nowrap">
                  {activeCam.kind === 'rotational' ? 'Right-Drag orbit · Scroll zoom' : 'Fixed tactical vantage'}
                </span>
              </div>

              {/* ROW 2: Weather, Time-of-Day, Temperature Slider & Interactive World Physics */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Weather Presets */}
                <div className="flex flex-wrap items-center gap-1">
                  {WEATHER_ORDER.map((wk) => {
                    const wp = WEATHER_PRESETS[wk];
                    const active = wk === weather;
                    return (
                      <button
                        key={wk}
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onSelectWeather(wk);
                        }}
                        className={`px-2 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'bg-slate-100 text-slate-900'
                            : 'bg-white/8 text-slate-200 hover:bg-white/15'
                        }`}
                      >
                        {wp.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleAutoWeather();
                    }}
                    aria-pressed={autoCycleWeather}
                    className={`px-2 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      autoCycleWeather
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white/8 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    Auto Weather
                  </button>
                </div>

                {/* Morning / Afternoon / Night Time-of-Day Selector */}
                <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Time of Day">
                  {TIME_ORDER.map((tod) => {
                    const tp = TIME_OF_DAY_PRESETS[tod];
                    const active = tod === timeOfDay;
                    return (
                      <button
                        key={tod}
                        type="button"
                        data-testid={`time-btn-${tod}`}
                        title={`Switch time to ${tp.label} [T]`}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onSelectTimeOfDay(tod);
                        }}
                        className={`px-2 py-1 rounded-md text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? tod === 'night'
                              ? 'bg-indigo-600 text-white shadow-sm'
                              : 'bg-amber-500 text-slate-950 shadow-sm'
                            : 'bg-white/8 text-slate-200 hover:bg-white/15'
                        }`}
                      >
                        <TimeOfDayIcon tod={tod} />
                        <span>{tp.label}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleAutoTime();
                    }}
                    aria-pressed={autoCycleTime}
                    className={`px-2 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      autoCycleTime
                        ? 'bg-indigo-500 text-white'
                        : 'bg-white/8 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    Auto Day
                  </button>
                </div>

                {/* Temperature Control */}
                <label className="flex items-center gap-1.5 text-xs text-slate-200 whitespace-nowrap">
                  <span className="font-medium text-slate-300">Temp</span>
                  <input
                    type="range"
                    min={-25}
                    max={8}
                    step={1}
                    value={temperatureC}
                    onChange={(e) => onChangeTemperature(Number(e.target.value))}
                    aria-label="Ambient Temperature Celsius"
                    className="w-18 sm:w-20 accent-sky-400 cursor-pointer"
                  />
                  <span className="font-mono-tabular w-9 text-right font-semibold">
                    {temperatureC > 0 ? `+${temperatureC}` : temperatureC}°C
                  </span>
                </label>

                {/* Cover Destruction, Torch & Gust Controls */}
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onStrikeNextCover();
                    }}
                    className="px-2 py-1 rounded-md bg-[#c42838] hover:bg-[#d63445] text-white text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <Hammer className="w-3.5 h-3.5" />
                    <span>Strike Cover</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onRepairCovers();
                    }}
                    className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-slate-100 text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Repair</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleTorches();
                    }}
                    aria-pressed={torchesLit}
                    className={`px-2 py-1 rounded-md text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                      torchesLit
                        ? 'bg-amber-600/90 hover:bg-amber-500 text-white'
                        : 'bg-white/10 hover:bg-white/20 text-slate-300'
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5" />
                    <span>{torchesLit ? 'Torches Lit' : 'Torches Off'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onTriggerGust();
                    }}
                    className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-slate-100 text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <Wind className="w-3.5 h-3.5" />
                    <span>Gust</span>
                  </button>
                  <button
                    type="button"
                    data-testid="fire-cannons-btn"
                    title="Fire ship cannon broadside [F]"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onFireCannons();
                    }}
                    className="px-2 py-1 rounded-md bg-amber-700/90 hover:bg-amber-600 text-white text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>Fire Cannons</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleMist();
                    }}
                    aria-pressed={mistEnabled}
                    className={`px-2 py-1 rounded-md text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                      mistEnabled
                        ? 'bg-sky-700/90 hover:bg-sky-600 text-white'
                        : 'bg-white/10 hover:bg-white/20 text-slate-300'
                    }`}
                  >
                    <CloudFog className="w-3.5 h-3.5" />
                    <span>{mistEnabled ? 'Mist On' : 'Mist Off'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onResetMist();
                    }}
                    className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-slate-100 text-xs font-medium flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Mist</span>
                  </button>
                </div>
              </div>

              {/* ROW 3: Quick RTS Group Select, Tactical Squad Stance & Unit Focus */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/10">
                <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Quick Group Select">
                  <span className="text-xs font-semibold text-cyan-300 mr-0.5 whitespace-nowrap">
                    Select:
                  </span>
                  <button
                    type="button"
                    data-testid="select-group-all"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectAllByKind('all');
                    }}
                    className="px-2 py-1 rounded-md bg-cyan-800/75 hover:bg-cyan-700 text-white text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
                  >
                    All
                  </button>
                  <button
                    type="button"
                    data-testid="select-group-human"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectAllByKind('human');
                    }}
                    className="px-2 py-1 rounded-md bg-white/8 hover:bg-white/15 text-emerald-200 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
                  >
                    Humans
                  </button>
                  <button
                    type="button"
                    data-testid="select-group-vehicle"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectAllByKind('vehicle');
                    }}
                    className="px-2 py-1 rounded-md bg-white/8 hover:bg-white/15 text-amber-200 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
                  >
                    Vehicles
                  </button>
                  <button
                    type="button"
                    data-testid="select-group-boat"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectAllByKind('boat');
                    }}
                    className="px-2 py-1 rounded-md bg-white/8 hover:bg-white/15 text-sky-200 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer"
                  >
                    Boats
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Squad Stance">
                  <span className="flex items-center gap-1 text-xs font-semibold text-slate-300 mr-0.5 whitespace-nowrap">
                    <Shield className="w-3.5 h-3.5 text-sky-300" />
                    Stance:
                  </span>
                  {STANCE_ORDER.map((opt) => {
                    const active = opt.id === squadStance;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`stance-btn-${opt.id}`}
                        title={opt.title}
                        aria-pressed={active}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onSelectSquadStance(opt.id);
                        }}
                        className={`px-2 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'bg-sky-600 text-white shadow-sm'
                            : 'bg-white/8 text-slate-200 hover:bg-white/15'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Squad Focus">
                  <span className="flex items-center gap-1 text-xs font-semibold text-slate-300 mr-0.5 whitespace-nowrap">
                    <Users className="w-3.5 h-3.5 text-emerald-300" />
                    Squad ({loadedCharacterIds.length}/{R2_CHARACTER_SPECS.length}):
                  </span>
                  {R2_CHARACTER_SPECS.map((spec) => {
                    const isLoaded = loadedCharacterIds.includes(spec.id);
                    const aiState = tacticalTelemetry.npcStates[spec.id];
                    const aiLabel = aiState ? NPC_STATE_LABEL[aiState] : null;
                    return (
                      <button
                        key={spec.id}
                        type="button"
                        data-testid={`focus-unit-${spec.id}`}
                        disabled={!isLoaded}
                        title={
                          isLoaded
                            ? `Focus camera on ${spec.label} (${spec.role}${aiLabel ? ` · AI: ${aiLabel}` : ''})`
                            : `${spec.label} streaming from R2...`
                        }
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onFocusCharacter(spec.id);
                        }}
                        className={`px-2 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors flex items-center gap-1 ${
                          isLoaded
                            ? 'bg-emerald-700/75 hover:bg-emerald-600 text-white cursor-pointer'
                            : 'bg-white/5 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        <span>{spec.label}</span>
                        {aiLabel && (
                          <span className="text-[10px] opacity-85 font-mono-tabular">
                            · {aiLabel}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Subtle Footer Line: Cover Integrity, AI Combat & Mist Exploration Telemetry */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10 text-[11px] text-slate-400 font-mono-tabular">
                <div className="flex flex-wrap items-center gap-2">
                  <span data-testid="cover-status-line">
                    Cover: {intactCount} Intact · {damagedCount} Damaged · {destroyedCount} Destroyed
                    {lastHitCoverLabel ? ` · Last Strike: ${lastHitCoverLabel}` : ''}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span data-testid="mist-progress" className="text-sky-300 font-semibold">
                    Explored: {discoveredPercent}%
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span data-testid="squad-ready-readout" className="text-emerald-300 font-semibold">
                    Squad: {loadedCharacterIds.length}/{R2_CHARACTER_SPECS.length} Ready
                  </span>
                </div>
                <div>Left-Click/Drag Box Select · Right-Click Move/Sail · G Transform · E Doors/Board (2/5 Seats) · F Cannons</div>
              </div>
              </div>
            </DockablePanel>
          )}
        </div>
      )}

      {/* PAUSE MODAL */}
      {gameState === 'paused' && (
        <div className="fixed inset-0 pointer-events-auto flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#0f1620] p-6 shadow-2xl">
            <h2 className="font-display text-3xl font-bold text-white tracking-wide">
              SIMULATION PAUSED
            </h2>
            <p className="text-sm text-slate-300 mt-1 mb-5">
              Frosthold: The Dead Winter&apos;s Wolves weather and patrol physics are suspended.
            </p>
            <div className="grid grid-cols-2 gap-2.5 mb-5 text-xs font-mono-tabular">
              <div className="rounded-lg bg-white/5 border border-white/10 p-2.5">
                <div className="text-slate-400">Weather</div>
                <div className="text-white font-semibold mt-0.5">{preset.label}</div>
              </div>
              <div className="rounded-lg bg-white/5 border border-white/10 p-2.5">
                <div className="text-slate-400">Unit Speed</div>
                <div className="text-sky-300 font-semibold mt-0.5">{speedPct}%</div>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={onResume}
                className="w-full py-2.5 rounded-lg bg-[#c42838] hover:bg-[#d63445] text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>Resume World</span>
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="w-full py-2.5 rounded-lg bg-white/10 hover:bg-white/18 text-slate-100 font-medium text-sm cursor-pointer"
              >
                Reset Weather & Cover
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="w-full py-2.5 rounded-lg bg-white/5 hover:bg-white/12 text-slate-300 font-medium text-sm cursor-pointer"
              >
                Title Screen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
