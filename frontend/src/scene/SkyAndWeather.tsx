import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createCloudSpriteTexture, createSunGlowTexture } from './textures';

interface SkyWeatherProps {
  elevationDeg: number;
  azimuthDeg: number;
  cloudCoveragePct: number;
  cloudDensity: number;
  windSpeedMs: number;
  windDirectionDeg: number;
  irradianceWm2: number;
  reducedMotion: boolean;
  darkUi: boolean;
}

const SKY_VERT = `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uMieStrength;
  varying vec3 vWorldPos;

  void main() {
    vec3 dir = normalize(vWorldPos);
    float h = dir.y;
    vec3 col;
    if (h >= 0.0) {
      float t = pow(clamp(h, 0.0, 1.0), 0.58);
      col = mix(uHorizon, uZenith, t);
    } else {
      float t = pow(clamp(-h, 0.0, 1.0), 0.45);
      col = mix(uHorizon, uGround, t);
    }
    float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
    col += uSunColor * pow(sunAmt, 14.0) * (0.34 * uMieStrength);
    col += uSunColor * pow(sunAmt, 180.0) * (0.95 * uMieStrength);
    gl_FragColor = vec4(col, 1.0);
  }
`;

function computeSkyColors(elevDeg: number, cloudFrac: number, cloudDens: number, darkUi: boolean) {
  const overcast = Math.min(1, Math.max(0, cloudFrac * (0.45 + 0.55 * cloudDens)));
  const dayT = Math.max(0, Math.min(1, (elevDeg + 2) / 28));
  const goldenT = Math.max(0, 1 - Math.abs(elevDeg - 5) / 14);
  const nightT = Math.max(0, Math.min(1, (-elevDeg + 2) / 14));

  const zenith = new THREE.Color('#091326').lerp(new THREE.Color('#2563eb'), dayT * 0.88);
  const horizon = new THREE.Color('#0f1d33').lerp(new THREE.Color('#bae6fd'), dayT);
  const ground = new THREE.Color(darkUi ? '#080d16' : '#cbd5e1');

  if (goldenT > 0.02) {
    zenith.lerp(new THREE.Color('#1e2952'), goldenT * 0.55);
    horizon.lerp(new THREE.Color('#fb923c'), goldenT * 0.72);
  }
  if (nightT > 0.05) {
    zenith.lerp(new THREE.Color('#04070f'), nightT * 0.9);
    horizon.lerp(new THREE.Color('#0e172a'), nightT * 0.85);
  }

  const ovZ = new THREE.Color(nightT > 0.5 ? '#0f172a' : '#64748b');
  const ovH = new THREE.Color(nightT > 0.5 ? '#1e293b' : '#cbd5e1');
  zenith.lerp(ovZ, overcast * 0.78);
  horizon.lerp(ovH, overcast * 0.78);

  const sunColor = new THREE.Color('#fff7ed').lerp(new THREE.Color('#fdba74'), goldenT * 0.85);
  const mie = Math.max(0.05, (1 - nightT * 0.95) * (1 - overcast * 0.65));

  return { zenith, horizon, ground, sunColor, overcast, nightT, dayT, goldenT, mie };
}

interface CloudSeed {
  x: number;
  y: number;
  z: number;
  scale: number;
  layer: number;
}

