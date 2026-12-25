import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, ContactShadows, RoundedBox, Text } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette, BrightnessContrast } from '@react-three/postprocessing';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { RotateCcw, Eye, EyeOff, Layers } from 'lucide-react';
import type { EnvironmentSettings, StepRow } from '../services/types';
import { cursorBus } from '../services/cursorBus';
import {
  createBatteryAuraMaterial,
  createConduitEnergyMaterial,
  createSolarShimmerMaterial,
} from './energyShaders';
import { MicrogridSchematic2D } from './MicrogridSchematic2D';
import { SkyAndWeather } from './SkyAndWeather';
import { NatureEnvironment } from './NatureEnvironment';
import { CityDistrict } from './CityDistrict';
import { HomeEnergyFlow } from './HomeEnergyFlow';
import {
  createBatteryCabinetTexture,
  createSolarPanelTextureHD,
  loadPBRSet,
} from './pbrAssets';

export type CameraPreset =
  | 'overview'
  | 'ground'
  | 'solar'
  | 'battery'
  | 'building'
  | 'grid'
  | 'aerial'
  | 'landscape';

export type SceneWorld = 'nature' | 'city' | 'flow';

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
  enableBloom?: boolean;
  enableVignette?: boolean;
  enableGrade?: boolean;
  dpr?: [number, number];
  bloomIntensityDark?: number;
  bloomIntensityLight?: number;
  envScale?: number;
  exposure?: number;
  rainCount?: number;
  particleCount?: number;
  qualityLabel?: string;
  grassCount?: number;
  shadowMapSize?: number;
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
  ground: { pos: [2.9, 1.05, 8.9], target: [-0.2, 1.35, -1.0] },
  solar: { pos: [-2.4, 4.9, 2.5], target: [-0.25, 2.35, -1.45] },
  battery: { pos: [-6.4, 2.65, 3.6], target: [-3.95, 1.0, 0.75] },
  building: { pos: [1.6, 2.15, 4.1], target: [-0.25, 1.15, -1.1] },
  grid: { pos: [7.2, 3.5, 4.5], target: [3.95, 1.45, 0.65] },
  aerial: { pos: [0.2, 11.4, 4.8], target: [0.0, 0.25, -0.5] },
  landscape: { pos: [13.5, 4.8, 14.5], target: [-0.6, 1.4, -1.8] },
};

const CITY_CAMERA_TARGETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  overview: { pos: [-27.5, 12.0, 14.0], target: [-3.5, 1.5, -5.0] },
  ground: { pos: [-16.0, 3.8, 14.5], target: [-6.5, 1.8, -5.5] },
  solar: { pos: [-30.0, 8.2, 4.0], target: [-20.0, 0.8, -4.0] },
  battery: { pos: [-15.8, 4.8, 13.0], target: [-9.2, 1.1, 5.2] },
  building: { pos: [4.5, 8.5, 12.5], target: [5.5, 2.2, -3.5] },
  grid: { pos: [-19.5, 7.6, -21.5], target: [-9.2, 1.8, -9.5] },
  aerial: { pos: [-4.0, 29.0, 16.0], target: [-4.0, 0.0, -4.0] },
  landscape: { pos: [26.0, 14.0, 18.0], target: [-4.5, 1.2, -5.0] },
};

