import * as THREE from 'three';

export function createConduitEnergyMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uSpeed: { value: 1.0 },
      uDirection: { value: 1.0 },
      uActive: { value: 0.0 },
      uIntensity: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uSpeed;
      uniform float uDirection;
      uniform float uActive;
      uniform float uIntensity;
      varying vec2 vUv;

      void main() {
        float flow = fract(vUv.x * 4.5 - uTime * uSpeed * uDirection);
        float head = pow(max(0.0, 1.0 - abs(flow - 0.5) * 3.1), 2.6);
        float carrier = 0.22 + 0.14 * sin((vUv.x * 22.0 - uTime * uSpeed * 3.0 * uDirection));
        float alpha = mix(0.06, clamp((carrier + head * 0.92) * 0.78, 0.0, 0.92), uActive);
        vec3 col = uColor * (0.65 + head * 1.65) * uIntensity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export function createBatteryAuraMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#10b981') },
      uDirection: { value: 0.0 },
      uStrength: { value: 0.5 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uDirection;
      uniform float uStrength;
      varying vec2 vUv;

      void main() {
        float wave = 0.5 + 0.5 * sin(vUv.y * 14.0 - uTime * 3.8 * uDirection);
        float edge = sin(vUv.y * 3.14159);
        float glow = mix(0.35, 0.45 + 0.55 * wave, abs(uDirection)) * edge * uStrength;
        gl_FragColor = vec4(uColor * (1.2 + wave * 0.7), glow);
      }
    `,
  });
}

export function createSolarShimmerMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPvNorm: { value: 0.0 },
      uColor: { value: new THREE.Color('#fbbf24') },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uPvNorm;
      uniform vec3 uColor;
      varying vec2 vUv;

      void main() {
        float diag = fract(vUv.x * 1.4 + vUv.y * 0.8 - uTime * (0.28 + uPvNorm * 0.42));
        float glint = smoothstep(0.42, 0.5, diag) * (1.0 - smoothstep(0.5, 0.58, diag));
        float micro = 0.04 * uPvNorm;
        float alpha = clamp((glint * 0.28 + micro) * uPvNorm, 0.0, 0.34);
        gl_FragColor = vec4(uColor * 1.5, alpha);
      }
    `,
  });
}

export function createAtmosphericParticleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#d9f99d') },
      uSize: { value: 4.5 },
      uOpacity: { value: 0.5 },
    },
    vertexShader: `
      attribute float aPhase;
      uniform float uTime;
      uniform float uSize;
      varying float vTwinkle;
      void main() {
        vec3 p = position;
        p.y += sin(uTime * 0.75 + aPhase) * 0.22;
        p.x += cos(uTime * 0.42 + aPhase * 1.3) * 0.14;
        vTwinkle = 0.45 + 0.55 * sin(uTime * 2.2 + aPhase * 2.1);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = uSize * (16.0 / max(2.0, -mv.z));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vTwinkle;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        float a = smoothstep(0.5, 0.04, d) * vTwinkle * uOpacity;
        gl_FragColor = vec4(uColor * 1.35, a);
      }
    `,
  });
}
