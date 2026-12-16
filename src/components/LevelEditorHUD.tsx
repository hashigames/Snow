import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Box,
  Check,
  Copy,
  Download,
  Flag,
  Flame,
  FolderOpen,
  Hammer,
  Hand,
  Link2,
  Move,
  Play,
  Plus,
  RotateCw,
  Save,
  Scale3d,
  Shield,
  Sparkles,
  Trash2,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import { DockablePanel } from './DockablePanel';
import {
  LEVEL_EDITOR_CATEGORIES,
  LEVEL_ENTITY_CATALOG,
  type BuilderSpawnKind,
  type EditorGizmoMode,
  type EditorTelemetryReport,
  type EntityFxConfig,
  type HumanInteractionKind,
  type InteractiveBehaviorConfig,
  type LevelDesignDocument,
  type LevelEditorCategory,
  type LevelEntityRecord,
  type ParticlePresetId,
  type ShaderPresetId,
  type VehicleGateKind,
} from '../engine/levelEditorTypes';

interface LevelEditorHUDProps {
  document: LevelDesignDocument;
  savedSlots: LevelDesignDocument[];
  selectedEntityId: string | null;
  armedTemplateId: string | null;
  gizmoMode: EditorGizmoMode;
  telemetry: EditorTelemetryReport;
  zenCollapsedSeq: { collapsed: boolean; seq: number } | null;
  onRenameDocument: (name: string) => void;
  onSaveSlot: () => void;
  onLoadSlot: (slot: LevelDesignDocument) => void;
  onDeleteSlot: (id: string) => void;
  onExportJson: () => void;
  onImportJson: (raw: string) => { ok: boolean; error?: string };
  onResetDocument: () => void;
  onExitEditor: () => void;
  onStartPlayTest: () => void;
  onSelectCategoryTemplate: (templateId: string | null) => void;
  onDropTemplateNow: (templateId: string) => void;
  onSelectEntity: (id: string | null) => void;
  onSetGizmoMode: (mode: EditorGizmoMode) => void;
  onUpdateEntity: (updated: LevelEntityRecord) => void;
  onDuplicateEntity: (id: string) => void;
  onDeleteEntity: (id: string) => void;
  onLoadR2Mesh: (id: string, url: string) => void;
  onTestStrikeEntity: (id: string) => void;
  onTestBuildNow: (id: string) => void;
  onTestHumanInteract: (id: string) => void;
}

const SHADER_PRESETS: ReadonlyArray<{ id: ShaderPresetId; label: string }> = [
  { id: 'default', label: 'Natural Snow' },
  { id: 'frost-rim', label: 'Frost Rim' },
  { id: 'bio-pulse', label: 'Bio-Pulse' },
  { id: 'thermal-core', label: 'Thermal Core' },
  { id: 'stealth-cloak', label: 'Stealth Cloak' },
];

const PARTICLE_PRESETS: ReadonlyArray<{ id: ParticlePresetId; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'real-fire', label: 'Real Fire' },
  { id: 'cryo-mist', label: 'Cryo Mist' },
  { id: 'diesel-smoke', label: 'Diesel Smoke' },
  { id: 'electric-arc', label: 'Electric Arc' },
  { id: 'spores', label: 'Bioluminescent Spores' },
  { id: 'healing-aura', label: 'Healing Aura' },
];

const BUILDER_SPAWN_OPTIONS: ReadonlyArray<{ id: BuilderSpawnKind; label: string }> = [
  { id: 'tank', label: 'Heavy Tank' },
  { id: 'boat', label: 'Patrol Boat' },
  { id: 'vehicle', label: 'Armored Vehicle' },
  { id: 'human', label: 'Human Operative' },
  { id: 'pet-wolf', label: 'Pet: Wolf' },
  { id: 'pet-crow', label: 'Pet: Crow' },
  { id: 'pet-dolphin', label: 'Pet: Dolphin' },
];

const HUMAN_ACTION_OPTIONS: ReadonlyArray<{ id: HumanInteractionKind; label: string }> = [
  { id: 'push-button', label: 'Push Button (Toggle Gate/Builder)' },
  { id: 'pickup-food', label: 'Pick Up Food (Rations + Heal)' },
  { id: 'pickup-ammo', label: 'Pick Up Ammo (+Scrap)' },
  { id: 'pickup-secret', label: 'Pick Up Secret (+Mutagen Core)' },
];

const GATE_KIND_OPTIONS: ReadonlyArray<{ id: VehicleGateKind; label: string }> = [
  { id: 'sliding-gate', label: 'Sliding Armored Gate' },
  { id: 'retracting-grid', label: 'Retractable Laser/Steel Grid' },
  { id: 'bridge-barrier', label: 'Bridge Vehicle Barrier' },
];