const SCROLL_KEYFRAMES: { t: number; pos: [number, number, number]; target: [number, number, number] }[] = [
  { t: 0.0, pos: [7.6, 2.85, 9.2], target: [-0.4, 2.45, -1.4] },
  { t: 0.28, pos: [-2.2, 4.2, 2.8], target: [-0.25, 2.45, -1.45] },
  { t: 0.54, pos: [-6.5, 2.6, 3.7], target: [-3.95, 1.0, 0.75] },
  { t: 0.76, pos: [1.6, 2.15, 4.1], target: [-0.25, 1.15, -1.1] },
  { t: 0.94, pos: [7.3, 3.2, 4.8], target: [3.9, 1.5, 0.6] },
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
  const gamma = ((2 * Math.PI) / 365) * (doy - 1 + (utcHours - 12) / 24);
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
  const solarMin = (((utcHours * 60 + eqtime + 4 * lonDeg) % 1440) + 1440) % 1440;
  const haDeg = solarMin / 4 - 180;
  const ha = (haDeg * Math.PI) / 180;
  const lat = (latDeg * Math.PI) / 180;
  const cosZ = Math.max(-1, Math.min(1, Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(ha)));
  const zen = Math.acos(cosZ);
  const elev = 90 - (zen * 180) / Math.PI;
  const sinZ = Math.max(1e-6, Math.sin(zen));
  const cosAz = Math.max(
    -1,
    Math.min(1, (Math.sin(decl) * Math.cos(lat) - Math.cos(decl) * Math.sin(lat) * Math.cos(ha)) / sinZ)
  );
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
  const count = 8;
  const instRef = useRef<THREE.InstancedMesh | null>(null);
  const phase = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tangent = useMemo(() => new THREE.Vector3(), []);
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);

  const curve = useMemo(() => {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const mid = a.clone().lerp(b, 0.5);
    mid.y += midOffsetY;
    return new THREE.QuadraticBezierCurve3(a, mid, b);
  }, [start, end, midOffsetY]);

  const tubeGeom = useMemo(() => new THREE.TubeGeometry(curve, 30, cableRadius, 8, false), [curve, cableRadius]);
  const sleeveGeom = useMemo(() => new THREE.TubeGeometry(curve, 30, cableRadius * 1.48, 8, false), [curve, cableRadius]);
  const energyMat = useMemo(() => createConduitEnergyMaterial(color), [color]);
  const pulseGeom = useMemo(() => new THREE.CapsuleGeometry(0.048, 0.16, 4, 8), []);

  useEffect(() => {
    return () => {
      tubeGeom.dispose();
      sleeveGeom.dispose();
      energyMat.dispose();
      pulseGeom.dispose();
    };
  }, [tubeGeom, sleeveGeom, energyMat, pulseGeom]);

  useFrame((state, delta) => {
    const absP = Math.abs(powerW);
    const active = absP > 1;
    const speed = Math.min(1.5, 0.24 + absP / 300);

    energyMat.uniforms.uTime.value = state.clock.elapsedTime;
    energyMat.uniforms.uColor.value.set(color);
    energyMat.uniforms.uSpeed.value = speed * 1.25;
    energyMat.uniforms.uDirection.value = reverse ? -1.0 : 1.0;
    energyMat.uniforms.uActive.value = active ? 1.0 : 0.0;
    energyMat.uniforms.uIntensity.value = active ? Math.min(0.95, 0.58 + absP / 650) : 0.14;

    const mesh = instRef.current;
    if (!mesh) return;
    if (!reducedMotion && active) {
      phase.current = (phase.current + delta * speed) % 1;
    }
    const scaleBoost = Math.min(1.3, 0.78 + absP / 420);
    for (let i = 0; i < count; i++) {
      if (!active) {
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      let t = (phase.current + i / count) % 1;
      if (reverse) t = 1 - t;
      const pos = curve.getPoint(t);
      tangent.copy(curve.getTangent(t)).multiplyScalar(reverse ? -1 : 1).normalize();
      quat.setFromUnitVectors(up, tangent);
      dummy.position.copy(pos);
      dummy.quaternion.copy(quat);
      const fade = Math.sin(t * Math.PI);
      const s = scaleBoost * (0.58 + 0.42 * fade);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  const active = Math.abs(powerW) > 1;
  return (
    <group>
      <mesh geometry={tubeGeom} castShadow>
        <meshStandardMaterial color={active ? '#172033' : '#334155'} roughness={0.55} metalness={0.58} />
      </mesh>
      <mesh geometry={sleeveGeom} material={energyMat} />
      <instancedMesh ref={instRef} args={[pulseGeom, undefined, count]}>
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1.08}
        />
      </instancedMesh>
    </group>
  );
}

function CatenaryWire({
  start,
  end,
  sag = 0.25,
  color = '#1e293b',
  radius = 0.017,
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
    return new THREE.TubeGeometry(curve, 22, radius, 6, false);
  }, [start, end, sag, radius]);

  useEffect(() => {
    return () => geom.dispose();
  }, [geom]);

  return (
    <mesh geometry={geom} castShadow>
      <meshStandardMaterial color={color} roughness={0.6} metalness={0.5} />
    </mesh>
  );
}

function CameraController({
  preset,
  worldMode,
  resetSignal,
  scrollProgress,
  followScroll,
  reducedMotion,
  onUserOrbit,
}: {
  preset: CameraPreset;
  worldMode: SceneWorld;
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
    const table = worldMode === 'city' ? CITY_CAMERA_TARGETS : CAMERA_TARGETS;
    const cfg = table[preset] ?? table.overview;
    desiredPos.current.set(...cfg.pos);
    desiredTarget.current.set(...cfg.target);
    snapping.current = true;
  }, [preset, worldMode, resetSignal]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    if (worldMode === 'nature' && followScroll && scrollProgress !== null && scrollProgress >= 0 && scrollProgress <= 1) {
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
      const k = reducedMotion ? 1 : Math.min(1, delta * 5.0);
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
      dampingFactor={0.068}
      minDistance={3.0}
      maxDistance={worldMode === 'city' ? 52 : 18.5}
      maxPolarAngle={Math.PI / 2.08}
      onStart={() => {
        snapping.current = false;
        cursorBus.setDragging(true);
        onUserOrbit?.();
      }}
      onEnd={() => cursorBus.setDragging(false)}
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
  isWet,
}: {
  step: StepRow | null;
  selectedNode: string | null;
  onSelectNode: (node: string) => void;
  reducedMotion: boolean;
  dark: boolean;
  showLabels: boolean;
  isWet: boolean;
}) {
  const pvW = step?.pv_w ?? 0;
  const loadW = step?.load_w ?? 0;
  const batW = step?.applied_b_w ?? 0;
  const gridW = step?.grid_w ?? 0;
  const soc = Math.max(0, Math.min(1, step?.soc_after ?? 0.5));
  const degraded = step?.degraded_mode ?? false;

  const panelTex = useMemo(() => createSolarPanelTextureHD(), []);
  const wallPbr = useMemo(() => loadPBRSet('wall', 2, 1), []);
  const concretePbr = useMemo(() => loadPBRSet('concrete', 3, 2), []);
  const battTex = useMemo(() => createBatteryCabinetTexture(), []);
  const solarShimmerMat = useMemo(() => createSolarShimmerMaterial(), []);
  const battAuraMat = useMemo(() => createBatteryAuraMaterial(), []);

  useEffect(() => {
    return () => {
      panelTex.map.dispose();
      panelTex.bumpMap.dispose();
      panelTex.roughnessMap.dispose();
      wallPbr.dispose();
      concretePbr.dispose();
      battTex.map.dispose();
      battTex.bumpMap.dispose();
      solarShimmerMat.dispose();
      battAuraMat.dispose();
    };
  }, [panelTex, wallPbr, concretePbr, battTex, solarShimmerMat, battAuraMat]);

  const hvacFan1Ref = useRef<THREE.Mesh | null>(null);
  const hvacFan2Ref = useRef<THREE.Mesh | null>(null);
  const battFanRef = useRef<THREE.Mesh | null>(null);
  const pulseStripRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const beaconMatRef = useRef<THREE.MeshStandardMaterial | null>(null);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    solarShimmerMat.uniforms.uTime.value = reducedMotion ? 0 : t;
    solarShimmerMat.uniforms.uPvNorm.value = Math.max(0, Math.min(1.2, pvW / 320));
    battAuraMat.uniforms.uTime.value = reducedMotion ? 0 : t;
    battAuraMat.uniforms.uColor.value.set(degraded ? '#f43f5e' : batW > 1 ? '#10b981' : batW < -1 ? '#22d3ee' : '#64748b');
    battAuraMat.uniforms.uDirection.value = degraded ? 2.5 : batW > 1 ? -1.0 : batW < -1 ? 1.0 : 0.0;
    battAuraMat.uniforms.uStrength.value = degraded ? 0.58 : Math.abs(batW) > 1 ? 0.44 : 0.12;
    if (reducedMotion) return;
    const hvacSpd = 1.2 + Math.min(7, loadW / 65);
    if (hvacFan1Ref.current) hvacFan1Ref.current.rotation.y += delta * hvacSpd;
    if (hvacFan2Ref.current) hvacFan2Ref.current.rotation.y -= delta * hvacSpd * 0.85;
    if (battFanRef.current && Math.abs(batW) > 1) {
      battFanRef.current.rotation.z += delta * (1.5 + Math.min(8, Math.abs(batW) / 45));
    }
    if (pulseStripRef.current) {
      pulseStripRef.current.emissiveIntensity =
        Math.abs(batW) > 1 ? 0.9 + Math.sin(t * (batW > 0 ? 5.5 : 4.2)) * 0.5 : 0.25;
    }
    if (beaconMatRef.current) {
      beaconMatRef.current.emissiveIntensity = degraded
        ? 1.1 + Math.sin(t * 9.0) * 0.9
        : 1.35 + Math.sin(t * 2.4) * 0.25;
    }
  });

  const pvGlow = Math.min(0.48, (pvW / 450) * 0.36);
  const winGlow = Math.min(1.2, 0.16 + loadW / 380);
  const socColor = soc < 0.22 ? '#f43f5e' : soc < 0.45 ? '#f59e0b' : '#10b981';
  const battStateColor = degraded ? '#f43f5e' : batW > 1 ? '#10b981' : batW < -1 ? '#22d3ee' : '#94a3b8';
  const labelOutline = dark ? '#020617' : '#ffffff';

  const hover = (node: 'pv' | 'battery' | 'load' | 'grid' | 'bus') => ({
    onPointerOver: (e: any) => {
      e.stopPropagation();
      cursorBus.setInspect(node);
    },
    onPointerOut: () => cursorBus.setInspect(null),
  });

  return (
    <group position={[0, -0.32, 0]}>
      <RoundedBox args={[12.8, 0.28, 7.6]} radius={0.08} position={[0, -0.16, -0.2]} receiveShadow castShadow>
        <meshStandardMaterial
          map={concretePbr.map}
          normalMap={concretePbr.normalMap}
          roughnessMap={concretePbr.roughnessMap}
          color={isWet ? '#9aa3ad' : dark ? '#9da7b2' : '#d6dce2'}
          roughness={isWet ? 0.36 : 0.9}
          metalness={isWet ? 0.14 : 0.04}
        />
      </RoundedBox>
      <RoundedBox args={[13.06, 0.1, 7.86]} radius={0.025} position={[0, -0.27, -0.2]} receiveShadow>
        <meshStandardMaterial color={dark ? '#475569' : '#94a3b8'} roughness={0.84} />
      </RoundedBox>

      <group position={[-0.25, 0, -1.45]} onClick={() => onSelectNode('load')} {...hover('load')}>
        <RoundedBox args={[4.5, 0.18, 2.9]} radius={0.03} position={[0, 0.09, 0]} receiveShadow castShadow>
          <meshStandardMaterial color={dark ? '#334155' : '#8c96a2'} roughness={0.9} />
        </RoundedBox>

        <RoundedBox args={[4.15, 2.05, 2.55]} radius={0.04} position={[0, 1.2, 0]} castShadow receiveShadow>
          <meshStandardMaterial
            map={wallPbr.map}
            normalMap={wallPbr.normalMap}
            normalScale={new THREE.Vector2(0.65, 0.65)}
            roughnessMap={wallPbr.roughnessMap}
            color={selectedNode === 'load' ? '#b8d5f5' : '#e6e8ea'}
            roughness={0.88}
            metalness={0.03}
          />
        </RoundedBox>

        <mesh position={[-2.13, 1.28, 1.24]} castShadow>
          <cylinderGeometry args={[0.036, 0.036, 2.26, 8]} />
          <meshStandardMaterial color="#334155" metalness={0.68} roughness={0.38} />
        </mesh>
        <mesh position={[0, 2.22, 1.4]} castShadow>
          <boxGeometry args={[4.38, 0.07, 0.08]} />
          <meshStandardMaterial color="#334155" metalness={0.65} roughness={0.4} />
        </mesh>

        <RoundedBox args={[4.42, 0.2, 2.82]} radius={0.03} position={[0, 2.28, 0]} castShadow receiveShadow>
          <meshStandardMaterial color={dark ? '#1e293b' : '#475569'} roughness={0.5} metalness={0.4} />
        </RoundedBox>
        <mesh position={[0, 2.39, 0]} receiveShadow>
          <boxGeometry args={[4.06, 0.03, 2.46]} />
          <meshStandardMaterial color={dark ? '#283244' : '#64748b'} roughness={0.92} />
        </mesh>

        {[-1.35, -0.45, 0.95].map((x) => (
          <group key={x} position={[x, 1.24, 1.28]}>
            <mesh>
              <boxGeometry args={[0.74, 0.88, 0.07]} />
              <meshStandardMaterial color="#334155" metalness={0.65} roughness={0.32} />
            </mesh>
            <mesh position={[0, 0, 0.026]}>
              <boxGeometry args={[0.62, 0.76, 0.03]} />
              <meshPhysicalMaterial
                color={dark ? '#7dd3fc' : '#264f73'}
                emissive={dark ? '#fde68a' : '#0c4a6e'}
                emissiveIntensity={dark ? Math.min(0.95, winGlow * 0.48) : 0.06}
                roughness={0.08}
                metalness={0.18}
                clearcoat={1.0}
                clearcoatRoughness={0.06}
                reflectivity={0.95}
              />
            </mesh>
            <mesh position={[0, 0, 0.046]}>
              <boxGeometry args={[0.026, 0.76, 0.016]} />
              <meshStandardMaterial color="#1e293b" metalness={0.72} roughness={0.3} />
            </mesh>
            <mesh position={[0, 0, 0.046]}>
              <boxGeometry args={[0.62, 0.026, 0.016]} />
              <meshStandardMaterial color="#1e293b" metalness={0.72} roughness={0.3} />
            </mesh>
            <mesh position={[0, -0.44, 0.05]}>
              <boxGeometry args={[0.78, 0.04, 0.1]} />
              <meshStandardMaterial color="#475569" roughness={0.6} />
            </mesh>
          </group>
        ))}

        <group position={[0.22, 0.62, 1.29]}>
          <mesh>
            <boxGeometry args={[0.7, 0.96, 0.06]} />
            <meshStandardMaterial color="#1e293b" metalness={0.52} roughness={0.38} />
          </mesh>
          <mesh position={[0, 0, 0.03]}>
            <boxGeometry args={[0.56, 0.84, 0.022]} />
            <meshStandardMaterial
              color={dark ? '#0ea5e9' : '#64748b'}
              emissive={dark ? '#38bdf8' : '#000000'}
              emissiveIntensity={dark ? 0.22 : 0}
              roughness={0.2}
              metalness={0.5}
            />
          </mesh>
          <mesh position={[0, 0.56, 0.28]} castShadow>
            <boxGeometry args={[0.98, 0.06, 0.52]} />
            <meshStandardMaterial color="#334155" metalness={0.68} roughness={0.35} />
          </mesh>
          {dark && <pointLight position={[0, 0.45, 0.36]} color="#fed7aa" intensity={1.8} distance={3.2} decay={2} />}
        </group>

        <group position={[1.76, 1.12, 1.32]}>
          <RoundedBox args={[0.38, 0.52, 0.16]} radius={0.02} castShadow>
            <meshStandardMaterial color="#e2e8f0" roughness={0.42} metalness={0.32} />
          </RoundedBox>
          <mesh position={[0, 0.1, 0.086]}>
            <boxGeometry args={[0.24, 0.1, 0.015]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
          <mesh position={[0.08, -0.08, 0.086]}>
            <sphereGeometry args={[0.026, 8, 8]} />
            <meshStandardMaterial
              color={pvW > 1 ? '#10b981' : '#f59e0b'}
              emissive={pvW > 1 ? '#10b981' : '#f59e0b'}
              emissiveIntensity={1.4}
              toneMapped={false}
            />
          </mesh>
        </group>

        <group position={[1.38, 2.58, -0.68]}>
          <RoundedBox args={[0.88, 0.4, 0.62]} radius={0.03} castShadow>
            <meshStandardMaterial color={dark ? '#475569' : '#94a3b8'} metalness={0.48} roughness={0.44} />
          </RoundedBox>
          <mesh ref={hvacFan1Ref} position={[-0.2, 0.22, 0]}>
            <boxGeometry args={[0.32, 0.03, 0.07]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
          <mesh ref={hvacFan2Ref} position={[0.2, 0.22, 0]}>
            <boxGeometry args={[0.32, 0.03, 0.07]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
        </group>

        <mesh position={[-1.42, 1.32, 1.32]}>
          <cylinderGeometry args={[0.04, 0.04, 2.15, 8]} />
          <meshStandardMaterial color="#475569" metalness={0.72} roughness={0.3} />
        </mesh>

        {showLabels && (
          <Text
            position={[1.05, 1.94, 1.38]}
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
          position={[-0.25, 2.7, 0.28]}
          rotation={[0.3, 0, 0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectNode('pv');
          }}
          {...hover('pv')}
        >
          {[-1.25, 0, 1.25].map((rx) => (
            <mesh key={rx} position={[rx, -0.15, -0.35]} castShadow>
              <boxGeometry args={[0.08, 0.38, 0.08]} />
              <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.28} />
            </mesh>
          ))}
          <mesh position={[0, -0.05, -0.36]}>
            <boxGeometry args={[3.22, 0.055, 0.06]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.24} />
          </mesh>
          <mesh position={[0, -0.05, 0.36]}>
            <boxGeometry args={[3.22, 0.055, 0.06]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.24} />
          </mesh>

          {[-1.2, -0.4, 0.4, 1.2].map((px) =>
            [-0.44, 0.44].map((pz) => (
              <group key={`${px}-${pz}`} position={[px, 0, pz]}>
                <RoundedBox args={[0.76, 0.048, 0.82]} radius={0.01} castShadow>
                  <meshStandardMaterial
                    color={selectedNode === 'pv' ? '#f59e0b' : '#cbd5e1'}
                    metalness={0.84}
                    roughness={0.26}
                  />
                </RoundedBox>
                <mesh position={[0, 0.028, 0]} receiveShadow>
                  <boxGeometry args={[0.71, 0.012, 0.77]} />
                  <meshPhysicalMaterial
                    map={panelTex.map}
                    bumpMap={panelTex.bumpMap}
                    bumpScale={0.012}
                    roughnessMap={panelTex.roughnessMap}
                    roughness={0.12}
                    metalness={0.52}
                    clearcoat={0.92}
                    clearcoatRoughness={0.08}
                    emissive="#f59e0b"
                    emissiveIntensity={pvGlow * 0.75}
                  />
                </mesh>
                <mesh position={[0, 0.036, 0]} rotation={[-Math.PI / 2, 0, 0]} material={solarShimmerMat}>
                  <planeGeometry args={[0.71, 0.77]} />
                </mesh>
              </group>
            ))
          )}

          {showLabels && (
            <Text
              position={[0, 0.64, -0.1]}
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

      <group position={[-3.95, 0, 0.75]} onClick={() => onSelectNode('battery')} {...hover('battery')}>
        <RoundedBox args={[2.18, 0.16, 1.58]} radius={0.03} position={[0, 0.08, 0]} receiveShadow castShadow>
          <meshStandardMaterial color={dark ? '#334155' : '#94a3b8'} roughness={0.86} />
        </RoundedBox>
        <RoundedBox args={[1.92, 1.72, 1.28]} radius={0.05} position={[0, 1.02, 0]} castShadow receiveShadow>
          <meshStandardMaterial
            map={battTex.map}
            bumpMap={battTex.bumpMap}
            bumpScale={0.018}
            color={selectedNode === 'battery' ? '#86efac' : '#ffffff'}
            metalness={0.56}
            roughness={0.36}
          />
        </RoundedBox>
        <mesh position={[0, 1.02, 0.65]}>
          <boxGeometry args={[0.028, 1.48, 0.02]} />
          <meshStandardMaterial color="#0f172a" />
        </mesh>
        <mesh position={[0.14, 0.98, 0.665]}>
          <boxGeometry args={[0.04, 0.24, 0.03]} />
          <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[-0.14, 0.98, 0.665]}>
          <boxGeometry args={[0.04, 0.24, 0.03]} />
          <meshStandardMaterial color="#1e293b" metalness={0.8} roughness={0.3} />
        </mesh>

        {[-0.93, 0.93].map((sx) => (
          <group key={sx} position={[sx, 1.02, 0.64]}>
            <mesh>
              <boxGeometry args={[0.035, 1.56, 0.028]} />
              <meshStandardMaterial
                ref={sx < 0 ? pulseStripRef : undefined}
                color={battStateColor}
                emissive={battStateColor}
                emissiveIntensity={Math.abs(batW) > 1 ? 0.76 : 0.18}
              />
            </mesh>
            <mesh position={[0, 0, 0.02]} material={battAuraMat}>
              <planeGeometry args={[0.16, 1.58]} />
            </mesh>
          </group>
        ))}

        <group position={[-0.5, 0.96, 0.66]}>
          <mesh>
            <boxGeometry args={[0.25, 1.06, 0.03]} />
            <meshStandardMaterial color="#0b1220" />
          </mesh>
          {Array.from({ length: 10 }).map((_, idx) => {
            const filled = (idx + 1) / 10 <= soc + 0.02;
            return (
              <mesh key={idx} position={[0, -0.43 + idx * 0.095, 0.02]}>
                <boxGeometry args={[0.175, 0.068, 0.015]} />
                <meshStandardMaterial
                  color={filled ? socColor : '#1e293b'}
                  emissive={filled ? socColor : '#000000'}
                  emissiveIntensity={filled ? 0.92 : 0}
                />
              </mesh>
            );
          })}
        </group>

        <group position={[0.97, 1.28, 0]} rotation={[0, Math.PI / 2, 0]}>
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
          <cylinderGeometry args={[0.07, 0.085, 0.14, 12]} />
          <meshStandardMaterial
            ref={beaconMatRef}
            color={battStateColor}
            emissive={battStateColor}
            emissiveIntensity={1.4}
            toneMapped={false}
          />
        </mesh>

        {showLabels && (
          <>
            <Text
              position={[0, 2.4, 0]}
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
              position={[0, 2.12, 0]}
              fontSize={0.16}
              color={dark ? '#e2e8f0' : '#1e293b'}
              anchorX="center"
              anchorY="bottom"
              outlineWidth={0.012}
              outlineColor={labelOutline}
            >
              {`${batW >= 0 ? '+' : ''}${batW.toFixed(0)} W · ${batW > 1 ? 'DIS' : batW < -1 ? 'CHG' : 'IDLE'}`}
            </Text>
          </>
        )}
      </group>

      <group position={[0, 0.44, 0.72]} onClick={() => onSelectNode('bus')} {...hover('bus')}>
        <RoundedBox args={[1.42, 0.72, 0.98]} radius={0.05} castShadow receiveShadow>
          <meshStandardMaterial
            color={degraded ? '#7f1d1d' : dark ? '#18263b' : '#334155'}
            metalness={0.6}
            roughness={0.3}
          />
        </RoundedBox>
        <mesh position={[0, 0.38, 0]}>
          <boxGeometry args={[1.18, 0.06, 0.74]} />
          <meshStandardMaterial
            color={degraded ? '#be123c' : '#0891b2'}
            emissive={degraded ? '#f43f5e' : '#06b6d4'}
            emissiveIntensity={degraded ? 1.05 : 0.62}
          />
        </mesh>
        <Text
          position={[0, 0.02, 0.51]}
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

      <group position={[4.15, 0, 0.65]} onClick={() => onSelectNode('grid')} {...hover('grid')}>
        <RoundedBox args={[1.9, 0.16, 2.08]} radius={0.03} position={[-0.25, 0.08, 0.38]} receiveShadow castShadow>
          <meshStandardMaterial color={dark ? '#334155' : '#94a3b8'} roughness={0.88} />
        </RoundedBox>

        <group position={[-0.35, 0.62, 0.72]}>
          <RoundedBox args={[1.05, 0.92, 0.88]} radius={0.04} castShadow receiveShadow>
            <meshStandardMaterial
              color={selectedNode === 'grid' ? '#0284c7' : dark ? '#334155' : '#64748b'}
              metalness={0.65}
              roughness={0.36}
            />
          </RoundedBox>
          {[-0.4, -0.2, 0, 0.2, 0.4].map((fz) => (
            <mesh key={fz} position={[0.56, 0, fz]}>
              <boxGeometry args={[0.08, 0.72, 0.04]} />
              <meshStandardMaterial color={dark ? '#1e293b' : '#475569'} metalness={0.72} roughness={0.35} />
            </mesh>
          ))}
          <mesh position={[-0.18, 0.62, -0.15]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.16, 0.16, 0.62, 12]} />
            <meshStandardMaterial color="#475569" metalness={0.55} roughness={0.4} />
          </mesh>
          {[-0.3, 0, 0.3].map((ix) => (
            <group key={ix} position={[ix, 0.64, 0.18]}>
              <mesh>
                <cylinderGeometry args={[0.045, 0.065, 0.34, 10]} />
                <meshStandardMaterial color="#cbd5e1" roughness={0.18} metalness={0.2} />
              </mesh>
              <mesh position={[0, 0.08, 0]}>
                <torusGeometry args={[0.068, 0.014, 6, 12]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.2} />
              </mesh>
            </group>
          ))}
        </group>

        <mesh position={[0.25, 1.88, -0.25]} castShadow>
          <cylinderGeometry args={[0.075, 0.135, 3.76, 12]} />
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

        <group position={[2.8, 0, -2.5]}>
          <mesh position={[0, 1.8, 0]} castShadow>
            <cylinderGeometry args={[0.065, 0.11, 3.6, 10]} />
            <meshStandardMaterial color={dark ? '#475569' : '#64748b'} metalness={0.62} roughness={0.45} />
          </mesh>
          <mesh position={[0, 3.2, 0]} castShadow>
            <boxGeometry args={[1.35, 0.08, 0.08]} />
            <meshStandardMaterial color="#334155" metalness={0.7} />
          </mesh>
        </group>

        <CatenaryWire start={[-0.4, 3.48, -0.25]} end={[-0.65, 1.38, 0.9]} sag={0.35} />
        <CatenaryWire start={[0.25, 3.48, -0.25]} end={[-0.35, 1.38, 0.9]} sag={0.32} />
        <CatenaryWire start={[0.9, 3.48, -0.25]} end={[-0.05, 1.38, 0.9]} sag={0.38} />
        <CatenaryWire start={[-0.4, 3.48, -0.25]} end={[2.25, 3.24, -2.5]} sag={0.42} color="#334155" />
        <CatenaryWire start={[0.25, 3.48, -0.25]} end={[2.8, 3.24, -2.5]} sag={0.44} color="#334155" />
        <CatenaryWire start={[0.9, 3.48, -0.25]} end={[3.35, 3.24, -2.5]} sag={0.46} color="#334155" />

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
  const [worldMode, setWorldMode] = useState<SceneWorld>('nature');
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

  const usePreview = props.env?.visualPreview === true && !props.env?.syncToClock;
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
      ? props.env?.timeOfDay ?? '07:00'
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
            className="absolute top-3 right-3 px-2.5 py-1 text-[11px] font-mono rounded-md ss-btn-ghost"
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
      className="relative w-full h-full min-h-[360px] rounded-xl border border-slate-300/60 dark:border-cyan-500/20 overflow-hidden bg-slate-900"
      style={{
        boxShadow: props.dark
          ? '0 0 0 1px rgba(148,163,184,0.12), 0 22px 54px -18px rgba(0,0,0,0.68), inset 0 0 42px rgba(4,8,16,0.34)'
          : '0 16px 40px -18px rgba(15,23,42,0.22)',
      }}
    >
      <div className="absolute top-3 left-3 z-10 flex flex-col gap-1.5 max-w-[78%]">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="px-2.5 py-1 rounded-full bg-white/90 dark:bg-slate-950/85 backdrop-blur-md border border-slate-300/80 dark:border-slate-600/70 shadow-sm text-[10px] font-mono uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-1.5 font-semibold">
            <span className={`w-1.5 h-1.5 rounded-full ${usePreview ? 'bg-amber-500' : 'bg-emerald-500 ss-live-dot'}`} />
            {usePreview ? 'Visual Preview · Env Controls' : '3D Telemetry · Simulated Plant'}
          </span>
          <div className="inline-flex items-center rounded-full bg-white/90 dark:bg-slate-950/85 backdrop-blur-md border border-slate-300/80 dark:border-slate-600/70 shadow-sm p-0.5 text-[9.5px] font-mono">
            {([
              ['nature', 'Nature'],
              ['city', 'City'],
              ['flow', 'Flow'],
            ] as [SceneWorld, string][]).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setWorldMode(id);
                  if (id !== 'flow') setResetSignal((n) => n + 1);
                }}
                className={`px-2 py-0.5 rounded-full uppercase font-semibold transition ${
                  worldMode === id
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-700 dark:text-slate-200 hover:text-cyan-500'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          <span className="hidden sm:inline-block px-2.5 py-1 rounded-full bg-white/85 dark:bg-slate-950/80 backdrop-blur-md border border-slate-300/75 dark:border-slate-600/65 shadow-sm text-[10px] font-mono text-slate-800 dark:text-slate-200 tabular-nums font-medium">
            Sun {elevDeg.toFixed(0)}° · Cloud {cloudCov.toFixed(0)}% · Wind {windSpd.toFixed(1)} m/s
          </span>
        </div>
        {props.onQuickWeather && (
          <div className="flex items-center gap-1 flex-wrap">
            {QUICK_WEATHER.map((w) => (
              <button
                key={w.key}
                onClick={() => props.onQuickWeather?.(w.key)}
                className="px-2 py-0.5 rounded-full bg-white/85 dark:bg-slate-950/80 hover:bg-amber-500 hover:text-slate-950 dark:hover:bg-amber-400 dark:hover:text-slate-950 backdrop-blur-md border border-slate-300/75 dark:border-slate-600/65 shadow-sm text-[9px] font-mono uppercase font-semibold text-slate-900 dark:text-slate-100 transition"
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
          className="p-1.5 rounded-md bg-white/90 dark:bg-slate-950/85 backdrop-blur-md border border-slate-300/80 dark:border-slate-600/70 shadow-sm text-slate-900 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 transition"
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
          className="p-1.5 rounded-md bg-white/90 dark:bg-slate-950/85 backdrop-blur-md border border-slate-300/80 dark:border-slate-600/70 shadow-sm text-slate-900 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 transition"
          title="Reset camera"
          aria-label="Reset camera"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => setForce2D(true)}
          className="px-2 py-1 text-[10px] font-mono font-semibold rounded-md bg-white/90 dark:bg-slate-950/85 backdrop-blur-md border border-slate-300/80 dark:border-slate-600/70 shadow-sm text-slate-900 dark:text-slate-100 hover:bg-white dark:hover:bg-slate-800 flex items-center gap-1 transition"
          aria-label="Switch to accessible 2D schematic view"
        >
          <Layers className="w-3 h-3" /> 2D
        </button>
      </div>

      {!props.compact && (
        <div className="absolute bottom-3 left-3 z-10 flex items-center gap-1 flex-wrap max-w-[70%]">
          {(['overview', 'ground', 'solar', 'battery', 'building', 'grid', 'aerial', 'landscape'] as CameraPreset[]).map((p) => (
            <button
              key={p}
              onClick={() => {
                setLocalPreset(p);
                setResetSignal((n) => n + 1);
                props.onUserOrbit?.();
              }}
              className={`px-2 py-1 rounded-md text-[9.5px] font-mono uppercase backdrop-blur-md border shadow-sm transition ${
                localPreset === p
                  ? 'bg-amber-500 text-slate-950 border-amber-600 font-bold'
                  : 'bg-white/90 dark:bg-slate-950/85 text-slate-900 dark:text-slate-100 border-slate-300/80 dark:border-slate-600/70 font-medium hover:bg-white dark:hover:bg-slate-800'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      )}

      {!props.compact && props.step && worldMode !== 'flow' && (
        <div className="absolute bottom-11 right-3 z-10 hidden sm:block px-3 py-2 rounded-lg bg-white/90 dark:bg-slate-950/85 backdrop-blur-md border border-slate-300/80 dark:border-slate-600/70 shadow-sm text-[10px] font-mono">
          <div className="text-[8.5px] uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
            Power Flow · Simulated
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 tabular-nums">
            <span className="text-amber-600 dark:text-amber-400 font-semibold">PV {props.step.pv_w.toFixed(1)} W</span>
            <span className="text-sky-600 dark:text-sky-400 font-semibold">Load {props.step.load_w.toFixed(1)} W</span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              {props.step.applied_b_w > 1 ? `Dis ${props.step.applied_b_w.toFixed(1)}` : props.step.applied_b_w < -1 ? `Chg ${Math.abs(props.step.applied_b_w).toFixed(1)}` : `Idle ${Math.abs(props.step.applied_b_w).toFixed(1)}`} W
            </span>
            <span className="text-cyan-600 dark:text-cyan-400 font-semibold">
              {props.step.grid_w >= 0 ? 'Imp' : 'Exp'} {Math.abs(props.step.grid_w).toFixed(1)} W
            </span>
          </div>
        </div>
      )}

      <div className="absolute bottom-3 right-3 z-10 hidden md:block px-2.5 py-1 rounded-md bg-white/85 dark:bg-slate-950/80 backdrop-blur-md border border-slate-300/75 dark:border-slate-600/65 shadow-sm text-[10px] font-mono text-slate-800 dark:text-slate-200">
        {worldMode === 'flow' ? 'Click any node to inspect · SVG Power Flow' : 'Click asset to inspect · Drag to orbit · Scroll to zoom'}
      </div>

      {worldMode === 'flow' ? (
        <HomeEnergyFlow
          step={props.step}
          dark={props.dark}
          reducedMotion={props.reducedMotion}
          onSelectNode={props.onSelectNode}
        />
      ) : (
      <WebGLErrorBoundary fallback={<MicrogridSchematic2D {...props} />}>
        <Canvas
          key={`${props.qualityLabel ?? 'high'}-${props.shadowMapSize ?? 2048}`}
          shadows
          camera={{ position: CAMERA_TARGETS.overview.pos, fov: 44, near: 0.2, far: 185 }}
          dpr={props.dpr ?? [1.35, 1.5]}
          gl={{
            antialias: (props.qualityLabel ?? 'high') !== 'performance',
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: props.exposure ?? 1.05,
          }}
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
            shadowMapSize={props.shadowMapSize ?? 2048}
            envScale={props.envScale ?? 1.0}
            rainCount={props.rainCount ?? 380}
            fogNear={worldMode === 'city' ? 52 : 22}
            fogFar={worldMode === 'city' ? 132 : 62}
          />
          {worldMode === 'city' ? (
            <CityDistrict
              night={elevDeg < 4}
              isWet={cloudCov >= 78 && cloudDens >= 0.78}
              showLabels={showLabels}
              onSelect={props.onSelectNode}
              soc={props.step?.soc_after ?? 0.5}
              batteryW={props.step?.applied_b_w ?? 0}
              pvW={props.step?.pv_w ?? 0}
              gridW={props.step?.grid_w ?? 0}
              loadW={props.step?.load_w ?? 0}
              reducedMotion={!!props.reducedMotion}
            />
          ) : (
            <>
              <NatureEnvironment
                elevationDeg={elevDeg}
                cloudCoveragePct={cloudCov}
                cloudDensity={cloudDens}
                windSpeedMs={windSpd}
                windDirectionDeg={windDir}
                reducedMotion={!!props.reducedMotion}
                grassCount={props.grassCount ?? 1500}
                particleCount={props.particleCount ?? 100}
              />
              <MicrogridRig
                step={props.step}
                selectedNode={props.selectedNode}
                onSelectNode={props.onSelectNode}
                reducedMotion={!!props.reducedMotion}
                dark={elevDeg < 4}
                showLabels={showLabels}
                isWet={cloudCov >= 78 && cloudDens >= 0.78}
              />
              <ContactShadows
                position={[0, -0.33, 0]}
                opacity={0.32}
                scale={16}
                blur={2.2}
                far={5}
                frames={1}
                resolution={256}
              />
            </>
          )}
          <CameraController
            preset={localPreset}
            worldMode={worldMode}
            resetSignal={resetSignal}
            scrollProgress={props.scrollProgress ?? null}
            followScroll={!!props.followScroll}
            reducedMotion={!!props.reducedMotion}
            onUserOrbit={props.onUserOrbit}
          />
          {(props.enableBloom || props.enableVignette || props.enableGrade) && !props.reducedMotion && (
            <WebGLErrorBoundary fallback={null}>
              {props.enableGrade ? (
                <EffectComposer multisampling={0}>
                  <Bloom
                    mipmapBlur
                    levels={7}
                    luminanceThreshold={0.95}
                    intensity={props.dark ? (props.bloomIntensityDark ?? 0.42) : (props.bloomIntensityLight ?? 0.2)}
                  />
                  <BrightnessContrast brightness={0.02} contrast={0.08} />
                  <Vignette eskil={false} offset={0.28} darkness={props.dark ? 0.38 : 0.14} />
                </EffectComposer>
              ) : (
                <EffectComposer multisampling={0}>
                  <Bloom
                    mipmapBlur
                    levels={5}
                    luminanceThreshold={0.95}
                    intensity={props.dark ? (props.bloomIntensityDark ?? 0.32) : (props.bloomIntensityLight ?? 0.16)}
                  />
                  <Vignette eskil={false} offset={0.28} darkness={props.dark ? 0.38 : 0.14} />
                </EffectComposer>
              )}
            </WebGLErrorBoundary>
          )}
        </Canvas>
      </WebGLErrorBoundary>
      )}
    </div>
  );
};
