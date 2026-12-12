import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  buildProxyChunkUrl,
  formatAssetDownloadError,
  getCharacterSpec,
  JBIP_TO_CC_BONE_MAP,
  PROXY_CHUNK_BYTES,
  R2_ASSET_MANIFEST,
  type AnimPackId,
  type AssetProgressItem,
  type CharacterId,
  type R2AssetManifestItem,
  createInitialAssetProgressItems,
} from './r2Characters';
import type { MistUniforms } from './toonMaterials';

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _quatA = new THREE.Quaternion();
const _quatB = new THREE.Quaternion();

export interface PreparedAnimationPack {
  id: AnimPackId;
  sourceRoot: THREE.Object3D;
  sourceSkeleton: THREE.Skeleton;
  sourceHipRestY: number;
  restLocalTransforms: Map<THREE.Object3D, { pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 }>;
  restWorldQuats: Map<string, THREE.Quaternion>;
  clipsByName: Map<string, THREE.AnimationClip>;
}

export interface PreparedCharacterRig {
  id: CharacterId;
  pivot: THREE.Group;
  modelRoot: THREE.Group;
  targetMesh: THREE.SkinnedMesh | null;
  mixer: THREE.AnimationMixer;
  hipsBone: THREE.Bone | null;
  hipsRestLocalY: number;
  hipsParentScaleY: number;
  footBones: THREE.Bone[];
  restMinFootY: number;
  targetRestWorldQuats: Map<string, THREE.Quaternion>;
  localOffsetCache: Map<AnimPackId, Record<string, THREE.Matrix4>>;
  retargetedClips: Map<string, THREE.AnimationClip>;
  builtInClips: Map<string, THREE.AnimationClip>;
}

/**
 * Patches an existing GLB character material (MeshStandardMaterial, MeshPhysicalMaterial, or
 * KHR_materials_unlit MeshBasicMaterial) to preserve all embedded PBR textures while blending into
 * the Survival Horror exploration mist and night lighting.
 */
