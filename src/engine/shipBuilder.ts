import * as THREE from 'three';
import {
  computeFlagPhysicsParams,
  computeFlagWeathervaneYaw,
  computeGalleonKinematics,
  computeShipKinematics,
  computeWaterWaveHeight,
  getRiverCenterX,
  getWaterHalfWidth,
  isInWater,
} from './simulation';
import type { ProceduralTexturePack } from './textures';
import {
  createAnimeToonMaterial,
  type MistUniforms,
} from './toonMaterials';
import { clampBoatWaterTarget, type UnitCommandMode } from './rtsSelection';
import { attachTransportSeats, type TransportSeatController } from './vehicleSeats';

export interface ShipMuzzleWorld {
  origin: THREE.Vector3;
  outward: THREE.Vector3;
}

export interface BuiltShip {
  group: THREE.Group;
  hitTargets: THREE.Object3D[];
  seatController: TransportSeatController;
  getCameraFacingSide: (cameraWorldPos: THREE.Vector3) => -1 | 1;
  getBroadsideMuzzles: (side: -1 | 1) => ShipMuzzleWorld[];
  triggerCannonRecoil: (side: -1 | 1) => void;
  setSelected: (selected: boolean) => void;
  setSailOrder: (x: number, z: number) => void;
  setHoldPosition: () => void;
  resumePatrol: () => void;
  getCommandState: () => { commandMode: UnitCommandMode; x: number; z: number };
  update: (elapsed: number, windSpeedMps: number, gustPulse: number, dt?: number) => void;
}

function createVesselSelectionRing(radiusInner: number, radiusOuter: number): THREE.Mesh {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(radiusInner, radiusOuter, 44),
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
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.24;
  ring.visible = false;
  return ring;
}

function sampleVesselWaves(
  x: number,
  z: number,
  yaw: number,
  elapsed: number,
  windSpeedMps: number,
  gustPulse: number,
  turnSteer: number,
): { y: number; pitch: number; roll: number; sailBillow: number } {
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const halfLen = 4.5;
  const halfBeam = 1.42;
  const hBow = computeWaterWaveHeight(x + sinY * halfLen, z + cosY * halfLen, elapsed, windSpeedMps);
  const hStern = computeWaterWaveHeight(x - sinY * halfLen, z - cosY * halfLen, elapsed, windSpeedMps);
  const hPort = computeWaterWaveHeight(x + cosY * halfBeam, z - sinY * halfBeam, elapsed, windSpeedMps);
  const hStbd = computeWaterWaveHeight(x - cosY * halfBeam, z + sinY * halfBeam, elapsed, windSpeedMps);
  const hCenter = (hBow + hStern + hPort + hStbd) * 0.25;

  const effectiveWind = Math.max(2.0, windSpeedMps + gustPulse * 12.0);
  const wavePitch = Math.atan2(hStern - hBow, halfLen * 2) * 0.85;
  const waveRoll = Math.atan2(hStbd - hPort, halfBeam * 2) * 0.65;
  const sailBillow = Math.min(1.45, 0.72 + effectiveWind * 0.025 + gustPulse * 0.28);

  return {
    y: hCenter - 0.08,
    pitch: wavePitch + Math.sin(elapsed * 1.45) * 0.018,
    roll: waveRoll + turnSteer * 0.14 + Math.sin(elapsed * 2.1) * 0.02,
    sailBillow,
  };
}

export interface ClothFlagNode {
  mesh: THREE.Mesh;
  basePositions: Float32Array;
  width: number;
  phaseOffset: number;
  flutterScale: number;
}

