import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RGBELoader } from 'three-stdlib';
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
  shadowMapSize?: number;
  envScale?: number;
  rainCount?: number;
  fogNear?: number;
  fogFar?: number;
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
  uniform float uHaze;
  varying vec3 vWorldPos;

  void main() {
    vec3 dir = normalize(vWorldPos);
    float h = dir.y;
    vec3 col;
    if (h >= 0.0) {
      float t = pow(clamp(h, 0.0, 1.0), 0.48);
      col = mix(uHorizon, uZenith, t);
      float band = exp(-h * 10.5) * uHaze;
      col = mix(col, uHorizon * 1.06, clamp(band, 0.0, 0.62));
    } else {
      float t = pow(clamp(-h, 0.0, 1.0), 0.42);
      col = mix(uHorizon, uGround, t);
    }
    float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
    col += uSunColor * pow(sunAmt, 6.0) * (0.28 * uMieStrength);
    gl_FragColor = vec4(col, 1.0);
  }
`;

function computeSkyColors(elevDeg: number, cloudFrac: number, cloudDens: number, darkUi: boolean) {
  const overcast = Math.min(1, Math.max(0, cloudFrac * (0.45 + 0.55 * cloudDens)));
  const isStorm = cloudFrac >= 0.88 && cloudDens >= 0.85;
  const dayT = Math.max(0, Math.min(1, (elevDeg + 2) / 24));
  const goldenT = Math.max(0, 1 - Math.abs(elevDeg - 8) / 16);
  const nightT = Math.max(0, Math.min(1, (-elevDeg + 2) / 12));

  const zenith = new THREE.Color('#0c1b36').lerp(new THREE.Color(darkUi ? '#1d4ed8' : '#2563eb'), dayT * 0.88);
  const horizon = new THREE.Color('#1a2f52').lerp(new THREE.Color(darkUi ? '#a5d8f8' : '#d8effd'), dayT);
  const ground = new THREE.Color('#17292a').lerp(new THREE.Color('#7faf6c'), dayT * 0.72);

  if (goldenT > 0.02) {
    zenith.lerp(new THREE.Color('#2e2568'), goldenT * 0.56);
    horizon.lerp(new THREE.Color('#fb923c'), goldenT * 0.86);
  }
  if (nightT > 0.05) {
    zenith.lerp(new THREE.Color('#060e1f'), nightT * 0.88);
    horizon.lerp(new THREE.Color('#172a4a'), nightT * 0.8);
  }

  const ovZ = new THREE.Color(isStorm ? '#1b2638' : nightT > 0.5 ? '#122038' : '#475569');
  const ovH = new THREE.Color(isStorm ? '#2f3d52' : nightT > 0.5 ? '#233552' : '#cbd5e1');
  zenith.lerp(ovZ, overcast * (isStorm ? 0.92 : 0.72));
  horizon.lerp(ovH, overcast * (isStorm ? 0.92 : 0.72));

  const sunColor = new THREE.Color('#fffbeb').lerp(new THREE.Color('#fb923c'), goldenT * 0.88);
  const mie = Math.max(0.08, (1 - nightT * 0.88) * (1 - overcast * 0.58));
  const haze = Math.max(0.18, 0.42 * (1 - nightT * 0.5) + goldenT * 0.35 + overcast * 0.25);

  return { zenith, horizon, ground, sunColor, overcast, isStorm, nightT, dayT, goldenT, mie, haze };
}

function makeMoonTexture(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const bc = document.createElement('canvas');
  bc.width = 512;
  bc.height = 512;
  const bctx = bc.getContext('2d')!;

  ctx.fillStyle = '#c8ced6';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6500; i++) {
    const x = (i * 73) % 512;
    const y = (i * 197 + Math.floor(i / 8) * 29) % 512;
    const v = 175 + ((i * 19) % 60);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 6},0.16)`;
    ctx.fillRect(x, y, 3, 3);
  }

  const maria = [
    [165, 190, 92, 68], [268, 225, 76, 54], [322, 168, 62, 48],
    [220, 315, 84, 52], [128, 280, 55, 42], [356, 265, 58, 44],
  ];
  for (const [x, y, rx, ry] of maria) {
    const g = ctx.createRadialGradient(x, y, rx * 0.12, x, y, rx);
    g.addColorStop(0, 'rgba(92, 102, 118, 0.56)');
    g.addColorStop(0.65, 'rgba(116, 126, 140, 0.34)');
    g.addColorStop(1, 'rgba(160, 168, 178, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 85; i++) {
    const x = 32 + ((i * 97) % 448);
    const y = 32 + ((i * 163 + Math.floor(i / 3) * 41) % 448);
    const r = 4 + ((i * 13) % 18);
    ctx.strokeStyle = 'rgba(232, 237, 245, 0.35)';
    ctx.lineWidth = Math.max(1, r * 0.14);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(96, 104, 118, 0.38)';
    ctx.beginPath();
    ctx.arc(x + r * 0.14, y + r * 0.12, r * 0.78, 0, Math.PI * 2);
    ctx.fill();

    bctx.strokeStyle = '#d8d8d8';
    bctx.lineWidth = Math.max(1.5, r * 0.18);
    bctx.beginPath();
    bctx.arc(x, y, r, 0, Math.PI * 2);
    bctx.stroke();
    bctx.fillStyle = '#3c3c3c';
    bctx.beginPath();
    bctx.arc(x, y, r * 0.72, 0, Math.PI * 2);
    bctx.fill();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.colorSpace = THREE.NoColorSpace;
  return { map, bumpMap };
}

function makeShadowBlobTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0, 'rgba(15, 23, 42, 0.28)');
  g.addColorStop(0.58, 'rgba(15, 23, 42, 0.11)');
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
  shadowMapSize = 2048,
  envScale = 1.0,
  rainCount = 440,
  fogNear = 22,
  fogFar = 62,
}) => {
  const { gl, scene } = useThree();
  const envDayRef = useRef<THREE.Texture | null>(null);
  const envNightRef = useRef<THREE.Texture | null>(null);
  const isNightHdr = elevationDeg <= -2;

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();
    const rgbe = new RGBELoader();
    let cancelled = false;

    const loadOne = (url: string, target: React.MutableRefObject<THREE.Texture | null>, applyIfMatch: boolean) => {
      rgbe.load(
        url,
        (hdr) => {
          if (cancelled) {
            hdr.dispose();
            return;
          }
          const rt = pmrem.fromEquirectangular(hdr);
          hdr.dispose();
          target.current?.dispose();
          target.current = rt.texture;
          if (applyIfMatch) scene.environment = rt.texture;
        },
        undefined,
        () => {}
      );
    };

    loadOne('/assets/hdr/sky_day.hdr', envDayRef, !isNightHdr);
    const nightTimer = window.setTimeout(() => {
      if (!cancelled) loadOne('/assets/hdr/sky_night.hdr', envNightRef, isNightHdr);
    }, isNightHdr ? 0 : 1800);

    return () => {
      cancelled = true;
      window.clearTimeout(nightTimer);
      pmrem.dispose();
      envDayRef.current?.dispose();
      envNightRef.current?.dispose();
      scene.environment = null;
    };
  }, [gl, scene]);

  useEffect(() => {
    const next = isNightHdr ? envNightRef.current : envDayRef.current;
    if (next) scene.environment = next;
  }, [isNightHdr, scene]);

  const cloudTex = useMemo(() => createCloudSpriteTexture(), []);
  const sunGlowTex = useMemo(() => createSunGlowTexture(), []);
  const shadowBlobTex = useMemo(() => makeShadowBlobTexture(), []);
  const moonTex = useMemo(() => makeMoonTexture(), []);
  const cloudRefs = useRef<(THREE.Sprite | null)[]>([]);
  const shadowRefs = useRef<(THREE.Mesh | null)[]>([]);
  const rainRef = useRef<THREE.Points | null>(null);
  const sunGroupRef = useRef<THREE.Group | null>(null);
  const moonGroupRef = useRef<THREE.Group | null>(null);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);
  const ambientRef = useRef<THREE.AmbientLight | null>(null);
  const hemiRef = useRef<THREE.HemisphereLight | null>(null);
  const rimRef = useRef<THREE.DirectionalLight | null>(null);
  const fogRef = useRef<THREE.Fog | null>(null);
  const flashTimer = useRef(5.5);
  const flashLevel = useRef(0);

  const curZenith = useRef(new THREE.Color('#1d4ed8'));
  const curHorizon = useRef(new THREE.Color('#bae6fd'));
  const curGround = useRef(new THREE.Color('#cbd5e1'));
  const curSunCol = useRef(new THREE.Color('#fffbeb'));
  const curSunDir = useRef(new THREE.Vector3(-0.35, 0.25, -0.9));
  const curLightPos = useRef(new THREE.Vector3(6, 10, 6));
  const curFog = useRef(new THREE.Color('#bae6fd'));
  const curMie = useRef(1.0);
  const curHaze = useRef(0.4);
  const curDirectInt = useRef(1.6);
  const curAmbInt = useRef(0.35);
  const curHemiInt = useRef(0.55);

  const skyMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uZenith: { value: new THREE.Color('#1d4ed8') },
          uHorizon: { value: new THREE.Color('#bae6fd') },
          uGround: { value: new THREE.Color('#cbd5e1') },
          uSunDir: { value: new THREE.Vector3(-0.35, 0.25, -0.9) },
          uSunColor: { value: new THREE.Color('#fffbeb') },
          uMieStrength: { value: 1.0 },
          uHaze: { value: 0.4 },
        },
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
      }),
    []
  );

  const seeds = useMemo<CloudSeed[]>(() => {
    const out: CloudSeed[] = [];
    for (let i = 0; i < 34; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const r = 4.6 + ((i * 5) % 12) * 1.5;
      out.push({
        x: Math.cos(a) * r - 3.5,
        y: 6.2 + (i % 4) * 1.25,
        z: Math.sin(a) * r - 8.5,
        scale: 3.4 + (i % 5) * 1.15,
        layer: i % 3,
      });
    }
    return out;
  }, []);

  const shadowSeeds = useMemo(
    () => [
      { x: -3.5, z: -1.5, s: 5.8 },
      { x: 1.5, z: 0.2, s: 6.4 },
      { x: -0.5, z: 2.2, s: 5.0 },
    ],
    []
  );

  const starsGeom = useMemo(() => {
    const pos = new Float32Array(360 * 3);
    for (let i = 0; i < 360; i++) {
      const u = ((i * 0.6180339887) % 1) * Math.PI * 2;
      const v = Math.acos(0.22 + ((i * 0.381966) % 0.78));
      const rad = 86;
      pos[i * 3] = rad * Math.sin(v) * Math.cos(u);
      pos[i * 3 + 1] = rad * Math.cos(v);
      pos[i * 3 + 2] = rad * Math.sin(v) * Math.sin(u);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  const rainGeom = useMemo(() => {
    const cnt = Math.max(80, rainCount);
    const pos = new Float32Array(cnt * 3);
    for (let i = 0; i < cnt; i++) {
      pos[i * 3] = (((i * 73) % 1000) / 1000 - 0.5) * 22;
      pos[i * 3 + 1] = (((i * 197) % 1000) / 1000) * 12;
      pos[i * 3 + 2] = (((i * 313) % 1000) / 1000 - 0.5) * 18;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }, [rainCount]);

  useEffect(() => {
    return () => {
      cloudTex.dispose();
      sunGlowTex.dispose();
      shadowBlobTex.dispose();
      moonTex.map.dispose();
      moonTex.bumpMap.dispose();
      skyMat.dispose();
      starsGeom.dispose();
      rainGeom.dispose();
    };
  }, [cloudTex, sunGlowTex, shadowBlobTex, moonTex, skyMat, starsGeom, rainGeom]);

  const cloudFrac = Math.max(0, Math.min(1, cloudCoveragePct / 100));
  const sky = computeSkyColors(elevationDeg, cloudFrac, cloudDensity, darkUi);

  const heroAzOffset = useMemo(() => {
    const normAz = ((azimuthDeg % 360) + 360) % 360;
    const arcProgress = Math.max(0, Math.min(1, (normAz - 65) / 230));
    return -0.78 + arcProgress * 0.94;
  }, [azimuthDeg]);

  const visualElevDeg = elevationDeg <= -2 ? -10 : Math.max(20.5, Math.min(29.0, elevationDeg * 0.14 + 19.6));
  const elevRad = (visualElevDeg * Math.PI) / 180;

  const targetSunDir = useMemo(() => {
    const x = Math.cos(elevRad) * Math.sin(heroAzOffset);
    const y = Math.sin(elevRad);
    const z = -Math.cos(elevRad) * Math.cos(heroAzOffset);
    return new THREE.Vector3(x, y, z).normalize();
  }, [elevRad, heroAzOffset]);

  const targetLightPos = useMemo(() => {
    if (elevationDeg <= -2) {
      return new THREE.Vector3(7.5, 9.0, 9.5);
    }
    const safeY = Math.max(0.35, targetSunDir.y + 0.18);
    return new THREE.Vector3(targetSunDir.x * 1.1, safeY, -targetSunDir.z * 0.5 + 0.55)
      .normalize()
      .multiplyScalar(15);
  }, [targetSunDir, elevationDeg]);

  const irrFactor = Math.max(0.24, Math.min(1.2, irradianceWm2 > 1 ? irradianceWm2 / 800 : sky.dayT));
  const targetDirectInt =
    elevationDeg <= -2
      ? 0.95
      : Math.max(
          0.55,
          (2.35 * sky.dayT + 0.78 * sky.goldenT) *
            (1 - sky.overcast * 0.6) *
            (0.58 + 0.42 * irrFactor)
        );
  const targetAmbInt = sky.nightT > 0.45 ? 0.22 : 0.24 + sky.overcast * 0.16;
  const targetHemiInt = sky.nightT > 0.45 ? 0.36 : 0.48;
  const targetFogCol = sky.horizon.clone().lerp(new THREE.Color(darkUi ? '#0e1b30' : '#dcebf7'), 0.24);
  const envInt = (sky.nightT > 0.45 ? 0.26 : sky.isStorm ? 0.42 : 0.72 + sky.dayT * 0.28) * envScale;

  useEffect(() => {
    (scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = envInt;
  }, [envInt, scene]);

  const activeClouds = Math.round(cloudFrac * seeds.length);
  const cloudTint = useMemo(() => {
    const c = new THREE.Color(sky.isStorm ? '#475569' : '#f8fafc');
    c.lerp(new THREE.Color(sky.isStorm ? '#1e293b' : '#94a3b8'), Math.min(0.84, cloudDensity * 0.62));
    if (sky.goldenT > 0.12 && !sky.isStorm) c.lerp(new THREE.Color('#fed7aa'), sky.goldenT * 0.54);
    if (sky.nightT > 0.15) c.lerp(new THREE.Color('#334155'), sky.nightT * 0.78);
    return c;
  }, [cloudDensity, sky.goldenT, sky.isStorm, sky.nightT]);

  const lampOn = elevationDeg < 8;

  useFrame((_, delta) => {
    const lerpK = reducedMotion ? 1 : Math.min(1, delta * 2.8);
    curZenith.current.lerp(sky.zenith, lerpK);
    curHorizon.current.lerp(sky.horizon, lerpK);
    curGround.current.lerp(sky.ground, lerpK);
    curSunCol.current.lerp(sky.sunColor, lerpK);
    curSunDir.current.lerp(targetSunDir, lerpK).normalize();
    curLightPos.current.lerp(targetLightPos, lerpK);
    curFog.current.lerp(targetFogCol, lerpK);
    curMie.current = THREE.MathUtils.lerp(curMie.current, sky.mie, lerpK);
    curHaze.current = THREE.MathUtils.lerp(curHaze.current, sky.haze, lerpK);
    curDirectInt.current = THREE.MathUtils.lerp(curDirectInt.current, targetDirectInt, lerpK);
    curAmbInt.current = THREE.MathUtils.lerp(curAmbInt.current, targetAmbInt, lerpK);
    curHemiInt.current = THREE.MathUtils.lerp(curHemiInt.current, targetHemiInt, lerpK);

    if (sky.isStorm && !reducedMotion) {
      flashTimer.current -= delta;
      if (flashTimer.current <= 0) {
        flashLevel.current = 1.65;
        flashTimer.current = 6.5 + Math.random() * 9;
      }
      flashLevel.current = Math.max(0, flashLevel.current - delta * 6.5);
    } else {
      flashLevel.current = 0;
    }

    skyMat.uniforms.uZenith.value.copy(curZenith.current);
    skyMat.uniforms.uHorizon.value.copy(curHorizon.current);
    skyMat.uniforms.uGround.value.copy(curGround.current);
    skyMat.uniforms.uSunDir.value.copy(curSunDir.current);
    skyMat.uniforms.uSunColor.value.copy(curSunCol.current);
    skyMat.uniforms.uMieStrength.value = curMie.current;
    skyMat.uniforms.uHaze.value = curHaze.current;

    if (sunGroupRef.current) sunGroupRef.current.position.copy(curSunDir.current).multiplyScalar(82);
    if (moonGroupRef.current) {
      const targetMoonY = elevationDeg <= -2 ? 32.0 : -36.0;
      moonGroupRef.current.position.y = THREE.MathUtils.lerp(moonGroupRef.current.position.y, targetMoonY, lerpK);
      moonGroupRef.current.rotation.y += delta * (reducedMotion ? 0 : 0.015);
    }
    if (fogRef.current) fogRef.current.color.copy(curFog.current);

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
        if (sp.position.x > 24) sp.position.x = -24;
        if (sp.position.x < -24) sp.position.x = 24;
        if (sp.position.z > 16) sp.position.z = -22;
        if (sp.position.z < -22) sp.position.z = 16;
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
          arr[i + 1] = 11.5;
          arr[i] = (((i * 73) % 1000) / 1000 - 0.5) * 22;
        }
      }
      rainRef.current.geometry.attributes.position.needsUpdate = true;
    }

    if (sunLightRef.current) {
      sunLightRef.current.position.copy(curLightPos.current);
      sunLightRef.current.intensity =
        curDirectInt.current * (1 - overhead * 0.22 * cloudDensity) + flashLevel.current;
      sunLightRef.current.color.lerp(
        flashLevel.current > 0.2
          ? new THREE.Color('#e0f2fe')
          : sky.nightT > 0.45
          ? new THREE.Color('#bfdbfe')
          : sky.sunColor,
        lerpK
      );
    }
    if (ambientRef.current) ambientRef.current.intensity = curAmbInt.current + flashLevel.current * 0.3;
    if (hemiRef.current) hemiRef.current.intensity = curHemiInt.current;
    if (rimRef.current) rimRef.current.intensity = sky.nightT > 0.45 ? 0.72 : 0.34;
  });

  return (
    <group>
      <fog ref={fogRef} attach="fog" args={[targetFogCol.getStyle(), fogNear, fogFar]} />
      <mesh material={skyMat} scale={[94, 94, 94]}>
        <sphereGeometry args={[1, 32, 20]} />
      </mesh>

      {sky.nightT > 0.12 && (
        <points geometry={starsGeom}>
          <pointsMaterial
            color="#f1f5f9"
            size={0.56}
            transparent
            opacity={Math.min(0.92, sky.nightT)}
            depthTest
            depthWrite={false}
            fog={false}
          />
        </points>
      )}

      <group ref={sunGroupRef} visible={elevationDeg > -3}>
        <mesh>
          <sphereGeometry args={[2.35, 32, 32]} />
          <meshBasicMaterial color={sky.isStorm ? '#cbd5e1' : '#fff8e1'} fog={false} />
        </mesh>
        <sprite scale={[12.5, 12.5, 1]}>
          <spriteMaterial
            map={sunGlowTex}
            color={sky.sunColor}
            transparent
            opacity={Math.max(0.24, 0.88 - sky.overcast * 0.56)}
            depthWrite={false}
            fog={false}
            blending={THREE.AdditiveBlending}
          />
        </sprite>
        <sprite scale={[26.5, 26.5, 1]}>
          <spriteMaterial
            map={sunGlowTex}
            color={sky.goldenT > 0.25 ? '#fb923c' : '#fde68a'}
            transparent
            opacity={Math.max(0.08, 0.32 - sky.overcast * 0.22)}
            depthWrite={false}
            fog={false}
            blending={THREE.AdditiveBlending}
          />
        </sprite>
      </group>

      <group ref={moonGroupRef} position={[-32.0, elevationDeg <= -2 ? 32.0 : -36.0, -64.0]}>
        <mesh rotation={[0.1, -0.45, 0.12]}>
          <sphereGeometry args={[3.1, 36, 36]} />
          <meshStandardMaterial
            map={moonTex.map}
            bumpMap={moonTex.bumpMap}
            bumpScale={0.08}
            color="#e2e8f0"
            emissive="#94a3b8"
            emissiveMap={moonTex.map}
            emissiveIntensity={0.65}
            roughness={0.96}
            metalness={0.0}
            fog={false}
          />
        </mesh>
        <sprite scale={[12.5, 12.5, 1]}>
          <spriteMaterial
            map={sunGlowTex}
            color="#a5c4f7"
            transparent
            opacity={0.28}
            depthWrite={false}
            fog={false}
            blending={THREE.AdditiveBlending}
          />
        </sprite>
        <pointLight color="#cbd5e1" intensity={1.8} distance={28} decay={1.2} />
      </group>

      {seeds.map((s, idx) => (
        <sprite
          key={idx}
          ref={(el) => {
            cloudRefs.current[idx] = el;
          }}
          position={[s.x, s.y, s.z]}
          scale={[s.scale * 1.85, s.scale * 0.88, 1]}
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
            opacity={Math.min(0.42, cloudFrac * cloudDensity * 0.52)}
            depthWrite={false}
          />
        </mesh>
      ))}

      {sky.isStorm && (
        <points ref={rainRef} geometry={rainGeom}>
          <pointsMaterial color="#bae6fd" size={0.14} transparent opacity={0.74} depthWrite={false} />
        </points>
      )}

      {[
        [-6.35, 3.2],
        [-1.8, 3.25],
        [2.3, 3.25],
        [5.2, -2.5],
      ].map(([lx, lz], idx) => (
        <group key={`lamp-${idx}`} position={[lx, -0.32, lz]}>
          <mesh position={[0, 0.58, 0]} castShadow>
            <cylinderGeometry args={[0.04, 0.06, 1.16, 10]} />
            <meshStandardMaterial color="#334155" metalness={0.76} roughness={0.32} />
          </mesh>
          <mesh position={[0, 1.2, 0]}>
            <cylinderGeometry args={[0.085, 0.085, 0.15, 10]} />
            <meshStandardMaterial
              color={lampOn ? '#fef3c7' : '#64748b'}
              emissive={lampOn ? '#fbbf24' : '#000000'}
              emissiveIntensity={lampOn ? 1.15 : 0}
            />
          </mesh>
          {lampOn && (
            <pointLight position={[0, 1.38, 0]} color="#fed7aa" intensity={2.4} distance={10.5} decay={2} />
          )}
        </group>
      ))}

      <ambientLight ref={ambientRef} intensity={targetAmbInt} color={lampOn ? '#c7d2fe' : '#f8fafc'} />
      <hemisphereLight
        ref={hemiRef}
        args={[lampOn ? '#60a5fa' : sky.horizon.getStyle(), lampOn ? '#1e293b' : '#527345', targetHemiInt]}
      />
      <directionalLight
        ref={sunLightRef}
        position={targetLightPos}
        intensity={targetDirectInt}
        color={sky.nightT > 0.45 ? '#bfdbfe' : sky.sunColor.getStyle()}
        castShadow
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-near={1}
        shadow-camera-far={38}
        shadow-camera-left={-11}
        shadow-camera-right={11}
        shadow-camera-top={11}
        shadow-camera-bottom={-11}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
      />
      <directionalLight ref={rimRef} position={[-11, 7, -9]} intensity={lampOn ? 0.72 : 0.34} color="#7dd3fc" />
    </group>
  );
};
