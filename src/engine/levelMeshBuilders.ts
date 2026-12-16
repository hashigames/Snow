import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { LevelEntityRecord, SpawnFlagTargetKind } from './levelEditorTypes';
import { getTerrainHeight, isInWater, WATER_LEVEL } from './simulation';
import { buildAnimalRig, updateAnimalRigAnimation } from './animalBuilder';
import { createAnimeGradientMap, createMistUniforms, type MistUniforms } from './toonMaterials';
import { applySnowAccumulationAndFrostRim } from './HorrorShaders';
import type { ProceduralTexturePack } from './textures';
import {
  buildAegis6x6TankModel,
  buildExpedition4x4Model,
  buildFrogBuggyModel,
  buildSolarisInterceptorModel,
  buildValkyrieSuperbikeModel,
  createVehicleGlassMaterial,
} from './referenceVehicles';

export interface BuiltEntityVisual {
  visualRoot: THREE.Group;
  turretPivot?: THREE.Object3D;
  gatePart?: THREE.Object3D;
  gateClosedPos?: THREE.Vector3;
  gateOpenOffset?: THREE.Vector3;
  protectorRing?: THREE.Mesh;
  flagCloth?: THREE.Mesh;
  wheelMeshes?: THREE.Object3D[];
  dispose: () => void;
}

const r2GltfLoader = new GLTFLoader();

function track(
  geos: THREE.BufferGeometry[],
  mats: THREE.Material[],
) {
  return {
    g<T extends THREE.BufferGeometry>(geo: T): T {
      geos.push(geo);
      return geo;
    },
    m<T extends THREE.Material>(mat: T): T {
      mats.push(mat);
      return mat;
    },
  };
}

function getSpawnFlagColor(kind?: SpawnFlagTargetKind): number {
  switch (kind) {
    case 'human':
      return 0x10b981;
    case 'vehicle':
      return 0xf59e0b;
    case 'tank':
      return 0x38bdf8;
    case 'boat':
      return 0x0ea5e9;
    case 'enemy':
      return 0xef4444;
    default:
      return 0x38bdf8;
  }
}

