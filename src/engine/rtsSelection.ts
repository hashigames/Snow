export type SelectableUnitKind = 'human' | 'vehicle' | 'boat' | 'robot';

export type UnitCommandMode = 'patrol' | 'move' | 'hold' | 'attack';

export type AnimalSpecies = 'white-wolf' | 'purple-wolf' | 'black-crow' | 'dolphin';

export type ShapeshiftForm = 'human' | 'animal';

export type AnimalActionState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'attack'
  | 'hurt'
  | 'call-team'
  | 'fly'
  | 'swim';

export type SeatRole = 'driver' | 'copilot' | 'watcher' | 'passenger';

export const MAX_SMALL_VEHICLE_SEATS = 2;
export const MAX_BIG_VEHICLE_SEATS = 5;
export const MAX_VEHICLE_SEATS = MAX_BIG_VEHICLE_SEATS;

export interface TransportSeatAnchor {
  role: SeatRole;
  localPos: readonly [number, number, number];
  localYaw: number;
  pose: 'driver' | 'copilot' | 'watcher';
}

export const CHARACTER_ANIMAL_SPECIES: Readonly<Record<string, AnimalSpecies>> = {
  andree: 'white-wolf',
  hanako: 'purple-wolf',
  julu: 'black-crow',
  mika: 'dolphin',
};

export function getCharacterAnimalSpecies(charId: string): AnimalSpecies | null {
  return CHARACTER_ANIMAL_SPECIES[charId] ?? null;
}

export function canCharacterTransform(charId: string): boolean {
  return getCharacterAnimalSpecies(charId) !== null;
}

export function canSpeciesFly(species: AnimalSpecies | null | undefined): boolean {
  return species === 'black-crow';
}

export function canSpeciesSwim(species: AnimalSpecies | null | undefined): boolean {
  return species === 'dolphin';
}

export function getAnimalSpeciesLabel(species: AnimalSpecies): string {
  switch (species) {
    case 'white-wolf':
      return 'White Wolf';
    case 'purple-wolf':
      return 'Purple Wolf';
    case 'black-crow':
      return 'Black Crow';
    case 'dolphin':
      return 'Dolphin';
  }
}

export interface SelectableUnitSummary {
  id: string;
  label: string;
  kind: SelectableUnitKind;
  subType: string;
  x: number;
  y: number;
  z: number;
  commandMode: UnitCommandMode;
  canFireBroadside?: boolean;
  animalSpecies?: AnimalSpecies | null;
  activeForm?: ShapeshiftForm;
  animalAction?: AnimalActionState;
  canFly?: boolean;
  canSwim?: boolean;
  flightAltitude?: number;
  boardedTransportId?: string | null;
  seatRole?: SeatRole | null;
  occupiedSeats?: number;
  maxSeats?: number;
  passengerLabels?: string[];
}

export interface MarqueeRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface ProjectedSelectableUnit {
  id: string;
  kind: SelectableUnitKind;
  screenX: number;
  screenY: number;
  ndcZ: number;
  radiusPx?: number;
}

export interface FormationOffset {
  dx: number;
  dz: number;
}

export interface SelectableUnitMetadata {
  id: string;
  label: string;
  kind: SelectableUnitKind;
  subType: string;
  selectionRadius: number;
  hitRadius: number;
  canMoveOnLand: boolean;
  canMoveOnWater: boolean;
  canFireBroadside?: boolean;
}

/**
 * Extensible entity registry supporting current unit categories (human, vehicle, boat)
 * as well as future unit types such as robots or custom mechs/drones.
 */
export class SelectableEntityRegistry<T extends { id: string; kind: SelectableUnitKind }> {
  private readonly entries = new Map<string, T>();

  public register(entity: T): void {
    this.entries.set(entity.id, entity);
  }

  public unregister(id: string): boolean {
    return this.entries.delete(id);
  }

  public get(id: string): T | undefined {
    return this.entries.get(id);
  }

  public has(id: string): boolean {
    return this.entries.has(id);
  }

  public listAll(): T[] {
    return Array.from(this.entries.values());
  }