export function createClothFlagMesh(
  width: number,
  height: number,
  segsX: number,
  segsY: number,
  map: THREE.CanvasTexture,
  gradientMap: THREE.DataTexture,
  mistUniforms: MistUniforms,
  phaseOffset: number,
  flutterScale: number,
  transparent = false,
): ClothFlagNode {
  const geo = new THREE.PlaneGeometry(width, height, segsX, segsY);
  geo.translate(width * 0.5, 0, 0); // anchor hoist at x = 0
  const mat = createAnimeToonMaterial(
    {
      map,
      color: 0xffffff,
      gradientMap,
      side: THREE.DoubleSide,
      transparent,
      alphaTest: transparent ? 0.25 : 0,
    },
    mistUniforms,
    { rimColor: 0xffffff, rimStrength: 0.26, inkStrength: 0.16 },
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.y = Math.PI * 0.5 + 0.22;
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  return {
    mesh,
    basePositions: Float32Array.from(posAttr.array as Float32Array),
    width,
    phaseOffset,
    flutterScale,
  };
}

export function updateClothFlagNodes(
  flags: ReadonlyArray<ClothFlagNode>,
  boatYaw: number | null,
  elapsed: number,
  windSpeedMps: number,
  gustPulse: number,
): void {
  const fp = computeFlagPhysicsParams(windSpeedMps, gustPulse);
  for (const f of flags) {
    if (boatYaw !== null) {
      f.mesh.rotation.y = computeFlagWeathervaneYaw(
        boatYaw,
        elapsed,
        windSpeedMps,
        gustPulse,
        f.phaseOffset,
      );
    } else {
      const worldWindBlowAngle = Math.atan2(0.55, 0.85);
      const swirl =
        Math.sin(elapsed * (3.0 + windSpeedMps * 0.14) + f.phaseOffset) *
        (0.06 + Math.min(0.16, windSpeedMps * 0.005 + gustPulse * 0.12));
      f.mesh.rotation.y = -worldWindBlowAngle + swirl;
    }

    const posAttr = f.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const base = f.basePositions;
    const count = posAttr.count;
    for (let i = 0; i < count; i++) {
      const bx = base[i * 3];
      const by = base[i * 3 + 1];
      const u = Math.max(0, Math.min(1, bx / f.width));
      const phase = elapsed * fp.waveSpeed - u * fp.waveFreq + f.phaseOffset;
      const primaryWave = Math.sin(phase);
      const harmonic =
        Math.sin(phase * 1.85 + by * 2.6) * 0.34 +
        Math.cos(phase * 2.7 - u * 4.2) * 0.14;
      const env = Math.pow(u, 1.15);

      const xScaled = bx * fp.extensionX;
      const yDroop =
        by - fp.droopY * Math.pow(u, 1.45) + Math.cos(phase * 0.88) * 0.035 * env;
      const zWave = (primaryWave + harmonic) * fp.flutterAmp * f.flutterScale * env;

      posAttr.setXYZ(i, xScaled, yDroop, zWave);
    }
    posAttr.needsUpdate = true;
    f.mesh.geometry.computeVertexNormals();
  }
}

interface BillowedSailNode {
  mesh: THREE.Mesh;
  baseBillowZ: number;
}

/**
 * Generates an 18th-century 74-gun Ship-of-the-Line curved wooden hull
 * extending from stern (z = -5.4) to bow (z = +5.6) with authentic tumblehome cross-sections.
 */
function createSculptedHullGeometry(): THREE.BufferGeometry {
  const zSegs = 28;
  const vSegs = 12; // 0 = keel bottom, vSegs = upper rail
  const halfLen = 5.5;
  const beamMax = 1.48;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const hullSection = (t: number, v: number, side: number): [number, number, number] => {
    // t: 0 = stern (-Z), 1 = bow (+Z)
    const z = -halfLen + t * (halfLen * 2);

    // Beam envelope: wide flared stern transom (0.62), swelling midships (1.0), sharp curved bow (0.04)
    let beamNorm: number;
    if (t < 0.28) {
      const k = t / 0.28;
      beamNorm = 0.56 + 0.44 * Math.sin(k * Math.PI * 0.5);
    } else if (t < 0.72) {
      beamNorm = 1.0 - Math.pow((t - 0.5) / 0.25, 2) * 0.04;
    } else {
      const k = (t - 0.72) / 0.28;
      beamNorm = 0.96 * Math.pow(Math.cos(k * Math.PI * 0.48), 0.75);
    }

    // Sheer deck elevation: higher aft poop/quarterdeck, lowest waist midships, rising forecastle bow
    const aftRise = Math.pow(Math.max(0, 1 - t / 0.36), 1.65) * 0.68;
    const foreRise = Math.pow(Math.max(0, (t - 0.66) / 0.34), 1.55) * 0.44;
    const topY = 1.32 + aftRise + foreRise;
    const keelY = -0.68 + Math.pow(Math.max(0, (t - 0.8) / 0.2), 1.8) * 0.45 + Math.pow(Math.max(0, (0.12 - t) / 0.12), 1.5) * 0.22;

    // Cross-sectional profile from keel (v=0) -> bilge (v=0.35) -> widest wale (v=0.58) -> tumblehome rail (v=1)
    let widthProfile: number;
    let y: number;
    if (v <= 0.42) {
      const kv = v / 0.42;
      widthProfile = Math.sin(kv * Math.PI * 0.5);
      y = keelY + (topY * 0.45 - keelY) * (1 - Math.cos(kv * Math.PI * 0.5));
    } else {
      const kv = (v - 0.42) / 0.58;
      // Classic Georgian tumblehome narrows inward toward upper rail, less so at transom
      const tumble = (0.19 - Math.max(0, 0.22 - t) * 0.45) * kv;
      widthProfile = Math.max(0.18, 1.0 - tumble);
      y = keelY + (topY * 0.45 - keelY) + (topY - (keelY + (topY * 0.45 - keelY))) * kv;
    }

    // Rake bow & stern slightly in Z near keel
    const bowRake = t > 0.85 ? (v - 0.3) * 0.32 * ((t - 0.85) / 0.15) : 0;
    const sternRake = t < 0.1 ? -(v - 0.2) * 0.28 * ((0.1 - t) / 0.1) : 0;

    const x = side * beamMax * beamNorm * widthProfile;
    return [x, y, z + bowRake + sternRake];
  };

  // Build port (-1) and starboard (+1) hull shells
  for (const side of [-1, 1]) {
    const baseVertex = positions.length / 3;
    for (let zi = 0; zi <= zSegs; zi++) {
      const t = zi / zSegs;
      for (let vi = 0; vi <= vSegs; vi++) {
        const v = vi / vSegs;
        const [x, y, z] = hullSection(t, v, side);
        positions.push(x, y, z);
        uvs.push(t, v);
      }
    }
    const stride = vSegs + 1;
    for (let zi = 0; zi < zSegs; zi++) {
      for (let vi = 0; vi < vSegs; vi++) {
        const a = baseVertex + zi * stride + vi;
        const b = baseVertex + (zi + 1) * stride + vi;
        const c = baseVertex + zi * stride + (vi + 1);
        const d = baseVertex + (zi + 1) * stride + (vi + 1);
        if (side === 1) {
          indices.push(a, c, d);
          indices.push(a, d, b);
        } else {
          indices.push(a, d, c);
          indices.push(a, b, d);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a curved wooden deck surface fitting cleanly inside the hull beam.
 */
function createDeckGeometry(tStart: number, tEnd: number, yOffset: number): THREE.BufferGeometry {
  const halfLen = 5.42;
  const beamMax = 1.24;
  const zSegs = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= zSegs; i++) {
    const t = tStart + (tEnd - tStart) * (i / zSegs);
    const z = -halfLen + t * (halfLen * 2);
    let beamNorm: number;
    if (t < 0.28) {
      beamNorm = 0.54 + 0.44 * Math.sin((t / 0.28) * Math.PI * 0.5);
    } else if (t < 0.72) {
      beamNorm = 0.96;
    } else {
      beamNorm = 0.94 * Math.pow(Math.cos(((t - 0.72) / 0.28) * Math.PI * 0.48), 0.8);
    }
    const aftRise = Math.pow(Math.max(0, 1 - t / 0.36), 1.65) * 0.68;
    const foreRise = Math.pow(Math.max(0, (t - 0.66) / 0.34), 1.55) * 0.44;
    const y = 1.02 + aftRise + foreRise + yOffset;
    const w = beamMax * beamNorm;

    positions.push(-w, y, z, 0, y + 0.04, z, w, y, z);
    uvs.push(0, (i / zSegs) * 4, 0.5, (i / zSegs) * 4, 1, (i / zSegs) * 4);
  }

  for (let i = 0; i < zSegs; i++) {
    const r0 = i * 3;
    const r1 = (i + 1) * 3;
    indices.push(r0, r1, r1 + 1, r0, r1 + 1, r0 + 1);
    indices.push(r0 + 1, r1 + 1, r1 + 2, r0 + 1, r1 + 2, r0 + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a billowed trapezoidal square sail with arched foot (roach)
 * bulging gracefully forward (+Z) in the sailing wind.
 */
function createBillowedSailGeometry(
  topWidth: number,
  bottomWidth: number,
  height: number,
  billowDepth: number,
  segsX = 10,
  segsY = 8,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1, height, segsX, segsY);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i); // -0.5 .. +0.5
    const y = pos.getY(i); // -height/2 .. +height/2
    const v = Math.max(0, Math.min(1, (y + height * 0.5) / height)); // 0 = bottom, 1 = top
    const widthAtY = THREE.MathUtils.lerp(bottomWidth, topWidth, v);
    const uNorm = Math.max(0, Math.min(1, nx + 0.5)); // 0 .. 1

    // Curved bottom roach arch so yard below & deck remain cleanly framed
    const archLift = (1 - v) * (1 - Math.pow(nx * 2, 2)) * height * 0.09;
    // Parabolic wind belly peaking near center-upper third of sail
    const belly = Math.sin(uNorm * Math.PI) * Math.sin(Math.pow(v, 0.85) * Math.PI) * billowDepth;
    pos.setXYZ(i, nx * widthAtY, y + archLift, belly);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a wind-filled triangular jib / staysail stretching from fore-lower stay to aft peak.
 */
function createTriangularSailGeometry(
  width: number,
  height: number,
  billowDepth: number,
): THREE.BufferGeometry {
  const segsU = 8;
  const segsV = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segsV; iv++) {
    const v = iv / segsV; // 0 = lower foot, 1 = aft top peak attached to mast
    const zLead = THREE.MathUtils.lerp(width * 0.5, -width * 0.48, v); // angled forestay leading edge
    const zAft = THREE.MathUtils.lerp(-width * 0.42, -width * 0.48, v); // aft leech edge
    for (let iu = 0; iu <= segsU; iu++) {
      const u = iu / segsU; // 0 = luff stay, 1 = aft leech
      const z = THREE.MathUtils.lerp(zLead, zAft, u);
      const yFoot = -height * 0.45 + Math.sin(u * Math.PI * 0.6) * height * 0.14;
      const y = THREE.MathUtils.lerp(yFoot, height * 0.52, v);
      const belly = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * billowDepth * (1 - v * 0.45);
      positions.push(belly, y, z);
      uvs.push(u, v);
    }
  }
  const stride = segsU + 1;
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * stride + iu;
      const b = iv * stride + (iu + 1);
      const c = (iv + 1) * stride + iu;
      const d = (iv + 1) * stride + (iu + 1);
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the 3-masted 74-gun Ship of the Line ("HMS Gorgo") with Georgian striped broadsides,
 * twin cannon tiers, gilded bow figurehead, flared lantern stern, standing rigging & shrouds,
 * 14 dynamic billowed sails, V-shaped water wake, and 3 real-time physics-driven naval flags.
 */
export function buildShipOfTheLine(
  textures: ProceduralTexturePack,
  gradientMap: THREE.DataTexture,
  mistUniforms: MistUniforms,
): BuiltShip {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';

  // Materials integrated with MistUniforms + toon cel shading
  const hullMat = createAnimeToonMaterial(
    {
      map: textures.shipHullMap,
      bumpMap: textures.woodBump,
      bumpScale: 0.03,
      color: 0xffffff,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xd4e6f8, rimStrength: 0.22, inkStrength: 0.35 },
  );

  const deckMat = createAnimeToonMaterial(
    {
      map: textures.woodMap,
      bumpMap: textures.woodBump,
      bumpScale: 0.04,
      color: 0xc8ae84,
      gradientMap,
    },
    mistUniforms,
    { rimStrength: 0.16, inkStrength: 0.25 },
  );

  const darkWoodMat = createAnimeToonMaterial(
    {
      map: textures.woodMap,
      color: 0x3b2c20,
      gradientMap,
    },
    mistUniforms,
    { rimStrength: 0.18, inkStrength: 0.32 },
  );

  const mastWoodMat = createAnimeToonMaterial(
    {
      color: 0x9b7748,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xf4e4c2, rimStrength: 0.22, inkStrength: 0.28 },
  );

  const yardMat = createAnimeToonMaterial(
    {
      color: 0x2a2420,
      gradientMap,
    },
    mistUniforms,
    { rimStrength: 0.15, inkStrength: 0.28 },
  );

  const goldMat = createAnimeToonMaterial(
    {
      color: 0xe3b64b,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xfff3c4, rimStrength: 0.42, inkStrength: 0.32 },
  );

  const crimsonMat = createAnimeToonMaterial(
    {
      color: 0x9e252c,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xf5b3b8, rimStrength: 0.28, inkStrength: 0.32 },
  );

  const ironMat = createAnimeToonMaterial(
    {
      color: 0x262b33,
      gradientMap,
    },
    mistUniforms,
    { rimStrength: 0.24, inkStrength: 0.3 },
  );

  const riggingMat = new THREE.MeshBasicMaterial({ color: 0x241d17 });

  const windowGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffdf9e,
    emissive: 0xffa638,
    emissiveIntensity: 0.65,
    roughness: 0.3,
  });

  const sailMat = createAnimeToonMaterial(
    {
      map: textures.sailMap,
      color: 0xfefaf0,
      gradientMap,
      side: THREE.DoubleSide,
    },
    mistUniforms,
    { rimColor: 0xffffff, rimStrength: 0.28, inkStrength: 0.22 },
  );

  // 1. Main Sculpted Hull & Decks
  const hullMesh = new THREE.Mesh(createSculptedHullGeometry(), hullMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  group.add(hullMesh);

  const mainDeck = new THREE.Mesh(createDeckGeometry(0.06, 0.94, 0.0), deckMat);
  mainDeck.receiveShadow = true;
  group.add(mainDeck);

  const quarterDeck = new THREE.Mesh(createDeckGeometry(0.02, 0.34, 0.34), deckMat);
  quarterDeck.receiveShadow = true;
  group.add(quarterDeck);

  const poopDeck = new THREE.Mesh(createDeckGeometry(0.01, 0.16, 0.64), deckMat);
  poopDeck.receiveShadow = true;
  group.add(poopDeck);

  const foreDeck = new THREE.Mesh(createDeckGeometry(0.75, 0.96, 0.28), deckMat);
  foreDeck.receiveShadow = true;
  group.add(foreDeck);

  // 2. Flared Ornate Stern Transom, Quarter Galleries, Lanterns & Rudder
  const sternGroup = new THREE.Group();
  sternGroup.position.set(0, 1.55, -5.42);
  sternGroup.rotation.x = -0.22;

  const transomPanel = new THREE.Mesh(new THREE.BoxGeometry(1.62, 1.38, 0.24), darkWoodMat);
  transomPanel.castShadow = true;
  sternGroup.add(transomPanel);

  // Taffrail gilded arch crown
  const taffrail = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.18, 0.28), goldMat);
  taffrail.position.y = 0.72;
  sternGroup.add(taffrail);

  // Two tiers of multi-paned illuminated stern cabin windows + side quarter galleries
  const paneGeo = new THREE.BoxGeometry(0.2, 0.26, 0.08);
  for (let row = 0; row < 2; row++) {
    for (let col = -2; col <= 2; col++) {
      const pane = new THREE.Mesh(paneGeo, windowGlowMat);
      pane.position.set(col * 0.28, -0.1 + row * 0.42, -0.11);
      sternGroup.add(pane);
    }
  }
  for (const side of [-1, 1]) {
    const qGallery = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.9, 0.78), darkWoodMat);
    qGallery.position.set(side * 0.84, -0.05, 0.3);
    sternGroup.add(qGallery);
    const qWindow = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.45), windowGlowMat);
    qWindow.position.set(side * 0.85, 0.05, 0.24);
    sternGroup.add(qWindow);
  }
  // Center stern poop lantern
  const sternLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.32, 6), windowGlowMat);
  sternLantern.position.set(0, 0.96, -0.06);
  sternGroup.add(sternLantern);
  group.add(sternGroup);

  // Rudder blade beneath sternpost
  const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.15, 0.65), darkWoodMat);
  rudder.position.set(0, 0.08, -5.58);
  group.add(rudder);

  // 3. Crimson & Gold Beakhead Prow + Gilded Lion Figurehead
  const beakGroup = new THREE.Group();
  beakGroup.position.set(0, 1.25, 5.15);
  const trailboard = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.46, 1.35), crimsonMat);
  trailboard.position.set(0, -0.05, 0.42);
  trailboard.rotation.x = -0.35;
  beakGroup.add(trailboard);

  const headRail = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 1.25), goldMat);
  headRail.position.set(0, 0.16, 0.45);
  headRail.rotation.x = -0.35;
  beakGroup.add(headRail);

  // Gilded lion figurehead crest
  const figureheadTorso = new THREE.Mesh(new THREE.SphereGeometry(0.21, 8, 8), goldMat);
  figureheadTorso.position.set(0, 0.25, 1.08);
  figureheadTorso.scale.set(0.85, 1.2, 1.15);
  beakGroup.add(figureheadTorso);
  const figureheadHead = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), goldMat);
  figureheadHead.position.set(0, 0.48, 1.22);
  beakGroup.add(figureheadHead);
  group.add(beakGroup);

  // 4. Deck Fittings: Capstan, Grates, Ship's Launch Boat, Helm Wheel
  const grate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 1.45), darkWoodMat);
  grate.position.set(0, 1.16, 1.2);
  group.add(grate);

  const shipBoat = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 1.65, 6), darkWoodMat);
  shipBoat.rotation.x = Math.PI / 2;
  shipBoat.scale.set(1.2, 1.0, 0.55);
  shipBoat.position.set(0, 1.32, 1.2);
  group.add(shipBoat);

  const helmWheel = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.04, 6, 12), darkWoodMat);
  helmWheel.position.set(0, 2.02, -3.9);
  group.add(helmWheel);

  // 5. Twin Tiers of Broadside Cannon Barrels (InstancedMesh) + Local Muzzle Anchors
  const portMuzzles: THREE.Vector3[] = [];
  const starboardMuzzles: THREE.Vector3[] = [];
  const cannonGeo = new THREE.CylinderGeometry(0.042, 0.058, 0.46, 6);
  cannonGeo.rotateZ(Math.PI / 2);
  const cannonInst = new THREE.InstancedMesh(cannonGeo, ironMat, 44);
  const cDummy = new THREE.Object3D();
  let cIdx = 0;
  for (const side of [-1, 1] as const) {
    const list = side === -1 ? portMuzzles : starboardMuzzles;
    for (let i = 0; i < 11; i++) {
      const t = 0.16 + (i / 10) * 0.64;
      const cz = -5.5 + t * 11.0;
      const beamNorm = t < 0.28
        ? 0.56 + 0.44 * Math.sin((t / 0.28) * Math.PI * 0.5)
        : 1.0 - Math.pow((t - 0.5) / 0.25, 2) * 0.04;
      const aftRise = Math.pow(Math.max(0, 1 - t / 0.36), 1.65) * 0.68;
      const foreRise = Math.pow(Math.max(0, (t - 0.66) / 0.34), 1.55) * 0.44;
      const hullHalfW = 1.48 * beamNorm;

      // Lower gun deck barrel
      const lowX = side * (hullHalfW * 0.94 + 0.14);
      const lowY = 0.72 + aftRise * 0.6 + foreRise * 0.5;
      cDummy.position.set(lowX, lowY, cz);
      cDummy.rotation.set(0, 0, side * -0.05);
      cDummy.updateMatrix();
      cannonInst.setMatrixAt(cIdx++, cDummy.matrix);
      list.push(new THREE.Vector3(lowX + side * 0.28, lowY + 0.04, cz));

      // Upper gun deck barrel
      const highX = side * (hullHalfW * 0.87 + 0.14);
      const highY = 1.08 + aftRise * 0.8 + foreRise * 0.7;
      cDummy.position.set(highX, highY, cz + 0.18);
      cDummy.rotation.set(0, 0, side * -0.05);
      cDummy.updateMatrix();
      cannonInst.setMatrixAt(cIdx++, cDummy.matrix);
      list.push(new THREE.Vector3(highX + side * 0.28, highY + 0.04, cz + 0.18));
    }
  }
  cannonInst.instanceMatrix.needsUpdate = true;
  group.add(cannonInst);

  // Broadside Muzzle Flash PointLight & Recoil State
  const flashLight = new THREE.PointLight(0xffae42, 0, 18, 1.4);
  flashLight.position.set(0, 1.4, 0.2);
  group.add(flashLight);

  let recoilRoll = 0;
  let flashStrength = 0;

  // Helper to attach taut dark rigging lines between two ship-local points
  const addRiggingLine = (a: THREE.Vector3, b: THREE.Vector3, radius = 0.014) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 0.05) return;
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 4), riggingMat);
    cyl.position.copy(a).addScaledVector(dir, 0.5);
    cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    group.add(cyl);
  };

  // Helper to register physics-driven flags
  const flags: ClothFlagNode[] = [];
  const createClothFlag = (
    width: number,
    height: number,
    segsX: number,
    segsY: number,
    map: THREE.CanvasTexture,
    pos: THREE.Vector3,
    phaseOffset: number,
    flutterScale: number,
    transparent = false,
  ) => {
    const geo = new THREE.PlaneGeometry(width, height, segsX, segsY);
    geo.translate(width * 0.5, 0, 0); // anchor hoist at x=0
    const mat = createAnimeToonMaterial(
      {
        map,
        color: 0xffffff,
        gradientMap,
        side: THREE.DoubleSide,
        transparent,
        alphaTest: transparent ? 0.25 : 0,
      },
      mistUniforms,
      { rimColor: 0xffffff, rimStrength: 0.25, inkStrength: 0.18 },
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    // Orient flag streaming aft (-Z) and slightly leeward (+X)
    mesh.rotation.y = Math.PI * 0.5 + 0.22;
    group.add(mesh);

    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    flags.push({
      mesh,
      basePositions: Float32Array.from(posAttr.array as Float32Array),
      width,
      phaseOffset,
      flutterScale,
    });
  };

  // Track dynamic billowed sails
  const sails: BillowedSailNode[] = [];
  const yardYaw = 0.16; // Slightly braced yards to catch oblique beam wind like HMS Gorgo

  // 6. Bowsprit + Jib-Boom + 2 Underslung Spritsails
  const bowspritGroup = new THREE.Group();
  bowspritGroup.position.set(0, 1.72, 4.95);
  bowspritGroup.rotation.x = 1.15; // Angled forward (+Z) and upward (~24 deg above water)

  const bowspritSpar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 4.7, 8), mastWoodMat);
  bowspritSpar.position.y = 2.15;
  bowspritSpar.castShadow = true;
  bowspritGroup.add(bowspritSpar);

  // Two spritsail yards & curved canvas spritsails slung cleanly BENEATH bowsprit (+Z in rotated bowsprit frame)
  for (const sp of [
    { yDist: 1.95, wTop: 2.35, wBot: 2.0, h: 1.22, belly: 0.36 },
    { yDist: 3.6, wTop: 1.72, wBot: 1.45, h: 0.95, belly: 0.28 },
  ]) {
    const sYard = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, sp.wTop + 0.3, 6), yardMat);
    sYard.rotation.z = Math.PI / 2;
    sYard.position.set(0, sp.yDist, 0.08);
    bowspritGroup.add(sYard);

    const spritGeo = createBillowedSailGeometry(sp.wTop, sp.wBot, sp.h, sp.belly, 8, 6);
    const spritSail = new THREE.Mesh(spritGeo, sailMat);
    // Hang downward beneath the spar toward water and curve gently forward
    spritSail.position.set(0, sp.yDist - 0.06, sp.h * 0.44 + 0.12);
    spritSail.rotation.x = Math.PI * 0.5 + 0.22;
    spritSail.castShadow = true;
    bowspritGroup.add(spritSail);
    sails.push({ mesh: spritSail, baseBillowZ: 1.0 });
  }
  group.add(bowspritGroup);

  // Bobstay & martingale ropes under bowsprit
  addRiggingLine(new THREE.Vector3(0, 0.65, 5.35), new THREE.Vector3(0, 2.55, 7.05), 0.018);
  addRiggingLine(new THREE.Vector3(0, 0.85, 5.45), new THREE.Vector3(0, 3.35, 8.85), 0.014);

  // 7. Three Full-Rigged Masts (Foremast, Mainmast, Mizzenmast), Fighting Tops, Yards & Square Sails
  interface MastYardSpec {
    y: number;
    yardW: number;
    sailTopW: number;
    sailBotW: number;
    sailH: number;
    belly: number;
  }
  const mastSpecs: Array<{
    name: string;
    z: number;
    baseY: number;
    height: number;
    baseR: number;
    topR: number;
    topPlatforms: number[];
    yards: MastYardSpec[];
  }> = [
    {
      name: 'fore',
      z: 2.75,
      baseY: 1.35,
      height: 7.45,
      baseR: 0.145,
      topR: 0.042,
      topPlatforms: [3.2, 5.45],
      yards: [
        { y: 3.05, yardW: 3.4, sailTopW: 3.1, sailBotW: 2.8, sailH: 1.95, belly: 0.42 },
        { y: 5.2, yardW: 2.75, sailTopW: 2.35, sailBotW: 2.85, sailH: 1.85, belly: 0.38 },
        { y: 6.7, yardW: 1.95, sailTopW: 1.65, sailBotW: 2.15, sailH: 1.35, belly: 0.3 },
      ],
    },
    {
      name: 'main',
      z: -0.35,
      baseY: 1.15,
      height: 9.05,
      baseR: 0.165,
      topR: 0.045,
      topPlatforms: [3.6, 6.25],
      yards: [
        { y: 3.45, yardW: 4.1, sailTopW: 3.7, sailBotW: 3.35, sailH: 2.2, belly: 0.48 },
        { y: 5.95, yardW: 3.25, sailTopW: 2.75, sailBotW: 3.4, sailH: 2.2, belly: 0.44 },
        { y: 7.75, yardW: 2.25, sailTopW: 1.88, sailBotW: 2.45, sailH: 1.55, belly: 0.34 },
      ],
    },
    {
      name: 'mizzen',
      z: -3.25,
      baseY: 1.65,
      height: 6.75,
      baseR: 0.12,
      topR: 0.036,
      topPlatforms: [2.7, 4.75],
      yards: [
        { y: 4.45, yardW: 2.35, sailTopW: 2.0, sailBotW: 2.45, sailH: 1.5, belly: 0.32 },
        { y: 5.85, yardW: 1.7, sailTopW: 1.42, sailBotW: 1.85, sailH: 1.15, belly: 0.25 },
      ],
    },
  ];

  const shroudChannelY = 1.42;
  for (const ms of mastSpecs) {
    const mastPivot = new THREE.Group();
    mastPivot.position.set(0, ms.baseY, ms.z);
    group.add(mastPivot);

    // Tapered mast spar
    const mastPole = new THREE.Mesh(
      new THREE.CylinderGeometry(ms.topR, ms.baseR, ms.height, 8),
      mastWoodMat,
    );
    mastPole.position.y = ms.height * 0.5;
    mastPole.castShadow = true;
    mastPivot.add(mastPole);

    // Gilded mast truck cap
    const truck = new THREE.Mesh(new THREE.SphereGeometry(ms.topR * 1.65, 6, 6), goldMat);
    truck.position.y = ms.height + 0.04;
    mastPivot.add(truck);

    // Dark fighting tops (crow's nests) & standing shrouds fanning down to hull chains
    ms.topPlatforms.forEach((py, pIdx) => {
      const topRadius = pIdx === 0 ? 0.44 : 0.3;
      const crowNest = new THREE.Mesh(new THREE.BoxGeometry(topRadius * 2.1, 0.1, topRadius * 1.7), darkWoodMat);
      crowNest.position.y = py;
      crowNest.castShadow = true;
      mastPivot.add(crowNest);

      // Fan of 4 port & 4 starboard shrouds from lower fighting top down to hull broadside channels
      if (pIdx === 0) {
        const deckChannelX = ms.name === 'mizzen' ? 1.18 : 1.38;
        for (const side of [-1, 1]) {
          for (let s = 0; s < 4; s++) {
            const zOff = (s - 1.5) * 0.34;
            addRiggingLine(
              new THREE.Vector3(side * 0.12, ms.baseY + py - 0.08, ms.z),
              new THREE.Vector3(side * deckChannelX, shroudChannelY, ms.z - 0.35 + zOff),
              0.012,
            );
          }
        }
      } else {
        // Upper topmast shrouds down to lower crow's nest edge
        for (const side of [-1, 1]) {
          for (let s = -1; s <= 1; s += 2) {
            addRiggingLine(
              new THREE.Vector3(side * 0.08, ms.baseY + py, ms.z),
              new THREE.Vector3(side * 0.4, ms.baseY + ms.topPlatforms[0], ms.z + s * 0.16),
              0.01,
            );
          }
        }
      }
    });

    // Yards + billowed cream square sails
    for (const ySpec of ms.yards) {
      const yardGroup = new THREE.Group();
      yardGroup.position.y = ySpec.y;
      yardGroup.rotation.y = yardYaw;

      const yard = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.046, ySpec.yardW, 6),
        yardMat,
      );
      yard.rotation.z = Math.PI / 2;
      yard.castShadow = true;
      yardGroup.add(yard);

      const sailGeo = createBillowedSailGeometry(
        ySpec.sailTopW,
        ySpec.sailBotW,
        ySpec.sailH,
        ySpec.belly,
      );
      const sailMesh = new THREE.Mesh(sailGeo, sailMat);
      sailMesh.position.set(0, -ySpec.sailH * 0.5 - 0.04, 0.06);
      sailMesh.castShadow = true;
      sailMesh.receiveShadow = true;
      yardGroup.add(sailMesh);
      sails.push({ mesh: sailMesh, baseBillowZ: 1.0 });

      // Yard lifts down from masthead
      for (const side of [-1, 1]) {
        addRiggingLine(
          new THREE.Vector3(0, ms.baseY + Math.min(ms.height - 0.15, ySpec.y + 0.95), ms.z),
          new THREE.Vector3(
            Math.cos(yardYaw) * side * (ySpec.yardW * 0.46),
            ms.baseY + ySpec.y,
            ms.z - Math.sin(yardYaw) * side * (ySpec.yardW * 0.46),
          ),
          0.009,
        );
      }

      mastPivot.add(yardGroup);
    }
  }

  // 8. Aft Mizzen Gaff Spanker Sail + Boom (like reference HMS Gorgo stern profile)
  const spankerBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.04, 2.75, 6), yardMat);
  spankerBoom.rotation.x = Math.PI / 2 - 0.06;
  spankerBoom.position.set(0, 2.75, -4.55);
  group.add(spankerBoom);

  const spankerGaff = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.035, 2.35, 6), yardMat);
  spankerGaff.rotation.x = Math.PI / 2 + 0.48;
  spankerGaff.position.set(0, 4.95, -4.25);
  group.add(spankerGaff);

  const spankerGeo = createBillowedSailGeometry(1.95, 2.45, 2.15, 0.28, 8, 6);
  const spankerSail = new THREE.Mesh(spankerGeo, sailMat);
  spankerSail.position.set(0.08, 3.72, -4.35);
  spankerSail.rotation.y = Math.PI * 0.5 - 0.18;
  spankerSail.castShadow = true;
  group.add(spankerSail);
  sails.push({ mesh: spankerSail, baseBillowZ: 1.0 });

  // 9. Triangular Head Jibs & Inter-Mast Staysails + Forestays / Backstays
  const innerJib = new THREE.Mesh(createTriangularSailGeometry(3.2, 4.1, 0.32), sailMat);
  innerJib.position.set(0.04, 4.65, 4.45);
  innerJib.rotation.y = -0.12;
  innerJib.castShadow = true;
  group.add(innerJib);
  sails.push({ mesh: innerJib, baseBillowZ: 1.0 });

  const outerJib = new THREE.Mesh(createTriangularSailGeometry(3.85, 4.55, 0.34), sailMat);
  outerJib.position.set(0.05, 5.1, 5.85);
  outerJib.rotation.y = -0.12;
  outerJib.castShadow = true;
  group.add(outerJib);
  sails.push({ mesh: outerJib, baseBillowZ: 1.0 });

  const mainStaysail = new THREE.Mesh(createTriangularSailGeometry(2.6, 3.05, 0.26), sailMat);
  mainStaysail.position.set(0.05, 6.4, 1.1);
  mainStaysail.rotation.y = -0.14;
  mainStaysail.castShadow = true;
  group.add(mainStaysail);
  sails.push({ mesh: mainStaysail, baseBillowZ: 1.0 });

  // Key longitudinal forestays & backstays connecting bowsprit -> fore -> main -> mizzen -> stern
  addRiggingLine(new THREE.Vector3(0, 3.65, 9.15), new THREE.Vector3(0, 8.5, 2.75), 0.013);
  addRiggingLine(new THREE.Vector3(0, 3.05, 7.65), new THREE.Vector3(0, 6.9, 2.75), 0.013);
  addRiggingLine(new THREE.Vector3(0, 2.4, 5.8), new THREE.Vector3(0, 4.8, 2.75), 0.014);
  addRiggingLine(new THREE.Vector3(0, 8.6, 2.75), new THREE.Vector3(0, 9.95, -0.35), 0.012);
  addRiggingLine(new THREE.Vector3(0, 6.8, 2.75), new THREE.Vector3(0, 7.8, -0.35), 0.012);
  addRiggingLine(new THREE.Vector3(0, 10.0, -0.35), new THREE.Vector3(0, 8.2, -3.25), 0.012);
  addRiggingLine(new THREE.Vector3(0, 8.2, -3.25), new THREE.Vector3(0, 2.25, -5.35), 0.012);
  // Twin aft backstays to stern quarter rails
  for (const side of [-1, 1]) {
    addRiggingLine(new THREE.Vector3(0, 9.8, -0.35), new THREE.Vector3(side * 1.15, 1.65, -2.1), 0.01);
    addRiggingLine(new THREE.Vector3(0, 8.2, 2.75), new THREE.Vector3(side * 1.25, 1.48, 1.2), 0.01);
  }

  // 10. Three Real Physics-Driven Naval Flags (matching HMS Gorgo)
  // A) Union Jack at Foremast Truck (z=2.75, y=8.8)
  createClothFlag(
    1.15,
    0.72,
    12,
    6,
    textures.flagUnionMap,
    new THREE.Vector3(0, 8.92, 2.75),
    0.4,
    1.0,
    false,
  );
  // B) Long White Commissioning Pennant at Mainmast Truck (z=-0.35, y=10.2)
  createClothFlag(
    2.45,
    0.46,
    18,
    4,
    textures.flagPennantMap,
    new THREE.Vector3(0, 10.24, -0.35),
    1.8,
    1.35,
    true,
  );
  // C) White Naval Ensign on Angled Stern Staff (z=-5.75, y=3.35)
  const ensignStaff = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.036, 2.1, 6), mastWoodMat);
  ensignStaff.position.set(0, 2.85, -5.68);
  ensignStaff.rotation.x = -0.34;
  group.add(ensignStaff);
  createClothFlag(
    1.52,
    0.94,
    14,
    7,
    textures.flagEnsignMap,
    new THREE.Vector3(0, 3.55, -5.94),
    3.1,
    1.12,
    false,
  );

  // 11. Dynamic V-Shaped Water Bow Wave & Stern Wake Foam
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xe6f6ff,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const wakeGroup = new THREE.Group();
  const wakePlaneGeo = new THREE.PlaneGeometry(0.95, 6.2);
  wakePlaneGeo.rotateX(-Math.PI / 2);
  for (const side of [-1, 1]) {
    const wakeArm = new THREE.Mesh(wakePlaneGeo, wakeMat);
    wakeArm.position.set(side * 1.45, 0.14, 0.2);
    wakeArm.rotation.y = side * -0.24;
    wakeGroup.add(wakeArm);
  }
  const sternFoamGeo = new THREE.PlaneGeometry(1.15, 4.4);
  sternFoamGeo.rotateX(-Math.PI / 2);
  const sternFoam = new THREE.Mesh(sternFoamGeo, wakeMat);
  sternFoam.position.set(0, 0.12, -7.1);
  wakeGroup.add(sternFoam);
  group.add(wakeGroup);

  const _tmpOutward = new THREE.Vector3();
  const _tmpToCam = new THREE.Vector3();
  const _shipWorldPos = new THREE.Vector3();

  const getCameraFacingSide = (cameraWorldPos: THREE.Vector3): -1 | 1 => {
    group.updateMatrixWorld(true);
    _shipWorldPos.setFromMatrixPosition(group.matrixWorld);
    _tmpToCam.subVectors(cameraWorldPos, _shipWorldPos);
    _tmpOutward.set(1, 0, 0).transformDirection(group.matrixWorld);
    return _tmpOutward.dot(_tmpToCam) >= 0 ? 1 : -1;
  };

  const getBroadsideMuzzles = (side: -1 | 1): ShipMuzzleWorld[] => {
    group.updateMatrixWorld(true);
    const localList = side === -1 ? portMuzzles : starboardMuzzles;
    // Select 4 evenly distributed upper & lower gun-deck muzzles along broadside
    const chosenIndices = [2, 7, 12, 17];
    const outward = new THREE.Vector3(side, 0.08, 0)
      .transformDirection(group.matrixWorld)
      .normalize();
    return chosenIndices.map((idx) => {
      const origin = localList[idx].clone().applyMatrix4(group.matrixWorld);
      return { origin, outward: outward.clone() };
    });
  };

  const triggerCannonRecoil = (side: -1 | 1) => {
    // Recoil leans hull subtly away from the firing broadside and illuminates gunports
    recoilRoll = side * 0.085;
    flashStrength = 1.0;
    flashLight.position.set(side * 2.2, 1.35, 0.25);
    flashLight.intensity = 16.0;
  };

  const selectionRing = createVesselSelectionRing(4.5, 5.25);
  group.add(selectionRing);

  const seatController = attachTransportSeats(
    'ship-gorgo',
    group,
    [
      { role: 'driver', localPos: [0, 1.56, -4.22], localYaw: 0, pose: 'driver' },
      { role: 'copilot', localPos: [-0.72, 1.56, -3.55], localYaw: 0.14, pose: 'copilot' },
      { role: 'watcher', localPos: [0.72, 1.56, -3.55], localYaw: -0.14, pose: 'watcher' },
      { role: 'watcher', localPos: [-0.78, 1.24, 1.4], localYaw: 0.35, pose: 'watcher' },
      { role: 'watcher', localPos: [0.78, 1.24, 1.4], localYaw: -0.35, pose: 'watcher' },
    ],
    gradientMap,
    mistUniforms,
  );

  let commandMode: UnitCommandMode = 'patrol';
  let manualTarget: { x: number; z: number } | null = null;
  let curX = 10.5;
  let curZ = 31.0;
  let curYaw = 0;
  let curSelected = false;

  const setSelected = (selected: boolean) => {
    curSelected = selected;
    selectionRing.visible = selected;
  };

  const setSailOrder = (tx: number, tz: number) => {
    manualTarget = clampBoatWaterTarget(tx, tz, getRiverCenterX, getWaterHalfWidth, true, isInWater);
    commandMode = 'move';
  };

  const setHoldPosition = () => {
    manualTarget = null;
    commandMode = 'hold';
  };

  const resumePatrol = () => {
    manualTarget = null;
    commandMode = 'patrol';
  };

  const getCommandState = () => ({ commandMode, x: curX, z: curZ });

  const update = (
    elapsed: number,
    windSpeedMps: number,
    gustPulse: number,
    dt: number = 0.016,
  ) => {
    recoilRoll *= Math.exp(-5.5 * dt);
    if (flashStrength > 0.005) {
      flashStrength = Math.max(0, flashStrength - dt * 4.2);
      flashLight.intensity = flashStrength * 16.0;
    } else {
      flashLight.intensity = 0;
    }

    let x: number;
    let y: number;
    let z: number;
    let yaw: number;
    let pitch: number;
    let roll: number;
    let forwardSpeed: number;
    let sailBillow: number;

    if (commandMode === 'patrol') {
      const k = computeShipKinematics(elapsed, windSpeedMps, gustPulse);
      x = curX + (k.x - curX) * Math.min(1, dt * 1.8);
      z = curZ + (k.z - curZ) * Math.min(1, dt * 1.8);
      y = k.y;
      yaw = k.yaw;
      pitch = k.pitch;
      roll = k.roll;
      forwardSpeed = k.forwardSpeed;
      sailBillow = k.sailBillow;
      curX = x;
      curZ = z;
      curYaw = yaw;
    } else if (commandMode === 'move' && manualTarget) {
      const dx = manualTarget.x - curX;
      const dz = manualTarget.z - curZ;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.8) {
        manualTarget = null;
        commandMode = 'hold';
        forwardSpeed = 0.2;
        const w = sampleVesselWaves(curX, curZ, curYaw, elapsed, windSpeedMps, gustPulse, 0);
        x = curX;
        z = curZ;
        y = w.y;
        yaw = curYaw;
        pitch = w.pitch;
        roll = w.roll;
        sailBillow = w.sailBillow * 0.72;
      } else {
        const desiredYaw = Math.atan2(dx, dz);
        let diff = desiredYaw - curYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turnStep = diff * Math.min(1, dt * 2.1);
        curYaw += turnStep;

        forwardSpeed = 3.6 + Math.min(1.2, windSpeedMps * 0.08);
        const step = Math.min(dist, forwardSpeed * dt);
        curX += (dx / dist) * step;
        curZ += (dz / dist) * step;

        const w = sampleVesselWaves(curX, curZ, curYaw, elapsed, windSpeedMps, gustPulse, turnStep);
        x = curX;
        z = curZ;
        y = w.y;
        yaw = curYaw;
        pitch = w.pitch;
        roll = w.roll;
        sailBillow = w.sailBillow;
      }
    } else {
      forwardSpeed = 0.25;
      const w = sampleVesselWaves(curX, curZ, curYaw, elapsed, windSpeedMps, gustPulse, 0);
      x = curX;
      z = curZ;
      y = w.y;
      yaw = curYaw;
      pitch = w.pitch;
      roll = w.roll;
      sailBillow = w.sailBillow * 0.72;
    }

    group.position.set(x, y, z);
    group.rotation.set(pitch, yaw, roll + recoilRoll);

    if (curSelected) {
      selectionRing.scale.setScalar(1 + Math.sin(elapsed * 4.5) * 0.03);
    }

    // Subtle rudder turn counter-acting elliptical turn
    rudder.rotation.y = -0.14 + Math.sin(elapsed * 0.4) * 0.06;

    // Breathe sail canvas billow dynamically with wind & gusts
    for (const s of sails) {
      s.mesh.scale.z = s.baseBillowZ * sailBillow;
    }

    // Pulse wake scale & foam opacity with sailing speed
    const speedT = Math.min(1.5, Math.max(0.4, forwardSpeed * 0.85));
    wakeGroup.scale.set(0.92 + speedT * 0.12, 1, 0.85 + speedT * 0.25);
    wakeMat.opacity = 0.22 + Math.min(0.32, speedT * 0.16) + Math.sin(elapsed * 3.8) * 0.04;

    // Real-time weathervaning cloth wave physics on all 3 ship flags
    updateClothFlagNodes(flags, yaw, elapsed, windSpeedMps, gustPulse);
    seatController.updateAnimations(elapsed, forwardSpeed > 0.6);
  };

  return {
    group,
    hitTargets: [hullMesh, sternGroup, ...sails.map((s) => s.mesh)],
    seatController,
    getCameraFacingSide,
    getBroadsideMuzzles,
    triggerCannonRecoil,
    setSelected,
    setSailOrder,
    setHoldPosition,
    resumePatrol,
    getCommandState,
    update,
  };
}

