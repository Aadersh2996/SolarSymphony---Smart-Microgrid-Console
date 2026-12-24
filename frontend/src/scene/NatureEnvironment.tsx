import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface NatureProps {
  elevationDeg: number;
  cloudCoveragePct: number;
  cloudDensity: number;
  windSpeedMs: number;
  windDirectionDeg: number;
  reducedMotion: boolean;
}

interface TreeSpec {
  x: number;
  z: number;
  scale: number;
  kind: 'pine' | 'broad';
  color: string;
  phase: number;
}

interface FlowerSpec {
  x: number;
  z: number;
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

function makeAsphaltRoadTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 256, 512);

  for (let i = 0; i < 4200; i++) {
    const x = (i * 53) % 256;
    const y = (i * 197 + Math.floor(i / 5) * 23) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(15,23,42,0.13)';
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = 'rgba(226,232,240,0.65)';
  ctx.fillRect(14, 0, 5, 512);
  ctx.fillRect(237, 0, 5, 512);

  ctx.fillStyle = '#facc15';
  for (let y = 18; y < 512; y += 72) {
    ctx.fillRect(124, y, 8, 38);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 7);
  return tex;
}

function makeGrassTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#3f7a38';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 7500; i++) {
    const x = (i * 71) % 512;
    const y = (i * 139 + Math.floor(i / 9) * 19) % 512;
    const pick = i % 4;
    ctx.fillStyle =
      pick === 0
        ? '#4c8e42'
        : pick === 1
        ? '#356a2f'
        : pick === 2
        ? '#5b9e4b'
        : '#2e5d2a';
    ctx.fillRect(x, y, 3 + (i % 3), 3 + (i % 2));
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(12, 12);
  return tex;
}

