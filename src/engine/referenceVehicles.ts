import * as THREE from 'three';
import type { TransportSeatAnchor } from './rtsSelection';
import type { ProceduralTexturePack } from './textures';
import { createAnimeToonMaterial, type MistUniforms } from './toonMaterials';
import { createClothFlagMesh, type ClothFlagNode } from './shipBuilder';

export interface DoorHingeSpec {
  pivot: THREE.Object3D;
  axis: 'x' | 'y' | 'z';
  closedAngle: number;
  openAngle: number;
}

export interface DoorHatchController {
  hinges: DoorHingeSpec[];
  openTimer: number;
  currentOpen: number; // 0 = closed, 1 = open
  triggerOpen: (holdSec?: number) => void;
  update: (dt: number) => void;
}

export function createDoorHatchController(hinges: DoorHingeSpec[] = []): DoorHatchController {
  const ctrl: DoorHatchController = {
    hinges,
    openTimer: 0,
    currentOpen: 0,
    triggerOpen: (holdSec = 2.6) => {
      ctrl.openTimer = Math.max(ctrl.openTimer, holdSec);
    },
    update: (dt: number) => {
      if (ctrl.openTimer > 0) {
        ctrl.openTimer = Math.max(0, ctrl.openTimer - dt);
      }
      const target = ctrl.openTimer > 0 ? 1 : 0;
      const speed = target > ctrl.currentOpen ? 6.8 : 4.2;
      ctrl.currentOpen += (target - ctrl.currentOpen) * Math.min(1, dt * speed);
      for (const h of ctrl.hinges) {
        const ang = THREE.MathUtils.lerp(h.closedAngle, h.openAngle, ctrl.currentOpen);
        h.pivot.rotation[h.axis] = ang;
      }
    },
  };
  return ctrl;
}

/**
 * Calibrated optical glass material so interior Pilot, Copilot, and Watchers remain clearly visible
 * on both hardware WebGL2 (transmission) and software WebGL fallback (clean transparent sheen).
 */
export function createVehicleGlassMaterial(
  isSoftwareGl: boolean,
  tintHex = 0xc9eeff,
  opacity?: number,
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: tintHex,
    metalness: 0.06,
    roughness: 0.08,
    ior: 1.5,
    reflectivity: 0.9,
    transmission: isSoftwareGl ? 0 : 0.86,
    transparent: true,
    opacity: opacity ?? (isSoftwareGl ? 0.30 : 0.42),
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export function makeGlassMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 5;
  return m;
}

export interface ReferenceVehicleBuildOpts {
  textures: ProceduralTexturePack;
  gradientMap: THREE.DataTexture;
  mistUniforms: MistUniforms;
  isSoftwareGl: boolean;
}

export interface ReferenceVehicleBuildResult {
  wheels: THREE.Object3D[];
  seatAnchors: TransportSeatAnchor[];
  doorController: DoorHatchController;
  flagNodes: ClothFlagNode[];
  customAnimate: (elapsed: number, dt: number, movingSpeed: number) => void;
  ledConfig: {
    frontZ: number;
    rearZ: number;
    ledY: number;
    rearY?: number;
    widthX: number;
    strobePos: [number, number, number];
    strobeColor?: number;
    beamLength?: number;
    beamRadius?: number;
    strobePhase?: number;
  };
}

function buildSpokedWheel(
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
): THREE.Group {
  const wg = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  wg.add(tire);

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.04, 12), rimMat);
  rim.rotation.z = Math.PI / 2;
  wg.add(rim);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width + 0.08, 8), tireMat);
  hub.rotation.z = Math.PI / 2;
  wg.add(hub);
  return wg;
}

/**
 * 1. "The FROG" White & Pink Off-Road Buggy (Small — Max 2 Crew: Pilot + Copilot)
 * Reference: Gull-wing upward doors, exposed cyan coilover shocks, 4 amber roof light pods, rear wing #1.
 */
