import * as THREE from 'three';
import {
  getRiverCenterX,
  getTerrainHeight,
  WATER_LEVEL,
} from './simulation';
import { createAnimeToonMaterial, type MistUniforms } from './toonMaterials';
import type { EnemyArchetype, EnemyUnitState } from './tacticalAi';

export interface EnemyVisualNode {
  id: string;
  archetype: EnemyArchetype;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  telegraphRing: THREE.Mesh;
  telegraphMat: THREE.MeshBasicMaterial;
  hitFlashMaterials: THREE.MeshToonMaterial[];
  baseEmissiveColors: number[];
}

export interface EnemyVisualManager {
  group: THREE.Group;
  sync: (enemies: ReadonlyArray<EnemyUnitState>, elapsed: number) => void;
  getEnemyHitRoots: () => Array<{ enemyId: string; root: THREE.Group }>;
  dispose: () => void;
}

function sampleWalkableY(x: number, z: number): number {
  let y = getTerrainHeight(x, z);
  const bridgeCenterX = getRiverCenterX(-4.0);
  if (Math.abs(z + 4.0) < 2.2 && Math.abs(x - bridgeCenterX) < 8.8) {
    y = Math.max(y, WATER_LEVEL + 3.05);
  }
  return Math.max(WATER_LEVEL + 0.05, y);
}