export function applyMistToCharacterMaterials(
  root: THREE.Object3D,
  mistUniforms: MistUniforms,
  isSoftwareGl: boolean,
): void {
  const patchedMaterials = new Set<THREE.Material>();

  root.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      obj.frustumCulled = false;
    }

    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = !isSoftwareGl;

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || patchedMaterials.has(mat)) continue;
      patchedMaterials.add(mat);

      const isUnlitBasic = (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial === true;
      if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        (mat as THREE.MeshStandardMaterial).envMapIntensity = 0.85;
      }

      if (mat.userData.frostholdMistPatched) continue;
      mat.userData.frostholdMistPatched = true;

      const prevCacheKey = mat.customProgramCacheKey?.bind(mat);
      mat.customProgramCacheKey = () =>
        `${prevCacheKey ? prevCacheKey() : ''}-frosthold-char-mist-${isUnlitBasic ? 'u' : 'p'}`;

      const prevOnBeforeCompile = mat.onBeforeCompile;
      mat.onBeforeCompile = (shader, renderer) => {
        if (prevOnBeforeCompile) {
          prevOnBeforeCompile(shader, renderer);
        }

        shader.uniforms.uDiscoveryMap = mistUniforms.uDiscoveryMap;
        shader.uniforms.uMouseWorld = mistUniforms.uMouseWorld;
        shader.uniforms.uBaseWorld = mistUniforms.uBaseWorld;
        shader.uniforms.uHeadlightA = mistUniforms.uHeadlightA;
        shader.uniforms.uHeadlightB = mistUniforms.uHeadlightB;
        shader.uniforms.uVisionRadius = mistUniforms.uVisionRadius;
        shader.uniforms.uWorldHalfExtent = mistUniforms.uWorldHalfExtent;
        shader.uniforms.uMistEnabled = mistUniforms.uMistEnabled;
        shader.uniforms.uNightFactor = mistUniforms.uNightFactor;
        shader.uniforms.uMistColor = mistUniforms.uMistColor;

        shader.vertexShader =
          `
          varying vec3 vWorldPosChar;
          ` + shader.vertexShader;

        shader.vertexShader = shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          `
          #include <worldpos_vertex>
          vec4 wpChar = modelMatrix * vec4(transformed, 1.0);
          vWorldPosChar = wpChar.xyz;
          `,
        );

        shader.fragmentShader =
          `
          uniform sampler2D uDiscoveryMap;
          uniform vec2 uMouseWorld;
          uniform vec2 uBaseWorld;
          uniform vec2 uHeadlightA;
          uniform vec2 uHeadlightB;
          uniform float uVisionRadius;
          uniform float uWorldHalfExtent;
          uniform float uMistEnabled;
          uniform float uNightFactor;
          uniform vec3 uMistColor;
          varying vec3 vWorldPosChar;
          ` + shader.fragmentShader;

        const nightDimSnippet = isUnlitBasic
          ? `
            float baseClearN = 1.0 - smoothstep(7.5, 17.5, distance(vWorldPosChar.xz, uBaseWorld));
            float vehClearAN = 1.0 - smoothstep(7.5, 15.0, distance(vWorldPosChar.xz, uHeadlightA));
            float vehClearBN = 1.0 - smoothstep(7.5, 15.0, distance(vWorldPosChar.xz, uHeadlightB));
            float torchAreaLit = max(baseClearN, max(vehClearAN, vehClearBN));
            float nightAmbient = mix(1.0, mix(0.42, 0.92, torchAreaLit), uNightFactor);
            gl_FragColor.rgb *= nightAmbient;
          `
          : '';

        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <dithering_fragment>',
          `
          ${nightDimSnippet}
          if (uMistEnabled > 0.5) {
            vec2 dUv = (vWorldPosChar.xz + uWorldHalfExtent) / (uWorldHalfExtent * 2.0);
            float explored = texture2D(uDiscoveryMap, clamp(dUv, 0.0, 1.0)).r;
            float mouseDist = distance(vWorldPosChar.xz, uMouseWorld);
            float activeVision = 1.0 - smoothstep(uVisionRadius * 0.42, uVisionRadius, mouseDist);
            float baseDist = distance(vWorldPosChar.xz, uBaseWorld);
            float baseClear = 1.0 - smoothstep(7.5, 16.5, baseDist);
            float vehClearA = 1.0 - smoothstep(7.5, 15.0, distance(vWorldPosChar.xz, uHeadlightA));
            float vehClearB = 1.0 - smoothstep(7.5, 15.0, distance(vWorldPosChar.xz, uHeadlightB));
            float visibility = max(max(explored, activeVision), max(baseClear, max(vehClearA, vehClearB)));
            vec3 shroudedTint = uMistColor * mix(0.66, 0.42, uNightFactor);
            gl_FragColor.rgb = mix(shroudedTint, gl_FragColor.rgb, smoothstep(0.12, 0.86, visibility));
          }
          #include <dithering_fragment>
          `,
        );
      };

      mat.needsUpdate = true;
    }
  });
}

export function prepareAnimationPack(id: AnimPackId, gltf: GLTF): PreparedAnimationPack {
  const sourceRoot = gltf.scene;
  sourceRoot.updateMatrixWorld(true);

  const ccBones: THREE.Bone[] = [];
  const restLocalTransforms = new Map<
    THREE.Object3D,
    { pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 }
  >();
  const restWorldQuats = new Map<string, THREE.Quaternion>();

  sourceRoot.traverse((obj) => {
    restLocalTransforms.set(obj, {
      pos: obj.position.clone(),
      quat: obj.quaternion.clone(),
      scale: obj.scale.clone(),
    });
    if (obj.name.startsWith('CC_Base_')) {
      ccBones.push(obj as THREE.Bone);
      obj.getWorldQuaternion(_quatA);
      restWorldQuats.set(obj.name, _quatA.clone());
    }
  });

  const ccHip = sourceRoot.getObjectByName('CC_Base_Hip');
  let sourceHipRestY = 110.56625;
  if (ccHip) {
    ccHip.getWorldPosition(_vecA);
    if (_vecA.y > 1) {
      sourceHipRestY = _vecA.y;
    }
  }

  const sourceSkeleton = new THREE.Skeleton(ccBones);
  (sourceRoot as unknown as { skeleton: THREE.Skeleton }).skeleton = sourceSkeleton;

  const clipsByName = new Map<string, THREE.AnimationClip>();
  for (const clip of gltf.animations) {
    if (clip.name) {
      clipsByName.set(clip.name, clip);
    }
  }

  return {
    id,
    sourceRoot,
    sourceSkeleton,
    sourceHipRestY,
    restLocalTransforms,
    restWorldQuats,
    clipsByName,
  };
}

