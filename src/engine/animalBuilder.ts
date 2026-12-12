import * as THREE from 'three';
import type { AnimalActionState, AnimalSpecies } from './rtsSelection';
import { createAnimeToonMaterial, type MistUniforms } from './toonMaterials';

export interface AnimalRigStateInput {
  action: AnimalActionState;
  idleVariant: 0 | 1 | 2;
  actionTimer: number;
  actionDuration: number;
  elapsed: number;
  dt: number;
  moveSpeed: number;
  flightAltitude: number;
  bankAngle: number;
}

export interface AnimalRig {
  species: AnimalSpecies;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  jawPivot: THREE.Group;
  tailPivot: THREE.Group;
  tailTipPivot?: THREE.Group;
  earLeft?: THREE.Group;
  earRight?: THREE.Group;
  // Quadruped wolf limbs
  legFL?: THREE.Group;
  kneeFL?: THREE.Group;
  legFR?: THREE.Group;
  kneeFR?: THREE.Group;
  legBL?: THREE.Group;
  kneeBL?: THREE.Group;
  legBR?: THREE.Group;
  kneeBR?: THREE.Group;
  // Crow wings & legs
  wingLeftInner?: THREE.Group;
  wingLeftOuter?: THREE.Group;
  wingRightInner?: THREE.Group;
  wingRightOuter?: THREE.Group;
  // Dolphin spine & fins
  midSpine?: THREE.Group;
  peduncle?: THREE.Group;
  pectoralLeft?: THREE.Group;
  pectoralRight?: THREE.Group;
  materials: THREE.MeshToonMaterial[];
  textures: THREE.Texture[];
  baseBodyY: number;
  hitTarget: THREE.Object3D;
}

function makeTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createFurTexture(
  baseHex: string,
  highlightHex: string,
  shadowHex: string,
): THREE.CanvasTexture {
  return makeTexture(128, 128, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, shadowHex);
    grad.addColorStop(0.45, baseHex);
    grad.addColorStop(1, highlightHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = highlightHex;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 2;
    for (let i = 0; i < 64; i++) {
      const x = (i * 29) % w;
      const y = (i * 47) % h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 2, y + 12);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
}

function createFeatherTexture(): THREE.CanvasTexture {
  return makeTexture(128, 128, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#141720');
    grad.addColorStop(0.55, '#1e2436');
    grad.addColorStop(1, '#28334d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#3d4c73';
    ctx.globalAlpha = 0.32;
    ctx.lineWidth = 1.5;
    for (let y = 8; y < h; y += 14) {
      for (let x = 0; x < w; x += 16) {
        ctx.beginPath();
        ctx.arc(x + ((y / 14) % 2) * 8, y, 7, 0, Math.PI);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  });
}

function createDolphinSkinTexture(): THREE.CanvasTexture {
  return makeTexture(128, 128, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#2a587c');
    grad.addColorStop(0.55, '#4682ab');
    grad.addColorStop(0.85, '#c8e4f4');
    grad.addColorStop(1, '#eef8ff');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#8ecae6';
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.62);
    ctx.quadraticCurveTo(w * 0.5, h * 0.5, w, h * 0.65);
    ctx.stroke();
    ctx.globalAlpha = 1;
  });
}

function buildWolfRig(
  species: 'white-wolf' | 'purple-wolf',
  gradientMap: THREE.DataTexture,
  mistUniforms: MistUniforms,
): AnimalRig {
  const isWhite = species === 'white-wolf';
  const furTex = isWhite
    ? createFurTexture('#eef5ff', '#ffffff', '#b8cde2')
    : createFurTexture('#6d3fa0', '#9d6fe0', '#3f1e6b');
  const ruffTex = isWhite
    ? createFurTexture('#f8fcff', '#ffffff', '#cde0f5')
    : createFurTexture('#8b5cf6', '#c4b5fd', '#4c1d95');

  const materials: THREE.MeshToonMaterial[] = [];
  const trackMat = (m: THREE.MeshToonMaterial) => {
    materials.push(m);
    return m;
  };

  const coatMat = trackMat(
    createAnimeToonMaterial(
      { map: furTex, color: 0xffffff, gradientMap },
      mistUniforms,
      {
        rimColor: isWhite ? 0xdff2ff : 0xd8b4fe,
        rimStrength: 0.44,
        inkStrength: 0.42,
      },
    ),
  );
  const ruffMat = trackMat(
    createAnimeToonMaterial(
      { map: ruffTex, color: 0xffffff, gradientMap },
      mistUniforms,
      {
        rimColor: isWhite ? 0xffffff : 0xe9d5ff,
        rimStrength: 0.48,
        inkStrength: 0.38,
      },
    ),
  );
  const darkMat = trackMat(
    createAnimeToonMaterial(
      { color: isWhite ? 0x263244 : 0x1f1433, gradientMap },
      mistUniforms,
      { rimColor: 0x94a3b8, rimStrength: 0.25, inkStrength: 0.45 },
    ),
  );
  const eyeMat = new THREE.MeshBasicMaterial({
    color: isWhite ? 0x38bdf8 : 0xfbbf24,
  });

  const root = new THREE.Group();
  root.name = `animal-${species}`;

  const bodyPivot = new THREE.Group();
  const baseBodyY = 0.72;
  bodyPivot.position.y = baseBodyY;
  root.add(bodyPivot);

  // Sculpted Lupine Ribcage & Pelvis
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.64), coatMat);
  chest.position.set(0, 0.04, 0.24);
  chest.castShadow = true;
  bodyPivot.add(chest);

  const ruff = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.46, 8), ruffMat);
  ruff.rotation.x = Math.PI * 0.44;
  ruff.position.set(0, 0.14, 0.46);
  ruff.castShadow = true;
  bodyPivot.add(ruff);

  const abdomen = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.36, 0.56), coatMat);
  abdomen.position.set(0, 0.02, -0.24);
  abdomen.castShadow = true;
  bodyPivot.add(abdomen);

  // Dorsal spine ridge fur tufts
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.92), ruffMat);
  ridge.position.set(0, 0.26, 0.02);
  bodyPivot.add(ridge);

  // Neck & Head Pivot (+Z forward)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.24, 0.52);
  bodyPivot.add(headPivot);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.32, 8), ruffMat);
  neck.rotation.x = 0.55;
  neck.position.set(0, 0.06, 0.12);
  headPivot.add(neck);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 0.34), coatMat);
  skull.position.set(0, 0.18, 0.24);
  skull.castShadow = true;
  headPivot.add(skull);

  const cheekLeft = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 5), ruffMat);
  cheekLeft.rotation.z = -1.25;
  cheekLeft.position.set(0.18, 0.15, 0.22);
  headPivot.add(cheekLeft);

  const cheekRight = cheekLeft.clone();
  cheekRight.rotation.z = 1.25;
  cheekRight.position.x = -0.18;
  headPivot.add(cheekRight);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.26), coatMat);
  snout.position.set(0, 0.16, 0.46);
  headPivot.add(snout);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), darkMat);
  nose.position.set(0, 0.19, 0.58);
  headPivot.add(nose);

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, 0.1, 0.34);
  headPivot.add(jawPivot);
  const lowerJaw = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.06, 0.22), ruffMat);
  lowerJaw.position.set(0, -0.02, 0.11);
  jawPivot.add(lowerJaw);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.05), eyeMat);
    eye.position.set(side * 0.11, 0.23, 0.38);
    headPivot.add(eye);
  }

  const earLeft = new THREE.Group();
  earLeft.position.set(0.11, 0.32, 0.18);
  const earMeshL = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 4), coatMat);
  earMeshL.position.y = 0.11;
  const earInnerL = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.16, 4), darkMat);
  earInnerL.position.set(0, 0.1, 0.02);
  earLeft.add(earMeshL, earInnerL);
  headPivot.add(earLeft);

  const earRight = earLeft.clone();
  earRight.position.x = -0.11;
  headPivot.add(earRight);

  // Articulated 2-Segment Bushy Tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.14, -0.5);
  bodyPivot.add(tailPivot);

  const tailBase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.44, 7), coatMat);
  tailBase.rotation.x = Math.PI * 0.5;
  tailBase.position.set(0, 0, -0.2);
  tailBase.castShadow = true;
  tailPivot.add(tailBase);

  const tailTipPivot = new THREE.Group();
  tailTipPivot.position.set(0, 0, -0.4);
  tailPivot.add(tailTipPivot);

  const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 7), ruffMat);
  tailTip.rotation.x = -Math.PI * 0.5;
  tailTip.position.set(0, 0, -0.18);
  tailTipPivot.add(tailTip);

  // 4 Articulated Two-Segment Legs
  const buildLeg = (x: number, y: number, z: number) => {
    const hip = new THREE.Group();
    hip.position.set(x, y, z);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.16), coatMat);
    upper.position.y = -0.16;
    upper.castShadow = true;
    hip.add(upper);

    const knee = new THREE.Group();
    knee.position.set(0, -0.34, 0);
    hip.add(knee);

    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.34, 0.12), ruffMat);
    lower.position.y = -0.16;
    lower.castShadow = true;
    knee.add(lower);

    const paw = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.18), darkMat);
    paw.position.set(0, -0.34, 0.04);
    knee.add(paw);

    bodyPivot.add(hip);
    return { hip, knee };
  };

  const fl = buildLeg(0.19, -0.04, 0.4);
  const fr = buildLeg(-0.19, -0.04, 0.4);
  const bl = buildLeg(0.17, -0.04, -0.38);
  const br = buildLeg(-0.17, -0.04, -0.38);

  return {
    species,
    root,
    bodyPivot,
    headPivot,
    jawPivot,
    tailPivot,
    tailTipPivot,
    earLeft,
    earRight,
    legFL: fl.hip,
    kneeFL: fl.knee,
    legFR: fr.hip,
    kneeFR: fr.knee,
    legBL: bl.hip,
    kneeBL: bl.knee,
    legBR: br.hip,
    kneeBR: br.knee,
    materials,
    textures: [furTex, ruffTex],
    baseBodyY,
    hitTarget: chest,
  };
}

