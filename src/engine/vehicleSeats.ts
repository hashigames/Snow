import * as THREE from 'three';
import { getCharacterSpec, type CharacterId } from './r2Characters';
import { MAX_VEHICLE_SEATS, type SeatRole, type TransportSeatAnchor } from './rtsSelection';
import { createAnimeToonMaterial, type MistUniforms } from './toonMaterials';

export interface SeatedOperativeVisual {
  anchor: TransportSeatAnchor;
  seatRoot: THREE.Group;
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  wheelMesh: THREE.Mesh | null;
  jacketMat: THREE.MeshToonMaterial;
  hairMat: THREE.MeshToonMaterial;
  accentMat: THREE.MeshToonMaterial;
  occupantId: CharacterId | null;
}

export interface TransportSeatController {
  transportId: string;
  maxSeats: number;
  seats: SeatedOperativeVisual[];
  getOccupiedCount: () => number;
  getOccupantIds: () => CharacterId[];
  getOccupantLabels: () => string[];
  getOccupantRoles: () => Array<{ id: CharacterId; label: string; role: SeatRole }>;
  hasOccupant: (charId: CharacterId) => boolean;
  assignPassenger: (charId: CharacterId) => SeatRole | null;
  removePassenger: (charId: CharacterId) => boolean;
  clearPassengers: () => CharacterId[];
  setOnDoorPulse?: (cb: () => void) => void;
  updateAnimations: (elapsed: number, isMoving: boolean, turnRate?: number) => void;
}

const CHARACTER_OUTFIT_COLORS: Record<
  CharacterId,
  { jacket: number; hair: number; pants: number }
> = {
  andree: { jacket: 0x1e3a5f, hair: 0x2b2d38, pants: 0x1e2430 },
  hanako: { jacket: 0x581c87, hair: 0x3b0764, pants: 0x221c35 },
  julu: { jacket: 0x374151, hair: 0x111827, pants: 0x1f2937 },
  mika: { jacket: 0x0f766e, hair: 0x0e4f5c, pants: 0x164e63 },
  nuku: { jacket: 0x4c1d95, hair: 0x312e81, pants: 0x1e1b4b },
  yuka: { jacket: 0x9f1239, hair: 0x4c0519, pants: 0x27272a },
};