function restorePackRestPose(pack: PreparedAnimationPack): void {
  for (const [obj, tr] of pack.restLocalTransforms.entries()) {
    obj.position.copy(tr.pos);
    obj.quaternion.copy(tr.quat);
    obj.scale.copy(tr.scale);
  }
  pack.sourceRoot.updateMatrixWorld(true);
}

export function prepareCharacterRig(
  id: CharacterId,
  gltf: GLTF,
  mistUniforms: MistUniforms,
  isSoftwareGl: boolean,
): PreparedCharacterRig {
  const modelRoot = gltf.scene as THREE.Group;
  applyMistToCharacterMaterials(modelRoot, mistUniforms, isSoftwareGl);

  let primarySkinned: THREE.SkinnedMesh | null = null;
  let maxBoneCount = -1;
  modelRoot.traverse((obj) => {
    const sm = obj as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh && sm.skeleton) {
      if (sm.skeleton.bones.length > maxBoneCount) {
        maxBoneCount = sm.skeleton.bones.length;
        primarySkinned = sm;
      }
    }
  });

  // Measure target rest pose BEFORE scaling wrapper pivot
  modelRoot.updateMatrixWorld(true);
  const targetRestWorldQuats = new Map<string, THREE.Quaternion>();
  let hipsBone: THREE.Bone | null = null;
  let hipsRestLocalY = 0.92;
  let hipsParentScaleY = 1.0;
  const footBones: THREE.Bone[] = [];
  let restMinFootY = Infinity;

  if (primarySkinned) {
    const skel = (primarySkinned as THREE.SkinnedMesh).skeleton;
    skel.pose();
    modelRoot.updateMatrixWorld(true);

    for (const bone of skel.bones) {
      bone.getWorldQuaternion(_quatB);
      targetRestWorldQuats.set(bone.name, _quatB.clone());
      if (bone.name === 'J_Bip_C_Hips') {
        hipsBone = bone;
        hipsRestLocalY = Math.max(0.2, bone.position.y);
        if (bone.parent) {
          bone.parent.getWorldScale(_vecB);
          hipsParentScaleY = Math.max(0.1, _vecB.y);
        }
      }
      if (
        bone.name === 'J_Bip_L_ToeBase' ||
        bone.name === 'J_Bip_R_ToeBase' ||
        bone.name === 'J_Bip_L_Foot' ||
        bone.name === 'J_Bip_R_Foot'
      ) {
        footBones.push(bone);
        bone.getWorldPosition(_vecA);
        if (_vecA.y < restMinFootY) {
          restMinFootY = _vecA.y;
        }
      }
    }
  }
  if (!Number.isFinite(restMinFootY)) {
    restMinFootY = 0.04;
  }

  // Normalize character world height (~1.82m tall for good strategic readability alongside vehicles)
  const box = new THREE.Box3().setFromObject(modelRoot);
  const size = box.getSize(new THREE.Vector3());
  const rawHeight = size.y > 0.25 && Number.isFinite(size.y) ? size.y : 1.65;
  const targetHeight = id === 'andree' ? 1.88 : 1.76;
  const normScale = targetHeight / rawHeight;

  const pivot = new THREE.Group();
  modelRoot.scale.setScalar(normScale);
  modelRoot.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(modelRoot);
  if (Number.isFinite(scaledBox.min.y)) {
    modelRoot.position.y -= scaledBox.min.y;
  }
  pivot.add(modelRoot);

  const mixer = new THREE.AnimationMixer(modelRoot);
  const builtInClips = new Map<string, THREE.AnimationClip>();
  for (const clip of gltf.animations) {
    if (clip.name) {
      builtInClips.set(clip.name, clip);
    }
  }

  return {
    id,
    pivot,
    modelRoot,
    targetMesh: primarySkinned,
    mixer,
    hipsBone,
    hipsRestLocalY,
    hipsParentScaleY,
    footBones,
    restMinFootY,
    targetRestWorldQuats,
    localOffsetCache: new Map(),
    retargetedClips: new Map(),
    builtInClips,
  };
}

