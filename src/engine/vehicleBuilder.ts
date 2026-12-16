import * as THREE from 'three';
import {
  computeVehicleTerrainPose,
  getBridgeAt,
  getVehicleLedIntensities,
  isInWater,
  WORLD_PLAY_HALF_EXTENT,
  type TimeOfDayKind,
} from './simulation';
import {
  createAnimeToonMaterial,
  type MistUniforms,
} from './toonMaterials';
import type { ProceduralTexturePack } from './textures';
import {
  MAX_BIG_VEHICLE_SEATS,
  MAX_SMALL_VEHICLE_SEATS,
  type TransportSeatAnchor,
  type UnitCommandMode,
} from './rtsSelection';
import { attachTransportSeats, type TransportSeatController } from './vehicleSeats';
import { createClothFlagMesh, updateClothFlagNodes, type ClothFlagNode } from './shipBuilder';
import {
  buildAegis6x6TankModel,
  buildExpedition4x4Model,
  buildFrogBuggyModel,
  buildSolarisInterceptorModel,
  buildValkyrieSuperbikeModel,
  createDoorHatchController,
  createVehicleGlassMaterial,
  type DoorHatchController,
  type DoorHingeSpec,
} from './referenceVehicles';

export interface VehicleLedRig {
  frontMat: THREE.MeshStandardMaterial;
  rearMat: THREE.MeshStandardMaterial;
  strobeMat: THREE.MeshStandardMaterial;
  beamMat: THREE.MeshBasicMaterial;
  spotLight?: THREE.SpotLight;
  spotTarget?: THREE.Object3D;
  strobePhase: number;
}

export interface AnimatedVehicle {
  id: string;
  label: string;
  subType: string;
  category: 'construction' | 'combat';
  seatCapacity: 2 | 5;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  burning: boolean;
  burnFlashTimer: number;
  root: THREE.Group;
  bodyTilt: THREE.Group;
  burnFlameGroup: THREE.Group;
  selectionRing: THREE.Mesh;
  selectionRadius: number;
  selected: boolean;
  commandMode: UnitCommandMode;
  manualOrder: { x: number; z: number } | null;
  x: number;
  z: number;
  facing: number;
  spawnX: number;
  spawnZ: number;
  spawnFacing: number;
  halfWheelBase: number;
  halfTrack: number;
  waypoints?: Array<[number, number]>;
  waypointIdx: number;
  speed: number;
  wheels: THREE.Object3D[];
  wheelRadius: number;
  leds: VehicleLedRig;
  seatController: TransportSeatController;
  doorController: DoorHatchController;
  flagNodes: ClothFlagNode[];
  triggerDoorsOpen: () => void;
  applyDamage: (amount: number) => { destroyedNow: boolean; ejectedIds: string[] };
  restoreState: (state: {
    x: number;
    z: number;
    facing: number;
    hp: number;
    destroyed: boolean;
  }) => void;
  customAnimate: (elapsed: number, dt: number, movingSpeed: number) => void;
}

export interface VehicleFleetHandle {
  group: THREE.Group;
  vehicles: AnimatedVehicle[];
  setVehicleSelected: (id: string, selected: boolean) => void;
  issueVehicleMoveOrder: (id: string, targetX: number, targetZ: number) => void;
  setVehicleHold: (id: string) => void;
  resumeVehiclePatrol: (id: string) => void;
  resetAllVehicles: () => void;
  update: (
    dt: number,
    elapsed: number,
    timeOfDay: TimeOfDayKind,
    windSpeedMps?: number,
    gustPulse?: number,
  ) => void;
  dispose: () => void;
}

const VEHICLE_METADATA: Record<string, { label: string; subType: string; maxHp: number; seats: 2 | 5 }> = {
  'excavator-pc602': { label: 'Excavator PC-602', subType: 'Tracked Excavator', maxHp: 420, seats: 5 },
  'autocrane-1702': { label: 'Autocrane 1702', subType: 'Mobile Crane (Flagged)', maxHp: 520, seats: 5 },
  'backhoe-hulna': { label: 'Backhoe Hulna', subType: 'Loader Backhoe', maxHp: 380, seats: 5 },
  'dump-truck-606': { label: 'Dump Truck 606', subType: 'Hauler Truck (Flagged)', maxHp: 460, seats: 5 },
  'wheel-loader-505': { label: 'Wheel Loader 505', subType: 'Front Loader', maxHp: 410, seats: 5 },
  'road-roller-rr604': { label: 'Road Roller RR604', subType: 'Compactor Roller', maxHp: 400, seats: 5 },
  'forklift-53': { label: 'Forklift #53', subType: 'Supply Forklift (2-Seat)', maxHp: 220, seats: 2 },
  'ravager-8x8': { label: 'Ravager 8x8', subType: 'Armored Siege Rig (Flagged)', maxHp: 640, seats: 5 },
  'nomad-418-buggy': { label: 'Nomad #418', subType: 'Assault Buggy (2-Seat)', maxHp: 280, seats: 2 },
  'ironclad-behemoth': { label: 'Ironclad Behemoth', subType: 'Heavy War Rig (Flagged)', maxHp: 720, seats: 5 },
  'sentinel-guntank-apc': { label: 'Sentinel Guntank', subType: 'Combat APC (Flagged)', maxHp: 580, seats: 5 },
  'frog-buggy': { label: 'The FROG #1', subType: 'Dune Interceptor (2-Seat)', maxHp: 260, seats: 2 },
  'solaris-interceptor': { label: 'Solaris Interceptor', subType: 'Cyber Coupe (2-Seat)', maxHp: 290, seats: 2 },
  'expedition-4x4-rig': { label: 'Expedition 4x4 Rig', subType: 'Heavy Tactical Van (Flagged)', maxHp: 560, seats: 5 },
  'valkyrie-superbike': { label: 'Valkyrie Superbike', subType: 'Cyber Moto (2-Seat)', maxHp: 210, seats: 2 },
  'aegis-6x6-tank': { label: 'Aegis 6x6 Heavy Tank', subType: 'Articulated MBT (Flagged)', maxHp: 780, seats: 5 },
};

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function createHazardStripeTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#e5a319';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#181a1f';
  for (let i = -128; i < 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 16, 0);
    ctx.lineTo(i - 112 + 16, 128);
    ctx.lineTo(i - 112, 128);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createStencilPlateTexture(
  bgHex: string,
  text: string,
  textHex = '#ffffff',
  borderHex = '#11161d',
  circleBadge = false,
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 244, 116);

  if (circleBadge) {
    ctx.fillStyle = '#e8dfd1';
    ctx.beginPath();
    ctx.arc(128, 64, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c94326';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = '#2c2927';
  } else {
    ctx.fillStyle = textHex;
  }

  ctx.font = 'bold 54px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 66);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFactionCrestTexture(kind: 'crimson-eye' | 'gold-rune'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#14171d';
  ctx.fillRect(0, 0, 256, 256);

  if (kind === 'crimson-eye') {
    // Crimson-eye spiked compass crest inspired by uploaded crest PNG
    ctx.strokeStyle = '#d8dee8';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(128, 128, 96, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#8b141c';
    ctx.beginPath();
    ctx.arc(128, 128, 62, 0, Math.PI * 2);
    ctx.fill();

    // 4 compass spikes
    ctx.fillStyle = '#e3d5b2';
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(128, 128);
      ctx.rotate((i * Math.PI) / 2);
      ctx.beginPath();
      ctx.moveTo(0, -118);
      ctx.lineTo(14, -52);
      ctx.lineTo(-14, -52);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Center eye glyph
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(128, 128, 36, 18, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath();
    ctx.arc(128, 128, 11, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Gold geometric hexagon eye rune
    ctx.strokeStyle = '#c8a962';
    ctx.lineWidth = 8;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const px = 128 + Math.cos(a) * 86;
      const py = 128 + Math.sin(a) * 86;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(46, 82);
    ctx.lineTo(210, 174);
    ctx.moveTo(210, 82);
    ctx.lineTo(46, 174);
    ctx.stroke();

    ctx.fillStyle = '#c8a962';
    ctx.beginPath();
    ctx.arc(128, 72, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Helper to create realistic White Front LED headlights + volumetric light cones,
 * Red Rear LED taillights, and pulsing strobe beacon attached to a vehicle's bodyTilt group.
 */
function attachVehicleLedSystem(
  body: THREE.Group,
  opts: {
    frontZ: number;
    rearZ: number;
    ledY: number;
    rearY?: number;
    widthX: number;
    strobePos: [number, number, number];
    strobeColor?: number;
    beamLength?: number;
    beamRadius?: number;
    withSpotLight?: boolean;
    strobePhase?: number;
  },
): VehicleLedRig {
  const frontMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xeef8ff,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  const rearMat = new THREE.MeshStandardMaterial({
    color: 0xff3b46,
    emissive: 0xff1624,
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });
  const strobeCol = opts.strobeColor ?? 0xff9d1c;
  const strobeMat = new THREE.MeshStandardMaterial({
    color: strobeCol,
    emissive: strobeCol,
    emissiveIntensity: 1.2,
    roughness: 0.2,
  });
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xe4f5ff,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const beamLen = opts.beamLength ?? 5.4;
  const beamRad = opts.beamRadius ?? 1.05;
  const coneGeo = new THREE.CylinderGeometry(0.11, beamRad, beamLen, 12, 1, true);
  coneGeo.translate(0, -beamLen * 0.5, 0);
  coneGeo.rotateX(-Math.PI / 2); // Extends along +Z

  const lensGeo = new THREE.BoxGeometry(0.24, 0.13, 0.08);
  const tailGeo = new THREE.BoxGeometry(0.28, 0.12, 0.07);

  for (const side of [-1, 1]) {
    // White Front LED Lens
    const headLens = new THREE.Mesh(lensGeo, frontMat);
    headLens.position.set(side * opts.widthX, opts.ledY, opts.frontZ);
    body.add(headLens);

    // Volumetric White Headlight Cone pointing +Z slightly down toward snow
    const cone = new THREE.Mesh(coneGeo, beamMat);
    cone.position.set(side * opts.widthX, opts.ledY, opts.frontZ + 0.04);
    cone.rotation.x = 0.14;
    cone.renderOrder = 7;
    body.add(cone);

    // Red Rear LED Taillight Strip
    const tail = new THREE.Mesh(tailGeo, rearMat);
    tail.position.set(side * opts.widthX, opts.rearY ?? opts.ledY, opts.rearZ);
    body.add(tail);
  }

  // Center front grille LED bar strip
  const barLed = new THREE.Mesh(
    new THREE.BoxGeometry(opts.widthX * 0.9, 0.065, 0.06),
    frontMat,
  );
  barLed.position.set(0, opts.ledY + 0.12, opts.frontZ);
  body.add(barLed);

  // Pulsing roof strobe dome
  const strobe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.15, 8), strobeMat);
  strobe.position.set(...opts.strobePos);
  body.add(strobe);

  let spotLight: THREE.SpotLight | undefined;
  let spotTarget: THREE.Object3D | undefined;
  if (opts.withSpotLight) {
    spotLight = new THREE.SpotLight(0xeef7ff, 12.0, 26, Math.PI / 5.2, 0.52, 1.45);
    spotLight.position.set(0, opts.ledY + 0.25, opts.frontZ + 0.1);
    spotTarget = new THREE.Object3D();
    spotTarget.position.set(0, 0.1, opts.frontZ + 12.0);
    body.add(spotLight, spotTarget);
    spotLight.target = spotTarget;
  }

  return {
    frontMat,
    rearMat,
    strobeMat,
    beamMat,
    spotLight,
    spotTarget,
    strobePhase: opts.strobePhase ?? 0,
  };
}

function addContactShadow(
  root: THREE.Group,
  shadowTex: THREE.Texture,
  rx: number,
  rz: number,
): void {
  const geo = new THREE.CircleGeometry(1.0, 18);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.set(rx, 1, rz);
  mesh.position.y = 0.03;
  root.add(mesh);
}

/**
 * Shared modular wheel mesh (rubber tire + metal rim + optional radial road spikes).
 */
function buildWheelMesh(
  radius: number,
  width: number,
  rubberMat: THREE.Material,
  rimMat: THREE.Material,
  spiked = false,
  spikeMat?: THREE.Material,
): THREE.Group {
  const wGroup = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), rubberMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  tire.receiveShadow = true;
  wGroup.add(tire);

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.03, 12),
    rimMat,
  );
  rim.rotation.z = Math.PI / 2;
  wGroup.add(rim);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width + 0.08, 8),
    rubberMat,
  );
  hub.rotation.z = Math.PI / 2;
  wGroup.add(hub);

  if (spiked && spikeMat) {
    const spikeGeo = new THREE.ConeGeometry(radius * 0.14, radius * 0.45, 5);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      for (const side of [-1, 1]) {
        const sp = new THREE.Mesh(spikeGeo, spikeMat);
        sp.position.set(side * (width * 0.52), Math.cos(a) * radius * 0.72, Math.sin(a) * radius * 0.72);
        sp.rotation.z = -side * 0.65;
        sp.rotation.x = a;
        wGroup.add(sp);
      }
    }
  }

  return wGroup;
}