function buildBlackCrowRig(
  gradientMap: THREE.DataTexture,
  mistUniforms: MistUniforms,
): AnimalRig {
  const featherTex = createFeatherTexture();
  const materials: THREE.MeshToonMaterial[] = [];
  const trackMat = (m: THREE.MeshToonMaterial) => {
    materials.push(m);
    return m;
  };

  const featherMat = trackMat(
    createAnimeToonMaterial(
      { map: featherTex, color: 0xffffff, gradientMap, side: THREE.DoubleSide },
      mistUniforms,
      { rimColor: 0x60a5fa, rimStrength: 0.45, inkStrength: 0.45 },
    ),
  );
  const beakMat = trackMat(
    createAnimeToonMaterial(
      { color: 0x3f4756, gradientMap },
      mistUniforms,
      { rimColor: 0xe2e8f0, rimStrength: 0.35, inkStrength: 0.45 },
    ),
  );
  const talonMat = trackMat(
    createAnimeToonMaterial(
      { color: 0x262932, gradientMap },
      mistUniforms,
      { rimColor: 0x94a3b8, rimStrength: 0.25, inkStrength: 0.42 },
    ),
  );
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });

  const root = new THREE.Group();
  root.name = 'animal-black-crow';

  const bodyPivot = new THREE.Group();
  const baseBodyY = 0.56;
  bodyPivot.position.y = baseBodyY;
  root.add(bodyPivot);

  // Sleek aerodynamic avian body
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), featherMat);
  torso.scale.set(0.95, 0.92, 1.68);
  torso.castShadow = true;
  bodyPivot.add(torso);

  const chestFeathers = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.34, 7), featherMat);
  chestFeathers.rotation.x = Math.PI * 0.42;
  chestFeathers.position.set(0, -0.02, 0.24);
  bodyPivot.add(chestFeathers);

  // Head + Sharp Articulated Beak
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.14, 0.32);
  bodyPivot.add(headPivot);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), featherMat);
  cranium.position.set(0, 0.12, 0.06);
  cranium.castShadow = true;
  headPivot.add(cranium);

  const upperBeak = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.32, 6), beakMat);
  upperBeak.rotation.x = Math.PI * 0.5;
  upperBeak.position.set(0, 0.12, 0.3);
  headPivot.add(upperBeak);

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, 0.09, 0.18);
  headPivot.add(jawPivot);
  const lowerBeak = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.24, 5), beakMat);
  lowerBeak.rotation.x = Math.PI * 0.5;
  lowerBeak.position.set(0, -0.01, 0.11);
  jawPivot.add(lowerBeak);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), eyeMat);
    eye.position.set(side * 0.11, 0.16, 0.14);
    headPivot.add(eye);
  }

  // Articulated 2-Segment Wings with Primary Feathers
  const buildWing = (side: 1 | -1) => {
    const inner = new THREE.Group();
    inner.position.set(side * 0.19, 0.08, 0.06);

    const shoulder = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.05, 0.36), featherMat);
    shoulder.position.set(side * 0.27, 0, -0.04);
    shoulder.castShadow = true;
    inner.add(shoulder);

    const outer = new THREE.Group();
    outer.position.set(side * 0.52, 0, -0.02);
    inner.add(outer);

    const primary = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.038, 0.26), featherMat);
    primary.position.set(side * 0.26, 0, -0.06);
    primary.castShadow = true;
    outer.add(primary);

    for (let f = 0; f < 3; f++) {
      const quill = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.08), featherMat);
      quill.position.set(side * (0.48 + f * 0.05), 0, -0.12 + f * 0.07);
      quill.rotation.y = side * (-0.28 + f * 0.14);
      outer.add(quill);
    }

    bodyPivot.add(inner);
    return { inner, outer };
  };

  const wL = buildWing(1);
  const wR = buildWing(-1);

  // Splayed Tail Fan
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.02, -0.34);
  bodyPivot.add(tailPivot);
  for (let i = -2; i <= 2; i++) {
    const feather = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.44), featherMat);
    feather.position.set(i * 0.055, 0, -0.22);
    feather.rotation.y = i * -0.15;
    tailPivot.add(feather);
  }

  // Slender Hopping Legs
  const buildTalonLeg = (x: number) => {
    const leg = new THREE.Group();
    leg.position.set(x, -0.14, -0.04);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.022, 0.34, 5), talonMat);
    shin.position.y = -0.16;
    leg.add(shin);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.16), talonMat);
    foot.position.set(0, -0.34, 0.05);
    leg.add(foot);
    bodyPivot.add(leg);
    return leg;
  };
  const legBL = buildTalonLeg(0.1);
  const legBR = buildTalonLeg(-0.1);

  return {
    species: 'black-crow',
    root,
    bodyPivot,
    headPivot,
    jawPivot,
    tailPivot,
    wingLeftInner: wL.inner,
    wingLeftOuter: wL.outer,
    wingRightInner: wR.inner,
    wingRightOuter: wR.outer,
    legBL,
    legBR,
    materials,
    textures: [featherTex],
    baseBodyY,
    hitTarget: torso,
  };
}

