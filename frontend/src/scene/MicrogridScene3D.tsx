import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, ContactShadows, RoundedBox, Text } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { RotateCcw, Eye, EyeOff, Layers } from 'lucide-react';
import type { EnvironmentSettings, StepRow } from '../services/types';
import { MicrogridSchematic2D } from './MicrogridSchematic2D';
import { SkyAndWeather } from './SkyAndWeather';
import { NatureEnvironment } from './NatureEnvironment';
import {
  createBatteryLouverTexture,
  createBuildingWallTexture,
  createGroundDeckTexture,
  createSolarPanelTexture,
} from './textures';

export type CameraPreset = 'overview' | 'solar' | 'battery' | 'grid' | 'top';

export interface SceneProps {
  step: StepRow | null;
  selectedNode: string | null;
  onSelectNode: (node: string) => void;
  reducedMotion?: boolean;
  dark?: boolean;
  env?: EnvironmentSettings;
  cameraPreset?: CameraPreset;
  scrollProgress?: number | null;
  followScroll?: boolean;
  onUserOrbit?: () => void;
  onQuickWeather?: (presetKey: string) => void;
  compact?: boolean;
}

const QUICK_WEATHER = [
  { key: 'clear', label: 'Clear' },
  { key: 'partly', label: 'Partly' },
  { key: 'overcast', label: 'Overcast' },
  { key: 'stormy', label: 'Stormy' },
  { key: 'sunrise', label: 'Sunrise' },
  { key: 'sunset', label: 'Sunset' },
  { key: 'night', label: 'Night' },
];

const CAMERA_TARGETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [7.6, 2.85, 9.2], target: [-0.4, 2.45, -1.4] },
  solar: { pos: [-2.4, 4.9, 2.5], target: [-0.25, 2.35, -1.45] },
  battery: { pos: [-6.4, 2.8, 3.8], target: [-3.95, 0.95, 0.75] },
  grid: { pos: [7.2, 3.6, 4.6], target: [3.95, 1.45, 0.65] },
  top: { pos: [0.0, 12.2, 2.2], target: [0.0, 0.3, -0.3] },
};

const SCROLL_KEYFRAMES: { t: number; pos: [number, number, number]; target: [number, number, number] }[] = [
  { t: 0.0, pos: [7.6, 2.85, 9.2], target: [-0.4, 2.45, -1.4] },
  { t: 0.32, pos: [-2.2, 4.1, 2.9], target: [-0.25, 2.45, -1.45] },
  { t: 0.64, pos: [-6.5, 2.65, 3.9], target: [-3.95, 1.0, 0.75] },
  { t: 0.92, pos: [7.4, 3.2, 4.9], target: [3.9, 1.5, 0.6] },
  { t: 1.0, pos: [7.3, 2.85, 8.8], target: [-0.4, 2.45, -1.4] },
];

export function estimateSolarAngles(
  latDeg: number,
  lonDeg: number,
  isoOrHhmm: string
): { elev: number; az: number } {
  let doy = 152;
  let utcHours = 12;
  if (isoOrHhmm.includes('T')) {
    const dt = new Date(isoOrHhmm);
    if (!Number.isNaN(dt.getTime())) {
      const startOfYear = Date.UTC(dt.getUTCFullYear(), 0, 0);
      doy = Math.floor((dt.getTime() - startOfYear) / 86400000);
      utcHours = dt.getUTCHours() + dt.getUTCMinutes() / 60;
    }
  } else {
    const [hh, mm] = isoOrHhmm.split(':').map((n) => Number(n) || 0);
    utcHours = hh + mm / 60;
  }
  const gamma = (2 * Math.PI / 365) * (doy - 1 + (utcHours - 12) / 24);
  const eqtime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const solarMin = ((utcHours * 60 + eqtime + 4 * lonDeg) % 1440 + 1440) % 1440;
  const haDeg = solarMin / 4 - 180;
  const ha = (haDeg * Math.PI) / 180;
  const lat = (latDeg * Math.PI) / 180;
  const cosZ = Math.max(-1, Math.min(1, Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha)));
  const zen = Math.acos(cosZ);
  const elev = 90 - (zen * 180) / Math.PI;
  const sinZ = Math.max(1e-6, Math.sin(zen));
  const cosAz = Math.max(-1, Math.min(1, (Math.sin(decl) * Math.cos(lat) - Math.cos(decl) * Math.sin(lat) * Math.cos(ha)) / sinZ));
  let az = (Math.acos(cosAz) * 180) / Math.PI;
  if (haDeg > 0) az = (360 - az) % 360;
  return { elev, az };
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

