import * as THREE from 'three';

export interface ProceduralTexturePack {
  snowBump: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  plasterMap: THREE.CanvasTexture;
  plasterBump: THREE.CanvasTexture;
  shingleMap: THREE.CanvasTexture;
  shingleBump: THREE.CanvasTexture;
  iceMap: THREE.CanvasTexture;
  iceBump: THREE.CanvasTexture;
  particleSoft: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  footprintMap: THREE.CanvasTexture;
  sailMap: THREE.CanvasTexture;
  shipHullMap: THREE.CanvasTexture;
  galleonHullMap: THREE.CanvasTexture;
  wolvesEmblemMap: THREE.CanvasTexture;
  flagUnionMap: THREE.CanvasTexture;
  flagEnsignMap: THREE.CanvasTexture;
  flagPennantMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function createProceduralTexturePack(renderer: THREE.WebGLRenderer): ProceduralTexturePack {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

  // 1. Snow wind-ripple bump map (linear data)
  const [snowCanvas, snowCtx] = makeCanvas(256);
  snowCtx.fillStyle = '#808080';
  snowCtx.fillRect(0, 0, 256, 256);
  const randSnow = seededRand(101);
  for (let y = 0; y < 256; y += 2) {
    const wave = Math.sin((y / 256) * Math.PI * 6) * 18;
    const shade = Math.floor(128 + wave + (randSnow() - 0.5) * 18);
    snowCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    snowCtx.fillRect(0, y, 256, 2);
  }
  for (let i = 0; i < 1800; i++) {
    const x = randSnow() * 256;
    const y = randSnow() * 256;
    const v = Math.floor(110 + randSnow() * 45);
    snowCtx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    snowCtx.fillRect(x, y, 2, 2);
  }
  const snowBump = new THREE.CanvasTexture(snowCanvas);
  snowBump.wrapS = snowBump.wrapT = THREE.RepeatWrapping;
  snowBump.repeat.set(22, 22);
  snowBump.anisotropy = maxAniso;

  // 2. Stone masonry albedo + bump
  const [stoneCanvas, stoneCtx] = makeCanvas(256);
  const [stoneBumpCanvas, stoneBumpCtx] = makeCanvas(256);
  stoneCtx.fillStyle = '#535a63';
  stoneCtx.fillRect(0, 0, 256, 256);
  stoneBumpCtx.fillStyle = '#383838';
  stoneBumpCtx.fillRect(0, 0, 256, 256);

  const randStone = seededRand(202);
  const rows = 8;
  const rowH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 4;
    const offset = (r % 2) * (256 / (cols * 2));
    for (let c = -1; c <= cols; c++) {
      const bx = c * (256 / cols) + offset;
      const by = r * rowH;
      const bw = 256 / cols - 4;
      const bh = rowH - 4;
      const tone = Math.floor(82 + randStone() * 34);
      const blueTint = Math.floor(tone + 6);
      stoneCtx.fillStyle = `rgb(${tone},${tone + 2},${blueTint})`;
      stoneCtx.fillRect(bx + 2, by + 2, bw, bh);

      const bumpVal = Math.floor(155 + randStone() * 65);
      stoneBumpCtx.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
      stoneBumpCtx.fillRect(bx + 2, by + 2, bw, bh);
    }
  }
  // Subtle frost dusting on mortar
  for (let i = 0; i < 650; i++) {
    const x = randStone() * 256;
    const y = randStone() * 256;
    stoneCtx.fillStyle = 'rgba(215, 228, 240, 0.14)';
    stoneCtx.fillRect(x, y, 3, 2);
  }
  const stoneMap = new THREE.CanvasTexture(stoneCanvas);
  stoneMap.colorSpace = THREE.SRGBColorSpace;
  stoneMap.wrapS = stoneMap.wrapT = THREE.RepeatWrapping;
  stoneMap.repeat.set(3, 2);
  stoneMap.anisotropy = maxAniso;

  const stoneBump = new THREE.CanvasTexture(stoneBumpCanvas);
  stoneBump.wrapS = stoneBump.wrapT = THREE.RepeatWrapping;
  stoneBump.repeat.set(3, 2);
  stoneBump.anisotropy = maxAniso;

  // 3. Weathered timber planks albedo + bump
  const [woodCanvas, woodCtx] = makeCanvas(256);
  const [woodBumpCanvas, woodBumpCtx] = makeCanvas(256);
  woodCtx.fillStyle = '#4f3a29';
  woodCtx.fillRect(0, 0, 256, 256);
  woodBumpCtx.fillStyle = '#505050';
  woodBumpCtx.fillRect(0, 0, 256, 256);

