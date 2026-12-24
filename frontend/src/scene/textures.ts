import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createSolarPanelTexture(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const [canvas, ctx] = makeCanvas(512, 512);
  const [bCanvas, bCtx] = makeCanvas(512, 512);
  ctx.fillStyle = '#061124';
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, 512, 512);

  const cols = 6;
  const rows = 10;
  const pad = 6;
  const cw = (512 - pad * (cols + 1)) / cols;
  const ch = (512 - pad * (rows + 1)) / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = pad + c * (cw + pad);
      const y = pad + r * (ch + pad);
      const grad = ctx.createLinearGradient(x, y, x + cw, y + ch);
      const j = ((r * 7 + c * 13) % 5) * 2;
      grad.addColorStop(0, `rgb(${10 + j}, ${30 + j}, ${74 + j})`);
      grad.addColorStop(0.45, `rgb(${17 + j}, ${52 + j}, ${112 + j})`);
      grad.addColorStop(1, `rgb(${8 + j}, ${26 + j}, ${64 + j})`);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, cw, ch);

      bCtx.fillStyle = '#c8c8c8';
      bCtx.fillRect(x, y, cw, ch);

      ctx.fillStyle = 'rgba(226, 232, 240, 0.36)';
      for (const frac of [0.16, 0.33, 0.5, 0.67, 0.84]) {
        ctx.fillRect(x + cw * frac, y, 0.9, ch);
      }

      ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
      for (let fy = y + 3; fy < y + ch; fy += 4) {
        ctx.fillRect(x, fy, cw, 0.55);
      }

      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 4.5, y);
      ctx.lineTo(x, y + 4.5);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + cw, y + ch);
      ctx.lineTo(x + cw - 4.5, y + ch);
      ctx.lineTo(x + cw, y + ch - 4.5);
      ctx.fill();
    }
  }

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 506, 506);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.anisotropy = 4;
  return { map, bumpMap };
}

export function createBuildingWallTexture(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const [canvas, ctx] = makeCanvas(512, 512);
  const [bCanvas, bCtx] = makeCanvas(512, 512);

  ctx.fillStyle = '#e8edf2';
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#a0a0a0';
  bCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 8200; i++) {
    const x = (i * 73) % 512;
    const y = (i * 197 + Math.floor(i / 7) * 31) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(15,23,42,0.028)' : 'rgba(255,255,255,0.20)';
    ctx.fillRect(x, y, 2, 2);
    bCtx.fillStyle = i % 2 === 0 ? '#929292' : '#adadad';
    bCtx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = 'rgba(71, 85, 105, 0.24)';
  ctx.lineWidth = 2;
  bCtx.strokeStyle = '#404040';
  bCtx.lineWidth = 3;
  for (let y = 128; y < 512; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(512, y);
    bCtx.stroke();
  }
  for (let x = 128; x < 512; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, 512);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 1);

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 1);
  return { map, bumpMap };
}

export function createGroundDeckTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#d3dbe4';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6000; i++) {
    const x = (i * 41) % 512;
    const y = (i * 151 + Math.floor(i / 6) * 29) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(15,23,42,0.032)' : 'rgba(255,255,255,0.12)';
    ctx.fillRect(x, y, 2, 2);
  }

  for (let y = 0; y < 512; y += 64) {
    for (let x = 0; x < 512; x += 64) {
      const shade = (x / 64 + y / 64) % 2 === 0 ? 0.022 : -0.015;
      ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade})` : `rgba(15,23,42,${-shade})`;
      ctx.fillRect(x + 1, y + 1, 62, 62);
    }
  }

  ctx.strokeStyle = 'rgba(51, 65, 85, 0.20)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  return tex;
}

export function createBatteryLouverTexture(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const [canvas, ctx] = makeCanvas(256, 256);
  const [bCanvas, bCtx] = makeCanvas(256, 256);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(0, 0, 256, 256);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, 256, 256);

  for (let x = 8; x < 248; x += 22) {
    ctx.fillStyle = 'rgba(15,23,42,0.10)';
    ctx.fillRect(x, 0, 5, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.40)';
    ctx.fillRect(x + 5, 0, 3, 256);
    bCtx.fillStyle = '#505050';
    bCtx.fillRect(x, 0, 5, 256);
    bCtx.fillStyle = '#d0d0d0';
    bCtx.fillRect(x + 5, 0, 4, 256);
  }

  for (let y = 26; y < 94; y += 9) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(26, y, 204, 4.5);
    bCtx.fillStyle = '#202020';
    bCtx.fillRect(26, y, 204, 5);
  }

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(104, 114, 128, 30);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 12px monospace';
  ctx.fillText('LiFePO4 · 500 Wh', 112, 133);

  ctx.fillStyle = '#f59e0b';
  for (let x = -20; x < 260; x += 22) {
    ctx.beginPath();
    ctx.moveTo(x, 224);
    ctx.lineTo(x + 11, 224);
    ctx.lineTo(x + 2, 240);
    ctx.lineTo(x - 9, 240);
    ctx.fill();
  }
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 222, 256, 2);
  ctx.fillRect(0, 240, 256, 2);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bCanvas);
  return { map, bumpMap };
}

export function createCloudSpriteTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  const puffs = [
    { x: 128, y: 124, r: 72, a: 0.56 },
    { x: 78, y: 140, r: 54, a: 0.46 },
    { x: 178, y: 138, r: 56, a: 0.46 },
    { x: 112, y: 94, r: 48, a: 0.42 },
    { x: 156, y: 100, r: 44, a: 0.38 },
  ];
  for (const p of puffs) {
    const g = ctx.createRadialGradient(p.x, p.y - p.r * 0.18, p.r * 0.08, p.x, p.y, p.r);
    g.addColorStop(0, `rgba(255, 255, 255, ${p.a})`);
    g.addColorStop(0.54, `rgba(241, 245, 249, ${p.a * 0.62})`);
    g.addColorStop(1, 'rgba(226, 232, 240, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSunGlowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 5, 128, 128, 128);
  g.addColorStop(0, 'rgba(255, 253, 240, 1.0)');
  g.addColorStop(0.16, 'rgba(255, 224, 148, 0.88)');
  g.addColorStop(0.42, 'rgba(251, 191, 36, 0.26)');
  g.addColorStop(0.75, 'rgba(251, 191, 36, 0.06)');
  g.addColorStop(1, 'rgba(251, 191, 36, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