export function createProceduralEntityVisual(
  record: LevelEntityRecord,
  isSoftwareGl: boolean,
): BuiltEntityVisual {
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const t = track(geos, mats);
  const root = new THREE.Group();
  root.name = `entity-visual-${record.id}`;

  const grad = createAnimeGradientMap();
  const matSteel = t.m(
    applySnowAccumulationAndFrostRim(
      new THREE.MeshStandardMaterial({ color: 0x3b4859, roughness: 0.42, metalness: 0.72 }),
      { snowStrength: 0.35 },
    ),
  );
  const matArmor = t.m(
    applySnowAccumulationAndFrostRim(
      new THREE.MeshStandardMaterial({ color: 0x4b5c6b, roughness: 0.55, metalness: 0.48 }),
      { snowStrength: 0.48 },
    ),
  );
  const matDark = t.m(
    new THREE.MeshStandardMaterial({ color: 0x18202c, roughness: 0.78, metalness: 0.25 }),
  );
  const matAmber = t.m(
    new THREE.MeshStandardMaterial({
      color: 0xe59f24,
      roughness: 0.45,
      metalness: 0.35,
      emissive: 0x451a03,
      emissiveIntensity: 0.3,
    }),
  );
  const matWood = t.m(
    applySnowAccumulationAndFrostRim(
      new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.85, metalness: 0.05 }),
      { snowStrength: 0.45 },
    ),
  );
  const matWhiteTrim = t.m(
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5, metalness: 0.12 }),
  );

  let turretPivot: THREE.Object3D | undefined;
  let gatePart: THREE.Object3D | undefined;
  let gateClosedPos: THREE.Vector3 | undefined;
  let gateOpenOffset: THREE.Vector3 | undefined;
  let protectorRing: THREE.Mesh | undefined;
  let flagCloth: THREE.Mesh | undefined;
  const wheelMeshes: THREE.Object3D[] = [];
  let usedReferenceVehicle = false;

  const matCabGlass = t.m(createVehicleGlassMaterial(isSoftwareGl));
  const tid = record.templateId;

  // 0. NEW 5 REFERENCE VEHICLES & HEAVY 6x6 TANK (shared procedural rigs with optical glass & flags)
  if (
    tid === 'veh-frog-buggy' ||
    tid === 'veh-solaris-interceptor' ||
    tid === 'veh-expedition-4x4' ||
    tid === 'veh-valkyrie-bike' ||
    tid === 'tank-aegis-6x6'
  ) {
    usedReferenceVehicle = true;
    const { mist } = getPetRigResources();
    const refOpts = {
      textures: getFallbackEditorTextures(),
      gradientMap: grad,
      mistUniforms: mist,
      isSoftwareGl,
    };
    const built =
      tid === 'veh-frog-buggy'
        ? buildFrogBuggyModel(root, refOpts)
        : tid === 'veh-solaris-interceptor'
          ? buildSolarisInterceptorModel(root, refOpts)
          : tid === 'veh-expedition-4x4'
            ? buildExpedition4x4Model(root, refOpts)
            : tid === 'veh-valkyrie-bike'
              ? buildValkyrieSuperbikeModel(root, refOpts)
              : buildAegis6x6TankModel(root, refOpts);
    wheelMeshes.push(...built.wheels);
    if (built.flagNodes[0]) {
      flagCloth = built.flagNodes[0].mesh;
    }
  }
  // 1. TANKS (Tracked Heavy Tanks & Siege Tanks)
  else if (record.category === 'tanks' || tid.startsWith('tank-')) {
    const isSiege = tid === 'tank-aegis';
    const hullColor = isSiege ? 0x644b3c : 0x3f5365;
    const matHull = t.m(
      applySnowAccumulationAndFrostRim(
        new THREE.MeshStandardMaterial({ color: hullColor, roughness: 0.48, metalness: 0.52 }),
        { snowStrength: 0.55 },
      ),
    );

    // Track sponsons (left & right)
    for (const sx of [-1.22, 1.22]) {
      const trackPod = new THREE.Mesh(t.g(new THREE.BoxGeometry(0.62, 0.78, 4.35)), matDark);
      trackPod.position.set(sx, 0.46, 0);
      trackPod.castShadow = !isSoftwareGl;
      root.add(trackPod);

      for (let w = -1.6; w <= 1.61; w += 0.8) {
        const wheel = new THREE.Mesh(t.g(new THREE.CylinderGeometry(0.32, 0.32, 0.68, 12)), matSteel);
        wheel.rotation.z = Math.PI * 0.5;
        wheel.position.set(sx, 0.34, w);
        wheelMeshes.push(wheel);
        root.add(wheel);
      }
    }

    // Main sloped armored chassis
    const hull = new THREE.Mesh(t.g(new THREE.BoxGeometry(2.05, 0.72, 3.9)), matHull);
    hull.position.set(0, 0.72, 0);
    hull.castShadow = !isSoftwareGl;
    root.add(hull);

    // Front glacis armor plate
    const glacis = new THREE.Mesh(t.g(new THREE.BoxGeometry(1.96, 0.45, 1.05)), matSteel);
    glacis.position.set(0, 0.72, 1.98);
    glacis.rotation.x = 0.42;
    root.add(glacis);

    if (isSiege) {
      // Heavy snowplow dozer blade
      const plow = new THREE.Mesh(t.g(new THREE.BoxGeometry(2.9, 0.72, 0.25)), matAmber);
      plow.position.set(0, 0.45, 2.55);
      plow.rotation.x = -0.25;
      root.add(plow);
    }

    // Twin headlights
    for (const lx of [-0.72, 0.72]) {
      const lamp = new THREE.Mesh(
        t.g(new THREE.SphereGeometry(0.11, 8, 8)),
        t.m(new THREE.MeshBasicMaterial({ color: 0xfef08a })),
      );
      lamp.position.set(lx, 0.88, 2.05);
      root.add(lamp);
    }

    // Turret pivot (rotates smoothly in combat!)
    turretPivot = new THREE.Group();
    turretPivot.position.set(0, 1.12, -0.1);
    const turret = new THREE.Mesh(t.g(new THREE.BoxGeometry(1.58, 0.58, 1.95)), matHull);
    turret.position.y = 0.26;
    turret.castShadow = !isSoftwareGl;
    turretPivot.add(turret);

    const cupola = new THREE.Mesh(t.g(new THREE.CylinderGeometry(0.36, 0.42, 0.28, 10)), matSteel);
    cupola.position.set(-0.35, 0.64, -0.2);
    turretPivot.add(cupola);

    const barrel = new THREE.Mesh(
      t.g(new THREE.CylinderGeometry(isSiege ? 0.14 : 0.09, isSiege ? 0.18 : 0.12, isSiege ? 2.1 : 2.9, 10)),
      matSteel,
    );
    barrel.rotation.x = Math.PI * 0.5;
    barrel.position.set(0, 0.3, isSiege ? 1.5 : 1.95);
    turretPivot.add(barrel);

    const brake = new THREE.Mesh(t.g(new THREE.BoxGeometry(0.28, 0.28, 0.32)), matDark);
    brake.position.set(0, 0.3, isSiege ? 2.55 : 3.35);
    turretPivot.add(brake);

    root.add(turretPivot);
  }
  // 2. VEHICLES (Armored Trucks, APCs, Buggies, Excavators)
  else if (record.category === 'vehicles' || tid.startsWith('veh-')) {
    const isBuggy = tid === 'veh-nomad';
    const isHeavy = tid === 'veh-ironclad' || tid === 'veh-sentinel-apc';
    const isExcavator = tid === 'veh-excavator';
    const bodyColor = isExcavator ? 0xd97706 : isBuggy ? 0xb45309 : isHeavy ? 0x334155 : 0x7f1d1d;
    const matBody = t.m(
      applySnowAccumulationAndFrostRim(
        new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.46, metalness: 0.5 }),
        { snowStrength: 0.5 },
      ),
    );
    const width = isHeavy ? 2.2 : isBuggy ? 1.55 : 1.85;
    const length = isHeavy ? 4.4 : isBuggy ? 2.85 : 3.5;

    const chassis = new THREE.Mesh(t.g(new THREE.BoxGeometry(width, 0.72, length)), matBody);
    chassis.position.set(0, 0.72, 0);
    chassis.castShadow = !isSoftwareGl;
    root.add(chassis);

    const cab = new THREE.Mesh(t.g(new THREE.BoxGeometry(width * 0.84, 0.72, length * 0.44)), matCabGlass);
    cab.position.set(0, 1.38, length * 0.12);
    cab.renderOrder = 5;
    root.add(cab);

    const roofRack = new THREE.Mesh(t.g(new THREE.BoxGeometry(width * 0.78, 0.14, length * 0.36)), matAmber);
    roofRack.position.set(0, 1.8, length * 0.12);
    root.add(roofRack);

    if (isExcavator) {
      turretPivot = new THREE.Group();
      turretPivot.position.set(0, 1.15, 0);
      const boom = new THREE.Mesh(t.g(new THREE.BoxGeometry(0.28, 1.8, 0.34)), matAmber);
      boom.position.set(0.4, 0.8, 0.8);
      boom.rotation.x = 0.55;
      turretPivot.add(boom);
      const bucket = new THREE.Mesh(t.g(new THREE.BoxGeometry(0.65, 0.45, 0.55)), matSteel);
      bucket.position.set(0.4, 1.25, 1.65);
      turretPivot.add(bucket);
      root.add(turretPivot);
    }

    // 4-6 rugged snow tires
    const zOffsets = isHeavy ? [-1.5, 0, 1.5] : [-length * 0.34, length * 0.34];
    for (const wz of zOffsets) {
      for (const wx of [-width * 0.52, width * 0.52]) {
        const tire = new THREE.Mesh(t.g(new THREE.CylinderGeometry(0.42, 0.42, 0.34, 12)), matDark);
        tire.rotation.z = Math.PI * 0.5;
        tire.position.set(wx, 0.42, wz);
        wheelMeshes.push(tire);
        root.add(tire);
      }
    }
  }
  // 3. BOATS (Ice Cutters, Zodiacs, Galleons)
  else if (record.category === 'boats' || tid.startsWith('boat-')) {
    const isZodiac = tid === 'boat-zodiac';
    const isFrigate = tid === 'boat-galleon';
    const len = isFrigate ? 7.6 : isZodiac ? 3.8 : 5.4;
    const beam = isFrigate ? 2.4 : isZodiac ? 1.65 : 1.9;
    const matHull = t.m(
      new THREE.MeshStandardMaterial({
        color: isFrigate ? 0x4b3322 : isZodiac ? 0x1e293b : 0x3b4d63,
        roughness: 0.55,
        metalness: isFrigate ? 0.15 : 0.45,
      }),
    );

    const hull = new THREE.Mesh(t.g(new THREE.BoxGeometry(beam, 0.85, len)), matHull);
    hull.position.set(0, 0.32, 0);
    hull.castShadow = !isSoftwareGl;
    root.add(hull);

    const bow = new THREE.Mesh(t.g(new THREE.ConeGeometry(beam * 0.52, len * 0.32, 4)), matHull);
    bow.rotation.x = Math.PI * 0.5;
    bow.rotation.y = Math.PI * 0.25;
    bow.position.set(0, 0.38, len * 0.62);
    root.add(bow);

    const cabin = new THREE.Mesh(t.g(new THREE.BoxGeometry(beam * 0.68, 0.95, len * 0.32)), matWhiteTrim);
    cabin.position.set(0, 1.1, -len * 0.08);
    root.add(cabin);

    if (isFrigate) {
      const mast = new THREE.Mesh(t.g(new THREE.CylinderGeometry(0.08, 0.12, 4.4, 8)), matWood);
      mast.position.set(0, 2.7, 0.3);
      root.add(mast);
      const sail = new THREE.Mesh(
        t.g(new THREE.PlaneGeometry(2.1, 1.9)),
        t.m(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, side: THREE.DoubleSide, roughness: 0.8 })),
      );
      sail.position.set(0, 3.1, 0.4);
      root.add(sail);
    }

    const beacon = new THREE.Mesh(
      t.g(new THREE.SphereGeometry(0.14, 8, 8)),
      t.m(new THREE.MeshBasicMaterial({ color: 0x38bdf8 })),
    );
    beacon.position.set(0, 1.7, -len * 0.08);
    root.add(beacon);
  }
  // 4. HUMANS & OPERATIVES
  else if (record.category === 'humans' || tid.startsWith('human-')) {
    const suitColor =
      tid === 'human-medic' ? 0x10b981 : tid === 'human-engineer' ? 0xe11d48 : 0x3b82f6;
    const coatMat = t.m(new THREE.MeshStandardMaterial({ color: suitColor, roughness: 0.65, metalness: 0.1 }));
    const skinMat = t.m(new THREE.MeshStandardMaterial({ color: 0xf3cfb6, roughness: 0.72, metalness: 0.05 }));

    for (const lx of [-0.14, 0.14]) {
      const leg = new THREE.Mesh(t.g(new THREE.CapsuleGeometry(0.09, 0.52, 4, 6)), matDark);
      leg.position.set(lx, 0.38, 0);
      root.add(leg);
    }
    const torso = new THREE.Mesh(t.g(new THREE.CapsuleGeometry(0.24, 0.55, 6, 8)), coatMat);
    torso.position.set(0, 1.04, 0);
    torso.castShadow = !isSoftwareGl;
    root.add(torso);

    const head = new THREE.Mesh(t.g(new THREE.SphereGeometry(0.19, 12, 10)), skinMat);
    head.position.set(0, 1.56, 0);
    root.add(head);

    const visor = new THREE.Mesh(
      t.g(new THREE.BoxGeometry(0.26, 0.09, 0.12)),
      t.m(new THREE.MeshBasicMaterial({ color: 0x38bdf8 })),
    );
    visor.position.set(0, 1.58, 0.15);
    root.add(visor);

    const pack = new THREE.Mesh(t.g(new THREE.BoxGeometry(0.32, 0.38, 0.18)), matSteel);
    pack.position.set(0, 1.08, -0.24);
    root.add(pack);
  }
  // 5. BUILDINGS (Foundries, Drydocks, Kennels, Watchtowers, Gatehouses)
  else if (record.category === 'buildings' || tid.startsWith('bldg-')) {
    if (tid === 'bldg-gatehouse') {
      // Twin armored gate pillars + animated sliding steel/cyan gate
      for (const px of [-2.8, 2.8]) {
        const pillar = new THREE.Mesh(t.g(new THREE.BoxGeometry(1.1, 3.8, 1.25)), matSteel);
        pillar.position.set(px, 1.9, 0);
        pillar.castShadow = !isSoftwareGl;
        root.add(pillar);
        const beacon = new THREE.Mesh(
          t.g(new THREE.SphereGeometry(0.18, 8, 8)),
          t.m(new THREE.MeshBasicMaterial({ color: 0x38bdf8 })),
        );
        beacon.position.set(px, 3.95, 0);
        root.add(beacon);
      }
      const lintel = new THREE.Mesh(t.g(new THREE.BoxGeometry(6.8, 0.55, 1.0)), matDark);
      lintel.position.set(0, 3.7, 0);
      root.add(lintel);

      const leaf = new THREE.Group();
      const gatePanel = new THREE.Mesh(t.g(new THREE.BoxGeometry(4.6, 2.75, 0.28)), matAmber);
      gatePanel.position.y = 1.45;
      leaf.add(gatePanel);
      for (let bx = -1.6; bx <= 1.61; bx += 0.8) {
        const bar = new THREE.Mesh(t.g(new THREE.BoxGeometry(0.14, 2.8, 0.34)), matDark);
        bar.position.set(bx, 1.45, 0);
        leaf.add(bar);
      }
      root.add(leaf);
      gatePart = leaf;
      gateClosedPos = new THREE.Vector3(0, 0, 0);
      gateOpenOffset = new THREE.Vector3(0, 2.9, 0);
    } else if (tid === 'bldg-watchtower') {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.Mesh(t.g(new THREE.CylinderGeometry(0.11, 0.16, 6.2, 6)), matWood);
          leg.position.set(sx * 0.9, 3.1, sz * 0.9);
          root.add(leg);
        }
      }
      const deck = new THREE.Mesh(t.g(new THREE.BoxGeometry(2.6, 0.26, 2.6)), matSteel);
      deck.position.y = 5.6;
      root.add(deck);
      const cabin = new THREE.Mesh(t.g(new THREE.BoxGeometry(1.8, 1.4, 1.8)), matArmor);
      cabin.position.y = 6.4;
      root.add(cabin);
      const roof = new THREE.Mesh(t.g(new THREE.ConeGeometry(1.7, 1.1, 4)), matDark);
      roof.position.y = 7.65;
      roof.rotation.y = Math.PI * 0.25;
      root.add(roof);
    } else {
      // Modular industrial Workshop / Foundry / Drydock / Kennel
      const accent =
        tid === 'bldg-tank-foundry'
          ? 0xf59e0b
          : tid === 'bldg-naval-drydock'
            ? 0x0ea5e9
            : 0xa855f7;
      const matTrim = t.m(
        new THREE.MeshStandardMaterial({
          color: accent,
          roughness: 0.4,
          metalness: 0.5,
          emissive: accent,
          emissiveIntensity: 0.22,
        }),
      );
      const pad = new THREE.Mesh(t.g(new THREE.BoxGeometry(5.6, 0.35, 5.2)), matDark);
      pad.position.y = 0.18;
      root.add(pad);
      const hall = new THREE.Mesh(t.g(new THREE.BoxGeometry(4.4, 2.5, 4.0)), matArmor);
      hall.position.set(0, 1.55, -0.2);
      hall.castShadow = !isSoftwareGl;
      root.add(hall);
      const roof = new THREE.Mesh(t.g(new THREE.BoxGeometry(4.7, 0.45, 4.3)), matSteel);
      roof.position.set(0, 2.95, -0.2);
      root.add(roof);
      const gantry = new THREE.Mesh(t.g(new THREE.BoxGeometry(3.2, 0.28, 0.55)), matTrim);
      gantry.position.set(0, 2.55, 1.9);
      root.add(gantry);
      const chimney = new THREE.Mesh(t.g(new THREE.CylinderGeometry(0.28, 0.36, 1.8, 8)), matSteel);
      chimney.position.set(1.4, 3.6, -1.1);
      root.add(chimney);
    }
  }
  // 6. SPAWN AREA FLAGS
  else if (record.category === 'spawn-flags' || tid.startsWith('flag-')) {
    const flagCol = getSpawnFlagColor(record.spawnFlagKind);
    const matBanner = t.m(
      new THREE.MeshStandardMaterial({
        color: flagCol,
        emissive: flagCol,
        emissiveIntensity: 0.45,
        roughness: 0.4,
        side: THREE.DoubleSide,
      }),
    );
    const baseRing = new THREE.Mesh(
      t.g(new THREE.RingGeometry(1.15, 1.45, 24)),
      t.m(
        new THREE.MeshBasicMaterial({
          color: flagCol,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
        }),
      ),
    );
    baseRing.rotation.x = -Math.PI * 0.5;
    baseRing.position.y = 0.08;
    root.add(baseRing);

    const plinth = new THREE.Mesh(t.g(new THREE.CylinderGeometry(0.32, 0.48, 0.28, 12)), matSteel);
    plinth.position.y = 0.14;
    root.add(plinth);

    const pole = new THREE.Mesh(t.g(new THREE.CylinderGeometry(0.06, 0.075, 4.1, 8)), matWhiteTrim);
    pole.position.y = 2.05;
    root.add(pole);

    const finial = new THREE.Mesh(t.g(new THREE.OctahedronGeometry(0.18, 0)), matAmber);
    finial.position.y = 4.18;
    root.add(finial);

    const clothGeo = t.g(new THREE.PlaneGeometry(1.7, 0.95, 10, 4));
    clothGeo.translate(0.88, 3.55, 0);
    flagCloth = new THREE.Mesh(clothGeo, matBanner);
    root.add(flagCloth);
  }
  // 7. PROPS (Security Grid, Fuel Barrel, Ration Crate, Ammo Cache, Secret Terminal, Push Button, Pine, Boulder)
  else {
    if (tid === 'prop-security-grid') {
      for (const px of [-2.2, 2.2]) {
        const post = new THREE.Mesh(t.g(new THREE.CylinderGeometry(0.18, 0.22, 2.6, 8)), matSteel);
        post.position.set(px, 1.3, 0);
        root.add(post);
      }
      const gridGroup = new THREE.Group();
      const gridMat = t.m(
        new THREE.MeshStandardMaterial({
          color: 0x06b6d4,
          emissive: 0x0891b2,
          emissiveIntensity: 0.9,
          transparent: true,
          opacity: 0.78,
        }),
      );
      for (const gy of [0.65, 1.3, 1.95]) {
        const beam = new THREE.Mesh(t.g(new THREE.CylinderGeometry(0.05, 0.05, 4.2, 8)), gridMat);
        beam.rotation.z = Math.PI * 0.5;
        beam.position.y = gy;
        gridGroup.add(beam);
      }
      root.add(gridGroup);
      gatePart = gridGroup;
      gateClosedPos = new THREE.Vector3(0, 0, 0);
      gateOpenOffset = new THREE.Vector3(0, -2.4, 0);
    } else if (tid === 'prop-fuel-barrel') {
      const barrelMat = t.m(
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45, metalness: 0.45 }),
      );
      for (const [bx, bz] of [
        [-0.36, 0.2],
        [0.36, 0.15],
        [0, -0.35],
      ]) {
        const cyl = new THREE.Mesh(t.g(new THREE.CylinderGeometry(0.32, 0.32, 1.05, 12)), barrelMat);
        cyl.position.set(bx, 0.53, bz);
        cyl.castShadow = !isSoftwareGl;
        root.add(cyl);
        const stripe = new THREE.Mesh(t.g(new THREE.CylinderGeometry(0.33, 0.33, 0.16, 12)), matAmber);
        stripe.position.set(bx, 0.68, bz);
        root.add(stripe);
      }
    } else if (tid === 'prop-ration-crate') {
      const crateMat = t.m(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.65 }));
      const box = new THREE.Mesh(t.g(new THREE.BoxGeometry(1.15, 0.72, 0.85)), crateMat);
      box.position.y = 0.36;
      root.add(box);
      const cross = new THREE.Mesh(t.g(new THREE.BoxGeometry(0.45, 0.06, 0.14)), matWhiteTrim);
      cross.position.y = 0.74;
      root.add(cross);
    } else if (tid === 'prop-ammo-cache') {
      const crate = new THREE.Mesh(t.g(new THREE.BoxGeometry(1.3, 0.68, 0.88)), matSteel);
      crate.position.y = 0.34;
      root.add(crate);
      const band = new THREE.Mesh(t.g(new THREE.BoxGeometry(1.34, 0.14, 0.92)), matAmber);
      band.position.y = 0.48;
      root.add(band);
    } else if (tid === 'prop-secret-relic') {
      const plinth = new THREE.Mesh(t.g(new THREE.CylinderGeometry(0.45, 0.62, 0.95, 8)), matDark);
      plinth.position.y = 0.48;
      root.add(plinth);
      const crystal = new THREE.Mesh(
        t.g(new THREE.OctahedronGeometry(0.36, 0)),
        t.m(
          new THREE.MeshStandardMaterial({
            color: 0xc084fc,
            emissive: 0x9333ea,
            emissiveIntensity: 1.2,
            roughness: 0.2,
          }),
        ),
      );
      crystal.position.y = 1.45;
      root.add(crystal);
    } else if (tid === 'prop-push-button') {
      const stand = new THREE.Mesh(t.g(new THREE.CylinderGeometry(0.14, 0.22, 1.15, 8)), matSteel);
      stand.position.y = 0.58;
      root.add(stand);
      const panel = new THREE.Mesh(t.g(new THREE.BoxGeometry(0.54, 0.42, 0.32)), matDark);
      panel.position.y = 1.22;
      panel.rotation.x = -0.35;
      root.add(panel);
      const btn = new THREE.Mesh(
        t.g(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 12)),
        t.m(
          new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: 0x0284c7,
            emissiveIntensity: 1.0,
          }),
        ),
      );
      btn.position.set(0, 1.38, 0.08);
      root.add(btn);
    } else if (tid === 'prop-pine-tree') {
      const trunk = new THREE.Mesh(t.g(new THREE.CylinderGeometry(0.18, 0.28, 1.8, 7)), matWood);
      trunk.position.y = 0.9;
      root.add(trunk);
      const pineMat = t.m(
        applySnowAccumulationAndFrostRim(
          new THREE.MeshStandardMaterial({ color: 0x1e462e, roughness: 0.85 }),
          { snowStrength: 0.72 },
        ),
      );
      for (let layer = 0; layer < 3; layer++) {
        const cone = new THREE.Mesh(
          t.g(new THREE.ConeGeometry(1.45 - layer * 0.32, 1.9 - layer * 0.25, 7)),
          pineMat,
        );
        cone.position.y = 2.0 + layer * 1.15;
        cone.castShadow = !isSoftwareGl;
        root.add(cone);
      }
    } else {
      // Boulder / Barricade fallback
      const isBoulder = tid === 'prop-boulder';
      if (isBoulder) {
        const rockMat = t.m(
          applySnowAccumulationAndFrostRim(
            new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9, metalness: 0.05 }),
            { snowStrength: 0.65 },
          ),
        );
        const rock = new THREE.Mesh(t.g(new THREE.DodecahedronGeometry(1.15, 0)), rockMat);
        rock.scale.set(1.2, 0.85, 1.05);
        rock.position.y = 0.75;
        rock.castShadow = !isSoftwareGl;
        root.add(rock);
      } else {
        const wall = new THREE.Mesh(t.g(new THREE.BoxGeometry(3.4, 1.35, 0.65)), matArmor);
        wall.position.y = 0.68;
        wall.castShadow = !isSoftwareGl;
        root.add(wall);
      }
    }
  }

  // Optional Protector Dome Ring (visible when protector.enabled is active)
  const ringMat = t.m(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const ringGeo = t.g(new THREE.RingGeometry(0.92, 1.0, 32));
  ringGeo.rotateX(-Math.PI * 0.5);
  protectorRing = new THREE.Mesh(ringGeo, ringMat);
  protectorRing.position.y = 0.1;
  protectorRing.visible = record.interactive.protector.enabled;
  const pRad = Math.max(1.5, record.interactive.protector.defenseRadius);
  protectorRing.scale.set(pRad, 1, pRad);
  root.add(protectorRing);

  return {
    visualRoot: root,
    turretPivot,
    gatePart,
    gateClosedPos,
    gateOpenOffset,
    protectorRing,
    flagCloth,
    wheelMeshes,
    dispose: () => {
      if (usedReferenceVehicle) {
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry.dispose();
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose());
            } else {
              obj.material.dispose();
            }
          }
        });
      }
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      grad.dispose();
    },
  };
}

