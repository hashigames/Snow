import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GripHorizontal, Maximize2, Minimize2 } from 'lucide-react';
import {
  HUD_PANEL_LAYOUT_KEY,
  snapPanelToNearestBorder,
  type BorderEdge,
  type PanelDockState,
} from '../engine/levelEditorStorage';

interface DockablePanelProps {
  panelId: string;
  title: string;
  children: React.ReactNode;
  className?: string;
  headerExtra?: React.ReactNode;
  accentClassName?: string;
  /** External override (e.g. Zen View) forcing collapse when bumped */
  forceCollapsedSignal?: { collapsed: boolean; seq: number } | null;
  /** Optional callback when collapse state toggles */
  onCollapsedChange?: (collapsed: boolean) => void;
  /** Keep inside flex flow until user drags it (default true) */
  defaultCollapsed?: boolean;
  /** Hide drag grip when embedded cleanly inside studio column if desired */
  allowDrag?: boolean;
  testId?: string;
}

function readStoredPanelState(panelId: string): PanelDockState | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(HUD_PANEL_LAYOUT_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, PanelDockState>;
    return map[panelId] ?? null;
  } catch {
    return null;
  }
}

function writeStoredPanelState(panelId: string, state: PanelDockState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(HUD_PANEL_LAYOUT_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, PanelDockState>) : {};
    map[panelId] = state;
    window.localStorage.setItem(HUD_PANEL_LAYOUT_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function DockablePanel({
  panelId,
  title,
  children,
  className = '',
  headerExtra,
  accentClassName = 'text-sky-300',
  forceCollapsedSignal = null,
  onCollapsedChange,
  defaultCollapsed = false,
  allowDrag = true,
  testId,
}: DockablePanelProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);

  const [dockState, setDockState] = useState<PanelDockState>(() => {
    const stored = readStoredPanelState(panelId);
    if (stored) return stored;
    return {
      collapsed: defaultCollapsed,
      docked: false,
      x: 12,
      y: 12,
      snappedEdge: 'top',
    };
  });
  const [dragging, setDragging] = useState(false);
  const [snapPreviewEdge, setSnapPreviewEdge] = useState<BorderEdge | null>(null);
  const dragOriginRef = useRef<{
    startClientX: number;
    startClientY: number;
    startLeft: number;
    startTop: number;
    width: number;
    height: number;
  } | null>(null);

  // Sync external Zen View collapse/restore triggers
  const lastSeqRef = useRef<number>(-1);
  useEffect(() => {
    if (!forceCollapsedSignal) return;
    if (forceCollapsedSignal.seq === lastSeqRef.current) return;
    lastSeqRef.current = forceCollapsedSignal.seq;
    setDockState((prev) => {
      const next = { ...prev, collapsed: forceCollapsedSignal.collapsed };
      writeStoredPanelState(panelId, next);
      return next;
    });
  }, [forceCollapsedSignal, panelId]);

  // Clamp docked panel on window resize
  useEffect(() => {
    if (!dockState.docked) return;
    const onResize = () => {
      const el = panelRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setDockState((prev) => {
        if (!prev.docked) return prev;
        const snapped = snapPanelToNearestBorder(
          prev.x,
          prev.y,
          { width: rect.width || 280, height: rect.height || 44 },
          { width: window.innerWidth, height: window.innerHeight },
          10,
        );
        const next: PanelDockState = {
          ...prev,
          x: snapped.x,
          y: snapped.y,
          snappedEdge: snapped.edge,
        };
        writeStoredPanelState(panelId, next);
        return next;
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [dockState.docked, panelId]);

  const toggleCollapsed = useCallback(() => {
    setDockState((prev) => {
      const nextCollapsed = !prev.collapsed;
      onCollapsedChange?.(nextCollapsed);
      const next = { ...prev, collapsed: nextCollapsed };
      writeStoredPanelState(panelId, next);
      return next;
    });
  }, [onCollapsedChange, panelId]);

  const resetToDefaultSpot = useCallback(() => {
    setDockState((prev) => {
      const next: PanelDockState = {
        ...prev,
        docked: false,
      };
      writeStoredPanelState(panelId, next);
      return next;
    });
  }, [panelId]);

  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!allowDrag || e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('select') || target.closest('input')) {
      return;
    }
    const el = panelRef.current;
    if (!el) return;
    e.preventDefault();
    e.stopPropagation();

    const rect = el.getBoundingClientRect();
    dragOriginRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startLeft: rect.left,
      startTop: rect.top,
      width: rect.width,
      height: rect.height,
    };
    setDragging(true);
    setDockState((prev) => ({
      ...prev,
      docked: true,
      x: rect.left,
      y: rect.top,
    }));
  };

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => {
      const origin = dragOriginRef.current;
      if (!origin) return;
      const dx = e.clientX - origin.startClientX;
      const dy = e.clientY - origin.startClientY;
      const rawX = Math.max(6, Math.min(window.innerWidth - origin.width - 6, origin.startLeft + dx));
      const rawY = Math.max(6, Math.min(window.innerHeight - origin.height - 6, origin.startTop + dy));
      const preview = snapPanelToNearestBorder(
        rawX,
        rawY,
        { width: origin.width, height: origin.height },
        { width: window.innerWidth, height: window.innerHeight },
        10,
      );
      setSnapPreviewEdge(preview.edge);
      setDockState((prev) => ({
        ...prev,
        docked: true,
        x: rawX,
        y: rawY,
      }));
    };

    const onUp = (e: PointerEvent) => {
      const origin = dragOriginRef.current;
      dragOriginRef.current = null;
      setDragging(false);
      setSnapPreviewEdge(null);
      if (!origin) return;
      const dx = e.clientX - origin.startClientX;
      const dy = e.clientY - origin.startClientY;
      const snapped = snapPanelToNearestBorder(
        origin.startLeft + dx,
        origin.startTop + dy,
        { width: origin.width, height: origin.height },
        { width: window.innerWidth, height: window.innerHeight },
        10,
      );
      setDockState((prev) => {
        const next: PanelDockState = {
          ...prev,
          docked: true,
          x: snapped.x,
          y: snapped.y,
          snappedEdge: snapped.edge,
        };
        writeStoredPanelState(panelId, next);
        return next;
      });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragging, panelId]);

  const inlineStyle: React.CSSProperties | undefined = dockState.docked
    ? {
        position: 'fixed',
        left: `${dockState.x}px`,
        top: `${dockState.y}px`,
        zIndex: dragging ? 45 : 25,
        margin: 0,
      }
    : undefined;

  return (
    <div
      ref={panelRef}
      data-testid={testId ?? `dockable-panel-${panelId}`}
      data-collapsed={dockState.collapsed ? 'true' : 'false'}
      data-snapped-edge={dockState.docked ? dockState.snappedEdge : 'default'}
      style={inlineStyle}
      className={`pointer-events-auto rounded-lg border bg-[#0c141fe8] shadow-xl text-slate-100 ${
        dragging ? 'border-sky-400/80' : 'border-white/15'
      } ${className}`}
    >
      {/* Compact Header Bar with Border-Snap Drag Grip & <> Minimize/Maximize */}
      <div
        onPointerDown={handleDragStart}
        onDoubleClick={dockState.docked ? resetToDefaultSpot : undefined}
        title={
          allowDrag
            ? dockState.docked
              ? 'Drag to snap to nearest border · Double-click to reset slot'
              : 'Drag to snap panel to nearest border'
            : undefined
        }
        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-white/10 select-none ${
          allowDrag ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : ''
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {allowDrag && <GripHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
          <span className={`text-[11px] font-semibold tracking-wide truncate ${accentClassName}`}>
            {title}
          </span>
          {dragging && snapPreviewEdge && (
            <span className="text-[10px] font-mono-tabular text-sky-300 whitespace-nowrap">
              → {snapPreviewEdge}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {headerExtra}
          <button
            type="button"
            data-testid={`panel-minmax-${panelId}`}
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              toggleCollapsed();
            }}
            aria-expanded={!dockState.collapsed}
            aria-label={dockState.collapsed ? `Maximize ${title}` : `Minimize ${title}`}
            title={dockState.collapsed ? `Maximize ${title} (<>)` : `Minimize ${title} (<>)`}
            className="px-1.5 py-0.5 rounded border border-white/15 bg-white/5 hover:bg-sky-600/40 text-slate-200 hover:text-white inline-flex items-center gap-0.5 text-[10px] font-mono-tabular transition-colors cursor-pointer"
          >
            <span>&lt;&gt;</span>
            {dockState.collapsed ? (
              <Maximize2 className="w-2.5 h-2.5" />
            ) : (
              <Minimize2 className="w-2.5 h-2.5" />
            )}
          </button>
        </div>
      </div>

      {/* Collapsible Content */}
      {!dockState.collapsed && <div className="min-w-0">{children}</div>}
    </div>
  );
}