function getLocalOffsetsForPack(
  rig: PreparedCharacterRig,
  pack: PreparedAnimationPack,
): Record<string, THREE.Matrix4> {
  const cached = rig.localOffsetCache.get(pack.id);
  if (cached) return cached;

  const offsets: Record<string, THREE.Matrix4> = {};
  for (const [targetName, sourceName] of Object.entries(JBIP_TO_CC_BONE_MAP)) {
    const qTarget = rig.targetRestWorldQuats.get(targetName);
    const qSource = pack.restWorldQuats.get(sourceName);
    if (!qTarget || !qSource) continue;

    // globalMatrix = R_source(t) * localOffset -> at rest: R_source(0) * inv(R_source(0)) * R_target(0) = R_target(0)
    const relQuat = qSource.clone().invert().multiply(qTarget);
    offsets[targetName] = new THREE.Matrix4().makeRotationFromQuaternion(relQuat);
  }

  rig.localOffsetCache.set(pack.id, offsets);
  return offsets;
}

/**
 * Lazily retargets a named CC_Base clip onto a J_Bip character skeleton, caching the result.
 * Enforces strict gender safety: Andree NEVER retargets any Female_Animations clip.
 */
export function retargetClipForCharacter(
  rig: PreparedCharacterRig,
  pack: PreparedAnimationPack,
  clipName: string,
): THREE.AnimationClip | null {
  const spec = getCharacterSpec(rig.id);
  if (spec.gender === 'male' && pack.id === 'female') {
    return null;
  }

  const cacheKey = `${pack.id}:${clipName}`;
  const existing = rig.retargetedClips.get(cacheKey);
  if (existing) return existing;

  const sourceClip = pack.clipsByName.get(clipName);
  if (!sourceClip || !rig.targetMesh) return null;

  // Ensure source skeleton starts from clean rest pose before retargeting
  restorePackRestPose(pack);

  // Temporarily detach modelRoot scale so SkeletonUtils retarget operates in clean unscaled rig coordinates
  const prevScale = rig.modelRoot.scale.clone();
  const prevPos = rig.modelRoot.position.clone();
  const prevParent = rig.modelRoot.parent;
  if (prevParent) {
    prevParent.remove(rig.modelRoot);
  }
  rig.modelRoot.scale.setScalar(1);
  rig.modelRoot.position.set(0, 0, 0);
  rig.modelRoot.updateMatrixWorld(true);

  const localOffsets = getLocalOffsetsForPack(rig, pack);
  const scaleFactor =
    (rig.hipsRestLocalY * rig.hipsParentScaleY) / Math.max(1, pack.sourceHipRestY);

  let retargeted: THREE.AnimationClip | null = null;
  try {
    retargeted = SkeletonUtils.retargetClip(
      rig.targetMesh as unknown as THREE.Object3D,
      pack.sourceRoot,
      sourceClip,
      {
        hip: 'CC_Base_Hip',
        hipInfluence: new THREE.Vector3(0, 1, 0),
        scale: scaleFactor,
        names: JBIP_TO_CC_BONE_MAP as Record<string, string>,
        localOffsets,
        preserveBoneMatrix: true,
        preserveBonePositions: true,
        fps: 24,
      } as unknown as Record<string, unknown>,
    );
    for (const track of retargeted.tracks) {
      track.name = track.name.replace(/^\.bones\[([^\]]+)\]\./, '$1.');
    }

    // Ground the retargeted clip against actual rest foot elevation so packs with baked
    // root height offsets (e.g. Crouch_Animations CC_Base_Hip ~570cm) stay firmly planted on snow.
    const hipPosTrack = retargeted.tracks.find(
      (t) => t.name === 'J_Bip_C_Hips.position',
    ) as THREE.VectorKeyframeTrack | undefined;

    if (hipPosTrack && rig.footBones.length > 0) {
      const sampleMixer = new THREE.AnimationMixer(rig.modelRoot);
      const sampleAction = sampleMixer.clipAction(retargeted);
      sampleAction.play();

      const samples = 6;
      const dur = Math.max(0.05, retargeted.duration);
      let animMinFootY = Infinity;
      for (let s = 0; s < samples; s++) {
        sampleMixer.setTime((s / (samples - 1)) * dur);
        rig.modelRoot.updateMatrixWorld(true);
        for (const fb of rig.footBones) {
          fb.getWorldPosition(_vecA);
          if (_vecA.y < animMinFootY) {
            animMinFootY = _vecA.y;
          }
        }
      }
      sampleMixer.stopAllAction();
      sampleMixer.uncacheClip(retargeted);

      if (Number.isFinite(animMinFootY)) {
        const deltaLocalY = (animMinFootY - rig.restMinFootY) / Math.max(0.1, rig.hipsParentScaleY);
        const vals = hipPosTrack.values;
        for (let i = 1; i < vals.length; i += 3) {
          vals[i] -= deltaLocalY;
        }
      }
    }

    retargeted.name = cacheKey;
    rig.retargetedClips.set(cacheKey, retargeted);
  } finally {
    // Restore character visual hierarchy & source pack rest pose cleanly
    rig.targetMesh.skeleton.pose();
    rig.modelRoot.scale.copy(prevScale);
    rig.modelRoot.position.copy(prevPos);
    if (prevParent) {
      prevParent.add(rig.modelRoot);
    }
    rig.modelRoot.updateMatrixWorld(true);
    restorePackRestPose(pack);
  }

  return retargeted;
}