export function buildFrogBuggyModel(
  body: THREE.Group,
  opts: ReferenceVehicleBuildOpts,
): ReferenceVehicleBuildResult {
  const { textures, gradientMap, mistUniforms, isSoftwareGl } = opts;
  const wheels: THREE.Object3D[] = [];
  const hinges: DoorHingeSpec[] = [];

  const matWhite = createAnimeToonMaterial({ color: 0xf1f5f9, gradientMap }, mistUniforms, {
    rimColor: 0xffffff,
    rimStrength: 0.45,
    inkStrength: 0.42,
  });
  const matPink = createAnimeToonMaterial({ color: 0xf472b6, gradientMap }, mistUniforms, {
    rimColor: 0xfbcfe8,
    rimStrength: 0.4,
    inkStrength: 0.4,
  });
  const matCyanShock = createAnimeToonMaterial({ color: 0x0ea5e9, gradientMap }, mistUniforms, {
    rimColor: 0xbae6fd,
    rimStrength: 0.5,
    inkStrength: 0.35,
  });
  const matCage = createAnimeToonMaterial({ color: 0x3b2f2f, gradientMap }, mistUniforms, {
    rimColor: 0x9ca3af,
    rimStrength: 0.25,
    inkStrength: 0.45,
  });
  const matRubber = createAnimeToonMaterial({ color: 0x1a1e24, gradientMap }, mistUniforms);
  const matGoldRim = createAnimeToonMaterial({ color: 0xd9b97b, gradientMap }, mistUniforms, {
    rimStrength: 0.4,
  });
  const matAmberLamp = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  const glassMat = createVehicleGlassMaterial(isSoftwareGl, 0xd8f3ff);

  // Lower tubular skid frame
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.34, 2.9), matCage);
  chassis.position.set(0, 0.46, -0.05);
  chassis.castShadow = true;
  body.add(chassis);

  // Pink & White lower side rocker skirts
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.36, 2.35), matPink);
  lowerBody.position.set(0, 0.68, -0.02);
  body.add(lowerBody);

  // Tapered white rally hood & nose cowl
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.34, 1.38), matWhite);
  hood.position.set(0, 0.84, 0.92);
  hood.rotation.x = 0.24;
  hood.castShadow = true;
  body.add(hood);

  // Mint-tinted 4-cell front nose light strip housing
  const noseLamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 0.16, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x99f6e4, emissive: 0x5eead4, emissiveIntensity: 1.35 }),
  );
  noseLamp.position.set(0, 0.68, 1.58);
  body.add(noseLamp);

  // Exposed Cockpit Shell (semi-open cabin floor + interior seat backs + clear panoramic glass)
  const cabFloor = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.12, 1.25), matCage);
  cabFloor.position.set(0, 0.58, -0.05);
  body.add(cabFloor);

  // Roll-cage A/B pillars + roof canopy shell
  for (const sx of [-0.56, 0.56]) {
    const aPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.95, 6), matCage);
    aPillar.position.set(sx, 1.25, 0.52);
    aPillar.rotation.x = 0.55;
    body.add(aPillar);

    const bPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.82, 6), matCage);
    bPillar.position.set(sx, 1.25, -0.58);
    bPillar.rotation.x = -0.3;
    body.add(bPillar);
  }

  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.12, 1.05), matWhite);
  roofCap.position.set(0, 1.62, -0.14);
  roofCap.castShadow = true;
  body.add(roofCap);

  // Optical clear windshield so seated Pilot & Copilot are clearly visible
  const windshield = makeGlassMesh(new THREE.PlaneGeometry(1.04, 0.72), glassMat);
  windshield.position.set(0, 1.28, 0.54);
  windshield.rotation.x = -0.56;
  body.add(windshield);

  // Rear engine deck + twin cyan horizontal coilover shock cylinders + "#1" rear wing
  const rearDeck = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.48, 0.92), matWhite);
  rearDeck.position.set(0, 1.05, -0.98);
  rearDeck.rotation.x = -0.22;
  body.add(rearDeck);

  for (const sx of [-0.66, 0.66]) {
    const shock = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.92, 8), matCyanShock);
    shock.rotation.x = Math.PI / 2 - 0.16;
    shock.position.set(sx, 0.76, -0.78);
    body.add(shock);

    const frontTower = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.58, 0.18), matWhite);
    frontTower.position.set(sx * 0.78, 1.02, 1.08);
    frontTower.rotation.z = sx > 0 ? 0.18 : -0.18;
    body.add(frontTower);

    const fShock = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.62, 8), matCyanShock);
    fShock.position.set(sx * 0.86, 0.84, 1.12);
    fShock.rotation.z = sx > 0 ? 0.35 : -0.35;
    body.add(fShock);
  }

  // Rear High Wing + Endplates
  const wingPlane = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 0.38), matWhite);
  wingPlane.position.set(0, 1.52, -1.48);
  wingPlane.rotation.x = 0.18;
  body.add(wingPlane);
  for (const sx of [-0.68, 0.68]) {
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.38, 0.44), matWhite);
    plate.position.set(sx, 1.48, -1.48);
    body.add(plate);
    const decal = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.14), matPink);
    decal.position.set(sx, 1.48, -1.52);
    body.add(decal);
  }

  // 4 Amber Roof Off-Road Light Pods
  for (let i = 0; i < 4; i++) {
    const lx = -0.39 + i * 0.26;
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 10), matCage);
    housing.rotation.x = Math.PI / 2;
    housing.position.set(lx, 1.76, 0.32);
    body.add(housing);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.04, 10), matAmberLamp);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(lx, 1.76, 0.38);
    body.add(lens);
  }

  // Animated Gull-Wing Cockpit Doors (Pivot near roofline, swing UP when E pressed)
  for (const side of [-1, 1]) {
    const doorPivot = new THREE.Group();
    doorPivot.position.set(side * 0.6, 1.56, -0.02);
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.68, 0.86), matCage);
    doorFrame.position.set(side * 0.03, -0.34, 0);
    doorPivot.add(doorFrame);
    const doorSkin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.82), matWhite);
    doorSkin.position.set(side * 0.04, -0.54, 0);
    doorPivot.add(doorSkin);
    const doorGlass = makeGlassMesh(new THREE.BoxGeometry(0.04, 0.36, 0.72), glassMat);
    doorGlass.position.set(side * 0.035, -0.22, 0);
    doorPivot.add(doorGlass);
    body.add(doorPivot);
    hinges.push({
      pivot: doorPivot,
      axis: 'z',
      closedAngle: 0,
      openAngle: side > 0 ? 1.15 : -1.15,
    });
  }

  // 4 Large Knobby Tires
  for (const [wx, wz, rad] of [
    [-0.92, 1.15, 0.44],
    [0.92, 1.15, 0.44],
    [-0.96, -1.12, 0.48],
    [0.96, -1.12, 0.48],
  ] as const) {
    const w = buildSpokedWheel(rad, 0.34, matRubber, matGoldRim);
    w.position.set(wx, rad, wz);
    body.add(w);
    wheels.push(w);
  }

  void textures;
  return {
    wheels,
    seatAnchors: [
      { role: 'driver', localPos: [-0.24, 0.76, 0.02], localYaw: 0, pose: 'driver' },
      { role: 'copilot', localPos: [0.24, 0.76, -0.04], localYaw: -0.08, pose: 'copilot' },
    ],
    doorController: createDoorHatchController(hinges),
    flagNodes: [],
    customAnimate: () => {
      // Static shock suspension visuals stay crisp; wheel spin handled by fleet loop
    },
    ledConfig: {
      frontZ: 1.62,
      rearZ: -1.46,
      ledY: 0.7,
      rearY: 1.1,
      widthX: 0.42,
      strobePos: [0, 1.88, 0.22],
      strobeColor: 0xfacc15,
      beamLength: 5.8,
      beamRadius: 1.1,
      strobePhase: 0.7,
    },
  };
}