function FlowConduit({
  start,
  end,
  midOffsetY = 0.18,
  powerW,
  color,
  reverse = false,
  reducedMotion = false,
  cableRadius = 0.036,
}: {
  start: [number, number, number];
  end: [number, number, number];
  midOffsetY?: number;
  powerW: number;
  color: string;
  reverse?: boolean;
  reducedMotion?: boolean;
  cableRadius?: number;
}) {
  const count = 7;
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const phase = useRef(0);

  const curve = useMemo(() => {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const mid = a.clone().lerp(b, 0.5);
    mid.y += midOffsetY;
    return new THREE.QuadraticBezierCurve3(a, mid, b);
  }, [start, end, midOffsetY]);

  const tubeGeom = useMemo(() => new THREE.TubeGeometry(curve, 28, cableRadius, 8, false), [curve, cableRadius]);

  useFrame((_, delta) => {
    const absP = Math.abs(powerW);
    if (!reducedMotion && absP > 1) {
      const speed = Math.min(1.45, 0.22 + absP / 320);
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
      m.position.copy(curve.getPoint(t));
    }
  });

  const active = Math.abs(powerW) > 1;
  return (
    <group>
      <mesh geometry={tubeGeom} castShadow>
        <meshStandardMaterial
          color={active ? '#1e293b' : '#334155'}
          roughness={0.55}
          metalness={0.5}
        />
      </mesh>
      <mesh geometry={tubeGeom}>
        <meshStandardMaterial
          color={active ? color : '#334155'}
          emissive={active ? color : '#000000'}
          emissiveIntensity={active ? 0.55 : 0}
          transparent
          opacity={active ? 0.42 : 0.14}
        />
      </mesh>
      {Array.from({ length: count }).map((_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
        >
          <sphereGeometry args={[0.068, 10, 10]} />
          <meshStandardMaterial
            color={color}
            emissive={color}
            emissiveIntensity={1.65}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  );
}

function CatenaryWire({
  start,
  end,
  sag = 0.25,
  color = '#1e293b',
  radius = 0.018,
}: {
  start: [number, number, number];
  end: [number, number, number];
  sag?: number;
  color?: string;
  radius?: number;
}) {
  const geom = useMemo(() => {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const mid = a.clone().lerp(b, 0.5);
    mid.y -= sag;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    return new THREE.TubeGeometry(curve, 20, radius, 6, false);
  }, [start, end, sag, radius]);

  return (
    <mesh geometry={geom} castShadow>
      <meshStandardMaterial color={color} roughness={0.6} metalness={0.45} />
    </mesh>
  );
}

function CameraController({
  preset,
  resetSignal,
  scrollProgress,
  followScroll,
  reducedMotion,
  onUserOrbit,
}: {
  preset: CameraPreset;
  resetSignal: number;
  scrollProgress: number | null;
  followScroll: boolean;
  reducedMotion: boolean;
  onUserOrbit?: () => void;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const desiredPos = useRef(new THREE.Vector3(...CAMERA_TARGETS.overview.pos));
  const desiredTarget = useRef(new THREE.Vector3(...CAMERA_TARGETS.overview.target));
  const snapping = useRef(true);

  useEffect(() => {
    const cfg = CAMERA_TARGETS[preset];
    desiredPos.current.set(...cfg.pos);
    desiredTarget.current.set(...cfg.target);
    snapping.current = true;
  }, [preset, resetSignal]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    if (followScroll && scrollProgress !== null && scrollProgress >= 0 && scrollProgress <= 1) {
      const p = scrollProgress;
      let a = SCROLL_KEYFRAMES[0];
      let b = SCROLL_KEYFRAMES[SCROLL_KEYFRAMES.length - 1];
      for (let i = 0; i < SCROLL_KEYFRAMES.length - 1; i++) {
        if (p >= SCROLL_KEYFRAMES[i].t && p <= SCROLL_KEYFRAMES[i + 1].t) {
          a = SCROLL_KEYFRAMES[i];
          b = SCROLL_KEYFRAMES[i + 1];
          break;
        }
      }
      const span = Math.max(0.0001, b.t - a.t);
      const u = Math.max(0, Math.min(1, (p - a.t) / span));
      const smooth = u * u * (3 - 2 * u);
      desiredPos.current.set(
        THREE.MathUtils.lerp(a.pos[0], b.pos[0], smooth),
        THREE.MathUtils.lerp(a.pos[1], b.pos[1], smooth),
        THREE.MathUtils.lerp(a.pos[2], b.pos[2], smooth)
      );
      desiredTarget.current.set(
        THREE.MathUtils.lerp(a.target[0], b.target[0], smooth),
        THREE.MathUtils.lerp(a.target[1], b.target[1], smooth),
        THREE.MathUtils.lerp(a.target[2], b.target[2], smooth)
      );
      snapping.current = true;
    }

    if (snapping.current) {
      const k = reducedMotion ? 1 : Math.min(1, delta * 5.2);
      camera.position.lerp(desiredPos.current, k);
      controls.target.lerp(desiredTarget.current, k);
      controls.update();
      if (
        !followScroll &&
        camera.position.distanceTo(desiredPos.current) < 0.03 &&
        controls.target.distanceTo(desiredTarget.current) < 0.03
      ) {
        snapping.current = false;
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enablePan={false}
      enableDamping
      dampingFactor={0.07}
      minDistance={3.2}
      maxDistance={18}
      maxPolarAngle={Math.PI / 2.08}
      onStart={() => {
        snapping.current = false;
        onUserOrbit?.();
      }}
    />
  );
}

function MicrogridRig({
  step,
  selectedNode,
  onSelectNode,
  reducedMotion,
  dark,
  showLabels,
}: {
  step: StepRow | null;
  selectedNode: string | null;
  onSelectNode: (node: string) => void;
  reducedMotion: boolean;
  dark: boolean;
  showLabels: boolean;
}) {
  const pvW = step?.pv_w ?? 0;
  const loadW = step?.load_w ?? 0;
  const batW = step?.applied_b_w ?? 0;
  const gridW = step?.grid_w ?? 0;
  const soc = Math.max(0, Math.min(1, step?.soc_after ?? 0.5));
  const degraded = step?.degraded_mode ?? false;

  const panelTex = useMemo(() => createSolarPanelTexture(), []);
  const wallTex = useMemo(() => createBuildingWallTexture(false), []);
  const groundTex = useMemo(() => createGroundDeckTexture(false), []);
  const battTex = useMemo(() => createBatteryLouverTexture(false), []);

  const hvacFanRef = useRef<THREE.Mesh | null>(null);
  const battFanRef = useRef<THREE.Mesh | null>(null);

  useFrame((_, delta) => {
    if (reducedMotion) return;
    if (hvacFanRef.current) {
      hvacFanRef.current.rotation.y += delta * (1.2 + Math.min(7, loadW / 70));
    }
    if (battFanRef.current && Math.abs(batW) > 1) {
      battFanRef.current.rotation.z += delta * (1.5 + Math.min(8, Math.abs(batW) / 45));
    }
  });

  const pvGlow = Math.min(0.45, (pvW / 450) * 0.35);
  const winGlow = Math.min(1.1, 0.14 + loadW / 420);
  const socColor = soc < 0.22 ? '#f43f5e' : soc < 0.45 ? '#f59e0b' : '#10b981';
  const labelOutline = dark ? '#020617' : '#ffffff';

  return (
    <group position={[0, -0.32, 0]}>
      <RoundedBox args={[12.8, 0.28, 7.6]} radius={0.08} position={[0, -0.16, -0.2]} receiveShadow castShadow>
        <meshStandardMaterial
          map={groundTex}
          color={dark ? '#cbd5e1' : '#e2e8f0'}
          roughness={0.86}
          metalness={0.04}
        />
      </RoundedBox>
      <RoundedBox args={[13.0, 0.08, 7.8]} radius={0.02} position={[0, -0.26, -0.2]} receiveShadow>
        <meshStandardMaterial color="#94a3b8" roughness={0.82} />
      </RoundedBox>

      <group position={[-0.25, 0, -1.45]} onClick={() => onSelectNode('load')}>
        <RoundedBox args={[4.45, 0.18, 2.85]} radius={0.03} position={[0, 0.09, 0]} receiveShadow castShadow>
          <meshStandardMaterial color={dark ? '#334155' : '#94a3b8'} roughness={0.88} />
        </RoundedBox>

        <RoundedBox args={[4.15, 2.05, 2.55]} radius={0.04} position={[0, 1.2, 0]} castShadow receiveShadow>
          <meshStandardMaterial
            map={wallTex}
            color={selectedNode === 'load' ? '#93c5fd' : '#ffffff'}
            roughness={0.78}
            metalness={0.05}
          />
        </RoundedBox>

        <RoundedBox args={[4.35, 0.18, 2.75]} radius={0.03} position={[0, 2.28, 0]} castShadow receiveShadow>
          <meshStandardMaterial color={dark ? '#1e293b' : '#475569'} roughness={0.55} metalness={0.35} />
        </RoundedBox>
        <mesh position={[0, 2.38, 0]} receiveShadow>
          <boxGeometry args={[4.05, 0.03, 2.45]} />
          <meshStandardMaterial color={dark ? '#283244' : '#64748b'} roughness={0.9} />
        </mesh>

        {[-1.35, -0.45, 0.95].map((x) => (
          <group key={x} position={[x, 1.24, 1.28]}>
            <mesh>
              <boxGeometry args={[0.72, 0.86, 0.06]} />
              <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.35} />
            </mesh>
            <mesh position={[0, 0, 0.025]}>
              <boxGeometry args={[0.62, 0.76, 0.03]} />
              <meshStandardMaterial
                color="#38bdf8"
                emissive={dark ? '#38bdf8' : '#0284c7'}
                emissiveIntensity={dark ? winGlow * 0.72 : winGlow * 0.25}
                roughness={0.14}
                metalness={0.4}
              />
            </mesh>
            <mesh position={[0, 0, 0.045]}>
              <boxGeometry args={[0.025, 0.76, 0.015]} />
              <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.3} />
            </mesh>
            <mesh position={[0, 0, 0.045]}>
              <boxGeometry args={[0.62, 0.025, 0.015]} />
              <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.3} />
            </mesh>
          </group>
        ))}

        <group position={[0.22, 0.62, 1.29]}>
          <mesh>
            <boxGeometry args={[0.68, 0.94, 0.06]} />
            <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.4} />
          </mesh>
          <mesh position={[0, 0, 0.03]}>
            <boxGeometry args={[0.56, 0.84, 0.02]} />
            <meshStandardMaterial color={dark ? '#0ea5e9' : '#64748b'} roughness={0.22} metalness={0.5} />
          </mesh>
          <mesh position={[0, 0.56, 0.26]} castShadow>
            <boxGeometry args={[0.92, 0.06, 0.48]} />
            <meshStandardMaterial color="#334155" metalness={0.65} roughness={0.35} />
          </mesh>
        </group>

        <group position={[1.45, 2.58, -0.7]}>
          <RoundedBox args={[0.72, 0.4, 0.62]} radius={0.03} castShadow>
            <meshStandardMaterial color={dark ? '#475569' : '#94a3b8'} metalness={0.45} roughness={0.45} />
          </RoundedBox>
          <mesh ref={hvacFanRef} position={[0, 0.22, 0]}>
            <boxGeometry args={[0.42, 0.03, 0.08]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
        </group>

        <mesh position={[-1.4, 1.32, 1.32]}>
          <cylinderGeometry args={[0.04, 0.04, 2.15, 8]} />
          <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.3} />
        </mesh>

        {showLabels && (
          <Text
            position={[1.05, 1.94, 1.36]}
            fontSize={0.19}
            color={dark ? '#7dd3fc' : '#0369a1'}
            anchorX="center"
            anchorY="middle"
            outlineWidth={0.015}
            outlineColor={labelOutline}
          >
            {`LOAD ${loadW.toFixed(0)} W`}
          </Text>
        )}

        <group
          position={[-0.25, 2.68, 0.28]}
          rotation={[0.3, 0, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectNode('pv');
          }}
        >
          {[-1.25, 0, 1.25].map((rx) => (
            <mesh key={rx} position={[rx, -0.14, -0.35]} castShadow>
              <boxGeometry args={[0.08, 0.36, 0.08]} />
              <meshStandardMaterial color="#64748b" metalness={0.78} roughness={0.28} />
            </mesh>
          ))}
          <mesh position={[0, -0.05, -0.36]}>
            <boxGeometry args={[3.15, 0.05, 0.06]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.25} />
          </mesh>
          <mesh position={[0, -0.05, 0.36]}>
            <boxGeometry args={[3.15, 0.05, 0.06]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.8} roughness={0.25} />
          </mesh>

          {[-1.2, -0.4, 0.4, 1.2].map((px) =>
            [-0.44, 0.44].map((pz) => (
              <group key={`${px}-${pz}`} position={[px, 0, pz]}>
                <RoundedBox args={[0.76, 0.045, 0.82]} radius={0.01} castShadow>
                  <meshStandardMaterial color={selectedNode === 'pv' ? '#f59e0b' : '#cbd5e1'} metalness={0.82} roughness={0.28} />
                </RoundedBox>
                <mesh position={[0, 0.026, 0]} receiveShadow>
                  <boxGeometry args={[0.71, 0.012, 0.77]} />
                  <meshStandardMaterial
                    map={panelTex}
                    metalness={0.42}
                    roughness={0.18}
                    emissive="#f59e0b"
                    emissiveIntensity={pvGlow}
                  />
                </mesh>
              </group>
            ))
          )}

          {showLabels && (
            <Text
              position={[0, 0.62, -0.1]}
              fontSize={0.24}
              color={dark ? '#fbbf24' : '#b45309'}
              anchorX="center"
              outlineWidth={0.016}
              outlineColor={labelOutline}
            >
              {`PV ${pvW.toFixed(0)} W`}
            </Text>
          )}
        </group>
      </group>

      <group position={[-3.95, 0, 0.75]} onClick={() => onSelectNode('battery')}>
        <RoundedBox args={[2.15, 0.16, 1.55]} radius={0.03} position={[0, 0.08, 0]} receiveShadow castShadow>
          <meshStandardMaterial color={dark ? '#334155' : '#94a3b8'} roughness={0.86} />
        </RoundedBox>
        <RoundedBox args={[1.9, 1.72, 1.28]} radius={0.05} position={[0, 1.02, 0]} castShadow receiveShadow>
          <meshStandardMaterial
            map={battTex}
            color={selectedNode === 'battery' ? '#86efac' : '#ffffff'}
            metalness={0.55}
            roughness={0.38}
          />
        </RoundedBox>
        <mesh position={[0, 1.02, 0.65]}>
          <boxGeometry args={[0.025, 1.48, 0.02]} />
          <meshStandardMaterial color="#0f172a" />
        </mesh>

        <group position={[-0.48, 0.96, 0.66]}>
          <mesh>
            <boxGeometry args={[0.24, 1.04, 0.03]} />
            <meshStandardMaterial color="#0b1220" />
          </mesh>
          {Array.from({ length: 10 }).map((_, idx) => {
            const filled = (idx + 1) / 10 <= soc + 0.02;
            return (
              <mesh key={idx} position={[0, -0.43 + idx * 0.095, 0.02]}>
                <boxGeometry args={[0.17, 0.068, 0.015]} />
                <meshStandardMaterial
                  color={filled ? socColor : '#1e293b'}
                  emissive={filled ? socColor : '#000000'}
                  emissiveIntensity={filled ? 1.35 : 0}
                  toneMapped={false}
                />
              </mesh>
            );
          })}
        </group>

        <group position={[0.96, 1.28, 0]} rotation={[0, Math.PI / 2, 0]}>
          <mesh>
            <cylinderGeometry args={[0.22, 0.22, 0.05, 18]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
          <mesh ref={battFanRef} position={[0, 0, 0.03]}>
            <boxGeometry args={[0.32, 0.06, 0.02]} />
            <meshStandardMaterial color="#64748b" />
          </mesh>
        </group>

        <mesh position={[0.68, 1.98, 0.35]}>
          <cylinderGeometry args={[0.07, 0.08, 0.14, 12]} />
          <meshStandardMaterial
            color={degraded ? '#f43f5e' : socColor}
            emissive={degraded ? '#f43f5e' : socColor}
            emissiveIntensity={1.5}
            toneMapped={false}
          />
        </mesh>

        {showLabels && (
          <>
            <Text
              position={[0, 2.38, 0]}
              fontSize={0.22}
              color={socColor}
              anchorX="center"
              anchorY="bottom"
              outlineWidth={0.015}
              outlineColor={labelOutline}
            >
              {`BESS ${(soc * 100).toFixed(0)}%`}
            </Text>
            <Text
              position={[0, 2.1, 0]}
              fontSize={0.17}
              color={dark ? '#e2e8f0' : '#1e293b'}
              anchorX="center"
              anchorY="bottom"
              outlineWidth={0.012}
              outlineColor={labelOutline}
            >
              {`${batW >= 0 ? '+' : ''}${batW.toFixed(0)} W`}
            </Text>
          </>
        )}
      </group>

      <group position={[0, 0.44, 0.72]} onClick={() => onSelectNode('bus')}>
        <RoundedBox args={[1.38, 0.72, 0.96]} radius={0.05} castShadow receiveShadow>
          <meshStandardMaterial
            color={degraded ? '#7f1d1d' : dark ? '#1f2e43' : '#334155'}
            metalness={0.58}
            roughness={0.32}
          />
        </RoundedBox>
        <mesh position={[0, 0.38, 0]}>
          <boxGeometry args={[1.15, 0.06, 0.72]} />
          <meshStandardMaterial
            color={degraded ? '#f43f5e' : '#06b6d4'}
            emissive={degraded ? '#f43f5e' : '#22d3ee'}
            emissiveIntensity={degraded ? 1.5 : 0.85}
          />
        </mesh>
        <Text
          position={[0, 0.02, 0.5]}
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

      <group position={[4.15, 0, 0.65]} onClick={() => onSelectNode('grid')}>
        <RoundedBox args={[1.85, 0.16, 2.05]} radius={0.03} position={[-0.25, 0.08, 0.38]} receiveShadow castShadow>
          <meshStandardMaterial color={dark ? '#334155' : '#94a3b8'} roughness={0.88} />
        </RoundedBox>

        <group position={[-0.35, 0.62, 0.72]}>
          <RoundedBox args={[1.05, 0.92, 0.88]} radius={0.04} castShadow receiveShadow>
            <meshStandardMaterial
              color={selectedNode === 'grid' ? '#0284c7' : dark ? '#334155' : '#64748b'}
              metalness={0.62}
              roughness={0.38}
            />
          </RoundedBox>
          {[-0.4, -0.2, 0, 0.2, 0.4].map((fz) => (
            <mesh key={fz} position={[0.56, 0, fz]}>
              <boxGeometry args={[0.08, 0.72, 0.04]} />
              <meshStandardMaterial color={dark ? '#1e293b' : '#475569'} metalness={0.7} roughness={0.35} />
            </mesh>
          ))}
          <mesh position={[-0.18, 0.62, -0.15]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.16, 0.16, 0.62, 12]} />
            <meshStandardMaterial color="#475569" metalness={0.55} roughness={0.4} />
          </mesh>
          {[-0.3, 0, 0.3].map((ix) => (
            <mesh key={ix} position={[ix, 0.64, 0.18]}>
              <cylinderGeometry args={[0.045, 0.065, 0.34, 10]} />
              <meshStandardMaterial color="#94a3b8" roughness={0.2} metalness={0.15} />
            </mesh>
          ))}
        </group>

        <mesh position={[0.25, 1.88, -0.25]} castShadow>
          <cylinderGeometry args={[0.075, 0.13, 3.76, 12]} />
          <meshStandardMaterial color={dark ? '#475569' : '#5b6472'} metalness={0.65} roughness={0.42} />
        </mesh>
        <mesh position={[0.25, 3.3, -0.25]} castShadow>
          <boxGeometry args={[1.65, 0.09, 0.09]} />
          <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.32} />
        </mesh>
        <mesh position={[0.25, 2.75, -0.25]} castShadow>
          <boxGeometry args={[1.25, 0.08, 0.08]} />
          <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.32} />
        </mesh>
        {[-0.65, 0, 0.65].map((ix) => (
          <mesh key={ix} position={[0.25 + ix, 3.45, -0.25]}>
            <cylinderGeometry args={[0.045, 0.06, 0.22, 8]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.15} metalness={0.1} />
          </mesh>
        ))}

        <CatenaryWire start={[-0.4, 3.48, -0.25]} end={[-0.65, 1.38, 0.9]} sag={0.35} />
        <CatenaryWire start={[0.25, 3.48, -0.25]} end={[-0.35, 1.38, 0.9]} sag={0.32} />
        <CatenaryWire start={[0.9, 3.48, -0.25]} end={[-0.05, 1.38, 0.9]} sag={0.38} />
        <CatenaryWire start={[0.9, 3.48, -0.25]} end={[2.8, 3.65, -2.5]} sag={0.45} color="#334155" />

        {showLabels && (
          <>
            <Text
              position={[0.25, 4.18, -0.25]}
              fontSize={0.22}
              color={gridW > 0 ? (dark ? '#22d3ee' : '#0e7490') : dark ? '#34d399' : '#047857'}
              anchorX="center"
              anchorY="bottom"
              outlineWidth={0.016}
              outlineColor={labelOutline}
            >
              {`GRID ${gridW >= 0 ? '+' : ''}${gridW.toFixed(0)} W`}
            </Text>
            <Text
              position={[0.25, 3.88, -0.25]}
              fontSize={0.145}
              color={dark ? '#e2e8f0' : '#1e293b'}
              anchorX="center"
              anchorY="bottom"
              outlineWidth={0.012}
              outlineColor={labelOutline}
            >
              {gridW > 1 ? 'IMPORT (SIM)' : gridW < -1 ? 'EXPORT (SIM)' : 'BALANCED'}
            </Text>
          </>
        )}
      </group>

      <FlowConduit
        start={[-0.5, 2.55, -0.35]}
        end={[-0.25, 0.8, 0.45]}
        midOffsetY={0.28}
        powerW={pvW}
        color="#f59e0b"
        reverse={false}
        reducedMotion={reducedMotion}
      />
      <FlowConduit
        start={[0.2, 0.78, 0.42]}
        end={[0.1, 1.05, -0.2]}
        midOffsetY={0.16}
        powerW={loadW}
        color="#38bdf8"
        reverse={false}
        reducedMotion={reducedMotion}
      />
      <FlowConduit
        start={[-2.95, 0.76, 0.75]}
        end={[-0.7, 0.48, 0.72]}
        midOffsetY={0.22}
        powerW={batW}
        color={batW >= 0 ? '#10b981' : '#22d3ee'}
        reverse={batW < 0}
        reducedMotion={reducedMotion}
      />
      <FlowConduit
        start={[3.28, 0.62, 0.72]}
        end={[0.7, 0.48, 0.72]}
        midOffsetY={0.24}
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
  const [localPreset, setLocalPreset] = useState<CameraPreset>(props.cameraPreset ?? 'overview');
  const [resetSignal, setResetSignal] = useState(0);
  const [showLabels, setShowLabels] = useState(true);

  useEffect(() => {
    if (props.cameraPreset) setLocalPreset(props.cameraPreset);
  }, [props.cameraPreset]);

  const webglOk = useMemo(() => {
    try {
      const c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch {
      return false;
    }
  }, []);

  const usePreview = props.env?.visualPreview === true;
  const fallbackSun = useMemo(() => {
    const isReplay = props.step?.mode === 'replay';
    const lat = usePreview
      ? props.env?.latitudeDeg ?? 13.0827
      : isReplay
      ? 39.1434
      : props.env?.latitudeDeg ?? 13.0827;
    const lon = usePreview
      ? props.env?.longitudeDeg ?? 80.2707
      : isReplay
      ? -77.2014
      : props.env?.longitudeDeg ?? 80.2707;
    const stamp = usePreview
      ? props.env?.timeOfDay ?? '12:00'
      : props.step?.time_utc ?? '2026-06-01T06:30:00Z';
    return estimateSolarAngles(lat, lon, stamp);
  }, [props.env?.latitudeDeg, props.env?.longitudeDeg, props.env?.timeOfDay, props.step?.mode, props.step?.time_utc, usePreview]);

  if (!webglOk || force2D) {
    return (
      <div className="relative h-full w-full">
        <MicrogridSchematic2D {...props} />
        {webglOk && (
          <button
            onClick={() => setForce2D(false)}
            className="absolute top-3 right-3 px-2.5 py-1 text-[11px] font-mono rounded-md border border-slate-400/50 bg-white/90 text-slate-800 dark:border-slate-500/40 dark:bg-slate-900/90 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            3D View
          </button>
        )}
      </div>
    );
  }

  const elevDeg = usePreview
    ? fallbackSun.elev
    : props.step?.solar_elevation_deg != null
    ? props.step.solar_elevation_deg
    : fallbackSun.elev;
  const azDeg = usePreview
    ? fallbackSun.az
    : props.step?.solar_azimuth_deg != null
    ? props.step.solar_azimuth_deg
    : fallbackSun.az;
  const cloudCov = usePreview
    ? props.env?.cloudCoveragePct ?? 20
    : props.step?.cloud_coverage_pct != null
    ? props.step.cloud_coverage_pct
    : 22;
  const cloudDens = usePreview
    ? props.env?.cloudDensity ?? 0.55
    : props.step?.cloud_density != null
    ? props.step.cloud_density
    : 0.55;
  const windSpd = usePreview
    ? props.env?.windSpeedMs ?? 3.5
    : props.step?.wind_speed_ms != null
    ? props.step.wind_speed_ms
    : 3.5;
  const windDir = usePreview
    ? props.env?.windDirectionDeg ?? 235
    : props.step?.wind_direction_deg != null
    ? props.step.wind_direction_deg
    : 235;
  const irr = usePreview
    ? props.env?.irradianceWm2 ?? 650
    : props.step?.irradiance_wm2 != null
    ? props.step.irradiance_wm2
    : (props.step?.pv_w ?? 0) * 2.2;

  return (
    <div
      className="relative w-full h-full min-h-[360px] rounded-xl border border-slate-300/60 dark:border-cyan-500/25 overflow-hidden bg-slate-900"
      style={{
        boxShadow: props.dark
          ? '0 0 0 1px rgba(148,163,184,0.12), 0 18px 46px rgba(0,0,0,0.48), inset 0 0 36px rgba(6,10,18,0.32)'
          : '0 14px 36px rgba(15,23,42,0.14)',
      }}
    >
      <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5 flex-wrap max-w-[78%]">
        <span className="px-2.5 py-1 rounded-full bg-white/80 dark:bg-slate-950/70 backdrop-blur-md border border-slate-300/60 dark:border-slate-700/60 text-[10px] font-mono uppercase tracking-wider text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${usePreview ? 'bg-amber-500' : 'bg-emerald-500'}`} />
          {usePreview ? 'Visual Preview · Env Controls' : '3D Telemetry · Simulated Plant'}
        </span>
        <span className="hidden sm:inline-block px-2 py-1 rounded-full bg-white/75 dark:bg-slate-950/65 backdrop-blur-md border border-slate-300/50 dark:border-slate-700/50 text-[10px] font-mono text-slate-700 dark:text-slate-300">
          Sun {elevDeg.toFixed(0)}° · Cloud {cloudCov.toFixed(0)}% · Wind {windSpd.toFixed(1)} m/s
        </span>
        {props.onQuickWeather && (
          <div className="flex items-center gap-1 flex-wrap mt-0.5">
            {QUICK_WEATHER.map((w) => (
              <button
                key={w.key}
                onClick={() => props.onQuickWeather?.(w.key)}
                className="px-2 py-0.5 rounded-full bg-white/75 dark:bg-slate-950/65 hover:bg-amber-500 hover:text-slate-950 dark:hover:bg-amber-400 dark:hover:text-slate-950 backdrop-blur-md border border-slate-300/55 dark:border-slate-700/55 text-[9px] font-mono uppercase font-semibold text-slate-800 dark:text-slate-200 transition"
              >
                {w.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="absolute top-3 right-3 z-10 flex items-center gap-1">
        <button
          onClick={() => setShowLabels((v) => !v)}
          className="p-1.5 rounded-md bg-white/80 dark:bg-slate-950/70 backdrop-blur-md border border-slate-300/60 dark:border-slate-700/60 text-slate-800 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition"
          title="Toggle 3D labels"
          aria-label="Toggle 3D labels"
        >
          {showLabels ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
        </button>
        <button
          onClick={() => {
            setLocalPreset('overview');
            setResetSignal((n) => n + 1);
          }}
          className="p-1.5 rounded-md bg-white/80 dark:bg-slate-950/70 backdrop-blur-md border border-slate-300/60 dark:border-slate-700/60 text-slate-800 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition"
          title="Reset camera"
          aria-label="Reset camera"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => setForce2D(true)}
          className="px-2 py-1 text-[10px] font-mono rounded-md bg-white/80 dark:bg-slate-950/70 backdrop-blur-md border border-slate-300/60 dark:border-slate-700/60 text-slate-800 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 flex items-center gap-1 transition"
          aria-label="Switch to accessible 2D schematic view"
        >
          <Layers className="w-3 h-3" /> 2D
        </button>
      </div>

      {!props.compact && (
        <div className="absolute bottom-3 left-3 z-10 flex items-center gap-1 flex-wrap">
          {(['overview', 'solar', 'battery', 'grid', 'top'] as CameraPreset[]).map((p) => (
            <button
              key={p}
              onClick={() => {
                setLocalPreset(p);
                setResetSignal((n) => n + 1);
                props.onUserOrbit?.();
              }}
              className={`px-2 py-1 rounded-md text-[10px] font-mono uppercase backdrop-blur-md border transition ${
                localPreset === p
                  ? 'bg-amber-500/90 text-slate-950 border-amber-400 font-semibold'
                  : 'bg-white/75 dark:bg-slate-950/65 text-slate-800 dark:text-slate-200 border-slate-300/50 dark:border-slate-700/50 hover:bg-white dark:hover:bg-slate-800'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      )}

      <div className="absolute bottom-3 right-3 z-10 hidden md:block px-2 py-0.5 rounded-md bg-white/65 dark:bg-slate-950/55 backdrop-blur-sm text-[10px] font-mono text-slate-700 dark:text-slate-300">
        Click asset to inspect · Drag to orbit · Scroll to zoom
      </div>

      <WebGLErrorBoundary fallback={<MicrogridSchematic2D {...props} />}>
        <Canvas
          shadows
          camera={{ position: CAMERA_TARGETS.overview.pos, fov: 44, near: 0.2, far: 120 }}
          dpr={[1, 1.75]}
          gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.04 }}
          style={{ width: '100%', height: '100%' }}
        >
          <SkyAndWeather
            elevationDeg={elevDeg}
            azimuthDeg={azDeg}
            cloudCoveragePct={cloudCov}
            cloudDensity={cloudDens}
            windSpeedMs={windSpd}
            windDirectionDeg={windDir}
            irradianceWm2={irr}
            reducedMotion={!!props.reducedMotion}
            darkUi={!!props.dark}
          />
          <NatureEnvironment
            elevationDeg={elevDeg}
            cloudCoveragePct={cloudCov}
            cloudDensity={cloudDens}
            windSpeedMs={windSpd}
            windDirectionDeg={windDir}
            reducedMotion={!!props.reducedMotion}
          />
          <MicrogridRig
            step={props.step}
            selectedNode={props.selectedNode}
            onSelectNode={props.onSelectNode}
            reducedMotion={!!props.reducedMotion}
            dark={elevDeg < 4}
            showLabels={showLabels}
          />
          <ContactShadows position={[0, -0.33, 0]} opacity={0.34} scale={16} blur={2.4} far={5} />
          <CameraController
            preset={localPreset}
            resetSignal={resetSignal}
            scrollProgress={props.scrollProgress ?? null}
            followScroll={!!props.followScroll}
            reducedMotion={!!props.reducedMotion}
            onUserOrbit={props.onUserOrbit}
          />
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  );
};
