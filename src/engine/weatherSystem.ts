import * as THREE from 'three';
import {
  CANNON_GRAVITY,
  computeFootprintLifetimeSec,
  computeSwirlVelocity,
  computeWindGustIntensity,
  evaluateBallisticState,
  getTerrainHeight,
  smoothstep,
  WATER_LEVEL,
} from './simulation';
import type { MistUniforms } from './toonMaterials';

const SNOW_COUNT = 2200;
const RAIN_COUNT = 1400;
const DUST_COUNT = 950;
const WIND_STREAK_COUNT = 220;
const RIPPLE_COUNT = 64;
const DEBRIS_COUNT = 130;
const EMBER_COUNT = 140;
const FOOTPRINT_COUNT = 280;
const STEP_PUFF_COUNT = 120;
const MUZZLE_FLASH_COUNT = 120;
const GUN_SMOKE_COUNT = 180;
const PROJECTILE_COUNT = 10;
const ARC_SEGMENTS = 28;
const ARC_SEG_INSTANCES = PROJECTILE_COUNT * (ARC_SEGMENTS - 1);
const FLASH_ORB_COUNT = 28;
const SPLASH_PLUME_COUNT = 24;
const SPLASH_COUNT = 180;
const CRATER_COUNT = 16;
const TRACER_COUNT = 32;

interface DebrisSlot {
  active: boolean;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  scale: number;
  life: number;
  maxLife: number;
  isStone: boolean;
}

interface RippleSlot {
  active: boolean;
  x: number;
  z: number;
  age: number;
  maxAge: number;
}

interface EmberSlot {
  torchIdx: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
}

interface FootprintSlot {
  active: boolean;
  progress: number;
}

interface StepPuffSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
}

interface BurstParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
}

interface CannonProjectileSlot {
  active: boolean;
  arcFade: number; // > 0 while flying or showing fading post-impact arc
  x0: number;
  y0: number;
  z0: number;
  vx0: number;
  vy0: number;
  vz0: number;
  delay: number;
  started: boolean;
  flightTime: number;
  muzzleDirX: number;
  muzzleDirY: number;
  muzzleDirZ: number;
  line: THREE.Line;
  linePositions: Float32Array;
  lineMat: THREE.LineBasicMaterial;
  onImpact?: (surface: 'water' | 'terrain', x: number, y: number, z: number) => void;
}

interface CraterSlot {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  pitch: number;
  roll: number;
  scale: number;
}

interface FlashOrbSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  maxScale: number;
  isSplash: boolean;
}

interface TracerSlot {
  active: boolean;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  age: number;
  maxAge: number;
}

const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _color = new THREE.Color();

export class WeatherAndPhysicsParticles {
  public readonly group = new THREE.Group();

  private snowGeo: THREE.BufferGeometry;
  private snowPositions: Float32Array;
  private snowSeeds: Float32Array;
  private snowMat: THREE.PointsMaterial;
  private snowPoints: THREE.Points;

  // Secondary larger foreground snow flakes for realistic depth parallax
  private heavySnowGeo: THREE.BufferGeometry;
  private heavySnowPositions: Float32Array;
  private heavySnowMat: THREE.PointsMaterial;
  private heavySnowPoints: THREE.Points;

  private rainGeo: THREE.BufferGeometry;
  private rainPositions: Float32Array;
  private rainMat: THREE.LineBasicMaterial;
  private rainLines: THREE.LineSegments;

  // Low-altitude swirling snow dust & dynamic wind-streak ribbons
  private dustGeo: THREE.BufferGeometry;
  private dustPositions: Float32Array;
  private dustSeeds: Float32Array;
  private dustMat: THREE.PointsMaterial;
  private dustPoints: THREE.Points;

  private windStreakGeo: THREE.BufferGeometry;
  private windStreakPositions: Float32Array;
  private windStreakSeeds: Float32Array;
  private windStreakMat: THREE.LineBasicMaterial;
  private windStreakLines: THREE.LineSegments;

  private rippleMesh: THREE.InstancedMesh;
  private ripples: RippleSlot[] = [];

  private debrisMesh: THREE.InstancedMesh;
  private debris: DebrisSlot[] = [];
  private debrisCursor = 0;

  private emberGeo: THREE.BufferGeometry;
  private emberPositions: Float32Array;
  private emberMat: THREE.PointsMaterial;
  private emberPoints: THREE.Points;
  private embers: EmberSlot[] = [];
  private torchSources: Array<{ x: number; y: number; z: number; lit: boolean }> = [];

  // 6. Temporary Snow Footprints (lifetime tied to ambient temperature) + Step Snow Puffs
  private footprintMesh: THREE.InstancedMesh;
  private footprintMat: THREE.ShaderMaterial;
  private footprintFades: Float32Array;
  private footprintFadeAttr: THREE.InstancedBufferAttribute;
  private footprints: FootprintSlot[] = [];
  private footprintCursor = 0;

  private stepPuffGeo: THREE.BufferGeometry;
  private stepPuffPositions: Float32Array;
  private stepPuffMat: THREE.PointsMaterial;
  private stepPuffPoints: THREE.Points;
  private stepPuffs: StepPuffSlot[] = [];
  private stepPuffCursor = 0;

  // 7. Ship Cannon Muzzle Flash, Gunpowder Smoke, Ballistic Cannonballs, Trajectory Arcs, Splash & Craters
  private muzzleFlashGeo: THREE.BufferGeometry;
  private muzzleFlashPositions: Float32Array;
  private muzzleFlashMat: THREE.PointsMaterial;
  private muzzleFlashPoints: THREE.Points;
  private muzzleFlashes: BurstParticleSlot[] = [];
  private muzzleFlashCursor = 0;

  private flashOrbMesh: THREE.InstancedMesh;
  private flashOrbs: FlashOrbSlot[] = [];
  private flashOrbCursor = 0;

  private splashPlumeMesh: THREE.InstancedMesh;
  private splashPlumes: FlashOrbSlot[] = [];
  private splashPlumeCursor = 0;

  private arcSegMesh: THREE.InstancedMesh;

  private gunSmokeGeo: THREE.BufferGeometry;
  private gunSmokePositions: Float32Array;
  private gunSmokeMat: THREE.PointsMaterial;
  private gunSmokePoints: THREE.Points;
  private gunSmokes: BurstParticleSlot[] = [];
  private gunSmokeCursor = 0;

  private splashGeo: THREE.BufferGeometry;
  private splashPositions: Float32Array;
  private splashMat: THREE.PointsMaterial;
  private splashPoints: THREE.Points;
  private splashes: BurstParticleSlot[] = [];
  private splashCursor = 0;

  private cannonballMesh: THREE.InstancedMesh;
  private projectiles: CannonProjectileSlot[] = [];
  private projectileCursor = 0;
  private rippleCursor = 0;

  private craterMesh: THREE.InstancedMesh;
  private craters: CraterSlot[] = [];
  private craterCursor = 0;

  private tracerMesh: THREE.InstancedMesh;
  private tracers: TracerSlot[] = [];
  private tracerCursor = 0;