export interface StreamCallbacks {
  onProgress: (items: AssetProgressItem[]) => void;
  onCharacterLoaded: (charId: CharacterId, gltf: GLTF) => void;
  onAnimationPackLoaded: (packId: AnimPackId, gltf: GLTF) => void;
}

/**
 * Streams all 10 Cloudflare R2 GLB files over CORS with bounded concurrency (2 active streams),
 * exact byte-level progress updates, arrayBuffer GC release after parse, and per-file retry.
 */
export class R2AssetStreamer {
  private readonly items: AssetProgressItem[];
  private readonly callbacks: StreamCallbacks;
  private readonly gltfLoader = new GLTFLoader();
  private readonly controllers = new Map<string, AbortController>();
  private readonly loadedIds = new Set<string>();
  private readonly activeIds = new Set<string>();
  private readonly maxConcurrent = 2;
  private disposed = false;
  private lastEmitTime = 0;

  constructor(callbacks: StreamCallbacks) {
    this.items = createInitialAssetProgressItems();
    this.callbacks = callbacks;
  }

  public start(): void {
    this.emitSnapshot(true);
    this.pumpQueue();
  }

  public getSnapshot(): AssetProgressItem[] {
    return this.items.map((item) => ({ ...item }));
  }

  public retryAsset(id: string): void {
    if (this.disposed) return;
    const item = this.items.find((i) => i.id === id);
    if (!item || item.status === 'downloading' || item.status === 'parsing' || item.status === 'ready') {
      return;
    }
    item.status = 'queued';
    item.loadedBytes = 0;
    item.progress = 0;
    item.error = null;
    this.emitSnapshot(true);
    this.pumpQueue();
  }

  public retryAllFailed(): void {
    for (const item of this.items) {
      if (item.status === 'error') {
        item.status = 'queued';
        item.loadedBytes = 0;
        item.progress = 0;
        item.error = null;
      }
    }
    this.emitSnapshot(true);
    this.pumpQueue();
  }

  public dispose(): void {
    this.disposed = true;
    for (const ctrl of this.controllers.values()) {
      ctrl.abort();
    }
    this.controllers.clear();
    this.activeIds.clear();
  }

  private emitSnapshot(force = false): void {
    if (this.disposed) return;
    const now = performance.now();
    if (!force && now - this.lastEmitTime < 110) return;
    this.lastEmitTime = now;
    this.callbacks.onProgress(this.getSnapshot());
  }

  private pumpQueue(): void {
    if (this.disposed) return;
    while (this.activeIds.size < this.maxConcurrent) {
      const nextItem = this.items.find(
        (item) => item.status === 'queued' && !this.activeIds.has(item.id) && !this.loadedIds.has(item.id),
      );
      if (!nextItem) break;
      const manifest = R2_ASSET_MANIFEST.find((m) => m.id === nextItem.id);
      if (!manifest) break;
      void this.loadSingle(nextItem, manifest);
    }
  }

