import type { LevelDesignDocument, LevelEntityRecord } from './levelEditorTypes';

export const LEVEL_STORAGE_KEY = 'frosthold.levelDesigns.v1';
export const HUD_PANEL_LAYOUT_KEY = 'frosthold.hudPanels.v1';

export type BorderEdge = 'top' | 'right' | 'bottom' | 'left';

export interface PanelDockState {
  collapsed: boolean;
  docked: boolean;
  x: number;
  y: number;
  snappedEdge: BorderEdge;
}

export interface ViewportRect {
  width: number;
  height: number;
}

export interface PanelSize {
  width: number;
  height: number;
}

/**
 * Computes clean border-snapped viewport coordinates (clamped inside safe screen margin)
 * so any dragged HUD panel sticks cleanly to the nearest viewport border, leaving the center 3D scene open.
 */
export function snapPanelToNearestBorder(
  rawX: number,
  rawY: number,
  panel: PanelSize,
  viewport: ViewportRect,
  margin = 10,
): { x: number; y: number; edge: BorderEdge } {
  const maxX = Math.max(margin, viewport.width - panel.width - margin);
  const maxY = Math.max(margin, viewport.height - panel.height - margin);
  const cx = Math.max(margin, Math.min(maxX, rawX));
  const cy = Math.max(margin, Math.min(maxY, rawY));

  const distLeft = cx - margin;
  const distRight = Math.max(0, viewport.width - margin - (cx + panel.width));
  const distTop = cy - margin;
  const distBottom = Math.max(0, viewport.height - margin - (cy + panel.height));

  const minDist = Math.min(distLeft, distRight, distTop, distBottom);

  if (minDist === distLeft) {
    return { x: margin, y: cy, edge: 'left' };
  }
  if (minDist === distRight) {
    return { x: maxX, y: cy, edge: 'right' };
  }
  if (minDist === distTop) {
    return { x: cx, y: margin, edge: 'top' };
  }
  return { x: cx, y: maxY, edge: 'bottom' };
}

export function createEmptyLevelDocument(name = 'Frosthold Custom Level 01', id?: string): LevelDesignDocument {
  return {
    id: id ?? `level-${Date.now().toString(36)}`,
    name,
    version: 1,
    updatedAt: new Date().toISOString(),
    entities: [],
  };
}

export function cloneLevelDocument(doc: LevelDesignDocument): LevelDesignDocument {
  return {
    ...doc,
    entities: doc.entities.map((e) => ({
      ...e,
      position: [...e.position] as [number, number, number],
      fx: { ...e.fx },
      interactive: {
        destructible: { ...e.interactive.destructible },
        fireable: { ...e.interactive.fireable },
        builder: { ...e.interactive.builder },
        protector: { ...e.interactive.protector },
        interactionHuman: { ...e.interactive.interactionHuman },
        interactionVehicle: {
          ...e.interactive.interactionVehicle,
          allowedKinds: [...e.interactive.interactionVehicle.allowedKinds],
        },
      },
    })),
  };
}

export function serializeLevelDocument(doc: LevelDesignDocument): string {
  return JSON.stringify(
    {
      ...doc,
      updatedAt: new Date().toISOString(),
    },
    null,
    2,
  );
}

export function parseLevelDocumentJson(raw: string): { ok: true; doc: LevelDesignDocument } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw) as Partial<LevelDesignDocument>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.entities)) {
      return { ok: false, error: 'Invalid level JSON: missing entities array.' };
    }
    const validEntities: LevelEntityRecord[] = parsed.entities
      .filter((e): e is LevelEntityRecord => Boolean(e && typeof e.id === 'string' && typeof e.templateId === 'string' && Array.isArray(e.position)))
      .map((e) => ({
        ...e,
        position: [
          Number(e.position[0]) || 0,
          Number(e.position[1]) || 0,
          Number(e.position[2]) || 0,
        ],
        rotationY: Number(e.rotationY) || 0,
        scale: Math.max(0.25, Math.min(4, Number(e.scale) || 1)),
        r2ModelUrl: typeof e.r2ModelUrl === 'string' ? e.r2ModelUrl : '',
      }));

    return {
      ok: true,
      doc: {
        id: typeof parsed.id === 'string' && parsed.id ? parsed.id : `imported-${Date.now().toString(36)}`,
        name: typeof parsed.name === 'string' && parsed.name ? parsed.name : 'Imported Frosthold Level',
        version: Number(parsed.version) || 1,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        entities: validEntities,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to parse JSON.',
    };
  }
}

export function listSavedLevelSlots(): LevelDesignDocument[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(LEVEL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LevelDesignDocument[]) : [];
  } catch {
    return [];
  }
}

export function saveLevelSlotToBrowser(doc: LevelDesignDocument): LevelDesignDocument[] {
  const stamped: LevelDesignDocument = {
    ...cloneLevelDocument(doc),
    updatedAt: new Date().toISOString(),
  };
  const existing = listSavedLevelSlots();
  const idx = existing.findIndex((s) => s.id === stamped.id);
  const next = idx >= 0 ? existing.map((s, i) => (i === idx ? stamped : s)) : [stamped, ...existing];
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(LEVEL_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function deleteLevelSlotFromBrowser(id: string): LevelDesignDocument[] {
  const next = listSavedLevelSlots().filter((s) => s.id !== id);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(LEVEL_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}