function buildDolphinRig(
  gradientMap: THREE.DataTexture,
  mistUniforms: MistUniforms,
): AnimalRig {
  const skinTex = createDolphinSkinTexture();
  const materials: THREE.MeshToonMaterial[] = [];
  const trackMat = (m: THREE.MeshToonMaterial) => {
    materials.push(m);
    return m;
  };

  const dorsalMat = trackMat(
    createAnimeToonMaterial(
      { map: skinTex, color: 0xffffff, gradientMap },
      mistUniforms,
      { rimColor: 0xa5f3fc, rimStrength: 0.56, inkStrength: 0.32 },
    ),
  );
  const bellyMat = trackMat(
    createAnimeToonMaterial(
      { color: 0xe6f6ff, gradientMap },
      mistUniforms,
      { rimColor: 0xffffff, rimStrength: 0.42, inkStrength: 0.28 },
    ),
  );
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });

  const root = new THREE.Group();
  root.name = 'animal-dolphin';

  const bodyPivot = new THREE.Group();
  const baseBodyY = 0.44;
  bodyPivot.position.y = baseBodyY;
  root.add(bodyPivot);

  // Streamlined Front Torso + Melon + Rostrum
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), dorsalMat);
  torso.scale.set(0.86, 0.92, 1.65);
  torso.castShadow = true;
  bodyPivot.add(torso);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), bellyMat);
  belly.scale.set(0.8, 0.62, 1.55);
  belly.position.set(0, -0.1, 0.04);
  bodyPivot.add(belly);

  // Curved Dorsal Fin
  const dorsalFin = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 6), dorsalMat);
  dorsalFin.scale.set(0.34, 1.0, 1.25);
  dorsalFin.rotation.x = -0.38;
  dorsalFin.position.set(0, 0.38, -0.08);
  dorsalFin.castShadow = true;
  bodyPivot.add(dorsalFin);

  // Head + Rostrum Beak
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.02, 0.42);
  bodyPivot.add(headPivot);

  const melon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), dorsalMat);
  melon.scale.set(0.88, 0.92, 1.2);
  melon.position.set(0, 0.04, 0.14);
  headPivot.add(melon);

  const rostrum = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.11, 0.44, 8), dorsalMat);
  rostrum.rotation.x = Math.PI * 0.5;
  rostrum.position.set(0, -0.02, 0.46);
  headPivot.add(rostrum);

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.06, 0.28);
  headPivot.add(jawPivot);
  const lowerRostrum = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.082, 0.38, 7), bellyMat);
  lowerRostrum.rotation.x = Math.PI * 0.5;
  lowerRostrum.position.set(0, -0.02, 0.16);
  jawPivot.add(lowerRostrum);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), eyeMat);
    eye.position.set(side * 0.18, 0.05, 0.18);
    headPivot.add(eye);
  }

  // Twin Articulated Pectoral Flippers
  const buildFlipper = (side: 1 | -1) => {
    const finGroup = new THREE.Group();
    finGroup.position.set(side * 0.24, -0.14, 0.18);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.045, 0.19), dorsalMat);
    fin.position.set(side * 0.18, -0.06, -0.06);
    fin.rotation.y = side * -0.45;
    fin.rotation.z = side * -0.32;
    fin.castShadow = true;
    finGroup.add(fin);
    bodyPivot.add(finGroup);
    return finGroup;
  };
  const pectoralLeft = buildFlipper(1);
  const pectoralRight = buildFlipper(-1);

  // 2-Segment Flexing Tail Spine + Horizontal Flukes
  const midSpine = new THREE.Group();
  midSpine.position.set(0, 0, -0.42);
  bodyPivot.add(midSpine);

  const midBody = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 0.56, 10), dorsalMat);
  midBody.rotation.x = Math.PI * 0.5;
  midBody.position.set(0, 0, -0.26);
  midBody.castShadow = true;
  midSpine.add(midBody);

  const peduncle = new THREE.Group();
  peduncle.position.set(0, 0, -0.52);
  midSpine.add(peduncle);

  const tailStalk = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.135, 0.44, 8), dorsalMat);
  tailStalk.rotation.x = Math.PI * 0.5;
  tailStalk.position.set(0, 0, -0.2);
  peduncle.add(tailStalk);

  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0, -0.42);
  peduncle.add(tailPivot);

  for (const side of [-1, 1]) {
    const fluke = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.26), dorsalMat);
    fluke.position.set(side * 0.22, 0, -0.08);
    fluke.rotation.y = side * -0.36;
    tailPivot.add(fluke);
  }

  return {
    species: 'dolphin',
    root,
    bodyPivot,
    headPivot,
    jawPivot,
    tailPivot,
    midSpine,
    peduncle,
    pectoralLeft,
    pectoralRight,
    materials,
    textures: [skinTex],
    baseBodyY,
    hitTarget: torso,
  };
}

