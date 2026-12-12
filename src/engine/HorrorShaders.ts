import * as THREE from 'three';

export interface SnowRimOptions {
  snowStrength?: number;
  snowColor?: number;
  rimColor?: number;
  rimStrength?: number;
  veinEmissiveColor?: number;
  veinPulseUniform?: { value: number };
}

/**
 * Injects dynamic top-facing snow accumulation (`dot(worldNormal, vec3(0,1,0))`)
 * and icy Fresnel rim lighting into any MeshStandardMaterial via `onBeforeCompile`.
 * Optionally adds subtle organic emissive pulse veins for survival-horror creatures.
 */
export function applySnowAccumulationAndFrostRim(
  material: THREE.MeshStandardMaterial,
  options: SnowRimOptions = {},
): THREE.MeshStandardMaterial {
  const snowStrength = options.snowStrength ?? 0.42;
  const snowColor = new THREE.Color(options.snowColor ?? 0xddebf7);
  const rimColor = new THREE.Color(options.rimColor ?? 0x9fd8ff);
  const rimStrength = options.rimStrength ?? 0.36;
  const veinColor = new THREE.Color(options.veinEmissiveColor ?? 0x000000);
  const hasVeins = (options.veinEmissiveColor ?? 0) !== 0;
  const pulseUniform = options.veinPulseUniform ?? { value: 0 };

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSnowStrength = { value: snowStrength };
    shader.uniforms.uSnowColor = { value: snowColor };
    shader.uniforms.uFrostRimColor = { value: rimColor };
    shader.uniforms.uFrostRimStrength = { value: rimStrength };
    shader.uniforms.uVeinColor = { value: veinColor };
    shader.uniforms.uVeinPulse = pulseUniform;
    shader.uniforms.uHasVeins = { value: hasVeins ? 1.0 : 0.0 };

    shader.vertexShader =
      `
      varying vec3 vHorrorWorldNormal;
      varying vec3 vHorrorWorldPos;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `
      #include <worldpos_vertex>
      vec4 hWp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        hWp = instanceMatrix * hWp;
      #endif
      hWp = modelMatrix * hWp;
      vHorrorWorldPos = hWp.xyz;
      vHorrorWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
      `,
    );

    shader.fragmentShader =
      `
      uniform float uSnowStrength;
      uniform vec3 uSnowColor;
      uniform vec3 uFrostRimColor;
      uniform float uFrostRimStrength;
      uniform vec3 uVeinColor;
      uniform float uVeinPulse;
      uniform float uHasVeins;
      varying vec3 vHorrorWorldNormal;
      varying vec3 vHorrorWorldPos;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      vec3 hWn = normalize(vHorrorWorldNormal);
      float topDot = dot(hWn, vec3(0.0, 1.0, 0.0));
      float snowNoise = fract(sin(dot(vHorrorWorldPos.xz * 3.7, vec2(12.9898, 78.233))) * 43758.5453);
      float snowMask = smoothstep(0.42, 0.85, topDot + (snowNoise - 0.5) * 0.14) * uSnowStrength;
      gl_FragColor.rgb = mix(gl_FragColor.rgb, uSnowColor, clamp(snowMask, 0.0, 0.82));

      vec3 hViewDir = normalize(vViewPosition);
      float hFresnel = pow(1.0 - clamp(abs(dot(normalize(normal), hViewDir)), 0.0, 1.0), 2.4);
      gl_FragColor.rgb += uFrostRimColor * hFresnel * uFrostRimStrength;

      if (uHasVeins > 0.5) {
        float veinWave = sin(vHorrorWorldPos.y * 8.5 + vHorrorWorldPos.x * 6.0 - uVeinPulse * 2.4)
                       * cos(vHorrorWorldPos.z * 7.2 + uVeinPulse * 1.6);
        float veinMask = smoothstep(0.68, 0.94, abs(veinWave));
        float heartbeat = 0.55 + 0.45 * sin(uVeinPulse * 3.1);
        gl_FragColor.rgb += uVeinColor * veinMask * heartbeat * 0.65;
      }
      #include <dithering_fragment>
      `,
    );
  };

  material.customProgramCacheKey = () =>
    `frost_rim_${snowStrength.toFixed(2)}_${hasVeins ? 'v1' : 'v0'}_${rimStrength.toFixed(2)}`;
  return material;
}

/**
 * Swirling crimson / bioluminescent ground distortion ring for the Single Horror Anomaly Zone.
 */
export function createAnomalyRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uPrimaryColor: { value: new THREE.Color(0xdc2626) },
      uSecondaryColor: { value: new THREE.Color(0x06b6d4) },
    },
    vertexShader: `
      varying vec2 vUv;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec3 p = position;
        float r = length(uv - 0.5) * 2.0;
        p.y += sin(r * 12.0 - uTime * 3.4) * 0.09 * (1.0 - smoothstep(0.65, 1.0, r));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uPrimaryColor;
      uniform vec3 uSecondaryColor;

      void main() {
        vec2 c = (vUv - 0.5) * 2.0;
        float r = length(c);
        if (r > 1.0) discard;

        float angle = atan(c.y, c.x);
        float swirl = sin(angle * 6.0 + r * 9.0 - uTime * 2.8) * 0.5 + 0.5;
        float outerRing = smoothstep(0.76, 0.88, r) * (1.0 - smoothstep(0.92, 1.0, r));
        float midPulse = smoothstep(0.0, 0.07, abs(fract(r * 2.2 - uTime * 0.42) - 0.5));
        float waveRing = (1.0 - midPulse) * (1.0 - r) * 0.72;
        float corePool = exp(-r * r * 5.2) * (0.48 + 0.25 * sin(uTime * 3.6));

        vec3 col = mix(uPrimaryColor, uSecondaryColor, swirl * 0.35 * (1.0 - outerRing));
        col += vec3(1.0, 0.45, 0.45) * outerRing * (0.5 + 0.5 * sin(uTime * 4.5 + angle * 3.0));
        float alpha = clamp((outerRing * 0.92 + waveRing + corePool + swirl * 0.14 * (1.0 - r)) * uIntensity, 0.0, 0.88);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Soft additive volumetric-style spotlight cone for squad flashlights, flares, and Watchtower searchlight.
 */
export function createVolumetricConeMaterial(
  colorHex: number,
  opacity = 0.2,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormalV = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vNormalV;
      varying vec3 vViewPos;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;

      void main() {
        // vUv.y = 1 near emitter tip, 0 at wide far end
        float axialFade = smoothstep(0.0, 0.85, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
        float edgeSoft = pow(abs(dot(normalize(vNormalV), normalize(vViewPos))), 1.45);
        float dust = 0.88 + 0.12 * sin(vUv.y * 18.0 - uTime * 2.2 + vUv.x * 10.0);
        float a = axialFade * edgeSoft * uOpacity * dust;
        if (a < 0.004) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

export interface HorrorScreenOverlay {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  update: (params: {
    elapsed: number;
    sirenIntensity: number; // 0..1
    dreadRatio: number; // 0..1
    lowHpRatio: number; // 0..1
    screechShock: number; // 0..1 decaying sonic screech ripple
  }) => void;
  dispose: () => void;
}

/**
 * Lightweight camera-attached full-screen GLSL overlay providing:
 * - Dynamic radial horror vignette
 * - Pulsing heartbeat edge darkening when Siren is active or HP/Sanity drops
 * - Subtle chromatic-aberration edge fringing
 * - Film grain noise
 * - Concentric distortion shockwave when Bird-Dinosaur / Chimera triggers a sonic screech
 * Designed to stay fast even on software WebGL without extra render targets.
 */
export function createHorrorScreenOverlay(isSoftwareGl: boolean): HorrorScreenOverlay {
  const geo = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSiren: { value: 0 },
      uDread: { value: 0 },
      uLowHp: { value: 0 },
      uScreech: { value: 0 },
      uGrainScale: { value: isSoftwareGl ? 0.015 : 0.045 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uSiren;
      uniform float uDread;
      uniform float uLowHp;
      uniform float uScreech;
      uniform float uGrainScale;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        float fxIntensity = max(max(uSiren, uDread), max(uLowHp, uScreech));
        if (fxIntensity < 0.01) discard;

        vec2 c = vUv - 0.5;
        float dist = length(c * vec2(1.25, 1.0));

        // Double-beat lub-dub heartbeat envelope
        float beatPhase = fract(uTime * mix(0.85, 1.55, max(uDread, uLowHp)));
        float lub = exp(-pow((beatPhase - 0.16) * 14.0, 2.0));
        float dub = exp(-pow((beatPhase - 0.34) * 16.0, 2.0)) * 0.7;
        float pulse = (lub + dub) * max(uSiren * 0.45, max(uDread * 0.75, uLowHp));

        // Radial vignette
        float vigStart = mix(0.56, 0.32, clamp(uSiren * 0.45 + uDread * 0.5 + pulse * 0.25, 0.0, 1.0));
        float vignette = smoothstep(vigStart, 0.88, dist);

        // Edge chromatic aberration tint (crimson/cyan split on periphery)
        float chromaMask = smoothstep(0.38, 0.82, dist) * (uSiren * 0.35 + uDread * 0.45 + uScreech * 0.85);
        vec3 chromaTint = vec3(
          chromaMask * (0.45 + 0.55 * step(0.0, c.x)),
          chromaMask * 0.08,
          chromaMask * (0.45 + 0.55 * step(c.x, 0.0))
        );

        // Sonic screech concentric shockwave ring
        float waveR = (1.0 - uScreech) * 0.95;
        float ring = exp(-pow((dist - waveR) * 24.0, 2.0)) * uScreech;
        float ring2 = exp(-pow((dist - waveR * 0.72) * 32.0, 2.0)) * uScreech * 0.6;
        vec3 screechCol = vec3(0.75, 0.88, 1.0) * (ring + ring2) * 0.52;

        // Subtle film grain
        float grain = (hash12(vUv * 540.0 + floor(uTime * 24.0)) - 0.5) * uGrainScale * (0.5 + uSiren + uDread);

        vec3 darkCol = mix(vec3(0.02, 0.03, 0.07), vec3(0.28, 0.02, 0.04), clamp(uLowHp * 0.85 + pulse * 0.55, 0.0, 1.0));
        vec3 col = darkCol + chromaTint * 0.35 + screechCol + vec3(grain);
        float alpha = clamp(
          vignette * (uSiren * 0.48 + uDread * 0.35 + uLowHp * 0.42 + pulse * 0.28)
          + (ring + ring2) * 0.42
          + abs(grain) * 0.5,
          0.0,
          0.78
        );
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 999;

  return {
    mesh,
    material,
    update: ({ elapsed, sirenIntensity, dreadRatio, lowHpRatio, screechShock }) => {
      material.uniforms.uTime.value = elapsed;
      material.uniforms.uSiren.value = THREE.MathUtils.clamp(sirenIntensity, 0, 1);
      material.uniforms.uDread.value = THREE.MathUtils.clamp(dreadRatio, 0, 1);
      material.uniforms.uLowHp.value = THREE.MathUtils.clamp(lowHpRatio, 0, 1);
      material.uniforms.uScreech.value = THREE.MathUtils.clamp(screechShock, 0, 1);
      mesh.visible =
        sirenIntensity > 0.01 || dreadRatio > 0.01 || lowHpRatio > 0.01 || screechShock > 0.01;
    },
    dispose: () => {
      geo.dispose();
      material.dispose();
    },
  };
}
