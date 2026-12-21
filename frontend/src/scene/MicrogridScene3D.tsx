import React, { useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, ContactShadows, RoundedBox, Text } from '@react-three/drei';
import * as THREE from 'three';
import type { StepRow } from '../services/types';
import { MicrogridSchematic2D } from './MicrogridSchematic2D';

interface SceneProps {
  step: StepRow | null;
  selectedNode: string | null;
  onSelectNode: (node: string) => void;
  reducedMotion?: boolean;
  dark?: boolean;
}

class WebGLErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function FlowParticles({
  start,
  end,
  powerW,
  color,
  reverse = false,
  reducedMotion = false,
}: {
  start: [number, number, number];
  end: [number, number, number];
  powerW: number;
  color: string;
  reverse?: boolean;
  reducedMotion?: boolean;
}) {
  const count = 6;
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const phase = useRef(0);

  const curve = useMemo(() => {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const mid = a.clone().lerp(b, 0.5);
    mid.y = Math.max(a.y, b.y) + 0.35;
    return new THREE.QuadraticBezierCurve3(a, mid, b);
  }, [start, end]);

  const tubeGeom = useMemo(() => new THREE.TubeGeometry(curve, 24, 0.032, 8, false), [curve]);

  useFrame((_, delta) => {
    const absP = Math.abs(powerW);
    if (!reducedMotion && absP > 1) {
      const speed = Math.min(1.6, 0.25 + absP / 280);
      phase.current = (phase.current + delta * speed) % 1;
    }
    for (let i = 0; i < count; i++) {
      const m = refs.current[i];
      if (!m) continue;
      if (absP <= 1) {
        m.visible = false;
        continue;
      }
      m.visible = true;
      let t = (phase.current + i / count) % 1;
      if (reverse) t = 1 - t;
      const p = curve.getPoint(t);
      m.position.copy(p);
    }
  });

  const active = Math.abs(powerW) > 1;
  return (
    <group>
      <mesh geometry={tubeGeom}>
        <meshStandardMaterial
          color={active ? color : '#334155'}
          emissive={active ? color : '#000000'}
          emissiveIntensity={active ? 0.35 : 0}
          roughness={0.4}
          transparent
          opacity={active ? 0.65 : 0.28}
        />
      </mesh>
      {Array.from({ length: count }).map((_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
        >
          <sphereGeometry args={[0.075, 10, 10]} />
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={1.6}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}

function MicrogridRig({ step, selectedNode, onSelectNode, reducedMotion, dark }: SceneProps) {
  const pvW = step?.pv_w ?? 0;
  const loadW = step?.load_w ?? 0;
  const batW = step?.applied_b_w ?? 0;
  const gridW = step?.grid_w ?? 0;
  const soc = Math.max(0, Math.min(1, step?.soc_after ?? 0.5));
  const degraded = step?.degraded_mode ?? false;

  const pvIntensity = Math.min(1.0, pvW / 400);
  const windowGlow = Math.min(1.2, 0.15 + loadW / 380);
  const socHeight = Math.max(0.08, soc * 1.15);
  const socColor = soc < 0.22 ? '#f43f5e' : soc < 0.45 ? '#f59e0b' : '#10b981';

  return (
    <group position={[0, -0.4, 0]}>
      {/* Ground architectural platform */}
      <RoundedBox args={[10.5, 0.24, 6.2]} radius={0.08} position={[0, -0.12, 0]}>
        <meshStandardMaterial color={dark ? '#1b283b' : '#dce3ed'} roughness={0.78} metalness={0.12} />
      </RoundedBox>
      <gridHelper
        args={[10, 20, dark ? '#334e73' : '#94a3b8', dark ? '#203249' : '#cbd5e1']}
        position={[0, 0.01, 0]}
      />

      {/* Central Energy Bus Hub */}
      <group position={[0, 0.35, 0.4]} onClick={() => onSelectNode('bus')}>
        <RoundedBox args={[1.1, 0.55, 0.9]} radius={0.06}>
          <meshStandardMaterial
            color={degraded ? '#6b2030' : dark ? '#2b4263' : '#334155'}
            metalness={0.45}
            roughness={0.32}
          />
        </RoundedBox>
        <mesh position={[0, 0.3, 0]}>
          <boxGeometry args={[0.9, 0.06, 0.7]} />
          <meshStandardMaterial
            color={degraded ? '#f43f5e' : '#22d3ee'}
            emissive={degraded ? '#f43f5e' : '#22d3ee'}
            emissiveIntensity={degraded ? 1.5 : 0.8}
          />
        </mesh>
        <Text
          position={[0, 0.02, 0.49]}
          fontSize={0.165}
          color="#f8fafc"
          anchorX="center"
          anchorY="middle"
          outlineWidth={0.014}
          outlineColor="#0f172a"
        >
          {`BUS ${((step?.net_demand_w ?? 0) >= 0 ? '+' : '') + (step?.net_demand_w ?? 0).toFixed(0)} W`}
        </Text>
      </group>

      {/* Building & Rooftop Solar PV */}
      <group position={[-0.2, 0, -1.35]} onClick={() => onSelectNode('load')}>
        <RoundedBox args={[3.4, 1.85, 2.2]} radius={0.08} position={[0, 0.925, 0]}>
          <meshStandardMaterial
            color={selectedNode === 'load' ? '#3a5780' : dark ? '#2b3e58' : '#e2e8f0'}
            roughness={0.55}
            metalness={0.18}
          />
        </RoundedBox>
        {/* Warm interior windows glowing proportionally to demand */}
        {[-1.0, 0, 1.0].map((x) => (
          <mesh key={x} position={[x, 0.88, 1.12]}>
            <boxGeometry args={[0.62, 0.72, 0.04]} />
            <meshStandardMaterial
              color="#38bdf8"
              emissive="#38bdf8"
              emissiveIntensity={windowGlow * 0.55}
              roughness={0.2}
            />
          </mesh>
        ))}
        <Text
          position={[0.82, 1.54, 1.16]}
          fontSize={0.19}
          color={dark ? '#7dd3fc' : '#0369a1'}
          anchorX="center"
          anchorY="middle"
          outlineWidth={0.014}
          outlineColor={dark ? '#0f1726' : '#f8fafc'}
        >
          {`LOAD ${loadW.toFixed(0)} W`}
        </Text>

        {/* Rooftop Solar PV Array */}
        <group
          position={[0, 2.08, 0.08]}
          rotation={[0.32, 0, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectNode('pv');
          }}
        >
          <RoundedBox args={[3.2, 0.08, 1.75]} radius={0.02}>
            <meshStandardMaterial color="#1e293b" metalness={0.65} roughness={0.25} />
          </RoundedBox>
          {[-1.05, -0.35, 0.35, 1.05].map((x) => (
            <mesh key={x} position={[x, 0.05, 0]}>
              <boxGeometry args={[0.62, 0.02, 1.56]} />
              <meshStandardMaterial
                color={selectedNode === 'pv' ? '#f59e0b' : '#2563eb'}
                emissive={pvIntensity > 0.02 ? '#f59e0b' : '#1e3a8a'}
                emissiveIntensity={pvIntensity > 0.02 ? 0.25 + pvIntensity * 0.85 : 0.22}
                metalness={0.55}
                roughness={0.22}
              />
            </mesh>
          ))}
          <Text
            position={[0, 0.58, -0.2]}
            fontSize={0.24}
            color={dark ? '#fbbf24' : '#b45309'}
            anchorX="center"
            outlineWidth={0.016}
            outlineColor={dark ? '#0f1726' : '#f8fafc'}
          >
            {`PV ${pvW.toFixed(0)} W`}
          </Text>
        </group>
      </group>

      {/* LiFePO4 Battery Enclosure */}
      <group position={[-3.25, 0, 0.65]} onClick={() => onSelectNode('battery')}>
        <RoundedBox args={[1.3, 1.65, 1.15]} radius={0.08} position={[0, 0.825, 0]}>
          <meshStandardMaterial
            color={selectedNode === 'battery' ? '#24594a' : dark ? '#24354d' : '#cbd5e1'}
            metalness={0.4}
            roughness={0.35}
          />
        </RoundedBox>
        {/* SOC level window */}
        <mesh position={[0, 0.24 + socHeight / 2, 0.6]}>
          <boxGeometry args={[0.42, socHeight, 0.04]} />
          <meshStandardMaterial color={socColor} emissive={socColor} emissiveIntensity={1.1} />
        </mesh>
        <Text
          position={[0, 2.12, 0]}
          fontSize={0.22}
          color={socColor}
          anchorX="center"
          anchorY="bottom"
          outlineWidth={0.015}
          outlineColor={dark ? '#0f1726' : '#f8fafc'}
        >
          {`SOC ${(soc * 100).toFixed(0)}%`}
        </Text>
        <Text
          position={[0, 1.84, 0]}
          fontSize={0.17}
          color={dark ? '#cbd5e1' : '#334155'}
          anchorX="center"
          anchorY="bottom"
          outlineWidth={0.012}
          outlineColor={dark ? '#0f1726' : '#f8fafc'}
        >
          {`${batW >= 0 ? '+' : ''}${batW.toFixed(0)} W`}
        </Text>
      </group>

      {/* Simulated Utility Grid Interface */}
      <group position={[3.35, 0, 0.65]} onClick={() => onSelectNode('grid')}>
        <mesh position={[0, 1.25, 0]}>
          <cylinderGeometry args={[0.07, 0.14, 2.5, 8]} />
          <meshStandardMaterial color={selectedNode === 'grid' ? '#22d3ee' : '#64748b'} metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh position={[0, 2.1, 0]}>
          <boxGeometry args={[1.15, 0.09, 0.09]} />
          <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh position={[0, 1.7, 0]}>
          <boxGeometry args={[0.85, 0.08, 0.08]} />
          <meshStandardMaterial color="#64748b" metalness={0.7} roughness={0.3} />
        </mesh>
        <RoundedBox args={[0.9, 0.72, 0.8]} radius={0.06} position={[0, 0.36, 0.65]}>
          <meshStandardMaterial color={dark ? '#172336' : '#94a3b8'} metalness={0.4} roughness={0.4} />
        </RoundedBox>
        <Text
          position={[0, 3.05, 0]}
          fontSize={0.22}
          color={gridW > 0 ? (dark ? '#22d3ee' : '#0e7490') : dark ? '#34d399' : '#047857'}
          anchorX="center"
          anchorY="bottom"
          outlineWidth={0.016}
          outlineColor={dark ? '#0f1726' : '#f8fafc'}
        >
          {`GRID ${gridW >= 0 ? '+' : ''}${gridW.toFixed(0)} W`}
        </Text>
        <Text
          position={[0, 2.74, 0]}
          fontSize={0.145}
          color={dark ? '#cbd5e1' : '#334155'}
          anchorX="center"
          anchorY="bottom"
          outlineWidth={0.012}
          outlineColor={dark ? '#0f1726' : '#f8fafc'}
        >
          {gridW > 1 ? 'IMPORT (SIM)' : gridW < -1 ? 'EXPORT (SIM)' : 'BALANCED'}
        </Text>
      </group>

      {/* Power-flow conduits — STRICT binding sign convention */}
      {/* PV -> Bus */}
      <FlowParticles
        start={[-0.2, 1.95, -0.55]}
        end={[0, 0.62, 0.1]}
        powerW={pvW}
        color="#f59e0b"
        reverse={false}
        reducedMotion={reducedMotion}
      />
      {/* Bus -> Building Load */}
      <FlowParticles
        start={[0, 0.62, 0.1]}
        end={[-0.2, 0.9, -0.25]}
        powerW={loadW}
        color="#38bdf8"
        reverse={false}
        reducedMotion={reducedMotion}
      />
      {/* Battery <-> Bus: B > 0 discharge (Batt -> Bus), B < 0 charge (Bus -> Batt) */}
      <FlowParticles
        start={[-2.6, 0.7, 0.65]}
        end={[-0.55, 0.45, 0.4]}
        powerW={batW}
        color={batW >= 0 ? '#10b981' : '#22d3ee'}
        reverse={batW < 0}
        reducedMotion={reducedMotion}
      />
      {/* Grid <-> Bus: G > 0 import (Grid -> Bus), G < 0 export (Bus -> Grid) */}
      <FlowParticles
        start={[2.85, 0.6, 0.65]}
        end={[0.55, 0.45, 0.4]}
        powerW={gridW}
        color={gridW >= 0 ? '#22d3ee' : '#10b981'}
        reverse={gridW < 0}
        reducedMotion={reducedMotion}
      />
    </group>
  );
}

export const MicrogridScene3D: React.FC<SceneProps> = (props) => {
  const [force2D, setForce2D] = useState(false);

  const webglOk = useMemo(() => {
    try {
      const c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch {
      return false;
    }
  }, []);

  if (!webglOk || force2D) {
    return (
      <div className="relative h-full w-full">
        <MicrogridSchematic2D {...props} />
        {webglOk && (
          <button
            onClick={() => setForce2D(false)}
            className="absolute top-3 right-3 px-2.5 py-1 text-[11px] font-mono rounded-md border border-slate-500/30 bg-slate-800/80 text-slate-200 hover:bg-slate-700"
          >
            Switch to 3D Scene
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative w-full h-full min-h-[340px] panel overflow-hidden">
      <div className="absolute top-3 left-4 z-10 flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-slate-600 dark:text-slate-300">
        <span className="inline-block w-2 h-2 rounded-full bg-amber-500" />
        <span>Interactive 3D Microgrid · Simulated</span>
      </div>
      <button
        onClick={() => setForce2D(true)}
        className="absolute top-2.5 right-3 z-10 px-2.5 py-1 text-[11px] font-mono rounded-md border border-slate-400/50 bg-white/85 text-slate-800 hover:bg-white dark:border-slate-500/30 dark:bg-slate-900/75 dark:text-slate-200 dark:hover:bg-slate-800 transition"
        aria-label="Switch to accessible 2D schematic view"
      >
        2D Fallback
      </button>
      <div className="absolute bottom-2.5 left-4 z-10 text-[10px] font-mono text-slate-600 dark:text-slate-400">
        Click PV / Battery / Building / Grid to inspect · Drag to orbit · Scroll to zoom
      </div>
      <WebGLErrorBoundary fallback={<MicrogridSchematic2D {...props} />}>
        <Canvas
          camera={{ position: [5.4, 4.4, 6.2], fov: 40 }}
          dpr={[1, 1.75]}
          style={{ width: '100%', height: '100%' }}
        >
          <color attach="background" args={[props.dark ? '#0f1726' : '#edf2f7']} />
          <ambientLight intensity={props.dark ? 1.05 : 0.95} />
          <hemisphereLight args={[props.dark ? '#dbeafe' : '#ffffff', props.dark ? '#1e293b' : '#cbd5e1', 0.85]} />
          <directionalLight position={[6, 9, 6]} intensity={props.dark ? 1.65 : 1.35} color="#fff8eb" />
          <directionalLight position={[-6, 5, -4]} intensity={0.75} color="#7dd3fc" />
          <pointLight position={[0, 4, 4]} intensity={0.65} color="#f8fafc" />
          <MicrogridRig {...props} />
          <ContactShadows position={[0, -0.42, 0]} opacity={0.35} scale={12} blur={2.4} far={5} />
          <OrbitControls enablePan={false} minDistance={4.5} maxDistance={13} maxPolarAngle={Math.PI / 2.15} />
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  );
};