  const randWood = seededRand(303);
  const planks = 6;
  const plankH = 256 / planks;
  for (let p = 0; p < planks; p++) {
    const py = p * plankH;
    const baseR = Math.floor(72 + randWood() * 26);
    const baseG = Math.floor(54 + randWood() * 20);
    const baseB = Math.floor(38 + randWood() * 14);
    woodCtx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
    woodCtx.fillRect(0, py + 1, 256, plankH - 2);

    woodBumpCtx.fillStyle = `rgb(${150 + Math.floor(randWood() * 40)},${150},${150})`;
    woodBumpCtx.fillRect(0, py + 2, 256, plankH - 4);

    // Wood grain lines
    for (let g = 0; g < 16; g++) {
      const gy = py + 3 + randWood() * (plankH - 6);
      woodCtx.fillStyle = 'rgba(30, 20, 14, 0.28)';
      woodCtx.fillRect(0, gy, 256, 1.5);
      woodBumpCtx.fillStyle = 'rgba(90, 90, 90, 0.45)';
      woodBumpCtx.fillRect(0, gy, 256, 1);
    }
  }
  const woodMap = new THREE.CanvasTexture(woodCanvas);
  woodMap.colorSpace = THREE.SRGBColorSpace;
  woodMap.wrapS = woodMap.wrapT = THREE.RepeatWrapping;
  woodMap.anisotropy = maxAniso;

  const woodBump = new THREE.CanvasTexture(woodBumpCanvas);
  woodBump.wrapS = woodBump.wrapT = THREE.RepeatWrapping;
  woodBump.anisotropy = maxAniso;

  // 4. Soft radial particle sprite
  const [partCanvas, partCtx] = makeCanvas(64);
  const grad = partCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.45, 'rgba(245, 250, 255, 0.78)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  partCtx.fillStyle = grad;
  partCtx.fillRect(0, 0, 64, 64);
  const particleSoft = new THREE.CanvasTexture(partCanvas);
  particleSoft.colorSpace = THREE.SRGBColorSpace;

  // 5. Soft contact shadow disc
  const [shadCanvas, shadCtx] = makeCanvas(128);
  const shadGrad = shadCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  shadGrad.addColorStop(0, 'rgba(10, 16, 26, 0.65)');
  shadGrad.addColorStop(0.6, 'rgba(10, 16, 26, 0.25)');
  shadGrad.addColorStop(1, 'rgba(10, 16, 26, 0)');
  shadCtx.fillStyle = shadGrad;
  shadCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  // 6. Boot footprint snow impression sprite (white alpha mask tinted by shader)
  const [footCanvas, footCtx] = makeCanvas(64);
  footCtx.clearRect(0, 0, 64, 64);
  // Soft outer snow displacement shadow
  footCtx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  footCtx.beginPath();
  footCtx.ellipse(32, 23, 13, 16, 0, 0, Math.PI * 2);
  footCtx.fill();
  footCtx.beginPath();
  footCtx.ellipse(32, 46, 11, 10, 0, 0, Math.PI * 2);
  footCtx.fill();

  // Crisp compressed inner sole + heel print
  footCtx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  footCtx.beginPath();
  footCtx.ellipse(32, 22, 9.5, 13, 0, 0, Math.PI * 2);
  footCtx.fill();
  footCtx.beginPath();
  footCtx.ellipse(32, 46, 8, 7.5, 0, 0, Math.PI * 2);
  footCtx.fill();

  const footprintMap = new THREE.CanvasTexture(footCanvas);
  footprintMap.colorSpace = THREE.SRGBColorSpace;

  // 7. Weathered Alpine Plaster Wall albedo + bump (warm ivory/parchment wattle-and-daub)
  const [plasterCanvas, plasterCtx] = makeCanvas(256);
  const [plasterBumpCanvas, plasterBumpCtx] = makeCanvas(256);
  plasterCtx.fillStyle = '#d6cfc2';
  plasterCtx.fillRect(0, 0, 256, 256);
  plasterBumpCtx.fillStyle = '#808080';
  plasterBumpCtx.fillRect(0, 0, 256, 256);
  const randPlaster = seededRand(404);
  for (let i = 0; i < 1600; i++) {
    const x = randPlaster() * 256;
    const y = randPlaster() * 256;
    const w = 3 + randPlaster() * 14;
    const h = 3 + randPlaster() * 12;
    const shade = Math.floor(194 + randPlaster() * 34);
    plasterCtx.fillStyle = `rgba(${shade}, ${shade - 6}, ${shade - 18}, 0.28)`;
    plasterCtx.fillRect(x, y, w, h);
    const bVal = Math.floor(110 + randPlaster() * 44);
    plasterBumpCtx.fillStyle = `rgba(${bVal},${bVal},${bVal},0.35)`;
    plasterBumpCtx.fillRect(x, y, w, h);
  }
  // Damp frost grime near foundation edge
  const grimeGrad = plasterCtx.createLinearGradient(0, 175, 0, 256);
  grimeGrad.addColorStop(0, 'rgba(92, 84, 74, 0)');
  grimeGrad.addColorStop(1, 'rgba(92, 84, 74, 0.32)');
  plasterCtx.fillStyle = grimeGrad;
  plasterCtx.fillRect(0, 175, 256, 81);