/**
 * Loads a custom Cloudflare R2 .glb / .gltf model URL, normalizes it to a grounded
 * bottom-center footprint matching the procedural mesh scale, and swaps cleanly.
 */
export async function loadR2MeshReplacement(url: string): Promise<THREE.Group> {
  const trimmed = url.trim();
  if (!trimmed) {
    throw new Error('Empty R2 model URL.');
  }
  const gltf = await r2GltfLoader.loadAsync(trimmed);
  const container = new THREE.Group();
  const model = gltf.scene || gltf.scenes[0];
  if (!model) {
    throw new Error('GLB archive contains no scene.');
  }

  // Normalize bounding box to reasonable 2.6m ground footprint centered at X/Z=0, minY=0
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const targetMax = 3.2;
  const normScale = maxDim > 0.01 ? targetMax / maxDim : 1;

  model.scale.multiplyScalar(normScale);
  model.position.set(
    -center.x * normScale,
    -box.min.y * normScale,
    -center.z * normScale,
  );
  model.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
  container.add(model);
  return container;
}

let petGradMap: THREE.DataTexture | null = null;
let petMistUniforms: MistUniforms | null = null;
let cachedFallbackTextures: ProceduralTexturePack | null = null;

function makeDummyCanvasTex(bgHex: string, emblem = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 64, 64);
  if (emblem) {
    ctx.fillStyle = '#c42838';
    ctx.fillRect(0, 24, 64, 16);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(32, 32, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getFallbackEditorTextures(): ProceduralTexturePack {
  if (!cachedFallbackTextures) {
    const base = makeDummyCanvasTex('#d8dee9');
    const flagEnsign = makeDummyCanvasTex('#1e3a5f', true);
    const flagPennant = makeDummyCanvasTex('#b91c1c', true);
    cachedFallbackTextures = {
      snowBump: base,
      stoneMap: base,
      stoneBump: base,
      woodMap: base,
      woodBump: base,
      plasterMap: base,
      plasterBump: base,
      shingleMap: base,
      shingleBump: base,
      iceMap: base,
      iceBump: base,
      particleSoft: base,
      contactShadow: base,
      footprintMap: base,
      sailMap: base,
      shipHullMap: base,
      galleonHullMap: base,
      wolvesEmblemMap: flagEnsign,
      flagUnionMap: flagEnsign,
      flagEnsignMap: flagEnsign,
      flagPennantMap: flagPennant,
      dispose: () => {},
    };
  }
  return cachedFallbackTextures;
}

function getPetRigResources(): { grad: THREE.DataTexture; mist: MistUniforms } {
  if (!petGradMap) {
    petGradMap = createAnimeGradientMap();
  }
  if (!petMistUniforms) {
    const tex = new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat);
    tex.needsUpdate = true;
    petMistUniforms = createMistUniforms(tex);
    petMistUniforms.uMistEnabled.value = 0.0;
  }
  return { grad: petGradMap, mist: petMistUniforms };
}

export function buildCompanionPetMesh(
  petKind: 'pet-wolf' | 'pet-crow' | 'pet-dolphin',
): { root: THREE.Group; update: (elapsed: number, moving: boolean) => void; dispose: () => void } {
  const species =
    petKind === 'pet-crow'
      ? 'black-crow'
      : petKind === 'pet-dolphin'
        ? 'dolphin'
        : Math.random() > 0.45
          ? 'white-wolf'
          : 'purple-wolf';
  const { grad, mist } = getPetRigResources();
  const rig = buildAnimalRig(species, grad, mist);
  rig.root.scale.setScalar(petKind === 'pet-wolf' ? 0.78 : 0.85);
  let lastElapsed = 0;
  return {
    root: rig.root,
    update: (elapsed: number, moving: boolean) => {
      const dt = Math.min(0.08, Math.max(0.008, elapsed - lastElapsed));
      lastElapsed = elapsed;
      updateAnimalRigAnimation(rig, {
        action: petKind === 'pet-crow' ? 'fly' : petKind === 'pet-dolphin' ? 'swim' : moving ? 'run' : 'idle',
        idleVariant: 0,
        actionTimer: 0,
        actionDuration: 0,
        elapsed,
        dt,
        moveSpeed: moving ? 4.4 : 0,
        flightAltitude: petKind === 'pet-crow' ? 2.2 : 0,
        bankAngle: 0,
      });
    },
    dispose: () => {
      rig.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
        }
      });
      for (const m of rig.materials) m.dispose();
      for (const tex of rig.textures) tex.dispose();
    },
  };
}

export function snapWorldGroundY(x: number, z: number, waterOnly = false): number {
  if (waterOnly || isInWater(x, z)) {
    return WATER_LEVEL;
  }
  return Math.max(WATER_LEVEL, getTerrainHeight(x, z));
}
