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
      float t = pow(clamp(h, 0.0, 1.0), 0.52);
      col = mix(uHorizon, uZenith, t);
    } else {
      float t = pow(clamp(-h, 0.0, 1.0), 0.45);
      col = mix(uHorizon, uGround, t);
    }
    float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
    col += uSunColor * pow(sunAmt, 10.0) * (0.42 * uMieStrength);
    col += uSunColor * pow(sunAmt, 96.0) * (0.95 * uMieStrength);
    gl_FragColor = vec4(col, 1.0);
  }
`;

function computeSkyColors(elevDeg: number, cloudFrac: number, cloudDens: number, darkUi: boolean) {
  const overcast = Math.min(1, Math.max(0, cloudFrac * (0.45 + 0.55 * cloudDens)));
  const isStorm = cloudFrac >= 0.88 && cloudDens >= 0.85;
  const dayT = Math.max(0, Math.min(1, (elevDeg + 2) / 26));
  const goldenT = Math.max(0, 1 - Math.abs(elevDeg - 8) / 16);
  const nightT = Math.max(0, Math.min(1, (-elevDeg + 2) / 12));

  const zenith = new THREE.Color('#091326').lerp(new THREE.Color('#1d4ed8'), dayT * 0.92);
  const horizon = new THREE.Color('#0f1d33').lerp(new THREE.Color('#bae6fd'), dayT);
  const ground = new THREE.Color(darkUi ? '#080d16' : '#cbd5e1');

  if (goldenT > 0.02) {
    zenith.lerp(new THREE.Color('#312e81'), goldenT * 0.58);
    horizon.lerp(new THREE.Color('#fb923c'), goldenT * 0.82);
  }
  if (nightT > 0.05) {
    zenith.lerp(new THREE.Color('#020617'), nightT * 0.94);
    horizon.lerp(new THREE.Color('#0f172a'), nightT * 0.88);
  }

  const ovZ = new THREE.Color(isStorm ? '#1e293b' : nightT > 0.5 ? '#0f172a' : '#475569');
  const ovH = new THREE.Color(isStorm ? '#334155' : nightT > 0.5 ? '#1e293b' : '#cbd5e1');
  zenith.lerp(ovZ, overcast * (isStorm ? 0.9 : 0.74));
  horizon.lerp(ovH, overcast * (isStorm ? 0.9 : 0.74));

  const sunColor = new THREE.Color('#fffbeb').lerp(new THREE.Color('#fb923c'), goldenT * 0.88);
  const mie = Math.max(0.06, (1 - nightT * 0.94) * (1 - overcast * 0.62));

  return { zenith, horizon, ground, sunColor, overcast, isStorm, nightT, dayT, goldenT, mie };
}

function makeShadowBlobTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 62);
  g.addColorStop(0, 'rgba(15, 23, 42, 0.34)');
  g.addColorStop(0.6, 'rgba(15, 23, 42, 0.14)');
  g.addColorStop(1, 'rgba(15, 23, 42, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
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
  const shadowBlobTex = useMemo(() => makeShadowBlobTexture(), []);
  const cloudRefs = useRef<(THREE.Sprite | null)[]>([]);
  const shadowRefs = useRef<(THREE.Mesh | null)[]>([]);
  const rainRef = useRef<THREE.Points | null>(null);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);

  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uZenith: { value: new THREE.Color('#1d4ed8') },
          uHorizon: { value: new THREE.Color('#bae6fd') },
          uGround: { value: new THREE.Color('#cbd5e1') },
          uSunDir: { value: new THREE.Vector3(-0.35, 0.36, -0.86) },
          uSunColor: { value: new THREE.Color('#fffbeb') },
          uMieStrength: { value: 1.0 },
        },
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
      }),
    []
  );

  const seeds = useMemo<CloudSeed[]>(() => {
    const out: CloudSeed[] = [];
    for (let i = 0; i < 32; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const r = 4.2 + ((i * 5) % 12) * 1.4;
      out.push({
        x: Math.cos(a) * r - 3.5,
        y: 5.8 + (i % 4) * 1.1,
        z: Math.sin(a) * r - 7.5,
        scale: 3.1 + (i % 5) * 1.05,
        layer: i % 3,
      });
    }
    return out;
  }, []);

  const shadowSeeds = useMemo(
    () => [
      { x: -3.5, z: -1.5, s: 5.5 },
      { x: 1.5, z: 0.2, s: 6.2 },
      { x: -0.5, z: 2.2, s: 4.8 },
    ],
    []
  );

  const starsGeom = useMemo(() => {
    const pos = new Float32Array(320 * 3);
    for (let i = 0; i < 320; i++) {
      const u = ((i * 0.6180339887) % 1) * Math.PI * 2;
      const v = Math.acos(0.12 + ((i * 0.381966) % 0.88));
      const rad = 42;
      pos[i * 3] = rad * Math.sin(v) * Math.cos(u);
      pos[i * 3 + 1] = rad * Math.cos(v);
      pos[i * 3 + 2] = rad * Math.sin(v) * Math.sin(u);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  const rainGeom = useMemo(() => {
    const cnt = 420;
    const pos = new Float32Array(cnt * 3);
    for (let i = 0; i < cnt; i++) {
      pos[i * 3] = (((i * 73) % 1000) / 1000 - 0.5) * 20;
      pos[i * 3 + 1] = ((i * 197) % 1000) / 1000 * 11;
      pos[i * 3 + 2] = (((i * 313) % 1000) / 1000 - 0.5) * 16;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  const cloudFrac = Math.max(0, Math.min(1, cloudCoveragePct / 100));
  const sky = computeSkyColors(elevationDeg, cloudFrac, cloudDensity, darkUi);

  const heroAzOffset = useMemo(() => {
    const normAz = ((azimuthDeg % 360) + 360) % 360;
    const arcProgress = Math.max(0, Math.min(1, (normAz - 65) / 230));
    return (arcProgress - 0.5) * 1.12 - 0.64;
  }, [azimuthDeg]);

  const visualElevDeg = elevationDeg <= -2 ? -10 : Math.max(8, Math.min(19.5, elevationDeg * 0.16 + 7));
  const elevRad = (visualElevDeg * Math.PI) / 180;

  const sunDir = useMemo(() => {
    const x = Math.cos(elevRad) * Math.sin(heroAzOffset);
    const y = Math.sin(elevRad);
    const z = -Math.cos(elevRad) * Math.cos(heroAzOffset);
    return new THREE.Vector3(x, y, z).normalize();
  }, [elevRad, heroAzOffset]);

  const sunPos = useMemo(() => sunDir.clone().multiplyScalar(24), [sunDir]);
  const moonPos = useMemo(() => new THREE.Vector3(-12.5, 6.8, -16.5), []);

  const lightPos = useMemo(() => {
    const safeY = Math.max(0.32, sunDir.y + 0.16);
    return new THREE.Vector3(sunDir.x * 1.2, safeY, -sunDir.z * 0.45 + 0.45).normalize().multiplyScalar(14);
  }, [sunDir]);

  const irrFactor = Math.max(0.18, Math.min(1.2, irradianceWm2 > 1 ? irradianceWm2 / 800 : sky.dayT));
  const directIntensity =
    elevationDeg <= -2
      ? 0.42
      : Math.max(0.35, (2.1 * sky.dayT + 0.65 * sky.goldenT) * (1 - sky.overcast * 0.68) * (0.55 + 0.45 * irrFactor));

  const activeClouds = Math.round(cloudFrac * seeds.length);
  const cloudTint = useMemo(() => {
    const c = new THREE.Color(sky.isStorm ? '#475569' : '#ffffff');
    c.lerp(new THREE.Color(sky.isStorm ? '#1e293b' : '#94a3b8'), Math.min(0.88, cloudDensity * 0.65));
    if (sky.goldenT > 0.12 && !sky.isStorm) c.lerp(new THREE.Color('#fed7aa'), sky.goldenT * 0.5);
    if (sky.nightT > 0.15) c.lerp(new THREE.Color('#1e293b'), sky.nightT * 0.85);
    return c;
  }, [cloudDensity, sky.goldenT, sky.isStorm, sky.nightT]);

  useFrame((_, delta) => {
    skyMat.uniforms.uZenith.value.copy(sky.zenith);
    skyMat.uniforms.uHorizon.value.copy(sky.horizon);
    skyMat.uniforms.uGround.value.copy(sky.ground);
    skyMat.uniforms.uSunDir.value.copy(sunDir);
    skyMat.uniforms.uSunColor.value.copy(sky.sunColor);
    skyMat.uniforms.uMieStrength.value = sky.mie;

    const wRad = (windDirectionDeg * Math.PI) / 180;
    const speedScale = Math.max(0.15, Math.min(3.2, windSpeedMs * 0.22));
    const vx = Math.sin(wRad) * speedScale;
    const vz = -Math.cos(wRad) * speedScale;

    let overhead = 0;
    for (let i = 0; i < seeds.length; i++) {
      const sp = cloudRefs.current[i];
      if (!sp) continue;
      const visible = i < activeClouds;
      sp.visible = visible;
      if (!visible) continue;
      if (!reducedMotion) {
        const layerSpeed = 0.7 + seeds[i].layer * 0.24;
        sp.position.x += vx * delta * layerSpeed;
        sp.position.z += vz * delta * layerSpeed;
        if (sp.position.x > 22) sp.position.x = -22;
        if (sp.position.x < -22) sp.position.x = 22;
        if (sp.position.z > 14) sp.position.z = -20;
        if (sp.position.z < -20) sp.position.z = 14;
      }
      const dist = Math.hypot(sp.position.x + 1.5, sp.position.z + 4.5);
      if (dist < 4.5) overhead = Math.max(overhead, 1 - dist / 4.5);
    }

    for (let i = 0; i < shadowSeeds.length; i++) {
      const sh = shadowRefs.current[i];
      if (!sh) continue;
      sh.visible = cloudFrac > 0.16 && elevationDeg > 2;
      if (!sh.visible) continue;
      if (!reducedMotion) {
        sh.position.x += vx * delta * 0.55;
        sh.position.z += vz * delta * 0.55;
        if (sh.position.x > 8) sh.position.x = -8;
        if (sh.position.x < -8) sh.position.x = 8;
        if (sh.position.z > 6) sh.position.z = -6;
        if (sh.position.z < -6) sh.position.z = 6;
      }
    }

    if (rainRef.current && sky.isStorm && !reducedMotion) {
      const arr = (rainRef.current.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] += vx * delta * 0.9;
        arr[i + 1] -= delta * 14.5;
        if (arr[i + 1] < 0) {
          arr[i + 1] = 10.5;
          arr[i] = (((i * 73) % 1000) / 1000 - 0.5) * 20;
        }
      }
      rainRef.current.geometry.attributes.position.needsUpdate = true;
    }

    if (sunLightRef.current) {
      sunLightRef.current.intensity = directIntensity * (1 - overhead * 0.25 * cloudDensity);
    }
  });

  const fogColor = sky.horizon.clone().lerp(new THREE.Color(darkUi ? '#0b1220' : '#dbeafe'), 0.18);

  return (
    <group>
      <fog attach="fog" args={[fogColor.getStyle(), 24, 56]} />
      <mesh material={skyMat} scale={[48, 48, 48]}>
        <sphereGeometry args={[1, 32, 20]} />
      </mesh>

      {sky.nightT > 0.15 && (
        <points geometry={starsGeom}>
          <pointsMaterial color="#f1f5f9" size={0.34} transparent opacity={Math.min(0.9, sky.nightT)} depthWrite={false} />
        </points>
      )}

      {elevationDeg > -3 ? (
        <group position={sunPos}>
          <mesh>
            <sphereGeometry args={[1.45, 24, 24]} />
            <meshBasicMaterial color={sky.isStorm ? '#cbd5e1' : sky.sunColor} toneMapped={false} />
          </mesh>
          <sprite scale={[10.5, 10.5, 1]}>
            <spriteMaterial
              map={sunGlowTex}
              color={sky.sunColor}
              transparent
              opacity={Math.max(0.18, 0.98 - sky.overcast * 0.65)}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </sprite>
        </group>
      ) : (
        <group position={moonPos}>
          <mesh>
            <sphereGeometry args={[1.05, 20, 20]} />
            <meshBasicMaterial color="#e2e8f0" toneMapped={false} />
          </mesh>
          <sprite scale={[5.6, 5.6, 1]}>
            <spriteMaterial
              map={sunGlowTex}
              color="#93c5fd"
              transparent
              opacity={0.45}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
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
          scale={[s.scale * 1.75, s.scale * 0.85, 1]}
          visible={idx < activeClouds}
        >
          <spriteMaterial
            map={cloudTex}
            color={cloudTint}
            transparent
            opacity={Math.min(0.94, 0.36 + cloudDensity * 0.56)}
            depthWrite={false}
          />
        </sprite>
      ))}

      {shadowSeeds.map((sh, idx) => (
        <mesh
          key={`sh-${idx}`}
          ref={(el) => {
            shadowRefs.current[idx] = el;
          }}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[sh.x, -0.305, sh.z]}
          visible={cloudFrac > 0.16 && elevationDeg > 2}
        >
          <planeGeometry args={[sh.s, sh.s]} />
          <meshBasicMaterial
            map={shadowBlobTex}
            transparent
            opacity={Math.min(0.55, cloudFrac * cloudDensity * 0.6)}
            depthWrite={false}
          />
        </mesh>
      ))}

      {sky.isStorm && (
        <points ref={rainRef} geometry={rainGeom}>
          <pointsMaterial color="#bae6fd" size={0.14} transparent opacity={0.72} depthWrite={false} />
        </points>
      )}

      <ambientLight intensity={sky.nightT > 0.5 ? 0.38 : 0.44 + sky.overcast * 0.22} />
      <hemisphereLight
        args={[
          sky.horizon.getStyle(),
          darkUi ? '#111827' : '#94a3b8',
          sky.nightT > 0.5 ? 0.52 : 0.78,
        ]}
      />
      <directionalLight
        ref={sunLightRef}
        position={lightPos}
        intensity={directIntensity}
        color={sky.nightT > 0.5 ? '#93c5fd' : sky.sunColor.getStyle()}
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
      <directionalLight position={[-10, 6, -8]} intensity={darkUi ? 0.45 : 0.34} color="#7dd3fc" />
    </group>
  );
};