/**
 * Generates a high-castled Renaissance Galleon curved wooden hull
 * featuring a towering aft sterncastle, pronounced waist, and sweeping beakhead prow.
 */
function createGalleonHullGeometry(): THREE.BufferGeometry {
  const zSegs = 28;
  const vSegs = 12;
  const halfLen = 5.1;
  const beamMax = 1.44;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const hullSection = (t: number, v: number, side: number): [number, number, number] => {
    const z = -halfLen + t * (halfLen * 2);

    let beamNorm: number;
    if (t < 0.28) {
      const k = t / 0.28;
      beamNorm = 0.52 + 0.48 * Math.sin(k * Math.PI * 0.5);
    } else if (t < 0.72) {
      beamNorm = 1.0 - Math.pow((t - 0.5) / 0.25, 2) * 0.05;
    } else {
      const k = (t - 0.72) / 0.28;
      beamNorm = 0.95 * Math.pow(Math.cos(k * Math.PI * 0.48), 0.78);
    }

    // Tall steep galleon sterncastle rising strongly aft + raised forecastle at bow
    const aftCastle = Math.pow(Math.max(0, 1 - t / 0.42), 1.45) * 1.15;
    const foreCastle = Math.pow(Math.max(0, (t - 0.7) / 0.3), 1.4) * 0.58;
    const topY = 1.24 + aftCastle + foreCastle;
    const keelY =
      -0.64 +
      Math.pow(Math.max(0, (t - 0.78) / 0.22), 1.7) * 0.48 +
      Math.pow(Math.max(0, (0.14 - t) / 0.14), 1.4) * 0.25;

    let widthProfile: number;
    let y: number;
    if (v <= 0.42) {
      const kv = v / 0.42;
      widthProfile = Math.sin(kv * Math.PI * 0.5);
      y = keelY + (topY * 0.45 - keelY) * (1 - Math.cos(kv * Math.PI * 0.5));
    } else {
      const kv = (v - 0.42) / 0.58;
      const tumble = (0.24 - Math.max(0, 0.2 - t) * 0.42) * kv;
      widthProfile = Math.max(0.18, 1.0 - tumble);
      y = keelY + (topY * 0.45 - keelY) + (topY - (keelY + (topY * 0.45 - keelY))) * kv;
    }

    const bowRake = t > 0.84 ? (v - 0.25) * 0.42 * ((t - 0.84) / 0.16) : 0;
    const sternRake = t < 0.12 ? -(v - 0.18) * 0.38 * ((0.12 - t) / 0.12) : 0;

    return [side * beamMax * beamNorm * widthProfile, y, z + bowRake + sternRake];
  };

  for (const side of [-1, 1]) {
    const baseVertex = positions.length / 3;
    for (let zi = 0; zi <= zSegs; zi++) {
      const t = zi / zSegs;
      for (let vi = 0; vi <= vSegs; vi++) {
        const v = vi / vSegs;
        const [x, y, z] = hullSection(t, v, side);
        positions.push(x, y, z);
        uvs.push(t, v);
      }
    }
    const stride = vSegs + 1;
    for (let zi = 0; zi < zSegs; zi++) {
      for (let vi = 0; vi < vSegs; vi++) {
        const a = baseVertex + zi * stride + vi;
        const b = baseVertex + (zi + 1) * stride + vi;
        const c = baseVertex + zi * stride + (vi + 1);
        const d = baseVertex + (zi + 1) * stride + (vi + 1);
        if (side === 1) {
          indices.push(a, c, d, a, d, b);
        } else {
          indices.push(a, d, c, a, b, d);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the 3-masted Renaissance Galleon ("Wolf's Maw") inspired by the provided 3D Galleon reference:
 * weathered oak hull with crimson upper strakes, stepped high sterncastle & forecastle,
 * lower gunport row, vertical bowsprit spritsail topmast, curved cream-linen sails,
 * ratline shroud rigging, and 4 Frosthold Wolves wind-reactive flags.
 */
export function buildFrostholdGalleon(
  textures: ProceduralTexturePack,
  gradientMap: THREE.DataTexture,
  mistUniforms: MistUniforms,
): BuiltShip {
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';

  const hullMat = createAnimeToonMaterial(
    {
      map: textures.galleonHullMap,
      bumpMap: textures.woodBump,
      bumpScale: 0.035,
      color: 0xffffff,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xffe4c4, rimStrength: 0.22, inkStrength: 0.34 },
  );

  const deckMat = createAnimeToonMaterial(
    {
      map: textures.woodMap,
      bumpMap: textures.woodBump,
      bumpScale: 0.04,
      color: 0xd0b78e,
      gradientMap,
    },
    mistUniforms,
    { rimStrength: 0.16, inkStrength: 0.24 },
  );

  const darkOakMat = createAnimeToonMaterial(
    {
      map: textures.woodMap,
      color: 0x3f2e20,
      gradientMap,
    },
    mistUniforms,
    { rimStrength: 0.18, inkStrength: 0.3 },
  );

  const crimsonTrimMat = createAnimeToonMaterial(
    {
      color: 0x9c322b,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xf7beb8, rimStrength: 0.26, inkStrength: 0.32 },
  );

  const mastWoodMat = createAnimeToonMaterial(
    {
      color: 0x8f6b40,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xf2dfc0, rimStrength: 0.22, inkStrength: 0.28 },
  );

  const yardMat = createAnimeToonMaterial(
    {
      color: 0x2a221c,
      gradientMap,
    },
    mistUniforms,
    { rimStrength: 0.15, inkStrength: 0.26 },
  );

  const goldMat = createAnimeToonMaterial(
    {
      color: 0xdfb454,
      gradientMap,
    },
    mistUniforms,
    { rimColor: 0xfff3c4, rimStrength: 0.4, inkStrength: 0.3 },
  );

  const ironMat = createAnimeToonMaterial(
    {
      color: 0x262930,
      gradientMap,
    },
    mistUniforms,
    { rimStrength: 0.22, inkStrength: 0.3 },
  );

  const sailMat = createAnimeToonMaterial(
    {
      map: textures.sailMap,
      color: 0xf3eee4,
      gradientMap,
      side: THREE.DoubleSide,
    },
    mistUniforms,
    { rimColor: 0xffffff, rimStrength: 0.26, inkStrength: 0.2 },
  );

  const windowGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffdf9e,
    emissive: 0xffa638,
    emissiveIntensity: 0.65,
    roughness: 0.3,
  });

  const riggingMat = new THREE.MeshBasicMaterial({ color: 0x241d17 });

  // 1. Sculpted Galleon Hull & Stepped Castles
  const hullMesh = new THREE.Mesh(createGalleonHullGeometry(), hullMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  group.add(hullMesh);

  const mainDeck = new THREE.Mesh(createDeckGeometry(0.06, 0.94, 0.04), deckMat);
  mainDeck.scale.set(0.95, 1, 0.93);
  mainDeck.receiveShadow = true;
  group.add(mainDeck);

  const quarterDeck = new THREE.Mesh(createDeckGeometry(0.02, 0.38, 0.56), deckMat);
  quarterDeck.scale.set(0.94, 1, 0.93);
  quarterDeck.receiveShadow = true;
  group.add(quarterDeck);

  const poopDeck = new THREE.Mesh(createDeckGeometry(0.01, 0.2, 1.04), deckMat);
  poopDeck.scale.set(0.9, 1, 0.93);
  poopDeck.receiveShadow = true;
  group.add(poopDeck);

  const foreCastleDeck = new THREE.Mesh(createDeckGeometry(0.72, 0.96, 0.38), deckMat);
  foreCastleDeck.scale.set(0.94, 1, 0.93);
  foreCastleDeck.receiveShadow = true;
  group.add(foreCastleDeck);

  // 2. High Stepped Sterncastle Gallery & Brass Stern Lantern + Rudder
  const sternGroup = new THREE.Group();
  sternGroup.position.set(0, 2.02, -5.06);
  sternGroup.rotation.x = -0.24;

  const transomPanel = new THREE.Mesh(new THREE.BoxGeometry(1.56, 1.65, 0.26), darkOakMat);
  transomPanel.castShadow = true;
  sternGroup.add(transomPanel);

  const sternCrestBanner = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.36, 0.28), crimsonTrimMat);
  sternCrestBanner.position.y = 0.56;
  sternGroup.add(sternCrestBanner);

  const taffrail = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.16, 0.3), goldMat);
  taffrail.position.y = 0.84;
  sternGroup.add(taffrail);

  const paneGeo = new THREE.BoxGeometry(0.22, 0.28, 0.08);
  for (let col = -2; col <= 2; col++) {
    const pane = new THREE.Mesh(paneGeo, windowGlowMat);
    pane.position.set(col * 0.26, 0.08, -0.12);
    sternGroup.add(pane);
  }
  // Ornate brass stern lantern perched on aft rail
  const sternLantern = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.1, 0.44, 6),
    windowGlowMat,
  );
  sternLantern.position.set(0, 1.14, -0.08);
  sternGroup.add(sternLantern);
  group.add(sternGroup);

  const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.2, 0.68), darkOakMat);
  rudder.position.set(0, 0.1, -5.2);
  group.add(rudder);

  // 3. Curved Galleon Beakhead Prow + Carved Wolf/Dragon Figurehead
  const beakGroup = new THREE.Group();
  beakGroup.position.set(0, 1.38, 4.75);
  const trailboard = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 1.65), crimsonTrimMat);
  trailboard.position.set(0, 0.06, 0.58);
  trailboard.rotation.x = -0.32;
  beakGroup.add(trailboard);

  const headRail = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 1.5), goldMat);
  headRail.position.set(0, 0.26, 0.6);
  headRail.rotation.x = -0.32;
  beakGroup.add(headRail);

  const figureheadNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.55, 7), goldMat);
  figureheadNeck.position.set(0, 0.42, 1.38);
  figureheadNeck.rotation.x = 0.52;
  beakGroup.add(figureheadNeck);
  const figureheadSnout = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 6), goldMat);
  figureheadSnout.position.set(0, 0.64, 1.56);
  figureheadSnout.rotation.x = Math.PI * 0.36;
  beakGroup.add(figureheadSnout);
  group.add(beakGroup);

  // 4. Lower Gun-Deck Broadside Cannons (InstancedMesh)
  const portMuzzles: THREE.Vector3[] = [];
  const starboardMuzzles: THREE.Vector3[] = [];
  const cannonGeo = new THREE.CylinderGeometry(0.045, 0.062, 0.48, 6);
  cannonGeo.rotateZ(Math.PI / 2);
  const cannonInst = new THREE.InstancedMesh(cannonGeo, ironMat, 20);
  const cDummy = new THREE.Object3D();
  let cIdx = 0;
  for (const side of [-1, 1] as const) {
    const list = side === -1 ? portMuzzles : starboardMuzzles;
    for (let i = 0; i < 10; i++) {
      const t = 0.18 + (i / 9) * 0.58;
      const cz = -5.1 + t * 10.2;
      const beamNorm =
        t < 0.28
          ? 0.52 + 0.48 * Math.sin((t / 0.28) * Math.PI * 0.5)
          : 1.0 - Math.pow((t - 0.5) / 0.25, 2) * 0.05;
      const aftCastle = Math.pow(Math.max(0, 1 - t / 0.42), 1.45) * 1.15;
      const foreCastle = Math.pow(Math.max(0, (t - 0.7) / 0.3), 1.4) * 0.58;
      const hullHalfW = 1.44 * beamNorm;

      const cx = side * (hullHalfW * 0.92 + 0.14);
      const cy = 0.84 + aftCastle * 0.48 + foreCastle * 0.45;
      cDummy.position.set(cx, cy, cz);
      cDummy.rotation.set(0, 0, side * -0.04);
      cDummy.updateMatrix();
      cannonInst.setMatrixAt(cIdx++, cDummy.matrix);
      list.push(new THREE.Vector3(cx + side * 0.28, cy + 0.04, cz));
    }
  }
  cannonInst.instanceMatrix.needsUpdate = true;
  group.add(cannonInst);

  const flashLight = new THREE.PointLight(0xffae42, 0, 16, 1.4);
  flashLight.position.set(0, 1.5, 0.2);
  group.add(flashLight);

  let recoilRoll = 0;
  let flashStrength = 0;

  const addRiggingLine = (a: THREE.Vector3, b: THREE.Vector3, radius = 0.013) => {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 0.05) return;
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 4), riggingMat);
    cyl.position.copy(a).addScaledVector(dir, 0.5);
    cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    group.add(cyl);
  };

  const flags: ClothFlagNode[] = [];
  const registerFlag = (
    width: number,
    height: number,
    segsX: number,
    segsY: number,
    map: THREE.CanvasTexture,
    pos: THREE.Vector3,
    phaseOffset: number,
    flutterScale: number,
    transparent = false,
  ) => {
    const node = createClothFlagMesh(
      width,
      height,
      segsX,
      segsY,
      map,
      gradientMap,
      mistUniforms,
      phaseOffset,
      flutterScale,
      transparent,
    );
    node.mesh.position.copy(pos);
    group.add(node.mesh);
    flags.push(node);
  };

  const sails: BillowedSailNode[] = [];
  const yardYaw = -0.18;

  // 5. Steep Bowsprit + Signature Galleon Vertical Spritsail Topmast + Underslung Spritsail
  const bowspritGroup = new THREE.Group();
  bowspritGroup.position.set(0, 1.88, 4.65);
  bowspritGroup.rotation.x = 1.1;

  const bowspritSpar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.13, 4.4, 8), mastWoodMat);
  bowspritSpar.position.y = 2.05;
  bowspritSpar.castShadow = true;
  bowspritGroup.add(bowspritSpar);

  const spritYard = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 2.35, 6), yardMat);
  spritYard.rotation.z = Math.PI / 2;
  spritYard.position.set(0, 2.1, 0.08);
  bowspritGroup.add(spritYard);

  const spritSailGeo = createBillowedSailGeometry(2.15, 1.85, 1.2, 0.34, 8, 6);
  const spritSail = new THREE.Mesh(spritSailGeo, sailMat);
  spritSail.position.set(0, 2.05, 0.65);
  spritSail.rotation.x = Math.PI * 0.5 + 0.22;
  spritSail.castShadow = true;
  bowspritGroup.add(spritSail);
  sails.push({ mesh: spritSail, baseBillowZ: 1.0 });
  group.add(bowspritGroup);

  // Signature upright Spritsail Topmast standing on bowsprit tip (matches left side of Galleon ref)
  const spritTopPos = new THREE.Vector3(0, 3.65, 8.28);
  const spritTopMast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.045, 2.35, 6), mastWoodMat);
  spritTopMast.position.set(spritTopPos.x, spritTopPos.y + 1.1, spritTopPos.z);
  spritTopMast.castShadow = true;
  group.add(spritTopMast);
  const spritTopNest = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.12, 8), darkOakMat);
  spritTopNest.position.set(spritTopPos.x, spritTopPos.y + 0.2, spritTopPos.z);
  group.add(spritTopNest);
  const spritTopYard = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.35, 6), yardMat);
  spritTopYard.rotation.z = Math.PI / 2;
  spritTopYard.position.set(spritTopPos.x, spritTopPos.y + 1.25, spritTopPos.z);
  group.add(spritTopYard);

  addRiggingLine(new THREE.Vector3(0, 0.9, 5.2), new THREE.Vector3(0, 2.8, 6.7), 0.016);
  addRiggingLine(spritTopNest.position, new THREE.Vector3(0, 2.0, 5.2), 0.013);

  // 6. Three Galleon Masts (Foremast, Tall Mainmast, Aft Mizzenmast)
  const mastSpecs = [
    {
      name: 'fore',
      z: 2.35,
      baseY: 1.48,
      height: 7.4,
      baseR: 0.145,
      topR: 0.042,
      topPlatforms: [3.15, 5.35],
      yards: [
        { y: 3.0, yardW: 3.6, sailTopW: 3.3, sailBotW: 3.05, sailH: 2.1, belly: 0.56 },
        { y: 5.15, yardW: 2.85, sailTopW: 2.45, sailBotW: 3.0, sailH: 1.9, belly: 0.48 },
      ],
    },
    {
      name: 'main',
      z: -0.55,
      baseY: 1.22,
      height: 8.95,
      baseR: 0.17,
      topR: 0.045,
      topPlatforms: [3.65, 6.25],
      yards: [
        { y: 3.5, yardW: 4.25, sailTopW: 3.85, sailBotW: 3.55, sailH: 2.35, belly: 0.64 },
        { y: 6.05, yardW: 3.25, sailTopW: 2.7, sailBotW: 3.45, sailH: 2.15, belly: 0.52 },
        { y: 7.7, yardW: 2.1, sailTopW: 1.72, sailBotW: 2.25, sailH: 1.38, belly: 0.36 },
      ],
    },
    {
      name: 'mizzen',
      z: -3.25,
      baseY: 2.05,
      height: 5.95,
      baseR: 0.115,
      topR: 0.036,
      topPlatforms: [2.4, 4.2],
      yards: [
        { y: 4.1, yardW: 2.1, sailTopW: 1.75, sailBotW: 2.15, sailH: 1.35, belly: 0.34 },
      ],
    },
  ];

  const shroudChannelY = 1.48;
  for (const ms of mastSpecs) {
    const mastPivot = new THREE.Group();
    mastPivot.position.set(0, ms.baseY, ms.z);
    group.add(mastPivot);

    const mastPole = new THREE.Mesh(
      new THREE.CylinderGeometry(ms.topR, ms.baseR, ms.height, 8),
      mastWoodMat,
    );
    mastPole.position.y = ms.height * 0.5;
    mastPole.castShadow = true;
    mastPivot.add(mastPole);

    const truck = new THREE.Mesh(new THREE.SphereGeometry(ms.topR * 1.6, 6, 6), goldMat);
    truck.position.y = ms.height + 0.04;
    mastPivot.add(truck);

    ms.topPlatforms.forEach((py, pIdx) => {
      const rTop = pIdx === 0 ? 0.44 : 0.3;
      const crowNest = new THREE.Mesh(
        new THREE.CylinderGeometry(rTop, rTop * 0.82, 0.18, 10),
        darkOakMat,
      );
      crowNest.position.y = py;
      crowNest.castShadow = true;
      mastPivot.add(crowNest);

      if (pIdx === 0) {
        const deckChannelX = ms.name === 'mizzen' ? 1.12 : 1.35;
        for (const side of [-1, 1]) {
          for (let s = 0; s < 4; s++) {
            const zOff = (s - 1.5) * 0.32;
            addRiggingLine(
              new THREE.Vector3(side * 0.14, ms.baseY + py - 0.08, ms.z),
              new THREE.Vector3(side * deckChannelX, shroudChannelY, ms.z - 0.32 + zOff),
              0.011,
            );
          }
        }
      }
    });

    for (const ySpec of ms.yards) {
      const yardGroup = new THREE.Group();
      yardGroup.position.y = ySpec.y;
      yardGroup.rotation.y = yardYaw;

      const yard = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.045, ySpec.yardW, 6),
        yardMat,
      );
      yard.rotation.z = Math.PI / 2;
      yard.castShadow = true;
      yardGroup.add(yard);

      const sailGeo = createBillowedSailGeometry(
        ySpec.sailTopW,
        ySpec.sailBotW,
        ySpec.sailH,
        ySpec.belly,
      );
      const sailMesh = new THREE.Mesh(sailGeo, sailMat);
      sailMesh.position.set(0, -ySpec.sailH * 0.5 - 0.04, 0.06);
      sailMesh.castShadow = true;
      sailMesh.receiveShadow = true;
      yardGroup.add(sailMesh);
      sails.push({ mesh: sailMesh, baseBillowZ: 1.0 });

      for (const side of [-1, 1]) {
        addRiggingLine(
          new THREE.Vector3(0, ms.baseY + Math.min(ms.height - 0.15, ySpec.y + 0.9), ms.z),
          new THREE.Vector3(
            Math.cos(yardYaw) * side * (ySpec.yardW * 0.46),
            ms.baseY + ySpec.y,
            ms.z - Math.sin(yardYaw) * side * (ySpec.yardW * 0.46),
          ),
          0.009,
        );
      }
      mastPivot.add(yardGroup);
    }
  }

  // 7. Signature Galleon Aft Lateen Yard & Triangular Sail over Sterncastle
  const lateenYard = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.04, 3.85, 6), yardMat);
  lateenYard.rotation.x = Math.PI * 0.36;
  lateenYard.position.set(0, 4.45, -3.55);
  group.add(lateenYard);

  const lateenSail = new THREE.Mesh(createTriangularSailGeometry(2.8, 2.35, 0.35), sailMat);
  lateenSail.position.set(0.06, 3.8, -4.05);
  lateenSail.rotation.y = 0.2;
  lateenSail.castShadow = true;
  group.add(lateenSail);
  sails.push({ mesh: lateenSail, baseBillowZ: 1.0 });

  // Headstays & forestays linking bowsprit, spritsail topmast, foremast, mainmast, mizzenmast
  addRiggingLine(new THREE.Vector3(0, 5.75, 8.28), new THREE.Vector3(0, 8.6, 2.35), 0.012);
  addRiggingLine(new THREE.Vector3(0, 3.65, 8.28), new THREE.Vector3(0, 6.7, 2.35), 0.012);
  addRiggingLine(new THREE.Vector3(0, 8.6, 2.35), new THREE.Vector3(0, 9.95, -0.55), 0.012);
  addRiggingLine(new THREE.Vector3(0, 9.95, -0.55), new THREE.Vector3(0, 7.8, -3.25), 0.012);
  addRiggingLine(new THREE.Vector3(0, 7.8, -3.25), new THREE.Vector3(0, 2.9, -5.05), 0.012);

  // 8. Four Dynamic Frosthold Wolves Wind Flags matching the Galleon reference placements
  // A) Bow spritsail topmast crimson-navy Wolves Ensign
  registerFlag(
    1.15,
    0.72,
    12,
    6,
    textures.flagEnsignMap,
    new THREE.Vector3(0, spritTopPos.y + 2.1, spritTopPos.z),
    0.5,
    1.15,
    false,
  );
  // B) Foremast truck Frosthold Wolves quartered flag
  registerFlag(
    1.25,
    0.78,
    12,
    6,
    textures.flagUnionMap,
    new THREE.Vector3(0, 8.85, 2.35),
    1.4,
    1.1,
    false,
  );
  // C) Mainmast truck Frosthold Wolves swallowtail pennant
  registerFlag(
    2.4,
    0.48,
    18,
    4,
    textures.flagPennantMap,
    new THREE.Vector3(0, 10.12, -0.55),
    2.2,
    1.35,
    true,
  );
  // D) Stern staff large Frosthold Wolves naval ensign
  const sternStaff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.036, 2.15, 6),
    mastWoodMat,
  );
  sternStaff.position.set(0, 3.35, -5.32);
  sternStaff.rotation.x = -0.34;
  group.add(sternStaff);
  registerFlag(
    1.55,
    0.96,
    14,
    7,
    textures.flagEnsignMap,
    new THREE.Vector3(0, 4.12, -5.6),
    3.6,
    1.18,
    false,
  );

  // 9. Dynamic V-Shaped Water Bow Wave & Stern Wake Foam
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xe6f6ff,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const wakeGroup = new THREE.Group();
  const wakePlaneGeo = new THREE.PlaneGeometry(0.9, 5.8);
  wakePlaneGeo.rotateX(-Math.PI / 2);
  for (const side of [-1, 1]) {
    const wakeArm = new THREE.Mesh(wakePlaneGeo, wakeMat);
    wakeArm.position.set(side * 1.38, 0.14, 0.2);
    wakeArm.rotation.y = side * -0.24;
    wakeGroup.add(wakeArm);
  }
  const sternFoamGeo = new THREE.PlaneGeometry(1.1, 4.1);
  sternFoamGeo.rotateX(-Math.PI / 2);
  const sternFoam = new THREE.Mesh(sternFoamGeo, wakeMat);
  sternFoam.position.set(0, 0.12, -6.7);
  wakeGroup.add(sternFoam);
  group.add(wakeGroup);

  const _tmpOutward = new THREE.Vector3();
  const _tmpToCam = new THREE.Vector3();
  const _shipWorldPos = new THREE.Vector3();

  const getCameraFacingSide = (cameraWorldPos: THREE.Vector3): -1 | 1 => {
    group.updateMatrixWorld(true);
    _shipWorldPos.setFromMatrixPosition(group.matrixWorld);
    _tmpToCam.subVectors(cameraWorldPos, _shipWorldPos);
    _tmpOutward.set(1, 0, 0).transformDirection(group.matrixWorld);
    return _tmpOutward.dot(_tmpToCam) >= 0 ? 1 : -1;
  };

  const getBroadsideMuzzles = (side: -1 | 1): ShipMuzzleWorld[] => {
    group.updateMatrixWorld(true);
    const localList = side === -1 ? portMuzzles : starboardMuzzles;
    const chosenIndices = [1, 4, 6, 8];
    const outward = new THREE.Vector3(side, 0.08, 0)
      .transformDirection(group.matrixWorld)
      .normalize();
    return chosenIndices.map((idx) => {
      const origin = localList[idx].clone().applyMatrix4(group.matrixWorld);
      return { origin, outward: outward.clone() };
    });
  };

  const triggerCannonRecoil = (side: -1 | 1) => {
    recoilRoll = side * 0.082;
    flashStrength = 1.0;
    flashLight.position.set(side * 2.1, 1.45, 0.25);
    flashLight.intensity = 15.0;
  };

  const selectionRing = createVesselSelectionRing(4.3, 5.05);
  group.add(selectionRing);

  const seatController = attachTransportSeats(
    'frosthold-galleon',
    group,
    [
      { role: 'driver', localPos: [0, 1.78, -3.45], localYaw: 0, pose: 'driver' },
      { role: 'copilot', localPos: [-0.66, 2.08, -4.15], localYaw: 0.16, pose: 'copilot' },
      { role: 'watcher', localPos: [0.66, 2.08, -4.15], localYaw: -0.16, pose: 'watcher' },
      { role: 'watcher', localPos: [-0.76, 1.24, 1.1], localYaw: 0.25, pose: 'watcher' },
      { role: 'watcher', localPos: [0.76, 1.24, 1.1], localYaw: -0.25, pose: 'watcher' },
    ],
    gradientMap,
    mistUniforms,
  );

  let commandMode: UnitCommandMode = 'patrol';
  let manualTarget: { x: number; z: number } | null = null;
  let curX = -11.9;
  let curZ = 47.6;
  let curYaw = 0;
  let curSelected = false;

  const setSelected = (selected: boolean) => {
    curSelected = selected;
    selectionRing.visible = selected;
  };

  const setSailOrder = (tx: number, tz: number) => {
    manualTarget = clampBoatWaterTarget(tx, tz, getRiverCenterX, getWaterHalfWidth, true, isInWater);
    commandMode = 'move';
  };

  const setHoldPosition = () => {
    manualTarget = null;
    commandMode = 'hold';
  };

  const resumePatrol = () => {
    manualTarget = null;
    commandMode = 'patrol';
  };

  const getCommandState = () => ({ commandMode, x: curX, z: curZ });

  const update = (
    elapsed: number,
    windSpeedMps: number,
    gustPulse: number,
    dt: number = 0.016,
  ) => {
    recoilRoll *= Math.exp(-5.5 * dt);
    if (flashStrength > 0.005) {
      flashStrength = Math.max(0, flashStrength - dt * 4.2);
      flashLight.intensity = flashStrength * 15.0;
    } else {
      flashLight.intensity = 0;
    }

    let x: number;
    let y: number;
    let z: number;
    let yaw: number;
    let pitch: number;
    let roll: number;
    let forwardSpeed: number;
    let sailBillow: number;

    if (commandMode === 'patrol') {
      const k = computeGalleonKinematics(elapsed, windSpeedMps, gustPulse);
      x = curX + (k.x - curX) * Math.min(1, dt * 1.8);
      z = curZ + (k.z - curZ) * Math.min(1, dt * 1.8);
      y = k.y;
      yaw = k.yaw;
      pitch = k.pitch;
      roll = k.roll;
      forwardSpeed = k.forwardSpeed;
      sailBillow = k.sailBillow;
      curX = x;
      curZ = z;
      curYaw = yaw;
    } else if (commandMode === 'move' && manualTarget) {
      const dx = manualTarget.x - curX;
      const dz = manualTarget.z - curZ;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.8) {
        manualTarget = null;
        commandMode = 'hold';
        forwardSpeed = 0.2;
        const w = sampleVesselWaves(curX, curZ, curYaw, elapsed, windSpeedMps, gustPulse, 0);
        x = curX;
        z = curZ;
        y = w.y;
        yaw = curYaw;
        pitch = w.pitch;
        roll = w.roll;
        sailBillow = w.sailBillow * 0.72;
      } else {
        const desiredYaw = Math.atan2(dx, dz);
        let diff = desiredYaw - curYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turnStep = diff * Math.min(1, dt * 2.1);
        curYaw += turnStep;

        forwardSpeed = 3.4 + Math.min(1.1, windSpeedMps * 0.08);
        const step = Math.min(dist, forwardSpeed * dt);
        curX += (dx / dist) * step;
        curZ += (dz / dist) * step;

        const w = sampleVesselWaves(curX, curZ, curYaw, elapsed, windSpeedMps, gustPulse, turnStep);
        x = curX;
        z = curZ;
        y = w.y;
        yaw = curYaw;
        pitch = w.pitch;
        roll = w.roll;
        sailBillow = w.sailBillow;
      }
    } else {
      forwardSpeed = 0.25;
      const w = sampleVesselWaves(curX, curZ, curYaw, elapsed, windSpeedMps, gustPulse, 0);
      x = curX;
      z = curZ;
      y = w.y;
      yaw = curYaw;
      pitch = w.pitch;
      roll = w.roll;
      sailBillow = w.sailBillow * 0.72;
    }

    group.position.set(x, y, z);
    group.rotation.set(pitch, yaw, roll + recoilRoll);

    if (curSelected) {
      selectionRing.scale.setScalar(1 + Math.sin(elapsed * 4.5) * 0.03);
    }

    rudder.rotation.y = 0.14 + Math.sin(elapsed * 0.45) * 0.06;

    for (const s of sails) {
      s.mesh.scale.z = s.baseBillowZ * sailBillow;
    }

    const speedT = Math.min(1.5, Math.max(0.4, forwardSpeed * 0.85));
    wakeGroup.scale.set(0.92 + speedT * 0.12, 1, 0.85 + speedT * 0.25);
    wakeMat.opacity = 0.22 + Math.min(0.32, speedT * 0.16) + Math.sin(elapsed * 3.8) * 0.04;

    updateClothFlagNodes(flags, yaw, elapsed, windSpeedMps, gustPulse);
    seatController.updateAnimations(elapsed, forwardSpeed > 0.6);
  };

  return {
    group,
    hitTargets: [hullMesh, sternGroup, ...sails.map((s) => s.mesh)],
    seatController,
    getCameraFacingSide,
    getBroadsideMuzzles,
    triggerCannonRecoil,
    setSelected,
    setSailOrder,
    setHoldPosition,
    resumePatrol,
    getCommandState,
    update,
  };
}
