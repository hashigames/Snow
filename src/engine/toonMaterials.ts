import * as THREE from 'three';
import { getTerrainHeight, WATER_LEVEL } from './simulation';

export interface MistUniforms {
  uDiscoveryMap: { value: THREE.DataTexture };
  uMouseWorld: { value: THREE.Vector2 };
  uBaseWorld: { value: THREE.Vector2 };
  uHeadlightA: { value: THREE.Vector2 };
  uHeadlightB: { value: THREE.Vector2 };
  uShipA: { value: THREE.Vector2 };
  uShipB: { value: THREE.Vector2 };
  uVisionRadius: { value: number };
  uWorldHalfExtent: { value: number };
  uMistEnabled: { value: number };
  uNightFactor: { value: number };
  uTime: { value: number };
  uMistColor: { value: THREE.Color };
}

export function createAnimeGradientMap(): THREE.DataTexture {
  // 4 crisp anime cel-shading steps: deep shadow, mid shadow, lit, bright highlight
  const steps = new Uint8Array([82, 142, 206, 255]);
  const tex = new THREE.DataTexture(steps, 4, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function createMistUniforms(discoveryTex: THREE.DataTexture): MistUniforms {
  return {
    uDiscoveryMap: { value: discoveryTex },
    uMouseWorld: { value: new THREE.Vector2(8, 0) },
    uBaseWorld: { value: new THREE.Vector2(17.5, -3.5) },
    uHeadlightA: { value: new THREE.Vector2(-23.5, -4.5) },
    uHeadlightB: { value: new THREE.Vector2(-24.0, 12.0) },
    uShipA: { value: new THREE.Vector2(1.5, 31.0) },
    uShipB: { value: new THREE.Vector2(-5.5, 45.2) },
    uVisionRadius: { value: 18.0 },
    uWorldHalfExtent: { value: 80.0 },
    uMistEnabled: { value: 1.0 },
    uNightFactor: { value: 0.0 },
    uTime: { value: 0 },
    uMistColor: { value: new THREE.Color(0x9fb0c2) },
  };
}

export interface AnimeToonOptions {
  rimColor?: number;
  rimStrength?: number;
  inkStrength?: number;
  wetSpecularBoost?: boolean;
}

export function createAnimeToonMaterial(
  params: THREE.MeshToonMaterialParameters,
  mistUniforms: MistUniforms,
  options: AnimeToonOptions = {},
): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial(params);
  const rimCol = new THREE.Color(options.rimColor ?? 0xd8ecff);
  const rimStrength = options.rimStrength ?? 0.34;
  const inkStrength = options.inkStrength ?? 0.38;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDiscoveryMap = mistUniforms.uDiscoveryMap;
    shader.uniforms.uMouseWorld = mistUniforms.uMouseWorld;
    shader.uniforms.uBaseWorld = mistUniforms.uBaseWorld;
    shader.uniforms.uHeadlightA = mistUniforms.uHeadlightA;
    shader.uniforms.uHeadlightB = mistUniforms.uHeadlightB;
    shader.uniforms.uShipA = mistUniforms.uShipA;
    shader.uniforms.uShipB = mistUniforms.uShipB;
    shader.uniforms.uVisionRadius = mistUniforms.uVisionRadius;
    shader.uniforms.uWorldHalfExtent = mistUniforms.uWorldHalfExtent;
    shader.uniforms.uMistEnabled = mistUniforms.uMistEnabled;
    shader.uniforms.uNightFactor = mistUniforms.uNightFactor;
    shader.uniforms.uMistColor = mistUniforms.uMistColor;
    shader.uniforms.uRimColor = { value: rimCol };
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.uniforms.uInkStrength = { value: inkStrength };

    shader.vertexShader =
      `
      varying vec3 vWorldPosAnime;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `
      #include <worldpos_vertex>
      vec4 wpAnime = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wpAnime = instanceMatrix * wpAnime;
      #endif
      wpAnime = modelMatrix * wpAnime;
      vWorldPosAnime = wpAnime.xyz;
      `,
    );

    shader.fragmentShader =
      `
      uniform sampler2D uDiscoveryMap;
      uniform vec2 uMouseWorld;
      uniform vec2 uBaseWorld;
      uniform vec2 uHeadlightA;
      uniform vec2 uHeadlightB;
      uniform vec2 uShipA;
      uniform vec2 uShipB;
      uniform float uVisionRadius;
      uniform float uWorldHalfExtent;
      uniform float uMistEnabled;
      uniform float uNightFactor;
      uniform vec3 uMistColor;
      uniform vec3 uRimColor;
      uniform float uRimStrength;
      uniform float uInkStrength;
      varying vec3 vWorldPosAnime;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      // 1. Anime Fresnel Rim Highlight + Subtle Cel Ink Contour
      vec3 viewDirA = normalize(vViewPosition);
      float ndotv = clamp(abs(dot(normalize(normal), viewDirA)), 0.0, 1.0);
      float fresnel = 1.0 - ndotv;
      float rimBand = smoothstep(0.60, 0.88, fresnel);
      gl_FragColor.rgb += uRimColor * rimBand * uRimStrength * mix(1.0, 0.45, uNightFactor);

      float inkBand = smoothstep(0.84, 0.96, fresnel);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.35, inkBand * uInkStrength);

      // 2. Survival Horror Exploration Mist darkening (cleared near cursor + base lighthouse + scout vehicle headlights)
      if (uMistEnabled > 0.5) {
        vec2 dUv = (vWorldPosAnime.xz + uWorldHalfExtent) / (uWorldHalfExtent * 2.0);
        float explored = texture2D(uDiscoveryMap, clamp(dUv, 0.0, 1.0)).r;
        float mouseDist = distance(vWorldPosAnime.xz, uMouseWorld);
        float activeVision = 1.0 - smoothstep(uVisionRadius * 0.42, uVisionRadius, mouseDist);
        float baseDist = distance(vWorldPosAnime.xz, uBaseWorld);
        float baseClear = 1.0 - smoothstep(7.5, 16.5, baseDist);
        float vehClearA = 1.0 - smoothstep(7.5, 15.0, distance(vWorldPosAnime.xz, uHeadlightA));
        float vehClearB = 1.0 - smoothstep(7.5, 15.0, distance(vWorldPosAnime.xz, uHeadlightB));
        float shipClearA = 1.0 - smoothstep(7.0, 14.5, distance(vWorldPosAnime.xz, uShipA));
        float shipClearB = 1.0 - smoothstep(7.5, 15.0, distance(vWorldPosAnime.xz, uShipB));
        float summitAboveMist = smoothstep(14.5, 28.0, vWorldPosAnime.y) * 0.55;
        float fleetClear = max(max(vehClearA, vehClearB), max(shipClearA, shipClearB));
        float visibility = max(max(explored, activeVision), max(max(baseClear, summitAboveMist), fleetClear));
        vec3 shroudedTint = uMistColor * mix(0.66, 0.42, uNightFactor);
        gl_FragColor.rgb = mix(shroudedTint, gl_FragColor.rgb, smoothstep(0.12, 0.86, visibility));
      }
      #include <dithering_fragment>
      `,
    );
  };

  return mat;
}

export function createAnimeSkyDome(): {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
} {
  const geo = new THREE.SphereGeometry(210, 32, 20);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTopColor: { value: new THREE.Color(0x52759b) },
      uHorizonColor: { value: new THREE.Color(0xc8d4e0) },
      uSunDir: { value: new THREE.Vector3(42, 34, -30).normalize() },
      uSunIntensity: { value: 1.0 },
      uNightFactor: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform float uSunIntensity;
      uniform float uNightFactor;
      uniform float uTime;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        // Stepped anime sky bands mixed smoothly
        float band = mix(pow(h, 0.55), floor(pow(h, 0.55) * 6.0) / 6.0, 0.28);
        vec3 sky = mix(uHorizonColor, uTopColor, band);

        // Anime sun disc or pale survival-horror moon disc
        float celDot = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
        float disc = smoothstep(0.9965, 0.9986, celDot);
        float halo = pow(celDot, 14.0) * 0.42;
        vec3 dayWarm = vec3(1.0, 0.91, 0.72);
        vec3 moonCold = vec3(0.78, 0.88, 1.0);
        vec3 orbCol = mix(dayWarm, moonCold, uNightFactor);
        float orbPower = mix(clamp(uSunIntensity * 0.55, 0.28, 1.0), 0.78, uNightFactor);
        sky += orbCol * (halo * mix(1.0, 0.45, uNightFactor) + disc * 1.15) * orbPower;

        // Crisp twinkling stars above horizon at night
        if (uNightFactor > 0.05 && vDir.y > 0.08) {
          vec3 grid = floor(normalize(vDir) * 165.0);
          float starSeed = hash31(grid);
          if (starSeed > 0.992) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + starSeed * 90.0);
            float elevMask = smoothstep(0.08, 0.45, vDir.y);
            sky += vec3(0.84, 0.91, 1.0) * uNightFactor * twinkle * elevMask * 0.85;
          }
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, material);
  return { mesh, material };
}

export function createExplorationMistCanopy(mistUniforms: MistUniforms): {
  mesh: THREE.Group;
  cursorRing: THREE.Mesh;
  material: THREE.ShaderMaterial;
  dispose: () => void;
} {
  // Survival Horror Dual-Layer Contoured Mist:
  // Layer 1: Low creeping ground miasma (+1.25m) rolling across valleys & yards
  // Layer 2: Higher shroud canopy (+3.7m) hiding unexplored horrors beyond cursor & base
  const size = 192;
  const segs = 76;

  const buildLayerGeo = (heightOffset: number) => {
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const groundY = Math.max(WATER_LEVEL, getTerrainHeight(x, z));
      pos.setY(i, groundY + heightOffset);
    }
    geo.computeVertexNormals();
    return geo;
  };

  const makeMistMat = (layerDensity: number, speedScale: number) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uDiscoveryMap: mistUniforms.uDiscoveryMap,
        uMouseWorld: mistUniforms.uMouseWorld,
        uBaseWorld: mistUniforms.uBaseWorld,
        uHeadlightA: mistUniforms.uHeadlightA,
        uHeadlightB: mistUniforms.uHeadlightB,
        uShipA: mistUniforms.uShipA,
        uShipB: mistUniforms.uShipB,
        uVisionRadius: mistUniforms.uVisionRadius,
        uWorldHalfExtent: mistUniforms.uWorldHalfExtent,
        uMistEnabled: mistUniforms.uMistEnabled,
        uNightFactor: mistUniforms.uNightFactor,
        uTime: mistUniforms.uTime,
        uMistColor: mistUniforms.uMistColor,
        uLayerDensity: { value: layerDensity },
        uSpeedScale: { value: speedScale },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        uniform float uTime;
        uniform float uSpeedScale;
        void main() {
          vec3 p = position;
          p.y += sin(p.x * 0.16 + uTime * 0.9 * uSpeedScale) * 0.34
               + cos(p.z * 0.14 - uTime * 0.7 * uSpeedScale) * 0.34;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldPos;
        uniform sampler2D uDiscoveryMap;
        uniform vec2 uMouseWorld;
        uniform vec2 uBaseWorld;
        uniform vec2 uHeadlightA;
        uniform vec2 uHeadlightB;
        uniform vec2 uShipA;
        uniform vec2 uShipB;
        uniform float uVisionRadius;
        uniform float uWorldHalfExtent;
        uniform float uMistEnabled;
        uniform float uNightFactor;
        uniform float uTime;
        uniform vec3 uMistColor;
        uniform float uLayerDensity;
        uniform float uSpeedScale;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          v += 0.55 * vnoise(p);
          v += 0.30 * vnoise(p * 2.1 + 1.7);
          v += 0.15 * vnoise(p * 4.3 - 2.3);
          return v;
        }

        void main() {
          if (uMistEnabled < 0.5) discard;

          vec2 dUv = (vWorldPos.xz + uWorldHalfExtent) / (uWorldHalfExtent * 2.0);
          float explored = texture2D(uDiscoveryMap, clamp(dUv, 0.0, 1.0)).r;

          float distToMouse = distance(vWorldPos.xz, uMouseWorld);
          float mouseClear = 1.0 - smoothstep(uVisionRadius * 0.42, uVisionRadius, distToMouse);
          float distToBase = distance(vWorldPos.xz, uBaseWorld);
          float baseClear = 1.0 - smoothstep(8.0, 17.0, distToBase);
          float vehClearA = 1.0 - smoothstep(7.5, 15.0, distance(vWorldPos.xz, uHeadlightA));
          float vehClearB = 1.0 - smoothstep(7.5, 15.0, distance(vWorldPos.xz, uHeadlightB));
          float shipClearA = 1.0 - smoothstep(7.0, 14.5, distance(vWorldPos.xz, uShipA));
          float shipClearB = 1.0 - smoothstep(7.5, 15.0, distance(vWorldPos.xz, uShipB));
          float localClear = max(max(mouseClear, baseClear * 0.85), max(max(vehClearA, vehClearB), max(shipClearA, shipClearB)));

          // Heavy swirling survival-horror fog tendrils
          vec2 drift1 = vWorldPos.xz * 0.052 + vec2(uTime * 0.042 * uSpeedScale, -uTime * 0.03 * uSpeedScale);
          vec2 drift2 = vWorldPos.xz * 0.105 - vec2(uTime * 0.025 * uSpeedScale, uTime * 0.048 * uSpeedScale);
          float cloud = fbm(drift1) * 0.62 + fbm(drift2) * 0.38;
          float mistBand = mix(cloud, floor(cloud * 4.0) / 4.0, 0.3);

          // Unexplored shroud (opaque ghostly mist) + lingering survival ground creep across valleys
          float unexploredMask = 1.0 - smoothstep(0.15, 0.88, explored);
          float shroudAlpha = unexploredMask * (0.76 + mistBand * 0.24) * (1.0 - localClear);
          float lingeringCreep = (1.0 - localClear * 0.88) * mistBand * mix(0.18, 0.34, uNightFactor);
          float alpha = clamp((shroudAlpha + lingeringCreep) * uLayerDensity, 0.0, 0.94);

          if (alpha < 0.02) discard;

          vec3 eeriness = mix(uMistColor * 0.78, vec3(0.76, 0.84, 0.91), mistBand * 0.55);
          vec3 nightTint = mix(uMistColor * 0.65, vec3(0.28, 0.38, 0.50), mistBand * 0.5);
          vec3 col = mix(eeriness, nightTint, uNightFactor * 0.7);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

  const lowGeo = buildLayerGeo(1.15);
  const highGeo = buildLayerGeo(3.55);
  const lowMat = makeMistMat(0.86, 1.25);
  const highMat = makeMistMat(0.95, 0.82);

  const lowMesh = new THREE.Mesh(lowGeo, lowMat);
  lowMesh.renderOrder = 8;
  const highMesh = new THREE.Mesh(highGeo, highMat);
  highMesh.renderOrder = 9;

  const mesh = new THREE.Group();
  mesh.add(lowMesh, highMesh);

  // Subtle translucent cursor discovery ring on terrain
  const ringGeo = new THREE.RingGeometry(0.97, 1.0, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xcbe8ff,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const cursorRing = new THREE.Mesh(ringGeo, ringMat);
  cursorRing.renderOrder = 10;

  return {
    mesh,
    cursorRing,
    material: highMat,
    dispose: () => {
      lowGeo.dispose();
      highGeo.dispose();
      lowMat.dispose();
      highMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
    },
  };
}