export const NatureEnvironment: React.FC<NatureProps> = ({
  elevationDeg,
  cloudCoveragePct,
  cloudDensity,
  windSpeedMs,
  windDirectionDeg,
  reducedMotion,
}) => {
  const roadTex = useMemo(() => makeAsphaltRoadTexture(), []);
  const grassTex = useMemo(() => makeGrassTexture(), []);
  const treeRefs = useRef<(THREE.Group | null)[]>([]);
  const bfRefs = useRef<(THREE.Group | null)[]>([]);
  const bfLeftRefs = useRef<(THREE.Mesh | null)[]>([]);
  const bfRightRefs = useRef<(THREE.Mesh | null)[]>([]);
  const beeRefs = useRef<(THREE.Group | null)[]>([]);
  const fireflyRef = useRef<THREE.Points | null>(null);

  const isStorm = cloudCoveragePct >= 88 && cloudDensity >= 0.85;
  const dayT = Math.max(0, Math.min(1, (elevationDeg + 2) / 22));
  const nightT = Math.max(0, Math.min(1, (-elevationDeg + 2) / 10));
  const goldenT = Math.max(0, 1 - Math.abs(elevationDeg - 7) / 14);
  const insectsActive = elevationDeg > -1 && !isStorm;
  const bollardsOn = elevationDeg < 7;

  const groundTint = useMemo(() => {
    const c = new THREE.Color('#27433a').lerp(new THREE.Color('#86b86f'), dayT * 0.88 + 0.12);
    if (goldenT > 0.1) c.lerp(new THREE.Color('#a39461'), goldenT * 0.42);
    if (nightT > 0.2) c.lerp(new THREE.Color('#21363d'), nightT * 0.65);
    return c;
  }, [dayT, goldenT, nightT]);

  const hillColor = useMemo(() => {
    const c = new THREE.Color('#1d3540').lerp(new THREE.Color('#4d7c49'), dayT * 0.88);
    if (goldenT > 0.1) c.lerp(new THREE.Color('#7c6a52'), goldenT * 0.35);
    return c;
  }, [dayT, goldenT]);

  const trees = useMemo<TreeSpec[]>(() => {
    const palette = ['#166534', '#15803d', '#1f6e3f', '#2d6a4f', '#3f6212', '#14532d'];
    const list: TreeSpec[] = [];
    const placements: [number, number, number, 'pine' | 'broad'][] = [
      [-7.6, -2.5, 1.15, 'pine'], [-9.4, -0.2, 1.32, 'broad'], [-8.2, 2.4, 1.05, 'pine'],
      [-10.8, -4.6, 1.4, 'broad'], [-7.9, -6.2, 1.25, 'pine'], [-12.2, 1.8, 1.2, 'pine'],
      [-6.8, -8.5, 1.35, 'broad'], [-9.8, -9.2, 1.5, 'pine'], [-13.5, -2.2, 1.38, 'broad'],
      [-7.2, 5.2, 0.96, 'broad'], [-9.6, 5.8, 1.18, 'pine'], [-11.8, -7.2, 1.45, 'pine'],
      [-4.2, -7.8, 1.22, 'pine'], [-1.8, -9.6, 1.35, 'broad'], [-14.2, -6.8, 1.55, 'pine'],
      [7.8, -2.2, 1.22, 'broad'], [9.6, 0.4, 1.3, 'pine'], [8.4, 3.0, 1.02, 'broad'],
      [10.8, -4.8, 1.42, 'pine'], [8.1, -6.4, 1.18, 'broad'], [12.4, 1.6, 1.28, 'pine'],
      [7.2, -8.8, 1.36, 'pine'], [10.4, -9.5, 1.48, 'broad'], [13.8, -2.6, 1.42, 'pine'],
      [7.4, 5.4, 0.98, 'pine'], [9.8, 6.2, 1.15, 'broad'], [11.9, -7.6, 1.44, 'broad'],
      [4.5, -8.2, 1.25, 'broad'], [2.2, -10.2, 1.4, 'pine'], [14.5, -7.0, 1.52, 'pine'],
      [-5.6, -5.8, 0.88, 'broad'], [5.9, -5.6, 0.92, 'pine'], [-11.4, 4.4, 1.24, 'broad'],
      [11.6, 4.2, 1.2, 'pine'],
    ];
    placements.forEach(([x, z, scale, kind], i) => {
      list.push({ x, z, scale, kind, color: palette[i % palette.length], phase: i * 0.77 });
    });
    return list;
  }, []);

  const flowers = useMemo<FlowerSpec[]>(() => {
    const colors = ['#f59e0b', '#f472b6', '#a78bfa', '#fef3c7', '#fb7185', '#38bdf8', '#facc15'];
    const patches: [number, number][] = [
      [-2.3, 3.8], [-2.9, 4.2], [-3.6, 3.6], [-4.4, 4.1], [-5.2, 3.5],
      [-5.8, 2.2], [-6.1, 1.1], [-5.9, -0.4], [-6.4, -1.8], [-5.4, -3.2],
      [2.3, 3.9], [3.0, 4.3], [3.8, 3.7], [4.6, 4.0], [5.5, 3.4],
      [6.1, 2.0], [6.4, 0.8], [6.2, -0.6], [6.6, -2.0], [5.7, -3.4],
      [-2.5, 5.2], [-3.4, 5.6], [-4.7, 5.3], [-2.1, 6.2],
      [2.6, 5.3], [3.5, 5.7], [4.8, 5.2], [2.2, 6.4],
    ];
    const list: FlowerSpec[] = [];
    patches.forEach(([px, pz], i) => {
      for (let k = 0; k < 2; k++) {
        const ang = i * 2.1 + k * 2.7;
        const rad = 0.25 + k * 0.22;
        list.push({
          x: px + Math.cos(ang) * rad,
          z: pz + Math.sin(ang) * rad,
          stemH: 0.22 + ((i + k) % 3) * 0.08,
          color: colors[(i * 2 + k) % colors.length],
          scale: 0.85 + ((i + k) % 4) * 0.14,
        });
      }
    });
    return list;
  }, []);

  const bfStates = useRef<ButterflySpec[]>(
    ['#f59e0b', '#38bdf8', '#f472b6', '#facc15', '#fb923c', '#a78bfa', '#34d399', '#fef08a'].map(
      (wingColor, i) => ({
        homeIdx: (i * 7) % 56,
        targetIdx: (i * 7 + 11) % 56,
        progress: (i * 0.13) % 1,
        sipTimer: i % 3 === 0 ? 1.2 : 0,
        wingColor,
        flapPhase: i * 1.1,
        speed: 0.16 + (i % 4) * 0.035,
        heightOffset: 0.28 + (i % 3) * 0.12,
      })
    )
  );

  const beeStates = useRef<BeeSpec[]>(
    Array.from({ length: 10 }).map((_, i) => ({
      flowerIdx: (i * 5 + 3) % 56,
      orbitPhase: i * 0.9,
      orbitR: 0.16 + (i % 3) * 0.05,
      bobPhase: i * 1.4,
      speed: 2.2 + (i % 4) * 0.45,
      switchTimer: 2.5 + (i % 5) * 1.1,
    }))
  );

  const fireflyGeom = useMemo(() => {
    const cnt = 95;
    const pos = new Float32Array(cnt * 3);
    for (let i = 0; i < cnt; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      pos[i * 3] = side * (2.6 + ((i * 37) % 100) / 10);
      pos[i * 3 + 1] = 0.35 + ((i * 19) % 100) / 36;
      pos[i * 3 + 2] = -6 + ((i * 71) % 140) / 10;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  useEffect(() => {
    return () => {
      roadTex.dispose();
      grassTex.dispose();
      fireflyGeom.dispose();
    };
  }, [roadTex, grassTex, fireflyGeom]);

  const hills = useMemo(
    () => [
      { x: -16, z: -20, r: 11.5, h: 4.6 },
      { x: -4, z: -24, r: 14.0, h: 5.2 },
      { x: 10, z: -21, r: 12.5, h: 4.8 },
      { x: 22, z: -15, r: 10.5, h: 4.2 },
      { x: -24, z: -12, r: 10.0, h: 3.9 },
    ],
    []
  );

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const windAmt = Math.min(0.08, 0.012 + windSpeedMs * 0.005);
    const wRad = (windDirectionDeg * Math.PI) / 180;

    if (!reducedMotion) {
      for (let i = 0; i < trees.length; i++) {
        const g = treeRefs.current[i];
        if (!g) continue;
        const sway = Math.sin(t * (1.2 + windSpeedMs * 0.08) + trees[i].phase) * windAmt;
        g.rotation.z = sway * Math.cos(wRad);
        g.rotation.x = sway * Math.sin(wRad);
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
          bf.position.set(fA.x, fA.stemH - 0.14 + Math.sin(t * 2.5 + i) * 0.02, fA.z);
        } else {
          st.progress += delta * st.speed;
          st.flapPhase += delta * 15.5;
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
            Math.max(fA.stemH, fB.stemH) -
            0.05 +
            Math.sin(u * Math.PI) * (0.65 + st.heightOffset) +
            Math.sin(t * 6 + i) * 0.06;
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
      const bx = fl.x + Math.cos(st.orbitPhase) * st.orbitR;
      const bz = fl.z + Math.sin(st.orbitPhase) * st.orbitR;
      const by = fl.stemH - 0.1 + Math.sin(st.bobPhase) * 0.05;
      bee.position.set(bx, by, bz);
      bee.rotation.y = -st.orbitPhase;
    }

    if (fireflyRef.current && !reducedMotion) {
      const arr = (fireflyRef.current.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] += Math.sin(t * 1.4 + i) * delta * 0.08;
      }
      fireflyRef.current.geometry.attributes.position.needsUpdate = true;
    }
  });

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.58, 0]} receiveShadow>
        <circleGeometry args={[56, 56]} />
        <meshStandardMaterial map={grassTex} color={groundTint} roughness={0.95} metalness={0.02} />
      </mesh>

      {hills.map((h, i) => (
        <mesh key={`hill-${i}`} position={[h.x, -1.65, h.z]} scale={[h.r, h.h, h.r * 0.72]}>
          <sphereGeometry args={[1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={hillColor} roughness={0.98} metalness={0.0} />
        </mesh>
      ))}

      <group position={[0, -0.545, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 7.6]} receiveShadow>
          <planeGeometry args={[2.55, 22]} />
          <meshStandardMaterial map={roadTex} roughness={0.86} metalness={0.06} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-1.42, 0.015, 7.6]} receiveShadow>
          <planeGeometry args={[0.26, 22]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.82} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[1.42, 0.015, 7.6]} receiveShadow>
          <planeGeometry args={[0.26, 22]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.82} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, Math.PI / 2]} position={[0, 0.004, 15.8]} receiveShadow>
          <planeGeometry args={[2.35, 36]} />
          <meshStandardMaterial map={roadTex} roughness={0.88} />
        </mesh>
        {[
          [-1.58, 5.2], [1.58, 5.2],
          [-1.58, 8.6], [1.58, 8.6],
        ].map(([bx, bz], i) => (
          <group key={`bollard-${i}`} position={[bx, 0, bz]}>
            <mesh position={[0, 0.28, 0]} castShadow>
              <cylinderGeometry args={[0.04, 0.05, 0.56, 8]} />
              <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.35} />
            </mesh>
            <mesh position={[0, 0.58, 0]}>
              <cylinderGeometry args={[0.045, 0.045, 0.08, 8]} />
              <meshStandardMaterial
                color={bollardsOn ? '#fef3c7' : '#64748b'}
                emissive={bollardsOn ? '#fde68a' : '#000000'}
                emissiveIntensity={bollardsOn ? 2.1 : 0}
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}
      </group>

      {trees.map((tr, i) => (
        <group
          key={`tree-${i}`}
          ref={(el) => {
            treeRefs.current[i] = el;
          }}
          position={[tr.x, -0.58, tr.z]}
          scale={tr.scale}
        >
          <mesh position={[0, 0.65, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.1, 0.16, 1.3, 7]} />
            <meshStandardMaterial color="#5c3a21" roughness={0.92} />
          </mesh>
          {tr.kind === 'pine' ? (
            <>
              <mesh position={[0, 1.55, 0]} castShadow>
                <coneGeometry args={[0.92, 1.5, 8]} />
                <meshStandardMaterial color={tr.color} roughness={0.86} />
              </mesh>
              <mesh position={[0, 2.35, 0]} castShadow>
                <coneGeometry args={[0.7, 1.25, 8]} />
                <meshStandardMaterial color={tr.color} roughness={0.86} />
              </mesh>
              <mesh position={[0, 3.05, 0]} castShadow>
                <coneGeometry args={[0.45, 0.95, 7]} />
                <meshStandardMaterial color="#22863a" roughness={0.86} />
              </mesh>
            </>
          ) : (
            <>
              <mesh position={[0, 1.75, 0]} castShadow>
                <dodecahedronGeometry args={[0.88, 1]} />
                <meshStandardMaterial color={tr.color} roughness={0.88} />
              </mesh>
              <mesh position={[0.42, 2.05, 0.2]} castShadow>
                <dodecahedronGeometry args={[0.56, 1]} />
                <meshStandardMaterial color="#2f855a" roughness={0.88} />
              </mesh>
              <mesh position={[-0.4, 1.95, -0.2]} castShadow>
                <dodecahedronGeometry args={[0.52, 1]} />
                <meshStandardMaterial color="#3f6212" roughness={0.88} />
              </mesh>
            </>
          )}
        </group>
      ))}

      {flowers.map((f, i) => (
        <group key={`fl-${i}`} position={[f.x, -0.58, f.z]} scale={f.scale}>
          <mesh position={[0, f.stemH / 2, 0]}>
            <cylinderGeometry args={[0.015, 0.02, f.stemH, 5]} />
            <meshStandardMaterial color="#15803d" roughness={0.9} />
          </mesh>
          <mesh position={[0, f.stemH + 0.02, 0]}>
            <cylinderGeometry args={[0.09, 0.04, 0.045, 6]} />
            <meshStandardMaterial
              color={f.color}
              emissive={nightT > 0.3 ? f.color : '#000000'}
              emissiveIntensity={nightT > 0.3 ? 0.22 : 0}
              roughness={0.6}
            />
          </mesh>
          <mesh position={[0, f.stemH + 0.05, 0]}>
            <sphereGeometry args={[0.036, 6, 6]} />
            <meshStandardMaterial color="#facc15" roughness={0.5} />
          </mesh>
        </group>
      ))}

      {bfStates.current.map((st, i) => (
        <group
          key={`bf-${i}`}
          ref={(el) => {
            bfRefs.current[i] = el;
          }}
          visible={insectsActive}
        >
          <mesh>
            <capsuleGeometry args={[0.014, 0.06, 4, 4]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
          <mesh
            ref={(el) => {
              bfLeftRefs.current[i] = el;
            }}
            position={[-0.045, 0, 0]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <circleGeometry args={[0.068, 6]} />
            <meshStandardMaterial
              color={st.wingColor}
              emissive={st.wingColor}
              emissiveIntensity={0.28}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh
            ref={(el) => {
              bfRightRefs.current[i] = el;
            }}
            position={[0.045, 0, 0]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <circleGeometry args={[0.068, 6]} />
            <meshStandardMaterial
              color={st.wingColor}
              emissive={st.wingColor}
              emissiveIntensity={0.28}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}

      {beeStates.current.map((_, i) => (
        <group
          key={`bee-${i}`}
          ref={(el) => {
            beeRefs.current[i] = el;
          }}
          visible={insectsActive}
        >
          <mesh>
            <sphereGeometry args={[0.032, 6, 6]} />
            <meshStandardMaterial color="#facc15" />
          </mesh>
          <mesh position={[0, 0, -0.025]}>
            <sphereGeometry args={[0.026, 6, 6]} />
            <meshStandardMaterial color="#18181b" />
          </mesh>
          <mesh position={[-0.03, 0.032, 0]} rotation={[0, 0, 0.5]}>
            <planeGeometry args={[0.045, 0.025]} />
            <meshBasicMaterial color="#e0f2fe" transparent opacity={0.75} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0.03, 0.032, 0]} rotation={[0, 0, -0.5]}>
            <planeGeometry args={[0.045, 0.025]} />
            <meshBasicMaterial color="#e0f2fe" transparent opacity={0.75} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}

      <points ref={fireflyRef} geometry={fireflyGeom}>
        <pointsMaterial
          color={nightT > 0.25 ? '#d9f99d' : '#fef9c3'}
          size={nightT > 0.25 ? 0.14 : 0.06}
          transparent
          opacity={nightT > 0.25 ? 0.85 : isStorm ? 0.0 : 0.35}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
};
