import * as THREE from 'three';

export interface PBRSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  dispose: () => void;
}

const loader = new THREE.TextureLoader();

function configureTex(tex: THREE.Texture, repeatX: number, repeatY: number, isSRGB: boolean) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
}

export function loadPBRSet(prefix: string, repeatX: number, repeatY: number): PBRSet {
  const map = loader.load(`/assets/pbr/${prefix}_diff.jpg`);
  const normalMap = loader.load(`/assets/pbr/${prefix}_nor.jpg`);
  const roughnessMap = loader.load(`/assets/pbr/${prefix}_rough.jpg`);
  configureTex(map, repeatX, repeatY, true);
  configureTex(normalMap, repeatX, repeatY, false);
  configureTex(roughnessMap, repeatX, repeatY, false);
  return {
    map,
    normalMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

export function createLeafClusterTexture(species: 'broad' | 'acacia' | 'pine'): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);

  if (species === 'pine') {
    ctx.strokeStyle = '#3f2e1f';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(256, 480);
    ctx.lineTo(256, 80);
    ctx.stroke();
    for (let i = 0; i < 190; i++) {
      const t = i / 190;
      const cy = 445 - t * 355;
      const side = i % 2 === 0 ? -1 : 1;
      const spread = (1 - t * 0.65) * 145 + ((i * 29) % 40);
      const ang = side * (0.28 + ((i * 13) % 50) / 100);
      const g = Math.floor(68 + ((i * 17) % 44));
      const r = Math.floor(24 + ((i * 11) % 24));
      const b = Math.floor(28 + ((i * 7) % 20));
      ctx.strokeStyle = `rgb(${r},${g},${b})`;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(256, cy);
      ctx.quadraticCurveTo(
        256 + side * spread * 0.55,
        cy - 18,
        256 + Math.sin(ang) * spread,
        cy - Math.cos(ang) * 42
      );
      ctx.stroke();
    }
  } else {
    const count = species === 'broad' ? 92 : 118;
    ctx.strokeStyle = 'rgba(68, 52, 34, 0.72)';
    ctx.lineWidth = 3.5;
    for (let b = 0; b < 5; b++) {
      const ang = -1.2 + b * 0.6;
      ctx.beginPath();
      ctx.moveTo(256, 468);
      ctx.quadraticCurveTo(256 + Math.sin(ang) * 90, 310, 256 + Math.sin(ang) * 155, 165);
      ctx.stroke();
    }
    for (let i = 0; i < count; i++) {
      const rad = 35 + ((i * 73) % 168);
      const th = (i * 2.39996) % (Math.PI * 2);
      const lx = 256 + Math.cos(th) * rad * 0.96;
      const ly = 248 + Math.sin(th) * rad * 0.88;
      if (lx < 28 || lx > 484 || ly < 28 || ly > 475) continue;
      const len = species === 'broad' ? 42 + ((i * 19) % 28) : 28 + ((i * 13) % 18);
      const wid = species === 'broad' ? len * 0.48 : len * 0.28;
      const rot = th + ((i % 7) - 3) * 0.22;
      const shade = ((i * 23) % 50) - 18;
      const r = Math.max(22, Math.min(110, (species === 'acacia' ? 58 : 42) + shade));
      const g = Math.max(60, Math.min(155, (species === 'acacia' ? 116 : 98) + shade));
      const bl = Math.max(20, Math.min(68, 34 + Math.floor(shade * 0.5)));

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.fillStyle = `rgba(${r},${g},${bl},0.94)`;
      ctx.beginPath();
      ctx.moveTo(-len * 0.5, 0);
      ctx.quadraticCurveTo(0, -wid, len * 0.5, 0);
      ctx.quadraticCurveTo(0, wid, -len * 0.5, 0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20, 48, 22, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-len * 0.42, 0);
      ctx.lineTo(len * 0.42, 0);
      ctx.stroke();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createSolarPanelTextureHD(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const [canvas, ctx] = makeCanvas(1024, 1024);
  const [bCanvas, bCtx] = makeCanvas(1024, 1024);
  const [rCanvas, rCtx] = makeCanvas(1024, 1024);

  ctx.fillStyle = '#050f20';
  ctx.fillRect(0, 0, 1024, 1024);
  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, 1024, 1024);
  rCtx.fillStyle = '#383838';
  rCtx.fillRect(0, 0, 1024, 1024);

  const cols = 6;
  const rows = 10;
  const pad = 10;
  const cw = (1024 - pad * (cols + 1)) / cols;
  const ch = (1024 - pad * (rows + 1)) / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = pad + c * (cw + pad);
      const y = pad + r * (ch + pad);
      const j = ((r * 7 + c * 13) % 6) * 2.5;
      const grad = ctx.createLinearGradient(x, y, x + cw, y + ch);
      grad.addColorStop(0, `rgb(${9 + j}, ${26 + j}, ${66 + j})`);
      grad.addColorStop(0.5, `rgb(${16 + j}, ${46 + j}, ${104 + j})`);
      grad.addColorStop(1, `rgb(${7 + j}, ${22 + j}, ${58 + j})`);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, cw, ch);

      bCtx.fillStyle = '#d4d4d4';
      bCtx.fillRect(x, y, cw, ch);
      rCtx.fillStyle = '#181818';
      rCtx.fillRect(x, y, cw, ch);

      ctx.fillStyle = 'rgba(226, 232, 240, 0.42)';
      for (const frac of [0.16, 0.33, 0.5, 0.67, 0.84]) {
        ctx.fillRect(x + cw * frac, y, 1.5, ch);
      }
      ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
      for (let fy = y + 6; fy < y + ch; fy += 7) {
        ctx.fillRect(x, fy, cw, 0.9);
      }
      ctx.fillStyle = '#d6dde6';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 9, y);
      ctx.lineTo(x, y + 9);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + cw, y + ch);
      ctx.lineTo(x + cw - 9, y + ch);
      ctx.lineTo(x + cw, y + ch - 9);
      ctx.fill();
    }
  }

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 1014, 1014);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  return { map, bumpMap, roughnessMap };
}

