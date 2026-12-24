import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createAtmosphericParticleMaterial } from './energyShaders';
import { createLeafClusterTexture, loadPBRSet } from './pbrAssets';

interface NatureProps {
  elevationDeg: number;
  cloudCoveragePct: number;
  cloudDensity: number;
  windSpeedMs: number;
  windDirectionDeg: number;
  reducedMotion: boolean;
  grassCount?: number;
  particleCount?: number;
}

interface TreeSpec {
  x: number;
  z: number;
  y: number;
  scale: number;
  species: 'broad' | 'acacia' | 'pine';
  yaw: number;
  tint: string;
  phase: number;
  leanX: number;
  leanZ: number;
}

interface FlowerSpec {
  x: number;
  z: number;
  y: number;
  stemH: number;
  color: string;
  scale: number;
}

interface ButterflySpec {
  homeIdx: number;
  targetIdx: number;
  progress: number;
  sipTimer: number;
  wingColor: string;
  flapPhase: number;
  speed: number;
  heightOffset: number;
}

interface BeeSpec {
  flowerIdx: number;
  orbitPhase: number;
  orbitR: number;
  bobPhase: number;
  speed: number;
  switchTimer: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function seededNoise(x: number, z: number): number {
  return (
    Math.sin(x * 0.14 + 0.7) * Math.cos(z * 0.12 - 0.3) * 0.52 +
    Math.sin(x * 0.27 - z * 0.19) * 0.28 +
    Math.cos(x * 0.07 + z * 0.09 + 1.4) * 0.45
  );
}

export function terrainHeight(x: number, z: number): number {
  const baseY = -0.58;
  const padDx = Math.max(0, Math.abs(x) - 6.85);
  const padDz = Math.max(0, Math.abs(z + 0.2) - 4.3);
  const padDist = Math.hypot(padDx, padDz);
  const padMask = smoothstep(0.4, 3.8, padDist);

  const roadMask = z > -1.0 ? smoothstep(1.55, 3.4, Math.abs(x)) : 1;
  const crossMask = smoothstep(1.55, 3.4, Math.abs(z - 15.8));
  const flatMask = padMask * roadMask * crossMask;

  const ridge = Math.max(0, (-z - 10.5) * 0.13);
  const amph = Math.max(0, (Math.hypot(x, z) - 20) * 0.05);
  const undul = (seededNoise(x, z) * 0.55 + 0.25) + ridge * (0.72 + 0.2 * Math.sin(x * 0.11));
  return baseY + Math.max(0, undul + amph) * flatMask;
}

function makeRoadStripeOverlay(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 512);

  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.fillRect(14, 0, 6, 512);
  ctx.fillRect(236, 0, 6, 512);

  ctx.fillStyle = 'rgba(250, 204, 21, 0.88)';
  for (let y = 18; y < 512; y += 74) {
    ctx.fillRect(124, y, 8, 38);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 7);
  return tex;
}