  public listByKind(kind: SelectableUnitKind): T[] {
    const out: T[] = [];
    for (const entry of this.entries.values()) {
      if (entry.kind === kind) {
        out.push(entry);
      }
    }
    return out;
  }

  public clear(): void {
    this.entries.clear();
  }
}

export function normalizeMarqueeRect(x1: number, y1: number, x2: number, y2: number): MarqueeRect {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function isPointInMarquee(
  screenX: number,
  screenY: number,
  ndcZ: number,
  rect: MarqueeRect,
  padPx = 0,
): boolean {
  if (!Number.isFinite(screenX) || !Number.isFinite(screenY) || !Number.isFinite(ndcZ)) {
    return false;
  }
  // Reject objects behind the camera or beyond far clip plane
  if (ndcZ < -1 || ndcZ > 1) {
    return false;
  }
  return (
    screenX >= rect.minX - padPx &&
    screenX <= rect.maxX + padPx &&
    screenY >= rect.minY - padPx &&
    screenY <= rect.maxY + padPx
  );
}

export function filterUnitsInMarquee(
  projectedUnits: ReadonlyArray<ProjectedSelectableUnit>,
  rect: MarqueeRect,
): string[] {
  const selected: string[] = [];
  for (const unit of projectedUnits) {
    const pad = Math.min(20, Math.max(0, unit.radiusPx ?? 0));
    if (isPointInMarquee(unit.screenX, unit.screenY, unit.ndcZ, rect, pad)) {
      selected.push(unit.id);
    }
  }
  return selected;
}

export function applySelectionClick(
  currentSelectedIds: ReadonlyArray<string>,
  hitId: string | null,
  additive: boolean,
): string[] {
  if (!additive) {
    return hitId ? [hitId] : [];
  }
  if (!hitId) {
    return [...currentSelectedIds];
  }
  if (currentSelectedIds.includes(hitId)) {
    return currentSelectedIds.filter((id) => id !== hitId);
  }
  return [...currentSelectedIds, hitId];
}

export function mergeMarqueeSelection(
  currentSelectedIds: ReadonlyArray<string>,
  boxedIds: ReadonlyArray<string>,
  additive: boolean,
): string[] {
  if (!additive) {
    return Array.from(new Set(boxedIds));
  }
  const merged = new Set(currentSelectedIds);
  for (const id of boxedIds) {
    merged.add(id);
  }
  return Array.from(merged);
}

/**
 * Generates clean centered tactical formation offsets so selecting multiple units
 * never stacks everyone onto the exact same destination coordinate.
 */
export function computeFormationOffsets(count: number, spacing = 2.6): FormationOffset[] {
  if (count <= 0) return [];
  if (count === 1) return [{ dx: 0, dz: 0 }];

  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const offsets: FormationOffset[] = [];

  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const colsInThisRow = row === rows - 1 ? count - row * cols : cols;
    const dx = (col - (colsInThisRow - 1) * 0.5) * spacing;
    const dz = (row - (rows - 1) * 0.5) * spacing;
    offsets.push({ dx, dz });
  }
  return offsets;
}

export function summarizeSelectionByKind(
  units: ReadonlyArray<{ kind: SelectableUnitKind }>,
): Record<SelectableUnitKind, number> {
  const counts: Record<SelectableUnitKind, number> = {
    human: 0,
    vehicle: 0,
    boat: 0,
    robot: 0,
  };
  for (const u of units) {
    counts[u.kind] = (counts[u.kind] ?? 0) + 1;
  }
  return counts;
}

export interface TransportCandidate {
  id: string;
  kind: SelectableUnitKind;
  x: number;
  z: number;
  occupiedSeats: number;
  maxSeats: number;
}

/**
 * Picks the nearest transport (vehicle, boat, or robot) with open capacity (< t.maxSeats: 2 small, 5 big).
 */
