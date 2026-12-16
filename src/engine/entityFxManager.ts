import * as THREE from 'three';
import type { EntityFxConfig, ParticlePresetId, ShaderPresetId } from './levelEditorTypes';

const SHARED_TIME_UNIFORM = { value: 0 };

function shaderPresetToInt(preset: ShaderPresetId): number {
  switch (preset) {
    case 'default':
      return 0;
    case 'frost-rim':
      return 1;
    case 'bio-pulse':
      return 2;
    case 'thermal-core':
      return 3;
    case 'stealth-cloak':
      return 4;
  }
}

/**
 * Applies non-destructive per-entity GLSL shader customization (via MeshStandardMaterial.onBeforeCompile)
 * so every placed vehicle, tank, boat, unit, or building keeps PBR lighting & shadows while gaining
 * real-time custom shader FX (Frost Rim, Bio-Pulse, Thermal Core, Stealth Cloak, Snow Cover).
 */
export function applyEntityFxToObject(root: THREE.Object3D, fx: EntityFxConfig): void {
  const accentCol = new THREE.Color(fx.accentColor || '#38bdf8');
  const modeInt = shaderPresetToInt(fx.shaderPreset);

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;

      if (mat.userData.__baseRoughness === undefined) {
        mat.userData.__baseRoughness = mat.roughness;
        mat.userData.__baseMetalness = mat.metalness;
      }
      mat.roughness = THREE.MathUtils.clamp(
        (mat.userData.__baseRoughness as number) + fx.roughnessShift,
        0.05,
        1.0,
      );
      mat.metalness = THREE.MathUtils.clamp(
        (mat.userData.__baseMetalness as number) + fx.metallicBoost,
        0.0,
        1.0,
      );

      // Update stealth transparency cleanly
      if (fx.shaderPreset === 'stealth-cloak') {
        mat.transparent = true;
        mat.opacity = 0.42;
      } else if (mat.userData.__wasStealth) {
        mat.transparent = false;
        mat.opacity = 1.0;
      }
      mat.userData.__wasStealth = fx.shaderPreset === 'stealth-cloak';

      if (!mat.userData.__entityFxUniforms) {
        const uniforms = {
          uFxTime: SHARED_TIME_UNIFORM,
          uFxMode: { value: modeInt },
          uFxSnow: { value: fx.snowAmount },
          uFxGlow: { value: fx.emissiveIntensity },
          uFxColor: { value: accentCol.clone() },
        };
        mat.userData.__entityFxUniforms = uniforms;
        const prevCompile = mat.onBeforeCompile;
        mat.customProgramCacheKey = () => 'frosthold-entity-fx-v1';
        mat.onBeforeCompile = (shader, renderer) => {
          if (typeof prevCompile === 'function') {
            prevCompile.call(mat, shader, renderer);
          }
          shader.uniforms.uFxTime = uniforms.uFxTime;
          shader.uniforms.uFxMode = uniforms.uFxMode;
          shader.uniforms.uFxSnow = uniforms.uFxSnow;
          shader.uniforms.uFxGlow = uniforms.uFxGlow;
          shader.uniforms.uFxColor = uniforms.uFxColor;

          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <common>',
              `#include <common>
               varying vec3 vFxWorldNormal;
               varying vec3 vFxWorldPos;`,
            )
            .replace(
              '#include <worldpos_vertex>',
              `#include <worldpos_vertex>
               vFxWorldNormal = normalize(mat3(modelMatrix) * normal);
               vFxWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
            );

          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              `#include <common>
               varying vec3 vFxWorldNormal;
               varying vec3 vFxWorldPos;
               uniform float uFxTime;
               uniform float uFxMode;
               uniform float uFxSnow;
               uniform float uFxGlow;
               uniform vec3 uFxColor;`,
            )
            .replace(
              '#include <emissivemap_fragment>',
              `#include <emissivemap_fragment>
               vec3 fxN = normalize(vFxWorldNormal);
               float topSnow = smoothstep(0.32, 0.85, fxN.y) * uFxSnow;
               diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.96, 1.0), topSnow * 0.55);

               vec3 viewVec = normalize(cameraPosition - vFxWorldPos);
               float fresnel = pow(1.0 - max(0.0, dot(fxN, viewVec)), 2.5);

               if (uFxMode > 0.5 && uFxMode < 1.5) {
                 // Frost Rim
                 totalEmissiveRadiance += uFxColor * fresnel * (0.65 + uFxGlow * 0.85);
               } else if (uFxMode >= 1.5 && uFxMode < 2.5) {
                 // Bio-Pulse
                 float pulse = 0.5 + 0.5 * sin(uFxTime * 4.2 + vFxWorldPos.y * 2.5);
                 totalEmissiveRadiance += uFxColor * (pulse * 0.55 + fresnel * 0.6) * max(0.25, uFxGlow);
               } else if (uFxMode >= 2.5 && uFxMode < 3.5) {
                 // Thermal Core
                 float heat = 0.5 + 0.5 * sin(uFxTime * 6.0 - vFxWorldPos.y * 3.0);
                 totalEmissiveRadiance += mix(vec3(1.0, 0.35, 0.05), uFxColor, 0.4) * (0.45 + heat * 0.55) * max(0.3, uFxGlow);
               } else if (uFxMode >= 3.5) {
                 // Stealth Cloak Rim Shimmer
                 float scan = 0.5 + 0.5 * sin(vFxWorldPos.y * 14.0 - uFxTime * 7.5);
                 totalEmissiveRadiance += uFxColor * (fresnel * 1.15 + scan * 0.25) * max(0.3, uFxGlow);
               }`,
            );
        };
        mat.needsUpdate = true;
      } else {
        const u = mat.userData.__entityFxUniforms as {
          uFxMode: { value: number };
          uFxSnow: { value: number };
          uFxGlow: { value: number };
          uFxColor: { value: THREE.Color };
        };
        u.uFxMode.value = modeInt;
        u.uFxSnow.value = fx.snowAmount;
        u.uFxGlow.value = fx.emissiveIntensity;
        u.uFxColor.value.copy(accentCol);
      }
    }
  });
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  size: number;
  color: THREE.Color;
}

export interface EmitterSource {
  id: string;
  x: number;
  y: number;
  z: number;
  preset: ParticlePresetId;
  rate: number;
  size: number;
  colorHex: string;
  scale: number;
}

const _m4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();
const _quat = new THREE.Quaternion();

/**
 * Pooled InstancedMesh particle & real-fire flame manager supporting per-entity FX emitters
 * AND runtime Fireable collision/destruction torch blazes with zero per-frame allocations.
 */
export class EntityFxParticlePool {
  public readonly group = new THREE.Group();
  private readonly capacity: number;
  private readonly mesh: THREE.InstancedMesh;
  private readonly geo: THREE.OctahedronGeometry;
  private readonly mat: THREE.MeshBasicMaterial;
  private readonly slots: ParticleSlot[] = [];
  private cursor = 0;
  private spawnAccum = 0;

  constructor(isSoftwareGl: boolean) {
    this.group.name = 'entity-fx-particles';
    this.capacity = isSoftwareGl ? 140 : 360;
    this.geo = new THREE.OctahedronGeometry(0.16, 0);
    this.mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, this.capacity);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < this.capacity; i++) {
      const slot: ParticleSlot = {
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 1,
        size: 1,
        color: new THREE.Color(0xffffff),
      };
      this.slots.push(slot);
      _m4.makeScale(0, 0, 0);
      this.mesh.setMatrixAt(i, _m4);
      this.mesh.setColorAt(i, slot.color);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.group.add(this.mesh);
  }

  public spawnSingle(
    x: number,
    y: number,
    z: number,
    preset: ParticlePresetId,
    colorHex: string,
    size = 1.0,
    spread = 0.8,
  ): void {
    const slot = this.slots[this.cursor % this.capacity];
    this.cursor += 1;
    slot.active = true;
    slot.age = 0;
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.random() * spread;
    slot.x = x + Math.cos(ang) * rad;
    slot.y = y + 0.35 + Math.random() * 0.45;
    slot.z = z + Math.sin(ang) * rad;
    slot.color.set(colorHex || '#f97316');
    slot.size = size * (0.75 + Math.random() * 0.65);

    switch (preset) {
      case 'real-fire':
        slot.vx = (Math.random() - 0.5) * 0.7;
        slot.vy = 2.0 + Math.random() * 2.2;
        slot.vz = (Math.random() - 0.5) * 0.7;
        slot.maxAge = 0.65 + Math.random() * 0.45;
        break;
      case 'cryo-mist':
        slot.vx = Math.cos(ang) * 0.9;
        slot.vy = 0.55 + Math.random() * 0.85;
        slot.vz = Math.sin(ang) * 0.9;
        slot.maxAge = 1.1 + Math.random() * 0.6;
        break;
      case 'diesel-smoke':
        slot.vx = (Math.random() - 0.5) * 0.5 + 0.35;
        slot.vy = 1.6 + Math.random() * 1.1;
        slot.vz = (Math.random() - 0.5) * 0.5;
        slot.maxAge = 1.2 + Math.random() * 0.6;
        break;
      case 'electric-arc':
        slot.vx = (Math.random() - 0.5) * 2.4;
        slot.vy = 1.2 + Math.random() * 1.9;
        slot.vz = (Math.random() - 0.5) * 2.4;
        slot.maxAge = 0.32 + Math.random() * 0.25;
        break;
      case 'healing-aura':
        slot.vx = Math.cos(ang) * 0.45;
        slot.vy = 1.3 + Math.random() * 0.9;
        slot.vz = Math.sin(ang) * 0.45;
        slot.maxAge = 1.0 + Math.random() * 0.45;
        break;
      default:
        slot.vx = (Math.random() - 0.5) * 0.8;
        slot.vy = 0.8 + Math.random() * 1.0;
        slot.vz = (Math.random() - 0.5) * 0.8;
        slot.maxAge = 1.1 + Math.random() * 0.5;
        break;
    }
  }

  public update(dt: number, elapsed: number, emitters: ReadonlyArray<EmitterSource>): void {
    SHARED_TIME_UNIFORM.value = elapsed;

    this.spawnAccum += dt;
    const step = 0.06;
    if (this.spawnAccum >= step && emitters.length > 0) {
      this.spawnAccum = 0;
      for (const em of emitters) {
        if (em.preset === 'none') continue;
        const chance = Math.min(1.0, em.rate * 0.55);
        if (Math.random() <= chance) {
          this.spawnSingle(
            em.x,
            em.y,
            em.z,
            em.preset,
            em.colorHex,
            em.size,
            0.75 * em.scale,
          );
        }
      }
    }

    for (let i = 0; i < this.capacity; i++) {
      const s = this.slots[i];
      if (!s.active) {
        _m4.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, _m4);
        continue;
      }
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        _m4.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, _m4);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      const life = 1 - s.age / s.maxAge;
      const sc = s.size * Math.sin(life * Math.PI);
      _pos.set(s.x, s.y, s.z);
      _scl.set(sc, sc, sc);
      _m4.compose(_pos, _quat, _scl);
      this.mesh.setMatrixAt(i, _m4);
      this.mesh.setColorAt(i, s.color);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
