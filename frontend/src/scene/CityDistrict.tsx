import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Billboard, Text } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DistributionNetwork } from './DistributionNetwork';
import {
  createBatteryCabinetTexture,
  createLeafClusterTexture,
  createSolarPanelTextureHD,
  loadPBRSet,
} from './pbrAssets';

type Vec = [number, number, number];
type Box = { p: Vec; s: Vec; c: string; r?: Vec };

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / Math.max(1e-6, e1 - e0)));
  return t * t * (3 - 2 * t);
}

function Batch({
  items,
  glow = false,
  glowColor = '#ffd58a',
  glowIntensity = 0.65,
  metal = false,
  roughness = 0.78,
  metalness = 0.0,
  receiveShadow = true,
}: {
  items: Box[];
  glow?: boolean;
  glowColor?: string;
  glowIntensity?: number;
  metal?: boolean;
  roughness?: number;
  metalness?: number;
  receiveShadow?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const dummy = new THREE.Object3D();
    items.forEach(({ p, s, c, r }, i) => {
      dummy.position.set(...p);
      dummy.scale.set(...s);
      dummy.rotation.set(...(r || [0, 0, 0]));
      dummy.updateMatrix();
      ref.current!.setMatrixAt(i, dummy.matrix);
      ref.current!.setColorAt(i, new THREE.Color(c));
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  }, [items]);

  if (items.length === 0) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, items.length]}
      castShadow={!glow}
      receiveShadow={receiveShadow}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial
        roughness={metal ? 0.24 : roughness}
        metalness={metal ? 0.62 : metalness}
        emissive={glow ? glowColor : '#000000'}
        emissiveIntensity={glow ? glowIntensity : 0}
      />
    </instancedMesh>
  );
}