  const plasterMap = new THREE.CanvasTexture(plasterCanvas);
  plasterMap.colorSpace = THREE.SRGBColorSpace;
  plasterMap.wrapS = plasterMap.wrapT = THREE.RepeatWrapping;
  plasterMap.anisotropy = maxAniso;

  const plasterBump = new THREE.CanvasTexture(plasterBumpCanvas);
  plasterBump.wrapS = plasterBump.wrapT = THREE.RepeatWrapping;
  plasterBump.anisotropy = maxAniso;

  // 8. Dark Slate / Timber Roof Shingles albedo + bump
  const [shingleCanvas, shingleCtx] = makeCanvas(256);
  const [shingleBumpCanvas, shingleBumpCtx] = makeCanvas(256);
  shingleCtx.fillStyle = '#33363b';
  shingleCtx.fillRect(0, 0, 256, 256);
  shingleBumpCtx.fillStyle = '#404040';
  shingleBumpCtx.fillRect(0, 0, 256, 256);
  const randShingle = seededRand(505);
  const sRows = 10;
  const sRowH = 256 / sRows;
  for (let r = 0; r < sRows; r++) {
    const sCols = 8;
    const sColW = 256 / sCols;
    const offset = (r % 2) * (sColW * 0.5);
    for (let c = -1; c <= sCols; c++) {
      const sx = c * sColW + offset;
      const sy = r * sRowH;
      const tone = Math.floor(48 + randShingle() * 28);
      const warmShift = Math.floor(randShingle() * 14);
      shingleCtx.fillStyle = `rgb(${tone + warmShift}, ${tone + Math.floor(warmShift * 0.5)}, ${tone})`;
      shingleCtx.fillRect(sx + 1, sy + 1, sColW - 2, sRowH - 2);
      const bump = Math.floor(145 + (r % 2) * 20 + randShingle() * 45);
      shingleBumpCtx.fillStyle = `rgb(${bump},${bump},${bump})`;
      shingleBumpCtx.fillRect(sx + 1, sy + 2, sColW - 2, sRowH - 3);
    }
    // Frost line tucked under shingle overlap
    shingleCtx.fillStyle = 'rgba(218, 232, 246, 0.16)';
    shingleCtx.fillRect(0, r * sRowH, 256, 2);
  }
  const shingleMap = new THREE.CanvasTexture(shingleCanvas);
  shingleMap.colorSpace = THREE.SRGBColorSpace;
  shingleMap.wrapS = shingleMap.wrapT = THREE.RepeatWrapping;
  shingleMap.repeat.set(2, 2);
  shingleMap.anisotropy = maxAniso;

  const shingleBump = new THREE.CanvasTexture(shingleBumpCanvas);
  shingleBump.wrapS = shingleBump.wrapT = THREE.RepeatWrapping;
  shingleBump.repeat.set(2, 2);
  shingleBump.anisotropy = maxAniso;