  constructor(
    particleTexture: THREE.Texture,
    footprintTexture: THREE.Texture,
    mistUniforms: MistUniforms,
  ) {
    // 1. Fine & Mid Snow particle volume
    this.snowPositions = new Float32Array(SNOW_COUNT * 3);
    this.snowSeeds = new Float32Array(SNOW_COUNT);
    for (let i = 0; i < SNOW_COUNT; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * 96;
      this.snowPositions[i * 3 + 1] = Math.random() * 36;
      this.snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 96;
      this.snowSeeds[i] = Math.random() * Math.PI * 2;
    }
    this.snowGeo = new THREE.BufferGeometry();
    this.snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    this.snowMat = new THREE.PointsMaterial({
      color: 0xf4f9ff,
      map: particleTexture,
      size: 0.36,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.snowPoints = new THREE.Points(this.snowGeo, this.snowMat);
    this.snowPoints.frustumCulled = false;
    this.group.add(this.snowPoints);

    // 1b. Larger soft bokeh snowflakes for multi-depth realism
    const heavyCount = 320;
    this.heavySnowPositions = new Float32Array(heavyCount * 3);
    for (let i = 0; i < heavyCount; i++) {
      this.heavySnowPositions[i * 3] = (Math.random() - 0.5) * 72;
      this.heavySnowPositions[i * 3 + 1] = Math.random() * 28;
      this.heavySnowPositions[i * 3 + 2] = (Math.random() - 0.5) * 72;
    }
    this.heavySnowGeo = new THREE.BufferGeometry();
    this.heavySnowGeo.setAttribute('position', new THREE.BufferAttribute(this.heavySnowPositions, 3));
    this.heavySnowMat = new THREE.PointsMaterial({
      color: 0xffffff,
      map: particleTexture,
      size: 0.72,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.heavySnowPoints = new THREE.Points(this.heavySnowGeo, this.heavySnowMat);
    this.heavySnowPoints.frustumCulled = false;
    this.group.add(this.heavySnowPoints);

    // 2. High-velocity slanted Rain streaks
    this.rainPositions = new Float32Array(RAIN_COUNT * 6);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const rx = (Math.random() - 0.5) * 86;
      const ry = Math.random() * 34;
      const rz = (Math.random() - 0.5) * 86;
      this.rainPositions[i * 6] = rx;
      this.rainPositions[i * 6 + 1] = ry;
      this.rainPositions[i * 6 + 2] = rz;
      this.rainPositions[i * 6 + 3] = rx;
      this.rainPositions[i * 6 + 4] = ry - 1.3;
      this.rainPositions[i * 6 + 5] = rz;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xcbe2f5,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.group.add(this.rainLines);

    // 2b. Low-altitude Snow Dust & Ground Wind Drift
    this.dustPositions = new Float32Array(DUST_COUNT * 3);
    this.dustSeeds = new Float32Array(DUST_COUNT);
    for (let i = 0; i < DUST_COUNT; i++) {
      const dx = (Math.random() - 0.5) * 84;
      const dz = (Math.random() - 0.5) * 84;
      const dy = Math.max(WATER_LEVEL, getTerrainHeight(dx, dz)) + 0.25 + Math.random() * 2.2;
      this.dustPositions[i * 3] = dx;
      this.dustPositions[i * 3 + 1] = dy;
      this.dustPositions[i * 3 + 2] = dz;
      this.dustSeeds[i] = Math.random() * Math.PI * 2;
    }
    this.dustGeo = new THREE.BufferGeometry();
    this.dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    this.dustMat = new THREE.PointsMaterial({
      color: 0xe6eff8,
      map: particleTexture,
      size: 1.45,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(this.dustGeo, this.dustMat);
    this.dustPoints.frustumCulled = false;
    this.group.add(this.dustPoints);

    // 2c. Swirling Wind Streak Ribbons (intensify during gusts and blizzards)
    this.windStreakPositions = new Float32Array(WIND_STREAK_COUNT * 6);
    this.windStreakSeeds = new Float32Array(WIND_STREAK_COUNT);
    for (let i = 0; i < WIND_STREAK_COUNT; i++) {
      const wx = (Math.random() - 0.5) * 84;
      const wz = (Math.random() - 0.5) * 84;
      const wy = Math.max(WATER_LEVEL, getTerrainHeight(wx, wz)) + 0.8 + Math.random() * 6.5;
      this.windStreakPositions[i * 6] = wx;
      this.windStreakPositions[i * 6 + 1] = wy;
      this.windStreakPositions[i * 6 + 2] = wz;
      this.windStreakPositions[i * 6 + 3] = wx - 1.2;
      this.windStreakPositions[i * 6 + 4] = wy;
      this.windStreakPositions[i * 6 + 5] = wz + 1.4;
      this.windStreakSeeds[i] = Math.random() * Math.PI * 2;
    }
    this.windStreakGeo = new THREE.BufferGeometry();
    this.windStreakGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.windStreakPositions, 3),
    );
    this.windStreakMat = new THREE.LineBasicMaterial({
      color: 0xeaf4ff,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    this.windStreakLines = new THREE.LineSegments(this.windStreakGeo, this.windStreakMat);
    this.windStreakLines.frustumCulled = false;
    this.group.add(this.windStreakLines);

    // 3. Water surface rain splash ripples
    const rippleGeo = new THREE.RingGeometry(0.16, 0.23, 20);
    rippleGeo.rotateX(-Math.PI / 2);
    const rippleMat = new THREE.MeshBasicMaterial({
      color: 0xdff0ff,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.rippleMesh = new THREE.InstancedMesh(rippleGeo, rippleMat, RIPPLE_COUNT);
    this.rippleMesh.frustumCulled = false;
    for (let i = 0; i < RIPPLE_COUNT; i++) {
      this.ripples.push({ active: false, x: 0, z: 0, age: 0, maxAge: 0.6 });
      _mat4.makeScale(0, 0, 0);
      this.rippleMesh.setMatrixAt(i, _mat4);
    }
    this.group.add(this.rippleMesh);

    // 4. Pooled Cover Destruction Debris
    const debrisGeo = new THREE.BoxGeometry(0.32, 0.14, 0.18);
    const debrisMat = new THREE.MeshToonMaterial({
      color: 0xffffff,
    });
    this.debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, DEBRIS_COUNT);
    this.debrisMesh.frustumCulled = false;
    for (let i = 0; i < DEBRIS_COUNT; i++) {
      this.debris.push({
        active: false,
        px: 0,
        py: -50,
        pz: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        scale: 1,
        life: 0,
        maxLife: 2.5,
        isStone: false,
      });
      _mat4.makeScale(0, 0, 0);
      this.debrisMesh.setMatrixAt(i, _mat4);
      this.debrisMesh.setColorAt(i, _color.setHex(0x6e513a));
    }
    this.group.add(this.debrisMesh);

    // 5. Torch Ember Sparks
    this.emberPositions = new Float32Array(EMBER_COUNT * 3);
    for (let i = 0; i < EMBER_COUNT; i++) {
      this.embers.push({
        torchIdx: i,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 1.6,
        vz: 0,
        age: Math.random(),
        maxAge: 0.9 + Math.random() * 0.7,
      });
    }
    this.emberGeo = new THREE.BufferGeometry();
    this.emberGeo.setAttribute('position', new THREE.BufferAttribute(this.emberPositions, 3));
    this.emberMat = new THREE.PointsMaterial({
      color: 0xff9a3c,
      map: particleTexture,
      size: 0.28,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.emberPoints = new THREE.Points(this.emberGeo, this.emberMat);
    this.emberPoints.frustumCulled = false;
    this.group.add(this.emberPoints);

    // 6. Temporary Snow Footprints (temperature-driven melt/erase duration)
    const footprintGeo = new THREE.PlaneGeometry(0.42, 0.72);
    footprintGeo.rotateX(-Math.PI / 2);
    footprintGeo.rotateY(Math.PI);
    this.footprintFades = new Float32Array(FOOTPRINT_COUNT);
    this.footprintFadeAttr = new THREE.InstancedBufferAttribute(this.footprintFades, 1);
    this.footprintFadeAttr.setUsage(THREE.DynamicDrawUsage);
    footprintGeo.setAttribute('aFade', this.footprintFadeAttr);

    this.footprintMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: footprintTexture },
        uWarmFactor: { value: 0.45 },
        uDiscoveryMap: mistUniforms.uDiscoveryMap,
        uMouseWorld: mistUniforms.uMouseWorld,
        uVisionRadius: mistUniforms.uVisionRadius,
        uWorldHalfExtent: mistUniforms.uWorldHalfExtent,
        uMistEnabled: mistUniforms.uMistEnabled,
        uMistColor: mistUniforms.uMistColor,
      },
      vertexShader: `
        attribute float aFade;
        varying vec2 vUv;
        varying float vFade;
        varying vec3 vWorldPosF;
        void main() {
          vUv = uv;
          vFade = aFade;
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWorldPosF = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uWarmFactor;
        uniform sampler2D uDiscoveryMap;
        uniform vec2 uMouseWorld;
        uniform float uVisionRadius;
        uniform float uWorldHalfExtent;
        uniform float uMistEnabled;
        uniform vec3 uMistColor;
        varying vec2 vUv;
        varying float vFade;
        varying vec3 vWorldPosF;
        void main() {
          if (vFade <= 0.01) discard;
          vec4 tex = texture2D(uMap, vUv);
          float mask = tex.a * vFade;
          if (mask <= 0.02) discard;

          vec3 frozenPrint = vec3(0.16, 0.28, 0.45);
          vec3 slushPrint = vec3(0.40, 0.48, 0.56);
          vec3 col = mix(frozenPrint, slushPrint, uWarmFactor);

          if (uMistEnabled > 0.5) {
            vec2 dUv = (vWorldPosF.xz + uWorldHalfExtent) / (uWorldHalfExtent * 2.0);
            float explored = texture2D(uDiscoveryMap, clamp(dUv, 0.0, 1.0)).r;
            float mouseDist = distance(vWorldPosF.xz, uMouseWorld);
            float activeVision = 1.0 - smoothstep(uVisionRadius * 0.42, uVisionRadius, mouseDist);
            float visibility = max(explored, activeVision);
            col = mix(uMistColor * 0.74, col, smoothstep(0.15, 0.85, visibility));
            mask *= smoothstep(0.08, 0.55, visibility);
          }

          gl_FragColor = vec4(col, mask * 0.92);
        }
      `,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    this.footprintMesh = new THREE.InstancedMesh(footprintGeo, this.footprintMat, FOOTPRINT_COUNT);
    this.footprintMesh.frustumCulled = false;
    this.footprintMesh.renderOrder = 2;
    for (let i = 0; i < FOOTPRINT_COUNT; i++) {
      this.footprints.push({ active: false, progress: 0 });
      this.footprintFades[i] = 0;
      _mat4.makeScale(0, 0, 0);
      this.footprintMesh.setMatrixAt(i, _mat4);
    }
    this.group.add(this.footprintMesh);

    // 6b. Step Snow-Kick Particles emitted at each footprint
    this.stepPuffPositions = new Float32Array(STEP_PUFF_COUNT * 3);
    for (let i = 0; i < STEP_PUFF_COUNT; i++) {
      this.stepPuffPositions[i * 3 + 1] = -60;
      this.stepPuffs.push({
        active: false,
        x: 0,
        y: -60,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 0.45,
      });
    }
    this.stepPuffGeo = new THREE.BufferGeometry();
    this.stepPuffGeo.setAttribute('position', new THREE.BufferAttribute(this.stepPuffPositions, 3));
    this.stepPuffMat = new THREE.PointsMaterial({
      color: 0xf4f9ff,
      map: particleTexture,
      size: 0.28,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.stepPuffPoints = new THREE.Points(this.stepPuffGeo, this.stepPuffMat);
    this.stepPuffPoints.frustumCulled = false;
    this.group.add(this.stepPuffPoints);

    // 7. Ship Cannon Fire Visuals (Muzzle Flash + Powder Smoke + Trajectory Arc + Cannonballs + Splash + Craters)
    this.muzzleFlashPositions = new Float32Array(MUZZLE_FLASH_COUNT * 3);
    for (let i = 0; i < MUZZLE_FLASH_COUNT; i++) {
      this.muzzleFlashPositions[i * 3 + 1] = -80;
      this.muzzleFlashes.push({ active: false, x: 0, y: -80, z: 0, vx: 0, vy: 0, vz: 0, age: 0, maxAge: 0.25 });
    }
    this.muzzleFlashGeo = new THREE.BufferGeometry();
    this.muzzleFlashGeo.setAttribute('position', new THREE.BufferAttribute(this.muzzleFlashPositions, 3));
    this.muzzleFlashMat = new THREE.PointsMaterial({
      color: 0xffc662,
      map: particleTexture,
      size: 2.35,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.muzzleFlashPoints = new THREE.Points(this.muzzleFlashGeo, this.muzzleFlashMat);
    this.muzzleFlashPoints.frustumCulled = false;
    this.group.add(this.muzzleFlashPoints);

    // 3D volumetric muzzle flash & impact fireball spheres
    const flashOrbGeo = new THREE.IcosahedronGeometry(0.45, 1);
    const flashOrbMat = new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.flashOrbMesh = new THREE.InstancedMesh(flashOrbGeo, flashOrbMat, FLASH_ORB_COUNT);
    this.flashOrbMesh.frustumCulled = false;
    for (let i = 0; i < FLASH_ORB_COUNT; i++) {
      _mat4.makeScale(0, 0, 0);
      this.flashOrbMesh.setMatrixAt(i, _mat4);
      this.flashOrbs.push({
        active: false,
        x: 0,
        y: -80,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 0.25,
        maxScale: 1.4,
        isSplash: false,
      });
    }
    this.group.add(this.flashOrbMesh);

    // 3D water splash geyser spray columns
    const plumeGeo = new THREE.ConeGeometry(0.42, 1.8, 7);
    plumeGeo.translate(0, 0.9, 0);
    const plumeMat = new THREE.MeshBasicMaterial({
      color: 0xeaf7ff,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.splashPlumeMesh = new THREE.InstancedMesh(plumeGeo, plumeMat, SPLASH_PLUME_COUNT);
    this.splashPlumeMesh.frustumCulled = false;
    for (let i = 0; i < SPLASH_PLUME_COUNT; i++) {
      _mat4.makeScale(0, 0, 0);
      this.splashPlumeMesh.setMatrixAt(i, _mat4);
      this.splashPlumes.push({
        active: false,
        x: 0,
        y: -80,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 0.85,
        maxScale: 2.0,
        isSplash: true,
      });
    }
    this.group.add(this.splashPlumeMesh);

    // 3D luminous segmented parabolic trajectory arc ribbons
    const arcSegGeo = new THREE.CylinderGeometry(0.055, 0.055, 1.0, 5);
    const arcSegMat = new THREE.MeshBasicMaterial({
      color: 0xffcf72,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.arcSegMesh = new THREE.InstancedMesh(arcSegGeo, arcSegMat, ARC_SEG_INSTANCES);
    this.arcSegMesh.frustumCulled = false;
    for (let i = 0; i < ARC_SEG_INSTANCES; i++) {
      _mat4.makeScale(0, 0, 0);
      this.arcSegMesh.setMatrixAt(i, _mat4);
    }
    this.group.add(this.arcSegMesh);

    this.gunSmokePositions = new Float32Array(GUN_SMOKE_COUNT * 3);
    for (let i = 0; i < GUN_SMOKE_COUNT; i++) {
      this.gunSmokePositions[i * 3 + 1] = -80;
      this.gunSmokes.push({ active: false, x: 0, y: -80, z: 0, vx: 0, vy: 0, vz: 0, age: 0, maxAge: 1.5 });
    }
    this.gunSmokeGeo = new THREE.BufferGeometry();
    this.gunSmokeGeo.setAttribute('position', new THREE.BufferAttribute(this.gunSmokePositions, 3));
    this.gunSmokeMat = new THREE.PointsMaterial({
      color: 0xe6ebf0,
      map: particleTexture,
      size: 2.35,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.gunSmokePoints = new THREE.Points(this.gunSmokeGeo, this.gunSmokeMat);
    this.gunSmokePoints.frustumCulled = false;
    this.group.add(this.gunSmokePoints);

    this.splashPositions = new Float32Array(SPLASH_COUNT * 3);
    for (let i = 0; i < SPLASH_COUNT; i++) {
      this.splashPositions[i * 3 + 1] = -80;
      this.splashes.push({ active: false, x: 0, y: -80, z: 0, vx: 0, vy: 0, vz: 0, age: 0, maxAge: 1.0 });
    }
    this.splashGeo = new THREE.BufferGeometry();
    this.splashGeo.setAttribute('position', new THREE.BufferAttribute(this.splashPositions, 3));
    this.splashMat = new THREE.PointsMaterial({
      color: 0xf0faff,
      map: particleTexture,
      size: 1.35,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.splashPoints = new THREE.Points(this.splashGeo, this.splashMat);
    this.splashPoints.frustumCulled = false;
    this.group.add(this.splashPoints);

    const ballGeo = new THREE.SphereGeometry(0.24, 10, 8);
    const ballMat = new THREE.MeshStandardMaterial({
      color: 0x1e2228,
      emissive: 0x9a3412,
      emissiveIntensity: 0.35,
      roughness: 0.38,
      metalness: 0.72,
    });
    this.cannonballMesh = new THREE.InstancedMesh(ballGeo, ballMat, PROJECTILE_COUNT);
    this.cannonballMesh.frustumCulled = false;
    for (let i = 0; i < PROJECTILE_COUNT; i++) {
      _mat4.makeScale(0, 0, 0);
      this.cannonballMesh.setMatrixAt(i, _mat4);

      const linePositions = new Float32Array(ARC_SEGMENTS * 3);
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
      lineGeo.setDrawRange(0, 0);
      const lineMat = new THREE.LineBasicMaterial({
        color: 0xffe49c,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      line.frustumCulled = false;
      this.group.add(line);

      this.projectiles.push({
        active: false,
        arcFade: 0,
        x0: 0,
        y0: 0,
        z0: 0,
        vx0: 0,
        vy0: 0,
        vz0: 0,
        delay: 0,
        started: false,
        flightTime: 0,
        muzzleDirX: 0,
        muzzleDirY: 0,
        muzzleDirZ: 1,
        line,
        linePositions,
        lineMat,
      });
    }
    this.group.add(this.cannonballMesh);

    const craterGeo = new THREE.CircleGeometry(1.55, 16);
    craterGeo.rotateX(-Math.PI / 2);
    const craterMat = new THREE.MeshBasicMaterial({
      map: particleTexture,
      color: 0x14181e,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    this.craterMesh = new THREE.InstancedMesh(craterGeo, craterMat, CRATER_COUNT);
    this.craterMesh.frustumCulled = false;
    for (let i = 0; i < CRATER_COUNT; i++) {
      _mat4.makeScale(0, 0, 0);
      this.craterMesh.setMatrixAt(i, _mat4);
      this.craters.push({ active: false, age: 0, maxAge: 10, x: 0, y: 0, z: 0, pitch: 0, roll: 0, scale: 1 });
    }
    this.group.add(this.craterMesh);

    const tracerGeo = new THREE.CylinderGeometry(0.032, 0.032, 1.0, 5);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: 0xffe484,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.tracerMesh = new THREE.InstancedMesh(tracerGeo, tracerMat, TRACER_COUNT);
    this.tracerMesh.frustumCulled = false;
    for (let i = 0; i < TRACER_COUNT; i++) {
      _mat4.makeScale(0, 0, 0);
      this.tracerMesh.setMatrixAt(i, _mat4);
      this.tracers.push({
        active: false,
        ax: 0,
        ay: -50,
        az: 0,
        bx: 0,
        by: -50,
        bz: 0,
        age: 0,
        maxAge: 0.14,
      });
    }
    this.group.add(this.tracerMesh);
  }

  public setTorches(sources: Array<{ x: number; y: number; z: number; lit: boolean }>): void {
    this.torchSources = sources;
    for (let i = 0; i < EMBER_COUNT; i++) {
      const slot = this.embers[i];
      slot.torchIdx = sources.length > 0 ? i % sources.length : 0;
      if (sources.length > 0) {
        const src = sources[slot.torchIdx];
        slot.x = src.x + (Math.random() - 0.5) * 0.25;
        slot.y = src.y + Math.random() * 1.4;
        slot.z = src.z + (Math.random() - 0.5) * 0.25;
      }
    }
  }

  public spawnDebrisBurst(x: number, y: number, z: number, count: number, isStone: boolean): void {
    for (let i = 0; i < count; i++) {
      const slot = this.debris[this.debrisCursor];
      this.debrisCursor = (this.debrisCursor + 1) % DEBRIS_COUNT;
      slot.active = true;
      slot.px = x + (Math.random() - 0.5) * 1.4;
      slot.py = y + 0.4 + Math.random() * 0.8;
      slot.pz = z + (Math.random() - 0.5) * 1.4;
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.6 + Math.random() * 5.4;
      slot.vx = Math.cos(angle) * speed;
      slot.vy = 3.4 + Math.random() * 4.8;
      slot.vz = Math.sin(angle) * speed;
      slot.rx = Math.random() * Math.PI;
      slot.ry = Math.random() * Math.PI;
      slot.rz = Math.random() * Math.PI;
      slot.scale = 0.7 + Math.random() * 0.9;
      slot.life = 0;
      slot.maxLife = 2.6 + Math.random() * 1.4;
      slot.isStone = isStone;
      _color.setHex(isStone ? (i % 2 === 0 ? 0x67707c : 0x8d97a3) : i % 3 === 0 ? 0xdde6f0 : 0x6b4c35);
      this.debrisMesh.setColorAt(
        (this.debrisCursor - 1 + DEBRIS_COUNT) % DEBRIS_COUNT,
        _color,
      );
    }
    if (this.debrisMesh.instanceColor) {
      this.debrisMesh.instanceColor.needsUpdate = true;
    }
  }

  public spawnNpcTracer(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    isRifle: boolean,
  ): void {
    const idx = this.tracerCursor;
    this.tracerCursor = (this.tracerCursor + 1) % TRACER_COUNT;
    const t = this.tracers[idx];
    t.active = true;
    t.ax = x0;
    t.ay = y0;
    t.az = z0;
    t.bx = x1;
    t.by = y1;
    t.bz = z1;
    t.age = 0;
    t.maxAge = isRifle ? 0.14 : 0.11;

    // Small muzzle flash orb + impact spark orb
    this.spawnFlashOrb(x0, y0, z0, 0, 0.2, 0, isRifle ? 0.42 : 0.3, 0.09, 0xfff3b0);
    this.spawnFlashOrb(x1, y1, z1, 0, 0.5, 0, 0.36, 0.12, 0xff8a30);
  }

  public spawnFootprint(
    x: number,
    y: number,
    z: number,
    facing: number,
    slopePitch: number,
    slopeRoll: number,
  ): void {
    const idx = this.footprintCursor;
    this.footprintCursor = (this.footprintCursor + 1) % FOOTPRINT_COUNT;

    const slot = this.footprints[idx];
    slot.active = true;
    slot.progress = 0;
    this.footprintFades[idx] = 1.0;

    _pos.set(x, y + 0.11, z);
    _euler.set(slopePitch, facing, slopeRoll, 'YXZ');
    _quat.setFromEuler(_euler);
    _scale.set(1, 1, 1);
    _mat4.compose(_pos, _quat, _scale);
    this.footprintMesh.setMatrixAt(idx, _mat4);
    this.footprintMesh.instanceMatrix.needsUpdate = true;
    this.footprintFadeAttr.needsUpdate = true;

    // Emit 3 fine kicked-up snow dust particles from the boot heel
    const backX = -Math.sin(facing);
    const backZ = -Math.cos(facing);
    for (let k = 0; k < 3; k++) {
      const pIdx = this.stepPuffCursor;
      this.stepPuffCursor = (this.stepPuffCursor + 1) % STEP_PUFF_COUNT;
      const puff = this.stepPuffs[pIdx];
      puff.active = true;
      puff.x = x + (Math.random() - 0.5) * 0.14;
      puff.y = y + 0.1;
      puff.z = z + (Math.random() - 0.5) * 0.14;
      puff.vx = backX * (0.4 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.55;
      puff.vy = 0.75 + Math.random() * 0.75;
      puff.vz = backZ * (0.4 + Math.random() * 0.6) + (Math.random() - 0.5) * 0.55;
      puff.age = 0;
      puff.maxAge = 0.35 + Math.random() * 0.25;
      this.stepPuffPositions[pIdx * 3] = puff.x;
      this.stepPuffPositions[pIdx * 3 + 1] = puff.y;
      this.stepPuffPositions[pIdx * 3 + 2] = puff.z;
    }
    (this.stepPuffGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private spawnFlashOrb(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxScale: number,
    maxAge: number,
    hexColor: number,
  ): void {
    const idx = this.flashOrbCursor;
    this.flashOrbCursor = (this.flashOrbCursor + 1) % FLASH_ORB_COUNT;
    const o = this.flashOrbs[idx];
    o.active = true;
    o.x = x;
    o.y = y;
    o.z = z;
    o.vx = vx;
    o.vy = vy;
    o.vz = vz;
    o.age = 0;
    o.maxAge = maxAge;
    o.maxScale = maxScale;
    _color.setHex(hexColor);
    this.flashOrbMesh.setColorAt(idx, _color);
    if (this.flashOrbMesh.instanceColor) {
      this.flashOrbMesh.instanceColor.needsUpdate = true;
    }
  }

  private emitMuzzleFlashBurst(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirY: number,
    dirZ: number,
  ): void {
    // 0. Expanding 3D volumetric orange-white muzzle flash fireball
    this.spawnFlashOrb(x + dirX * 0.35, y + 0.05, z + dirZ * 0.35, dirX * 2.2, 0.25, dirZ * 2.2, 1.55, 0.24, 0xfff0b0);
    this.spawnFlashOrb(x + dirX * 0.65, y + 0.08, z + dirZ * 0.65, dirX * 4.5, 0.5, dirZ * 4.5, 1.25, 0.3, 0xff8c2a);

    // 1. Bright hot fiery muzzle flash sparks bursting outward from gunport
    for (let k = 0; k < 14; k++) {
      const idx = this.muzzleFlashCursor;
      this.muzzleFlashCursor = (this.muzzleFlashCursor + 1) % MUZZLE_FLASH_COUNT;
      const f = this.muzzleFlashes[idx];
      const spd = 4.5 + Math.random() * 10.5;
      f.active = true;
      f.x = x + (Math.random() - 0.5) * 0.16;
      f.y = y + (Math.random() - 0.5) * 0.16;
      f.z = z + (Math.random() - 0.5) * 0.16;
      f.vx = dirX * spd + (Math.random() - 0.5) * 3.8;
      f.vy = dirY * spd + (Math.random() - 0.5) * 2.6 + 0.6;
      f.vz = dirZ * spd + (Math.random() - 0.5) * 3.8;
      f.age = 0;
      f.maxAge = 0.26 + Math.random() * 0.14;
      this.muzzleFlashPositions[idx * 3] = f.x;
      this.muzzleFlashPositions[idx * 3 + 1] = f.y;
      this.muzzleFlashPositions[idx * 3 + 2] = f.z;
    }
    (this.muzzleFlashGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // 2. Rolling white-grey black-powder smoke cloud from cannon muzzle
    for (let k = 0; k < 20; k++) {
      const idx = this.gunSmokeCursor;
      this.gunSmokeCursor = (this.gunSmokeCursor + 1) % GUN_SMOKE_COUNT;
      const sm = this.gunSmokes[idx];
      const spd = 2.0 + Math.random() * 4.5;
      sm.active = true;
      sm.x = x + dirX * (0.25 + Math.random() * 0.55) + (Math.random() - 0.5) * 0.35;
      sm.y = y + (Math.random() - 0.5) * 0.25;
      sm.z = z + dirZ * (0.25 + Math.random() * 0.55) + (Math.random() - 0.5) * 0.35;
      sm.vx = dirX * spd + (Math.random() - 0.5) * 1.9;
      sm.vy = 1.1 + Math.random() * 1.8;
      sm.vz = dirZ * spd + (Math.random() - 0.5) * 1.9;
      sm.age = 0;
      sm.maxAge = 1.3 + Math.random() * 0.85;
      this.gunSmokePositions[idx * 3] = sm.x;
      this.gunSmokePositions[idx * 3 + 1] = sm.y;
      this.gunSmokePositions[idx * 3 + 2] = sm.z;
    }
    (this.gunSmokeGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private emitWaterImpactSplash(x: number, y: number, z: number): void {
    // Tall 3D white water splash column plumes
    for (let p = 0; p < 3; p++) {
      const pIdx = this.splashPlumeCursor;
      this.splashPlumeCursor = (this.splashPlumeCursor + 1) % SPLASH_PLUME_COUNT;
      const pl = this.splashPlumes[pIdx];
      pl.active = true;
      pl.x = x + (p - 1) * 0.28;
      pl.y = y - 0.05;
      pl.z = z + ((p % 2) - 0.5) * 0.25;
      pl.vx = (p - 1) * 0.45;
      pl.vy = 0;
      pl.vz = ((p % 2) - 0.5) * 0.45;
      pl.age = p * 0.04;
      pl.maxAge = 0.72 + p * 0.1;
      pl.maxScale = 1.7 + (p === 1 ? 0.65 : 0);
    }

    for (let k = 0; k < 32; k++) {
      const idx = this.splashCursor;
      this.splashCursor = (this.splashCursor + 1) % SPLASH_COUNT;
      const sp = this.splashes[idx];
      const ang = Math.random() * Math.PI * 2;
      const radSpd = 0.8 + Math.random() * 3.8;
      sp.active = true;
      sp.x = x + (Math.random() - 0.5) * 0.5;
      sp.y = y + 0.15;
      sp.z = z + (Math.random() - 0.5) * 0.5;
      sp.vx = Math.cos(ang) * radSpd;
      sp.vy = 7.4 + Math.random() * 7.0;
      sp.vz = Math.sin(ang) * radSpd;
      sp.age = 0;
      sp.maxAge = 0.9 + Math.random() * 0.45;
      this.splashPositions[idx * 3] = sp.x;
      this.splashPositions[idx * 3 + 1] = sp.y;
      this.splashPositions[idx * 3 + 2] = sp.z;
    }
    (this.splashGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // 3 expanding concentric splash rings on the lake surface
    for (let r = 0; r < 3; r++) {
      const rIdx = this.rippleCursor;
      this.rippleCursor = (this.rippleCursor + 1) % RIPPLE_COUNT;
      const slot = this.ripples[rIdx];
      slot.active = true;
      slot.x = x;
      slot.z = z;
      slot.age = r * 0.08;
      slot.maxAge = 1.0 + r * 0.22;
    }
  }

  private emitTerrainImpactExplosion(x: number, y: number, z: number): void {
    // 0. 3D impact blast fireball
    this.spawnFlashOrb(x, y + 0.45, z, 0, 1.4, 0, 2.2, 0.36, 0xff9a34);

    // 1. Fiery impact flash sparks
    for (let k = 0; k < 16; k++) {
      const idx = this.muzzleFlashCursor;
      this.muzzleFlashCursor = (this.muzzleFlashCursor + 1) % MUZZLE_FLASH_COUNT;
      const f = this.muzzleFlashes[idx];
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 6.4;
      f.active = true;
      f.x = x;
      f.y = y + 0.28;
      f.z = z;
      f.vx = Math.cos(ang) * spd;
      f.vy = 4.6 + Math.random() * 6.8;
      f.vz = Math.sin(ang) * spd;
      f.age = 0;
      f.maxAge = 0.38 + Math.random() * 0.2;
      this.muzzleFlashPositions[idx * 3] = f.x;
      this.muzzleFlashPositions[idx * 3 + 1] = f.y;
      this.muzzleFlashPositions[idx * 3 + 2] = f.z;
    }
    (this.muzzleFlashGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // 2. Impact smoke & snow kick plume + flying debris chunks
    for (let k = 0; k < 18; k++) {
      const idx = this.gunSmokeCursor;
      this.gunSmokeCursor = (this.gunSmokeCursor + 1) % GUN_SMOKE_COUNT;
      const sm = this.gunSmokes[idx];
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 4.0;
      sm.active = true;
      sm.x = x;
      sm.y = y + 0.2;
      sm.z = z;
      sm.vx = Math.cos(ang) * spd;
      sm.vy = 2.8 + Math.random() * 3.8;
      sm.vz = Math.sin(ang) * spd;
      sm.age = 0;
      sm.maxAge = 1.35 + Math.random() * 0.6;
      this.gunSmokePositions[idx * 3] = sm.x;
      this.gunSmokePositions[idx * 3 + 1] = sm.y;
      this.gunSmokePositions[idx * 3 + 2] = sm.z;
    }
    (this.gunSmokeGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    this.spawnDebrisBurst(x, y, z, 16, true);

    // 3. Persistent scorch crater decal sloped to terrain
    const cIdx = this.craterCursor;
    this.craterCursor = (this.craterCursor + 1) % CRATER_COUNT;
    const hF = getTerrainHeight(x, z + 0.5);
    const hB = getTerrainHeight(x, z - 0.5);
    const hR = getTerrainHeight(x + 0.5, z);
    const hL = getTerrainHeight(x - 0.5, z);
    const crater = this.craters[cIdx];
    crater.active = true;
    crater.age = 0;
    crater.maxAge = 12.0;
    crater.x = x;
    crater.y = y + 0.08;
    crater.z = z;
    crater.pitch = -Math.atan2(hF - hB, 1.0);
    crater.roll = Math.atan2(hR - hL, 1.0);
    crater.scale = 1.15 + Math.random() * 0.45;
  }

  public spawnShipCannonShot(
    x0: number,
    y0: number,
    z0: number,
    vx0: number,
    vy0: number,
    vz0: number,
    muzzleDirX: number,
    muzzleDirY: number,
    muzzleDirZ: number,
    delay: number = 0,
    onImpact?: (surface: 'water' | 'terrain', x: number, y: number, z: number) => void,
  ): void {
    const idx = this.projectileCursor;
    this.projectileCursor = (this.projectileCursor + 1) % PROJECTILE_COUNT;
    const slot = this.projectiles[idx];

    slot.active = true;
    slot.arcFade = 1.0;
    slot.x0 = x0;
    slot.y0 = y0;
    slot.z0 = z0;
    slot.vx0 = vx0;
    slot.vy0 = vy0;
    slot.vz0 = vz0;
    slot.delay = Math.max(0, delay);
    slot.started = delay <= 0.001;
    slot.flightTime = 0;
    slot.muzzleDirX = muzzleDirX;
    slot.muzzleDirY = muzzleDirY;
    slot.muzzleDirZ = muzzleDirZ;
    slot.onImpact = onImpact;

    slot.line.geometry.setDrawRange(0, 0);
    slot.lineMat.opacity = 0.88;

    if (slot.started) {
      this.emitMuzzleFlashBurst(x0, y0, z0, muzzleDirX, muzzleDirY, muzzleDirZ);
    }
  }

  public update(
    dt: number,
    elapsed: number,
    focusX: number,
    focusZ: number,
    snowIntensity: number,
    rainIntensity: number,
    windSpeedMps: number,
    temperatureC: number,
    gustPulse: number = 0,
  ): void {
    const effectiveWind = windSpeedMps + gustPulse * 12.0;
    const windX = effectiveWind * 0.5;
    const windZ = -effectiveWind * 0.8;

    // 1. Update Snow particles (fine + heavy depth layers)
    const snowOn = snowIntensity > 0.01;
    this.snowPoints.visible = snowOn;
    this.heavySnowPoints.visible = snowOn;
    if (snowOn) {
      this.snowMat.opacity = Math.min(0.95, 0.3 + snowIntensity * 0.65);
      const activeCount = Math.floor(SNOW_COUNT * Math.min(1, 0.18 + snowIntensity * 0.82));
      this.snowGeo.setDrawRange(0, activeCount);
      const fallSpeed = 2.6 + snowIntensity * 2.7;
      for (let i = 0; i < activeCount; i++) {
        const idx = i * 3;
        const seed = this.snowSeeds[i];
        let x = this.snowPositions[idx] + (windX * 0.5 + Math.sin(elapsed * 2.1 + seed) * 1.5) * dt;
        let y = this.snowPositions[idx + 1] - fallSpeed * dt;
        let z = this.snowPositions[idx + 2] + (windZ * 0.5 + Math.cos(elapsed * 1.7 + seed) * 1.5) * dt;

        if (y < -1) y += 36;
        if (x - focusX > 48) x -= 96;
        else if (x - focusX < -48) x += 96;
        if (z - focusZ > 48) z -= 96;
        else if (z - focusZ < -48) z += 96;

        this.snowPositions[idx] = x;
        this.snowPositions[idx + 1] = y;
        this.snowPositions[idx + 2] = z;
      }
      (this.snowGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      // Foreground bokeh flakes
      this.heavySnowMat.opacity = Math.min(0.75, 0.2 + snowIntensity * 0.55);
      const heavyCount = this.heavySnowPositions.length / 3;
      const activeHeavy = Math.floor(heavyCount * Math.min(1, 0.2 + snowIntensity * 0.8));
      this.heavySnowGeo.setDrawRange(0, activeHeavy);
      for (let i = 0; i < activeHeavy; i++) {
        const idx = i * 3;
        let x = this.heavySnowPositions[idx] + (windX * 0.65 + Math.sin(elapsed * 1.4 + i) * 1.8) * dt;
        let y = this.heavySnowPositions[idx + 1] - (fallSpeed * 0.85) * dt;
        let z = this.heavySnowPositions[idx + 2] + (windZ * 0.65 + Math.cos(elapsed * 1.3 + i) * 1.8) * dt;
        if (y < 0) y += 28;
        if (x - focusX > 36) x -= 72;
        else if (x - focusX < -36) x += 72;
        if (z - focusZ > 36) z -= 72;
        else if (z - focusZ < -36) z += 72;
        this.heavySnowPositions[idx] = x;
        this.heavySnowPositions[idx + 1] = y;
        this.heavySnowPositions[idx + 2] = z;
      }
      (this.heavySnowGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // 2. Update Rain streaks
    this.rainLines.visible = rainIntensity > 0.02;
    if (this.rainLines.visible) {
      this.rainMat.opacity = Math.min(0.74, rainIntensity * 0.68);
      const activeRain = Math.floor(RAIN_COUNT * rainIntensity);
      this.rainGeo.setDrawRange(0, activeRain * 2);
      const rvx = windX * 0.42;
      const rvy = -29.0;
      const rvz = windZ * 0.42;
      for (let i = 0; i < activeRain; i++) {
        const idx = i * 6;
        let x = this.rainPositions[idx] + rvx * dt;
        let y = this.rainPositions[idx + 1] + rvy * dt;
        let z = this.rainPositions[idx + 2] + rvz * dt;
        if (y < 0) {
          y += 34;
          x = focusX + (Math.random() - 0.5) * 86;
          z = focusZ + (Math.random() - 0.5) * 86;
        }
        this.rainPositions[idx] = x;
        this.rainPositions[idx + 1] = y;
        this.rainPositions[idx + 2] = z;
        this.rainPositions[idx + 3] = x - rvx * 0.042;
        this.rainPositions[idx + 4] = y - rvy * 0.042;
        this.rainPositions[idx + 5] = z - rvz * 0.042;
      }
      (this.rainGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // 2b. Update Swirling Snow Dust & Ground Wind Vortices
    const gustIntensity = computeWindGustIntensity(windSpeedMps, gustPulse);
    this.dustMat.size = 1.35 + gustIntensity * 0.58;
    this.dustMat.opacity = Math.min(0.56, 0.1 + gustIntensity * 0.25 + snowIntensity * 0.1);
    this.dustMat.color.setHex(rainIntensity > 0.25 ? 0xbad0e0 : 0xf0f7ff);
    for (let i = 0; i < DUST_COUNT; i++) {
      const idx = i * 3;
      const seed = this.dustSeeds[i];
      let x = this.dustPositions[idx];
      let z = this.dustPositions[idx + 2];
      const swirl = computeSwirlVelocity(x, z, elapsed, seed, windSpeedMps, gustPulse);
      x += swirl.vx * dt;
      z += swirl.vz * dt;
      if (x - focusX > 42) x -= 84;
      else if (x - focusX < -42) x += 84;
      if (z - focusZ > 42) z -= 84;
      else if (z - focusZ < -42) z += 84;
      const baseH = Math.max(WATER_LEVEL, getTerrainHeight(x, z));
      const loftOsc = Math.sin(elapsed * (2.0 + gustPulse * 2.5) + seed) * 0.5 + 0.5;
      const y = baseH + 0.22 + loftOsc * (1.1 + gustIntensity * 2.2) + Math.max(0, swirl.vy) * 0.18;
      this.dustPositions[idx] = x;
      this.dustPositions[idx + 1] = y;
      this.dustPositions[idx + 2] = z;
    }
    (this.dustGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // 2c. Update Swirling Wind Streak Ribbons (surging during gusts)
    const activeStreaks = Math.floor(
      WIND_STREAK_COUNT * Math.min(1, 0.28 + gustIntensity * 0.52),
    );
    this.windStreakGeo.setDrawRange(0, activeStreaks * 2);
    this.windStreakMat.opacity = Math.min(0.62, 0.08 + gustIntensity * 0.34);
    this.windStreakMat.color.setHex(rainIntensity > 0.25 ? 0xc2d8ea : 0xf4faff);
    const streakTail = 0.085 + gustIntensity * 0.095;
    for (let i = 0; i < activeStreaks; i++) {
      const idx = i * 6;
      const seed = this.windStreakSeeds[i];
      let x = this.windStreakPositions[idx];
      let y = this.windStreakPositions[idx + 1];
      let z = this.windStreakPositions[idx + 2];

      const swirl = computeSwirlVelocity(x, z, elapsed, seed, windSpeedMps, gustPulse);
      const vx = swirl.vx * 1.45;
      const vy = swirl.vy * 0.65;
      const vz = swirl.vz * 1.45;
      x += vx * dt;
      y += vy * dt;
      z += vz * dt;

      if (x - focusX > 42) x -= 84;
      else if (x - focusX < -42) x += 84;
      if (z - focusZ > 42) z -= 84;
      else if (z - focusZ < -42) z += 84;

      const baseH = Math.max(WATER_LEVEL, getTerrainHeight(x, z));
      if (y < baseH + 0.5 || y > baseH + 8.5) {
        y = baseH + 0.8 + ((seed * 1.7) % 5.5);
      }

      this.windStreakPositions[idx] = x;
      this.windStreakPositions[idx + 1] = y;
      this.windStreakPositions[idx + 2] = z;
      this.windStreakPositions[idx + 3] = x - vx * streakTail;
      this.windStreakPositions[idx + 4] = y - vy * streakTail * 0.5;
      this.windStreakPositions[idx + 5] = z - vz * streakTail;
    }
    (this.windStreakGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // 3. Water rain & cannon splash ripples
    let anyRippleActive = rainIntensity > 0.08;
    for (let i = 0; i < RIPPLE_COUNT; i++) {
      if (this.ripples[i].active) {
        anyRippleActive = true;
        break;
      }
    }
    this.rippleMesh.visible = anyRippleActive;
    if (this.rippleMesh.visible) {
      for (let i = 0; i < RIPPLE_COUNT; i++) {
        const r = this.ripples[i];
        if (!r.active) {
          if (rainIntensity > 0.08 && Math.random() < rainIntensity * 0.42) {
            const rx = (Math.random() - 0.5) * 46 - 4;
            const rz = -28 + Math.random() * 72;
            if (getTerrainHeight(rx, rz) < WATER_LEVEL - 0.1) {
              r.active = true;
              r.x = rx;
              r.z = rz;
              r.age = 0;
              r.maxAge = 0.42 + Math.random() * 0.3;
            }
          }
        } else {
          r.age += dt;
          if (r.age >= r.maxAge) {
            r.active = false;
            _mat4.makeScale(0, 0, 0);
          } else {
            const t = r.age / r.maxAge;
            const s = (0.35 + t * 2.3) * (1 - t * 0.22);
            _pos.set(r.x, WATER_LEVEL + 0.05, r.z);
            _quat.identity();
            _scale.set(s, 1, s);
            _mat4.compose(_pos, _quat, _scale);
          }
          this.rippleMesh.setMatrixAt(i, _mat4);
        }
      }
      this.rippleMesh.instanceMatrix.needsUpdate = true;
    }

    // 4. Cover Destruction Debris physics
    let debrisDirty = false;
    for (let i = 0; i < DEBRIS_COUNT; i++) {
      const d = this.debris[i];
      if (!d.active) continue;
      debrisDirty = true;
      d.life += dt;
      if (d.life >= d.maxLife) {
        d.active = false;
        _mat4.makeScale(0, 0, 0);
        this.debrisMesh.setMatrixAt(i, _mat4);
        continue;
      }
      d.vy -= 14.5 * dt;
      d.px += d.vx * dt;
      d.py += d.vy * dt;
      d.pz += d.vz * dt;
      d.rx += d.vx * dt * 1.4;
      d.ry += d.vz * dt * 1.2;

      const groundY = Math.max(WATER_LEVEL - 0.2, getTerrainHeight(d.px, d.pz));
      if (d.py < groundY + 0.08) {
        d.py = groundY + 0.08;
        d.vy = Math.abs(d.vy) * 0.28;
        d.vx *= 0.65;
        d.vz *= 0.65;
      }

      const fade = d.life > d.maxLife - 0.6 ? Math.max(0, (d.maxLife - d.life) / 0.6) : 1;
      _pos.set(d.px, d.py, d.pz);
      _euler.set(d.rx, d.ry, d.rz);
      _quat.setFromEuler(_euler);
      const s = d.scale * fade;
      _scale.set(s, s, s);
      _mat4.compose(_pos, _quat, _scale);
      this.debrisMesh.setMatrixAt(i, _mat4);
    }
    if (debrisDirty) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
    }

    // 5. Torch Embers
    if (this.torchSources.length > 0) {
      for (let i = 0; i < EMBER_COUNT; i++) {
        const e = this.embers[i];
        const src = this.torchSources[e.torchIdx];
        e.age += dt;
        if (!src || !src.lit) {
          this.emberPositions[i * 3 + 1] = -60;
          continue;
        }
        if (e.age >= e.maxAge) {
          e.age = 0;
          e.x = src.x + (Math.random() - 0.5) * 0.22;
          e.y = src.y + 0.15;
          e.z = src.z + (Math.random() - 0.5) * 0.22;
          e.vx = (Math.random() - 0.5) * 0.6 + windX * 0.14;
          e.vy = 1.7 + Math.random() * 1.6;
          e.vz = (Math.random() - 0.5) * 0.6 + windZ * 0.14;
        } else {
          e.x += (e.vx + windX * 0.1) * dt;
          e.y += e.vy * dt;
          e.z += (e.vz + windZ * 0.1) * dt;
        }
        this.emberPositions[i * 3] = e.x;
        this.emberPositions[i * 3 + 1] = e.y;
        this.emberPositions[i * 3 + 2] = e.z;
      }
      (this.emberGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // 6. Temporary Snow Footprints (fade rate tied directly to ambient temperature)
    const lifetimeSec = computeFootprintLifetimeSec(temperatureC);
    const warmFactor = Math.max(0, Math.min(1, (temperatureC + 25) / 33));
    this.footprintMat.uniforms.uWarmFactor.value = warmFactor;

    let anyFadeDirty = false;
    let anyMatrixDirty = false;
    for (let i = 0; i < FOOTPRINT_COUNT; i++) {
      const fp = this.footprints[i];
      if (!fp.active) continue;
      anyFadeDirty = true;
      fp.progress += dt / Math.max(0.5, lifetimeSec);
      if (fp.progress >= 1.0) {
        fp.active = false;
        this.footprintFades[i] = 0;
        _mat4.makeScale(0, 0, 0);
        this.footprintMesh.setMatrixAt(i, _mat4);
        anyMatrixDirty = true;
      } else {
        this.footprintFades[i] = 1.0 - smoothstep(0.45, 1.0, fp.progress);
      }
    }
    if (anyFadeDirty) {
      this.footprintFadeAttr.needsUpdate = true;
    }
    if (anyMatrixDirty) {
      this.footprintMesh.instanceMatrix.needsUpdate = true;
    }

    // 6b. Step Snow-Kick Puffs
    let anyPuffDirty = false;
    for (let i = 0; i < STEP_PUFF_COUNT; i++) {
      const puff = this.stepPuffs[i];
      if (!puff.active) continue;
      anyPuffDirty = true;
      puff.age += dt;
      if (puff.age >= puff.maxAge) {
        puff.active = false;
        this.stepPuffPositions[i * 3 + 1] = -60;
        continue;
      }
      puff.vy -= 3.2 * dt;
      puff.x += (puff.vx + windX * 0.15) * dt;
      puff.y += puff.vy * dt;
      puff.z += (puff.vz + windZ * 0.15) * dt;
      this.stepPuffPositions[i * 3] = puff.x;
      this.stepPuffPositions[i * 3 + 1] = puff.y;
      this.stepPuffPositions[i * 3 + 2] = puff.z;
    }
    if (anyPuffDirty) {
      (this.stepPuffGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // 7. Ship Cannon Muzzle Flash Particles, Gunpowder Smoke, Splash Plumes, Projectiles & Arcs
    let flashDirty = false;
    for (let i = 0; i < MUZZLE_FLASH_COUNT; i++) {
      const f = this.muzzleFlashes[i];
      if (!f.active) continue;
      flashDirty = true;
      f.age += dt;
      if (f.age >= f.maxAge) {
        f.active = false;
        this.muzzleFlashPositions[i * 3 + 1] = -80;
        continue;
      }
      f.vx *= Math.exp(-4.5 * dt);
      f.vy -= 4.5 * dt;
      f.vz *= Math.exp(-4.5 * dt);
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;
      this.muzzleFlashPositions[i * 3] = f.x;
      this.muzzleFlashPositions[i * 3 + 1] = f.y;
      this.muzzleFlashPositions[i * 3 + 2] = f.z;
    }
    if (flashDirty) {
      (this.muzzleFlashGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    let smokeDirty = false;
    for (let i = 0; i < GUN_SMOKE_COUNT; i++) {
      const sm = this.gunSmokes[i];
      if (!sm.active) continue;
      smokeDirty = true;
      sm.age += dt;
      if (sm.age >= sm.maxAge) {
        sm.active = false;
        this.gunSmokePositions[i * 3 + 1] = -80;
        continue;
      }
      sm.vx *= Math.exp(-1.8 * dt);
      sm.vz *= Math.exp(-1.8 * dt);
      sm.x += (sm.vx + windX * 0.14) * dt;
      sm.y += sm.vy * dt;
      sm.z += (sm.vz + windZ * 0.14) * dt;
      this.gunSmokePositions[i * 3] = sm.x;
      this.gunSmokePositions[i * 3 + 1] = sm.y;
      this.gunSmokePositions[i * 3 + 2] = sm.z;
    }
    if (smokeDirty) {
      (this.gunSmokeGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    let splashDirty = false;
    for (let i = 0; i < SPLASH_COUNT; i++) {
      const sp = this.splashes[i];
      if (!sp.active) continue;
      splashDirty = true;
      sp.age += dt;
      if (sp.age >= sp.maxAge) {
        sp.active = false;
        this.splashPositions[i * 3 + 1] = -80;
        continue;
      }
      sp.vy -= CANNON_GRAVITY * 0.85 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.z += sp.vz * dt;
      if (sp.y < WATER_LEVEL - 0.15) {
        sp.active = false;
        this.splashPositions[i * 3 + 1] = -80;
        continue;
      }
      this.splashPositions[i * 3] = sp.x;
      this.splashPositions[i * 3 + 1] = sp.y;
      this.splashPositions[i * 3 + 2] = sp.z;
    }
    if (splashDirty) {
      (this.splashGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    let orbDirty = false;
    for (let i = 0; i < FLASH_ORB_COUNT; i++) {
      const o = this.flashOrbs[i];
      if (!o.active) continue;
      orbDirty = true;
      o.age += dt;
      if (o.age >= o.maxAge) {
        o.active = false;
        _mat4.makeScale(0, 0, 0);
      } else {
        const t = o.age / o.maxAge;
        o.x += o.vx * dt;
        o.y += o.vy * dt;
        o.z += o.vz * dt;
        const s = o.maxScale * Math.sin(t * Math.PI);
        _pos.set(o.x, o.y, o.z);
        _quat.identity();
        _scale.set(s, s, s);
        _mat4.compose(_pos, _quat, _scale);
      }
      this.flashOrbMesh.setMatrixAt(i, _mat4);
    }
    if (orbDirty) {
      this.flashOrbMesh.instanceMatrix.needsUpdate = true;
    }

    let plumeDirty = false;
    for (let i = 0; i < SPLASH_PLUME_COUNT; i++) {
      const pl = this.splashPlumes[i];
      if (!pl.active) continue;
      plumeDirty = true;
      pl.age += dt;
      if (pl.age >= pl.maxAge) {
        pl.active = false;
        _mat4.makeScale(0, 0, 0);
      } else {
        const t = pl.age / pl.maxAge;
        pl.x += pl.vx * dt;
        pl.z += pl.vz * dt;
        const rise = Math.sin(Math.min(1, t) * Math.PI);
        const hScale = pl.maxScale * (0.35 + rise * 1.35);
        const wScale = 0.65 + t * 0.85;
        _pos.set(pl.x, pl.y, pl.z);
        _quat.identity();
        _scale.set(wScale, hScale, wScale);
        _mat4.compose(_pos, _quat, _scale);
      }
      this.splashPlumeMesh.setMatrixAt(i, _mat4);
    }
    if (plumeDirty) {
      this.splashPlumeMesh.instanceMatrix.needsUpdate = true;
    }

    let anyBallDirty = false;
    let anyArcDirty = false;
    for (let i = 0; i < PROJECTILE_COUNT; i++) {
      const p = this.projectiles[i];
      const segOffset = i * (ARC_SEGMENTS - 1);
      if (p.active) {
        if (!p.started) {
          p.delay -= dt;
          if (p.delay <= 0) {
            p.started = true;
            this.emitMuzzleFlashBurst(
              p.x0,
              p.y0,
              p.z0,
              p.muzzleDirX,
              p.muzzleDirY,
              p.muzzleDirZ,
            );
          } else {
            continue;
          }
        }

        anyBallDirty = true;
        anyArcDirty = true;
        p.flightTime += dt;
        const s = evaluateBallisticState(
          p.x0,
          p.y0,
          p.z0,
          p.vx0,
          p.vy0,
          p.vz0,
          p.flightTime,
          CANNON_GRAVITY,
        );

        // Emit subtle tracer smoke puff behind airborne cannonball
        if (Math.random() < 0.7) {
          const sIdx = this.gunSmokeCursor;
          this.gunSmokeCursor = (this.gunSmokeCursor + 1) % GUN_SMOKE_COUNT;
          const tr = this.gunSmokes[sIdx];
          tr.active = true;
          tr.x = s.x;
          tr.y = s.y;
          tr.z = s.z;
          tr.vx = (Math.random() - 0.5) * 0.4;
          tr.vy = 0.35;
          tr.vz = (Math.random() - 0.5) * 0.4;
          tr.age = 0;
          tr.maxAge = 0.7;
          this.gunSmokePositions[sIdx * 3] = tr.x;
          this.gunSmokePositions[sIdx * 3 + 1] = tr.y;
          this.gunSmokePositions[sIdx * 3 + 2] = tr.z;
          (this.gunSmokeGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        }

        // Update parabolic trajectory arc line vertices & 3D ribbon segments from launch to current flightTime
        for (let k = 0; k < ARC_SEGMENTS; k++) {
          const sampleT = (k / (ARC_SEGMENTS - 1)) * p.flightTime;
          const pt = evaluateBallisticState(
            p.x0,
            p.y0,
            p.z0,
            p.vx0,
            p.vy0,
            p.vz0,
            sampleT,
            CANNON_GRAVITY,
          );
          p.linePositions[k * 3] = pt.x;
          p.linePositions[k * 3 + 1] = pt.y;
          p.linePositions[k * 3 + 2] = pt.z;
        }
        (p.line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        p.line.geometry.setDrawRange(0, ARC_SEGMENTS);
        p.lineMat.opacity = 0.92;

        for (let k = 0; k < ARC_SEGMENTS - 1; k++) {
          const ax = p.linePositions[k * 3];
          const ay = p.linePositions[k * 3 + 1];
          const az = p.linePositions[k * 3 + 2];
          const bx = p.linePositions[(k + 1) * 3];
          const by = p.linePositions[(k + 1) * 3 + 1];
          const bz = p.linePositions[(k + 1) * 3 + 2];
          _dir.set(bx - ax, by - ay, bz - az);
          const segLen = _dir.length();
          if (segLen > 1e-4) {
            _pos.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
            _dir.divideScalar(segLen);
            _quat.setFromUnitVectors(_upAxis, _dir);
            const thick = 0.65 + (k / (ARC_SEGMENTS - 1)) * 0.85;
            _scale.set(thick, segLen * 0.88, thick);
            _mat4.compose(_pos, _quat, _scale);
          } else {
            _mat4.makeScale(0, 0, 0);
          }
          this.arcSegMesh.setMatrixAt(segOffset + k, _mat4);
        }

        const groundY = getTerrainHeight(s.x, s.z);
        const floorY = Math.max(WATER_LEVEL, groundY);
        if (s.y <= floorY || p.flightTime > 5.0) {
          p.active = false;
          _mat4.makeScale(0, 0, 0);
          this.cannonballMesh.setMatrixAt(i, _mat4);

          const isWater = groundY < WATER_LEVEL - 0.04;
          const hitY = isWater ? WATER_LEVEL : groundY;
          if (isWater) {
            this.emitWaterImpactSplash(s.x, hitY, s.z);
          } else {
            this.emitTerrainImpactExplosion(s.x, hitY, s.z);
          }
          p.onImpact?.(isWater ? 'water' : 'terrain', s.x, hitY, s.z);
        } else {
          _pos.set(s.x, s.y, s.z);
          _quat.identity();
          _scale.set(1, 1, 1);
          _mat4.compose(_pos, _quat, _scale);
          this.cannonballMesh.setMatrixAt(i, _mat4);
        }
      } else if (p.arcFade > 0) {
        anyArcDirty = true;
        p.arcFade = Math.max(0, p.arcFade - dt * 0.55);
        p.lineMat.opacity = p.arcFade * 0.72;
        if (p.arcFade <= 0.01) {
          p.line.geometry.setDrawRange(0, 0);
          _mat4.makeScale(0, 0, 0);
          for (let k = 0; k < ARC_SEGMENTS - 1; k++) {
            this.arcSegMesh.setMatrixAt(segOffset + k, _mat4);
          }
        } else {
          for (let k = 0; k < ARC_SEGMENTS - 1; k++) {
            const ax = p.linePositions[k * 3];
            const ay = p.linePositions[k * 3 + 1];
            const az = p.linePositions[k * 3 + 2];
            const bx = p.linePositions[(k + 1) * 3];
            const by = p.linePositions[(k + 1) * 3 + 1];
            const bz = p.linePositions[(k + 1) * 3 + 2];
            _dir.set(bx - ax, by - ay, bz - az);
            const segLen = _dir.length();
            if (segLen > 1e-4) {
              _pos.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
              _dir.divideScalar(segLen);
              _quat.setFromUnitVectors(_upAxis, _dir);
              const thick = (0.65 + (k / (ARC_SEGMENTS - 1)) * 0.85) * p.arcFade;
              _scale.set(thick, segLen * 0.88, thick);
              _mat4.compose(_pos, _quat, _scale);
            } else {
              _mat4.makeScale(0, 0, 0);
            }
            this.arcSegMesh.setMatrixAt(segOffset + k, _mat4);
          }
        }
      }
    }
    if (anyBallDirty) {
      this.cannonballMesh.instanceMatrix.needsUpdate = true;
    }
    if (anyArcDirty) {
      this.arcSegMesh.instanceMatrix.needsUpdate = true;
    }

    let craterDirty = false;
    for (let i = 0; i < CRATER_COUNT; i++) {
      const c = this.craters[i];
      if (!c.active) continue;
      craterDirty = true;
      c.age += dt;
      if (c.age >= c.maxAge) {
        c.active = false;
        _mat4.makeScale(0, 0, 0);
      } else {
        const fade = c.age > c.maxAge - 2.0 ? Math.max(0, (c.maxAge - c.age) / 2.0) : 1.0;
        _pos.set(c.x, c.y, c.z);
        _euler.set(c.pitch, 0, c.roll, 'YXZ');
        _quat.setFromEuler(_euler);
        const s = c.scale * fade;
        _scale.set(s, s, s);
        _mat4.compose(_pos, _quat, _scale);
      }
      this.craterMesh.setMatrixAt(i, _mat4);
    }
    if (craterDirty) {
      this.craterMesh.instanceMatrix.needsUpdate = true;
    }

    let tracerDirty = false;
    for (let i = 0; i < TRACER_COUNT; i++) {
      const tr = this.tracers[i];
      if (!tr.active) continue;
      tracerDirty = true;
      tr.age += dt;
      if (tr.age >= tr.maxAge) {
        tr.active = false;
        _mat4.makeScale(0, 0, 0);
      } else {
        const lifeT = 1 - tr.age / tr.maxAge;
        _dir.set(tr.bx - tr.ax, tr.by - tr.ay, tr.bz - tr.az);
        const len = _dir.length();
        if (len > 0.05) {
          _pos.set((tr.ax + tr.bx) * 0.5, (tr.ay + tr.by) * 0.5, (tr.az + tr.bz) * 0.5);
          _dir.divideScalar(len);
          _quat.setFromUnitVectors(_upAxis, _dir);
          _scale.set(0.6 + lifeT * 0.7, len, 0.6 + lifeT * 0.7);
          _mat4.compose(_pos, _quat, _scale);
        } else {
          _mat4.makeScale(0, 0, 0);
        }
      }
      this.tracerMesh.setMatrixAt(i, _mat4);
    }
    if (tracerDirty) {
      this.tracerMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.snowGeo.dispose();
    this.snowMat.dispose();
    this.heavySnowGeo.dispose();
    this.heavySnowMat.dispose();
    this.rainGeo.dispose();
    this.rainMat.dispose();
    this.dustGeo.dispose();
    this.dustMat.dispose();
    this.windStreakGeo.dispose();
    this.windStreakMat.dispose();
    this.rippleMesh.geometry.dispose();
    (this.rippleMesh.material as THREE.Material).dispose();
    this.debrisMesh.geometry.dispose();
    (this.debrisMesh.material as THREE.Material).dispose();
    this.emberGeo.dispose();
    this.emberMat.dispose();
    this.footprintMesh.geometry.dispose();
    this.footprintMat.dispose();
    this.stepPuffGeo.dispose();
    this.stepPuffMat.dispose();
    this.muzzleFlashGeo.dispose();
    this.muzzleFlashMat.dispose();
    this.flashOrbMesh.geometry.dispose();
    (this.flashOrbMesh.material as THREE.Material).dispose();
    this.splashPlumeMesh.geometry.dispose();
    (this.splashPlumeMesh.material as THREE.Material).dispose();
    this.arcSegMesh.geometry.dispose();
    (this.arcSegMesh.material as THREE.Material).dispose();
    this.gunSmokeGeo.dispose();
    this.gunSmokeMat.dispose();
    this.splashGeo.dispose();
    this.splashMat.dispose();
    this.cannonballMesh.geometry.dispose();
    (this.cannonballMesh.material as THREE.Material).dispose();
    for (const p of this.projectiles) {
      p.line.geometry.dispose();
      p.lineMat.dispose();
    }
    this.craterMesh.geometry.dispose();
    (this.craterMesh.material as THREE.Material).dispose();
    this.tracerMesh.geometry.dispose();
    (this.tracerMesh.material as THREE.Material).dispose();
  }
}
