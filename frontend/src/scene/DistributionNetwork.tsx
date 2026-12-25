import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

type Vec = [number, number, number];
type Segment = [Vec, Vec];

const STREETS = [-2.5, 4.7, 11.9, 19.1];
const STATIONS = [-14, -12, -5, 2, 9, 13.5];

function Rods({
  segments,
  color,
  radius,
  metalness = 0.42,
  roughness = 0.5,
}: {
  segments: Segment[];
  color: string;
  radius: number;
  metalness?: number;
  roughness?: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    segments.forEach(([a, b], i) => {
      const start = new THREE.Vector3(...a);
      const end = new THREE.Vector3(...b);
      const direction = end.clone().sub(start);
      const len = Math.max(0.001, direction.length());
      dummy.position.copy(start).add(end).multiplyScalar(0.5);
      dummy.scale.set(radius, len, radius);
      dummy.quaternion.setFromUnitVectors(up, direction.normalize());
      dummy.updateMatrix();
      ref.current!.setMatrixAt(i, dummy.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  }, [segments, radius]);

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, segments.length]} castShadow>
      <cylinderGeometry args={[1, 1, 1, 6]} />
      <meshStandardMaterial color={color} metalness={metalness} roughness={roughness} />
    </instancedMesh>
  );
}

export function DistributionNetwork({
  loadW,
  reducedMotion,
  night = false,
}: {
  loadW: number;
  reducedMotion: boolean;
  night?: boolean;
}) {
  const network = useMemo(() => {
    const poles: Segment[] = [];
    const cables: Segment[] = [];
    const services: Segment[] = [];
    const routes: THREE.CurvePath<THREE.Vector3>[] = [];

    const makeRoute = (points: Vec[]) => {
      const path = new THREE.CurvePath<THREE.Vector3>();
      for (let i = 1; i < points.length; i++) {
        const a = new THREE.Vector3(...points[i - 1]);
        const b = new THREE.Vector3(...points[i]);
        if (a.distanceToSquared(b) > 0.00001) path.add(new THREE.LineCurve3(a, b));
      }
      return path;
    };

    const span = (a: Vec, b: Vec) => {
      const mid: Vec = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.18, (a[2] + b[2]) / 2];
      cables.push([a, mid], [mid, b]);
      routes.push(makeRoute([a, mid, b]));
    };

    for (const x of STREETS) {
      for (const z of STATIONS) {
        poles.push([[x, 0.12, z], [x, 3.15, z]]);
        poles.push([[x - 0.52, 3.03, z], [x + 0.52, 3.03, z]]);
        for (const dx of [-0.35, 0.35]) {
          poles.push([[x + dx, 3.03, z], [x + dx, 3.22, z]]);
        }
      }
      for (let i = 1; i < STATIONS.length; i++) {
        for (const dx of [-0.35, 0.35]) {
          span([x + dx, 3.22, STATIONS[i - 1]], [x + dx, 3.22, STATIONS[i]]);
        }
      }
    }

    for (let i = 1; i < STREETS.length; i++) {
      for (const dx of [-0.35, 0.35]) {
        span([STREETS[i - 1] + dx, 3.22, -14], [STREETS[i] + dx, 3.22, -14]);
      }
    }

    for (let col = 0; col < 3; col++) {
      for (let row = 0; row < 4; row++) {
        const bx = 0.1 + col * 7.2;
        const bz = -12 + row * 7;
        const poleX = STREETS[col];
        for (const lot of [-1.25, 1.25]) {
          const x = bx + lot;
          const pts: Vec[] = [
            [poleX, 0.17, bz],
            [poleX, 0.17, bz + 2.22],
            [x, 0.17, bz + 2.22],
            [x, 0.17, bz + 1.18],
            [x, 0.65, bz + 1.18],
          ];
          for (let i = 1; i < pts.length; i++) services.push([pts[i - 1], pts[i]]);
          routes.push(makeRoute(pts));
        }
        span([poleX + 0.35, 3.22, bz], [bx - 1.25 - 1.04, 1.85, bz]);
      }
    }

    return {
      poles,
      cables,
      services,
      routes,
      lengths: routes.map((p) => Math.max(0.01, p.getLength())),
    };
  }, []);

  const pulses = useRef<THREE.InstancedMesh>(null);
  const distance = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tmpPt = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    if (!pulses.current || loadW <= 1) return;
    if (!reducedMotion) {
      distance.current += delta * Math.min(1.5, 0.55 + loadW / 750);
    }
    network.routes.forEach((path, i) => {
      const t = (distance.current / network.lengths[i] + i * 0.137) % 1;
      path.getPointAt(t, tmpPt);
      dummy.position.copy(tmpPt);
      dummy.updateMatrix();
      pulses.current!.setMatrixAt(i, dummy.matrix);
    });
    pulses.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      <Rods segments={network.poles} color={night ? '#475569' : '#65798a'} radius={0.055} />
      <Rods segments={network.cables} color="#334155" radius={0.022} metalness={0.6} roughness={0.42} />
      <Rods segments={network.services} color="#476684" radius={0.024} metalness={0.5} roughness={0.46} />
      {loadW > 1 && (
        <instancedMesh ref={pulses} args={[undefined, undefined, network.routes.length]} frustumCulled={false}>
          <sphereGeometry args={[0.052, 8, 8]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#38bdf8"
            emissiveIntensity={night ? 1.4 : 0.9}
          />
        </instancedMesh>
      )}
    </group>
  );
}
