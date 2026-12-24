import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { ScrambleTextPlugin } from 'gsap/ScrambleTextPlugin';
import Lenis from 'lenis';
import type { NavPage } from '../services/types';

gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin, ScrambleTextPlugin);

export type QualityTier = 'ultra' | 'high' | 'balanced' | 'performance';

export interface MotionTierSpec {
  enableBloom: boolean;
  enableVignette: boolean;
  enableGrade: boolean;
  enableLenis: boolean;
  enableCursorTrail: boolean;
  enableEnergyWave: boolean;
  enableParticles: boolean;
  dpr: [number, number];
  particleCount: number;
  rainCount: number;
  grassCount: number;
  shadowMapSize: number;
  bloomIntensityDark: number;
  bloomIntensityLight: number;
  envScale: number;
  exposure: number;
}

export const MOTION_TOKENS = {
  duration: {
    instant: 0.14,
    fast: 0.24,
    base: 0.4,
    cinematic: 0.68,
    bootMax: 1.45,
  },
  ease: {
    out: 'power3.out',
    inOut: 'power2.inOut',
    cinematic: 'power4.out',
    framer: [0.22, 1, 0.36, 1] as const,
  },
  stagger: {
    tight: 0.032,
    base: 0.055,
    relaxed: 0.08,
  },
  parallax: {
    bgX: -18,
    bgY: -12,
  },
  tierConfig: {
    ultra: {
      enableBloom: true,
      enableVignette: true,
      enableGrade: true,
      enableLenis: true,
      enableCursorTrail: true,
      enableEnergyWave: true,
      enableParticles: true,
      dpr: [1.5, 1.75] as [number, number],
      particleCount: 120,
      rainCount: 440,
      grassCount: 2200,
      shadowMapSize: 2048,
      bloomIntensityDark: 0.4,
      bloomIntensityLight: 0.18,
      envScale: 1.12,
      exposure: 1.07,
    },
    high: {
      enableBloom: true,
      enableVignette: true,
      enableGrade: false,
      enableLenis: true,
      enableCursorTrail: true,
      enableEnergyWave: true,
      enableParticles: true,
      dpr: [1.25, 1.35] as [number, number],
      particleCount: 90,
      rainCount: 320,
      grassCount: 1400,
      shadowMapSize: 1536,
      bloomIntensityDark: 0.3,
      bloomIntensityLight: 0.14,
      envScale: 1.0,
      exposure: 1.04,
    },
    balanced: {
      enableBloom: false,
      enableVignette: false,
      enableGrade: false,
      enableLenis: true,
      enableCursorTrail: true,
      enableEnergyWave: true,
      enableParticles: true,
      dpr: [1.0, 1.0] as [number, number],
      particleCount: 50,
      rainCount: 200,
      grassCount: 850,
      shadowMapSize: 1024,
      bloomIntensityDark: 0,
      bloomIntensityLight: 0,
      envScale: 0.85,
      exposure: 1.02,
    },
    performance: {
      enableBloom: false,
      enableVignette: false,
      enableGrade: false,
      enableLenis: false,
      enableCursorTrail: false,
      enableEnergyWave: false,
      enableParticles: false,
      dpr: [0.65, 0.75] as [number, number],
      particleCount: 0,
      rainCount: 100,
      grassCount: 160,
      shadowMapSize: 512,
      bloomIntensityDark: 0,
      bloomIntensityLight: 0,
      envScale: 0.55,
      exposure: 0.94,
    },
  } satisfies Record<QualityTier, MotionTierSpec>,
};

export function detectQualityTier(): QualityTier {
  try {
    const saved = localStorage.getItem('solarsymphony-quality');
    if (saved === 'ultra' || saved === 'high' || saved === 'balanced' || saved === 'performance') return saved;
  } catch {
  }
  if (typeof window === 'undefined') return 'balanced';
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'performance';
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 4;
  let discreteHint = false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl');
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '').toLowerCase();
        discreteHint = /(rtx|gtx|radeon rx|arc a|apple m\d)/.test(renderer);
      }
    }
  } catch {
  }
  if (discreteHint || (cores >= 8 && mem >= 8)) return 'high';
  if (cores <= 2 || mem <= 2) return 'performance';
  return 'balanced';
}