/**
 * Modular Twin-Barrel Heavy Autocannon Turret (inspired by uploaded cutout part_02).
 */
function buildTwinAutocannonTurret(
  steelMat: THREE.Material,
  rustMat: THREE.Material,
): THREE.Group {
  const turret = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.2, 12), steelMat);
  base.position.y = 0.1;
  turret.add(base);

  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.44, 0.92), rustMat);
  housing.position.set(0, 0.36, -0.08);
  housing.castShadow = true;
  turret.add(housing);

  for (const bx of [-0.14, 0.14]) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 1.35, 10), steelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(bx, 0.38, 0.75);
    barrel.castShadow = true;
    turret.add(barrel);

    const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.24, 8), rustMat);
    brake.rotation.x = Math.PI / 2;
    brake.position.set(bx, 0.38, 1.42);
    turret.add(brake);
  }
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.16, 0.12), steelMat);
  collar.position.set(0, 0.38, 1.12);
  turret.add(collar);
  return turret;
}

/**
 * Modular 6-Barrel Rotary Minigun with curved brass ammo belt & shroud (part_06).
 */
function buildRotaryMinigun(
  steelMat: THREE.Material,
  brassMat: THREE.Material,
): { group: THREE.Group; cluster: THREE.Group } {
  const group = new THREE.Group();
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.65), steelMat);
  receiver.position.set(0, 0.16, -0.1);
  group.add(receiver);

  const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.32), steelMat);
  ammoBox.position.set(0.24, 0.02, 0.02);
  group.add(ammoBox);

  const ammoBelt = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.12), brassMat);
  ammoBelt.position.set(0.22, 0.16, 0.02);
  ammoBelt.rotation.z = 0.4;
  group.add(ammoBelt);

  const cluster = new THREE.Group();
  cluster.position.set(0, 0.16, 0.22);
  const bGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.85, 6);
  bGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const barrel = new THREE.Mesh(bGeo, steelMat);
    barrel.position.set(Math.cos(a) * 0.065, Math.sin(a) * 0.065, 0.42);
    cluster.add(barrel);
  }
  const muzzleClamp = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.14, 10), steelMat);
  muzzleClamp.rotation.x = Math.PI / 2;
  muzzleClamp.position.z = 0.78;
  cluster.add(muzzleClamp);
  group.add(cluster);

  return { group, cluster };
}

/**
 * Modular Long Rifled "Gun Tank" Barrel with stepped recoil jacket & slotted muzzle brake (part_04).
 */
function buildGunTankCannon(
  tealSteelMat: THREE.Material,
  darkSteelMat: THREE.Material,
): THREE.Group {
  const cannon = new THREE.Group();
  const breech = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.88), tealSteelMat);
  breech.position.set(0, 0.15, -0.1);
  cannon.add(breech);

  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.75, 10), darkSteelMat);
  sleeve.rotation.x = Math.PI / 2;
  sleeve.position.set(0, 0.15, 0.65);
  cannon.add(sleeve);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.12, 1.55, 10), tealSteelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.15, 1.65);
  barrel.castShadow = true;
  cannon.add(barrel);

  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.34, 10), darkSteelMat);
  muzzle.rotation.x = Math.PI / 2;
  muzzle.position.set(0, 0.15, 2.45);
  cannon.add(muzzle);

  return cannon;
}

