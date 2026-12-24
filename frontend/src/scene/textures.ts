import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createSolarPanelTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#071326';
  ctx.fillRect(0, 0, 512, 512);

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
      const jitter = ((r * 7 + c * 13) % 5) * 2;
      grad.addColorStop(0, `rgb(${12 + jitter}, ${34 + jitter}, ${78 + jitter})`);
      grad.addColorStop(0.5, `rgb(${18 + jitter}, ${50 + jitter}, ${106 + jitter})`);
      grad.addColorStop(1, `rgb(${10 + jitter}, ${28 + jitter}, ${66 + jitter})`);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, cw, ch);

      ctx.fillStyle = 'rgba(203, 213, 225, 0.35)';
      ctx.fillRect(x + cw * 0.25, y, 1.2, ch);
      ctx.fillRect(x + cw * 0.75, y, 1.2, ch);

      ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
      for (let fy = y + 4; fy < y + ch; fy += 5) {
        ctx.fillRect(x, fy, cw, 0.6);
      }

      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 4, y);
      ctx.lineTo(x, y + 4);
      ctx.fill();
    }
  }

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 5;
  ctx.strokeRect(2, 2, 508, 508);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createBuildingWallTexture(dark: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = dark ? '#2a3546' : '#e6ebf1';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6500; i++) {
    const x = (i * 73) % 512;
    const y = (i * 197 + Math.floor(i / 7) * 31) % 512;
    ctx.fillStyle = dark
      ? i % 2 === 0
        ? 'rgba(255,255,255,0.018)'
        : 'rgba(0,0,0,0.05)'
      : i % 2 === 0
        ? 'rgba(15,23,42,0.025)'
        : 'rgba(255,255,255,0.18)';
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = dark ? 'rgba(15, 23, 42, 0.55)' : 'rgba(100, 116, 139, 0.22)';
  ctx.lineWidth = 2;
  for (let y = 128; y < 512; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  for (let x = 128; x < 512; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

export function createGroundDeckTexture(dark: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = dark ? '#18212e' : '#d5dce5';
  ctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 64) {
    for (let x = 0; x < 512; x += 64) {
      const shade = ((x / 64 + y / 64) % 2 === 0 ? 0.025 : -0.015) * (dark ? 1 : 0.8);
      ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade})` : `rgba(0,0,0,${-shade})`;
      ctx.fillRect(x + 1, y + 1, 62, 62);
    }
  }

  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.12)' : 'rgba(71,85,105,0.16)';
  ctx.lineWidth = 1.5;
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

export function createBatteryLouverTexture(dark: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = dark ? '#1f2d3f' : '#cbd5e1';
  ctx.fillRect(0, 0, 256, 256);

  for (let x = 8; x < 248; x += 24) {
    ctx.fillStyle = dark ? 'rgba(0,0,0,0.28)' : 'rgba(15,23,42,0.08)';
    ctx.fillRect(x, 0, 5, 256);
    ctx.fillStyle = dark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.35)';
    ctx.fillRect(x + 5, 0, 3, 256);
  }

  for (let y = 30; y < 94; y += 9) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(28, y, 200, 4);
  }

  ctx.fillStyle = '#f59e0b';
  for (let x = -20; x < 260; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 226);
    ctx.lineTo(x + 12, 226);
    ctx.lineTo(x + 2, 242);
    ctx.lineTo(x - 10, 242);
    ctx.fill();
  }
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 224, 256, 2);
  ctx.fillRect(0, 242, 256, 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCloudSpriteTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  const puffs = [
    { x: 128, y: 124, r: 68, a: 0.52 },
    { x: 82, y: 138, r: 52, a: 0.44 },
    { x: 174, y: 138, r: 54, a: 0.44 },
    { x: 112, y: 98, r: 46, a: 0.38 },
    { x: 152, y: 102, r: 42, a: 0.36 },
  ];
  for (const p of puffs) {
    const g = ctx.createRadialGradient(p.x, p.y - p.r * 0.16, p.r * 0.08, p.x, p.y, p.r);
    g.addColorStop(0, `rgba(255, 255, 255, ${p.a})`);
    g.addColorStop(0.55, `rgba(241, 245, 249, ${p.a * 0.58})`);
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
  const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 128);
  g.addColorStop(0, 'rgba(255, 252, 235, 1.0)');
  g.addColorStop(0.18, 'rgba(255, 224, 150, 0.85)');
  g.addColorStop(0.45, 'rgba(251, 191, 36, 0.25)');
  g.addColorStop(1, 'rgba(251, 191, 36, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