function createSeatedRigVisual(
  anchor: TransportSeatAnchor,
  gradientMap: THREE.DataTexture,
  mistUniforms: MistUniforms,
): SeatedOperativeVisual {
  const seatRoot = new THREE.Group();
  seatRoot.position.set(anchor.localPos[0], anchor.localPos[1], anchor.localPos[2]);
  seatRoot.rotation.y = anchor.localYaw;
  seatRoot.visible = false;

  const jacketMat = createAnimeToonMaterial(
    { color: 0x2563eb, gradientMap },
    mistUniforms,
    { rimColor: 0xe0f2fe, rimStrength: 0.38, inkStrength: 0.42 },
  );
  const hairMat = createAnimeToonMaterial(
    { color: 0x1e293b, gradientMap },
    mistUniforms,
    { rimColor: 0xcbd5e1, rimStrength: 0.3, inkStrength: 0.42 },
  );
  const accentMat = createAnimeToonMaterial(
    { color: 0x38bdf8, gradientMap },
    mistUniforms,
    { rimColor: 0xffffff, rimStrength: 0.48, inkStrength: 0.36 },
  );
  const skinMat = createAnimeToonMaterial(
    { color: 0xf4cfb4, gradientMap },
    mistUniforms,
    { rimColor: 0xfff0e5, rimStrength: 0.25, inkStrength: 0.35 },
  );
  const bootMat = createAnimeToonMaterial(
    { color: 0x1b2029, gradientMap },
    mistUniforms,
    { rimColor: 0x64748b, rimStrength: 0.2, inkStrength: 0.4 },
  );

  // Seated pelvis & bent legs
  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.24), bootMat);
  hips.position.set(0, 0.08, 0);
  seatRoot.add(hips);

  for (const side of [-0.09, 0.09]) {
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.28), bootMat);
    thigh.position.set(side, 0.08, 0.16);
    seatRoot.add(thigh);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.24, 0.1), bootMat);
    shin.position.set(side, -0.05, 0.28);
    seatRoot.add(shin);
  }

  // Articulated Torso + Winter Collar Scarf
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.14, -0.02);
  torsoPivot.rotation.x = anchor.pose === 'driver' ? 0.16 : 0.04;
  seatRoot.add(torsoPivot);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.38, 0.2), jacketMat);
  torso.position.y = 0.2;
  torso.castShadow = true;
  torsoPivot.add(torso);

  const scarf = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.09, 8), accentMat);
  scarf.position.y = 0.41;
  torsoPivot.add(scarf);

  // Head + Hair Helmet Silhouette
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.45, 0.02);
  torsoPivot.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 8, 8), skinMat);
  head.position.y = 0.11;
  head.castShadow = true;
  headPivot.add(head);

  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.124, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hairCap.position.set(0, 0.125, -0.01);
  headPivot.add(hairCap);

  const visorBand = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.06), accentMat);
  visorBand.position.set(0, 0.13, 0.1);
  headPivot.add(visorBand);

  // Arms positioned for Driver (gripping wheel) or Copilot (bracing / scanning)
  const buildArm = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.19, 0.34, 0.02);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.24, 0.085), jacketMat);
    sleeve.position.set(0, -0.1, 0.04);
    sleeve.rotation.x = -0.6;
    pivot.add(sleeve);

    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.085, 0.24), accentMat);
    forearm.position.set(side * -0.03, -0.17, 0.2);
    pivot.add(forearm);

    torsoPivot.add(pivot);
    return pivot;
  };

  const leftArmPivot = buildArm(-1);
  const rightArmPivot = buildArm(1);

  if (anchor.pose === 'driver') {
    leftArmPivot.rotation.x = -0.78;
    rightArmPivot.rotation.x = -0.78;
    leftArmPivot.rotation.z = -0.14;
    rightArmPivot.rotation.z = 0.14;
  } else if (anchor.pose === 'watcher') {
    leftArmPivot.rotation.x = -0.62;
    rightArmPivot.rotation.x = -0.92;
    leftArmPivot.rotation.z = 0.14;
    rightArmPivot.rotation.z = -0.18;
  } else {
    leftArmPivot.rotation.x = -0.38;
    rightArmPivot.rotation.x = -0.52;
    leftArmPivot.rotation.z = 0.08;
    rightArmPivot.rotation.z = -0.12;
  }

  // Compact Steering Wheel / Grab Rail in front of Driver
  let wheelMesh: THREE.Mesh | null = null;
  if (anchor.pose === 'driver') {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.26, 6), bootMat);
    col.position.set(0, 0.24, 0.34);
    col.rotation.x = -0.65;
    seatRoot.add(col);

    wheelMesh = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.02, 5, 10), bootMat);
    wheelMesh.position.set(0, 0.34, 0.27);
    wheelMesh.rotation.x = -0.55;
    seatRoot.add(wheelMesh);
  }

  return {
    anchor,
    seatRoot,
    torsoPivot,
    headPivot,
    leftArmPivot,
    rightArmPivot,
    wheelMesh,
    jacketMat,
    hairMat,
    accentMat,
    occupantId: null,
  };
}

