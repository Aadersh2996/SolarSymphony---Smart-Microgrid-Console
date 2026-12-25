import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { motionBus } from '../motion/MotionEngine';

interface Props {
  dark: boolean;
  reducedMotion: boolean;
  initProgress: number;
  apiReady: boolean;
  replayKey?: number;
  onComplete: () => void;
}

export const BootSequence: React.FC<Props> = ({
  dark,
  reducedMotion,
  initProgress,
  apiReady,
  replayKey = 0,
  onComplete,
}) => {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const bgRef = useRef<HTMLDivElement | null>(null);
  const logoRef = useRef<HTMLDivElement | null>(null);
  const orbitRef = useRef<HTMLDivElement | null>(null);
  const pulseRef = useRef<HTMLDivElement | null>(null);
  const wordRef = useRef<HTMLDivElement | null>(null);
  const subRef = useRef<HTMLDivElement | null>(null);
  const sweepRef = useRef<HTMLDivElement | null>(null);

  const [visible, setVisible] = useState(true);
  const exitingRef = useRef(false);

  const triggerExit = useCallback(() => {
    if (exitingRef.current || !overlayRef.current) {
      setVisible(false);
      onComplete();
      return;
    }
    exitingRef.current = true;
    const tl = gsap.timeline({
      onComplete: () => {
        setVisible(false);
        motionBus.emitPulse('boot');
        onComplete();
      },
    });
    tl.fromTo(
      sweepRef.current,
      { xPercent: -120, opacity: 0.9 },
      { xPercent: 140, duration: 0.44, ease: 'power3.inOut' }
    ).to(
      overlayRef.current,
      { opacity: 0, scale: 1.018, duration: 0.36, ease: 'power2.out' },
      '-=0.22'
    );
  }, [onComplete]);

  useEffect(() => {
    setVisible(true);
    exitingRef.current = false;
  }, [replayKey]);

  useEffect(() => {
    if (!visible) return;
    if (reducedMotion) {
      setVisible(false);
      onComplete();
      return;
    }

    const ctx = gsap.context(() => {
      if (bgRef.current) {
        gsap.fromTo(
          bgRef.current,
          { scale: 1.12, opacity: 0.78 },
          { scale: 1.18, opacity: 1, duration: 2.0, ease: 'power1.out', force3D: true }
        );
      }
      gsap.to(orbitRef.current, {
        rotation: 360,
        duration: 8,
        repeat: -1,
        ease: 'none',
        force3D: true,
      });

      const tl = gsap.timeline({ defaults: { force3D: true } });
      tl.fromTo(
        logoRef.current,
        { scale: 0.4, opacity: 0 },
        { scale: 1, opacity: 1, duration: 0.48, ease: 'back.out(1.6)' }
      )
        .fromTo(
          pulseRef.current,
          { scale: 0.3, opacity: 0.85 },
          { scale: 2.15, opacity: 0, duration: 0.72, ease: 'power2.out' },
          '-=0.3'
        )
        .fromTo(
          wordRef.current,
          { y: 14, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.44, ease: 'power3.out' },
          '-=0.48'
        )
        .fromTo(
          subRef.current,
          { y: 8, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.36, ease: 'power2.out' },
          '-=0.26'
        );
    }, overlayRef);

    const exitTimer = window.setTimeout(triggerExit, 1480);

    return () => {
      window.clearTimeout(exitTimer);
      ctx.revert();
    };
  }, [replayKey, reducedMotion, visible, onComplete, triggerExit]);

  if (!visible) return null;

  return (
    <div
      ref={overlayRef}
      className={`fixed inset-0 z-[9995] flex flex-col items-center justify-center overflow-hidden will-change-[transform,opacity] ${
        dark ? 'bg-[#040810] text-slate-100' : 'bg-[#eef4fa] text-slate-900'
      }`}
      role="status"
      aria-label="Initializing SolarSymphony"
    >
      <div
        ref={bgRef}
        className="absolute inset-0 bg-cover bg-center pointer-events-none will-change-[transform,opacity]"
        style={{
          backgroundImage: dark ? "url('/bg-dark.jpg')" : "url('/bg-light.jpg')",
          filter: dark
            ? 'blur(5px) brightness(0.72) saturate(1.24)'
            : 'blur(5px) brightness(1.02) saturate(1.06)',
        }}
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: dark
            ? 'radial-gradient(circle at 50% 48%, rgba(4,9,20,0.78) 0%, rgba(4,9,20,0.46) 32%, rgba(6,16,34,0.22) 66%, rgba(4,9,20,0.58) 100%)'
            : 'radial-gradient(circle at 50% 48%, rgba(244,248,253,0.78) 0%, rgba(235,244,252,0.48) 32%, rgba(220,236,250,0.24) 68%, rgba(232,241,250,0.58) 100%)',
        }}
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.18]"
        style={{
          backgroundImage: dark
            ? 'linear-gradient(rgba(34,211,238,0.22) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,0.22) 1px, transparent 1px)'
            : 'linear-gradient(rgba(2,132,199,0.18) 1px, transparent 1px), linear-gradient(90deg, rgba(2,132,199,0.18) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
          maskImage: 'radial-gradient(circle at 50% 50%, black 0%, transparent 68%)',
          WebkitMaskImage: 'radial-gradient(circle at 50% 50%, black 0%, transparent 68%)',
        }}
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: dark
            ? 'radial-gradient(circle at 50% 46%, rgba(34,211,238,0.20), rgba(245,158,11,0.08) 34%, transparent 64%)'
            : 'radial-gradient(circle at 50% 46%, rgba(245,158,11,0.22), rgba(2,132,199,0.10) 34%, transparent 64%)',
        }}
        aria-hidden="true"
      />

      <div
        ref={sweepRef}
        className="fixed inset-y-0 left-0 w-1/2 pointer-events-none opacity-0 will-change-transform"
        style={{
          background: dark
            ? 'linear-gradient(90deg, transparent, rgba(34,211,238,0.3), rgba(245,158,11,0.22), transparent)'
            : 'linear-gradient(90deg, transparent, rgba(245,158,11,0.25), rgba(2,132,199,0.22), transparent)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center gap-4 px-6 text-center">
        <div className="relative w-32 h-32 flex items-center justify-center">
          <div
            ref={pulseRef}
            className="absolute inset-4 rounded-full border-2 border-cyan-400/80 will-change-transform opacity-0"
          />
          <div ref={orbitRef} className="absolute inset-0 will-change-transform">
            <svg viewBox="0 0 120 120" className="w-full h-full">
              <defs>
                <linearGradient id="bootRingG" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fbbf24" />
                  <stop offset="100%" stopColor="#22d3ee" />
                </linearGradient>
              </defs>
              <circle cx="60" cy="60" r="49" fill="none" stroke="url(#bootRingG)" strokeWidth="2.2" strokeDasharray="190 45" strokeLinecap="round" />
              <circle cx="60" cy="60" r="33" fill="none" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="9 8" />
              <circle cx="60" cy="11" r="3.6" fill="#22d3ee" />
              <circle cx="93" cy="60" r="2.8" fill="#fbbf24" />
              <circle cx="60" cy="109" r="2.6" fill="#10b981" />
            </svg>
          </div>
          <div ref={logoRef} className="relative z-10 w-8 h-8 rounded-full bg-amber-500 shadow-lg flex items-center justify-center will-change-transform">
            <div className="w-3.5 h-3.5 rounded-full bg-amber-200" />
          </div>
        </div>

        <div ref={wordRef} className="font-display text-3xl sm:text-5xl font-bold tracking-tight will-change-transform">
          SolarSymphony
        </div>
        <div
          ref={subRef}
          className={`text-[10px] sm:text-xs font-mono tracking-[0.2em] uppercase will-change-transform ${
            dark ? 'text-cyan-300/90' : 'text-sky-800/90'
          }`}
        >
          Uncertainty-Aware Microgrid Intelligence
        </div>

        <div className="w-60 h-[3px] rounded-full bg-slate-500/25 overflow-hidden mt-2">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-500 via-cyan-400 to-emerald-400 transition-[width] duration-300 ease-out"
            style={{ width: `${Math.max(18, Math.min(100, Math.round(initProgress * 100)))}%` }}
          />
        </div>
        <div className="text-[10px] font-mono text-slate-500 tabular-nums">
          {apiReady ? 'Services synchronized' : `Connecting local API · ${Math.round(initProgress * 100)}%`}
        </div>
      </div>

      <button
        type="button"
        onClick={triggerExit}
        className={`fixed bottom-6 right-6 z-20 px-3 py-1.5 rounded-full text-[10px] font-mono uppercase tracking-wider border transition ${
          dark
            ? 'bg-slate-900 border-slate-700 text-slate-300 hover:border-cyan-400 hover:text-cyan-300'
            : 'bg-white border-slate-300 text-slate-700 hover:border-sky-500 hover:text-sky-700'
        }`}
      >
        Skip Intro
      </button>
    </div>
  );
};