export function buildVehicleFleet(
  textures: ProceduralTexturePack,
  gradientMap: THREE.DataTexture,
  mistUniforms: MistUniforms,
  isSoftwareGl: boolean,
): VehicleFleetHandle {
  const group = new THREE.Group();
  const localTextures: THREE.Texture[] = [];

  const trackTex = (t: THREE.CanvasTexture) => {
    localTextures.push(t);
    return t;
  };

  const hazardTex = trackTex(createHazardStripeTexture());
  const texPC602 = trackTex(createStencilPlateTexture('#e68a14', 'PC 602', '#ffffff'));
  const tex606 = trackTex(createStencilPlateTexture('#e68a14', '606', '#11161d'));
  const tex505 = trackTex(createStencilPlateTexture('#e68a14', '505', '#11161d'));
  const texRR604 = trackTex(createStencilPlateTexture('#e68a14', 'RR604', '#11161d'));
  const tex53 = trackTex(createStencilPlateTexture('#1b2028', '53', '#f5b82e'));
  const tex418 = trackTex(createStencilPlateTexture('#ded5c4', '418', '#222222', '#c94326', true));
  const texCrestEye = trackTex(createFactionCrestTexture('crimson-eye'));
  const texCrestRune = trackTex(createFactionCrestTexture('gold-rune'));

  // Shared anime-toon vehicle materials
  const matIndustrialAmber = createAnimeToonMaterial(
    { color: 0xeb9218, gradientMap },
    mistUniforms,
    { rimColor: 0xffdf9e, rimStrength: 0.34, inkStrength: 0.45 },
  );
  const matHulnaTan = createAnimeToonMaterial(
    { color: 0xc89238, gradientMap },
    mistUniforms,
    { rimColor: 0xffe0aa, rimStrength: 0.3, inkStrength: 0.45 },
  );
  const matRubber = createAnimeToonMaterial(
    { color: 0x1e2228, gradientMap },
    mistUniforms,
    { rimColor: 0x6b7c93, rimStrength: 0.25, inkStrength: 0.45 },
  );
  const matGunmetal = createAnimeToonMaterial(
    { color: 0x414a56, gradientMap },
    mistUniforms,
    { rimColor: 0xd9ebff, rimStrength: 0.48, inkStrength: 0.46 },
  );
  const matGlass = createVehicleGlassMaterial(isSoftwareGl, 0xc9eeff);
  const matHazard = createAnimeToonMaterial(
    { map: hazardTex, gradientMap },
    mistUniforms,
    { rimStrength: 0.22, inkStrength: 0.42 },
  );
  const matCrimsonArmor = createAnimeToonMaterial(
    { color: 0x9c282b, gradientMap },
    mistUniforms,
    { rimColor: 0xffb3b3, rimStrength: 0.36, inkStrength: 0.48 },
  );
  const matNomadCream = createAnimeToonMaterial(
    { color: 0xd9d0be, gradientMap },
    mistUniforms,
    { rimColor: 0xffffff, rimStrength: 0.32, inkStrength: 0.44 },
  );
  const matNomadOrange = createAnimeToonMaterial(
    { color: 0xd96820, gradientMap },
    mistUniforms,
    { rimColor: 0xffcf9e, rimStrength: 0.34, inkStrength: 0.45 },
  );
  const matBrass = createAnimeToonMaterial(
    { color: 0x9b8244, gradientMap },
    mistUniforms,
    { rimColor: 0xffe8a6, rimStrength: 0.4, inkStrength: 0.44 },
  );
  const matBoilerOlive = createAnimeToonMaterial(
    { color: 0x736d45, gradientMap },
    mistUniforms,
    { rimColor: 0xd9d2a6, rimStrength: 0.32, inkStrength: 0.46 },
  );
  const matTealSteel = createAnimeToonMaterial(
    { color: 0x5c7f85, gradientMap },
    mistUniforms,
    { rimColor: 0xd6f3f8, rimStrength: 0.46, inkStrength: 0.45 },
  );
  const matWoodCrate = createAnimeToonMaterial(
    { map: textures.woodMap, gradientMap },
    mistUniforms,
    { rimColor: 0xffe4bd, rimStrength: 0.25, inkStrength: 0.42 },
  );
  const matBurnFlame = new THREE.MeshBasicMaterial({
    color: 0xff5a1f,
    transparent: true,
    opacity: 0.86,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  /** Helper to add transparent glass cab shell so interior Pilot/Copilot/Watchers remain crisp */
  const addOpticalCabGlass = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    px: number,
    py: number,
    pz: number,
  ): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matGlass);
    m.position.set(px, py, pz);
    m.renderOrder = 5;
    parent.add(m);
    return m;
  };

  /** Helper to attach animated gullwing/side door hatch panels onto existing vehicles */
  const addAnimatedCabDoor = (
    parent: THREE.Object3D,
    hingeX: number,
    hingeY: number,
    hingeZ: number,
    panelW: number,
    panelH: number,
    panelD: number,
    doorMat: THREE.Material,
    openDirSign: 1 | -1,
    hinges: DoorHingeSpec[],
  ): void => {
    const pivot = new THREE.Group();
    pivot.position.set(hingeX, hingeY, hingeZ);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(panelW, panelH, panelD), doorMat);
    frame.position.set(openDirSign * panelW * 0.4, panelH * 0.5, 0);
    pivot.add(frame);
    const win = new THREE.Mesh(
      new THREE.BoxGeometry(panelW * 0.72, panelH * 0.44, panelD * 1.1),
      matGlass,
    );
    win.position.set(openDirSign * panelW * 0.4, panelH * 0.68, 0);
    win.renderOrder = 5;
    pivot.add(win);
    parent.add(pivot);
    hinges.push({
      pivot,
      axis: 'z',
      closedAngle: 0,
      openAngle: -openDirSign * 1.12,
    });
  };

  /** Helper to attach dynamic wind-rippling banner flag to large rigs */
  const attachBigVehicleFlag = (
    parent: THREE.Object3D,
    px: number,
    py: number,
    pz: number,
    flagNodes: ClothFlagNode[],
    pennant = false,
  ): void => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 1.55, 6), matGunmetal);
    pole.position.set(px, py + 0.78, pz);
    parent.add(pole);
    const fn = createClothFlagMesh(
      pennant ? 1.35 : 1.15,
      pennant ? 0.36 : 0.68,
      10,
      4,
      pennant ? textures.flagPennantMap : textures.flagEnsignMap,
      gradientMap,
      mistUniforms,
      1.8,
      1.1,
      pennant,
    );
    fn.mesh.position.set(px, py + 1.48, pz);
    parent.add(fn.mesh);
    flagNodes.push(fn);
  };

  const vehicles: AnimatedVehicle[] = [];

  const registerVehicle = (
    id: string,
    category: 'construction' | 'combat',
    startX: number,
    startZ: number,
    startFacing: number,
    shadowRadius: [number, number],
    halfWheelBase: number,
    halfTrack: number,
    wheelRadius: number,
    buildBody: (body: THREE.Group, wheels: THREE.Object3D[]) => {
      leds: VehicleLedRig;
      seatAnchors: ReadonlyArray<TransportSeatAnchor>;
      seatHost?: THREE.Group;
      doorController?: DoorHatchController;
      flagNodes?: ClothFlagNode[];
      customAnimate: (elapsed: number, dt: number, movingSpeed: number) => void;
    },
    waypoints?: Array<[number, number]>,
    speed = 0,
  ) => {
    const root = new THREE.Group();
    root.name = `vehicle-${id}`;
    const bodyTilt = new THREE.Group();
    root.add(bodyTilt);
    addContactShadow(root, textures.contactShadow, shadowRadius[0], shadowRadius[1]);

    const selectionRadius = Math.max(shadowRadius[0], shadowRadius[1]) * 0.92;
    const selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(selectionRadius * 0.84, selectionRadius, 32),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    selectionRing.rotation.x = -Math.PI / 2;
    selectionRing.position.y = 0.08;
    selectionRing.visible = false;
    root.add(selectionRing);

    const wheels: THREE.Object3D[] = [];
    const built = buildBody(bodyTilt, wheels);
    const meta = VEHICLE_METADATA[id] ?? {
      label: id,
      subType: category === 'combat' ? 'Combat Vehicle' : 'Construction Rig',
      maxHp: 400,
      seats: built.seatAnchors.length <= 2 ? (2 as const) : (5 as const),
    };
    const seatCapacity: 2 | 5 = meta.seats;
    const enforcedAnchors = built.seatAnchors.slice(
      0,
      seatCapacity === 2 ? MAX_SMALL_VEHICLE_SEATS : MAX_BIG_VEHICLE_SEATS,
    );

    const seatController = attachTransportSeats(
      id,
      built.seatHost ?? bodyTilt,
      enforcedAnchors,
      gradientMap,
      mistUniforms,
    );
    const doorController = built.doorController ?? createDoorHatchController();
    seatController.setOnDoorPulse?.(() => doorController.triggerOpen(2.6));

    // Burn flame cluster (visible when taking radial anomaly fire or wrecked)
    const burnFlameGroup = new THREE.Group();
    burnFlameGroup.visible = false;
    for (let f = 0; f < 3; f++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.42 + f * 0.08, 1.35 + f * 0.25, 7), matBurnFlame);
      cone.position.set((f - 1) * 0.45, 1.45, (f % 2 === 0 ? 0.3 : -0.3));
      burnFlameGroup.add(cone);
    }
    bodyTilt.add(burnFlameGroup);

    const pose = computeVehicleTerrainPose(startX, startZ, startFacing, halfWheelBase, halfTrack);
    root.position.set(startX, pose.y, startZ);
    root.rotation.y = startFacing;
    bodyTilt.rotation.x = pose.pitch;
    bodyTilt.rotation.z = pose.roll;

    group.add(root);

    const veh: AnimatedVehicle = {
      id,
      label: meta.label,
      subType: meta.subType,
      category,
      seatCapacity,
      hp: meta.maxHp,
      maxHp: meta.maxHp,
      destroyed: false,
      burning: false,
      burnFlashTimer: 0,
      root,
      bodyTilt,
      burnFlameGroup,
      selectionRing,
      selectionRadius,
      selected: false,
      commandMode: waypoints && waypoints.length > 1 && speed > 0 ? 'patrol' : 'hold',
      manualOrder: null,
      x: startX,
      z: startZ,
      facing: startFacing,
      spawnX: startX,
      spawnZ: startZ,
      spawnFacing: startFacing,
      halfWheelBase,
      halfTrack,
      waypoints,
      waypointIdx: waypoints && waypoints.length > 1 ? 1 : 0,
      speed,
      wheels,
      wheelRadius,
      leds: built.leds,
      seatController,
      doorController,
      flagNodes: built.flagNodes ?? [],
      triggerDoorsOpen: () => doorController.triggerOpen(2.8),
      applyDamage: (amount: number) => {
        if (veh.destroyed || amount <= 0) {
          return { destroyedNow: false, ejectedIds: [] };
        }
        veh.hp = Math.max(0, veh.hp - amount);
        veh.burning = true;
        veh.burnFlashTimer = 1.6;
        if (veh.hp <= 0) {
          veh.destroyed = true;
          veh.commandMode = 'hold';
          veh.manualOrder = null;
          veh.bodyTilt.rotation.z += 0.14;
          veh.burnFlameGroup.visible = true;
          const ejectedIds = veh.seatController.clearPassengers();
          doorController.triggerOpen(4.0);
          return { destroyedNow: true, ejectedIds };
        }
        return { destroyedNow: false, ejectedIds: [] };
      },
      restoreState: (state) => {
        veh.x = state.x;
        veh.z = state.z;
        veh.facing = state.facing;
        veh.hp = Math.max(0, Math.min(veh.maxHp, state.hp));
        veh.destroyed = state.destroyed || veh.hp <= 0;
        veh.burning = veh.destroyed;
        veh.burnFlameGroup.visible = veh.destroyed;
        veh.commandMode = veh.destroyed
          ? 'hold'
          : veh.waypoints && veh.waypoints.length > 1 && veh.speed > 0
            ? 'patrol'
            : 'hold';
        veh.manualOrder = null;
        const p = computeVehicleTerrainPose(veh.x, veh.z, veh.facing, veh.halfWheelBase, veh.halfTrack);
        veh.root.position.set(veh.x, p.y, veh.z);
        veh.root.rotation.y = veh.facing;
        veh.bodyTilt.rotation.x = p.pitch;
        veh.bodyTilt.rotation.z = p.roll + (veh.destroyed ? 0.14 : 0);
      },
      customAnimate: built.customAnimate,
    };

    vehicles.push(veh);
  };

  // =========================================================================
  // A. CONSTRUCTION VEHICLES SET (Base Building Fleet around Lighthouse Yard)
  // =========================================================================

  // 1. Tracked Excavator (PC 602) — stationary slewing & digging at (14.2, -12.0)
  registerVehicle(
    'excavator-pc602',
    'construction',
    14.2,
    -12.0,
    0.72,
    [1.65, 2.2],
    1.1,
    0.7,
    0.3,
    (body) => {
      for (const side of [-0.72, 0.72]) {
        const track = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 2.35), matRubber);
        track.position.set(side, 0.26, 0);
        track.castShadow = true;
        body.add(track);
      }
      const carBody = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.28, 1.3), matGunmetal);
      carBody.position.set(0, 0.56, 0);
      body.add(carBody);

      const upperTurret = new THREE.Group();
      upperTurret.position.set(0, 0.72, 0);
      body.add(upperTurret);

      const deck = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.85, 1.85), matIndustrialAmber);
      deck.position.set(0, 0.44, -0.2);
      deck.castShadow = true;
      upperTurret.add(deck);

      const decalMat = createAnimeToonMaterial({ map: texPC602, gradientMap }, mistUniforms);
      const decalPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.4), decalMat);
      decalPlate.position.set(0.79, 0.46, -0.45);
      decalPlate.rotation.y = Math.PI / 2;
      upperTurret.add(decalPlate);

      const cab = addOpticalCabGlass(upperTurret, 0.72, 1.05, 1.05, -0.34, 0.98, 0.22);
      void cab;
      const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.1, 1.12), matIndustrialAmber);
      cabRoof.position.set(-0.34, 1.54, 0.22);
      upperTurret.add(cabRoof);

      const hinges: DoorHingeSpec[] = [];
      addAnimatedCabDoor(upperTurret, -0.71, 0.45, 0.22, 0.08, 0.88, 0.72, matIndustrialAmber, -1, hinges);

      const boomPivot = new THREE.Group();
      boomPivot.position.set(0.28, 0.65, 0.65);
      upperTurret.add(boomPivot);

      const boom = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 2.2), matIndustrialAmber);
      boom.position.set(0, 0.72, 0.82);
      boom.rotation.x = -0.68;
      boom.castShadow = true;
      boomPivot.add(boom);

      const stickPivot = new THREE.Group();
      stickPivot.position.set(0, 1.44, 1.65);
      boomPivot.add(stickPivot);

      const stick = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.45, 0.24), matIndustrialAmber);
      stick.position.set(0, -0.64, 0.18);
      stick.rotation.x = -0.22;
      stickPivot.add(stick);

      const bucket = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.62), matGunmetal);
      bucket.position.set(0, -1.35, 0.34);
      stickPivot.add(bucket);

      const leds = attachVehicleLedSystem(upperTurret, {
        frontZ: 0.78,
        rearZ: -1.14,
        ledY: 0.92,
        rearY: 0.45,
        widthX: 0.46,
        strobePos: [-0.34, 1.66, 0.1],
        beamLength: 4.5,
        strobePhase: 0.4,
      });

      return {
        leds,
        seatHost: upperTurret,
        doorController: createDoorHatchController(hinges),
        seatAnchors: [
          { role: 'driver', localPos: [-0.34, 0.72, 0.16], localYaw: 0, pose: 'driver' },
          { role: 'copilot', localPos: [0.34, 0.86, -0.32], localYaw: 0.25, pose: 'copilot' },
          { role: 'watcher', localPos: [-0.42, 0.88, -0.78], localYaw: -0.65, pose: 'watcher' },
          { role: 'watcher', localPos: [0.42, 0.88, -0.78], localYaw: 0.65, pose: 'watcher' },
          { role: 'watcher', localPos: [0.0, 0.88, -0.96], localYaw: Math.PI, pose: 'watcher' },
        ],
        customAnimate: (elapsed) => {
          upperTurret.rotation.y = Math.sin(elapsed * 0.48) * 0.55;
          boomPivot.rotation.x = Math.sin(elapsed * 0.95) * 0.18;
          stickPivot.rotation.x = -0.2 + Math.cos(elapsed * 0.95) * 0.32;
        },
      };
    },
  );

  // 2. 6x6 Mobile Autocrane (Hulna 1702) — deployed with outriggers hoisting beam at (23.2, -2.5)
  registerVehicle(
    'autocrane-1702',
    'construction',
    23.2,
    -2.5,
    -2.15,
    [2.1, 3.3],
    1.9,
    0.85,
    0.45,
    (body, wheels) => {
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.52, 4.7), matGunmetal);
      chassis.position.set(0, 0.72, 0);
      chassis.castShadow = true;
      body.add(chassis);

      // 6 chunky crane wheels (3 axles)
      for (const wz of [-1.55, -0.55, 1.45]) {
        for (const side of [-0.88, 0.88]) {
          const w = buildWheelMesh(0.45, 0.32, matRubber, matGunmetal);
          w.position.set(side, 0.45, wz);
          body.add(w);
          wheels.push(w);
        }
      }

      // 4 deployed stabilizer outriggers planted firmly to ground
      for (const oz of [-2.05, 0.55]) {
        for (const side of [-1, 1]) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.16, 0.2), matGunmetal);
          arm.position.set(side * 1.05, 0.58, oz);
          body.add(arm);
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.62, 8), matGunmetal);
          leg.position.set(side * 1.32, 0.31, oz);
          body.add(leg);
          const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.06, 8), matRubber);
          pad.position.set(side * 1.32, 0.03, oz);
          body.add(pad);
        }
      }

      // Low front carrier cab (Hulna tan lower + translucent panoramic windshield)
      const frontCab = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.46, 1.25), matHulnaTan);
      frontCab.position.set(0, 1.12, 1.75);
      frontCab.castShadow = true;
      body.add(frontCab);
      addOpticalCabGlass(body, 1.42, 0.58, 1.18, 0, 1.64, 1.75);
      const frontCabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 1.28), matHulnaTan);
      frontCabRoof.position.set(0, 1.96, 1.75);
      body.add(frontCabRoof);

      const hinges: DoorHingeSpec[] = [];
      addAnimatedCabDoor(body, -0.76, 1.0, 1.75, 0.08, 0.86, 0.75, matHulnaTan, -1, hinges);
      addAnimatedCabDoor(body, 0.76, 1.0, 1.75, 0.08, 0.86, 0.75, matHulnaTan, 1, hinges);

      const flagNodes: ClothFlagNode[] = [];
      attachBigVehicleFlag(body, -0.62, 1.96, 1.25, flagNodes, false);

      // Upper slewing crane turret + raised telescoping boom + hanging red crane hook
      const craneTurret = new THREE.Group();
      craneTurret.position.set(0, 1.02, -0.75);
      body.add(craneTurret);

      const turretBase = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.65, 1.85), matHulnaTan);
      turretBase.position.set(0, 0.35, -0.2);
      craneTurret.add(turretBase);

      addOpticalCabGlass(craneTurret, 0.62, 0.92, 0.95, -0.55, 0.65, 0.25);

      const boomGroup = new THREE.Group();
      boomGroup.position.set(0.1, 0.65, -0.65);
      craneTurret.add(boomGroup);

      const mainBoom = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.46, 4.9), matHulnaTan);
      mainBoom.position.set(0, 1.55, 1.65);
      mainBoom.rotation.x = -0.68;
      mainBoom.castShadow = true;
      boomGroup.add(mainBoom);

      const hydraulicRam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.8, 8), matGunmetal);
      hydraulicRam.position.set(0, 0.72, 0.85);
      hydraulicRam.rotation.x = 0.62;
      boomGroup.add(hydraulicRam);

      const cablePivot = new THREE.Group();
      cablePivot.position.set(0, 3.08, 3.58);
      boomGroup.add(cablePivot);

      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.0, 6), matRubber);
      cable.position.y = -1.0;
      cablePivot.add(cable);

      const hookBlock = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.38, 0.22), matCrimsonArmor);
      hookBlock.position.y = -2.05;
      cablePivot.add(hookBlock);

      const leds = attachVehicleLedSystem(body, {
        frontZ: 2.38,
        rearZ: -2.38,
        ledY: 0.95,
        rearY: 0.85,
        widthX: 0.56,
        strobePos: [0, 1.96, 1.85],
        beamLength: 5.5,
        strobePhase: 1.2,
      });

      return {
        leds,
        doorController: createDoorHatchController(hinges),
        flagNodes,
        seatAnchors: [
          { role: 'driver', localPos: [-0.36, 1.32, 1.65], localYaw: 0, pose: 'driver' },
          { role: 'copilot', localPos: [0.36, 1.32, 1.65], localYaw: -0.1, pose: 'copilot' },
          { role: 'watcher', localPos: [-0.55, 1.02, 0.35], localYaw: -0.5, pose: 'watcher' },
          { role: 'watcher', localPos: [0.58, 1.02, 0.35], localYaw: 0.5, pose: 'watcher' },
          { role: 'watcher', localPos: [0.0, 1.02, -1.85], localYaw: Math.PI, pose: 'watcher' },
        ],
        customAnimate: (elapsed) => {
          craneTurret.rotation.y = Math.sin(elapsed * 0.35) * 0.42;
          cablePivot.rotation.z = Math.sin(elapsed * 1.3) * 0.06;
        },
      };
    },
  );

  // 3. Backhoe Loader (Hulna) — shuttling along yard pad with front bucket + rear backhoe arm
  registerVehicle(
    'backhoe-hulna',
    'construction',
    14.8,
    -6.5,
    0.5,
    [1.65, 2.55],
    1.25,
    0.72,
    0.48,
    (body, wheels) => {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.65, 2.5), matHulnaTan);
      hull.position.set(0, 0.75, 0.1);
      hull.castShadow = true;
      body.add(hull);

      addOpticalCabGlass(body, 1.06, 1.05, 1.22, 0, 1.52, -0.2);
      const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.12, 1.32), matHulnaTan);
      cabRoof.position.set(0, 2.08, -0.2);
      body.add(cabRoof);

      const hinges: DoorHingeSpec[] = [];
      addAnimatedCabDoor(body, -0.56, 0.98, -0.2, 0.08, 0.92, 0.72, matHulnaTan, -1, hinges);
      addAnimatedCabDoor(body, 0.56, 0.98, -0.2, 0.08, 0.92, 0.72, matHulnaTan, 1, hinges);

      // Rear larger tires + front tires
      for (const side of [-0.75, 0.75]) {
        const rearW = buildWheelMesh(0.52, 0.34, matRubber, matHulnaTan);
        rearW.position.set(side, 0.52, -0.65);
        body.add(rearW);
        wheels.push(rearW);

        const frontW = buildWheelMesh(0.42, 0.3, matRubber, matHulnaTan);
        frontW.position.set(side, 0.42, 0.95);
        body.add(frontW);
        wheels.push(frontW);
      }

      // Front loader arms + wide toothed bucket
      const loaderArm = new THREE.Group();
      loaderArm.position.set(0, 0.95, 0.45);
      body.add(loaderArm);
      for (const side of [-0.62, 0.62]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 1.55), matHulnaTan);
        arm.position.set(side, 0.08, 0.75);
        loaderArm.add(arm);
      }
      const frontBucket = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.56, 0.68), matGunmetal);
      frontBucket.position.set(0, -0.1, 1.65);
      frontBucket.castShadow = true;
      loaderArm.add(frontBucket);

      // Rear hazard posts + articulated backhoe boom
      for (const side of [-0.52, 0.52]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.75, 0.18), matHazard);
        post.position.set(side, 0.62, -1.22);
        body.add(post);
      }
      const hoeBoom = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.35, 0.24), matHulnaTan);
      hoeBoom.position.set(0, 1.15, -1.65);
      hoeBoom.rotation.x = 0.52;
      body.add(hoeBoom);
      const hoeStick = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 0.2), matHulnaTan);
      hoeStick.position.set(0, 0.92, -2.28);
      hoeStick.rotation.x = -0.35;
      body.add(hoeStick);
      const hoeBucket = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.38, 0.42), matGunmetal);
      hoeBucket.position.set(0, 0.38, -2.52);
      body.add(hoeBucket);

      const leds = attachVehicleLedSystem(body, {
        frontZ: 1.36,
        rearZ: -1.18,
        ledY: 1.98,
        rearY: 0.92,
        widthX: 0.46,
        strobePos: [0, 2.2, -0.2],
        beamLength: 4.8,
        strobePhase: 2.1,
      });

      return {
        leds,
        doorController: createDoorHatchController(hinges),
        seatAnchors: [
          { role: 'driver', localPos: [-0.22, 1.15, -0.18], localYaw: 0, pose: 'driver' },
          { role: 'copilot', localPos: [0.24, 1.15, -0.25], localYaw: -0.15, pose: 'copilot' },
          { role: 'watcher', localPos: [0.0, 1.08, -0.92], localYaw: Math.PI * 0.85, pose: 'watcher' },
          { role: 'watcher', localPos: [-0.54, 1.02, 0.55], localYaw: -0.45, pose: 'watcher' },
          { role: 'watcher', localPos: [0.54, 1.02, 0.55], localYaw: 0.45, pose: 'watcher' },
        ],
        customAnimate: (elapsed) => {
          loaderArm.rotation.x = -0.12 + Math.sin(elapsed * 0.9) * 0.14;
        },
      };
    },
    [
      [14.8, -6.5],
      [18.2, -8.8],
      [21.5, -11.2],
      [18.2, -8.8],
    ],
    2.1,
  );

  // 4. Heavy Dump Truck (606) — hauling along outpost-village road
  registerVehicle(
    'dump-truck-606',
    'construction',
    25.5,
    -9.6,
    -1.9,
    [1.65, 2.75],
    1.45,
    0.72,
    0.42,
    (body, wheels) => {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.36, 3.9), matRubber);
      frame.position.set(0, 0.56, 0);
      body.add(frame);

      for (const wz of [-1.45, -0.55, 1.25]) {
        for (const side of [-0.76, 0.76]) {
          const w = buildWheelMesh(0.42, 0.28, matRubber, matGunmetal);
          w.position.set(side, 0.42, wz);
          body.add(w);
          wheels.push(w);
        }
      }

      const hood = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.72, 1.05), matIndustrialAmber);
      hood.position.set(0, 1.04, 1.35);
      hood.castShadow = true;
      body.add(hood);

      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.42, 0.92), matIndustrialAmber);
      cab.position.set(0, 1.24, 0.55);
      cab.castShadow = true;
      body.add(cab);
      addOpticalCabGlass(body, 1.22, 0.52, 0.88, 0, 1.7, 0.55);
      const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.09, 0.96), matIndustrialAmber);
      cabRoof.position.set(0, 1.98, 0.55);
      body.add(cabRoof);

      const hinges: DoorHingeSpec[] = [];
      addAnimatedCabDoor(body, -0.64, 1.08, 0.55, 0.08, 0.78, 0.66, matIndustrialAmber, -1, hinges);
      addAnimatedCabDoor(body, 0.64, 1.08, 0.55, 0.08, 0.78, 0.66, matIndustrialAmber, 1, hinges);

      const flagNodes: ClothFlagNode[] = [];
      attachBigVehicleFlag(body, 0.58, 1.98, 0.25, flagNodes, true);

      const decalMat = createAnimeToonMaterial({ map: tex606, gradientMap }, mistUniforms);
      const sideBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.32), decalMat);
      sideBadge.position.set(0.64, 1.08, 1.35);
      sideBadge.rotation.y = Math.PI / 2;
      body.add(sideBadge);

      const dumpBed = new THREE.Group();
      dumpBed.position.set(0, 0.85, -1.75);
      body.add(dumpBed);
      const bedBox = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.85, 2.05), matIndustrialAmber);
      bedBox.position.set(0, 0.45, 0.92);
      bedBox.castShadow = true;
      dumpBed.add(bedBox);

      const leds = attachVehicleLedSystem(body, {
        frontZ: 1.9,
        rearZ: -1.96,
        ledY: 0.82,
        rearY: 0.66,
        widthX: 0.48,
        strobePos: [0, 2.08, 0.55],
        beamLength: 5.2,
        strobePhase: 2.8,
      });

      return {
        leds,
        doorController: createDoorHatchController(hinges),
        flagNodes,
        seatAnchors: [
          { role: 'driver', localPos: [-0.3, 1.42, 0.52], localYaw: 0, pose: 'driver' },
          { role: 'copilot', localPos: [0.3, 1.42, 0.52], localYaw: -0.1, pose: 'copilot' },
          { role: 'watcher', localPos: [-0.52, 1.32, -0.75], localYaw: -0.45, pose: 'watcher' },
          { role: 'watcher', localPos: [0.52, 1.32, -0.75], localYaw: 0.45, pose: 'watcher' },
          { role: 'watcher', localPos: [0.0, 1.34, -1.55], localYaw: Math.PI, pose: 'watcher' },
        ],
        customAnimate: (elapsed) => {
          const lift = Math.max(0, Math.sin(elapsed * 0.55) - 0.35) * 0.42;
          dumpBed.rotation.x = lift;
        },
      };
    },
    [
      [25.5, -9.6],
      [19.8, -7.8],
      [13.8, -5.2],
      [19.8, -7.8],
    ],
    2.6,
  );

  // 5. Wheel Bulldozer / Loader (505) — grading outpost perimeter
  registerVehicle(
    'wheel-loader-505',
    'construction',
    12.5,
    1.8,
    0.9,
    [1.6, 2.45],
    1.2,
    0.76,
    0.5,
    (body, wheels) => {
      const rearBody = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.85, 1.8), matIndustrialAmber);
      rearBody.position.set(0, 0.92, -0.55);
      rearBody.castShadow = true;
      body.add(rearBody);

      addOpticalCabGlass(body, 1.12, 0.95, 1.05, 0, 1.72, -0.25);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 1.15), matIndustrialAmber);
      roof.position.set(0, 2.22, -0.25);
      body.add(roof);

      const hinges: DoorHingeSpec[] = [];
      addAnimatedCabDoor(body, -0.58, 1.18, -0.25, 0.08, 0.86, 0.68, matIndustrialAmber, -1, hinges);
      addAnimatedCabDoor(body, 0.58, 1.18, -0.25, 0.08, 0.86, 0.68, matIndustrialAmber, 1, hinges);

      const decalMat = createAnimeToonMaterial({ map: tex505, gradientMap }, mistUniforms);
      const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.35), decalMat);
      badge.position.set(0.69, 1.02, -0.8);
      badge.rotation.y = Math.PI / 2;
      body.add(badge);

      for (const wz of [-0.95, 0.72]) {
        for (const side of [-0.78, 0.78]) {
          const w = buildWheelMesh(0.5, 0.36, matRubber, matGunmetal);
          w.position.set(side, 0.5, wz);
          body.add(w);
          wheels.push(w);
        }
      }

      const boomGroup = new THREE.Group();
      boomGroup.position.set(0, 0.92, 0.45);
      body.add(boomGroup);
      for (const side of [-0.52, 0.52]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 1.35), matIndustrialAmber);
        arm.position.set(side, 0.05, 0.65);
        boomGroup.add(arm);
      }
      const shovel = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.68, 0.78), matIndustrialAmber);
      shovel.position.set(0, -0.15, 1.48);
      shovel.castShadow = true;
      boomGroup.add(shovel);

      const leds = attachVehicleLedSystem(body, {
        frontZ: 0.34,
        rearZ: -1.48,
        ledY: 2.1,
        rearY: 0.98,
        widthX: 0.45,
        strobePos: [0, 2.34, -0.25],
        beamLength: 5.0,
        strobePhase: 3.4,
      });

      return {
        leds,
        doorController: createDoorHatchController(hinges),
        seatAnchors: [
          { role: 'driver', localPos: [-0.22, 1.36, -0.22], localYaw: 0, pose: 'driver' },
          { role: 'copilot', localPos: [0.24, 1.36, -0.28], localYaw: -0.18, pose: 'copilot' },
          { role: 'watcher', localPos: [-0.46, 1.36, -1.08], localYaw: -0.4, pose: 'watcher' },
          { role: 'watcher', localPos: [0.46, 1.36, -1.08], localYaw: 0.4, pose: 'watcher' },
          { role: 'watcher', localPos: [0.0, 1.36, -1.32], localYaw: Math.PI, pose: 'watcher' },
        ],
        customAnimate: (elapsed) => {
          boomGroup.rotation.x = -0.1 + Math.sin(elapsed * 1.1) * 0.16;
        },
      };
    },
    [
      [12.5, 1.8],
      [18.5, 5.2],
      [22.5, 2.0],
      [17.5, -0.6],
    ],
    2.2,
  );

  // 6. Road Roller Compactor (RR604) — rolling snow pad near base
  registerVehicle(
    'road-roller-rr604',
    'construction',
    16.0,
    -1.0,
    1.1,
    [1.45, 2.1],
    1.15,
    0.72,
    0.46,
    (body, wheels) => {
      const rearHull = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.72, 1.45), matIndustrialAmber);
      rearHull.position.set(0, 0.85, -0.68);
      rearHull.castShadow = true;
      body.add(rearHull);

      addOpticalCabGlass(body, 0.96, 0.85, 0.82, 0, 1.56, -0.4);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.1, 0.95), matIndustrialAmber);
      canopy.position.set(0, 2.02, -0.4);
      body.add(canopy);

      const hinges: DoorHingeSpec[] = [];
      addAnimatedCabDoor(body, -0.5, 1.08, -0.4, 0.07, 0.78, 0.56, matIndustrialAmber, -1, hinges);
      addAnimatedCabDoor(body, 0.5, 1.08, -0.4, 0.07, 0.78, 0.56, matIndustrialAmber, 1, hinges);

      // Rear big tires
      for (const side of [-0.72, 0.72]) {
        const rw = buildWheelMesh(0.46, 0.34, matRubber, matGunmetal);
        rw.position.set(side, 0.46, -0.82);
        body.add(rw);
        wheels.push(rw);
      }

      // Front wide steel compactor drum + side yoke
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 1.46, 18), matRubber);
      drum.rotation.z = Math.PI / 2;
      drum.position.set(0, 0.46, 0.95);
      drum.castShadow = true;
      body.add(drum);
      wheels.push(drum);

      const yoke = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.24, 0.78), matIndustrialAmber);
      yoke.position.set(0, 0.56, 0.78);
      body.add(yoke);

      const decalMat = createAnimeToonMaterial({ map: texRR604, gradientMap }, mistUniforms);
      const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.24), decalMat);
      badge.position.set(0.83, 0.56, 0.78);
      badge.rotation.y = Math.PI / 2;
      body.add(badge);

      const leds = attachVehicleLedSystem(body, {
        frontZ: 1.18,
        rearZ: -1.42,
        ledY: 0.72,
        rearY: 0.9,
        widthX: 0.56,
        strobePos: [0, 2.12, -0.4],
        beamLength: 4.5,
        strobePhase: 4.1,
      });

      return {
        leds,
        doorController: createDoorHatchController(hinges),
        seatAnchors: [
          { role: 'driver', localPos: [-0.2, 1.24, -0.38], localYaw: 0, pose: 'driver' },
          { role: 'copilot', localPos: [0.22, 1.24, -0.44], localYaw: -0.12, pose: 'copilot' },
          { role: 'watcher', localPos: [-0.42, 1.22, -1.12], localYaw: -0.45, pose: 'watcher' },
          { role: 'watcher', localPos: [0.42, 1.22, -1.12], localYaw: 0.45, pose: 'watcher' },
          { role: 'watcher', localPos: [0.0, 1.22, -1.32], localYaw: Math.PI, pose: 'watcher' },
        ],
        customAnimate: () => {},
      };
    },
    [
      [16.0, -1.0],
      [22.0, -6.0],
      [16.0, -1.0],
    ],
    1.95,
  );

  // 7. Cargo Forklift (53) — lifting wooden crate pallet at base depot (21.0, -7.8)
  registerVehicle(
    'forklift-53',
    'construction',
    21.0,
    -7.8,
    -0.8,
    [1.15, 1.5],
    0.75,
    0.52,
    0.32,
    (body, wheels) => {
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.58, 1.42), matIndustrialAmber);
      chassis.position.set(0, 0.55, -0.15);
      chassis.castShadow = true;
      body.add(chassis);

      const decalMat = createAnimeToonMaterial({ map: tex53, gradientMap }, mistUniforms);
      const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.28), decalMat);
      badge.position.set(0.54, 0.62, -0.2);
      badge.rotation.y = Math.PI / 2;
      body.add(badge);

      // Open 4-post ROPS rollcage so seated forklift driver is clearly visible
      for (const rx of [-0.42, 0.42]) {
        for (const rz of [-0.52, 0.34]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.86, 0.07), matRubber);
          post.position.set(rx, 1.26, rz);
          body.add(post);
        }
      }
      const cageRoof = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.08, 0.96), matRubber);
      cageRoof.position.set(0, 1.7, -0.09);
      body.add(cageRoof);

      addOpticalCabGlass(body, 0.78, 0.72, 0.06, 0, 1.28, 0.34);
      const hinges: DoorHingeSpec[] = [];
      addAnimatedCabDoor(body, -0.48, 0.84, -0.1, 0.06, 0.65, 0.52, matIndustrialAmber, -1, hinges);

      for (const wz of [-0.62, 0.35]) {
        for (const side of [-0.58, 0.58]) {
          const w = buildWheelMesh(0.32, 0.22, matRubber, matGunmetal);
          w.position.set(side, 0.32, wz);
          body.add(w);
          wheels.push(w);
        }
      }

      // Front lift mast & animated fork + crate
      for (const side of [-0.28, 0.28]) {
        const mast = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.85, 0.14), matRubber);
        mast.position.set(side, 1.02, 0.64);
        body.add(mast);
      }

      const forkCarriage = new THREE.Group();
      forkCarriage.position.set(0, 0.32, 0.74);
      body.add(forkCarriage);

      for (const side of [-0.24, 0.24]) {
        const fork = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.95), matIndustrialAmber);
        fork.position.set(side, 0.04, 0.45);
        forkCarriage.add(fork);
      }
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.68, 0.78), matWoodCrate);
      crate.position.set(0, 0.42, 0.48);
      crate.castShadow = true;
      forkCarriage.add(crate);

      const leds = attachVehicleLedSystem(body, {
        frontZ: 0.66,
        rearZ: -0.88,
        ledY: 1.62,
        rearY: 0.68,
        widthX: 0.38,
        strobePos: [0, 1.82, -0.15],
        beamLength: 3.8,
        strobePhase: 5.0,
      });

      return {
        leds,
        doorController: createDoorHatchController(hinges),
        seatAnchors: [
          { role: 'driver', localPos: [-0.18, 0.85, -0.1], localYaw: 0, pose: 'driver' },
          { role: 'copilot', localPos: [0.22, 0.85, -0.24], localYaw: 0.18, pose: 'copilot' },
        ],
        customAnimate: (elapsed) => {
          forkCarriage.position.y = 0.25 + (Math.sin(elapsed * 1.15) * 0.5 + 0.5) * 0.72;
        },
      };
    },
  );

  // =========================================================================
  // B. POST-APOCALYPTIC COMBAT & EXPLORATION VEHICLES (NO ENEMIES)
  // =========================================================================

  // 8. 8x8 Spiked Siege Rig ("Ravager 8x8") — Crimson/Gunmetal + Spikes + Crane + Main Gun & Minigun + SpotLight
  registerVehicle(
    'ravager-8x8',
    'combat',
    -23.5,
    -4.5,
    1.45,
    [2.3, 3.6],
    2.1,
    1.05,
    0.54,
    (body, wheels) => {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.78, 4.9), matGunmetal);
      hull.position.set(0, 0.88, 0);
      hull.castShadow = true;
      hull.receiveShadow = true;
      body.add(hull);

      const rearHull = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.46, 3.05), matGunmetal);
      rearHull.position.set(0, 1.48, -0.92);
      rearHull.castShadow = true;
      rearHull.receiveShadow = true;
      body.add(rearHull);

      // Crimson armored side skirts & tall glazed forward cab
      const crimsonCabLower = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.34, 1.65), matCrimsonArmor);
      crimsonCabLower.position.set(0, 1.12, 1.55);
      crimsonCabLower.castShadow = true;
      body.add(crimsonCabLower);

      addOpticalCabGlass(body, 1.88, 0.66, 1.54, 0, 1.62, 1.55);

      const crimsonCabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.1, 1.66), matCrimsonArmor);
      crimsonCabRoof.position.set(0, 2.0, 1.55);
      body.add(crimsonCabRoof);

      const hinges: DoorHingeSpec[] = [];
      addAnimatedCabDoor(body, -1.0, 1.24, 1.55, 0.1, 0.76, 1.05, matCrimsonArmor, -1, hinges);
      addAnimatedCabDoor(body, 1.0, 1.24, 1.55, 0.1, 0.76, 1.05, matCrimsonArmor, 1, hinges);

      const flagNodes: ClothFlagNode[] = [];
      attachBigVehicleFlag(body, -0.85, 1.72, -2.2, flagNodes, false);
      attachBigVehicleFlag(body, 0.85, 1.72, -2.2, flagNodes, true);

      const visorBars = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.07, 0.14), matRubber);
      visorBars.position.set(0, 1.88, 2.38);
      body.add(visorBars);

      // Sloped spiked front V-ram plow
      const ramPlow = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.78, 0.92), matGunmetal);
      ramPlow.position.set(0, 0.56, 2.75);
      ramPlow.rotation.x = 0.34;
      ramPlow.castShadow = true;
      body.add(ramPlow);

      const spikeGeo = new THREE.ConeGeometry(0.08, 0.48, 5);
      for (let i = -3; i <= 3; i++) {
        const sp = new THREE.Mesh(spikeGeo, matGunmetal);
        sp.position.set(i * 0.28, 0.64, 3.16);
        sp.rotation.x = Math.PI * 0.36;
        body.add(sp);
      }

      // Armored side plates with spikes + Crimson-Eye faction crest
      const crestMatEye = createAnimeToonMaterial({ map: texCrestEye, gradientMap }, mistUniforms);
      for (const side of [-1, 1]) {
        const armorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.78, 2.2), matCrimsonArmor);
        armorPanel.position.set(side * 1.04, 1.15, -0.15);
        body.add(armorPanel);

        const crest = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.74), crestMatEye);
        crest.position.set(side * 1.12, 1.16, -0.15);
        crest.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        body.add(crest);

        for (let k = -1; k <= 1; k++) {
          const fenderSpike = new THREE.Mesh(spikeGeo, matGunmetal);
          fenderSpike.position.set(side * 1.12, 1.56, 1.3 + k * 0.5);
          fenderSpike.rotation.z = -side * 0.55;
          body.add(fenderSpike);
        }
      }

      // 8x8 Spiked Off-road Wheels (4 axles)
      for (const wz of [-1.85, -0.78, 0.65, 1.72]) {
        for (const side of [-1.06, 1.06]) {
          const w = buildWheelMesh(0.54, 0.38, matRubber, matGunmetal, true, matCrimsonArmor);
          w.position.set(side, 0.54, wz);
          body.add(w);
          wheels.push(w);
        }
      }

      // Roof command cupola + slewing Main Gun & Minigun pod
      const roofPod = new THREE.Group();
      roofPod.position.set(0, 1.72, -0.05);
      body.add(roofPod);

      const podDome = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.65, 1.32), matCrimsonArmor);
      podDome.position.y = 0.32;
      roofPod.add(podDome);

      const mainGun = buildGunTankCannon(matGunmetal, matRubber);
      mainGun.scale.setScalar(0.65);
      mainGun.position.set(0.32, 0.36, 0.35);
      roofPod.add(mainGun);

      const mini = buildRotaryMinigun(matGunmetal, matBrass);
      mini.group.scale.setScalar(0.95);
      mini.group.position.set(-0.42, 0.42, 0.45);
      roofPod.add(mini.group);

      // Rear hazard-striped recovery crane boom
      const craneArm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 2.9), matHazard);
      craneArm.position.set(0, 2.38, -0.95);
      craneArm.rotation.x = 0.32;
      craneArm.castShadow = true;
      body.add(craneArm);

      const leds = attachVehicleLedSystem(body, {
        frontZ: 2.46,
        rearZ: -2.48,
        ledY: 1.05,
        rearY: 1.02,
        widthX: 0.72,
        strobePos: [0, 2.38, -0.05],
        strobeColor: 0xff2233,
        beamLength: 7.2,
        beamRadius: 1.4,
        withSpotLight: !isSoftwareGl || true,
        strobePhase: 0.6,
      });

      return {
        leds,
        doorController: createDoorHatchController(hinges),
        flagNodes,
        seatAnchors: [
          { role: 'driver', localPos: [-0.42, 1.18, 1.56], localYaw: 0, pose: 'driver' },
          { role: 'copilot', localPos: [0.42, 1.18, 1.56], localYaw: -0.08, pose: 'copilot' },
          { role: 'watcher', localPos: [-0.72, 1.72, -1.25], localYaw: -0.6, pose: 'watcher' },
          { role: 'watcher', localPos: [0.72, 1.72, -1.25], localYaw: 0.6, pose: 'watcher' },
          { role: 'watcher', localPos: [0.0, 1.72, -1.95], localYaw: Math.PI, pose: 'watcher' },
        ],
        customAnimate: (elapsed) => {
          roofPod.rotation.y = Math.sin(elapsed * 0.52) * 0.45;
          mini.cluster.rotation.z = elapsed * 6.0;
        },
      };
    },
    [
      [-23.5, -4.5],
      [-15.5, -3.8],
      [-20.0, 5.5],
      [-24.5, 1.5],
    ],
    2.7,
  );

  // 9. Nomad "418" Exploration Buggy — Cream/Orange Coupe + Huge Tires + Exposed V8 + Twin Exhausts + Twin Autocannon + SpotLight
  registerVehicle(
    'nomad-418-buggy',
    'combat',
    27.5,
    -19.5,
    -2.2,
    [1.8, 2.45],
    1.35,
    0.92,
    0.66,
    (body, wheels) => {
      const lowerChassis = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.54, 3.15), matGunmetal);
      lowerChassis.position.set(0, 0.62, 0);
      body.add(lowerChassis);

      const creamBody = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.68, 2.45), matNomadCream);
      creamBody.position.set(0, 1.05, -0.05);
      creamBody.castShadow = true;
      body.add(creamBody);

      addOpticalCabGlass(body, 1.16, 0.48, 1.28, 0, 1.54, -0.25);
      const orangeRoof = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.1, 1.34), matNomadOrange);
      orangeRoof.position.set(0, 1.82, -0.25);
      orangeRoof.castShadow = true;
      body.add(orangeRoof);

      const hinges: DoorHingeSpec[] = [];
      addAnimatedCabDoor(body, -0.62, 1.08, -0.25, 0.08, 0.72, 0.85, matNomadOrange, -1, hinges);
      addAnimatedCabDoor(body, 0.62, 1.08, -0.25, 0.08, 0.72, 0.85, matNomadOrange, 1, hinges);

      const ws = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.1, 0.08), matNomadOrange);
      ws.position.set(0, 1.4, 0.42);
      body.add(ws);

      // "418" side racing roundel decals
      const decalMat418 = createAnimeToonMaterial({ map: tex418, gradientMap }, mistUniforms);
      for (const side of [-1, 1]) {
        const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.44), decalMat418);
        badge.position.set(side * 0.72, 1.08, -0.22);
        badge.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        body.add(badge);
      }

      // Exposed front supercharged V8 engine block + chrome pipes
      const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.66, 0.88), matGunmetal);
      engineBlock.position.set(0, 1.12, 1.42);
      body.add(engineBlock);
      const blower = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.48, 10), matBrass);
      blower.rotation.x = Math.PI / 2;
      blower.position.set(0, 1.52, 1.35);
      body.add(blower);

      // Twin upswept vertical rear exhaust stacks
      for (const side of [-0.46, 0.46]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.35, 8), matGunmetal);
        pipe.position.set(side, 1.52, -1.45);
        pipe.rotation.x = -0.22;
        body.add(pipe);
      }

      // 4 oversized off-road tires on gold-amber rims
      for (const wz of [-1.22, 1.15]) {
        for (const side of [-0.96, 0.96]) {
          const w = buildWheelMesh(0.66, 0.44, matRubber, matIndustrialAmber);
          w.position.set(side, 0.66, wz);
          body.add(w);
          wheels.push(w);
        }
      }

      // Roof survival pack + Twin-Barrel Heavy Autocannon Turret (part_02)
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.35, 0.75), matWoodCrate);
      pack.position.set(0, 2.02, -0.52);
      body.add(pack);

      const autocannon = buildTwinAutocannonTurret(matGunmetal, matNomadOrange);
      autocannon.scale.setScalar(0.78);
      autocannon.position.set(0, 1.88, -0.05);
      body.add(autocannon);

      const leds = attachVehicleLedSystem(body, {
        frontZ: 1.86,
        rearZ: -1.32,
        ledY: 1.12,
        rearY: 1.05,
        widthX: 0.56,
        strobePos: [0, 2.28, -0.55],
        strobeColor: 0xff9b1c,
        beamLength: 6.8,
        beamRadius: 1.32,
        withSpotLight: true,
        strobePhase: 1.5,
      });

      return {
        leds,
        doorController: createDoorHatchController(hinges),
        seatAnchors: [
          { role: 'driver', localPos: [-0.28, 1.36, -0.2], localYaw: 0, pose: 'driver' },
          { role: 'copilot', localPos: [0.28, 1.36, -0.2], localYaw: -0.12, pose: 'copilot' },
        ],
        customAnimate: (elapsed) => {
          autocannon.rotation.y = Math.sin(elapsed * 0.78) * 0.62;
        },
      };
    },
    [
      [27.5, -19.5],
      [19.5, -12.0],
      [22.0, 7.5],
      [31.5, -6.0],
    ],
    3.6,
  );

  // 10. Ironclad Boiler Dreadnought ("Behemoth") — Toothed Prow + Riveted Boiler + Gun Tank + Rear Propeller Turbine
  registerVehicle(
    'ironclad-behemoth',
    'combat',
    -26.5,
    18.5,
    -0.25,
    [2.1, 3.5],
    2.0,
    0.95,
    0.36,
    (body, wheels) => {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.48, 4.9), matRubber);
      frame.position.set(0, 0.45, 0);
      body.add(frame);

      // 6 iron bogie roadwheels on flanks
      for (const wz of [-1.65, -0.5, 0.75, 1.75]) {
        for (const side of [-0.92, 0.92]) {
          const w = buildWheelMesh(0.36, 0.24, matGunmetal, matBrass);
          w.position.set(side, 0.36, wz);
          body.add(w);
          wheels.push(w);
        }
      }

      // Sloped toothed front prow armor
      const prow = new THREE.Mesh(new THREE.BoxGeometry(1.92, 1.02, 1.35), matBoilerOlive);
      prow.position.set(0, 0.88, 2.22);
      prow.rotation.x = 0.32;
      prow.castShadow = true;
      body.add(prow);

      // Massive horizontal riveted boiler drum
      const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 2.75, 14), matBrass);
      boiler.rotation.x = Math.PI / 2;
      boiler.position.set(0, 1.36, 0.78);
      boiler.castShadow = true;
      body.add(boiler);

      // Stacked supply crates on flank
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.65, 1.15), matWoodCrate);
      crate.position.set(1.02, 0.96, -0.65);
      body.add(crate);

      // Armored conning tower + glazed commander bridge + hatch + searchlight pod + long Gun Tank cannon
      const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, 0.85, 10), matBoilerOlive);
      cupola.position.set(0, 1.98, -0.45);
      cupola.castShadow = true;
      body.add(cupola);

      addOpticalCabGlass(body, 1.18, 0.58, 1.02, 0, 2.48, -0.45);

      const hatchWell = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 12), matRubber);
      hatchWell.position.set(0, 2.74, -0.45);
      body.add(hatchWell);

      const hatchRim = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.065, 8, 16), matBrass);
      hatchRim.rotation.x = Math.PI / 2;
      hatchRim.position.set(0, 2.81, -0.45);
      body.add(hatchRim);

      const hinges: DoorHingeSpec[] = [];
      const hatchLidPivot = new THREE.Group();
      hatchLidPivot.position.set(0, 2.81, -0.88);
      const hatchLid = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.07, 12), matBrass);
      hatchLid.position.set(0, 0.04, 0.42);
      hatchLidPivot.add(hatchLid);
      body.add(hatchLidPivot);
      hinges.push({ pivot: hatchLidPivot, axis: 'x', closedAngle: 0, openAngle: -1.35 });

      const flagNodes: ClothFlagNode[] = [];
      attachBigVehicleFlag(body, -0.78, 1.56, -2.18, flagNodes, false);
      attachBigVehicleFlag(body, 0.78, 1.56, -2.18, flagNodes, true);

      const gunTurret = new THREE.Group();
      gunTurret.position.set(0, 2.25, -0.15);
      body.add(gunTurret);
      const gunTank = buildGunTankCannon(matTealSteel, matGunmetal);
      gunTank.scale.setScalar(0.82);
      gunTurret.add(gunTank);

      // Rear circular shrouded turbine fan cage & spinning brass blades
      const fanRing = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.08, 8, 22), matBrass);
      fanRing.position.set(0, 1.68, -2.55);
      body.add(fanRing);

      const turbineSpin = new THREE.Group();
      turbineSpin.position.set(0, 1.68, -2.55);
      body.add(turbineSpin);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.24, 8), matGunmetal);
      hub.rotation.x = Math.PI / 2;
      turbineSpin.add(hub);
      for (let i = 0; i < 4; i++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.95, 0.06), matBrass);
        blade.rotation.z = (i * Math.PI) / 2;
        blade.position.set(-Math.sin((i * Math.PI) / 2) * 0.48, Math.cos((i * Math.PI) / 2) * 0.48, 0);
        turbineSpin.add(blade);
      }

      const leds = attachVehicleLedSystem(body, {
        frontZ: 2.66,
        rearZ: -2.42,
        ledY: 1.98,
        rearY: 0.72,
        widthX: 0.62,
        strobePos: [0, 2.86, -0.45],
        strobeColor: 0xff3b28,
        beamLength: 6.2,
        beamRadius: 1.25,
        strobePhase: 2.4,
      });

      return {
        leds,
        doorController: createDoorHatchController(hinges),
        flagNodes,
        seatAnchors: [
          { role: 'driver', localPos: [-0.28, 2.28, -0.45], localYaw: 0, pose: 'driver' },
          { role: 'copilot', localPos: [0.3, 2.28, -0.45], localYaw: -0.1, pose: 'copilot' },
          { role: 'watcher', localPos: [-0.78, 0.86, -0.72], localYaw: -0.45, pose: 'watcher' },
          { role: 'watcher', localPos: [0.78, 0.86, -1.42], localYaw: 0.45, pose: 'watcher' },
          { role: 'watcher', localPos: [-0.78, 0.86, -1.68], localYaw: Math.PI * 0.85, pose: 'watcher' },
        ],
        customAnimate: (elapsed) => {
          turbineSpin.rotation.z = elapsed * 8.5;
          gunTurret.rotation.y = Math.sin(elapsed * 0.44) * 0.38;
        },
      };
    },
    [
      [-26.5, 18.5],
      [-22.0, 11.5],
      [-26.0, 3.5],
      [-21.5, 11.5],
    ],
    2.05,
  );

  // 11. Sentinel Gun-Tank APC — Patrol Guard with Gold Rune Crest, Long Gun Tank Cannon & Coaxial Minigun
  registerVehicle(
    'sentinel-guntank-apc',
    'combat',
    6.5,
    -2.5,
    0.85,
    [1.85, 2.6],
    1.45,
    0.88,
    0.45,
    (body, wheels) => {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.72, 3.65), matGunmetal);
      hull.position.set(0, 0.8, 0);
      hull.castShadow = true;
      body.add(hull);

      const glacis = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.56, 0.92), matTealSteel);
      glacis.position.set(0, 0.88, 1.56);
      glacis.rotation.x = 0.42;
      body.add(glacis);

      const runeMat = createAnimeToonMaterial({ map: texCrestRune, gradientMap }, mistUniforms);
      for (const side of [-1, 1]) {
        const crest = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), runeMat);
        crest.position.set(side * 0.89, 0.86, 0.1);
        crest.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        body.add(crest);
      }

      for (const wz of [-1.25, 0.0, 1.25]) {
        for (const side of [-0.94, 0.94]) {
          const w = buildWheelMesh(0.45, 0.34, matRubber, matTealSteel);
          w.position.set(side, 0.45, wz);
          body.add(w);
          wheels.push(w);
        }
      }

      const turret = new THREE.Group();
      turret.position.set(0, 1.28, -0.15);
      body.add(turret);

      const turretDome = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.52, 1.35), matTealSteel);
      turretDome.position.y = 0.26;
      turret.add(turretDome);

      addOpticalCabGlass(body, 1.48, 0.56, 0.96, 0, 1.24, 0.98);
      const hinges: DoorHingeSpec[] = [];
      addAnimatedCabDoor(body, -0.88, 0.68, 0.92, 0.08, 0.62, 0.65, matTealSteel, -1, hinges);
      addAnimatedCabDoor(body, 0.88, 0.68, 0.92, 0.08, 0.62, 0.65, matTealSteel, 1, hinges);

      const flagNodes: ClothFlagNode[] = [];
      attachBigVehicleFlag(body, -0.78, 1.18, -1.65, flagNodes, false);

      const mainGun = buildGunTankCannon(matTealSteel, matGunmetal);
      mainGun.scale.setScalar(0.84);
      mainGun.position.set(-0.14, 0.24, 0.28);
      turret.add(mainGun);

      const coaxMini = buildRotaryMinigun(matGunmetal, matBrass);
      coaxMini.group.scale.setScalar(0.82);
      coaxMini.group.position.set(0.46, 0.38, 0.25);
      turret.add(coaxMini.group);

      const leds = attachVehicleLedSystem(body, {
        frontZ: 1.92,
        rearZ: -1.84,
        ledY: 0.92,
        rearY: 0.86,
        widthX: 0.64,
        strobePos: [0, 1.88, -0.15],
        strobeColor: 0xff2233,
        beamLength: 6.0,
        beamRadius: 1.2,
        strobePhase: 3.1,
      });

      return {
        leds,
        doorController: createDoorHatchController(hinges),
        flagNodes,
        seatAnchors: [
          { role: 'driver', localPos: [-0.3, 1.18, 1.02], localYaw: 0, pose: 'driver' },
          { role: 'copilot', localPos: [0.3, 1.18, 1.02], localYaw: -0.1, pose: 'copilot' },
          { role: 'watcher', localPos: [-0.58, 1.18, -1.05], localYaw: -0.45, pose: 'watcher' },
          { role: 'watcher', localPos: [0.58, 1.18, -1.05], localYaw: 0.45, pose: 'watcher' },
          { role: 'watcher', localPos: [0.0, 1.18, -1.48], localYaw: Math.PI, pose: 'watcher' },
        ],
        customAnimate: (elapsed) => {
          turret.rotation.y = Math.sin(elapsed * 0.65) * 0.52;
          coaxMini.cluster.rotation.z = elapsed * 7.2;
        },
      };
    },
    [
      [6.5, -2.5],
      [11.8, 3.0],
      [6.5, -2.5],
    ],
    2.25,
  );

  // =========================================================================
  // C. NEW REFERENCE FLEET (5 AI-Inspired Vehicles with Optical Glass, Doors, & Flags)
  // =========================================================================
  const refOpts = { textures, gradientMap, mistUniforms, isSoftwareGl };

  // 12. The FROG #1 Racing Dune Buggy (2 Seats, Gullwing Canopy Doors)
  registerVehicle(
    'frog-buggy',
    'combat',
    9.5,
    -7.2,
    0.45,
    [1.65, 2.2],
    1.25,
    0.85,
    0.58,
    (body, wheels) => {
      const built = buildFrogBuggyModel(body, refOpts);
      wheels.push(...built.wheels);
      const leds = attachVehicleLedSystem(body, {
        ...built.ledConfig,
        withSpotLight: !isSoftwareGl,
      });
      return {
        leds,
        seatAnchors: built.seatAnchors,
        doorController: built.doorController,
        flagNodes: built.flagNodes,
        customAnimate: built.customAnimate,
      };
    },
    [
      [9.5, -7.2],
      [1.5, -4.0],
      [-10.0, -4.5],
      [1.5, -4.0],
    ],
    3.2,
  );

  // 13. Solaris Cyber Interceptor (2 Seats, Split-Canopy Gullwing Hatches)
  registerVehicle(
    'solaris-interceptor',
    'combat',
    44.0,
    12.0,
    -1.2,
    [1.75, 2.65],
    1.45,
    0.88,
    0.48,
    (body, wheels) => {
      const built = buildSolarisInterceptorModel(body, refOpts);
      wheels.push(...built.wheels);
      const leds = attachVehicleLedSystem(body, {
        ...built.ledConfig,
        withSpotLight: !isSoftwareGl,
      });
      return {
        leds,
        seatAnchors: built.seatAnchors,
        doorController: built.doorController,
        flagNodes: built.flagNodes,
        customAnimate: built.customAnimate,
      };
    },
    [
      [44.0, 12.0],
      [62.0, 14.0],
      [50.0, -4.0],
      [32.0, 6.0],
    ],
    3.8,
  );

  // 14. Expedition 4x4 Tactical Van Rig (5 Seats, Side Doors, Dynamic Flags)
  registerVehicle(
    'expedition-4x4-rig',
    'combat',
    -32.0,
    11.5,
    0.95,
    [2.1, 3.1],
    1.7,
    0.95,
    0.64,
    (body, wheels) => {
      const built = buildExpedition4x4Model(body, refOpts);
      wheels.push(...built.wheels);
      const leds = attachVehicleLedSystem(body, {
        ...built.ledConfig,
        withSpotLight: true,
      });
      return {
        leds,
        seatAnchors: built.seatAnchors,
        doorController: built.doorController,
        flagNodes: built.flagNodes,
        customAnimate: built.customAnimate,
      };
    },
    [
      [-32.0, 11.5],
      [-58.0, 12.0],
      [-42.0, 4.0],
      [-18.0, 12.5],
    ],
    2.7,
  );

  // 15. Valkyrie Cyber Superbike (2 Seats, Aero Canopy Hinge)
  registerVehicle(
    'valkyrie-superbike',
    'combat',
    -36.0,
    -52.0,
    1.55,
    [1.2, 1.9],
    1.15,
    0.4,
    0.46,
    (body, wheels) => {
      const built = buildValkyrieSuperbikeModel(body, refOpts);
      wheels.push(...built.wheels);
      const leds = attachVehicleLedSystem(body, {
        ...built.ledConfig,
        withSpotLight: !isSoftwareGl,
      });
      return {
        leds,
        seatAnchors: built.seatAnchors,
        doorController: built.doorController,
        flagNodes: built.flagNodes,
        customAnimate: built.customAnimate,
      };
    },
    [
      [-36.0, -52.0],
      [-54.0, -52.0],
      [-42.0, -56.0],
      [-14.0, -54.0],
    ],
    4.1,
  );

  // 16. Aegis 6x6 Heavy Siege Tank (5 Seats, Crew Hatches, Dynamic War Flags)
  registerVehicle(
    'aegis-6x6-tank',
    'combat',
    -20.0,
    15.0,
    0.35,
    [2.45, 3.65],
    1.95,
    1.08,
    0.58,
    (body, wheels) => {
      const built = buildAegis6x6TankModel(body, refOpts);
      wheels.push(...built.wheels);
      const leds = attachVehicleLedSystem(body, {
        ...built.ledConfig,
        withSpotLight: true,
      });
      return {
        leds,
        seatAnchors: built.seatAnchors,
        doorController: built.doorController,
        flagNodes: built.flagNodes,
        customAnimate: built.customAnimate,
      };
    },
    [
      [-20.0, 15.0],
      [-8.0, 13.0],
      [16.0, 12.5],
      [24.0, 14.0],
      [-2.0, 12.5],
    ],
    2.2,
  );

  const setVehicleSelected = (id: string, selected: boolean) => {
    const v = vehicles.find((item) => item.id === id);
    if (!v) return;
    v.selected = selected;
    v.selectionRing.visible = selected;
  };

  const issueVehicleMoveOrder = (id: string, targetX: number, targetZ: number) => {
    const v = vehicles.find((item) => item.id === id);
    if (!v || v.destroyed) return;
    v.manualOrder = {
      x: Math.max(-WORLD_PLAY_HALF_EXTENT, Math.min(WORLD_PLAY_HALF_EXTENT, targetX)),
      z: Math.max(-WORLD_PLAY_HALF_EXTENT, Math.min(WORLD_PLAY_HALF_EXTENT, targetZ)),
    };
    v.commandMode = 'move';
  };

  const setVehicleHold = (id: string) => {
    const v = vehicles.find((item) => item.id === id);
    if (!v) return;
    v.manualOrder = null;
    v.commandMode = 'hold';
  };

  const resumeVehiclePatrol = (id: string) => {
    const v = vehicles.find((item) => item.id === id);
    if (!v || v.destroyed) return;
    v.manualOrder = null;
    v.commandMode = v.waypoints && v.waypoints.length > 1 && v.speed > 0 ? 'patrol' : 'hold';
  };

  const resetAllVehicles = () => {
    for (const v of vehicles) {
      v.seatController.clearPassengers();
      v.hp = v.maxHp;
      v.destroyed = false;
      v.burning = false;
      v.burnFlashTimer = 0;
      v.burnFlameGroup.visible = false;
      v.x = v.spawnX;
      v.z = v.spawnZ;
      v.facing = v.spawnFacing;
      v.waypointIdx = v.waypoints && v.waypoints.length > 1 ? 1 : 0;
      v.manualOrder = null;
      v.commandMode = v.waypoints && v.waypoints.length > 1 && v.speed > 0 ? 'patrol' : 'hold';
      const p = computeVehicleTerrainPose(v.x, v.z, v.facing, v.halfWheelBase, v.halfTrack);
      v.root.position.set(v.x, p.y, v.z);
      v.root.rotation.y = v.facing;
      v.bodyTilt.rotation.x = p.pitch;
      v.bodyTilt.rotation.z = p.roll;
    }
  };

  const update = (
    dt: number,
    elapsed: number,
    timeOfDay: TimeOfDayKind,
    windSpeedMps = 8,
    gustPulse = 0,
  ) => {
    for (const v of vehicles) {
      v.doorController.update(dt);
      if (v.flagNodes.length > 0) {
        updateClothFlagNodes(v.flagNodes, v.facing, elapsed, windSpeedMps, gustPulse);
      }

      if (v.burnFlashTimer > 0) {
        v.burnFlashTimer = Math.max(0, v.burnFlashTimer - dt);
        v.burning = v.destroyed || v.burnFlashTimer > 0;
      } else {
        v.burning = v.destroyed;
      }
      v.burnFlameGroup.visible = v.burning;
      if (v.burning) {
        v.burnFlameGroup.children.forEach((child, idx) => {
          const s = 0.85 + Math.sin(elapsed * 12.0 + idx * 1.9) * 0.25;
          child.scale.set(1, s, 1);
        });
      }

      let movedDist = 0;

      if (!v.destroyed && v.commandMode === 'move' && v.manualOrder) {
        const dx = v.manualOrder.x - v.x;
        const dz = v.manualOrder.z - v.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 0.65) {
          v.manualOrder = null;
          v.commandMode = 'hold';
        } else {
          const driveSpeed = Math.max(2.35, v.speed);
          const step = Math.min(dist, driveSpeed * dt);
          const nextX = v.x + (dx / dist) * step;
          const nextZ = v.z + (dz / dist) * step;

          // Keep land vehicles out of deep river/lake channel unless crossing any of the 3 bridges
          const onBridge = Boolean(getBridgeAt(nextX, nextZ, 0.8, 0.2));
          if (!isInWater(nextX, nextZ) || onBridge) {
            v.x = nextX;
            v.z = nextZ;
            movedDist = step;
          } else {
            // Stop cleanly at shoreline
            v.manualOrder = null;
            v.commandMode = 'hold';
          }

          const desiredYaw = Math.atan2(dx, dz);
          let diff = desiredYaw - v.facing;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          v.facing += diff * Math.min(1, dt * 5.2);
        }
      } else if (
        !v.destroyed &&
        v.commandMode === 'patrol' &&
        v.waypoints &&
        v.waypoints.length > 1 &&
        v.speed > 0
      ) {
        const target = v.waypoints[v.waypointIdx];
        const dx = target[0] - v.x;
        const dz = target[1] - v.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 0.6) {
          v.waypointIdx = (v.waypointIdx + 1) % v.waypoints.length;
        } else {
          const step = Math.min(dist, v.speed * dt);
          v.x += (dx / dist) * step;
          v.z += (dz / dist) * step;
          movedDist = step;

          const desiredYaw = Math.atan2(dx, dz);
          let diff = desiredYaw - v.facing;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          v.facing += diff * Math.min(1, dt * 4.5);
        }
      }

      if (movedDist > 0) {
        const pose = computeVehicleTerrainPose(
          v.x,
          v.z,
          v.facing,
          v.halfWheelBase,
          v.halfTrack,
        );
        v.root.position.set(v.x, pose.y, v.z);
        v.root.rotation.y = v.facing;
        v.bodyTilt.rotation.x = pose.pitch;
        v.bodyTilt.rotation.z = pose.roll;

        const spinDelta = movedDist / Math.max(0.2, v.wheelRadius);
        for (const w of v.wheels) {
          w.rotation.x += spinDelta;
        }
      }

      if (v.selected) {
        const ringPulse = 1 + Math.sin(elapsed * 5.2) * 0.04;
        v.selectionRing.scale.setScalar(ringPulse);
      }

      // Dynamic LED white front headlights, red rear taillights, and beacon pulse scaled by time of day
      const pulse = Math.sin(elapsed * 4.8 + v.leds.strobePhase) * 0.5 + 0.5;
      const ledState = getVehicleLedIntensities(timeOfDay, pulse);
      const aliveScale = v.destroyed ? 0.08 : 1;
      v.leds.frontMat.emissiveIntensity = ledState.frontWhite * aliveScale;
      v.leds.rearMat.emissiveIntensity = ledState.rearRed * aliveScale;
      v.leds.strobeMat.emissiveIntensity = ledState.amberStrobe * (v.destroyed ? 0.15 : 1);
      v.leds.beamMat.opacity = v.destroyed ? 0 : ledState.beamOpacity;
      if (v.leds.spotLight) {
        v.leds.spotLight.intensity = v.destroyed
          ? 0
          : timeOfDay === 'night'
            ? 18.5
            : timeOfDay === 'morning'
              ? 7.5
              : 1.5;
      }

      if (!v.destroyed) {
        v.customAnimate(elapsed, dt, movedDist);
      }
      v.seatController.updateAnimations(
        elapsed,
        !v.destroyed && (movedDist > 0.001 || v.commandMode === 'patrol'),
      );
    }
  };

  const dispose = () => {
    for (const t of localTextures) {
      t.dispose();
    }
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  };

  return {
    group,
    vehicles,
    setVehicleSelected,
    issueVehicleMoveOrder,
    setVehicleHold,
    resumeVehiclePatrol,
    resetAllVehicles,
    update,
    dispose,
  };
}