  private async fetchArrayBufferWithProgress(
    url: string,
    mode: RequestMode,
    item: AssetProgressItem,
    fallbackExpectedBytes: number,
    signal: AbortSignal,
  ): Promise<ArrayBuffer | null> {
    const response = await fetch(url, { mode, signal });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} (${response.statusText || 'Fetch error'})`);
    }

    const contentLenHeader = response.headers.get('content-length');
    const headerTotal = contentLenHeader ? Number(contentLenHeader) : 0;
    const expectedTotal =
      Number.isFinite(headerTotal) && headerTotal > 0 ? headerTotal : fallbackExpectedBytes;
    item.totalBytes = expectedTotal;

    if (response.body) {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;

      while (true) {
        if (this.disposed || signal.aborted) {
          await reader.cancel();
          return null;
        }
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          chunks.push(value);
          received += value.byteLength;
          item.loadedBytes = received;
          item.totalBytes = Math.max(expectedTotal, received);
          item.progress = Math.min(0.99, received / Math.max(1, item.totalBytes));
          this.emitSnapshot(false);
        }
      }

      const combined = new Uint8Array(received);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return combined.buffer;
    }

    const buf = await response.arrayBuffer();
    item.loadedBytes = buf.byteLength;
    item.totalBytes = Math.max(expectedTotal, buf.byteLength);
    return buf;
  }

  private async fetchArrayBufferViaChunkedProxy(
    proxyUrl: string,
    item: AssetProgressItem,
    fallbackExpectedBytes: number,
    signal: AbortSignal,
  ): Promise<ArrayBuffer | null> {
    let offset = 0;
    let totalLength = 0;
    let assembled: Uint8Array<ArrayBuffer> | null = null;
    const dynamicChunks: Uint8Array<ArrayBuffer>[] = [];

    while (totalLength === 0 || offset < totalLength) {
      if (this.disposed || signal.aborted) {
        return null;
      }

      const rangeEnd =
        totalLength > 0
          ? Math.min(totalLength - 1, offset + PROXY_CHUNK_BYTES - 1)
          : offset + PROXY_CHUNK_BYTES - 1;

      const chunkUrl = buildProxyChunkUrl(proxyUrl, offset, rangeEnd);
      const response = await this.fetchChunkWithTransientRetry(chunkUrl, signal);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} (${response.statusText || 'Proxy error'})`);
      }

      if (totalLength === 0) {
        const totalHeader = Number(response.headers.get('x-total-length'));
        const contentLenHeader = Number(response.headers.get('content-length'));
        if (Number.isFinite(totalHeader) && totalHeader > 0) {
          totalLength = totalHeader;
          item.totalBytes = totalLength;
          assembled = new Uint8Array(totalLength);
        } else if (Number.isFinite(contentLenHeader) && contentLenHeader > 0 && contentLenHeader < PROXY_CHUNK_BYTES) {
          totalLength = contentLenHeader;
          item.totalBytes = totalLength;
          assembled = new Uint8Array(totalLength);
        } else {
          item.totalBytes = fallbackExpectedBytes;
        }
      }

      if (response.body) {
        const reader = response.body.getReader();
        while (true) {
          if (this.disposed || signal.aborted) {
            await reader.cancel();
            return null;
          }
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;

          if (assembled && offset + value.byteLength <= assembled.byteLength) {
            assembled.set(value, offset);
          } else {
            if (assembled) {
              if (offset > 0) dynamicChunks.push(assembled.slice(0, offset));
              assembled = null;
            }
            dynamicChunks.push(value);
          }

          offset += value.byteLength;
          item.loadedBytes = offset;
          if (totalLength > 0) {
            item.totalBytes = Math.max(totalLength, offset);
          } else {
            item.totalBytes = Math.max(fallbackExpectedBytes, offset);
          }
          item.progress = Math.min(0.99, offset / Math.max(1, item.totalBytes));
          this.emitSnapshot(false);
        }
      } else {
        const buf = new Uint8Array(await response.arrayBuffer());
        if (assembled && offset + buf.byteLength <= assembled.byteLength) {
          assembled.set(buf, offset);
        } else {
          if (assembled) {
            if (offset > 0) dynamicChunks.push(assembled.slice(0, offset));
            assembled = null;
          }
          dynamicChunks.push(buf);
        }
        offset += buf.byteLength;
        item.loadedBytes = offset;
        item.totalBytes = Math.max(totalLength || fallbackExpectedBytes, offset);
        item.progress = Math.min(0.99, offset / Math.max(1, item.totalBytes));
        this.emitSnapshot(false);
      }

      // Guard if X-Total-Length wasn't present and we received less than a full chunk
      if (totalLength === 0 && offset <= rangeEnd) {
        totalLength = offset;
        break;
      }
      // Guard against zero-progress upstream loop
      if (offset <= rangeEnd && totalLength > offset) {
        throw new Error('HTTP 502 (Incomplete proxy chunk)');
      }
    }

    if (assembled && dynamicChunks.length === 0 && offset === assembled.byteLength) {
      return assembled.buffer;
    }

    const finalBuf = new Uint8Array(offset);
    let writeOffset = 0;
    for (const part of dynamicChunks) {
      finalBuf.set(part, writeOffset);
      writeOffset += part.byteLength;
    }
    return finalBuf.buffer;
  }

  private async fetchChunkWithTransientRetry(url: string, signal: AbortSignal): Promise<Response> {
    try {
      const first = await fetch(url, { mode: 'same-origin', signal });
      if (first.status !== 502 && first.status !== 503 && first.status !== 504) {
        return first;
      }
      // Single brief retry on transient gateway hiccup
      await new Promise((resolve) => setTimeout(resolve, 180));
      if (this.disposed || signal.aborted) return first;
      return await fetch(url, { mode: 'same-origin', signal });
    } catch (err) {
      if (this.disposed || signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 180));
      if (this.disposed || signal.aborted) throw err;
      return await fetch(url, { mode: 'same-origin', signal });
    }
  }

  private async loadSingle(item: AssetProgressItem, manifest: R2AssetManifestItem): Promise<void> {
    this.activeIds.add(item.id);
    const controller = new AbortController();
    this.controllers.set(item.id, controller);

    item.status = 'downloading';
    item.error = null;
    this.emitSnapshot(true);

    try {
      let arrayBuffer: ArrayBuffer | null = null;
      let directErr: unknown = null;

      try {
        arrayBuffer = await this.fetchArrayBufferWithProgress(
          manifest.url,
          'cors',
          item,
          manifest.expectedBytes,
          controller.signal,
        );
      } catch (err) {
        if (this.disposed || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        directErr = err;
        // Reset stream counters before transparent same-origin chunked proxy fallback
        item.loadedBytes = 0;
        item.progress = 0;
        this.emitSnapshot(true);

        try {
          arrayBuffer = await this.fetchArrayBufferViaChunkedProxy(
            manifest.proxyUrl,
            item,
            manifest.expectedBytes,
            controller.signal,
          );
        } catch (proxyErr) {
          if (this.disposed || (proxyErr instanceof DOMException && proxyErr.name === 'AbortError')) {
            return;
          }
          throw new Error(formatAssetDownloadError(directErr, proxyErr));
        }
      }

      if (this.disposed || !arrayBuffer) return;

      item.status = 'parsing';
      item.loadedBytes = item.totalBytes;
      item.progress = 0.99;
      this.emitSnapshot(true);

      const gltf = await new Promise<GLTF>((resolve, reject) => {
        this.gltfLoader.parse(arrayBuffer, '', resolve, reject);
      });

      if (this.disposed) return;

      item.status = 'ready';
      item.progress = 1;
      item.error = null;
      this.loadedIds.add(item.id);

      if (manifest.kind === 'character' && manifest.characterId) {
        this.callbacks.onCharacterLoaded(manifest.characterId, gltf);
      } else if (manifest.kind === 'animation' && manifest.animPackId) {
        this.callbacks.onAnimationPackLoaded(manifest.animPackId, gltf);
      }
      this.emitSnapshot(true);
    } catch (err) {
      if (this.disposed || (err instanceof DOMException && err.name === 'AbortError')) {
        return;
      }
      item.status = 'error';
      item.error = err instanceof Error ? err.message : 'Download failed';
      this.emitSnapshot(true);
    } finally {
      this.controllers.delete(item.id);
      this.activeIds.delete(item.id);
      this.pumpQueue();
    }
  }
}