function TowerBracing({ xs, z }: { xs: number[]; z: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const beams = useMemo(() => {
    const result: [Vec, Vec][] = [];
    for (const x of xs) {
      for (let level = 0; level < 4; level++) {
        const y0 = 0.3 + level * 1.03;
        const y1 = y0 + 1.03;
        const a = 0.42 - level * 0.07;
        const b = a - 0.07;
        for (const side of [-1, 1]) {
          result.push([[x - a, y0, z + side * a], [x + b, y1, z + side * b]]);
          result.push([[x + a, y0, z + side * a], [x - b, y1, z + side * b]]);
          result.push([[x + side * a, y0, z - a], [x + side * b, y1, z + b]]);
          result.push([[x + side * a, y0, z + a], [x + side * b, y1, z - b]]);
        }
      }
    }
    return result;
  }, [xs, z]);

  useLayoutEffect(() => {
    if (!ref.current) return;
    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    beams.forEach(([start, end], i) => {
      const a = new THREE.Vector3(...start);
      const b = new THREE.Vector3(...end);
      const direction = b.clone().sub(a);
      dummy.position.copy(a).add(b).multiplyScalar(0.5);
      dummy.scale.set(0.025, direction.length(), 0.025);
      dummy.quaternion.setFromUnitVectors(up, direction.normalize());
      dummy.updateMatrix();
      ref.current!.setMatrixAt(i, dummy.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [beams]);

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, beams.length]} castShadow>
      <cylinderGeometry args={[1, 1, 1, 5]} />
      <meshStandardMaterial color="#8395a7" metalness={0.68} roughness={0.38} />
    </instancedMesh>
  );
}

function Label({
  p,
  title,
  detail,
  color,
  night,
  onClick,
}: {
  p: Vec;
  title: string;
  detail?: string;
  color: string;
  night: boolean;
  onClick?: () => void;
}) {
  const outline = night ? '#030812' : '#0f172a';
  return (
    <Billboard position={p}>
      <group onClick={(e) => { e.stopPropagation(); onClick?.(); }}>
        <Text fontSize={0.54} color={color} outlineWidth={0.06} outlineColor={outline} anchorX="center">
          {title}
        </Text>
        {detail && (
          <Text position={[0, -0.62, 0]} fontSize={0.35} color="#f1f5f9" outlineWidth={0.05} outlineColor={outline} anchorX="center">
            {detail}
          </Text>
        )}
      </group>
    </Billboard>
  );
}

function Feeder({
  points,
  color,
  power,
  reducedMotion,
  reverse = false,
  overhead = false,
  night = false,
}: {
  points: Vec[];
  color: string;
  power: number;
  reducedMotion: boolean;
  reverse?: boolean;
  overhead?: boolean;
  night?: boolean;
}) {
  const pulseRefs = useRef<(THREE.Mesh | null)[]>([]);
  const distance = useRef(0);
  const key = JSON.stringify(points);

  const { curve, tube, length } = useMemo(() => {
    const vertices = (JSON.parse(key) as Vec[]).map((p) => new THREE.Vector3(...p));
    let curve: THREE.Curve<THREE.Vector3>;
    if (overhead) {
      curve = new THREE.CatmullRomCurve3(vertices);
    } else {
      const path = new THREE.CurvePath<THREE.Vector3>();
      for (let i = 1; i < vertices.length; i++) {
        if (vertices[i - 1].distanceToSquared(vertices[i]) > 0.00001) {
          path.add(new THREE.LineCurve3(vertices[i - 1], vertices[i]));
        }
      }
      curve = path;
    }
    return {
      curve,
      length: Math.max(0.01, curve.getLength()),
      tube: new THREE.TubeGeometry(curve, Math.max(24, vertices.length * 12), overhead ? 0.03 : 0.055, 6, false),
    };
  }, [key, overhead]);

  useEffect(() => () => tube.dispose(), [tube]);

  useFrame((_, delta) => {
    if (!reducedMotion && Math.abs(power) > 1) {
      distance.current += delta * Math.min(2.6, 0.8 + Math.abs(power) / 420);
    }
    pulseRefs.current.forEach((mesh, i) => {
      if (!mesh) return;
      let t = (distance.current / length + i / 4) % 1;
      if (reverse) t = 1 - t;
      mesh.position.copy(curve.getPointAt(t));
    });
  });

  const active = Math.abs(power) > 1;
  return (
    <group>
      <mesh geometry={tube}>
        <meshStandardMaterial
          color={overhead ? '#334155' : color}
          emissive={overhead || !active ? '#000000' : color}
          emissiveIntensity={overhead || !active ? 0 : night ? 0.45 : 0.2}
          metalness={0.55}
          roughness={0.4}
        />
      </mesh>
      {active &&
        [0, 1, 2, 3].map((i) => (
          <mesh key={i} ref={(el) => { pulseRefs.current[i] = el; }}>
            <sphereGeometry args={[overhead ? 0.08 : 0.1, 10, 10]} />
            <meshStandardMaterial
              color={color}
              emissive={color}
              emissiveIntensity={night ? 1.8 : 1.15}
            />
          </mesh>
        ))}
    </group>
  );
}

interface VehicleSpec {
  axis: 'x' | 'z';
  lane: number;
  dir: 1 | -1;
  offset: number;
  speed: number;
  color: string;
}

function DistrictTraffic({ night, reducedMotion }: { night: boolean; reducedMotion: boolean }) {
  const vehicles = useMemo<VehicleSpec[]>(
    () => [
      { axis: 'z', lane: -3.15, dir: 1, offset: -12, speed: 3.1, color: '#e2e8f0' },
      { axis: 'z', lane: -3.85, dir: -1, offset: 8, speed: 2.8, color: '#38bdf8' },
      { axis: 'z', lane: 4.05, dir: 1, offset: -3, speed: 3.4, color: '#cbd5e1' },
      { axis: 'z', lane: 3.35, dir: -1, offset: 11, speed: 2.6, color: '#f59e0b' },
      { axis: 'z', lane: 11.25, dir: 1, offset: -10, speed: 2.9, color: '#10b981' },
      { axis: 'z', lane: 10.55, dir: -1, offset: 5, speed: 3.3, color: '#94a3b8' },
      { axis: 'z', lane: 18.45, dir: 1, offset: -6, speed: 2.7, color: '#f8fafc' },
      { axis: 'x', lane: -8.15, dir: 1, offset: 0, speed: 3.5, color: '#e2e8f0' },
      { axis: 'x', lane: -8.85, dir: -1, offset: 14, speed: 3.0, color: '#60a5fa' },
      { axis: 'x', lane: -1.15, dir: 1, offset: -2, speed: 3.2, color: '#fbbf24' },
      { axis: 'x', lane: -1.85, dir: -1, offset: 16, speed: 2.9, color: '#cbd5e1' },
      { axis: 'x', lane: 5.85, dir: 1, offset: 4, speed: 3.1, color: '#34d399' },
      { axis: 'x', lane: 5.15, dir: -1, offset: 12, speed: 2.7, color: '#94a3b8' },
      { axis: 'x', lane: 12.85, dir: 1, offset: 9, speed: 3.3, color: '#f1f5f9' },
    ],
    []
  );
  const refs = useRef<(THREE.Group | null)[]>([]);
  const posRef = useRef<number[]>(vehicles.map((v) => v.offset));

  useFrame((_, delta) => {
    if (reducedMotion) return;
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      const g = refs.current[i];
      if (!g) continue;
      let p = posRef.current[i] + v.dir * v.speed * delta;
      if (v.axis === 'z') {
        if (p > 13.5) p = -16.0;
        if (p < -16.0) p = 13.5;
        g.position.set(v.lane, 0.14, p);
        g.rotation.y = v.dir === 1 ? 0 : Math.PI;
      } else {
        if (p > 19.2) p = -4.2;
        if (p < -4.2) p = 19.2;
        g.position.set(p, 0.14, v.lane);
        g.rotation.y = v.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      }
      posRef.current[i] = p;
    }
  });

  return (
    <group>
      {vehicles.map((v, i) => (
        <group key={i} ref={(el) => { refs.current[i] = el; }}>
          <mesh position={[0, 0.09, 0]} castShadow>
            <boxGeometry args={[0.34, 0.16, 0.68]} />
            <meshStandardMaterial color={v.color} metalness={0.62} roughness={0.28} />
          </mesh>
          <mesh position={[0, 0.21, -0.04]} castShadow>
            <boxGeometry args={[0.28, 0.12, 0.36]} />
            <meshStandardMaterial color="#1e293b" metalness={0.78} roughness={0.14} />
          </mesh>
          {night && (
            <>
              <mesh position={[-0.11, 0.09, 0.35]}>
                <boxGeometry args={[0.07, 0.05, 0.03]} />
                <meshStandardMaterial color="#fef9c3" emissive="#fde68a" emissiveIntensity={1.9} />
              </mesh>
              <mesh position={[0.11, 0.09, 0.35]}>
                <boxGeometry args={[0.07, 0.05, 0.03]} />
                <meshStandardMaterial color="#fef9c3" emissive="#fde68a" emissiveIntensity={1.9} />
              </mesh>
              <mesh position={[-0.11, 0.09, -0.35]}>
                <boxGeometry args={[0.07, 0.04, 0.03]} />
                <meshStandardMaterial color="#fb7185" emissive="#f43f5e" emissiveIntensity={1.6} />
              </mesh>
              <mesh position={[0.11, 0.09, -0.35]}>
                <boxGeometry args={[0.07, 0.04, 0.03]} />
                <meshStandardMaterial color="#fb7185" emissive="#f43f5e" emissiveIntensity={1.6} />
              </mesh>
            </>
          )}
        </group>
      ))}
    </group>
  );
}

export function CityDistrict({
  night,
  isWet = false,
  showLabels = true,
  onSelect,
  soc,
  batteryW,
  pvW,
  gridW,
  loadW,
  reducedMotion,
}: {
  night: boolean;
  isWet?: boolean;
  showLabels?: boolean;
  onSelect: (node: string) => void;
  soc: number;
  batteryW: number;
  pvW: number;
  gridW: number;
  loadW: number;
  reducedMotion: boolean;
}) {
  const groundPbr = useMemo(() => loadPBRSet('grass', 28, 28), []);
  const concretePbr = useMemo(() => loadPBRSet('concrete', 8, 8), []);
  const gravelPbr = useMemo(() => loadPBRSet('gravel', 5, 6), []);
  const pvMaps = useMemo(() => createSolarPanelTextureHD(), []);
  const bessMaps = useMemo(() => createBatteryCabinetTexture(), []);
  const leafTex = useMemo(() => createLeafClusterTexture('broad'), []);

  const fanRefs = useRef<(THREE.Group | null)[]>([]);
  const beaconRefs = useRef<(THREE.Mesh | null)[]>([]);
  const pvMeshRef = useRef<THREE.InstancedMesh | null>(null);

  useEffect(() => {
    return () => {
      pvMaps.map.dispose();
      pvMaps.bumpMap.dispose();
      pvMaps.roughnessMap.dispose();
      bessMaps.map.dispose();
      bessMaps.bumpMap.dispose();
      leafTex.dispose();
    };
  }, [pvMaps, bessMaps, leafTex]);

  // Distant basin terrain rim so the city never sits on a sharp floating slab
  const rimGeom = useMemo(() => {
    const g = new THREE.PlaneGeometry(165, 165, 76, 76);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const dx = Math.max(0, Math.abs(x + 4) - 34);
      const dz = z > 0 ? Math.max(0, z - 44) : Math.max(0, -z - 25);
      const dist = Math.hypot(dx, dz);
      const mask = smoothstep(3.0, 26.0, dist);
      const wave =
        Math.sin(x * 0.08 + 0.5) * Math.cos(z * 0.07 - 0.2) * 3.2 +
        Math.sin(x * 0.14 - z * 0.11) * 1.5 +
        dist * 0.16;
      pos.setY(i, -0.02 + Math.max(0, wave) * mask);
    }
    g.computeVertexNormals();
    return g;
  }, []);

  useEffect(() => () => rimGeom.dispose(), [rimGeom]);

  const { city, solarPositions, beaconCoords, lampCoords, treeCoords } = useMemo(() => {
    const solid: Box[] = [];
    const metal: Box[] = [];
    const glass: Box[] = [];
    const lit: Box[] = [];
    const roads: Box[] = [];
    const lamps: Box[] = [];
    const lampPts: Vec[] = [];
    const treePts: { x: number; z: number; s: number; yaw: number }[] = [];
    const beacons: Vec[] = [];
    const solarPos: { p: Vec; s: Vec; r: Vec }[] = [];
    const add = (list: Box[], p: Vec, s: Vec, c: string, r?: Vec) => list.push({ p, s, c, r });

    const roadCol = night ? '#1f2836' : '#323e4d';
    const curbCol = night ? '#4f5f70' : '#9aa4ae';

    for (const x of [-3.5, 3.7, 10.9, 18.1]) {
      add(roads, [x, 0.02, -1.5], [1.75, 0.055, 30.5], roadCol);
      for (let z = -15; z < 13; z += 1.45) {
        add(roads, [x, 0.053, z], [0.05, 0.012, 0.68], '#e2c97a');
      }
      for (const z of [-15.5, -8.5, -1.5, 5.5, 12.5]) {
        for (let st = 0; st < 5; st++) {
          add(roads, [x - 0.6 + st * 0.3, 0.06, z + 1.2], [0.16, 0.016, 0.56], '#d8dce2');
        }
      }
      for (const z of [-12, -5, 2, 9]) {
        add(metal, [x - 1.02, 1.05, z], [0.065, 2.1, 0.065], '#4f6274');
        add(metal, [x - 0.78, 2.08, z], [0.54, 0.055, 0.065], '#4f6274');
        add(lamps, [x - 0.56, 2.04, z], [0.28, 0.055, 0.16], night ? '#fef08a' : '#cbd5e1');
        lampPts.push([x - 0.56, 0.07, z]);
      }
    }

    for (const z of [-15.5, -8.5, -1.5, 5.5, 12.5]) {
      add(roads, [7.3, 0.022, z], [23.6, 0.055, 1.75], roadCol);
      for (let x = -3; x < 19; x += 1.45) {
        add(roads, [x, 0.056, z], [0.68, 0.012, 0.05], '#e2c97a');
      }
    }

    // Architectural city blocks with stepped towers, podiums, HVAC penthouses, rooftop PV & beacons
    for (let col = 0; col < 3; col++) {
      for (let row = 0; row < 4; row++) {
        const bx = 0.1 + col * 7.2;
        const bz = -12 + row * 7;
        add(solid, [bx, 0.08, bz], [5.45, 0.16, 5.35], curbCol);
        add(solid, [bx, 0.165, bz], [5.05, 0.05, 4.95], night ? '#334237' : '#687b68');

        for (let lot = 0; lot < 2; lot++) {
          const x = bx + (lot ? 1.25 : -1.25);
          const z = bz - 0.22;
          const seed = col * 19 + row * 7 + lot * 3;
          const downtown = col === 1 && (row === 1 || row === 2);
          const h = downtown ? 5.8 + (seed % 4) * 1.15 : 1.75 + (seed % 5) * 0.48;
          const w = 2.08;
          const d = 2.78;

          const wall = night
            ? ['#525964', '#414f5e', '#59544e', '#3c4c5c'][seed % 4]
            : ['#c8c2b4', '#aebcc9', '#c7b8a8', '#90a4b4'][seed % 4];

          // Base podium
          add(solid, [x, 0.56, z], [w + 0.12, 0.72, d + 0.12], night ? '#343f4d' : '#6e7e8c');
          // Main shaft
          add(solid, [x, h / 2 + 0.2, z], [w, h, d], wall);
          // Roof parapet cornice
          add(metal, [x, h + 0.26, z], [w + 0.16, 0.14, d + 0.16], '#3c4b5c');

          if (downtown) {
            // Setback upper tower + penthouse + spire beacon
            const sh = 1.6 + (seed % 2) * 0.9;
            add(solid, [x, h + 0.32 + sh / 2, z], [w * 0.72, sh, d * 0.68], night ? '#3b4b5c' : '#8095a6');
            add(metal, [x, h + 0.34 + sh, z], [w * 0.76, 0.12, d * 0.72], '#2c3a4a');
            add(metal, [x + 0.3, h + 0.52 + sh, z - 0.2], [0.46, 0.28, 0.52], '#526576');
            add(metal, [x - 0.35, h + 0.35 + sh + 0.75, z + 0.2], [0.045, 1.5, 0.045], '#94a3b8');
            beacons.push([x - 0.35, h + 0.35 + sh + 1.54, z + 0.2]);

            for (let y = 1.5; y < h; y += 1.35) {
              add(metal, [x, y, z], [w + 0.06, 0.05, d + 0.06], '#7b8fa0');
            }
          } else {
            // Rooftop HVAC box + tilted rooftop PV array
            add(metal, [x - 0.48, h + 0.44, z - 0.6], [0.48, 0.26, 0.42], '#64748b');
            for (const dx of [-0.45, 0.45]) {
              solarPos.push({ p: [x + dx, h + 0.44, z + 0.3], s: [0.82, 0.05, 1.38], r: [0.16, 0, 0] });
            }
          }

          // Glazed windows + warm evening glow
          for (let y = 1.15; y < h; y += 0.68) {
            for (const dx of [-0.68, 0, 0.68]) {
              const illuminated = night && (seed + Math.round(y * 10) + Math.round(dx * 10)) % 3 !== 0;
              add(illuminated ? lit : glass, [x + dx, y, z + d / 2 + 0.02], [0.42, 0.38, 0.035], illuminated ? '#fbd38d' : '#1e3c56');
              add(illuminated ? lit : glass, [x + dx, y, z - d / 2 - 0.02], [0.42, 0.38, 0.035], illuminated ? '#e6be7a' : '#1e3c56');
            }
            for (const dz of [-0.88, -0.28, 0.32, 0.92]) {
              const illuminated = night && (seed + Math.round(dz * 10)) % 3 !== 0;
              add(illuminated ? lit : glass, [x + w / 2 + 0.02, y, z + dz], [0.035, 0.38, 0.36], illuminated ? '#f6cc84' : '#1e3c56');
              add(illuminated ? lit : glass, [x - w / 2 - 0.02, y, z + dz], [0.035, 0.38, 0.36], illuminated ? '#e4bc79' : '#1e3c56');
            }
          }
        }

        // Botanical boulevard trees (replaces lollipop icosahedrons)
        treePts.push(
          { x: bx - 2.1, z: bz + 1.95, s: 0.92 + ((col + row) % 3) * 0.14, yaw: col * 1.1 + row },
          { x: bx + 2.1, z: bz + 1.95, s: 0.88 + ((col * 2 + row) % 3) * 0.15, yaw: row * 1.3 - col }
        );
      }
    }

    // Utility-scale Solar Farm racks (12 x 7 = 84 HD monocrystalline panels)
    for (let r = 0; r < 12; r++) {
      for (let c = 0; c < 7; c++) {
        const x = -25.4 + c * 1.78;
        const z = -13.3 + r * 1.64;
        add(metal, [x, 0.42, z], [0.09, 0.62, 0.09], '#64748b');
        add(metal, [x, 0.72, z], [1.56, 0.04, 0.08], '#475569');
        solarPos.push({ p: [x, 0.77, z], s: [1.52, 0.05, 1.12], r: [0.24, 0, 0] });
      }
    }
    // Row-end central inverter skids + combiner boxes
    for (const cz of [-10.0, -3.5, 3.0]) {
      add(metal, [-14.2, 0.56, cz], [0.85, 0.84, 1.5], '#cbd5e1');
      add(metal, [-14.2, 0.99, cz], [0.92, 0.06, 1.58], '#334155');
      add(lamps, [-13.76, 0.74, cz], [0.03, 0.14, 0.24], pvW > 5 ? '#fbbf24' : '#475569');
    }

    // Substation steel gantry + twin oil-cooled transformers + control house
    for (const x of [-10.8, -8.5]) {
      add(metal, [x, 0.82, -7], [1.28, 1.34, 1.85], '#586f84');
      // Oil conservator drum on top
      add(metal, [x, 1.66, -7.55], [0.32, 0.32, 1.2], '#64748b');
      // Radiator fin banks
      for (let j = 0; j < 6; j++) {
        add(metal, [x - 0.56 + j * 0.22, 0.84, -6.02], [0.07, 1.0, 0.1], '#334155');
        add(metal, [x - 0.56 + j * 0.22, 0.84, -7.98], [0.07, 1.0, 0.1], '#334155');
      }
      // Porcelain HV bushings
      for (const dz of [-0.55, 0, 0.55]) {
        add(solid, [x, 1.68, -7 + dz], [0.15, 0.44, 0.15], '#d6c5a3');
        add(metal, [x, 1.94, -7 + dz], [0.06, 0.16, 0.06], '#94a3b8');
      }
    }
    // Control switchgear house
    add(solid, [-9.2, 0.72, -4.4], [3.1, 1.15, 1.3], night ? '#475569' : '#94a3b8');
    add(metal, [-9.2, 1.34, -4.4], [3.26, 0.1, 1.44], '#334155');
    add(lamps, [-9.2, 0.86, -3.73], [0.65, 0.12, 0.03], gridW > 1 ? '#38bdf8' : '#34d399');

    // Steel gantry frame
    for (const x of [-11.5, -9.3, -7.1]) {
      add(metal, [x, 1.5, -10], [0.14, 2.8, 0.14], '#64748b');
      add(solid, [x, 2.8, -10], [0.32, 0.32, 0.32], '#d6c5a3');
    }
    add(metal, [-9.3, 2.6, -10], [4.8, 0.14, 0.14], '#64748b');

    // Safety bollards around BESS compound
    for (const bx of [-11.6, -10.4, -9.2, -8.0, -6.8]) {
      add(solid, [bx, 0.36, 8.95], [0.09, 0.44, 0.09], '#f59e0b');
    }

    // Perimeter fencing around Solar, Substation, and BESS
    for (const [cx, cz, width, depth] of [
      [-20, -4, 13.4, 20.8],
      [-9.2, -7, 5.5, 8],
      [-9.2, 5.2, 5.5, 8.5],
    ]) {
      for (const side of [-1, 1]) {
        const x = cx + (side * width) / 2;
        add(metal, [x, 0.72, cz], [0.035, 0.035, depth], '#708494');
        add(metal, [x, 0.42, cz], [0.025, 0.025, depth], '#64748b');
        for (let z = cz - depth / 2; z <= cz + depth / 2; z += 1.5) {
          add(metal, [x, 0.46, z], [0.055, 0.9, 0.055], '#586d7e');
        }
        const z = cz + (side * depth) / 2;
        add(metal, [cx, 0.72, z], [width, 0.035, 0.035], '#708494');
        add(metal, [cx, 0.42, z], [width, 0.025, 0.025], '#64748b');
        for (let x2 = cx - width / 2; x2 <= cx + width / 2; x2 += 1.5) {
          add(metal, [x2, 0.46, z], [0.055, 0.9, 0.055], '#586d7e');
        }
      }
    }

    return {
      city: { solid, metal, glass, lit, roads, lamps },
      solarPositions: solarPos,
      beaconCoords: beacons,
      lampCoords: lampPts,
      treeCoords: treePts,
    };
  }, [night, pvW > 5, gridW > 1]);

  useLayoutEffect(() => {
    const mesh = pvMeshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    solarPositions.forEach((sp, i) => {
      dummy.position.set(...sp.p);
      dummy.scale.set(...sp.s);
      dummy.rotation.set(...sp.r);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [solarPositions]);

  useFrame(({ clock }, delta) => {
    if (reducedMotion) return;
    const fanSpeed = 1.6 + Math.min(8.0, Math.abs(batteryW) / 45);
    fanRefs.current.forEach((f) => {
      if (f) f.rotation.y += delta * fanSpeed;
    });
    const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(clock.elapsedTime * 2.8));
    beaconRefs.current.forEach((b) => {
      if (b) {
        const mat = b.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = night ? 0.6 + pulse * 2.0 : 0.25;
      }
    });
  });

  const towerXs = [-25, -17, -9.3, -1, 7, 15, 23];
  const tz = -17.25;
  const click = (node: string) => (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    onSelect(node);
  };

  const socColor = soc < 0.2 ? '#fb7185' : soc < 0.35 ? '#fbbf24' : batteryW < -1 ? '#22d3ee' : '#34d399';
  const socSegments = Math.max(0, Math.min(10, Math.round(soc * 10)));

  return (
    <group>
      {/* Horizon-integrated terraced PBR basin */}
      <mesh geometry={rimGeom} receiveShadow>
        <meshStandardMaterial
          map={groundPbr.map}
          normalMap={groundPbr.normalMap}
          roughnessMap={groundPbr.roughnessMap}
          color={night ? '#2c3d30' : '#738e60'}
          roughness={isWet ? 0.48 : 0.94}
          metalness={0.02}
        />
      </mesh>

      {/* PBR site aprons */}
      <mesh position={[-20, 0.08, -4]} receiveShadow>
        <boxGeometry args={[13.4, 0.16, 20.8]} />
        <meshStandardMaterial
          map={gravelPbr.map}
          normalMap={gravelPbr.normalMap}
          roughnessMap={gravelPbr.roughnessMap}
          color={night ? '#3d483f' : '#7b8a77'}
          roughness={isWet ? 0.55 : 0.96}
        />
      </mesh>
      <mesh position={[-9.2, 0.09, -7]} receiveShadow>
        <boxGeometry args={[5.5, 0.18, 8]} />
        <meshStandardMaterial
          map={gravelPbr.map}
          normalMap={gravelPbr.normalMap}
          roughnessMap={gravelPbr.roughnessMap}
          color={night ? '#47505a' : '#949ca3'}
          roughness={isWet ? 0.5 : 0.95}
        />
      </mesh>
      <mesh position={[-9.2, 0.09, 5.2]} receiveShadow>
        <boxGeometry args={[5.5, 0.18, 8.5]} />
        <meshStandardMaterial
          map={concretePbr.map}
          normalMap={concretePbr.normalMap}
          roughnessMap={concretePbr.roughnessMap}
          color={night ? '#4e5964' : '#a8b0b8'}
          roughness={isWet ? 0.36 : 0.86}
        />
      </mesh>

      {/* Instanced HD Monocrystalline Solar Panels (farm + rooftops) */}
      <instancedMesh
        ref={pvMeshRef}
        args={[undefined, undefined, solarPositions.length]}
        castShadow
        receiveShadow
        onClick={click('pv')}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshPhysicalMaterial
          map={pvMaps.map}
          bumpMap={pvMaps.bumpMap}
          bumpScale={0.015}
          roughnessMap={pvMaps.roughnessMap}
          color="#ffffff"
          roughness={isWet ? 0.1 : 0.2}
          metalness={0.35}
          clearcoat={0.85}
          clearcoatRoughness={0.12}
          emissive="#1d4ed8"
          emissiveIntensity={pvW > 10 ? 0.08 : 0}
        />
      </instancedMesh>

      {/* 3 Sculpted Industrial BESS Megapack Containers with spinning HVAC fans */}
      {[3.0, 5.2, 7.4].map((bz, idx) => (
        <group key={`bess-${idx}`} position={[-9.2, 0.96, bz]} onClick={click('battery')}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[4.2, 1.56, 1.56]} />
            <meshStandardMaterial
              map={bessMaps.map}
              bumpMap={bessMaps.bumpMap}
              bumpScale={0.02}
              color={night ? '#a4b2c2' : '#e2e8f0'}
              metalness={0.32}
              roughness={isWet ? 0.28 : 0.44}
            />
          </mesh>
          <mesh position={[0, 0.82, 0]} castShadow>
            <boxGeometry args={[4.3, 0.12, 1.64]} />
            <meshStandardMaterial color="#334155" metalness={0.55} roughness={0.42} />
          </mesh>
          {[-1.1, 1.1].map((fx, fi) => (
            <group
              key={fi}
              position={[fx, 0.9, 0]}
              ref={(el) => { fanRefs.current[idx * 2 + fi] = el; }}
            >
              <mesh><cylinderGeometry args={[0.3, 0.3, 0.04, 14]} /><meshStandardMaterial color="#1e293b" /></mesh>
              <mesh><boxGeometry args={[0.52, 0.025, 0.08]} /><meshStandardMaterial color="#64748b" metalness={0.6} /></mesh>
              <mesh><boxGeometry args={[0.08, 0.025, 0.52]} /><meshStandardMaterial color="#64748b" metalness={0.6} /></mesh>
            </group>
          ))}
        </group>
      ))}

      <Batch items={city.roads} roughness={isWet ? 0.28 : 0.88} metalness={isWet ? 0.14 : 0.02} />
      <Batch items={city.solid} roughness={isWet ? 0.52 : 0.82} />
      <Batch items={city.metal} metal roughness={0.36} />
      <Batch items={city.glass} metal roughness={0.14} />
      <Batch items={city.lit} glow glowColor="#fcd34d" glowIntensity={night ? 0.95 : 0.1} receiveShadow={false} />
      <Batch items={city.lamps} glow={night} glowColor="#fef08a" glowIntensity={night ? 1.5 : 0} receiveShadow={false} />

      {/* Botanical street trees with alpha-cutout leaf canopies */}
      {treeCoords.map((tr, i) => (
        <group key={`tree-${i}`} position={[tr.x, 0.16, tr.z]} scale={tr.s}>
          <mesh position={[0, 0.42, 0]} castShadow>
            <cylinderGeometry args={[0.055, 0.095, 0.84, 7]} />
            <meshStandardMaterial color="#4a3728" roughness={0.94} />
          </mesh>
          {[0, 1.05, 2.1].map((ry) => (
            <mesh key={ry} position={[0, 1.06, 0]} rotation={[0.12, ry + tr.yaw, 0]} castShadow>
              <planeGeometry args={[1.38, 1.28]} />
              <meshStandardMaterial
                map={leafTex}
                alphaTest={0.42}
                side={THREE.DoubleSide}
                roughness={0.86}
                color={night ? '#6e8c6e' : '#d8e8cb'}
              />
            </mesh>
          ))}
        </group>
      ))}

      {/* Rooftop aviation beacons on downtown towers */}
      {beaconCoords.map((p, i) => (
        <mesh key={`bcn-${i}`} position={p} ref={(el) => { beaconRefs.current[i] = el; }}>
          <sphereGeometry args={[0.085, 8, 8]} />
          <meshStandardMaterial color="#f43f5e" emissive="#f43f5e" emissiveIntensity={night ? 1.8 : 0.2} />
        </mesh>
      ))}

      {/* Warm translucent night streetlight ground pools */}
      {night &&
        lampCoords.map((p, i) => (
          <mesh key={`lp-${i}`} position={p} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[1.15, 16]} />
            <meshBasicMaterial color="#fde68a" transparent opacity={0.14} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        ))}

      <DistrictTraffic night={night} reducedMotion={reducedMotion} />
      <TowerBracing xs={towerXs} z={tz} />
      <DistributionNetwork loadW={loadW} reducedMotion={reducedMotion} night={night} />

      {/* Clickable hitboxes */}
      {(
        [
          ['pv', [-20, 0.7, -4], [13.4, 1.4, 20.8]],
          ['battery', [-9.2, 1, 5.2], [5.5, 2, 8.5]],
          ['grid', [-9.2, 1.2, -7], [5.5, 2.4, 8]],
          ['load', [7.3, 1, -1], [23, 2, 28]],
        ] as [string, Vec, Vec][]
      ).map(([node, p, s]) => (
        <mesh key={node} position={p} onClick={click(node)}>
          <boxGeometry args={s} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}

      {/* Lattice transmission towers */}
      {towerXs.map((x) => (
        <group key={x} position={[x, 0, tz]} onClick={click('grid')}>
          <mesh position={[0, 0.12, 0]}>
            <boxGeometry args={[1.15, 0.24, 1.15]} />
            <meshStandardMaterial color="#7b8794" roughness={0.82} />
          </mesh>
          {[-1, 1].flatMap((sx) =>
            [-1, 1].map((sz) => {
              const a = new THREE.Vector3(sx * 0.42, 0.2, sz * 0.42);
              const b = new THREE.Vector3(sx * 0.12, 4.5, sz * 0.12);
              const mid = a.clone().add(b).multiplyScalar(0.5);
              const q = new THREE.Quaternion().setFromUnitVectors(
                new THREE.Vector3(0, 1, 0),
                b.clone().sub(a).normalize()
              );
              return (
                <mesh key={`${sx}:${sz}`} position={mid} quaternion={q} castShadow>
                  <cylinderGeometry args={[0.045, 0.065, a.distanceTo(b), 6]} />
                  <meshStandardMaterial color="#6e8296" metalness={0.62} roughness={0.4} />
                </mesh>
              );
            })
          )}
          {[1.4, 2.5, 3.6, 4.4].map((y) => (
            <mesh key={y} position={[0, y, 0]}>
              <boxGeometry args={[y > 4 ? 0.25 : 0.48, 0.06, y > 4 ? 2.1 : 0.48]} />
              <meshStandardMaterial color="#596d80" metalness={0.58} roughness={0.44} />
            </mesh>
          ))}
          {[-0.85, 0, 0.85].map((dz) => (
            <mesh key={dz} position={[0, 4.58, dz]}>
              <cylinderGeometry args={[0.07, 0.09, 0.25, 8]} />
              <meshStandardMaterial color="#d6c5a3" roughness={0.44} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Overhead 3-phase catenary transmission lines */}
      {towerXs.slice(0, -1).flatMap((x, i) =>
        [-0.85, 0, 0.85].map((dz) => (
          <Feeder
            key={`${i}:${dz}`}
            points={[
              [x, 4.7, tz + dz],
              [(x + towerXs[i + 1]) / 2, 4.0, tz + dz],
              [towerXs[i + 1], 4.7, tz + dz],
            ]}
            color={gridW < 0 ? '#34d399' : '#38bdf8'}
            power={gridW}
            reverse={gridW < 0}
            reducedMotion={reducedMotion}
            overhead
            night={night}
          />
        ))
      )}

      {/* Main substation feeders */}
      <Feeder points={[[-13.5, 0.24, -5], [-12, 0.24, -5], [-12, 0.24, -7], [-11.8, 0.24, -7]]} color="#f59e0b" power={pvW} reducedMotion={reducedMotion} night={night} />
      <Feeder points={[[-6.5, 0.24, 5.2], [-5.1, 0.24, 5.2], [-5.1, 0.24, -7], [-6.5, 0.24, -7]]} color={batteryW >= 0 ? '#34d399' : '#22d3ee'} power={batteryW} reverse={batteryW < 0} reducedMotion={reducedMotion} night={night} />
      <Feeder points={[[-6.5, 0.24, -7], [-4.8, 0.24, -7], [-4.8, 0.24, -14], [-2.5, 0.24, -14]]} color="#38bdf8" power={loadW} reducedMotion={reducedMotion} night={night} />
      <Feeder points={[[-9.3, 0.24, -16.5], [-9.3, 0.24, -10.5]]} color={gridW < 0 ? '#34d399' : '#22d3ee'} power={gridW} reverse={gridW < 0} reducedMotion={reducedMotion} night={night} />

      {/* Architectural 10-segment live LED battery SOC gauge */}
      <group position={[-9.2, 0.96, 8.24]} onClick={click('battery')}>
        <mesh>
          <boxGeometry args={[3.76, 0.38, 0.06]} />
          <meshStandardMaterial color="#090f1a" roughness={0.5} metalness={0.4} />
        </mesh>
        {Array.from({ length: 10 }, (_, i) => {
          const on = i < socSegments;
          return (
            <mesh key={i} position={[-1.62 + i * 0.36, 0, 0.04]}>
              <boxGeometry args={[0.28, 0.24, 0.035]} />
              <meshStandardMaterial
                color={on ? socColor : '#1e293b'}
                emissive={on ? socColor : '#000000'}
                emissiveIntensity={on ? (night ? 1.45 : 0.85) : 0}
              />
            </mesh>
          );
        })}
      </group>

      {showLabels && (
        <>
          <Label p={[-20, 2.5, -3]} title="Solar Farm" detail={`${pvW.toFixed(0)} W`} color="#fbbf24" night={night} onClick={() => onSelect('pv')} />
          <Label
            p={[-9.2, 3.65, 5.2]}
            title={`BESS ${(soc * 100).toFixed(0)}%`}
            detail={batteryW > 1 ? `Discharging +${batteryW.toFixed(0)} W` : batteryW < -1 ? `Charging ${batteryW.toFixed(0)} W` : 'Standby'}
            color={socColor}
            night={night}
            onClick={() => onSelect('battery')}
          />
          <Label
            p={[-9.2, 4.55, -7]}
            title="Substation"
            detail={gridW > 1 ? `Import +${gridW.toFixed(0)} W` : gridW < -1 ? `Export ${gridW.toFixed(0)} W` : 'Balanced'}
            color="#7dd3fc"
            night={night}
            onClick={() => onSelect('grid')}
          />
          <Label p={[7.3, 12.2, -4]} title="City District" detail={`${loadW.toFixed(0)} W · aggregate`} color="#f8fafc" night={night} onClick={() => onSelect('load')} />
        </>
      )}
    </group>
  );
}