  // 9. Fractured Glacial Ice albedo + bump (smooth crystalline mottling + hairline fractures)
  const [iceCanvas, iceCtx] = makeCanvas(256);
  const [iceBumpCanvas, iceBumpCtx] = makeCanvas(256);
  const iceGrad = iceCtx.createRadialGradient(128, 128, 16, 128, 128, 170);
  iceGrad.addColorStop(0, '#dff5ff');
  iceGrad.addColorStop(0.55, '#aee0f6');
  iceGrad.addColorStop(1, '#7fc2e3');
  iceCtx.fillStyle = iceGrad;
  iceCtx.fillRect(0, 0, 256, 256);
  iceBumpCtx.fillStyle = '#828282';
  iceBumpCtx.fillRect(0, 0, 256, 256);
  const randIce = seededRand(606);
  for (let i = 0; i < 65; i++) {
    const cx = randIce() * 256;
    const cy = randIce() * 256;
    const r = 10 + randIce() * 28;
    const blob = iceCtx.createRadialGradient(cx, cy, 1, cx, cy, r);
    blob.addColorStop(0, randIce() > 0.4 ? 'rgba(255,255,255,0.22)' : 'rgba(65,140,185,0.18)');
    blob.addColorStop(1, 'rgba(255,255,255,0)');
    iceCtx.fillStyle = blob;
    iceCtx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  for (let i = 0; i < 28; i++) {
    const x1 = randIce() * 256;
    const y1 = randIce() * 256;
    const ang = randIce() * Math.PI * 2;
    const len = 18 + randIce() * 58;
    const x2 = x1 + Math.cos(ang) * len;
    const y2 = y1 + Math.sin(ang) * len;
    iceCtx.strokeStyle = randIce() > 0.4 ? 'rgba(255, 255, 255, 0.58)' : 'rgba(54, 120, 164, 0.34)';
    iceCtx.lineWidth = 1 + randIce() * 1.4;
    iceCtx.beginPath();
    iceCtx.moveTo(x1, y1);
    iceCtx.lineTo((x1 + x2) * 0.5 + (randIce() - 0.5) * 10, (y1 + y2) * 0.5 + (randIce() - 0.5) * 10);
    iceCtx.lineTo(x2, y2);
    iceCtx.stroke();

    iceBumpCtx.strokeStyle = 'rgba(215, 215, 215, 0.55)';
    iceBumpCtx.lineWidth = 1.2;
    iceBumpCtx.beginPath();
    iceBumpCtx.moveTo(x1, y1);
    iceBumpCtx.lineTo(x2, y2);
    iceBumpCtx.stroke();
  }
  const iceMap = new THREE.CanvasTexture(iceCanvas);
  iceMap.colorSpace = THREE.SRGBColorSpace;
  iceMap.wrapS = iceMap.wrapT = THREE.RepeatWrapping;
  iceMap.repeat.set(0.35, 0.35);
  iceMap.anisotropy = maxAniso;

  const iceBump = new THREE.CanvasTexture(iceBumpCanvas);
  iceBump.wrapS = iceBump.wrapT = THREE.RepeatWrapping;
  iceBump.repeat.set(0.35, 0.35);
  iceBump.anisotropy = maxAniso;

  // 10. Cream-Linen Ship Sail Canvas (vertical seams + reef bands + hemmed borders)
  const [sailCanvas, sailCtx] = makeCanvas(256);
  const sailGrad = sailCtx.createLinearGradient(0, 0, 0, 256);
  sailGrad.addColorStop(0, '#f3ebd8');
  sailGrad.addColorStop(0.55, '#ede2c8');
  sailGrad.addColorStop(1, '#dfd1b2');
  sailCtx.fillStyle = sailGrad;
  sailCtx.fillRect(0, 0, 256, 256);

  const randSail = seededRand(707);
  // Vertical stitched canvas cloth panels
  for (let x = 0; x <= 256; x += 24) {
    sailCtx.fillStyle = 'rgba(130, 110, 82, 0.24)';
    sailCtx.fillRect(x, 0, 2, 256);
    sailCtx.fillStyle = 'rgba(255, 252, 244, 0.28)';
    sailCtx.fillRect(x + 2, 0, 1.5, 256);
  }
  // Subtle cloth weave speckles
  for (let i = 0; i < 900; i++) {
    const sx = randSail() * 256;
    const sy = randSail() * 256;
    sailCtx.fillStyle = randSail() > 0.5 ? 'rgba(170, 145, 110, 0.12)' : 'rgba(255, 250, 240, 0.18)';
    sailCtx.fillRect(sx, sy, 2, 2);
  }
  // Two dark horizontal reef bands + stitched reef-point cringles
  for (const ry of [62, 132]) {
    sailCtx.fillStyle = 'rgba(84, 68, 52, 0.55)';
    sailCtx.fillRect(0, ry, 256, 4);
    sailCtx.fillStyle = 'rgba(60, 48, 36, 0.72)';
    for (let x = 10; x < 256; x += 16) {
      sailCtx.fillRect(x, ry + 4, 2, 7);
    }
  }
  // Rope bolt-rope border around edge
  sailCtx.strokeStyle = 'rgba(116, 94, 68, 0.72)';
  sailCtx.lineWidth = 6;
  sailCtx.strokeRect(3, 3, 250, 250);

  const sailMap = new THREE.CanvasTexture(sailCanvas);
  sailMap.colorSpace = THREE.SRGBColorSpace;
  sailMap.wrapS = sailMap.wrapT = THREE.ClampToEdgeWrapping;
  sailMap.anisotropy = maxAniso;

  // 11. 74-Gun Ship-of-the-Line Georgian Broadside Livery (Navy-Blue, Ochre-Cream & Gunports)
  // U runs fore-to-aft (0 = bow, 256 = stern), V runs bottom-to-top in UV space
  // Remember HTML5 canvas Y=0 is top (V=1 upper rail) and Y=256 is bottom (V=0 keel).
  const [hullCanvas, hullCtx] = makeCanvas(512);
  hullCtx.scale(2, 2); // work cleanly in 256x256 logical coords scaled to 512x512
  // Dark copper/oak lower underwater & waterline strakes (bottom Y: 170..256)
  hullCtx.fillStyle = '#241e1a';
  hullCtx.fillRect(0, 168, 256, 88);
  // Warm cream-oak main whale & lower hull (Y: 146..170)
  hullCtx.fillStyle = '#d9c28f';
  hullCtx.fillRect(0, 145, 256, 23);
  // Lower black strake (Y: 132..145)
  hullCtx.fillStyle = '#1f2630';
  hullCtx.fillRect(0, 130, 256, 15);
  // Lower gun-deck cream-ochre band (Y: 100..130)
  hullCtx.fillStyle = '#ebdaa7';
  hullCtx.fillRect(0, 98, 256, 32);
  // Mid dark wale stripe (Y: 82..98)
  hullCtx.fillStyle = '#1d2531';
  hullCtx.fillRect(0, 80, 256, 18);
  // Upper gun-deck cream-ochre band (Y: 50..80)
  hullCtx.fillStyle = '#f0e2b6';
  hullCtx.fillRect(0, 48, 256, 32);
  // Upper royal navy-blue bulwark band (Y: 12..48)
  hullCtx.fillStyle = '#233b5c';
  hullCtx.fillRect(0, 12, 256, 36);
  // Crimson & gold ornate rail trim (Y: 0..12)
  hullCtx.fillStyle = '#8b242a';
  hullCtx.fillRect(0, 0, 256, 12);
  hullCtx.fillStyle = '#dcb253';
  hullCtx.fillRect(0, 10, 256, 3);
  hullCtx.fillRect(0, 46, 256, 2.5);

  // Horizontal hull plank seams
  for (let y = 0; y < 256; y += 6) {
    hullCtx.fillStyle = 'rgba(18, 16, 14, 0.24)';
    hullCtx.fillRect(0, y, 256, 1);
  }
  // Two tiers of dark square gunports along broadside (u: 32..224)
  for (let i = 0; i < 12; i++) {
    const px = 34 + i * 15.6;
    // Lower deck gunport
    hullCtx.fillStyle = '#12151a';
    hullCtx.fillRect(px, 106, 8.5, 11);
    hullCtx.strokeStyle = '#99302a';
    hullCtx.lineWidth = 1.2;
    hullCtx.strokeRect(px, 106, 8.5, 11);
    // Upper deck gunport
    hullCtx.fillStyle = '#12151a';
    hullCtx.fillRect(px + 3, 56, 8, 10.5);
    hullCtx.strokeRect(px + 3, 56, 8, 10.5);
  }

  const shipHullMap = new THREE.CanvasTexture(hullCanvas);
  shipHullMap.colorSpace = THREE.SRGBColorSpace;
  shipHullMap.wrapS = shipHullMap.wrapT = THREE.ClampToEdgeWrapping;
  shipHullMap.anisotropy = maxAniso;

  // 11b. Renaissance Galleon Timber & Crimson Upper-Strake Livery (matching reference Galleon 3D model)
  const [galleonCanvas, galleonCtx] = makeCanvas(512);
  galleonCtx.scale(2, 2);
  // Waterline dark tarred oak bottom (Y: 186..256)
  galleonCtx.fillStyle = '#312820';
  galleonCtx.fillRect(0, 186, 256, 70);
  // Light weathered sand-oak lower planking (Y: 108..186)
  galleonCtx.fillStyle = '#c5b18d';
  galleonCtx.fillRect(0, 108, 256, 78);
  // Subtle lower plank warmth gradient
  const galOakGrad = galleonCtx.createLinearGradient(0, 108, 0, 186);
  galOakGrad.addColorStop(0, '#cfbc99');
  galOakGrad.addColorStop(1, '#9f8b6a');
  galleonCtx.fillStyle = galOakGrad;
  galleonCtx.fillRect(0, 108, 256, 78);
  // Lower heavy dark rubbing wale (Y: 98..108)
  galleonCtx.fillStyle = '#2d2219';
  galleonCtx.fillRect(0, 98, 256, 10);
  // Signature crimson-terracotta lower gallery stripe (Y: 70..98)
  galleonCtx.fillStyle = '#9a322a';
  galleonCtx.fillRect(0, 70, 256, 28);
  // Mid dark oak wale + thin cream accent (Y: 58..70)
  galleonCtx.fillStyle = '#33271e';
  galleonCtx.fillRect(0, 58, 256, 12);
  galleonCtx.fillStyle = '#d7c39d';
  galleonCtx.fillRect(0, 52, 256, 6);
  // Upper crimson bulwark strake (Y: 16..52)
  galleonCtx.fillStyle = '#a83b31';
  galleonCtx.fillRect(0, 16, 256, 36);
  // Upper carved timber & gold rail trim (Y: 0..16)
  galleonCtx.fillStyle = '#4a3525';
  galleonCtx.fillRect(0, 0, 256, 16);
  galleonCtx.fillStyle = '#d9b15c';
  galleonCtx.fillRect(0, 12, 256, 3);
  galleonCtx.fillRect(0, 50, 256, 2.2);

  // Horizontal hull plank seams
  for (let y = 0; y < 256; y += 6) {
    galleonCtx.fillStyle = 'rgba(24, 18, 12, 0.25)';
    galleonCtx.fillRect(0, y, 256, 1);
  }
  // Vertical timber bulwark frames on upper crimson deck
  for (let x = 8; x < 256; x += 14) {
    galleonCtx.fillStyle = 'rgba(48, 30, 20, 0.34)';
    galleonCtx.fillRect(x, 16, 2.2, 36);
  }
  // Single prominent row of 10 dark square gunports along lower oak broadside
  for (let i = 0; i < 10; i++) {
    const px = 38 + i * 17.5;
    galleonCtx.fillStyle = '#151210';
    galleonCtx.fillRect(px, 124, 9.5, 11.5);
    galleonCtx.strokeStyle = '#3d2c1e';
    galleonCtx.lineWidth = 1.6;
    galleonCtx.strokeRect(px, 124, 9.5, 11.5);
  }

  const galleonHullMap = new THREE.CanvasTexture(galleonCanvas);
  galleonHullMap.colorSpace = THREE.SRGBColorSpace;
  galleonHullMap.wrapS = galleonHullMap.wrapT = THREE.ClampToEdgeWrapping;
  galleonHullMap.anisotropy = maxAniso;

  // Shared helper to draw a crisp procedural Wolves Heraldic Crest fallback
  // before the high-res emblem asset finishes decoding (zero blank frames).
  const drawWolvesCrestFallback = (
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    radius: number,
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    // Shield silhouette (navy & crimson quartered behind gold rim)
    ctx.beginPath();
    ctx.moveTo(0, -radius);
    ctx.lineTo(radius * 0.84, -radius * 0.68);
    ctx.lineTo(radius * 0.72, radius * 0.34);
    ctx.lineTo(0, radius);
    ctx.lineTo(-radius * 0.72, radius * 0.34);
    ctx.lineTo(-radius * 0.84, -radius * 0.68);
    ctx.closePath();
    ctx.fillStyle = '#112545';
    ctx.fill();
    ctx.strokeStyle = '#deb453';
    ctx.lineWidth = Math.max(2, radius * 0.12);
    ctx.stroke();

    // Inner crimson X-saltire bands
    ctx.strokeStyle = '#961e26';
    ctx.lineWidth = radius * 0.24;
    ctx.beginPath();
    ctx.moveTo(-radius * 0.56, -radius * 0.48);
    ctx.lineTo(radius * 0.56, radius * 0.48);
    ctx.moveTo(radius * 0.56, -radius * 0.48);
    ctx.lineTo(-radius * 0.56, radius * 0.48);
    ctx.stroke();

    // White Arctic Wolf head silhouette center
    ctx.fillStyle = '#eef4fa';
    ctx.beginPath();
    ctx.moveTo(-radius * 0.38, -radius * 0.54);
    ctx.lineTo(-radius * 0.14, -radius * 0.24);
    ctx.lineTo(0, -radius * 0.32);
    ctx.lineTo(radius * 0.14, -radius * 0.24);
    ctx.lineTo(radius * 0.38, -radius * 0.54);
    ctx.lineTo(radius * 0.46, radius * 0.04);
    ctx.lineTo(0, radius * 0.52);
    ctx.lineTo(-radius * 0.46, radius * 0.04);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1d2b3f';
    ctx.lineWidth = Math.max(1.5, radius * 0.05);
    ctx.stroke();

    // Ice-blue eyes
    ctx.fillStyle = '#7dd3fc';
    ctx.beginPath();
    ctx.arc(-radius * 0.16, -radius * 0.04, radius * 0.075, 0, Math.PI * 2);
    ctx.arc(radius * 0.16, -radius * 0.04, radius * 0.075, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // 12. Frosthold: The Dead Winter's Wolves Emblem Texture (for Main Building & Banners)
  const [emblemCanvas, emblemCtx] = makeCanvas(512);
  emblemCtx.fillStyle = '#151c27';
  emblemCtx.fillRect(0, 0, 512, 512);
  drawWolvesCrestFallback(emblemCtx, 256, 256, 210);
  const wolvesEmblemMap = new THREE.CanvasTexture(emblemCanvas);
  wolvesEmblemMap.colorSpace = THREE.SRGBColorSpace;
  wolvesEmblemMap.anisotropy = maxAniso;

  // 13. Frosthold Wolves Royal Battle Flag (Replaces British Union Jack)
  const flagUnionCanvas = document.createElement('canvas');
  flagUnionCanvas.width = 256;
  flagUnionCanvas.height = 160;
  const fuCtx = flagUnionCanvas.getContext('2d')!;
  const drawFrostholdQuarterFlag = (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    emblemImg: HTMLImageElement | null,
  ) => {
    // Quartered midnight-navy (#102342) and deep crimson (#911c24) heraldic field
    ctx.fillStyle = '#102342';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#911c24';
    ctx.fillRect(w * 0.5, 0, w * 0.5, h * 0.5);
    ctx.fillRect(0, h * 0.5, w * 0.5, h * 0.5);

    // Subtle icy diagonal cross highlight matching the Frosthold shield
    ctx.strokeStyle = 'rgba(195, 224, 248, 0.22)';
    ctx.lineWidth = Math.max(4, h * 0.08);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, h);
    ctx.moveTo(w, 0);
    ctx.lineTo(0, h);
    ctx.stroke();

    // Burnished gold fimbriated cross & outer trim border
    ctx.fillStyle = '#deb453';
    ctx.fillRect(w * 0.47, 0, w * 0.06, h);
    ctx.fillRect(0, h * 0.45, w, h * 0.1);
    ctx.strokeStyle = '#deb453';
    ctx.lineWidth = Math.max(4, h * 0.05);
    ctx.strokeRect(2, 2, w - 4, h - 4);

    // 4 small golden star emblems in quarters
    ctx.fillStyle = '#f6d77d';
    for (const [sx, sy] of [
      [w * 0.16, h * 0.2],
      [w * 0.84, h * 0.2],
      [w * 0.16, h * 0.8],
      [w * 0.84, h * 0.8],
    ]) {
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(2.5, h * 0.03), 0, Math.PI * 2);
      ctx.fill();
    }

    if (emblemImg) {
      // Composite central medallion cropped cleanly around the wolf & crown shield
      const rad = h * 0.36;
      ctx.save();
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.5, rad, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(
        emblemImg,
        emblemImg.width * 0.12,
        emblemImg.height * 0.04,
        emblemImg.width * 0.76,
        emblemImg.height * 0.84,
        w * 0.5 - rad,
        h * 0.5 - rad,
        rad * 2,
        rad * 2,
      );
      ctx.restore();
      ctx.strokeStyle = '#deb453';
      ctx.lineWidth = Math.max(2, h * 0.025);
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.5, rad, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      drawWolvesCrestFallback(ctx, w * 0.5, h * 0.5, h * 0.34);
    }
  };
  drawFrostholdQuarterFlag(fuCtx, 256, 160, null);
  const flagUnionMap = new THREE.CanvasTexture(flagUnionCanvas);
  flagUnionMap.colorSpace = THREE.SRGBColorSpace;
  flagUnionMap.anisotropy = maxAniso;

  // 14. Frosthold Wolves Royal Naval Ensign (Replaces British White Naval Ensign)
  const flagEnsignCanvas = document.createElement('canvas');
  flagEnsignCanvas.width = 256;
  flagEnsignCanvas.height = 160;
  const feCtx = flagEnsignCanvas.getContext('2d')!;
  const drawFrostholdEnsign = (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    emblemImg: HTMLImageElement | null,
  ) => {
    // Deep crimson banner with midnight-navy horizontal central band & burnished gold borders
    ctx.fillStyle = '#8f1b24';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#0f2344';
    ctx.fillRect(0, h * 0.22, w, h * 0.56);

    // Gold dividing stripes & outer trim
    ctx.fillStyle = '#deb453';
    ctx.fillRect(0, h * 0.2, w, h * 0.035);
    ctx.fillRect(0, h * 0.765, w, h * 0.035);
    ctx.strokeStyle = '#deb453';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);

    // Silver-frost accent bars near fly edge
    ctx.fillStyle = '#c8ddf2';
    ctx.fillRect(w * 0.85, h * 0.26, w * 0.08, h * 0.48);

    if (emblemImg) {
      const sizeW = h * 0.74;
      const sizeH = h * 0.74;
      const cx = w * 0.44;
      const cy = h * 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, sizeW * 0.5, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(
        emblemImg,
        emblemImg.width * 0.12,
        emblemImg.height * 0.04,
        emblemImg.width * 0.76,
        emblemImg.height * 0.84,
        cx - sizeW * 0.5,
        cy - sizeH * 0.5,
        sizeW,
        sizeH,
      );
      ctx.restore();
      ctx.strokeStyle = '#deb453';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, sizeW * 0.5, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      drawWolvesCrestFallback(ctx, w * 0.44, h * 0.5, h * 0.34);
    }
  };
  drawFrostholdEnsign(feCtx, 256, 160, null);
  const flagEnsignMap = new THREE.CanvasTexture(flagEnsignCanvas);
  flagEnsignMap.colorSpace = THREE.SRGBColorSpace;
  flagEnsignMap.anisotropy = maxAniso;