export function createEnemyVisualManager(
  gradientMap: THREE.DataTexture,
  mistUniforms: MistUniforms,
  contactShadowTex: THREE.Texture,
  isSoftwareGl: boolean,
): EnemyVisualManager {
  const group = new THREE.Group();
  group.name = 'enemy-horde-group';

  const shadowGeo = new THREE.CircleGeometry(0.65, 14);
  shadowGeo.rotateX(-Math.PI / 2);

  const telegraphGeo = new THREE.RingGeometry(0.72, 1.0, 28);
  telegraphGeo.rotateX(-Math.PI / 2);

  // Shared composite part geometries
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const limbGeo = new THREE.BoxGeometry(0.24, 0.72, 0.24);
  limbGeo.translate(0, -0.32, 0);
  const spikeGeo = new THREE.ConeGeometry(0.14, 0.5, 5);
  const headGeo = new THREE.IcosahedronGeometry(0.28, 1);
  const eyeGeo = new THREE.BoxGeometry(0.08, 0.05, 0.06);

  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });

  const nodes = new Map<string, EnemyVisualNode>();

  const buildEnemyVisual = (enemy: EnemyUnitState): EnemyVisualNode => {
    const root = new THREE.Group();
    root.name = enemy.id;

    const scale =
      enemy.archetype === 'colossus'
        ? 1.75
        : enemy.archetype === 'stalker'
          ? 0.94
          : 1.02;

    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.scale.setScalar(enemy.archetype === 'colossus' ? 1.85 : 0.92);
    shadow.position.y = 0.03;
    root.add(shadow);

    const telegraphColor =
      enemy.archetype === 'colossus'
        ? 0xff3b30
        : enemy.archetype === 'stalker'
          ? 0xf97316
          : 0xfacc15;
    const telegraphMat = new THREE.MeshBasicMaterial({
      color: telegraphColor,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const telegraphRing = new THREE.Mesh(telegraphGeo, telegraphMat);
    telegraphRing.position.y = 0.08;
    telegraphRing.visible = false;
    root.add(telegraphRing);

    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    const primaryHex =
      enemy.archetype === 'colossus'
        ? 0x3b262c
        : enemy.archetype === 'stalker'
          ? 0x26293d
          : 0x4b5a4c;
    const armorHex =
      enemy.archetype === 'colossus'
        ? 0x5c363e
        : enemy.archetype === 'stalker'
          ? 0x4c1d3d
          : 0x2e353b;
    const skinHex =
      enemy.archetype === 'colossus'
        ? 0x5f4e4b
        : enemy.archetype === 'stalker'
          ? 0x524c66
          : 0x7b897b;
    const eyeHex =
      enemy.archetype === 'colossus'
        ? 0xff3b1f
        : enemy.archetype === 'stalker'
          ? 0xff5e7e
          : 0xfbbf24;

    const armorMat = createAnimeToonMaterial(
      { color: primaryHex, gradientMap },
      mistUniforms,
      { rimColor: 0xff8080, rimStrength: 0.25, inkStrength: 0.45 },
    );
    const secondaryMat = createAnimeToonMaterial(
      { color: armorHex, gradientMap },
      mistUniforms,
      { rimColor: 0x94a3b8, rimStrength: 0.2, inkStrength: 0.4 },
    );
    const skinMat = createAnimeToonMaterial(
      { color: skinHex, gradientMap },
      mistUniforms,
      { rimColor: 0xd1d5db, rimStrength: 0.22, inkStrength: 0.35 },
    );
    const eyeMat = new THREE.MeshBasicMaterial({ color: eyeHex });

    // 1. Torso & Hunch / Chest Core
    const torso = new THREE.Mesh(boxGeo, armorMat);
    if (enemy.archetype === 'colossus') {
      torso.scale.set(1.22, 1.15, 0.85);
      torso.position.set(0, 1.45, 0);
    } else if (enemy.archetype === 'stalker') {
      torso.scale.set(0.56, 0.72, 0.48);
      torso.position.set(0, 0.96, 0.14);
      torso.rotation.x = 0.42;
    } else {
      torso.scale.set(0.62, 0.78, 0.42);
      torso.position.set(0, 1.1, 0.06);
      torso.rotation.x = 0.18;
    }
    torso.castShadow = !isSoftwareGl;
    bodyPivot.add(torso);

    // 2. Shoulder Pauldrons / Bio-Spines
    if (enemy.archetype === 'colossus') {
      for (const side of [-1, 1]) {
        const pauldron = new THREE.Mesh(boxGeo, secondaryMat);
        pauldron.scale.set(0.54, 0.46, 0.68);
        pauldron.position.set(side * 0.72, 1.9, 0.02);
        pauldron.rotation.z = side * -0.25;
        bodyPivot.add(pauldron);

        const horn = new THREE.Mesh(spikeGeo, skinMat);
        horn.position.set(side * 0.78, 2.24, 0.04);
        horn.rotation.z = side * -0.4;
        bodyPivot.add(horn);
      }
      const magmaCore = new THREE.Mesh(boxGeo, eyeMat);
      magmaCore.scale.set(0.32, 0.26, 0.12);
      magmaCore.position.set(0, 1.48, 0.44);
      bodyPivot.add(magmaCore);
    } else if (enemy.archetype === 'stalker') {
      for (let i = 0; i < 3; i++) {
        const spine = new THREE.Mesh(spikeGeo, secondaryMat);
        spine.position.set(0, 1.25 - i * 0.14, -0.1 - i * 0.12);
        spine.rotation.x = -0.68;
        spine.scale.set(0.8, 1.15, 0.8);
        bodyPivot.add(spine);
      }
    } else {
      // Shambler ragged collar/pack
      const collar = new THREE.Mesh(boxGeo, secondaryMat);
      collar.scale.set(0.66, 0.2, 0.46);
      collar.position.set(0, 1.45, 0.02);
      bodyPivot.add(collar);
    }

    // 3. Head + Glowing Eyes
    const head = new THREE.Mesh(headGeo, skinMat);
    if (enemy.archetype === 'colossus') {
      head.scale.set(1.1, 1.05, 1.05);
      head.position.set(0, 2.18, 0.22);
    } else if (enemy.archetype === 'stalker') {
      head.scale.set(0.85, 0.78, 1.15);
      head.position.set(0, 1.32, 0.44);
    } else {
      head.scale.set(0.95, 1.0, 0.95);
      head.position.set(0, 1.66, 0.16);
    }
    head.castShadow = !isSoftwareGl;
    bodyPivot.add(head);

    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(
        head.position.x + side * 0.11,
        head.position.y + 0.03,
        head.position.z + 0.23,
      );
      bodyPivot.add(eye);
    }

    // 4. Articulated Arm Pivots
    const leftArm = new THREE.Group();
    const rightArm = new THREE.Group();
    const armY = enemy.archetype === 'colossus' ? 1.82 : enemy.archetype === 'stalker' ? 1.12 : 1.36;
    const armX = enemy.archetype === 'colossus' ? 0.84 : 0.42;
    const armZ = enemy.archetype === 'stalker' ? 0.24 : 0.05;
    leftArm.position.set(-armX, armY, armZ);
    rightArm.position.set(armX, armY, armZ);

    const armMeshL = new THREE.Mesh(limbGeo, skinMat);
    const armMeshR = new THREE.Mesh(limbGeo, skinMat);
    if (enemy.archetype === 'colossus') {
      armMeshL.scale.set(1.65, 1.55, 1.65);
      armMeshR.scale.set(1.65, 1.55, 1.65);
    } else if (enemy.archetype === 'stalker') {
      armMeshL.scale.set(0.82, 1.25, 0.82);
      armMeshR.scale.set(0.82, 1.25, 0.82);
      const bladeL = new THREE.Mesh(spikeGeo, secondaryMat);
      bladeL.position.set(0, -0.78, 0.12);
      bladeL.rotation.x = Math.PI * 0.82;
      leftArm.add(bladeL);
      const bladeR = bladeL.clone();
      rightArm.add(bladeR);
    }
    leftArm.add(armMeshL);
    rightArm.add(armMeshR);
    bodyPivot.add(leftArm, rightArm);

    // 5. Articulated Leg Pivots
    const leftLeg = new THREE.Group();
    const rightLeg = new THREE.Group();
    const legY = enemy.archetype === 'colossus' ? 0.9 : 0.72;
    const legX = enemy.archetype === 'colossus' ? 0.36 : 0.18;
    leftLeg.position.set(-legX, legY, 0);
    rightLeg.position.set(legX, legY, 0);

    const legMeshL = new THREE.Mesh(limbGeo, secondaryMat);
    const legMeshR = new THREE.Mesh(limbGeo, secondaryMat);
    if (enemy.archetype === 'colossus') {
      legMeshL.scale.set(1.45, 1.28, 1.45);
      legMeshR.scale.set(1.45, 1.28, 1.45);
    }
    leftLeg.add(legMeshL);
    rightLeg.add(legMeshR);
    bodyPivot.add(leftLeg, rightLeg);

    bodyPivot.scale.setScalar(scale);

    return {
      id: enemy.id,
      archetype: enemy.archetype,
      root,
      bodyPivot,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      telegraphRing,
      telegraphMat,
      hitFlashMaterials: [armorMat, secondaryMat, skinMat],
      baseEmissiveColors: [
        armorMat.emissive.getHex(),
        secondaryMat.emissive.getHex(),
        skinMat.emissive.getHex(),
      ],
    };
  };

  const sync = (enemies: ReadonlyArray<EnemyUnitState>, elapsed: number): void => {
    const activeIds = new Set<string>();

    for (const enemy of enemies) {
      if (!enemy.alive) continue;
      activeIds.add(enemy.id);

      let node = nodes.get(enemy.id);
      if (!node) {
        node = buildEnemyVisual(enemy);
        nodes.set(enemy.id, node);
        group.add(node.root);
      }

      const groundY = sampleWalkableY(enemy.x, enemy.z);
      node.root.position.set(enemy.x, groundY, enemy.z);
      node.bodyPivot.rotation.y = enemy.facing;

      // Hit flash pulse on bullet impact
      const isFlashing = enemy.hitFlashTimer > 0;
      for (let m = 0; m < node.hitFlashMaterials.length; m++) {
        const mat = node.hitFlashMaterials[m];
        if (isFlashing) {
          mat.emissive.setHex(0xffd088);
          mat.emissiveIntensity = 0.85;
        } else {
          mat.emissive.setHex(node.baseEmissiveColors[m]);
          mat.emissiveIntensity = 0.0;
        }
      }

      // KO topple transition (0.42s)
      if (enemy.aiPhase === 'ko') {
        const koProgress = 1 - Math.max(0, Math.min(1, enemy.koTimer / 0.42));
        node.bodyPivot.rotation.x = -koProgress * (Math.PI * 0.48);
        node.bodyPivot.position.y = -koProgress * 0.45;
        node.telegraphRing.visible = false;
        continue;
      }

      // Telegraph ground ring during windup / active strike
      if (enemy.aiPhase === 'windup' || enemy.aiPhase === 'active') {
        node.telegraphRing.visible = true;
        const pulse =
          enemy.aiPhase === 'windup'
            ? 0.65 + (1 - Math.max(0, enemy.phaseTimer / enemy.windupDuration)) * 0.35
            : 1.05;
        node.telegraphRing.scale.setScalar(enemy.telegraphRadius * pulse);
        node.telegraphMat.opacity =
          enemy.aiPhase === 'active'
            ? 0.72
            : 0.28 + Math.abs(Math.sin(elapsed * 16)) * 0.32;
      } else {
        node.telegraphRing.visible = false;
      }

      // Procedural locomotion & attack pose articulation
      const speed = Math.hypot(enemy.vx, enemy.vz);
      const strideRate = enemy.archetype === 'stalker' ? 9.5 : enemy.archetype === 'colossus' ? 4.8 : 6.4;
      const walkCycle = Math.sin(elapsed * strideRate + enemy.x * 0.3);
      const swing = speed > 0.15 ? walkCycle * 0.65 : 0;

      node.leftLeg.rotation.x = swing;
      node.rightLeg.rotation.x = -swing;
      node.bodyPivot.position.y = speed > 0.15 ? Math.abs(walkCycle) * 0.07 : 0;
      node.bodyPivot.rotation.x = 0;

      if (enemy.aiPhase === 'windup') {
        const windP = 1 - Math.max(0, enemy.phaseTimer / enemy.windupDuration);
        if (enemy.archetype === 'colossus') {
          // Raise gigantic arms high before ground slam
          node.leftArm.rotation.x = -2.35 * windP;
          node.rightArm.rotation.x = -2.35 * windP;
          node.bodyPivot.rotation.x = -0.18 * windP;
        } else if (enemy.archetype === 'stalker') {
          // Low predator coil
          node.bodyPivot.position.y = -0.18 * windP;
          node.leftArm.rotation.x = -1.2;
          node.rightArm.rotation.x = -1.2;
        } else {
          node.leftArm.rotation.x = -1.6 * windP;
          node.rightArm.rotation.x = -1.4 * windP;
        }
      } else if (enemy.aiPhase === 'active') {
        // Slam / slash downward
        node.leftArm.rotation.x = 0.85;
        node.rightArm.rotation.x = 0.85;
        node.bodyPivot.rotation.x = 0.25;
      } else {
        if (enemy.archetype === 'shambler') {
          // Classic zombie outstretched arms
          node.leftArm.rotation.x = -1.15 + swing * 0.25;
          node.rightArm.rotation.x = -1.05 - swing * 0.25;
        } else {
          node.leftArm.rotation.x = -swing * 0.55;
          node.rightArm.rotation.x = swing * 0.55;
        }
      }
    }

    // Remove finished / despawned enemy nodes
    for (const [id, node] of nodes.entries()) {
      if (!activeIds.has(id)) {
        group.remove(node.root);
        node.telegraphMat.dispose();
        for (const mat of node.hitFlashMaterials) {
          mat.dispose();
        }
        nodes.delete(id);
      }
    }
  };

  const dispose = (): void => {
    for (const node of nodes.values()) {
      node.telegraphMat.dispose();
      for (const mat of node.hitFlashMaterials) {
        mat.dispose();
      }
    }
    nodes.clear();
    shadowGeo.dispose();
    telegraphGeo.dispose();
    boxGeo.dispose();
    limbGeo.dispose();
    spikeGeo.dispose();
    headGeo.dispose();
    eyeGeo.dispose();
    shadowMat.dispose();
  };

  const getEnemyHitRoots = (): Array<{ enemyId: string; root: THREE.Group }> => {
    const out: Array<{ enemyId: string; root: THREE.Group }> = [];
    for (const [id, node] of nodes.entries()) {
      out.push({ enemyId: id, root: node.root });
    }
    return out;
  };

  return { group, sync, getEnemyHitRoots, dispose };
}
