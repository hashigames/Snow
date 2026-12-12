import * as THREE from 'three';
import type { AnimalSpecies } from './rtsSelection';

const MAX_VORTEX_SLOTS = 8;
const MAX_RING_SLOTS = 10;
const SHARD_POOL_COUNT = 192;

interface VortexSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  duration: number;
  toAnimal: boolean;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
}

interface PulseRingSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  duration: number;
  maxScale: number;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
}

interface ShardSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinY: number;
  swirl: number;
  scale: number;
  age: number;
  maxAge: number;
  color: THREE.Color;
}

const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();

export function getSpeciesVfxPalette(species: AnimalSpecies): {
  primaryHex: number;
  secondaryHex: number;
} {
  switch (species) {
    case 'white-wolf':
      return { primaryHex: 0x38bdf8, secondaryHex: 0xe0f2fe };
    case 'purple-wolf':
      return { primaryHex: 0xa855f7, secondaryHex: 0xf472b6 };
    case 'black-crow':
      return { primaryHex: 0x6366f1, secondaryHex: 0xfbbf24 };
    case 'dolphin':
      return { primaryHex: 0x14b8a6, secondaryHex: 0x99f6e4 };
  }
}

function createMorphVortexShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uTime: { value: 0 },
      uDirection: { value: 1 },
      uColorA: { value: new THREE.Color(0x38bdf8) },
      uColorB: { value: new THREE.Color(0xe0f2fe) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      uniform float uProgress;
      uniform float uTime;
      uniform float uDirection;

      void main() {
        vUv = uv;
        vec3 pos = position;
        float h = clamp(uv.y, 0.0, 1.0);
        float pinch = 1.0 - 0.38 * sin(uProgress * 3.14159) * (1.0 - abs(h - 0.5) * 1.6);
        float twist = (h * 4.2 + uTime * 3.6) * uDirection;
        float c = cos(twist);
        float s = sin(twist);
        vec2 xz = mat2(c, -s, s, c) * pos.xz * pinch;
        pos.x = xz.x;
        pos.z = xz.y;
        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      uniform float uProgress;
      uniform float uTime;
      uniform float uDirection;
      uniform vec3 uColorA;
      uniform vec3 uColorB;

      void main() {
        float env = sin(clamp(uProgress, 0.0, 1.0) * 3.14159);
        if (env < 0.01) discard;

        // Vertical scan dissolve wave sweeping across body
        float scanCenter = uDirection > 0.0 ? uProgress : 1.0 - uProgress;
        float scanBand = exp(-pow((vUv.y - scanCenter) * 4.8, 2.0));

        // Swirling arcane rune ribbons
        float spiral = sin(vUv.x * 25.1327 + vUv.y * 14.0 - uTime * 11.0 * uDirection);
        float ribbon = smoothstep(0.15, 0.85, spiral * 0.5 + 0.5);

        // Fresnel outer shell glow
        vec3 n = normalize(vNormalV);
        vec3 v = normalize(vViewPos);
        float fresnel = pow(1.0 - clamp(abs(dot(n, v)), 0.0, 1.0), 1.6);

        vec3 col = mix(uColorA, uColorB, clamp(ribbon * 0.65 + scanBand * 0.7, 0.0, 1.0));
        float alpha = env * clamp(fresnel * 0.85 + scanBand * 0.65 + ribbon * 0.25, 0.0, 0.95);
        gl_FragColor = vec4(col * (1.2 + scanBand * 0.8), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

function createPulseRingShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uColor: { value: new THREE.Color(0x38bdf8) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uProgress;
      uniform vec3 uColor;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float ring1 = smoothstep(0.06, 0.0, abs(r - 0.86));
        float ring2 = smoothstep(0.05, 0.0, abs(r - 0.62));
        float fade = (1.0 - smoothstep(0.55, 1.0, uProgress)) * smoothstep(0.0, 0.08, uProgress);
        float alpha = clamp(ring1 + ring2 * 0.65, 0.0, 1.0) * fade;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(uColor * 1.45, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}

export class ShapeshiftVfxPool {
  public readonly group = new THREE.Group();

  private readonly vortexGeo: THREE.CylinderGeometry;
  private readonly vortexSlots: VortexSlot[] = [];
  private vortexCursor = 0;

  private readonly ringGeo: THREE.PlaneGeometry;
  private readonly ringSlots: PulseRingSlot[] = [];
  private ringCursor = 0;

  private readonly shardGeo: THREE.OctahedronGeometry;
  private readonly shardMat: THREE.MeshBasicMaterial;
  private readonly shardMesh: THREE.InstancedMesh;
  private readonly shards: ShardSlot[] = [];
  private shardCursor = 0;

  constructor() {
    this.group.name = 'shapeshift-vfx-pool';

    this.vortexGeo = new THREE.CylinderGeometry(0.68, 1.05, 2.3, 20, 10, true);
    this.vortexGeo.translate(0, 1.15, 0);

    for (let i = 0; i < MAX_VORTEX_SLOTS; i++) {
      const mat = createMorphVortexShaderMaterial();
      const mesh = new THREE.Mesh(this.vortexGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 14;
      this.group.add(mesh);
      this.vortexSlots.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        age: 0,
        duration: 0.72,
        toAnimal: true,
        mesh,
        mat,
      });
    }

    this.ringGeo = new THREE.PlaneGeometry(2.0, 2.0);
    this.ringGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < MAX_RING_SLOTS; i++) {
      const mat = createPulseRingShaderMaterial();
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 13;
      this.group.add(mesh);
      this.ringSlots.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        age: 0,
        duration: 0.9,
        maxScale: 2.8,
        mesh,
        mat,
      });
    }

    this.shardGeo = new THREE.OctahedronGeometry(0.11, 0);
    this.shardMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shardMesh = new THREE.InstancedMesh(this.shardGeo, this.shardMat, SHARD_POOL_COUNT);
    this.shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shardMesh.frustumCulled = false;
    this.shardMesh.renderOrder = 15;

    for (let i = 0; i < SHARD_POOL_COUNT; i++) {
      this.shards.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        spinX: 0,
        spinY: 0,
        swirl: 0,
        scale: 0,
        age: 0,
        maxAge: 0.8,
        color: new THREE.Color(0xffffff),
      });
      _mat4.makeScale(0, 0, 0);
      this.shardMesh.setMatrixAt(i, _mat4);
      this.shardMesh.setColorAt(i, this.shards[i].color);
    }
    this.shardMesh.instanceMatrix.needsUpdate = true;
    if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;
    this.group.add(this.shardMesh);
  }

  public spawnTransformBurst(
    x: number,
    y: number,
    z: number,
    species: AnimalSpecies,
    toAnimal: boolean,
  ): void {
    const pal = getSpeciesVfxPalette(species);

    // 1. Custom GLSL Morph Vortex Aura
    const vSlot = this.vortexSlots[this.vortexCursor % MAX_VORTEX_SLOTS];
    this.vortexCursor += 1;
    vSlot.active = true;
    vSlot.x = x;
    vSlot.y = y;
    vSlot.z = z;
    vSlot.age = 0;
    vSlot.duration = 0.72;
    vSlot.toAnimal = toAnimal;
    vSlot.mat.uniforms.uColorA.value.setHex(pal.primaryHex);
    vSlot.mat.uniforms.uColorB.value.setHex(pal.secondaryHex);
    vSlot.mat.uniforms.uDirection.value = toAnimal ? 1.0 : -1.0;
    vSlot.mat.uniforms.uProgress.value = 0;
    vSlot.mesh.position.set(x, y, z);
    vSlot.mesh.visible = true;

    // 2. Ground Shockwave Rune Ring
    this.spawnPulseRing(x, y + 0.09, z, pal.primaryHex, 2.7, 0.78);

    // 3. Instanced Spirit Shard Burst
    const shardCount = 26;
    for (let i = 0; i < shardCount; i++) {
      const slot = this.shards[this.shardCursor % SHARD_POOL_COUNT];
      this.shardCursor += 1;
      const ang = (i / shardCount) * Math.PI * 2 + Math.random() * 0.25;
      const radSpeed = toAnimal ? 2.1 + Math.random() * 1.9 : 1.5 + Math.random() * 1.6;
      slot.active = true;
      slot.x = x + Math.cos(ang) * 0.25;
      slot.y = y + 0.25 + Math.random() * 1.25;
      slot.z = z + Math.sin(ang) * 0.25;
      slot.vx = Math.cos(ang) * radSpeed;
      slot.vy = 2.0 + Math.random() * 2.5;
      slot.vz = Math.sin(ang) * radSpeed;
      slot.spinX = 4.5 + Math.random() * 6.0;
      slot.spinY = 5.5 + Math.random() * 6.0;
      slot.swirl = toAnimal ? 4.2 : -4.2;
      slot.scale = 0.7 + Math.random() * 0.9;
      slot.age = 0;
      slot.maxAge = 0.65 + Math.random() * 0.35;
      slot.color.setHex(i % 2 === 0 ? pal.primaryHex : pal.secondaryHex);
    }
  }

  public spawnPulseRing(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    maxScale = 3.6,
    duration = 1.05,
  ): void {
    const rSlot = this.ringSlots[this.ringCursor % MAX_RING_SLOTS];
    this.ringCursor += 1;
    rSlot.active = true;
    rSlot.x = x;
    rSlot.y = y;
    rSlot.z = z;
    rSlot.age = 0;
    rSlot.duration = duration;
    rSlot.maxScale = maxScale;
    rSlot.mat.uniforms.uColor.value.setHex(colorHex);
    rSlot.mat.uniforms.uProgress.value = 0;
    rSlot.mesh.position.set(x, y, z);
    rSlot.mesh.scale.setScalar(0.35);
    rSlot.mesh.visible = true;
  }

  public update(dt: number, elapsed: number): void {
    for (const v of this.vortexSlots) {
      if (!v.active) continue;
      v.age += dt;
      const p = v.age / v.duration;
      if (p >= 1) {
        v.active = false;
        v.mesh.visible = false;
        continue;
      }
      v.mat.uniforms.uProgress.value = p;
      v.mat.uniforms.uTime.value = elapsed;
      const sXZ = 0.85 + Math.sin(p * Math.PI) * 0.45;
      v.mesh.scale.set(sXZ, 0.9 + p * 0.25, sXZ);
    }

    for (const r of this.ringSlots) {
      if (!r.active) continue;
      r.age += dt;
      const p = r.age / r.duration;
      if (p >= 1) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      r.mat.uniforms.uProgress.value = p;
      r.mesh.scale.setScalar(0.45 + p * r.maxScale);
    }

    let anyShardUpdated = false;
    for (let i = 0; i < SHARD_POOL_COUNT; i++) {
      const sh = this.shards[i];
      if (!sh.active) continue;
      anyShardUpdated = true;
      sh.age += dt;
      const t = sh.age / sh.maxAge;
      if (t >= 1) {
        sh.active = false;
        _mat4.makeScale(0, 0, 0);
        this.shardMesh.setMatrixAt(i, _mat4);
        continue;
      }
      // Tangential vortex curl + gravity settle
      const swirlAngle = sh.swirl * dt;
      const vxNew = sh.vx * Math.cos(swirlAngle) - sh.vz * Math.sin(swirlAngle);
      const vzNew = sh.vx * Math.sin(swirlAngle) + sh.vz * Math.cos(swirlAngle);
      sh.vx = vxNew * 0.96;
      sh.vz = vzNew * 0.96;
      sh.vy -= 3.8 * dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.z += sh.vz * dt;

      const s = sh.scale * (1.0 - t * t);
      _pos.set(sh.x, sh.y, sh.z);
      _euler.set(sh.age * sh.spinX, sh.age * sh.spinY, 0);
      _quat.setFromEuler(_euler);
      _scale.set(s * 0.75, s * 1.45, s * 0.75);
      _mat4.compose(_pos, _quat, _scale);
      this.shardMesh.setMatrixAt(i, _mat4);
      this.shardMesh.setColorAt(i, sh.color);
    }

    if (anyShardUpdated) {
      this.shardMesh.instanceMatrix.needsUpdate = true;
      if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.vortexGeo.dispose();
    for (const v of this.vortexSlots) v.mat.dispose();
    this.ringGeo.dispose();
    for (const r of this.ringSlots) r.mat.dispose();
    this.shardGeo.dispose();
    this.shardMat.dispose();
  }
}