/**
 * 2. Solaris Amber/White/Purple Cyber Interceptor (Small — Max 2 Crew: Pilot + Copilot)
 * Reference: Twin-sponson aerodynamic hull, purple center spine, clear forward-hinging canopy.
 */
export function buildSolarisInterceptorModel(
  body: THREE.Group,
  opts: ReferenceVehicleBuildOpts,
): ReferenceVehicleBuildResult {
  const { gradientMap, mistUniforms, isSoftwareGl } = opts;
  const wheels: THREE.Object3D[] = [];
  const hinges: DoorHingeSpec[] = [];

  const matAmber = createAnimeToonMaterial({ color: 0xf59e0b, gradientMap }, mistUniforms, {
    rimColor: 0xfef3c7,
    rimStrength: 0.45,
    inkStrength: 0.4,
  });
  const matWhite = createAnimeToonMaterial({ color: 0xf8fafc, gradientMap }, mistUniforms, {
    rimColor: 0xffffff,
    rimStrength: 0.4,
    inkStrength: 0.4,
  });
  const matPurple = createAnimeToonMaterial({ color: 0x9333ea, gradientMap }, mistUniforms, {
    rimColor: 0xe9d5ff,
    rimStrength: 0.45,
    inkStrength: 0.42,
  });
  const matGun = createAnimeToonMaterial({ color: 0x1e293b, gradientMap }, mistUniforms);
  const glassMat = createVehicleGlassMaterial(isSoftwareGl, 0x99f6e4);

  // Wide low-slung lower deck
  const underHull = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.42, 4.15), matGun);
  underHull.position.set(0, 0.42, 0);
  underHull.castShadow = true;
  body.add(underHull);

  // Twin side armored sponsons (Amber front + White deck plates)
  for (const sx of [-0.74, 0.74]) {
    const sponsonAmber = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.42, 2.05), matAmber);
    sponsonAmber.position.set(sx, 0.62, 1.05);
    sponsonAmber.castShadow = true;
    body.add(sponsonAmber);

    const sponsonWhite = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.46, 2.05), matWhite);
    sponsonWhite.position.set(sx, 0.68, -0.95);
    sponsonWhite.castShadow = true;
    body.add(sponsonWhite);

    const fenderCanard = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.75), matWhite);
    fenderCanard.position.set(sx * 1.15, 0.56, 1.85);
    fenderCanard.rotation.x = 0.22;
    body.add(fenderCanard);
  }

  // Central Purple Spine & Nose Bridge
  const noseCenter = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.36, 1.45), matAmber);
  noseCenter.position.set(0, 0.62, 1.38);
  body.add(noseCenter);

  const spineRear = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.56, 1.35), matPurple);
  spineRear.position.set(0, 0.92, -0.82);
  spineRear.castShadow = true;
  body.add(spineRear);

  // Exposed rear turbine thrusters
  const thrusterGlow = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.9,
  });
  for (const sx of [-0.42, 0.42]) {
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.45, 10), matGun);
    vent.rotation.x = Math.PI / 2;
    vent.position.set(sx, 0.68, -2.02);
    body.add(vent);
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.14, 10), thrusterGlow);
    core.rotation.y = Math.PI;
    core.position.set(sx, 0.68, -2.25);
    body.add(core);
  }

  // Recessed cockpit tub + Forward-hinged clear cyan glass canopy
  const cockpitWell = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.22, 1.65), matGun);
  cockpitWell.position.set(0, 0.62, 0.15);
  body.add(cockpitWell);

  const canopyPivot = new THREE.Group();
  canopyPivot.position.set(0, 0.88, 0.96);
  const canopyFrame = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.12, 1.46), matPurple);
  canopyFrame.position.set(0, 0.24, -0.72);
  canopyPivot.add(canopyFrame);
  const canopyGlass = makeGlassMesh(new THREE.BoxGeometry(0.82, 0.34, 1.38), glassMat);
  canopyGlass.position.set(0, 0.08, -0.7);
  canopyGlass.rotation.x = 0.08;
  canopyPivot.add(canopyGlass);
  body.add(canopyPivot);
  hinges.push({ pivot: canopyPivot, axis: 'x', closedAngle: 0, openAngle: -0.92 });

  // 4 Wide Low-Profile Armored Wheels
  for (const [wx, wz] of [
    [-1.08, 1.28],
    [1.08, 1.28],
    [-1.08, -1.25],
    [1.08, -1.25],
  ] as const) {
    const w = buildSpokedWheel(0.38, 0.36, matGun, matAmber);
    w.position.set(wx, 0.38, wz);
    body.add(w);
    wheels.push(w);
  }

  return {
    wheels,
    seatAnchors: [
      { role: 'driver', localPos: [0, 0.68, 0.42], localYaw: 0, pose: 'driver' },
      { role: 'copilot', localPos: [0, 0.72, -0.22], localYaw: 0, pose: 'copilot' },
    ],
    doorController: createDoorHatchController(hinges),
    flagNodes: [],
    customAnimate: () => {},
    ledConfig: {
      frontZ: 2.1,
      rearZ: -2.08,
      ledY: 0.62,
      rearY: 0.72,
      widthX: 0.72,
      strobePos: [0, 1.22, -0.82],
      strobeColor: 0xc084fc,
      beamLength: 6.4,
      beamRadius: 1.15,
      strobePhase: 1.4,
    },
  };
}

