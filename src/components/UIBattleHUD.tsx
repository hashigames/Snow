import { useEffect, useRef, useState } from 'react';
import {
  Shield,
  Sparkles,
  Swords,
  Zap,
  RefreshCw,
  Flame,
  AlertTriangle,
  Trophy,
  RotateCcw,
  ChevronLeft,
  Package,
  Skull,
} from 'lucide-react';
import type { BattleUiSnapshot } from '../engine/BattleSystemRPG';
import { HERO_KITS, type HeroSkillDef } from '../engine/HeroKits';
import type { CharacterId } from '../engine/r2Characters';

type CommandMenuState =
  | { view: 'root' }
  | { view: 'skills'; category: 'human' | 'animal' }
  | { view: 'target'; skill: HeroSkillDef }
  | { view: 'reserve' };

interface UIBattleHUDProps {
  snapshot: BattleUiSnapshot;
  onPauseAtb: (paused: boolean) => void;
  onSelectHero: (heroId: CharacterId) => void;
  onExecuteSkill: (heroId: CharacterId, skill: HeroSkillDef, targetPartId?: string) => void;
  onDefend: (heroId: CharacterId) => void;
  onSwapReserve: (frontHeroId: CharacterId) => void;
  onFinishBattle: () => void;
}

const FFVII_PANEL =
  'border border-slate-300/45 shadow-[inset_0_0_0_1px_rgba(148,163,184,0.22),0_10px_28px_rgba(2,6,18,0.82)] ' +
  'bg-[linear-gradient(180deg,rgba(14,31,74,0.92)_0%,rgba(6,15,40,0.96)_100%)] text-slate-100';