export function createBatteryCabinetTexture(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const [canvas, ctx] = makeCanvas(512, 512);
  const [bCanvas, bCtx] = makeCanvas(512, 512);
  ctx.fillStyle = '#c8d1dc';
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4200; i++) {
    const x = (i * 71) % 512;
    const y = (i * 193 + Math.floor(i / 7) * 19) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(15,23,42,0.03)' : 'rgba(255,255,255,0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  for (let x = 16; x < 496; x += 40) {
    ctx.fillStyle = 'rgba(15,23,42,0.12)';
    ctx.fillRect(x, 0, 8, 512);
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.fillRect(x + 8, 0, 4, 512);
    bCtx.fillStyle = '#4a4a4a';
    bCtx.fillRect(x, 0, 8, 512);
    bCtx.fillStyle = '#d4d4d4';
    bCtx.fillRect(x + 8, 0, 6, 512);
  }

  for (let y = 52; y < 188; y += 17) {
    ctx.fillStyle = '#111827';
    ctx.fillRect(52, y, 408, 8);
    bCtx.fillStyle = '#1e1e1e';
    bCtx.fillRect(52, y, 408, 9);
  }

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(216, 224, 240, 60);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 3;
  ctx.strokeRect(216, 224, 240, 60);
  ctx.fillStyle = '#f1f5f9';
  ctx.font = 'bold 21px monospace';
  ctx.fillText('BESS · LiFePO4', 234, 250);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '15px monospace';
  ctx.fillText('500 Wh · ±400 W SIM', 234, 272);

  ctx.fillStyle = '#f59e0b';
  for (let x = -40; x < 520; x += 42) {
    ctx.beginPath();
    ctx.moveTo(x, 452);
    ctx.lineTo(x + 21, 452);
    ctx.lineTo(x + 4, 482);
    ctx.lineTo(x - 17, 482);
    ctx.fill();
  }
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 448, 512, 4);
  ctx.fillRect(0, 482, 512, 4);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  return { map, bumpMap };
}