export const NatureEnvironment: React.FC<NatureProps> = ({
  elevationDeg,
  cloudCoveragePct,
  cloudDensity,
  windSpeedMs,
  windDirectionDeg,
  reducedMotion,
  grassCount = 1500,
  particleCount = 100,
}) => {
  const grassPbr = useMemo(() => loadPBRSet('grass', 18, 18), []);
  const gravelPbr = useMemo(() => loadPBRSet('gravel', 7, 5), []);
  const asphaltPbr = useMemo(() => loadPBRSet('asphalt', 1, 7), []);
  const barkPbr = useMemo(() => loadPBRSet('bark', 1, 3), []);
  const rockPbr = useMemo(() => loadPBRSet('rock', 2, 2), []);
  const roadStripes = useMemo(() => makeRoadStripeOverlay(), []);

  const broadLeafTex = useMemo(() => createLeafClusterTexture('broad'), []);
  const acaciaLeafTex = useMemo(() => createLeafClusterTexture('acacia'), []);
  const pineLeafTex = useMemo(() => createLeafClusterTexture('pine'), []);

  const treeRefs = useRef<(THREE.Group | null)[]>([]);
  const bfRefs = useRef<(THREE.Group | null)[]>([]);
  const bfLeftRefs = useRef<(THREE.Mesh | null)[]>([]);
  const bfRightRefs = useRef<(THREE.Mesh | null)[]>([]);
  const beeRefs = useRef<(THREE.Group | null)[]>([]);
  const grassMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const fireflyRef = useRef<THREE.Points | null>(null);

  const isStorm = cloudCoveragePct >= 88 && cloudDensity >= 0.85;
  const isWet = cloudCoveragePct >= 78 && cloudDensity >= 0.78;
  const dayT = Math.max(0, Math.min(1, (elevationDeg + 2) / 22));
  const nightT = Math.max(0, Math.min(1, (-elevationDeg + 2) / 10));
  const goldenT = Math.max(0, 1 - Math.abs(elevationDeg - 7) / 14);
  const insectsActive = elevationDeg > -1 && !isStorm;
  const bollardsOn = elevationDeg < 7;

  const terrainGeom = useMemo(() => {
    const g = new THREE.PlaneGeometry(116, 116, 84, 84);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    const cLush = new THREE.Color('#6b8f56');
    const cDry = new THREE.Color('#8e9258');
    const cHumus = new THREE.Color('#4f573d');
    const cRock = new THREE.Color('#747066');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = terrainHeight(x, z);
      pos.setY(i, y);

      const hNorm = Math.max(0, Math.min(1, (y + 0.58) / 5.5));
      const patch = 0.5 + 0.5 * Math.sin(x * 0.22 + z * 0.17);
      tmp.copy(cLush).lerp(cDry, patch * 0.45 + hNorm * 0.28);
      if (Math.hypot(x, z + 3) > 8 && Math.hypot(x, z + 3) < 16) tmp.lerp(cHumus, 0.22);
      if (hNorm > 0.55) tmp.lerp(cRock, (hNorm - 0.55) * 0.72);
      col[i * 3] = tmp.r;
      col[i * 3 + 1] = tmp.g;
      col[i * 3 + 2] = tmp.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }, []);

  const grassBladeGeom = useMemo(() => {
    const g = new THREE.PlaneGeometry(0.11, 0.46, 1, 3);
    g.translate(0, 0.23, 0);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = y / 0.46;
      pos.setX(i, pos.getX(i) * (1 - t * 0.85));
      pos.setZ(i, t * t * 0.08);
    }
    g.computeVertexNormals();
    return g;
  }, []);

  const grassMat = useMemo(() => {
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uWind: { value: 0.18 },
        uWindDir: { value: new THREE.Vector2(0.8, 0.6) },
        uLight: { value: 1.0 },
        uColorLow: { value: new THREE.Color('#274721') },
        uColorHigh: { value: new THREE.Color('#7ca355') },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uWind;
        uniform vec2 uWindDir;
        varying float vH;
        void main() {
          vH = clamp(position.y / 0.46, 0.0, 1.0);
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          float gust = sin(uTime * (1.6 + uWind * 3.2) + wp.x * 0.45 + wp.z * 0.35);
          float sway = (0.04 + uWind * 0.28) * vH * vH * gust;
          wp.x += sway * uWindDir.x;
          wp.z += sway * uWindDir.y;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uColorLow;
        uniform vec3 uColorHigh;
        uniform float uLight;
        varying float vH;
        void main() {
          vec3 col = mix(uColorLow, uColorHigh, vH) * uLight;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    return m;
  }, []);

  const boulderGeoms = useMemo(() => {
    return [0, 1, 2].map((seed) => {
      const g = new THREE.IcosahedronGeometry(1, 2);
      const pos = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const n =
          1 +
          0.22 * Math.sin(vx * 3.1 + seed * 2.1) +
          0.18 * Math.cos(vy * 4.2 - seed * 1.4) +
          0.16 * Math.sin(vz * 3.7 + vx * 2.2);
        pos.setXYZ(i, vx * n, vy * n * 0.62, vz * n);
      }
      g.computeVertexNormals();
      return g;
    });
  }, []);

  const trees = useMemo<TreeSpec[]>(() => {
    const placements: [number, number, number, 'broad' | 'acacia' | 'pine'][] = [
      [-8.2, -2.6, 1.08, 'broad'], [-10.4, -0.1, 1.28, 'acacia'], [-8.7, 2.7, 0.96, 'pine'],
      [-11.8, -5.0, 1.38, 'broad'], [-8.4, -6.9, 1.22, 'pine'], [-13.4, 2.0, 1.18, 'acacia'],
      [-7.2, -9.2, 1.34, 'broad'], [-10.8, -10.0, 1.52, 'pine'], [-15.0, -2.5, 1.32, 'broad'],
      [-7.6, 5.6, 0.94, 'acacia'], [-10.4, 6.4, 1.16, 'pine'], [-12.6, -7.9, 1.44, 'broad'],
      [-4.4, -8.8, 1.26, 'pine'], [-1.4, -10.8, 1.42, 'broad'], [-16.2, -7.6, 1.55, 'pine'],
      [8.4, -2.4, 1.2, 'acacia'], [10.6, 0.5, 1.32, 'broad'], [8.9, 3.2, 0.98, 'pine'],
      [11.8, -5.2, 1.42, 'pine'], [8.6, -7.0, 1.18, 'broad'], [13.6, 1.8, 1.26, 'acacia'],
      [7.6, -9.4, 1.36, 'pine'], [11.2, -10.2, 1.5, 'broad'], [15.4, -3.0, 1.38, 'broad'],
      [7.9, 5.8, 0.96, 'pine'], [10.6, 6.8, 1.14, 'acacia'], [12.9, -8.2, 1.44, 'broad'],
      [4.8, -9.0, 1.28, 'broad'], [2.4, -11.4, 1.46, 'pine'], [-5.8, -13.2, 1.55, 'acacia'],
    ];
    const tints = ['#ffffff', '#dce8d5', '#e4ebd0', '#d2e2cc', '#edf0dc'];
    return placements.map(([x, z, scale, species], i) => ({
      x,
      z,
      y: terrainHeight(x, z),
      scale,
      species,
      yaw: (i * 2.39996) % (Math.PI * 2),
      tint: tints[i % tints.length],
      phase: i * 0.77,
      leanX: ((i % 5) - 2) * 0.025,
      leanZ: (((i * 3) % 5) - 2) * 0.025,
    }));
  }, []);

  const trunkGeoms = useMemo(() => {
    return [0, 1, 2].map((variant) => {
      const bend = (variant - 1) * 0.16;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.08, 0),
        new THREE.Vector3(bend * 0.5, 0.85, bend * 0.25),
        new THREE.Vector3(bend, 1.8, -bend * 0.3),
        new THREE.Vector3(bend * 0.4, 2.7, bend * 0.15),
      ]);
      return new THREE.TubeGeometry(curve, 12, 0.13, 8, false);
    });
  }, []);

  const boulders = useMemo(
    () => [
      { x: -7.1, z: 3.4, s: 0.48, r: 0.4, g: 0 },
      { x: -7.6, z: 2.8, s: 0.3, r: 1.8, g: 1 },
      { x: 7.3, z: 2.9, s: 0.56, r: 2.2, g: 2 },
      { x: 7.9, z: 2.2, s: 0.32, r: 0.8, g: 0 },
      { x: -5.6, z: -5.4, s: 0.62, r: 1.2, g: 1 },
      { x: 5.8, z: -5.8, s: 0.58, r: 2.9, g: 2 },
      { x: -3.2, z: 6.8, s: 0.36, r: 0.5, g: 0 },
      { x: 3.4, z: 7.2, s: 0.42, r: 1.9, g: 1 },
    ],
    []
  );

  const shrubs = useMemo(
    () => [
      [-7.2, 1.2, 0.8], [-7.4, -1.0, 0.9], [-6.6, -4.4, 1.05], [-4.5, -5.2, 0.88],
      [7.4, 1.0, 0.86], [7.5, -1.4, 0.92], [6.8, -4.6, 1.02], [4.6, -5.2, 0.9],
      [-2.8, 5.2, 0.72], [2.8, 5.0, 0.76], [-5.4, 4.8, 0.85], [5.4, 4.9, 0.88],
    ],
    []
  );

  const flowers = useMemo<FlowerSpec[]>(() => {
    const colors = ['#f59e0b', '#f472b6', '#c084fc', '#fef3c7', '#fb7185', '#facc15'];
    const patches: [number, number][] = [
      [-2.3, 4.4], [-3.0, 4.8], [-3.8, 4.3], [-4.6, 4.8], [-5.8, 3.6],
      [-6.8, 0.2], [-6.9, -2.0], [2.3, 4.4], [3.1, 4.9], [4.0, 4.4],
      [5.0, 4.7], [6.2, 3.6], [7.0, 0.4], [6.8, -1.8],
      [-2.6, 5.9], [-3.9, 6.4], [2.7, 5.9], [4.0, 6.5],
    ];
    const list: FlowerSpec[] = [];
    patches.forEach(([px, pz], i) => {
      for (let k = 0; k < 2; k++) {
        const ang = i * 2.1 + k * 2.7;
        const rad = 0.22 + k * 0.2;
        const x = px + Math.cos(ang) * rad;
        const z = pz + Math.sin(ang) * rad;
        list.push({
          x,
          z,
          y: terrainHeight(x, z),
          stemH: 0.2 + ((i + k) % 3) * 0.08,
          color: colors[(i * 2 + k) % colors.length],
          scale: 0.82 + ((i + k) % 4) * 0.14,
        });
      }
    });
    return list;
  }, []);

  const bfStates = useRef<ButterflySpec[]>(
    ['#f59e0b', '#38bdf8', '#f472b6', '#facc15', '#fb923c', '#a78bfa'].map((wingColor, i) => ({
      homeIdx: (i * 5) % 36,
      targetIdx: (i * 5 + 9) % 36,
      progress: (i * 0.16) % 1,
      sipTimer: i % 2 === 0 ? 1.0 : 0,
      wingColor,
      flapPhase: i * 1.1,
      speed: 0.15 + (i % 4) * 0.03,
      heightOffset: 0.28 + (i % 3) * 0.12,
    }))
  );

  const beeStates = useRef<BeeSpec[]>(
    Array.from({ length: 8 }).map((_, i) => ({
      flowerIdx: (i * 4 + 2) % 36,
      orbitPhase: i * 0.9,
      orbitR: 0.16 + (i % 3) * 0.05,
      bobPhase: i * 1.4,
      speed: 2.2 + (i % 4) * 0.4,
      switchTimer: 2.4 + (i % 4) * 1.0,
    }))
  );

  const fireflyGeom = useMemo(() => {
    const cnt = Math.max(0, particleCount);
    const pos = new Float32Array(cnt * 3);
    const phase = new Float32Array(cnt);
    for (let i = 0; i < cnt; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (2.8 + ((i * 37) % 110) / 10);
      const z = -6 + ((i * 71) % 150) / 10;
      pos[i * 3] = x;
      pos[i * 3 + 1] = terrainHeight(x, z) + 0.45 + ((i * 19) % 100) / 40;
      pos[i * 3 + 2] = z;
      phase[i] = i * 0.618 * Math.PI * 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    return g;
  }, [particleCount]);

  const fireflyMat = useMemo(() => createAtmosphericParticleMaterial(), []);

  useEffect(() => {
    const mesh = grassMeshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    let placed = 0;
    let attempt = 0;
    while (placed < grassCount && attempt < grassCount * 6) {
      attempt++;
      const a = ((attempt * 2.39996) % (Math.PI * 2));
      const r = 4.6 + Math.sqrt(((attempt * 0.6180339887) % 1)) * 18.5;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (Math.abs(x) < 6.7 && Math.abs(z + 0.2) < 4.2) continue;
      if (z > -0.8 && Math.abs(x) < 1.8) continue;
      if (Math.abs(z - 15.8) < 1.7) continue;
      const y = terrainHeight(x, z);
      dummy.position.set(x, y - 0.03, z);
      dummy.rotation.set(0, ((attempt * 1.7) % (Math.PI * 2)), ((attempt % 7) - 3) * 0.08);
      const s = 0.65 + ((attempt * 13) % 10) * 0.095;
      dummy.scale.set(s, s * (0.85 + (attempt % 5) * 0.12), s);
      dummy.updateMatrix();
      mesh.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [grassCount]);

  useEffect(() => {
    return () => {
      grassPbr.dispose();
      gravelPbr.dispose();
      asphaltPbr.dispose();
      barkPbr.dispose();
      rockPbr.dispose();
      roadStripes.dispose();
      broadLeafTex.dispose();
      acaciaLeafTex.dispose();
      pineLeafTex.dispose();
      terrainGeom.dispose();
      grassBladeGeom.dispose();
      grassMat.dispose();
      boulderGeoms.forEach((b) => b.dispose());
      trunkGeoms.forEach((t) => t.dispose());
      fireflyGeom.dispose();
      fireflyMat.dispose();
    };
  }, [
    grassPbr, gravelPbr, asphaltPbr, barkPbr, rockPbr, roadStripes,
    broadLeafTex, acaciaLeafTex, pineLeafTex,
    terrainGeom, grassBladeGeom, grassMat, boulderGeoms, trunkGeoms,
    fireflyGeom, fireflyMat,
  ]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const windAmt = Math.min(0.065, 0.008 + windSpeedMs * 0.004);
    const wRad = (windDirectionDeg * Math.PI) / 180;

    grassMat.uniforms.uTime.value = reducedMotion ? 0 : t;
    grassMat.uniforms.uWind.value = Math.min(1.0, windSpeedMs / 16);
    grassMat.uniforms.uWindDir.value.set(Math.cos(wRad), Math.sin(wRad));
    grassMat.uniforms.uLight.value = Math.max(0.26, 0.34 + dayT * 0.72 + goldenT * 0.12 - (isStorm ? 0.2 : 0));

    if (!reducedMotion) {
      for (let i = 0; i < trees.length; i++) {
        const g = treeRefs.current[i];
        if (!g) continue;
        const sway = Math.sin(t * (1.05 + windSpeedMs * 0.07) + trees[i].phase) * windAmt;
        g.rotation.z = trees[i].leanZ + sway * Math.cos(wRad);
        g.rotation.x = trees[i].leanX + sway * Math.sin(wRad);
      }
    }

    for (let i = 0; i < bfStates.current.length; i++) {
      const bf = bfRefs.current[i];
      const st = bfStates.current[i];
      if (!bf) continue;
      bf.visible = insectsActive;
      if (!insectsActive) continue;
      const fA = flowers[st.homeIdx % flowers.length];
      const fB = flowers[st.targetIdx % flowers.length];

      if (!reducedMotion) {
        if (st.sipTimer > 0) {
          st.sipTimer -= delta;
          st.flapPhase += delta * 5.2;
          bf.position.set(fA.x, fA.y + fA.stemH + 0.05 + Math.sin(t * 2.5 + i) * 0.02, fA.z);
        } else {
          st.progress += delta * st.speed;
          st.flapPhase += delta * 15.0;
          if (st.progress >= 1) {
            st.progress = 0;
            st.homeIdx = st.targetIdx;
            st.targetIdx = (st.targetIdx + 7 + (i % 5)) % flowers.length;
            st.sipTimer = 1.6 + (i % 3) * 0.65;
          }
          const u = st.progress;
          const ease = u * u * (3 - 2 * u);
          const x = THREE.MathUtils.lerp(fA.x, fB.x, ease) + Math.sin(u * Math.PI * 2) * 0.35;
          const z = THREE.MathUtils.lerp(fA.z, fB.z, ease) + Math.cos(u * Math.PI * 2) * 0.25;
          const y =
            Math.max(fA.y + fA.stemH, fB.y + fB.stemH) +
            Math.sin(u * Math.PI) * (0.62 + st.heightOffset) +
            Math.sin(t * 6 + i) * 0.05;
          bf.position.set(x, y, z);
          bf.rotation.y = Math.atan2(fB.x - fA.x, fB.z - fA.z);
        }
      }
      const flap = Math.sin(st.flapPhase) * (st.sipTimer > 0 ? 0.38 : 0.92);
      if (bfLeftRefs.current[i]) bfLeftRefs.current[i]!.rotation.z = flap;
      if (bfRightRefs.current[i]) bfRightRefs.current[i]!.rotation.z = -flap;
    }

    for (let i = 0; i < beeStates.current.length; i++) {
      const bee = beeRefs.current[i];
      const st = beeStates.current[i];
      if (!bee) continue;
      bee.visible = insectsActive;
      if (!insectsActive) continue;
      const fl = flowers[st.flowerIdx % flowers.length];
      if (!reducedMotion) {
        st.orbitPhase += delta * st.speed;
        st.bobPhase += delta * 9.0;
        st.switchTimer -= delta;
        if (st.switchTimer <= 0) {
          st.flowerIdx = (st.flowerIdx + 3 + (i % 7)) % flowers.length;
          st.switchTimer = 2.4 + (i % 4) * 0.9;
        }
      }
      bee.position.set(
        fl.x + Math.cos(st.orbitPhase) * st.orbitR,
        fl.y + fl.stemH + 0.05 + Math.sin(st.bobPhase) * 0.05,
        fl.z + Math.sin(st.orbitPhase) * st.orbitR
      );
      bee.rotation.y = -st.orbitPhase;
    }

    fireflyMat.uniforms.uTime.value = reducedMotion ? 0 : t;
    fireflyMat.uniforms.uColor.value.set(nightT > 0.25 ? '#d9f99d' : '#fef9c3');
    fireflyMat.uniforms.uSize.value = nightT > 0.25 ? 5.6 : 2.6;
    fireflyMat.uniforms.uOpacity.value = nightT > 0.25 ? 0.92 : isStorm ? 0.0 : 0.38;
  });

  const foliageCards = useMemo(
    () => [
      { pos: [0, 2.75, 0], rot: [0, 0, 0], s: 2.35 },
      { pos: [0.6, 2.45, 0.35], rot: [0.22, 1.1, 0.14], s: 1.95 },
      { pos: [-0.55, 2.55, -0.3], rot: [-0.2, 2.2, -0.1], s: 2.0 },
      { pos: [0.1, 3.15, -0.2], rot: [0.55, 0.6, 0.2], s: 1.75 },
      { pos: [-0.25, 2.3, 0.55], rot: [-0.3, 3.1, 0.1], s: 1.8 },
    ],
    []
  );

  return (
    <group>
      <mesh geometry={terrainGeom} receiveShadow>
        <meshStandardMaterial
          map={grassPbr.map}
          normalMap={grassPbr.normalMap}
          normalScale={new THREE.Vector2(0.85, 0.85)}
          roughnessMap={grassPbr.roughnessMap}
          roughness={isWet ? 0.52 : 0.96}
          metalness={isWet ? 0.08 : 0.0}
          vertexColors
        />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.562, -0.2]} receiveShadow>
        <planeGeometry args={[14.8, 9.5]} />
        <meshStandardMaterial
          map={gravelPbr.map}
          normalMap={gravelPbr.normalMap}
          roughnessMap={gravelPbr.roughnessMap}
          roughness={isWet ? 0.45 : 0.94}
          metalness={isWet ? 0.08 : 0.0}
          color={isWet ? '#8e969e' : '#c6c9cb'}
        />
      </mesh>

      <group position={[0, -0.545, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 9.2]} receiveShadow>
          <planeGeometry args={[2.65, 22]} />
          <meshStandardMaterial
            map={asphaltPbr.map}
            normalMap={asphaltPbr.normalMap}
            normalScale={new THREE.Vector2(0.9, 0.9)}
            roughnessMap={asphaltPbr.roughnessMap}
            roughness={isWet ? 0.28 : 0.88}
            metalness={isWet ? 0.24 : 0.04}
            color={isWet ? '#64748b' : '#cbd5e1'}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 9.2]}>
          <planeGeometry args={[2.65, 22]} />
          <meshBasicMaterial map={roadStripes} transparent opacity={0.9} depthWrite={false} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-1.46, 0.025, 9.2]} receiveShadow>
          <boxGeometry args={[0.24, 22, 0.06]} />
          <meshStandardMaterial color="#9aa3ad" roughness={isWet ? 0.45 : 0.88} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[1.46, 0.025, 9.2]} receiveShadow>
          <boxGeometry args={[0.24, 22, 0.06]} />
          <meshStandardMaterial color="#9aa3ad" roughness={isWet ? 0.45 : 0.88} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, Math.PI / 2]} position={[0, 0.002, 15.8]} receiveShadow>
          <planeGeometry args={[2.45, 38]} />
          <meshStandardMaterial
            map={asphaltPbr.map}
            normalMap={asphaltPbr.normalMap}
            roughnessMap={asphaltPbr.roughnessMap}
            roughness={isWet ? 0.28 : 0.88}
            metalness={isWet ? 0.2 : 0.04}
          />
        </mesh>

        {[
          [-1.56, 5.2], [1.56, 5.2],
          [-1.56, 8.8], [1.56, 8.8],
        ].map(([bx, bz], i) => (
          <group key={`bollard-${i}`} position={[bx, 0, bz]}>
            <mesh position={[0, 0.28, 0]} castShadow>
              <cylinderGeometry args={[0.042, 0.052, 0.56, 10]} />
              <meshStandardMaterial color="#1f2937" metalness={0.76} roughness={0.32} />
            </mesh>
            <mesh position={[0, 0.58, 0]}>
              <cylinderGeometry args={[0.044, 0.044, 0.09, 10]} />
              <meshStandardMaterial
                color={bollardsOn ? '#fef3c7' : '#64748b'}
                emissive={bollardsOn ? '#fde68a' : '#000000'}
                emissiveIntensity={bollardsOn ? 2.0 : 0}
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}
      </group>

      <instancedMesh ref={grassMeshRef} args={[grassBladeGeom, grassMat, grassCount]} frustumCulled={false} />

      {trees.map((tr, i) => {
        const tex = tr.species === 'pine' ? pineLeafTex : tr.species === 'acacia' ? acaciaLeafTex : broadLeafTex;
        return (
          <group
            key={`tree-${i}`}
            ref={(el) => {
              treeRefs.current[i] = el;
            }}
            position={[tr.x, tr.y, tr.z]}
            rotation={[tr.leanX, tr.yaw, tr.leanZ]}
            scale={tr.scale}
          >
            <mesh geometry={trunkGeoms[i % trunkGeoms.length]} castShadow receiveShadow>
              <meshStandardMaterial
                map={barkPbr.map}
                normalMap={barkPbr.normalMap}
                roughnessMap={barkPbr.roughnessMap}
                roughness={0.96}
                color="#8c7a69"
              />
            </mesh>
            {[0, 1, 2].map((bi) => {
              const ang = bi * 2.1 + 0.4;
              return (
                <mesh
                  key={`br-${bi}`}
                  position={[Math.cos(ang) * 0.28, 1.65 + bi * 0.24, Math.sin(ang) * 0.28]}
                  rotation={[Math.sin(ang) * 0.72, 0, -Math.cos(ang) * 0.72]}
                  castShadow
                >
                  <cylinderGeometry args={[0.025, 0.06, 1.05, 6]} />
                  <meshStandardMaterial map={barkPbr.map} roughness={0.96} color="#7f6d5c" />
                </mesh>
              );
            })}
            {tr.species === 'pine'
              ? [0, 1, 2, 3].map((li) => (
                  <group key={`pf-${li}`} position={[0, 1.45 + li * 0.65, 0]} rotation={[0, li * 0.9, 0]}>
                    {[0, Math.PI / 2, Math.PI / 4].map((ry, pi) => (
                      <mesh key={pi} rotation={[0, ry, 0]} castShadow>
                        <planeGeometry args={[2.35 - li * 0.36, 1.85 - li * 0.24]} />
                        <meshStandardMaterial
                          map={tex}
                          alphaTest={0.38}
                          side={THREE.DoubleSide}
                          roughness={0.86}
                          color={tr.tint}
                        />
                      </mesh>
                    ))}
                  </group>
                ))
              : foliageCards.map((fc, ci) => (
                  <mesh
                    key={`fc-${ci}`}
                    position={fc.pos as [number, number, number]}
                    rotation={[fc.rot[0], fc.rot[1] + i * 0.5, fc.rot[2]]}
                    castShadow
                  >
                    <planeGeometry args={[tr.species === 'acacia' ? fc.s * 1.2 : fc.s, tr.species === 'acacia' ? fc.s * 0.76 : fc.s]} />
                    <meshStandardMaterial
                      map={tex}
                      alphaTest={0.4}
                      side={THREE.DoubleSide}
                      roughness={0.85}
                      color={tr.tint}
                    />
                  </mesh>
                ))}
          </group>
        );
      })}

      {shrubs.map(([sx, sz, ss], i) => (
        <group key={`shb-${i}`} position={[sx, terrainHeight(sx, sz) + 0.32 * ss, sz]} scale={ss}>
          {[0, 1.05, 2.1].map((ry) => (
            <mesh key={ry} rotation={[0.18, ry + i, 0]} castShadow>
              <planeGeometry args={[1.15, 0.92]} />
              <meshStandardMaterial
                map={i % 2 === 0 ? broadLeafTex : acaciaLeafTex}
                alphaTest={0.42}
                side={THREE.DoubleSide}
                roughness={0.88}
                color="#dce6cf"
              />
            </mesh>
          ))}
        </group>
      ))}

      {boulders.map((b, i) => (
        <mesh
          key={`bldr-${i}`}
          geometry={boulderGeoms[b.g]}
          position={[b.x, terrainHeight(b.x, b.z) + b.s * 0.16, b.z]}
          rotation={[0.2, b.r, 0.1]}
          scale={b.s}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            map={rockPbr.map}
            normalMap={rockPbr.normalMap}
            roughnessMap={rockPbr.roughnessMap}
            roughness={isWet ? 0.42 : 0.92}
            metalness={isWet ? 0.08 : 0.0}
          />
        </mesh>
      ))}

      {flowers.map((f, i) => (
        <group key={`fl-${i}`} position={[f.x, f.y, f.z]} scale={f.scale}>
          <mesh position={[0, f.stemH / 2, 0]}>
            <cylinderGeometry args={[0.012, 0.016, f.stemH, 5]} />
            <meshStandardMaterial color="#1f5e24" roughness={0.9} />
          </mesh>
          <mesh position={[0, f.stemH + 0.02, 0]}>
            <cylinderGeometry args={[0.085, 0.036, 0.04, 6]} />
            <meshStandardMaterial color={f.color} roughness={0.62} />
          </mesh>
          <mesh position={[0, f.stemH + 0.048, 0]}>
            <sphereGeometry args={[0.032, 6, 6]} />
            <meshStandardMaterial color="#facc15" roughness={0.5} />
          </mesh>
        </group>
      ))}

      {bfStates.current.map((st, i) => (
        <group key={`bf-${i}`} ref={(el) => { bfRefs.current[i] = el; }} visible={insectsActive}>
          <mesh>
            <capsuleGeometry args={[0.013, 0.055, 4, 4]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
          <mesh ref={(el) => { bfLeftRefs.current[i] = el; }} position={[-0.042, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.062, 6]} />
            <meshStandardMaterial color={st.wingColor} side={THREE.DoubleSide} roughness={0.4} />
          </mesh>
          <mesh ref={(el) => { bfRightRefs.current[i] = el; }} position={[0.042, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.062, 6]} />
            <meshStandardMaterial color={st.wingColor} side={THREE.DoubleSide} roughness={0.4} />
          </mesh>
        </group>
      ))}

      {beeStates.current.map((_, i) => (
        <group key={`bee-${i}`} ref={(el) => { beeRefs.current[i] = el; }} visible={insectsActive}>
          <mesh><sphereGeometry args={[0.03, 6, 6]} /><meshStandardMaterial color="#facc15" /></mesh>
          <mesh position={[0, 0, -0.024]}><sphereGeometry args={[0.024, 6, 6]} /><meshStandardMaterial color="#18181b" /></mesh>
          <mesh position={[-0.028, 0.03, 0]} rotation={[0, 0, 0.5]}><planeGeometry args={[0.042, 0.022]} /><meshBasicMaterial color="#e0f2fe" transparent opacity={0.72} side={THREE.DoubleSide} /></mesh>
          <mesh position={[0.028, 0.03, 0]} rotation={[0, 0, -0.5]}><planeGeometry args={[0.042, 0.022]} /><meshBasicMaterial color="#e0f2fe" transparent opacity={0.72} side={THREE.DoubleSide} /></mesh>
        </group>
      ))}

      <points ref={fireflyRef} geometry={fireflyGeom} material={fireflyMat} />
    </group>
  );
};