  // 15. Frosthold Wolves Swallowtail Pennant (Replaces British St. George Pennant)
  const flagPennantCanvas = document.createElement('canvas');
  flagPennantCanvas.width = 256;
  flagPennantCanvas.height = 48;
  const fpCtx = flagPennantCanvas.getContext('2d')!;
  const drawFrostholdPennant = (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    emblemImg: HTMLImageElement | null,
  ) => {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(w - 2, 16);
    ctx.lineTo(w - 34, h * 0.5);
    ctx.lineTo(w - 2, h - 16);
    ctx.lineTo(0, h - 2);
    ctx.closePath();
    ctx.clip();

    // Midnight-navy top half + crimson bottom half + gold centerline
    ctx.fillStyle = '#0f2344';
    ctx.fillRect(0, 0, w, h * 0.5);
    ctx.fillStyle = '#931c24';
    ctx.fillRect(0, h * 0.5, w, h * 0.5);
    ctx.fillStyle = '#deb453';
    ctx.fillRect(0, h * 0.44, w, h * 0.12);

    if (emblemImg) {
      ctx.drawImage(
        emblemImg,
        emblemImg.width * 0.16,
        emblemImg.height * 0.08,
        emblemImg.width * 0.68,
        emblemImg.height * 0.72,
        4,
        4,
        40,
        40,
      );
    } else {
      drawWolvesCrestFallback(ctx, 24, 24, 18);
    }
    ctx.restore();
  };
  drawFrostholdPennant(fpCtx, 256, 48, null);
  const flagPennantMap = new THREE.CanvasTexture(flagPennantCanvas);
  flagPennantMap.colorSpace = THREE.SRGBColorSpace;
  flagPennantMap.anisotropy = maxAniso;