export function UIBattleHUD({
  snapshot,
  onPauseAtb,
  onSelectHero,
  onExecuteSkill,
  onDefend,
  onSwapReserve,
  onFinishBattle,
}: UIBattleHUDProps) {
  const [menu, setMenu] = useState<CommandMenuState>({ view: 'root' });
  const activeHero =
    snapshot.frontline.find((h) => h.id === snapshot.activeHeroId && !h.ko && h.atb >= 100) ?? null;
  const activeKit = activeHero ? HERO_KITS[activeHero.id] : null;

  // Reset sub-menu if active hero changes or loses turn
  useEffect(() => {
    setMenu({ view: 'root' });
  }, [snapshot.activeHeroId, snapshot.outcome]);

  const hasActiveHero = activeHero !== null;
  const onPauseAtbRef = useRef(onPauseAtb);
  onPauseAtbRef.current = onPauseAtb;

  // Classic FFVII Wait Mode: pause ATB gauges whenever player opens a sub-menu
  useEffect(() => {
    const isSubMenu = snapshot.outcome === 'ongoing' && hasActiveHero && menu.view !== 'root';
    if (isSubMenu !== snapshot.atbPaused) {
      onPauseAtbRef.current(isSubMenu);
    }
  }, [menu.view, hasActiveHero, snapshot.outcome, snapshot.atbPaused]);

  // Escape backs out of sub-menu cleanly (never exits battle while locked!)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && menu.view !== 'root') {
        e.preventDefault();
        setMenu({ view: 'root' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu.view]);

  const enemyHpPct =
    snapshot.enemy.maxHp > 0
      ? Math.max(0, Math.min(100, (snapshot.enemy.hp / snapshot.enemy.maxHp) * 100))
      : 0;
  const staggerPct =
    snapshot.enemy.staggerMax > 0
      ? Math.max(0, Math.min(100, (snapshot.enemy.stagger / snapshot.enemy.staggerMax) * 100))
      : 0;
  const intactParts = snapshot.enemy.parts.filter((p) => !p.severed);

  const handleChooseSkill = (skill: HeroSkillDef) => {
    if (!activeHero) return;
    if (skill.targetType === 'enemy-part' && intactParts.length > 1) {
      setMenu({ view: 'target', skill });
    } else {
      onExecuteSkill(activeHero.id, skill, 'core');
      setMenu({ view: 'root' });
    }
  };

  return (
    <div
      data-testid="rpg-battle-hud"
      className="fixed inset-0 z-30 pointer-events-none select-none flex flex-col justify-between p-4"
    >
      {/* Floating 3D-Projected Damage / Heal / Steal / Severed Popups */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-40">
        {snapshot.popups.map((p) => (
          <div
            key={p.id}
            style={{
              left: `${p.x}%`,
              top: `${p.y}%`,
              opacity: p.alpha,
              color: p.color,
              transform: 'translate(-50%, -50%)',
            }}
            className={`absolute font-display font-bold tracking-wide hud-text-shadow whitespace-nowrap ${
              p.isCrit ? 'text-2xl' : 'text-lg'
            }`}
          >
            {p.text}
          </div>
        ))}
      </div>

      {/* TOP ZONE: Boss Header, Weak-Point Limb Bars, Dread & Illuminated Resolve */}
      <div className="w-full max-w-[980px] mx-auto flex flex-col gap-2 pointer-events-auto">
        <div className={`${FFVII_PANEL} rounded-lg px-4 py-2.5`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <h2
                data-testid="battle-boss-name"
                className="font-display text-2xl font-bold tracking-wide text-slate-50 leading-none truncate"
              >
                {snapshot.enemy.name}
              </h2>
              <span className="text-xs text-slate-300/80 whitespace-nowrap">
                {snapshot.enemy.subtitle}
              </span>
              {snapshot.enemy.phase2Mutated && (
                <span className="text-xs font-semibold text-rose-300 whitespace-nowrap">
                  · Phase 2 Mutated
                </span>
              )}
              {snapshot.enemy.staggered && (
                <span className="text-xs font-semibold text-sky-300 whitespace-nowrap">
                  · Staggered (+45% Dmg)
                </span>
              )}
            </div>

            <div className="flex items-center gap-4 text-xs font-mono-tabular whitespace-nowrap">
              {snapshot.illuminatedResolve && (
                <span
                  data-testid="illuminated-resolve-tag"
                  className="inline-flex items-center gap-1 text-amber-300 font-semibold"
                >
                  <Flame className="w-3.5 h-3.5" />
                  Illuminated Resolve
                </span>
              )}
              <span className="text-slate-300">
                Dread{' '}
                <strong className={snapshot.dread >= 65 ? 'text-rose-400' : 'text-amber-200'}>
                  {snapshot.dread}%
                </strong>
              </span>
              <span className="text-slate-300">
                Mode:{' '}
                <strong className={snapshot.atbPaused ? 'text-sky-300' : 'text-emerald-300'}>
                  {snapshot.atbPaused ? 'WAIT (PAUSED)' : 'WAIT (LIVE)'}
                </strong>
              </span>
              <span className="text-slate-400">Battle Locked</span>
            </div>
          </div>

          {/* Core HP + Stagger bars */}
          <div className="mt-2 grid grid-cols-12 gap-3 items-center">
            <div className="col-span-8">
              <div className="flex justify-between text-[11px] font-mono-tabular text-slate-200 mb-0.5">
                <span>Core Integrity</span>
                <span>
                  {snapshot.enemy.hp} / {snapshot.enemy.maxHp}
                </span>
              </div>
              <div className="h-2.5 bg-slate-950/90 rounded-sm overflow-hidden border border-slate-500/40">
                <div
                  className="h-full bg-gradient-to-r from-rose-700 via-red-500 to-amber-400 transition-transform duration-150 origin-left"
                  style={{ transform: `scaleX(${enemyHpPct / 100})` }}
                />
              </div>
            </div>
            <div className="col-span-4">
              <div className="flex justify-between text-[11px] font-mono-tabular text-sky-200 mb-0.5">
                <span>Stagger</span>
                <span>
                  {snapshot.enemy.stagger} / {snapshot.enemy.staggerMax}
                </span>
              </div>
              <div className="h-2.5 bg-slate-950/90 rounded-sm overflow-hidden border border-sky-400/35">
                <div
                  className="h-full bg-gradient-to-r from-sky-600 to-cyan-300 transition-transform duration-150 origin-left"
                  style={{ transform: `scaleX(${staggerPct / 100})` }}
                />
              </div>
            </div>
          </div>

          {/* Severable Sub-Part / Weak-Point Readout Strip */}
          <div className="mt-2 pt-2 border-t border-slate-400/20 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
            {snapshot.enemy.parts
              .filter((p) => !p.isCore)
              .map((part) => {
                const pct = part.maxHp > 0 ? Math.max(0, (part.hp / part.maxHp) * 100) : 0;
                return (
                  <div key={part.id} className="flex items-center gap-2 min-w-[160px]">
                    <span
                      className={
                        part.severed
                          ? 'line-through text-slate-500'
                          : 'text-slate-200 font-medium'
                      }
                    >
                      {part.label}
                    </span>
                    {part.severed ? (
                      <span className="font-mono-tabular text-rose-400 font-semibold">
                        SEVERED
                      </span>
                    ) : (
                      <div className="w-16 h-1.5 bg-slate-950 rounded-sm overflow-hidden border border-slate-500/30">
                        <div
                          className="h-full bg-amber-400 origin-left"
                          style={{ transform: `scaleX(${pct / 100})` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            {snapshot.enemy.statuses.length > 0 && (
              <span className="text-slate-300 font-mono-tabular ml-auto">
                Debuffs: {snapshot.enemy.statuses.join(' · ')}
              </span>
            )}
          </div>

          {/* Enemy Interruptible Cast / Sonic Screech Bar */}
          {snapshot.enemy.casting && (
            <div className="mt-2 bg-rose-950/85 border border-rose-400/60 rounded px-2.5 py-1 flex items-center gap-3">
              <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
              <span className="text-xs font-semibold text-rose-100 whitespace-nowrap">
                Charging: {snapshot.enemy.casting.attackName}
                {snapshot.enemy.casting.isScreech ? ' (Interrupt with Sonic Cry / Sonar!)' : ''}
              </span>
              <div className="flex-1 h-2 bg-slate-950 rounded-sm overflow-hidden">
                <div
                  className="h-full bg-rose-400 origin-left"
                  style={{ transform: `scaleX(${snapshot.enemy.casting.progress})` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Action Banner */}
        {snapshot.bannerText && (
          <div className="mx-auto px-5 py-1 rounded bg-slate-950/85 border border-sky-300/40 font-display text-lg tracking-wide text-sky-100">
            {snapshot.bannerText}
          </div>
        )}
      </div>

      {/* BOTTOM ZONE: Classic FFVII 2-Column Command Deck + 5-Hero ATB Table */}
      <div className="w-full max-w-[1160px] mx-auto flex flex-col gap-1.5 pointer-events-auto">
        {/* Quiet 1-line live combat log & Yuka's 3D Engineering Props readout */}
        <div className="flex items-center justify-between gap-4 px-2 text-xs text-slate-200 hud-text-shadow">
          <div className="truncate">{snapshot.combatLog[0] ?? 'Select a command when ATB fills.'}</div>
          <div className="flex items-center gap-3 font-mono-tabular whitespace-nowrap shrink-0">
            <span>
              Barrier Wall:{' '}
              <strong className={snapshot.barrierWall.active ? 'text-sky-300' : 'text-slate-400'}>
                {snapshot.barrierWall.active
                  ? `${snapshot.barrierWall.hp}/${snapshot.barrierWall.maxHp} HP`
                  : 'None'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Proximity Mines:{' '}
              <strong className={snapshot.activeMines > 0 ? 'text-amber-300' : 'text-slate-400'}>
                {snapshot.activeMines}/3
              </strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-3 items-stretch">
          {/* LEFT: FFVII Command / Skill / Limb Target Deck */}
          <div className={`col-span-5 ${FFVII_PANEL} rounded-lg p-3 flex flex-col justify-between min-h-[192px]`}>
            {!activeHero || !activeKit ? (
              <div className="h-full flex flex-col items-center justify-center text-center gap-1.5 py-6">
                <span className="font-display text-xl tracking-wide text-sky-200">
                  Charging Squad ATB...
                </span>
                <span className="text-xs text-slate-300/80">
                  Wait Mode pauses automatically when you open a skill or limb menu.
                </span>
              </div>
            ) : menu.view === 'root' ? (
              <div className="flex flex-col gap-2 h-full">
                <div className="flex items-center justify-between border-b border-slate-400/25 pb-1.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: activeHero.accentColor }}
                    />
                    <span className="font-display text-lg font-bold tracking-wide text-white truncate">
                      {activeHero.displayName}
                    </span>
                    <span className="text-[11px] text-slate-300 truncate">
                      {activeHero.activeForm === 'animal' && activeHero.animalLabel
                        ? `${activeHero.animalLabel} Form`
                        : 'Human Form'}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-sky-300">READY</span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 flex-1">
                  <button
                    type="button"
                    data-testid="battle-cmd-attack"
                    onClick={() => handleChooseSkill(activeKit.basicAttack)}
                    className="flex items-center gap-2 px-3 py-2 rounded bg-slate-900/75 hover:bg-sky-700/60 border border-slate-400/30 text-left text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Swords className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                    {activeKit.basicAttack.name}
                  </button>

                  <button
                    type="button"
                    data-testid="battle-cmd-human"
                    onClick={() => setMenu({ view: 'skills', category: 'human' })}
                    className="flex items-center gap-2 px-3 py-2 rounded bg-slate-900/75 hover:bg-sky-700/60 border border-slate-400/30 text-left text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Zap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    Human Skills
                  </button>

                  <button
                    type="button"
                    data-testid="battle-cmd-animal"
                    disabled={activeKit.animalSkills.length === 0}
                    onClick={() => setMenu({ view: 'skills', category: 'animal' })}
                    className="flex items-center gap-2 px-3 py-2 rounded bg-slate-900/75 hover:bg-purple-700/60 disabled:opacity-40 disabled:cursor-not-allowed border border-slate-400/30 text-left text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                    {activeKit.animalLabel ? `${activeKit.animalLabel}` : 'No Animal Form'}
                  </button>

                  <button
                    type="button"
                    data-testid="battle-cmd-limit"
                    disabled={activeHero.limit < 100}
                    onClick={() => handleChooseSkill(activeKit.limitBreak)}
                    className={`flex items-center gap-2 px-3 py-2 rounded border text-left text-xs font-semibold transition-colors whitespace-nowrap ${
                      activeHero.limit >= 100
                        ? 'bg-amber-600/80 hover:bg-amber-500 border-amber-200 text-slate-950 cursor-pointer'
                        : 'bg-slate-900/50 border-slate-500/25 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5 shrink-0" />
                    Limit ({Math.floor(activeHero.limit)}%)
                  </button>

                  <button
                    type="button"
                    data-testid="battle-cmd-defend"
                    onClick={() => onDefend(activeHero.id)}
                    className="flex items-center gap-2 px-3 py-2 rounded bg-slate-900/75 hover:bg-emerald-700/55 border border-slate-400/30 text-left text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Shield className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    Defend (+10 MP)
                  </button>

                  <button
                    type="button"
                    data-testid="battle-cmd-reserve"
                    disabled={snapshot.reserve.ko}
                    onClick={() => setMenu({ view: 'reserve' })}
                    className="flex items-center gap-2 px-3 py-2 rounded bg-slate-900/75 hover:bg-indigo-700/60 disabled:opacity-40 border border-slate-400/30 text-left text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                    Swap ({snapshot.reserve.displayName})
                  </button>
                </div>
              </div>
            ) : menu.view === 'skills' ? (
              <div className="flex flex-col gap-1.5 h-full">
                <div className="flex items-center justify-between border-b border-slate-400/25 pb-1">
                  <button
                    type="button"
                    onClick={() => setMenu({ view: 'root' })}
                    className="inline-flex items-center gap-1 text-xs text-sky-300 hover:text-white cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Back
                  </button>
                  <span className="text-xs font-semibold text-slate-100">
                    {menu.category === 'animal'
                      ? `${activeKit.animalLabel} Attacks`
                      : `${activeHero.displayName} Skills`}
                  </span>
                  <span className="text-[11px] font-mono-tabular text-sky-300">WAIT PAUSED</span>
                </div>
                <div className="flex flex-col gap-1 overflow-y-auto max-h-[144px]">
                  {(menu.category === 'animal' ? activeKit.animalSkills : activeKit.humanSkills).map(
                    (sk) => {
                      const canAfford = activeHero.mp >= sk.mpCost;
                      return (
                        <button
                          key={sk.id}
                          type="button"
                          data-testid={`battle-skill-${sk.id}`}
                          disabled={!canAfford}
                          onClick={() => handleChooseSkill(sk)}
                          className="w-full px-2.5 py-1.5 rounded bg-slate-900/75 hover:bg-sky-700/60 disabled:opacity-40 border border-slate-400/25 text-left transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-white truncate">{sk.name}</span>
                            <span className="font-mono-tabular text-[11px] text-sky-200 whitespace-nowrap shrink-0">
                              {sk.shortTag} · {sk.mpCost} MP
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-300/85 truncate">
                            {sk.description}
                          </div>
                        </button>
                      );
                    },
                  )}
                </div>
              </div>
            ) : menu.view === 'target' ? (
              <div className="flex flex-col gap-1.5 h-full">
                <div className="flex items-center justify-between border-b border-slate-400/25 pb-1">
                  <button
                    type="button"
                    onClick={() => setMenu({ view: 'root' })}
                    className="inline-flex items-center gap-1 text-xs text-sky-300 hover:text-white cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Back
                  </button>
                  <span className="text-xs font-semibold text-amber-200 truncate">
                    Target Part — {menu.skill.name}
                  </span>
                  <span className="text-[11px] font-mono-tabular text-sky-300">WAIT</span>
                </div>
                <div className="flex flex-col gap-1 overflow-y-auto max-h-[144px]">
                  {intactParts.map((part) => (
                    <button
                      key={part.id}
                      type="button"
                      data-testid={`battle-target-${part.id}`}
                      onClick={() => {
                        onExecuteSkill(activeHero.id, menu.skill, part.id);
                        setMenu({ view: 'root' });
                      }}
                      className="w-full px-2.5 py-1.5 rounded bg-slate-900/80 hover:bg-rose-800/65 border border-slate-400/25 flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <span className="font-semibold text-white truncate">
                        {part.label}
                        {part.isCore ? '' : ' (Weak Point)'}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-amber-200 whitespace-nowrap shrink-0">
                        {part.hp}/{part.maxHp} HP
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col justify-between h-full gap-2">
                <div className="flex items-center justify-between border-b border-slate-400/25 pb-1">
                  <button
                    type="button"
                    onClick={() => setMenu({ view: 'root' })}
                    className="inline-flex items-center gap-1 text-xs text-sky-300 hover:text-white cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Back
                  </button>
                  <span className="text-xs font-semibold text-indigo-200">
                    Reserve Operative Swap
                  </span>
                  <span className="text-[11px] font-mono-tabular text-sky-300">WAIT</span>
                </div>
                <div className="text-xs text-slate-200 px-1">
                  Swap <strong>{activeHero.displayName}</strong> out for{' '}
                  <strong>{snapshot.reserve.displayName}</strong> ({snapshot.reserve.hp}/
                  {snapshot.reserve.maxHp} HP · {snapshot.reserve.mp}/{snapshot.reserve.maxMp} MP).
                </div>
                <button
                  type="button"
                  data-testid="battle-confirm-swap"
                  onClick={() => {
                    onSwapReserve(activeHero.id);
                    setMenu({ view: 'root' });
                  }}
                  className="w-full py-2 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Deploy {snapshot.reserve.displayName} Now
                </button>
              </div>
            )}
          </div>

          {/* RIGHT: 5-Hero FFVII Status / HP / MP / ATB / Limit Table */}
          <div className={`col-span-7 ${FFVII_PANEL} rounded-lg p-3 flex flex-col justify-between`}>
            <div className="grid grid-cols-12 text-[10px] font-mono-tabular text-slate-300/80 border-b border-slate-400/25 pb-1 px-1.5">
              <span className="col-span-3">OPERATIVE</span>
              <span className="col-span-3 text-right">HP</span>
              <span className="col-span-2 text-right">MP</span>
              <span className="col-span-2 text-right">ATB</span>
              <span className="col-span-2 text-right">LIMIT</span>
            </div>

            <div className="flex flex-col gap-1 my-1">
              {snapshot.frontline.map((hero) => {
                const isReady = hero.atb >= 100 && !hero.ko;
                const isSelected = hero.id === snapshot.activeHeroId && isReady;
                const hpPct = Math.max(0, Math.min(100, (hero.hp / hero.maxHp) * 100));
                const atbPct = Math.max(0, Math.min(100, hero.atb));
                const limPct = Math.max(0, Math.min(100, hero.limit));
                return (
                  <button
                    key={hero.id}
                    type="button"
                    onClick={() => isReady && onSelectHero(hero.id)}
                    className={`grid grid-cols-12 items-center px-1.5 py-1 rounded text-left transition-colors ${
                      isSelected
                        ? 'bg-sky-500/25 border border-sky-300/70'
                        : isReady
                          ? 'bg-slate-900/55 hover:bg-sky-800/35 border border-sky-400/30 cursor-pointer'
                          : 'border border-transparent'
                    } ${hero.ko ? 'opacity-45' : ''}`}
                  >
                    <div className="col-span-3 flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-xs shrink-0"
                        style={{ backgroundColor: hero.accentColor }}
                      />
                      <span className="text-xs font-semibold text-white truncate">
                        {hero.displayName}
                      </span>
                      {hero.activeForm === 'animal' && (
                        <span className="text-[10px] text-purple-300 truncate">
                          ({hero.animalLabel?.split(' ').pop()})
                        </span>
                      )}
                    </div>

                    <div className="col-span-3 flex flex-col items-end pr-2">
                      <span
                        className={`text-[11px] font-mono-tabular ${
                          hero.ko
                            ? 'text-rose-400'
                            : hpPct < 35
                              ? 'text-amber-300'
                              : 'text-emerald-200'
                        }`}
                      >
                        {hero.ko ? 'KO' : `${hero.hp}/${hero.maxHp}`}
                      </span>
                      <div className="w-full h-1 bg-slate-950 rounded-xs overflow-hidden">
                        <div
                          className={`h-full origin-left ${
                            hpPct < 35 ? 'bg-amber-400' : 'bg-emerald-400'
                          }`}
                          style={{ transform: `scaleX(${hpPct / 100})` }}
                        />
                      </div>
                    </div>

                    <div className="col-span-2 text-right font-mono-tabular text-[11px] text-sky-200 pr-2">
                      {hero.mp}/{hero.maxMp}
                    </div>

                    <div className="col-span-2 pl-1 pr-2">
                      <div className="w-full h-2 bg-slate-950 rounded-xs overflow-hidden border border-slate-500/40">
                        <div
                          className={`h-full origin-left ${
                            isReady ? 'bg-sky-300' : 'bg-sky-600'
                          }`}
                          style={{ transform: `scaleX(${atbPct / 100})` }}
                        />
                      </div>
                    </div>

                    <div className="col-span-2 pl-1">
                      <div className="w-full h-2 bg-slate-950 rounded-xs overflow-hidden border border-slate-500/40">
                        <div
                          className={`h-full origin-left ${
                            limPct >= 100 ? 'bg-amber-300' : 'bg-amber-600/80'
                          }`}
                          style={{ transform: `scaleX(${limPct / 100})` }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-300/85 border-t border-slate-400/20 pt-1 px-1.5 font-mono-tabular">
              <span>
                Reserve: <strong className="text-indigo-200">{snapshot.reserve.displayName}</strong>{' '}
                ({snapshot.reserve.hp}/{snapshot.reserve.maxHp} HP)
              </span>
              <span>
                Ready Queue:{' '}
                {snapshot.readyQueue.length > 0
                  ? snapshot.readyQueue.map((id) => HERO_KITS[id].displayName).join(' → ')
                  : '—'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* VICTORY / DEFEAT MODAL (ONLY EXIT FROM BATTLE LOCK!) */}
      {(snapshot.outcome === 'victory' || snapshot.outcome === 'defeat') && (
        <div
          data-testid="battle-outcome-modal"
          className="fixed inset-0 z-50 pointer-events-auto flex items-center justify-center bg-slate-950/70 p-4"
        >
          <div className={`${FFVII_PANEL} rounded-xl max-w-md w-full p-6 flex flex-col gap-4`}>
            {snapshot.outcome === 'victory' && snapshot.lootSummary ? (
              <>
                <div className="flex items-center gap-3">
                  <Trophy className="w-7 h-7 text-amber-300 shrink-0" />
                  <div>
                    <h3 className="font-display text-3xl font-bold tracking-wide text-amber-200 leading-none">
                      Victory & Salvage
                    </h3>
                    <p className="text-xs text-slate-300 mt-1">
                      {snapshot.lootSummary.archetypeName} neutralized. Siren storm dissipating.
                    </p>
                  </div>
                </div>

                <div className="border-y border-slate-400/25 py-3 flex flex-col gap-2 text-sm font-mono-tabular">
                  <div className="flex justify-between">
                    <span className="text-slate-300">Experience Gained</span>
                    <strong className="text-sky-300">+{snapshot.lootSummary.exp} EXP</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">Scrap Salvaged</span>
                    <strong className="text-amber-300">
                      +{snapshot.lootSummary.scrap}
                      {snapshot.lootSummary.stolenScrap > 0
                        ? ` (${snapshot.lootSummary.stolenScrap} stolen)`
                        : ''}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">Mutagen Cores</span>
                    <strong className="text-emerald-300">
                      +{snapshot.lootSummary.mutagenCores}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">Limbs Severed</span>
                    <strong className="text-rose-300">
                      {snapshot.lootSummary.severedPartsCount}
                    </strong>
                  </div>
                </div>

                {snapshot.lootSummary.stolenWeapon && (
                  <div className="rounded-lg bg-amber-950/55 border border-amber-400/50 p-3 flex items-start gap-2.5">
                    <Package className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                    <div className="text-xs">
                      <div className="font-semibold text-amber-200">
                        Secret Weapon Unlocked: {snapshot.lootSummary.stolenWeapon.name} (+
                        {snapshot.lootSummary.stolenWeapon.atkBonus} ATK)
                      </div>
                      <div className="text-slate-300 mt-0.5">
                        {snapshot.lootSummary.stolenWeapon.lore}
                      </div>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  data-testid="battle-return-rts"
                  onClick={onFinishBattle}
                  className="w-full py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
                >
                  Return to Snow Exploration (Clear Siren)
                </button>
              </>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <Skull className="w-7 h-7 text-rose-400 shrink-0" />
                  <div>
                    <h3 className="font-display text-3xl font-bold tracking-wide text-rose-300 leading-none">
                      Squad Fallen
                    </h3>
                    <p className="text-xs text-slate-300 mt-1">
                      Build Thermal Braziers or a Siren Watchtower near anomalies for Illuminated Resolve.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="battle-return-rts"
                  onClick={onFinishBattle}
                  className="w-full py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Regroup at Thermal Outpost
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface StormTransitionOverlayProps {
  visible: boolean;
  direction: 'to-rpg' | 'to-rts';
  label: string;
}

/** Atmospheric 0.8s–1.5s Snowstorm Sweep & Asset-Sync Transition Overlay */
export function StormTransitionOverlay({ visible, direction, label }: StormTransitionOverlayProps) {
  if (!visible) return null;
  return (
    <div
      data-testid="storm-transition-overlay"
      className="fixed inset-0 z-50 pointer-events-auto flex flex-col items-center justify-center bg-[radial-gradient(circle_at_center,rgba(15,28,58,0.92)_0%,rgba(4,8,18,0.99)_100%)] text-slate-100 transition-opacity duration-300"
    >
      <div className="font-display text-4xl font-bold tracking-widest text-slate-100 uppercase">
        {direction === 'to-rpg' ? 'Anomaly Intercepted' : 'Returning to Frosthold'}
      </div>
      <div className="mt-2 text-sm text-sky-200/90 font-mono-tabular">{label}</div>
      <div className="mt-5 w-64 h-1.5 bg-slate-800 rounded-full overflow-hidden border border-slate-500/40">
        <div className="h-full w-full bg-gradient-to-r from-sky-400 via-slate-100 to-rose-400" />
      </div>
    </div>
  );
}