/**
 * 3. Expedition 4x4 Tactical Rig (Big Rig — Max 5 Crew: Driver + Copilot + 3 Watchers + Dynamic Flag)
 * Reference: Olive-slate armored van, amber deep-dish rims & stripe, roof rack, winch, glass cab & side ports.
 */
export function buildExpedition4x4Model(
  body: THREE.Group,
  opts: ReferenceVehicleBuildOpts,
): ReferenceVehicleBuildResult {
  const { textures, gradientMap, mistUniforms, isSoftwareGl } = opts;
  const wheels: THREE.Object3D[] = [];
  const hinges: DoorHingeSpec[] = [];
  const flagNodes: ClothFlagNode[] = [];

  const matOlive = createAnimeToonMaterial({ color: 0x5c6b64, gradientMap }, mistUniforms, {
    rimColor: 0xcbd5e1,
    rimStrength: 0.32,
    inkStrength: 0.44,
  });
  const matAmber = createAnimeToonMaterial({ color: 0xf59e0b, gradientMap }, mistUniforms, {
    rimColor: 0xfef08a,
    rimStrength: 0.4,
    inkStrength: 0.38,
  });
  const matDark = createAnimeToonMaterial({ color: 0x161b22, gradientMap }, mistUniforms);
  const glassMat = createVehicleGlassMaterial(isSoftwareGl, 0xdcf4ff, isSoftwareGl ? 0.28 : 0.36);

  // Heavy lifted chassis frame
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.46, 4.45), matDark);
  frame.position.set(0, 0.74, 0);
  frame.castShadow = true;
  body.add(frame);

  // Lower olive body tub (open upper frame around glazed cabin so crew stand visible inside)
  const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.84, 4.55), matOlive);
  lowerHull.position.set(0, 1.24, 0);
  lowerHull.castShadow = true;
  body.add(lowerHull);

  // Safety Amber tactical flank stripes
  for (const sx of [-1.09, 1.09]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.62, 0.65), matAmber);
    stripe.position.set(sx, 1.62, -1.25);
    body.add(stripe);
  }

  // Roof cap + 4 corner structural pillars leaving huge panoramic side/front glass bays!
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.16, 4.18), matOlive);
  roof.position.set(0, 2.52, -0.08);
  roof.castShadow = true;
  body.add(roof);

  for (const px of [-0.94, 0.94]) {
    for (const pz of [-2.02, -0.55, 0.65, 1.88]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.88, 0.14), matOlive);
      pillar.position.set(px, 2.08, pz);
      body.add(pillar);
    }
  }

  // Panoramic clear optical glass windshield, rear window & side observation windows
  const frontGlass = makeGlassMesh(new THREE.BoxGeometry(1.78, 0.74, 0.06), glassMat);
  frontGlass.position.set(0, 2.08, 1.98);
  frontGlass.rotation.x = -0.18;
  body.add(frontGlass);

  const rearGlass = makeGlassMesh(new THREE.BoxGeometry(1.66, 0.66, 0.06), glassMat);
  rearGlass.position.set(0, 2.08, -2.08);
  body.add(rearGlass);

  for (const sx of [-0.98, 0.98]) {
    const rearSideGlass = makeGlassMesh(new THREE.BoxGeometry(0.05, 0.68, 1.42), glassMat);
    rearSideGlass.position.set(sx, 2.08, -1.3);
    body.add(rearSideGlass);
  }

  // Animated Left & Right Cab Doors (with clear glass window!)
  for (const side of [-1, 1]) {
    const doorPivot = new THREE.Group();
    doorPivot.position.set(side * 1.0, 1.68, 1.56);
    const doorLower = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.56, 0.95), matOlive);
    doorLower.position.set(0, -0.14, -0.48);
    doorPivot.add(doorLower);
    const doorPane = makeGlassMesh(new THREE.BoxGeometry(0.05, 0.58, 0.82), glassMat);
    doorPane.position.set(0, 0.42, -0.48);
    doorPivot.add(doorPane);
    body.add(doorPivot);
    hinges.push({
      pivot: doorPivot,
      axis: 'y',
      closedAngle: 0,
      openAngle: side > 0 ? -1.08 : 1.08,
    });
  }

  // Animated Roof Observation Hatch (opens for upper Watchers)
  const hatchPivot = new THREE.Group();
  hatchPivot.position.set(0, 2.6, -0.65);
  const hatchLid = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.08, 0.95), matOlive);
  hatchLid.position.set(0, 0.04, -0.45);
  hatchPivot.add(hatchLid);
  body.add(hatchPivot);
  hinges.push({ pivot: hatchPivot, axis: 'x', closedAngle: 0, openAngle: -1.18 });

  // Roof Expedition Steel Rack + Floodlight + Rear Spare Tire + Front Winch
  const rack = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.14, 2.85), matDark);
  rack.position.set(0, 2.68, -0.58);
  body.add(rack);

  const roofLamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.22, 0.24),
    new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 1.4 }),
  );
  roofLamp.position.set(0, 2.82, 0.82);
  body.add(roofLamp);

  const spare = buildSpokedWheel(0.56, 0.34, matDark, matAmber);
  spare.rotation.y = Math.PI / 2;
  spare.position.set(0, 1.54, -2.42);
  body.add(spare);

  const winch = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.54, 10), matAmber);
  winch.rotation.z = Math.PI / 2;
  winch.position.set(0, 0.96, 2.38);
  body.add(winch);

  // Dynamic Cloth Faction Flag on rear roof corner mast
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.45, 6), matDark);
  mast.position.set(-0.82, 3.35, -1.85);
  body.add(mast);
  const flagNode = createClothFlagMesh(
    1.28,
    0.76,
    10,
    5,
    textures.flagEnsignMap,
    gradientMap,
    mistUniforms,
    0.45,
    1.15,
    false,
  );
  flagNode.mesh.position.set(-0.82, 3.72, -1.85);
  body.add(flagNode.mesh);
  flagNodes.push(flagNode);

  // 4 Massive Deep-Dish Amber Off-Road Wheels
  for (const [wx, wz] of [
    [-1.08, 1.45],
    [1.08, 1.45],
    [-1.08, -1.42],
    [1.08, -1.42],
  ] as const) {
    const w = buildSpokedWheel(0.62, 0.44, matDark, matAmber);
    w.position.set(wx, 0.62, wz);
    body.add(w);
    wheels.push(w);
  }

  return {
    wheels,
    seatAnchors: [
      { role: 'driver', localPos: [-0.46, 1.72, 1.18], localYaw: 0, pose: 'driver' },
      { role: 'copilot', localPos: [0.46, 1.72, 1.18], localYaw: 0, pose: 'copilot' },
      { role: 'watcher', localPos: [-0.54, 1.74, -0.78], localYaw: -0.45, pose: 'watcher' },
      { role: 'watcher', localPos: [0.54, 1.74, -0.78], localYaw: 0.45, pose: 'watcher' },
      { role: 'watcher', localPos: [0, 2.28, -1.15], localYaw: Math.PI, pose: 'watcher' },
    ],
    doorController: createDoorHatchController(hinges),
    flagNodes,
    customAnimate: () => {},
    ledConfig: {
      frontZ: 2.32,
      rearZ: -2.3,
      ledY: 1.24,
      rearY: 1.22,
      widthX: 0.78,
      strobePos: [0, 2.96, 0.82],
      strobeColor: 0xf59e0b,
      beamLength: 7.4,
      beamRadius: 1.45,
      strobePhase: 2.1,
    },
  };
}