export function attachTransportSeats(
  transportId: string,
  parentGroup: THREE.Group,
  anchors: ReadonlyArray<TransportSeatAnchor>,
  gradientMap: THREE.DataTexture,
  mistUniforms: MistUniforms,
): TransportSeatController {
  const clampedAnchors = anchors.slice(0, MAX_VEHICLE_SEATS);
  let onDoorPulse: (() => void) | null = null;
  const seats = clampedAnchors.map((a) => {
    const visual = createSeatedRigVisual(a, gradientMap, mistUniforms);
    parentGroup.add(visual.seatRoot);
    return visual;
  });

  const getOccupiedCount = (): number => {
    let count = 0;
    for (const s of seats) {
      if (s.occupantId !== null) count += 1;
    }
    return count;
  };

  const getOccupantIds = (): CharacterId[] => {
    const out: CharacterId[] = [];
    for (const s of seats) {
      if (s.occupantId) out.push(s.occupantId);
    }
    return out;
  };

  const getOccupantLabels = (): string[] =>
    getOccupantIds().map((id) => getCharacterSpec(id).label);

  const getOccupantRoles = (): Array<{ id: CharacterId; label: string; role: SeatRole }> => {
    const out: Array<{ id: CharacterId; label: string; role: SeatRole }> = [];
    for (const s of seats) {
      if (s.occupantId) {
        out.push({
          id: s.occupantId,
          label: getCharacterSpec(s.occupantId).label,
          role: s.anchor.role,
        });
      }
    }
    return out;
  };

  const hasOccupant = (charId: CharacterId): boolean =>
    seats.some((s) => s.occupantId === charId);

  const assignPassenger = (charId: CharacterId): SeatRole | null => {
    const existing = seats.find((s) => s.occupantId === charId);
    if (existing) return existing.anchor.role;

    const freeSeat = seats.find((s) => s.occupantId === null);
    if (!freeSeat) return null;

    freeSeat.occupantId = charId;
    const spec = getCharacterSpec(charId);
    const colors = CHARACTER_OUTFIT_COLORS[charId];
    freeSeat.jacketMat.color.setHex(colors.jacket);
    freeSeat.hairMat.color.setHex(colors.hair);
    freeSeat.accentMat.color.setHex(spec.accentHex);
    freeSeat.seatRoot.visible = true;
    onDoorPulse?.();
    return freeSeat.anchor.role;
  };

  const removePassenger = (charId: CharacterId): boolean => {
    const seat = seats.find((s) => s.occupantId === charId);
    if (!seat) return false;
    seat.occupantId = null;
    seat.seatRoot.visible = false;
    onDoorPulse?.();
    return true;
  };

  const clearPassengers = (): CharacterId[] => {
    const removed: CharacterId[] = [];
    for (const s of seats) {
      if (s.occupantId) {
        removed.push(s.occupantId);
        s.occupantId = null;
        s.seatRoot.visible = false;
      }
    }
    if (removed.length > 0) {
      onDoorPulse?.();
    }
    return removed;
  };

  const setOnDoorPulse = (cb: () => void) => {
    onDoorPulse = cb;
  };

  const updateAnimations = (elapsed: number, isMoving: boolean, turnRate = 0): void => {
    for (let i = 0; i < seats.length; i++) {
      const s = seats[i];
      if (!s.occupantId) continue;

      if (s.anchor.pose === 'driver') {
        const steerAngle = isMoving ? Math.sin(elapsed * 2.6 + i) * 0.28 + turnRate * 0.8 : Math.sin(elapsed * 0.9) * 0.06;
        s.torsoPivot.rotation.z = -steerAngle * 0.25;
        s.torsoPivot.rotation.x = 0.16 + (isMoving ? Math.sin(elapsed * 7.5) * 0.035 : 0);
        s.headPivot.rotation.y = steerAngle * 0.45;
        s.leftArmPivot.rotation.y = steerAngle * 0.35;
        s.rightArmPivot.rotation.y = steerAngle * 0.35;
        if (s.wheelMesh) {
          s.wheelMesh.rotation.z = -steerAngle * 1.4;
        }
      } else if (s.anchor.pose === 'watcher') {
        // Watchers actively sweep left/right perimeter and brace hand near brow/rail
        const scanPhase = elapsed * 1.85 + i * 2.1;
        s.headPivot.rotation.y = Math.sin(scanPhase) * 0.72;
        s.headPivot.rotation.x = Math.cos(scanPhase * 0.8) * 0.12;
        s.torsoPivot.rotation.y = Math.sin(scanPhase * 0.5) * 0.22;
        s.torsoPivot.rotation.x = isMoving ? Math.sin(elapsed * 7.0 + i) * 0.04 : 0.02;
        s.rightArmPivot.rotation.x = -0.88 + Math.sin(elapsed * 2.2 + i) * 0.16;
      } else {
        // Copilot scans horizon and braces smoothly
        const lookPhase = elapsed * 1.35 + i * 1.8;
        s.headPivot.rotation.y = Math.sin(lookPhase) * 0.42;
        s.headPivot.rotation.x = Math.cos(lookPhase * 0.7) * 0.08;
        s.torsoPivot.rotation.x = 0.04 + (isMoving ? Math.sin(elapsed * 6.5 + i) * 0.03 : Math.sin(elapsed * 1.8 + i) * 0.015);
        s.rightArmPivot.rotation.x = -0.48 + Math.sin(elapsed * 1.8 + i) * 0.08;
      }
    }
  };

  return {
    transportId,
    maxSeats: clampedAnchors.length,
    seats,
    getOccupiedCount,
    getOccupantIds,
    getOccupantLabels,
    getOccupantRoles,
    hasOccupant,
    assignPassenger,
    removePassenger,
    clearPassengers,
    setOnDoorPulse,
    updateAnimations,
  };
}