export function buildAnimalRig(
  species: AnimalSpecies,
  gradientMap: THREE.DataTexture,
  mistUniforms: MistUniforms,
): AnimalRig {
  switch (species) {
    case 'white-wolf':
    case 'purple-wolf':
      return buildWolfRig(species, gradientMap, mistUniforms);
    case 'black-crow':
      return buildBlackCrowRig(gradientMap, mistUniforms);
    case 'dolphin':
      return buildDolphinRig(gradientMap, mistUniforms);
  }
}

export function updateAnimalRigAnimation(rig: AnimalRig, s: AnimalRigStateInput): void {
  const { action, idleVariant, actionTimer, actionDuration, elapsed, dt, moveSpeed, flightAltitude, bankAngle } = s;
  const smooth = Math.min(1, dt * 14);
  const progress = actionDuration > 0 ? 1 - Math.max(0, actionTimer) / actionDuration : 0;

  // Reset hurt flash unless hurt state active
  const hurtFlash = action === 'hurt' ? Math.sin(progress * Math.PI * 4) * 0.5 + 0.5 : 0;
  for (const mat of rig.materials) {
    if (hurtFlash > 0.05) {
      mat.emissive.setHex(0xef4444);
      mat.emissiveIntensity = hurtFlash * 0.85;
    } else if (action === 'call-team') {
      const pulse = Math.sin(elapsed * 9.0) * 0.5 + 0.5;
      mat.emissive.setHex(0x38bdf8);
      mat.emissiveIntensity = pulse * 0.35;
    } else {
      mat.emissiveIntensity = 0;
    }
  }

  // -----------------------------------------------------------------------
  // 1. WHITE WOLF & PURPLE WOLF QUADRUPED ANIMATION TRACKS
  // -----------------------------------------------------------------------
  if (rig.species === 'white-wolf' || rig.species === 'purple-wolf') {
    let targetBodyY = rig.baseBodyY;
    let bodyPitch = 0;
    let bodyRoll = 0;
    let headPitch = 0;
    let headYaw = 0;
    let jawOpen = 0;
    let tailPitch = 0.25;
    let tailYaw = 0;
    let flHip = 0,
      frHip = 0,
      blHip = 0,
      brHip = 0;
    let flKnee = 0,
      frKnee = 0,
      blKnee = 0,
      brKnee = 0;

    if (action === 'idle') {
      const breath = Math.sin(elapsed * 2.4) * 0.02;
      targetBodyY += breath;
      tailYaw = Math.sin(elapsed * 3.2) * 0.22;
      if (idleVariant === 1) {
        // Alert head scan + ear perk
        headYaw = Math.sin(elapsed * 1.45) * 0.34;
        headPitch = -0.08 + Math.sin(elapsed * 2.9) * 0.06;
      } else if (idleVariant === 2) {
        // Playful bow / vigorous tail wag
        bodyPitch = 0.14 * (0.5 + 0.5 * Math.sin(elapsed * 1.8));
        tailYaw = Math.sin(elapsed * 6.5) * 0.45;
        tailPitch = 0.52;
      }
    } else if (action === 'walk' || action === 'run') {
      const isRun = action === 'run';
      const freq = isRun ? 11.5 : 6.2;
      const amp = isRun ? 0.72 : 0.46;
      const phase = elapsed * freq + moveSpeed * 0.2;
      if (isRun) {
        // Bounding gallop gait
        const pF = phase;
        const pB = phase + 1.1;
        flHip = Math.sin(pF) * amp;
        frHip = Math.sin(pF + 0.38) * amp;
        blHip = Math.sin(pB) * amp;
        brHip = Math.sin(pB + 0.38) * amp;
        targetBodyY += Math.abs(Math.sin(phase)) * 0.16;
        bodyPitch = Math.cos(phase) * 0.16;
      } else {
        // Diagonal trot walk
        flHip = Math.sin(phase) * amp;
        brHip = Math.sin(phase) * amp;
        frHip = Math.sin(phase + Math.PI) * amp;
        blHip = Math.sin(phase + Math.PI) * amp;
        targetBodyY += Math.abs(Math.sin(phase)) * 0.06;
        bodyPitch = Math.sin(phase * 2) * 0.04;
      }
      flKnee = Math.max(0, -Math.cos(phase)) * (isRun ? 0.75 : 0.45);
      frKnee = Math.max(0, -Math.cos(phase + Math.PI)) * (isRun ? 0.75 : 0.45);
      blKnee = Math.max(0, Math.cos(phase)) * (isRun ? 0.7 : 0.4);
      brKnee = Math.max(0, Math.cos(phase + Math.PI)) * (isRun ? 0.7 : 0.4);
      tailPitch = isRun ? 0.08 : 0.32;
      tailYaw = Math.sin(phase * 0.8) * 0.2;
    } else if (action === 'attack') {
      // Lunge forward + snapping jaws + pouncing forelimbs
      const lunge = Math.sin(progress * Math.PI);
      targetBodyY += lunge * 0.28;
      bodyPitch = -0.28 * lunge;
      headPitch = 0.22 * lunge;
      jawOpen = 0.65 * Math.sin(Math.min(1, progress * 1.4) * Math.PI);
      flHip = -0.75 * lunge;
      frHip = -0.75 * lunge;
      blHip = 0.52 * lunge;
      brHip = 0.52 * lunge;
      tailPitch = 0.55;
    } else if (action === 'hurt') {
      const recoil = Math.sin(progress * Math.PI);
      targetBodyY -= recoil * 0.14;
      bodyRoll = Math.sin(progress * Math.PI * 3) * 0.26;
      headYaw = Math.sin(progress * Math.PI * 3) * 0.38;
      jawOpen = 0.35 * recoil;
      tailPitch = -0.45;
    } else if (action === 'call-team') {
      // Dramatic kneel/collapse -> skyward wolf howl calling team
      const kneel = Math.min(1, progress * 2.2);
      targetBodyY = rig.baseBodyY - 0.34 * kneel;
      bodyPitch = -0.18 * kneel;
      headPitch = -0.82 * kneel;
      jawOpen = 0.52 * (0.65 + 0.35 * Math.sin(elapsed * 10.0));
      flHip = 0.65 * kneel;
      frHip = 0.65 * kneel;
      blHip = -0.55 * kneel;
      brHip = -0.55 * kneel;
      flKnee = 0.85 * kneel;
      frKnee = 0.85 * kneel;
      tailPitch = -0.35;
    }

    rig.bodyPivot.position.y = THREE.MathUtils.lerp(rig.bodyPivot.position.y, targetBodyY, smooth);
    rig.bodyPivot.rotation.x = THREE.MathUtils.lerp(rig.bodyPivot.rotation.x, bodyPitch, smooth);
    rig.bodyPivot.rotation.z = THREE.MathUtils.lerp(rig.bodyPivot.rotation.z, bodyRoll, smooth);
    rig.headPivot.rotation.x = THREE.MathUtils.lerp(rig.headPivot.rotation.x, headPitch, smooth);
    rig.headPivot.rotation.y = THREE.MathUtils.lerp(rig.headPivot.rotation.y, headYaw, smooth);
    rig.jawPivot.rotation.x = THREE.MathUtils.lerp(rig.jawPivot.rotation.x, jawOpen, smooth);
    rig.tailPivot.rotation.x = THREE.MathUtils.lerp(rig.tailPivot.rotation.x, tailPitch, smooth);
    rig.tailPivot.rotation.y = THREE.MathUtils.lerp(rig.tailPivot.rotation.y, tailYaw, smooth);
    if (rig.tailTipPivot) {
      rig.tailTipPivot.rotation.y = tailYaw * 0.8;
    }
    if (rig.earLeft && rig.earRight) {
      const earTwitch = idleVariant === 1 ? Math.sin(elapsed * 5.5) * 0.16 : 0;
      rig.earLeft.rotation.z = -0.12 + earTwitch;
      rig.earRight.rotation.z = 0.12 - earTwitch;
    }
    rig.legFL!.rotation.x = flHip;
    rig.legFR!.rotation.x = frHip;
    rig.legBL!.rotation.x = blHip;
    rig.legBR!.rotation.x = brHip;
    rig.kneeFL!.rotation.x = flKnee;
    rig.kneeFR!.rotation.x = frKnee;
    rig.kneeBL!.rotation.x = blKnee;
    rig.kneeBR!.rotation.x = brKnee;
    return;
  }

  // -----------------------------------------------------------------------
  // 2. BLACK CROW ANIMATION TRACKS (FLY + GROUND GAITS + ACTIONS)
  // -----------------------------------------------------------------------
  if (rig.species === 'black-crow') {
    const isFlying = action === 'fly';
    let targetBodyY = isFlying ? flightAltitude : rig.baseBodyY;
    let bodyPitch = isFlying ? -0.06 : -0.18;
    let bodyRoll = isFlying ? THREE.MathUtils.clamp(bankAngle, -0.45, 0.45) : 0;
    let headPitch = 0;
    let headYaw = 0;
    let beakOpen = 0;
    let wingInnerZ = -1.18; // folded by default on ground
    let wingOuterZ = -0.55;
    let wingSweepY = 0;
    let tailPitch = 0.18;
    let legSwing = 0;

    if (isFlying) {
      targetBodyY += Math.sin(elapsed * 3.1) * 0.24;
      // Alternate active flapping and soaring glide
      const glideGate = Math.sin(elapsed * 0.85);
      if (glideGate > -0.45) {
        const flap = Math.sin(elapsed * 9.5);
        wingInnerZ = flap * 0.68 + 0.12;
        wingOuterZ = flap * 0.42 - 0.18;
        wingSweepY = Math.cos(elapsed * 9.5) * 0.14;
      } else {
        // Soaring wings outstretched
        wingInnerZ = 0.14 + Math.sin(elapsed * 2.4) * 0.06;
        wingOuterZ = -0.08;
      }
      tailPitch = -0.08 + Math.sin(elapsed * 3.1) * 0.08;
      legSwing = 0.65; // tuck legs aft in flight
    } else if (action === 'idle') {
      targetBodyY += Math.sin(elapsed * 3.0) * 0.015;
      if (idleVariant === 1) {
        // Quick avian head-cock curiosity
        headYaw = Math.sin(elapsed * 2.2) * 0.48;
        headPitch = Math.sin(elapsed * 4.4) * 0.15;
      } else if (idleVariant === 2) {
        // Wing stretch / shake preen
        wingInnerZ = -0.55 + Math.sin(elapsed * 6.0) * 0.24;
        wingOuterZ = -0.25;
        tailPitch = 0.34;
      }
    } else if (action === 'walk' || action === 'run') {
      const isRun = action === 'run';
      const freq = isRun ? 11.0 : 6.8;
      const phase = elapsed * freq;
      const hop = Math.abs(Math.sin(phase));
      targetBodyY += hop * (isRun ? 0.18 : 0.08);
      bodyPitch = isRun ? 0.22 : 0.06;
      legSwing = Math.sin(phase) * (isRun ? 0.55 : 0.32);
      wingInnerZ = isRun ? -0.32 + Math.sin(phase) * 0.45 : -0.95;
      wingOuterZ = isRun ? -0.15 : -0.45;
    } else if (action === 'attack') {
      const strike = Math.sin(progress * Math.PI);
      targetBodyY += strike * 0.35;
      bodyPitch = 0.38 * strike;
      headPitch = 0.42 * strike;
      beakOpen = 0.58 * strike;
      wingInnerZ = 0.45 * strike;
      wingOuterZ = -0.2;
    } else if (action === 'hurt') {
      const flinch = Math.sin(progress * Math.PI);
      bodyRoll = Math.sin(progress * Math.PI * 3) * 0.38;
      wingInnerZ = -0.15;
      wingOuterZ = 0.35;
      beakOpen = 0.4 * flinch;
    } else if (action === 'call-team') {
      // Dramatic ground/low collapse + wide distress caw rallying squad
      const down = Math.min(1, progress * 2.2);
      targetBodyY = rig.baseBodyY - 0.24 * down;
      bodyPitch = -0.25 * down;
      headPitch = -0.68 * down;
      beakOpen = 0.62 * (0.6 + 0.4 * Math.sin(elapsed * 12.0));
      wingInnerZ = 0.32 * down + Math.sin(elapsed * 8.0) * 0.18;
      wingOuterZ = -0.25;
      tailPitch = 0.45;
    }

    rig.bodyPivot.position.y = THREE.MathUtils.lerp(rig.bodyPivot.position.y, targetBodyY, smooth);
    rig.bodyPivot.rotation.x = THREE.MathUtils.lerp(rig.bodyPivot.rotation.x, bodyPitch, smooth);
    rig.bodyPivot.rotation.z = THREE.MathUtils.lerp(rig.bodyPivot.rotation.z, bodyRoll, smooth);
    rig.headPivot.rotation.x = THREE.MathUtils.lerp(rig.headPivot.rotation.x, headPitch, smooth);
    rig.headPivot.rotation.y = THREE.MathUtils.lerp(rig.headPivot.rotation.y, headYaw, smooth);
    rig.jawPivot.rotation.x = THREE.MathUtils.lerp(rig.jawPivot.rotation.x, beakOpen, smooth);
    rig.tailPivot.rotation.x = THREE.MathUtils.lerp(rig.tailPivot.rotation.x, tailPitch, smooth);

    rig.wingLeftInner!.rotation.z = THREE.MathUtils.lerp(rig.wingLeftInner!.rotation.z, wingInnerZ, smooth);
    rig.wingRightInner!.rotation.z = THREE.MathUtils.lerp(rig.wingRightInner!.rotation.z, -wingInnerZ, smooth);
    rig.wingLeftInner!.rotation.y = wingSweepY;
    rig.wingRightInner!.rotation.y = -wingSweepY;
    rig.wingLeftOuter!.rotation.z = THREE.MathUtils.lerp(rig.wingLeftOuter!.rotation.z, wingOuterZ, smooth);
    rig.wingRightOuter!.rotation.z = THREE.MathUtils.lerp(rig.wingRightOuter!.rotation.z, -wingOuterZ, smooth);

    rig.legBL!.rotation.x = legSwing;
    rig.legBR!.rotation.x = isFlying ? legSwing : -legSwing;
    return;
  }

  // -----------------------------------------------------------------------
  // 3. DOLPHIN ANIMATION TRACKS (SWIM + BREACH + LAND/SHORE SLIDE + ACTIONS)
  // -----------------------------------------------------------------------
  let targetBodyY = rig.baseBodyY;
  let bodyPitch = 0;
  let bodyRoll = THREE.MathUtils.clamp(bankAngle * 0.7, -0.35, 0.35);
  let headPitch = 0;
  let headYaw = 0;
  let jawOpen = 0;
  let midX = 0;
  let pedX = 0;
  let flukeX = 0;
  let pecRot = 0;

  if (action === 'swim' || action === 'run') {
    const freq = action === 'run' ? 9.2 : 6.4;
    const phase = elapsed * freq;
    // Dolphin sinusoidal dorsal-ventral propulsion + playful breach crest
    const breach = Math.max(0, Math.sin(elapsed * 2.3)) * (action === 'run' ? 0.58 : 0.34);
    targetBodyY = 0.26 + breach;
    bodyPitch = -Math.cos(elapsed * 2.3) * (action === 'run' ? 0.34 : 0.16);
    midX = Math.sin(phase) * 0.24;
    pedX = Math.sin(phase - 0.85) * 0.32;
    flukeX = Math.sin(phase - 1.6) * 0.44;
    pecRot = Math.sin(phase) * 0.18;
  } else if (action === 'walk') {
    const phase = elapsed * 4.5;
    targetBodyY = 0.22 + Math.abs(Math.sin(phase)) * 0.12;
    midX = Math.sin(phase) * 0.16;
    pedX = Math.sin(phase - 0.7) * 0.22;
    flukeX = Math.sin(phase - 1.3) * 0.28;
  } else if (action === 'idle') {
    targetBodyY = 0.28 + Math.sin(elapsed * 2.2) * 0.08;
    midX = Math.sin(elapsed * 2.4) * 0.08;
    flukeX = Math.sin(elapsed * 2.4 - 1.0) * 0.14;
    if (idleVariant === 1) {
      headYaw = Math.sin(elapsed * 1.9) * 0.24;
      pecRot = Math.sin(elapsed * 3.8) * 0.22;
    } else if (idleVariant === 2) {
      // Gentle playful barrel-tilt & tail slap
      bodyRoll = Math.sin(elapsed * 2.1) * 0.28;
      flukeX = Math.sin(elapsed * 5.2) * 0.34;
    }
  } else if (action === 'attack') {
    // Tail-whip spin lunge
    const strike = Math.sin(progress * Math.PI);
    targetBodyY = 0.38 + strike * 0.45;
    bodyPitch = -0.32 * strike;
    jawOpen = 0.55 * strike;
    midX = strike * 0.38;
    flukeX = -strike * 0.58;
  } else if (action === 'hurt') {
    const recoil = Math.sin(progress * Math.PI);
    bodyRoll = Math.sin(progress * Math.PI * 3) * 0.42;
    jawOpen = 0.35 * recoil;
    midX = -0.25 * recoil;
  } else if (action === 'call-team') {
    // Roll onto side/belly & arch skyward emitting high-frequency sonar whistle
    const call = Math.min(1, progress * 2.0);
    targetBodyY = 0.08 + Math.sin(elapsed * 4.0) * 0.06;
    bodyRoll = 0.38 * call;
    headPitch = -0.52 * call;
    jawOpen = 0.46 * (0.6 + 0.4 * Math.sin(elapsed * 11.0));
    flukeX = Math.sin(elapsed * 7.5) * 0.35;
  }

  rig.bodyPivot.position.y = THREE.MathUtils.lerp(rig.bodyPivot.position.y, targetBodyY, smooth);
  rig.bodyPivot.rotation.x = THREE.MathUtils.lerp(rig.bodyPivot.rotation.x, bodyPitch, smooth);
  rig.bodyPivot.rotation.z = THREE.MathUtils.lerp(rig.bodyPivot.rotation.z, bodyRoll, smooth);
  rig.headPivot.rotation.x = THREE.MathUtils.lerp(rig.headPivot.rotation.x, headPitch, smooth);
  rig.headPivot.rotation.y = THREE.MathUtils.lerp(rig.headPivot.rotation.y, headYaw, smooth);
  rig.jawPivot.rotation.x = THREE.MathUtils.lerp(rig.jawPivot.rotation.x, jawOpen, smooth);
  rig.midSpine!.rotation.x = THREE.MathUtils.lerp(rig.midSpine!.rotation.x, midX, smooth);
  rig.peduncle!.rotation.x = THREE.MathUtils.lerp(rig.peduncle!.rotation.x, pedX, smooth);
  rig.tailPivot.rotation.x = THREE.MathUtils.lerp(rig.tailPivot.rotation.x, flukeX, smooth);
  rig.pectoralLeft!.rotation.x = pecRot;
  rig.pectoralRight!.rotation.x = -pecRot;
}