/**
 * 4. Valkyrie Lilac & White Cyber Superbike (Small — Max 2 Crew: Pilot + Tandem Copilot)
 * Reference: Long-wheelbase lilac front cowling, pearl-white rear exhaust pods, bronze core, tilting fairing.
 */
export function buildValkyrieSuperbikeModel(
  body: THREE.Group,
  opts: ReferenceVehicleBuildOpts,
): ReferenceVehicleBuildResult {
  const { gradientMap, mistUniforms, isSoftwareGl } = opts;
  const wheels: THREE.Object3D[] = [];
  const hinges: DoorHingeSpec[] = [];

  const matLilac = createAnimeToonMaterial({ color: 0xa78bfa, gradientMap }, mistUniforms, {
    rimColor: 0xede9fe,
    rimStrength: 0.48,
    inkStrength: 0.4,
  });
  const matPearl = createAnimeToonMaterial({ color: 0xf1f5f9, gradientMap }, mistUniforms, {
    rimColor: 0xffffff,
    rimStrength: 0.42,
    inkStrength: 0.38,
  });
  const matBronze = createAnimeToonMaterial({ color: 0xb45309, gradientMap }, mistUniforms, {
    rimColor: 0xfde68a,
    rimStrength: 0.38,
    inkStrength: 0.42,
  });
  const matDark = createAnimeToonMaterial({ color: 0x18181b, gradientMap }, mistUniforms);
  const glassMat = createVehicleGlassMaterial(isSoftwareGl, 0xc4b5fd);

  // Exposed mechanical bronze/steel center frame
  const coreBlock = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 1.55), matBronze);
  coreBlock.position.set(0, 0.62, 0);
  coreBlock.castShadow = true;
  body.add(coreBlock);

  // Twin Pearl White rear cowling & under-tail exhaust pods
  for (const sx of [-0.26, 0.26]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 1.15), matPearl);
    pod.position.set(sx, 0.64, -0.68);
    pod.rotation.x = -0.14;
    body.add(pod);
  }

  // Lilac tail cowl & sculpted amber/black tandem saddle
  const tailCowl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.24, 0.85), matLilac);
  tailCowl.position.set(0, 0.96, -0.78);
  body.add(tailCowl);

  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.95), matBronze);
  saddle.position.set(0, 0.86, -0.08);
  body.add(saddle);

  // Articulated Front Lilac Nose Fairing & Split Windscreen (lifts open on [E])
  const nosePivot = new THREE.Group();
  nosePivot.position.set(0, 0.82, 0.46);
  const noseCowling = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.38, 1.28), matLilac);
  noseCowling.position.set(0, -0.02, 0.64);
  noseCowling.rotation.x = 0.22;
  nosePivot.add(noseCowling);
  const visorGlass = makeGlassMesh(new THREE.BoxGeometry(0.46, 0.28, 0.68), glassMat);
  visorGlass.position.set(0, 0.22, 0.32);
  visorGlass.rotation.x = -0.45;
  nosePivot.add(visorGlass);
  body.add(nosePivot);
  hinges.push({ pivot: nosePivot, axis: 'x', closedAngle: 0, openAngle: -0.62 });

  // Fat Front & Rear Cyber Wheels
  const frontW = buildSpokedWheel(0.36, 0.24, matDark, matPearl);
  frontW.position.set(0, 0.36, 1.15);
  body.add(frontW);
  wheels.push(frontW);

  const rearW = buildSpokedWheel(0.44, 0.42, matDark, matBronze);
  rearW.position.set(0, 0.44, -1.08);
  body.add(rearW);
  wheels.push(rearW);

  return {
    wheels,
    seatAnchors: [
      { role: 'driver', localPos: [0, 0.82, 0.12], localYaw: 0, pose: 'driver' },
      { role: 'copilot', localPos: [0, 0.88, -0.44], localYaw: 0, pose: 'copilot' },
    ],
    doorController: createDoorHatchController(hinges),
    flagNodes: [],
    customAnimate: () => {},
    ledConfig: {
      frontZ: 1.65,
      rearZ: -1.48,
      ledY: 0.78,
      rearY: 0.94,
      widthX: 0.16,
      strobePos: [0, 1.12, -0.78],
      strobeColor: 0xa78bfa,
      beamLength: 5.2,
      beamRadius: 0.85,
      strobePhase: 2.9,
    },
  };
}