  // Asynchronously composite the high-res uploaded Wolves Emblem art once decoded
  let disposed = false;
  if (typeof Image !== 'undefined') {
    const emblemImg = new Image();
    emblemImg.crossOrigin = 'anonymous';
    emblemImg.onload = () => {
      if (disposed) return;
      emblemCtx.clearRect(0, 0, 512, 512);
      emblemCtx.drawImage(emblemImg, 0, 0, 512, 512);
      wolvesEmblemMap.needsUpdate = true;

      drawFrostholdQuarterFlag(fuCtx, 256, 160, emblemImg);
      flagUnionMap.needsUpdate = true;

      drawFrostholdEnsign(feCtx, 256, 160, emblemImg);
      flagEnsignMap.needsUpdate = true;

      drawFrostholdPennant(fpCtx, 256, 48, emblemImg);
      flagPennantMap.needsUpdate = true;
    };
    emblemImg.src = '/assets/aistudio/Gemini_Generated_Image_8tphmc8tphmc8tph_ee1b891d.jpg';
  }

  return {
    snowBump,
    stoneMap,
    stoneBump,
    woodMap,
    woodBump,
    plasterMap,
    plasterBump,
    shingleMap,
    shingleBump,
    iceMap,
    iceBump,
    particleSoft,
    contactShadow,
    footprintMap,
    sailMap,
    shipHullMap,
    galleonHullMap,
    wolvesEmblemMap,
    flagUnionMap,
    flagEnsignMap,
    flagPennantMap,
    dispose: () => {
      disposed = true;
      snowBump.dispose();
      stoneMap.dispose();
      stoneBump.dispose();
      woodMap.dispose();
      woodBump.dispose();
      plasterMap.dispose();
      plasterBump.dispose();
      shingleMap.dispose();
      shingleBump.dispose();
      iceMap.dispose();
      iceBump.dispose();
      particleSoft.dispose();
      contactShadow.dispose();
      footprintMap.dispose();
      sailMap.dispose();
      shipHullMap.dispose();
      galleonHullMap.dispose();
      wolvesEmblemMap.dispose();
      flagUnionMap.dispose();
      flagEnsignMap.dispose();
      flagPennantMap.dispose();
    },
  };
}