type PulseListener = (tag: string) => void;
const pulseListeners = new Set<PulseListener>();

export const motionBus = {
  emitPulse(tag: string) {
    pulseListeners.forEach((fn) => fn(tag));
  },
  subscribePulse(fn: PulseListener) {
    pulseListeners.add(fn);
    return () => {
      pulseListeners.delete(fn);
    };
  },
};

class AnimationRegistry {
  private map = new Map<string, gsap.core.Animation>();

  register(key: string, anim: gsap.core.Animation) {
    const prev = this.map.get(key);
    if (prev && prev !== anim) prev.kill();
    this.map.set(key, anim);
  }

  kill(key: string) {
    const prev = this.map.get(key);
    if (prev) {
      prev.kill();
      this.map.delete(key);
    }
  }

  clearAll() {
    this.map.forEach((a) => a.kill());
    this.map.clear();
  }
}

export interface MotionContextValue {
  reducedMotion: boolean;
  setReducedMotion: (v: boolean | ((p: boolean) => boolean)) => void;
  qualityTier: QualityTier;
  setQualityTier: (t: QualityTier) => void;
  tierCfg: MotionTierSpec;
  bootDone: boolean;
  markBootDone: () => void;
  activeRoute: NavPage;
  setActiveRoute: (r: NavPage) => void;
  registry: AnimationRegistry;
  scrollVelocity: React.MutableRefObject<number>;
}

const MotionContext = createContext<MotionContextValue | null>(null);

export const MotionProvider: React.FC<{
  children: React.ReactNode;
  activeRoute: NavPage;
  setActiveRoute: (r: NavPage) => void;
}> = ({ children, activeRoute, setActiveRoute }) => {
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('solarsymphony-reduced-motion');
      if (saved !== null) return saved === 'true';
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  });
  const [qualityTier, setQualityTierState] = useState<QualityTier>(() => detectQualityTier());
  const [bootDone, setBootDone] = useState<boolean>(false);
  const registryRef = useRef<AnimationRegistry>(new AnimationRegistry());
  const scrollVelocity = useRef<number>(0);

  const effectiveTier: QualityTier = reducedMotion ? 'performance' : qualityTier;
  const tierCfg = MOTION_TOKENS.tierConfig[effectiveTier];

  const setQualityTier = useCallback((t: QualityTier) => {
    setQualityTierState(t);
    try {
      localStorage.setItem('solarsymphony-quality', t);
    } catch {
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('solarsymphony-reduced-motion', String(reducedMotion));
    } catch {
    }
  }, [reducedMotion]);

  useEffect(() => {
    if (!tierCfg.enableLenis || reducedMotion) {
      scrollVelocity.current = 0;
      return;
    }
    const lenis = new Lenis({
      duration: 0.72,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 1.05,
      prevent: (node) =>
        !!node.closest?.('[data-lenis-prevent], .drawer-scroll, select, textarea, input[type="range"]'),
    });

    const onScroll = (e: any) => {
      scrollVelocity.current = Number(e?.velocity || 0);
      ScrollTrigger.update();
    };
    lenis.on('scroll', onScroll);

    const tick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(tick);
      lenis.off('scroll', onScroll);
      lenis.destroy();
      scrollVelocity.current = 0;
    };
  }, [tierCfg.enableLenis, reducedMotion]);

  useEffect(() => {
    return () => {
      registryRef.current.clearAll();
    };
  }, []);

  const markBootDone = useCallback(() => setBootDone(true), []);

  const value = useMemo<MotionContextValue>(
    () => ({
      reducedMotion,
      setReducedMotion,
      qualityTier: effectiveTier,
      setQualityTier,
      tierCfg,
      bootDone,
      markBootDone,
      activeRoute,
      setActiveRoute,
      registry: registryRef.current,
      scrollVelocity,
    }),
    [reducedMotion, effectiveTier, setQualityTier, tierCfg, bootDone, markBootDone, activeRoute, setActiveRoute]
  );

  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>;
};

export function useMotion(): MotionContextValue {
  const ctx = useContext(MotionContext);
  if (!ctx) throw new Error('useMotion must be used inside MotionProvider');
  return ctx;
}