/**
 * 5. Aegis 6x6 White & Red-Orange Heavy Battle Tank (Big Tank — Max 5 Crew + Dynamic Flag)
 * Reference: 6 bright red roadwheels inside dark track sponsons, glacier-white/crimson hull, rotating turret, hatch, smoke stack.
 */
export function buildAegis6x6TankModel(
  body: THREE.Group,
  opts: ReferenceVehicleBuildOpts,
): ReferenceVehicleBuildResult {
  const { textures, gradientMap, mistUniforms, isSoftwareGl } = opts;
  const wheels: THREE.Object3D[] = [];
  const hinges: DoorHingeSpec[] = [];
  const flagNodes: ClothFlagNode[] = [];

  const matWhite = createAnimeToonMaterial({ color: 0xf1f5f9, gradientMap }, mistUniforms, {
    rimColor: 0xffffff,
    rimStrength: 0.4,
    inkStrength: 0.44,
  });
  const matCrimson = createAnimeToonMaterial({ color: 0xea3c2f, gradientMap }, mistUniforms, {
    rimColor: 0xfca5a5,
    rimStrength: 0.35,
    inkStrength: 0.42,
  });
  const matSlate = createAnimeToonMaterial({ color: 0x334155, gradientMap }, mistUniforms);
  const matAmber = createAnimeToonMaterial({ color: 0xf59e0b, gradientMap }, mistUniforms);
  const glassMat = createVehicleGlassMaterial(isSoftwareGl, 0xbaf2ff, isSoftwareGl ? 0.32 : 0.4);

  // Tracked side sponsons with 3 oversized crimson-orange roadwheels per side (6 total)
  for (const sx of [-1.24, 1.24]) {
    const sponson = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.92, 4.65), matSlate);
    sponson.position.set(sx, 0.62, 0);
    sponson.castShadow = true;
    body.add(sponson);

    for (const wz of [-1.42, 0.0, 1.42]) {
      const rw = buildSpokedWheel(0.56, 0.46, matSlate, matCrimson);
      rw.position.set(sx * 1.06, 0.56, wz);
      body.add(rw);
      wheels.push(rw);
    }
  }

  // Main White & Red-Orange Sloped Hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.94, 4.15), matWhite);
  hull.position.set(0, 1.12, 0);
  hull.castShadow = true;
  body.add(hull);

  const glacis = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.42, 1.15), matCrimson);
  glacis.position.set(0, 1.25, 1.65);
  glacis.rotation.x = 0.38;
  body.add(glacis);

  // Driver Panoramic Optical Glass Visor Slit on Front Glacis
  const driverGlass = makeGlassMesh(new THREE.BoxGeometry(1.18, 0.34, 0.14), glassMat);
  driverGlass.position.set(0, 1.56, 1.32);
  driverGlass.rotation.x = -0.35;
  body.add(driverGlass);

  // Tow hook & engine exhaust smoke stack
  const towHook = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.44, 8), matAmber);
  towHook.rotation.x = Math.PI / 2;
  towHook.position.set(0.35, 0.72, 2.25);
  body.add(towHook);

  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.85, 8), matSlate);
  stack.position.set(-0.76, 1.85, -1.65);
  body.add(stack);

  // Rotating Main Turret + Amber-Collared Cannon + Opening Commander Hatch + Flag
  const turretPivot = new THREE.Group();
  turretPivot.position.set(0, 1.65, -0.15);
  body.add(turretPivot);

  const turretHull = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.72, 2.25), matWhite);
  turretHull.position.y = 0.36;
  turretHull.castShadow = true;
  turretPivot.add(turretHull);

  const turretStripe = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.18, 1.1), matCrimson);
  turretStripe.position.set(0, 0.56, 0.42);
  turretPivot.add(turretStripe);

  // Optical Gunner Viewport Glass
  const gunnerGlass = makeGlassMesh(new THREE.BoxGeometry(0.68, 0.28, 0.12), glassMat);
  gunnerGlass.position.set(-0.42, 0.5, 1.12);
  turretPivot.add(gunnerGlass);

  // Heavy Main Cannon with Amber Ribbed Collar & Muzzle Brake
  const mantlet = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.36, 0.45), matWhite);
  mantlet.position.set(0.14, 0.36, 1.28);
  turretPivot.add(mantlet);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.65, 10), matAmber);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0.14, 0.36, 1.78);
  turretPivot.add(collar);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 2.15, 10), matSlate);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0.14, 0.36, 2.55);
  turretPivot.add(barrel);

  // Overhead Cupola + Animated Swing-Open Commander Hatch
  const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.24, 10), matSlate);
  cupola.position.set(0.26, 0.82, -0.25);
  turretPivot.add(cupola);

  const hatchPivot = new THREE.Group();
  hatchPivot.position.set(0.26, 0.96, -0.58);
  const hatchLid = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.08, 10), matCrimson);
  hatchLid.position.set(0, 0.04, 0.34);
  hatchPivot.add(hatchLid);
  turretPivot.add(hatchPivot);
  hinges.push({ pivot: hatchPivot, axis: 'x', closedAngle: 0, openAngle: -1.42 });

  // Dynamic Cloth Battle Flag on Turret Rear Mast
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.45, 6), matSlate);
  mast.position.set(-0.68, 1.4, -1.02);
  turretPivot.add(mast);
  const flagNode = createClothFlagMesh(
    1.32,
    0.78,
    10,
    5,
    textures.flagEnsignMap,
    gradientMap,
    mistUniforms,
    0.9,
    1.25,
    false,
  );
  flagNode.mesh.position.set(-0.68, 1.78, -1.02);
  turretPivot.add(flagNode.mesh);
  flagNodes.push(flagNode);

  return {
    wheels,
    seatAnchors: [
      { role: 'driver', localPos: [0, 1.32, 1.05], localYaw: 0, pose: 'driver' },
      { role: 'copilot', localPos: [-0.36, 1.92, 0.55], localYaw: 0, pose: 'copilot' },
      { role: 'watcher', localPos: [0.26, 2.28, -0.22], localYaw: 0.15, pose: 'watcher' },
      { role: 'watcher', localPos: [-0.72, 1.62, -1.18], localYaw: -0.55, pose: 'watcher' },
      { role: 'watcher', localPos: [0.72, 1.62, -1.18], localYaw: 0.55, pose: 'watcher' },
    ],
    doorController: createDoorHatchController(hinges),
    flagNodes,
    customAnimate: (elapsed) => {
      turretPivot.rotation.y = Math.sin(elapsed * 0.42) * 0.45;
    },
    ledConfig: {
      frontZ: 2.15,
      rearZ: -2.1,
      ledY: 1.06,
      rearY: 1.06,
      widthX: 0.72,
      strobePos: [0.26, 2.74, -0.4],
      strobeColor: 0xef4444,
      beamLength: 7.5,
      beamRadius: 1.4,
      strobePhase: 3.4,
    },
  };
}