export function LevelEditorHUD({
  document,
  savedSlots,
  selectedEntityId,
  armedTemplateId,
  gizmoMode,
  telemetry,
  zenCollapsedSeq,
  onRenameDocument,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onExportJson,
  onImportJson,
  onResetDocument,
  onExitEditor,
  onStartPlayTest,
  onSelectCategoryTemplate,
  onDropTemplateNow,
  onSelectEntity,
  onSetGizmoMode,
  onUpdateEntity,
  onDuplicateEntity,
  onDeleteEntity,
  onLoadR2Mesh,
  onTestStrikeEntity,
  onTestBuildNow,
  onTestHumanInteract,
}: LevelEditorHUDProps) {
  const [activeCategory, setActiveCategory] = useState<LevelEditorCategory>('vehicles');
  const [slotsOpen, setSlotsOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [r2DraftUrl, setR2DraftUrl] = useState<string>('');
  const [r2DraftEntityId, setR2DraftEntityId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedEntity = document.entities.find((e) => e.id === selectedEntityId) ?? null;
  const selectedStatus = selectedEntity ? telemetry.statuses[selectedEntity.id] : undefined;

  // Keep R2 URL draft synchronized when switching selected entity
  const displayedR2Url =
    selectedEntity && r2DraftEntityId === selectedEntity.id
      ? r2DraftUrl
      : selectedEntity?.r2ModelUrl ?? '';

  const categoryItems = LEVEL_ENTITY_CATALOG.filter((t) => t.category === activeCategory);

  const updateSelectedFx = (patch: Partial<EntityFxConfig>) => {
    if (!selectedEntity) return;
    onUpdateEntity({
      ...selectedEntity,
      fx: { ...selectedEntity.fx, ...patch },
    });
  };

  const updateSelectedInteractive = <K extends keyof InteractiveBehaviorConfig>(
    key: K,
    patch: Partial<InteractiveBehaviorConfig[K]>,
  ) => {
    if (!selectedEntity) return;
    onUpdateEntity({
      ...selectedEntity,
      interactive: {
        ...selectedEntity.interactive,
        [key]: {
          ...selectedEntity.interactive[key],
          ...patch,
        },
      },
    });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = onImportJson(text);
    setStatusNotice(res.ok ? `Imported ${file.name}` : res.error || 'Import failed');
    e.target.value = '';
  };

  const showNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => setStatusNotice((cur) => (cur === msg ? null : cur)), 2600);
  };

  return (
    <div
      data-testid="level-editor-hud"
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2.5 gap-2"
    >
      {/* TOP STUDIO BAR */}
      <header className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-white/15 bg-[#0b1320f2] shadow-xl text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="editor-exit-btn"
            onClick={onExitEditor}
            className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-slate-100 font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Exit to RTS</span>
          </button>

          <span className="font-display text-base font-bold tracking-wide text-sky-300 whitespace-nowrap">
            Level Editor Studio
          </span>

          <input
            type="text"
            aria-label="Level Design Name"
            value={document.name}
            onChange={(e) => onRenameDocument(e.target.value)}
            className="px-2 py-1 rounded bg-slate-900 border border-white/15 text-slate-100 text-xs w-44 focus:outline-none focus:border-sky-400"
          />

          <button
            type="button"
            data-testid="editor-save-btn"
            onClick={() => {
              onSaveSlot();
              showNotice('Saved level to browser slot');
            }}
            className="px-2.5 py-1 rounded bg-sky-700 hover:bg-sky-600 text-white font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Slot</span>
          </button>

          <div className="relative">
            <button
              type="button"
              data-testid="editor-slots-btn"
              onClick={() => setSlotsOpen((s) => !s)}
              className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-slate-100 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Slots ({savedSlots.length})</span>
            </button>
            {slotsOpen && (
              <div className="absolute left-0 top-full mt-1.5 w-64 rounded-lg border border-white/20 bg-[#0d1624] p-2 shadow-2xl z-50">
                <div className="text-[11px] font-semibold text-slate-300 mb-1.5">
                  Saved Browser Levels
                </div>
                {savedSlots.length === 0 ? (
                  <p className="text-[11px] text-slate-400 py-1">No saved slots yet.</p>
                ) : (
                  <ul className="space-y-1 max-h-48 overflow-y-auto">
                    {savedSlots.map((slot) => (
                      <li
                        key={slot.id}
                        className="flex items-center justify-between gap-1.5 px-2 py-1 rounded bg-white/5 hover:bg-white/10"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onLoadSlot(slot);
                            setSlotsOpen(false);
                            showNotice(`Loaded ${slot.name}`);
                          }}
                          className="text-left flex-1 truncate text-slate-100 hover:text-sky-300 cursor-pointer"
                        >
                          {slot.name} ({slot.entities.length})
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${slot.name}`}
                          onClick={() => onDeleteSlot(slot.id)}
                          className="text-rose-400 hover:text-rose-300 p-0.5 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="editor-export-btn"
            onClick={() => {
              onExportJson();
              showNotice('Exported level JSON');
            }}
            className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-slate-100 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>

          <button
            type="button"
            data-testid="editor-import-btn"
            onClick={() => fileInputRef.current?.click()}
            className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-slate-100 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => {
              onResetDocument();
              showNotice('Cleared current editor scene');
            }}
            className="px-2 py-1 rounded bg-rose-900/70 hover:bg-rose-800 text-rose-100 whitespace-nowrap cursor-pointer"
          >
            Clear All
          </button>
        </div>

        {/* Gizmo Switcher + Stats + Play Test CTA */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-0.5 rounded bg-slate-900 border border-white/10">
            <button
              type="button"
              data-testid="gizmo-translate"
              onClick={() => onSetGizmoMode('translate')}
              className={`px-2 py-0.5 rounded inline-flex items-center gap-1 cursor-pointer ${
                gizmoMode === 'translate' ? 'bg-sky-600 text-white' : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <Move className="w-3 h-3" />
              <span>Move</span>
            </button>
            <button
              type="button"
              data-testid="gizmo-rotate"
              onClick={() => onSetGizmoMode('rotate')}
              className={`px-2 py-0.5 rounded inline-flex items-center gap-1 cursor-pointer ${
                gizmoMode === 'rotate' ? 'bg-amber-600 text-white' : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <RotateCw className="w-3 h-3" />
              <span>Rotate</span>
            </button>
            <button
              type="button"
              data-testid="gizmo-scale"
              onClick={() => onSetGizmoMode('scale')}
              className={`px-2 py-0.5 rounded inline-flex items-center gap-1 cursor-pointer ${
                gizmoMode === 'scale' ? 'bg-violet-600 text-white' : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              <Scale3d className="w-3 h-3" />
              <span>Scale</span>
            </button>
          </div>

          <span className="font-mono-tabular text-[11px] text-slate-300 whitespace-nowrap">
            {telemetry.entityCount} Objects · {telemetry.spawnFlagCount} Spawn Flags
          </span>

          <button
            type="button"
            data-testid="editor-playtest-btn"
            onClick={onStartPlayTest}
            className="px-3.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5 shadow cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Play Test Level</span>
          </button>
        </div>
      </header>

      {/* MIDDLE ROW: LEFT ASSET/SPAWN PANEL · OPEN MIDDLE 3D WORLD · RIGHT FX/SHADER PANEL */}
      <div className="flex-1 min-h-0 flex items-stretch justify-between gap-2.5">
        {/* LEFT PANEL: Units, Vehicles, Boats, Tanks, Humans, Buildings, Props, Spawn Flags + Transform/R2 */}
        <DockablePanel
          panelId="editor-left"
          title="Units, Buildings, Props & Spawn Flags"
          accentClassName="text-sky-300"
          forceCollapsedSignal={zenCollapsedSeq}
          className="w-[310px] max-w-[330px] flex flex-col self-start max-h-full overflow-hidden"
        >
          <div className="p-2.5 space-y-2.5 max-h-[calc(100vh-270px)] overflow-y-auto text-xs">
            {/* Category Tabs */}
            <div className="flex flex-wrap gap-1">
              {LEVEL_EDITOR_CATEGORIES.map((cat) => {
                const active = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    data-testid={`editor-cat-${cat.id}`}
                    onClick={() => setActiveCategory(cat.id)}
                    className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? 'bg-sky-600 text-white'
                        : 'bg-white/8 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {/* Category Template List */}
            <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
              {categoryItems.map((tpl) => {
                const armed = armedTemplateId === tpl.templateId;
                return (
                  <div
                    key={tpl.templateId}
                    className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded border text-[11px] ${
                      armed
                        ? 'bg-sky-900/50 border-sky-400/70'
                        : 'bg-white/5 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    <button
                      type="button"
                      data-testid={`editor-tpl-${tpl.templateId}`}
                      onClick={() => onSelectCategoryTemplate(armed ? null : tpl.templateId)}
                      className="text-left flex-1 min-w-0 cursor-pointer"
                    >
                      <div className="font-semibold text-slate-100 truncate">{tpl.label}</div>
                      <div className="text-[10px] text-slate-400 truncate">{tpl.subtitle}</div>
                    </button>
                    <button
                      type="button"
                      data-testid={`editor-drop-${tpl.templateId}`}
                      title={`Drop ${tpl.label} into 3D world`}
                      onClick={() => onDropTemplateNow(tpl.templateId)}
                      className="px-1.5 py-1 rounded bg-emerald-700/80 hover:bg-emerald-600 text-white inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Drop</span>
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Placed Entities List */}
            <div className="pt-2 border-t border-white/10">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300 mb-1">
                <span>Placed World Objects ({document.entities.length})</span>
              </div>
              {document.entities.length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  Select a category above and click Drop or click terrain in the 3D viewport.
                </p>
              ) : (
                <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                  {document.entities.map((ent) => {
                    const isSel = ent.id === selectedEntityId;
                    return (
                      <button
                        key={ent.id}
                        type="button"
                        onClick={() => onSelectEntity(ent.id)}
                        className={`w-full text-left px-2 py-1 rounded flex items-center justify-between gap-2 text-[11px] cursor-pointer ${
                          isSel
                            ? 'bg-sky-600/80 text-white font-semibold'
                            : 'bg-white/5 hover:bg-white/10 text-slate-200'
                        }`}
                      >
                        <span className="truncate flex items-center gap-1">
                          {ent.category === 'spawn-flags' ? (
                            <Flag className="w-3 h-3 text-amber-300 shrink-0" />
                          ) : (
                            <Box className="w-3 h-3 text-sky-300 shrink-0" />
                          )}
                          <span className="truncate">{ent.label}</span>
                        </span>
                        <span className="font-mono-tabular text-[10px] opacity-80 shrink-0">
                          {ent.position[0].toFixed(0)},{ent.position[2].toFixed(0)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Selected Transform & Cloudflare R2 Mesh Replacement */}
            {selectedEntity && (
              <div className="pt-2 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-semibold text-amber-200 truncate">{selectedEntity.label}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      data-testid="editor-dup-btn"
                      title="Duplicate entity"
                      onClick={() => onDuplicateEntity(selectedEntity.id)}
                      className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Dup</span>
                    </button>
                    <button
                      type="button"
                      data-testid="editor-del-btn"
                      title="Delete entity"
                      onClick={() => onDeleteEntity(selectedEntity.id)}
                      className="px-1.5 py-0.5 rounded bg-rose-800/80 hover:bg-rose-700 text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Del</span>
                    </button>
                  </div>
                </div>

                {/* X / Y / Z / Rot / Scale numeric controls */}
                <div className="grid grid-cols-3 gap-1.5 font-mono-tabular text-[11px]">
                  {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                    <label key={axis} className="flex flex-col gap-0.5">
                      <span className="text-[10px] text-slate-400">Pos {axis}</span>
                      <input
                        type="number"
                        step={0.5}
                        value={selectedEntity.position[idx]}
                        onChange={(e) => {
                          const pos: [number, number, number] = [...selectedEntity.position];
                          pos[idx] = Number(e.target.value) || 0;
                          onUpdateEntity({ ...selectedEntity, position: pos });
                        }}
                        className="px-1.5 py-0.5 rounded bg-slate-900 border border-white/15 text-slate-100"
                      />
                    </label>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono-tabular">
                  <label className="flex flex-col gap-0.5">
                    <span className="text-[10px] text-slate-400">
                      Rotate Y ({Math.round((selectedEntity.rotationY * 180) / Math.PI)}°)
                    </span>
                    <input
                      type="range"
                      min={-Math.PI}
                      max={Math.PI}
                      step={0.05}
                      value={selectedEntity.rotationY}
                      onChange={(e) =>
                        onUpdateEntity({ ...selectedEntity, rotationY: Number(e.target.value) })
                      }
                      className="accent-amber-400 cursor-pointer"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="text-[10px] text-slate-400">
                      Scale ({selectedEntity.scale.toFixed(2)}x)
                    </span>
                    <input
                      type="range"
                      min={0.35}
                      max={2.8}
                      step={0.05}
                      value={selectedEntity.scale}
                      onChange={(e) =>
                        onUpdateEntity({ ...selectedEntity, scale: Number(e.target.value) })
                      }
                      className="accent-violet-400 cursor-pointer"
                    />
                  </label>
                </div>

                {/* Cloudflare R2 Mesh Replacement */}
                <div className="pt-1 border-t border-white/10 space-y-1">
                  <label className="flex items-center gap-1 text-[10px] font-semibold text-sky-200">
                    <Link2 className="w-3 h-3" />
                    <span>Replace 3D Mesh (Cloudflare R2 .glb URL)</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="url"
                      data-testid="editor-r2-url-input"
                      placeholder="https://pub-....r2.dev/model.glb"
                      value={displayedR2Url}
                      onChange={(e) => {
                        setR2DraftEntityId(selectedEntity.id);
                        setR2DraftUrl(e.target.value);
                      }}
                      className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-900 border border-white/15 text-[11px] text-slate-100"
                    />
                    <button
                      type="button"
                      data-testid="editor-r2-apply-btn"
                      onClick={() => onLoadR2Mesh(selectedEntity.id, displayedR2Url)}
                      className="px-2 py-1 rounded bg-sky-700 hover:bg-sky-600 text-white text-[11px] shrink-0 cursor-pointer"
                    >
                      Load
                    </button>
                  </div>
                  {selectedStatus && selectedStatus.r2Status !== 'procedural' && (
                    <div
                      className={`text-[10px] ${
                        selectedStatus.r2Status === 'error'
                          ? 'text-rose-300'
                          : selectedStatus.r2Status === 'loaded'
                            ? 'text-emerald-300'
                            : 'text-sky-300'
                      }`}
                    >
                      R2 Mesh: {selectedStatus.r2Status}
                      {selectedStatus.r2Error ? ` (${selectedStatus.r2Error})` : ''}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </DockablePanel>

        {/* MIDDLE 3D WORLD VIEWPORT STATUS PILL (Transparent click-through!) */}
        <div className="flex-1 pointer-events-none flex flex-col items-center justify-start pt-1 gap-1.5">
          {armedTemplateId && (
            <div className="pointer-events-auto px-3 py-1 rounded-md border border-sky-400/50 bg-[#0b1524ea] text-xs text-sky-100 flex items-center gap-2 shadow-lg">
              <span>
                Placement Armed:{' '}
                <strong>
                  {LEVEL_ENTITY_CATALOG.find((t) => t.templateId === armedTemplateId)?.label}
                </strong>{' '}
                — Click snow or water in the 3D world to place
              </span>
              <button
                type="button"
                onClick={() => onSelectCategoryTemplate(null)}
                className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-slate-200 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
          {statusNotice && (
            <div className="px-3 py-1 rounded-md border border-emerald-400/40 bg-[#0c1d18eb] text-xs text-emerald-200 shadow-lg inline-flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" />
              <span>{statusNotice}</span>
            </div>
          )}
        </div>

        {/* RIGHT PANEL: Particles, Effects & Shaders Customization per Unit / Vehicle */}
        <DockablePanel
          panelId="editor-right"
          title="Particles, Effects & Shaders"
          accentClassName="text-violet-300"
          forceCollapsedSignal={zenCollapsedSeq}
          className="w-[295px] max-w-[320px] flex flex-col self-start max-h-full overflow-hidden"
        >
          <div className="p-2.5 space-y-2.5 max-h-[calc(100vh-270px)] overflow-y-auto text-xs">
            {!selectedEntity ? (
              <p className="text-[11px] text-slate-400 py-4 text-center">
                Select any unit, tank, boat, vehicle, building, or prop in the 3D world to customize its live Shader & Particle FX.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                  <span className="font-semibold text-violet-200 inline-flex items-center gap-1 truncate">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{selectedEntity.label}</span>
                  </span>
                  <span className="text-[10px] text-slate-400 uppercase">{selectedEntity.category}</span>
                </div>

                {/* Shader Preset Selector */}
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-slate-300">Surface Shader</div>
                  <div className="flex flex-wrap gap-1">
                    {SHADER_PRESETS.map((sp) => {
                      const active = selectedEntity.fx.shaderPreset === sp.id;
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          data-testid={`shader-preset-${sp.id}`}
                          onClick={() => updateSelectedFx({ shaderPreset: sp.id })}
                          className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                            active
                              ? 'bg-violet-600 text-white font-semibold'
                              : 'bg-white/8 text-slate-300 hover:bg-white/15'
                          }`}
                        >
                          {sp.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Shader Uniform Sliders */}
                <div className="space-y-1.5 text-[11px] font-mono-tabular">
                  <label className="flex items-center justify-between gap-2">
                    <span className="text-slate-300">Snow Cover</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={selectedEntity.fx.snowAmount}
                      onChange={(e) => updateSelectedFx({ snowAmount: Number(e.target.value) })}
                      className="w-28 accent-sky-300 cursor-pointer"
                    />
                    <span className="w-9 text-right">
                      {Math.round(selectedEntity.fx.snowAmount * 100)}%
                    </span>
                  </label>

                  <label className="flex items-center justify-between gap-2">
                    <span className="text-slate-300">Glow Boost</span>
                    <input
                      type="range"
                      min={0}
                      max={2.5}
                      step={0.05}
                      value={selectedEntity.fx.emissiveIntensity}
                      onChange={(e) =>
                        updateSelectedFx({ emissiveIntensity: Number(e.target.value) })
                      }
                      className="w-28 accent-violet-400 cursor-pointer"
                    />
                    <span className="w-9 text-right">
                      {selectedEntity.fx.emissiveIntensity.toFixed(1)}
                    </span>
                  </label>

                  <label className="flex items-center justify-between gap-2">
                    <span className="text-slate-300">Metallic</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={selectedEntity.fx.metallicBoost}
                      onChange={(e) => updateSelectedFx({ metallicBoost: Number(e.target.value) })}
                      className="w-28 accent-amber-400 cursor-pointer"
                    />
                    <span className="w-9 text-right">
                      +{Math.round(selectedEntity.fx.metallicBoost * 100)}%
                    </span>
                  </label>

                  <label className="flex items-center justify-between gap-2">
                    <span className="text-slate-300">Shader Tint</span>
                    <input
                      type="color"
                      value={selectedEntity.fx.accentColor}
                      onChange={(e) => updateSelectedFx({ accentColor: e.target.value })}
                      className="w-10 h-5 rounded bg-transparent border border-white/20 cursor-pointer"
                    />
                  </label>
                </div>

                {/* Particle Emitter Studio */}
                <div className="pt-2 border-t border-white/10 space-y-1.5">
                  <div className="text-[11px] font-semibold text-amber-200">
                    3D Particle Emitter
                  </div>
                  <select
                    aria-label="Particle Emitter Preset"
                    data-testid="fx-particle-select"
                    value={selectedEntity.fx.particlePreset}
                    onChange={(e) =>
                      updateSelectedFx({ particlePreset: e.target.value as ParticlePresetId })
                    }
                    className="w-full px-2 py-1 rounded bg-slate-900 border border-white/15 text-slate-100 text-[11px] cursor-pointer"
                  >
                    {PARTICLE_PRESETS.map((pp) => (
                      <option key={pp.id} value={pp.id}>
                        {pp.label}
                      </option>
                    ))}
                  </select>

                  <div className="space-y-1 text-[11px] font-mono-tabular">
                    <label className="flex items-center justify-between gap-2">
                      <span className="text-slate-300">Emit Rate</span>
                      <input
                        type="range"
                        min={0.2}
                        max={2.5}
                        step={0.1}
                        value={selectedEntity.fx.particleRate}
                        onChange={(e) =>
                          updateSelectedFx({ particleRate: Number(e.target.value) })
                        }
                        className="w-28 accent-amber-400 cursor-pointer"
                      />
                      <span className="w-9 text-right">
                        {selectedEntity.fx.particleRate.toFixed(1)}x
                      </span>
                    </label>
                    <label className="flex items-center justify-between gap-2">
                      <span className="text-slate-300">Particle Size</span>
                      <input
                        type="range"
                        min={0.3}
                        max={2.2}
                        step={0.1}
                        value={selectedEntity.fx.particleSize}
                        onChange={(e) =>
                          updateSelectedFx({ particleSize: Number(e.target.value) })
                        }
                        className="w-28 accent-amber-400 cursor-pointer"
                      />
                      <span className="w-9 text-right">
                        {selectedEntity.fx.particleSize.toFixed(1)}
                      </span>
                    </label>
                    <label className="flex items-center justify-between gap-2">
                      <span className="text-slate-300">Particle Color</span>
                      <input
                        type="color"
                        value={selectedEntity.fx.particleColor}
                        onChange={(e) => updateSelectedFx({ particleColor: e.target.value })}
                        className="w-10 h-5 rounded bg-transparent border border-white/20 cursor-pointer"
                      />
                    </label>
                  </div>
                </div>
              </>
            )}
          </div>
        </DockablePanel>
      </div>

      {/* BOTTOM INTERACTIVE PANEL (All 6 Playable Interactive Modules) */}
      <DockablePanel
        panelId="editor-interactive"
        title="Interactive Behaviors Panel (Destructible · Fireable · Builder · Protector · Human · Vehicles)"
        accentClassName="text-emerald-300"
        forceCollapsedSignal={zenCollapsedSeq}
        className="w-full max-w-[1380px] mx-auto"
      >
        {!selectedEntity ? (
          <div className="px-3 py-2 text-[11px] text-slate-400">
            Select any vehicle, tank, boat, human, building, vegetation, rock, or prop to wire its 6 interactive gameplay behaviors.
          </div>
        ) : (
          <div className="p-2.5 grid grid-cols-1 md:grid-cols-3 xl:grid-cols-6 gap-2 text-[11px]">
            {/* 1. DESTRUCTABLE */}
            <div className="rounded border border-white/10 bg-white/5 p-2 space-y-1.5">
              <label className="flex items-center justify-between font-semibold text-rose-200 cursor-pointer">
                <span>1. Destructable</span>
                <input
                  type="checkbox"
                  data-testid="interactive-destructible-toggle"
                  checked={selectedEntity.interactive.destructible.enabled}
                  onChange={(e) =>
                    updateSelectedInteractive('destructible', { enabled: e.target.checked })
                  }
                  className="accent-rose-500"
                />
              </label>
              {selectedEntity.interactive.destructible.enabled && (
                <div className="space-y-1 font-mono-tabular">
                  <label className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">Max HP</span>
                    <input
                      type="number"
                      min={20}
                      max={5000}
                      value={selectedEntity.interactive.destructible.maxHp}
                      onChange={(e) => {
                        const hp = Math.max(20, Number(e.target.value) || 100);
                        updateSelectedInteractive('destructible', { maxHp: hp, hp });
                      }}
                      className="w-20 px-1.5 py-0.5 rounded bg-slate-900 border border-white/15"
                    />
                  </label>
                  <button
                    type="button"
                    data-testid="interactive-test-strike"
                    onClick={() => onTestStrikeEntity(selectedEntity.id)}
                    className="w-full py-0.5 rounded bg-rose-700/80 hover:bg-rose-600 text-white cursor-pointer"
                  >
                    Test Strike ({selectedStatus?.hp ?? selectedEntity.interactive.destructible.hp} HP)
                  </button>
                </div>
              )}
            </div>

            {/* 2. FIREABLE */}
            <div className="rounded border border-white/10 bg-white/5 p-2 space-y-1.5">
              <label className="flex items-center justify-between font-semibold text-amber-200 cursor-pointer">
                <span className="inline-flex items-center gap-1">
                  <Flame className="w-3 h-3" /> 2. Fireble
                </span>
                <input
                  type="checkbox"
                  data-testid="interactive-fireable-toggle"
                  checked={selectedEntity.interactive.fireable.enabled}
                  onChange={(e) =>
                    updateSelectedInteractive('fireable', { enabled: e.target.checked })
                  }
                  className="accent-amber-500"
                />
              </label>
              {selectedEntity.interactive.fireable.enabled && (
                <div className="space-y-1">
                  <select
                    value={selectedEntity.interactive.fireable.triggerOn}
                    onChange={(e) =>
                      updateSelectedInteractive('fireable', {
                        triggerOn: e.target.value as 'collision' | 'destruction' | 'both',
                      })
                    }
                    className="w-full px-1.5 py-0.5 rounded bg-slate-900 border border-white/15"
                  >
                    <option value="both">Collision &amp; Destruction</option>
                    <option value="collision">On Vehicle Collision</option>
                    <option value="destruction">On Destruction</option>
                  </select>
                  <div className="flex items-center justify-between font-mono-tabular text-[10px] text-slate-300">
                    <span>Burn {selectedEntity.interactive.fireable.burnDurationSec}s</span>
                    <span>Radius {selectedEntity.interactive.fireable.flameRadius}m</span>
                  </div>
                </div>
              )}
            </div>

            {/* 3. BUILDER */}
            <div className="rounded border border-white/10 bg-white/5 p-2 space-y-1.5">
              <label className="flex items-center justify-between font-semibold text-emerald-200 cursor-pointer">
                <span className="inline-flex items-center gap-1">
                  <Hammer className="w-3 h-3" /> 3. Builder
                </span>
                <input
                  type="checkbox"
                  data-testid="interactive-builder-toggle"
                  checked={selectedEntity.interactive.builder.enabled}
                  onChange={(e) =>
                    updateSelectedInteractive('builder', { enabled: e.target.checked })
                  }
                  className="accent-emerald-500"
                />
              </label>
              {selectedEntity.interactive.builder.enabled && (
                <div className="space-y-1">
                  <select
                    data-testid="interactive-builder-kind"
                    value={selectedEntity.interactive.builder.spawnKind}
                    onChange={(e) =>
                      updateSelectedInteractive('builder', {
                        spawnKind: e.target.value as BuilderSpawnKind,
                      })
                    }
                    className="w-full px-1.5 py-0.5 rounded bg-slate-900 border border-white/15"
                  >
                    {BUILDER_SPAWN_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    data-testid="interactive-test-build"
                    onClick={() => onTestBuildNow(selectedEntity.id)}
                    className="w-full py-0.5 rounded bg-emerald-700/80 hover:bg-emerald-600 text-white cursor-pointer"
                  >
                    Build Now ({selectedEntity.interactive.builder.intervalSec}s auto)
                  </button>
                </div>
              )}
            </div>

            {/* 4. PROTECTOR */}
            <div className="rounded border border-white/10 bg-white/5 p-2 space-y-1.5">
              <label className="flex items-center justify-between font-semibold text-sky-200 cursor-pointer">
                <span className="inline-flex items-center gap-1">
                  <Shield className="w-3 h-3" /> 4. Protector
                </span>
                <input
                  type="checkbox"
                  data-testid="interactive-protector-toggle"
                  checked={selectedEntity.interactive.protector.enabled}
                  onChange={(e) =>
                    updateSelectedInteractive('protector', { enabled: e.target.checked })
                  }
                  className="accent-sky-500"
                />
              </label>
              {selectedEntity.interactive.protector.enabled && (
                <div className="space-y-1 font-mono-tabular">
                  <label className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">Radius</span>
                    <input
                      type="number"
                      min={2}
                      max={30}
                      value={selectedEntity.interactive.protector.defenseRadius}
                      onChange={(e) =>
                        updateSelectedInteractive('protector', {
                          defenseRadius: Math.max(2, Number(e.target.value) || 6),
                        })
                      }
                      className="w-16 px-1.5 py-0.5 rounded bg-slate-900 border border-white/15"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-1">
                    <span className="text-slate-400">Guard %</span>
                    <input
                      type="number"
                      min={10}
                      max={90}
                      value={selectedEntity.interactive.protector.damageReductionPct}
                      onChange={(e) =>
                        updateSelectedInteractive('protector', {
                          damageReductionPct: Math.min(90, Math.max(10, Number(e.target.value) || 35)),
                        })
                      }
                      className="w-16 px-1.5 py-0.5 rounded bg-slate-900 border border-white/15"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* 5. INTERACTION-HUMAN */}
            <div className="rounded border border-white/10 bg-white/5 p-2 space-y-1.5">
              <label className="flex items-center justify-between font-semibold text-teal-200 cursor-pointer">
                <span className="inline-flex items-center gap-1">
                  <Hand className="w-3 h-3" /> 5. Human Interact
                </span>
                <input
                  type="checkbox"
                  data-testid="interactive-human-toggle"
                  checked={selectedEntity.interactive.interactionHuman.enabled}
                  onChange={(e) =>
                    updateSelectedInteractive('interactionHuman', { enabled: e.target.checked })
                  }
                  className="accent-teal-500"
                />
              </label>
              {selectedEntity.interactive.interactionHuman.enabled && (
                <div className="space-y-1">
                  <select
                    value={selectedEntity.interactive.interactionHuman.actionKind}
                    onChange={(e) =>
                      updateSelectedInteractive('interactionHuman', {
                        actionKind: e.target.value as HumanInteractionKind,
                      })
                    }
                    className="w-full px-1.5 py-0.5 rounded bg-slate-900 border border-white/15"
                  >
                    {HUMAN_ACTION_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    data-testid="interactive-test-human"
                    onClick={() => onTestHumanInteract(selectedEntity.id)}
                    className="w-full py-0.5 rounded bg-teal-700/80 hover:bg-teal-600 text-white cursor-pointer"
                  >
                    Trigger Human Action
                  </button>
                </div>
              )}
            </div>

            {/* 6. INTERACTION-VEHICLES */}
            <div className="rounded border border-white/10 bg-white/5 p-2 space-y-1.5">
              <label className="flex items-center justify-between font-semibold text-cyan-200 cursor-pointer">
                <span className="inline-flex items-center gap-1">
                  <Truck className="w-3 h-3" /> 6. Vehicle Gates
                </span>
                <input
                  type="checkbox"
                  data-testid="interactive-vehicle-toggle"
                  checked={selectedEntity.interactive.interactionVehicle.enabled}
                  onChange={(e) =>
                    updateSelectedInteractive('interactionVehicle', { enabled: e.target.checked })
                  }
                  className="accent-cyan-500"
                />
              </label>
              {selectedEntity.interactive.interactionVehicle.enabled && (
                <div className="space-y-1">
                  <select
                    value={selectedEntity.interactive.interactionVehicle.gateKind}
                    onChange={(e) =>
                      updateSelectedInteractive('interactionVehicle', {
                        gateKind: e.target.value as VehicleGateKind,
                      })
                    }
                    className="w-full px-1.5 py-0.5 rounded bg-slate-900 border border-white/15"
                  >
                    {GATE_KIND_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    data-testid="interactive-test-gate"
                    onClick={() =>
                      updateSelectedInteractive('interactionVehicle', {
                        isOpen: !selectedEntity.interactive.interactionVehicle.isOpen,
                      })
                    }
                    className="w-full py-0.5 rounded bg-cyan-700/80 hover:bg-cyan-600 text-white cursor-pointer"
                  >
                    {selectedEntity.interactive.interactionVehicle.isOpen
                      ? 'Close Gate / Grid'
                      : 'Open Gate / Grid'}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </DockablePanel>
    </div>
  );
}