export function findNearestAvailableTransport<T extends TransportCandidate>(
  unitX: number,
  unitZ: number,
  transports: ReadonlyArray<T>,
): T | null {
  let best: T | null = null;
  let bestDist = Infinity;
  for (const t of transports) {
    const cap = Math.min(MAX_VEHICLE_SEATS, Math.max(0, t.maxSeats));
    if (t.occupiedSeats >= cap) continue;
    const d = Math.hypot(t.x - unitX, t.z - unitZ);
    if (d < bestDist) {
      bestDist = d;
      best = t;
    }
  }
  return best;
}

/**
 * Computes a safe dry walkable disembark coordinate around a land vehicle or anchored boat.
 */
export function resolveDisembarkPosition(
  transportX: number,
  transportZ: number,
  seatIndex: number,
  isBoat: boolean,
  isInWaterFn: (wx: number, wz: number) => boolean,
  getRiverCenterXFn: (z: number) => number,
  getWaterHalfWidthFn: (z: number) => number,
): { x: number; z: number } {
  if (isBoat) {
    const clampedZ = Math.max(-36, Math.min(44, transportZ));
    const t = Math.max(0, Math.min(1, (clampedZ - 10) / 30));
    const lakeShift = -6.0 * (t * t * (3 - 2 * t));
    const centerX = getRiverCenterXFn(clampedZ) + lakeShift;
    const halfW = getWaterHalfWidthFn(clampedZ);
    const side = transportX >= centerX ? 1 : -1;
    const bankX = centerX + side * (halfW + 2.4 + (seatIndex % 2) * 1.15);
    const bankZ = clampedZ + (seatIndex - 1) * 1.45;
    if (!isInWaterFn(bankX, bankZ)) {
      return { x: bankX, z: bankZ };
    }
    for (let step = 1; step <= 14; step++) {
      const probeX = centerX + side * (halfW + 2.4 + step * 1.1);
      if (!isInWaterFn(probeX, bankZ)) {
        return { x: probeX, z: bankZ };
      }
    }
    return { x: getRiverCenterXFn(-4.0) + 10.0, z: -4.0 + (seatIndex - 1) * 1.1 };
  }

  const angles = [Math.PI * 0.5, -Math.PI * 0.5, Math.PI, 0, Math.PI * 0.25, -Math.PI * 0.25];
  const baseRadius = 2.45;
  for (let r = 0; r < 3; r++) {
    const rad = baseRadius + r * 1.15;
    const ang = angles[(seatIndex + r) % angles.length];
    const px = transportX + Math.cos(ang) * rad;
    const pz = transportZ + Math.sin(ang) * rad;
    if (!isInWaterFn(px, pz)) {
      return { x: px, z: pz };
    }
  }
  return { x: transportX + 2.6, z: transportZ + (seatIndex - 1) * 1.2 };
}

/**
 * Clamps a boat navigation target safely inside the navigable glacial river & southern lake basin.
 */
export function clampBoatWaterTarget(
  x: number,
  z: number,
  getRiverCenterXFn: (z: number) => number,
  getWaterHalfWidthFn: (z: number) => number,
  largeVessel = true,
  isInWaterFn?: (wx: number, wz: number) => boolean,
): { x: number; z: number } {
  const minZ = largeVessel ? 14.0 : -32.0;
  const maxZ = 50.0;
  const clampedZ = Math.max(minZ, Math.min(maxZ, z));
  const t = Math.max(0, Math.min(1, (clampedZ - 10) / 30));
  const lakeShift = -6.0 * (t * t * (3 - 2 * t));
  const centerX = getRiverCenterXFn(clampedZ) + lakeShift;
  const halfW = getWaterHalfWidthFn(clampedZ);
  const clearance = largeVessel ? 6.5 : 2.2;
  const maxOffset = Math.max(1.2, halfW - clearance);
  let clampedX = Math.max(centerX - maxOffset, Math.min(centerX + maxOffset, x));

  if (isInWaterFn) {
    let steps = 0;
    while (!isInWaterFn(clampedX, clampedZ) && steps < 16) {
      clampedX = clampedX + (centerX - clampedX) * 0.28;
      steps += 1;
    }
    if (!isInWaterFn(clampedX, clampedZ)) {
      clampedX = centerX;
    }
  }
  return { x: clampedX, z: clampedZ };
}
