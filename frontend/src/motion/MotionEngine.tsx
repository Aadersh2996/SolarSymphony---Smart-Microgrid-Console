import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { DrawSVGPlugin } from 'gsap/DrawSVGPlugin';
import { ScrambleTextPlugin } from 'gsap/ScrambleTextPlugin';
import Lenis from 'lenis';
import type { NavPage } from '../services/types';

gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin, ScrambleTextPlugin);

export type QualityTier = 'ultra' | 'high' | 'balanced' | 'performance';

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
      enableLenis: true,
      enableCursorTrail: true,
      enableEnergyWave: true,
      enableParticles: true,
      dpr: [1, 2.0] as [number, number],
      particleCount: 120,
      rainCount: 480,
      grassCount: 2200,
      shadowMapSize: 2048,
    },
    high: {
      enableBloom: true,
      enableVignette: true,
      enableLenis: true,
      enableCursorTrail: true,
      enableEnergyWave: true,
      enableParticles: true,
      dpr: [1, 1.75] as [number, number],
      particleCount: 100,
      rainCount: 380,
      grassCount: 1500,
      shadowMapSize: 2048,
    },
    balanced: {
      enableBloom: false,
      enableVignette: false,
      enableLenis: true,
      enableCursorTrail: true,
      enableEnergyWave: true,
      enableParticles: true,
      dpr: [1, 1.5] as [number, number],
      particleCount: 65,
      rainCount: 240,
      grassCount: 900,
      shadowMapSize: 1024,
    },
    performance: {
      enableBloom: false,
      enableVignette: false,
      enableLenis: false,
      enableCursorTrail: false,
      enableEnergyWave: false,
      enableParticles: false,
      dpr: [1, 1.1] as [number, number],
      particleCount: 0,
      rainCount: 120,
      grassCount: 350,
      shadowMapSize: 1024,
    },
  },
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
  if (discreteHint) return 'ultra';
  if (cores >= 8 && mem >= 8) return 'high';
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
  tierCfg: (typeof MOTION_TOKENS.tierConfig)['high'];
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
      duration: 0.95,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 0.95,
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