export const SkyAndWeather: React.FC<SkyWeatherProps> = ({
  elevationDeg,
  azimuthDeg,
  cloudCoveragePct,
  cloudDensity,
  windSpeedMs,
  windDirectionDeg,
  irradianceWm2,
  reducedMotion,
  darkUi,
}) => {
  const cloudTex = useMemo(() => createCloudSpriteTexture(), []);
  const sunGlowTex = useMemo(() => createSunGlowTexture(), []);
  const cloudRefs = useRef<(THREE.Sprite | null)[]>([]);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);

  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uZenith: { value: new THREE.Color('#2563eb') },
          uHorizon: { value: new THREE.Color('#bae6fd') },
          uGround: { value: new THREE.Color('#cbd5e1') },
          uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.3) },
          uSunColor: { value: new THREE.Color('#fff7ed') },
          uMieStrength: { value: 1.0 },
        },
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
      }),
    []
  );

  const seeds = useMemo<CloudSeed[]>(() => {
    const out: CloudSeed[] = [];
    for (let i = 0; i < 28; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const r = 4.5 + ((i * 7) % 13) * 1.45;
      out.push({
        x: Math.cos(a) * r,
        y: 8.6 + (i % 4) * 1.2,
        z: Math.sin(a) * r - 1.5,
        scale: 3.4 + (i % 5) * 1.15,
        layer: i % 3,
      });
    }
    return out;
  }, []);

  const starsGeom = useMemo(() => {
    const pos = new Float32Array(260 * 3);
    for (let i = 0; i < 260; i++) {
      const u = ((i * 0.6180339887) % 1) * Math.PI * 2;
      const v = Math.acos(0.15 + ((i * 0.381966) % 0.85));
      const rad = 44;
      pos[i * 3] = rad * Math.sin(v) * Math.cos(u);
      pos[i * 3 + 1] = rad * Math.cos(v);
      pos[i * 3 + 2] = rad * Math.sin(v) * Math.sin(u);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  const cloudFrac = Math.max(0, Math.min(1, cloudCoveragePct / 100));
  const visElev = Math.max(-18, Math.min(82, elevationDeg));
  const elevRad = (visElev * Math.PI) / 180;
  const azRad = ((azimuthDeg - 180) * Math.PI) / 180;

  const sunDir = useMemo(() => {
    const x = Math.cos(elevRad) * Math.sin(azRad);
    const y = Math.sin(elevRad);
    const z = -Math.cos(elevRad) * Math.cos(azRad);
    return new THREE.Vector3(x, y, z).normalize();
  }, [elevRad, azRad]);

  const sunPos = useMemo(() => sunDir.clone().multiplyScalar(28), [sunDir]);
  const lightPos = useMemo(() => {
    const safeY = Math.max(0.28, sunDir.y);
    return new THREE.Vector3(sunDir.x, safeY, sunDir.z).normalize().multiplyScalar(14);
  }, [sunDir]);

  const sky = computeSkyColors(visElev, cloudFrac, cloudDensity, darkUi);
  const irrFactor = Math.max(0.15, Math.min(1.2, irradianceWm2 > 1 ? irradianceWm2 / 800 : sky.dayT));
  const directIntensity =
    elevationDeg <= -2
      ? 0.25
      : Math.max(0.28, (1.95 * sky.dayT + 0.55 * sky.goldenT) * (1 - sky.overcast * 0.62) * (0.55 + 0.45 * irrFactor));

  const activeClouds = Math.round(cloudFrac * seeds.length);
  const cloudTint = useMemo(() => {
    const c = new THREE.Color('#ffffff');
    c.lerp(new THREE.Color('#94a3b8'), Math.min(0.85, cloudDensity * 0.68));
    if (sky.goldenT > 0.1) c.lerp(new THREE.Color('#fed7aa'), sky.goldenT * 0.45);
    if (sky.nightT > 0.1) c.lerp(new THREE.Color('#1e293b'), sky.nightT * 0.85);
    return c;
  }, [cloudDensity, sky.goldenT, sky.nightT]);

  useFrame((_, delta) => {
    skyMat.uniforms.uZenith.value.copy(sky.zenith);
    skyMat.uniforms.uHorizon.value.copy(sky.horizon);
    skyMat.uniforms.uGround.value.copy(sky.ground);
    skyMat.uniforms.uSunDir.value.copy(sunDir);
    skyMat.uniforms.uSunColor.value.copy(sky.sunColor);
    skyMat.uniforms.uMieStrength.value = sky.mie;

    const wRad = (windDirectionDeg * Math.PI) / 180;
    const vx = Math.sin(wRad) * Math.max(0.12, Math.min(2.8, windSpeedMs * 0.18));
    const vz = -Math.cos(wRad) * Math.max(0.12, Math.min(2.8, windSpeedMs * 0.18));

    let overheadFactor = 0;
    for (let i = 0; i < seeds.length; i++) {
      const sp = cloudRefs.current[i];
      if (!sp) continue;
      const visible = i < activeClouds;
      sp.visible = visible;
      if (!visible) continue;
      if (!reducedMotion) {
        const layerSpeed = 0.72 + seeds[i].layer * 0.24;
        sp.position.x += vx * delta * layerSpeed;
        sp.position.z += vz * delta * layerSpeed;
        if (sp.position.x > 24) sp.position.x = -24;
        if (sp.position.x < -24) sp.position.x = 24;
        if (sp.position.z > 20) sp.position.z = -24;
        if (sp.position.z < -24) sp.position.z = 20;
      }
      const dToAxis = Math.hypot(sp.position.x - lightPos.x * 0.65, sp.position.z - lightPos.z * 0.65);
      if (dToAxis < 4.5) overheadFactor = Math.max(overheadFactor, 1 - dToAxis / 4.5);
    }

    if (sunLightRef.current) {
      sunLightRef.current.intensity = directIntensity * (1 - overheadFactor * 0.28 * cloudDensity);
    }
  });

  const fogColor = sky.horizon.clone().lerp(new THREE.Color(darkUi ? '#0b1220' : '#dbeafe'), 0.22);

  return (
    <group>
      <fog attach="fog" args={[fogColor.getStyle(), 22, 54]} />
      <mesh material={skyMat} scale={[48, 48, 48]}>
        <sphereGeometry args={[1, 32, 20]} />
      </mesh>

      {sky.nightT > 0.18 && (
        <points geometry={starsGeom}>
          <pointsMaterial color="#e2e8f0" size={0.28} transparent opacity={Math.min(0.85, sky.nightT)} depthWrite={false} />
        </points>
      )}

      {elevationDeg > -4 && (
        <group position={sunPos}>
          <mesh>
            <sphereGeometry args={[1.15, 20, 20]} />
            <meshBasicMaterial color={sky.sunColor} toneMapped={false} />
          </mesh>
          <sprite scale={[8.5, 8.5, 1]}>
            <spriteMaterial map={sunGlowTex} transparent opacity={Math.max(0.22, 0.95 - sky.overcast * 0.6)} depthWrite={false} blending={THREE.AdditiveBlending} />
          </sprite>
        </group>
      )}

      {seeds.map((s, idx) => (
        <sprite
          key={idx}
          ref={(el) => {
            cloudRefs.current[idx] = el;
          }}
          position={[s.x, s.y, s.z]}
          scale={[s.scale * 1.65, s.scale * 0.88, 1]}
          visible={idx < activeClouds}
        >
          <spriteMaterial
            map={cloudTex}
            color={cloudTint}
            transparent
            opacity={Math.min(0.92, 0.34 + cloudDensity * 0.56)}
            depthWrite={false}
          />
        </sprite>
      ))}

      <ambientLight intensity={sky.nightT > 0.5 ? 0.34 : 0.42 + sky.overcast * 0.24} />
      <hemisphereLight
        args={[
          sky.horizon.getStyle(),
          darkUi ? '#111827' : '#94a3b8',
          sky.nightT > 0.5 ? 0.48 : 0.72,
        ]}
      />
      <directionalLight
        ref={sunLightRef}
        position={lightPos}
        intensity={directIntensity}
        color={sky.nightT > 0.6 ? '#93c5fd' : sky.sunColor.getStyle()}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={1}
        shadow-camera-far={34}
        shadow-camera-left={-9}
        shadow-camera-right={9}
        shadow-camera-top={9}
        shadow-camera-bottom={-9}
        shadow-bias={-0.0005}
      />
      <directionalLight position={[-10, 6, -8]} intensity={darkUi ? 0.45 : 0.32} color="#7dd3fc" />
    </group>
  );
};
