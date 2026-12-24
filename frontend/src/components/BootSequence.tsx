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
  const ringOuterRef = useRef<SVGCircleElement | null>(null);
  const ringInnerRef = useRef<SVGCircleElement | null>(null);
  const orbitGroupRef = useRef<SVGGElement | null>(null);
  const coreRef = useRef<SVGCircleElement | null>(null);
  const pulseRef = useRef<SVGCircleElement | null>(null);
  const wordRef = useRef<HTMLDivElement | null>(null);
  const subRef = useRef<HTMLDivElement | null>(null);
  const sweepRef = useRef<HTMLDivElement | null>(null);

  const [visible, setVisible] = useState(true);
  const exitingRef = useRef(false);
  const introDoneRef = useRef(false);
  const apiReadyRef = useRef(apiReady);
  apiReadyRef.current = apiReady;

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
      { xPercent: -120, opacity: 0.95 },
      { xPercent: 140, duration: 0.52, ease: 'power3.inOut' }
    ).to(
      overlayRef.current,
      { opacity: 0, scale: 1.025, duration: 0.44, ease: 'power3.out' },
      '-=0.28'
    );
  }, [onComplete]);

  useEffect(() => {
    setVisible(true);
    exitingRef.current = false;
    introDoneRef.current = false;
  }, [replayKey]);

  useEffect(() => {
    if (!visible) return;
    if (reducedMotion) {
      setVisible(false);
      onComplete();
      return;
    }

    const ctx = gsap.context(() => {
      if (orbitGroupRef.current) {
        gsap.to(orbitGroupRef.current, {
          rotation: 360,
          duration: 10,
          repeat: -1,
          ease: 'none',
          transformOrigin: '60px 60px',
        });
      }

      const tl = gsap.timeline({
        onComplete: () => {
          introDoneRef.current = true;
        },
      });
      tl.fromTo(
        coreRef.current,
        { scale: 0, transformOrigin: '60px 60px', opacity: 0 },
        { scale: 1, opacity: 1, duration: 0.42, ease: 'back.out(1.8)' }
      )
        .fromTo(
          ringOuterRef.current,
          { drawSVG: '0%' },
          { drawSVG: '100%', duration: 0.62, ease: 'power3.out' },
          '-=0.22'
        )
        .fromTo(
          ringInnerRef.current,
          { drawSVG: '0%' },
          { drawSVG: '100%', duration: 0.48, ease: 'power2.out' },
          '-=0.42'
        )
        .fromTo(
          pulseRef.current,
          { attr: { r: 12 }, opacity: 0.95 },
          { attr: { r: 58 }, opacity: 0, duration: 0.72, ease: 'power2.out' },
          '-=0.32'
        )
        .fromTo(
          wordRef.current,
          { y: 14, opacity: 0, letterSpacing: '0.26em' },
          { y: 0, opacity: 1, letterSpacing: '0.04em', duration: 0.52, ease: 'power3.out' },
          '-=0.52'
        )
        .to(
          subRef.current,
          {
            duration: 0.62,
            scrambleText: {
              text: 'UNCERTAINTY-AWARE MICROGRID INTELLIGENCE',
              chars: '01ΔΨΩΣ·',
              speed: 0.65,
            },
          },
          '-=0.35'
        );
    }, overlayRef);

    const exitTimer = window.setTimeout(() => {
      triggerExit();
    }, 2050);

    return () => {
      window.clearTimeout(exitTimer);
      ctx.revert();
    };
  }, [replayKey, reducedMotion, visible, onComplete, triggerExit]);

  if (!visible) return null;

  return (
    <div
      ref={overlayRef}
      className={`fixed inset-0 z-[9995] flex flex-col items-center justify-center overflow-hidden ${
        dark ? 'bg-[#040810] text-slate-100' : 'bg-[#eef4fa] text-slate-900'
      }`}
      role="status"
      aria-label="Initializing SolarSymphony"
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: dark
            ? 'radial-gradient(circle at 50% 46%, rgba(34,211,238,0.20), rgba(245,158,11,0.06) 36%, transparent 66%)'
            : 'radial-gradient(circle at 50% 46%, rgba(245,158,11,0.24), rgba(2,132,199,0.08) 36%, transparent 66%)',
        }}
      />

      <div
        className="absolute inset-0 pointer-events-none opacity-40"
        style={{
          backgroundImage: dark
            ? 'linear-gradient(to right, rgba(56,189,248,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.05) 1px, transparent 1px)'
            : 'linear-gradient(to right, rgba(15,23,42,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.04) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      <div
        ref={sweepRef}
        className="fixed inset-y-0 left-0 w-1/2 pointer-events-none opacity-0"
        style={{
          background: dark
            ? 'linear-gradient(90deg, transparent, rgba(34,211,238,0.34), rgba(245,158,11,0.26), transparent)'
            : 'linear-gradient(90deg, transparent, rgba(245,158,11,0.28), rgba(2,132,199,0.24), transparent)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center gap-4 px-6 text-center">
        <svg width="136" height="136" viewBox="0 0 120 120" className="overflow-visible">
          <defs>
            <linearGradient id="bootRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fbbf24" />
              <stop offset="100%" stopColor="#22d3ee" />
            </linearGradient>
          </defs>
          <circle ref={pulseRef} cx="60" cy="60" r="12" fill="none" stroke="#22d3ee" strokeWidth="1.6" opacity="0" />
          <circle
            ref={ringOuterRef}
            cx="60"
            cy="60"
            r="48"
            fill="none"
            stroke="url(#bootRingGrad)"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <g ref={orbitGroupRef}>
            <circle
              ref={ringInnerRef}
              cx="60"
              cy="60"
              r="32"
              fill="none"
              stroke="#f59e0b"
              strokeWidth="1.5"
              strokeDasharray="6 5"
            />
            <circle cx="60" cy="12" r="3.4" fill="#22d3ee" />
            <circle cx="92" cy="60" r="2.8" fill="#fbbf24" />
            <circle cx="60" cy="108" r="2.5" fill="#10b981" />
          </g>
          <circle ref={coreRef} cx="60" cy="60" r="12" fill="#f59e0b" />
          <circle cx="60" cy="60" r="5.5" fill="#fef08a" />
        </svg>

        <div ref={wordRef} className="font-display text-3xl sm:text-5xl font-bold tracking-wide">
          SolarSymphony
        </div>
        <div
          ref={subRef}
          className={`text-[10px] sm:text-xs font-mono tracking-[0.22em] min-h-[16px] ${
            dark ? 'text-cyan-300/90' : 'text-sky-800/90'
          }`}
        >
          INITIALIZING TELEMETRY BUS
        </div>

        <div className="w-64 h-[3px] rounded-full bg-slate-500/25 overflow-hidden mt-2">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-500 via-cyan-400 to-emerald-400 transition-[width] duration-300 ease-out"
            style={{ width: `${Math.max(15, Math.min(100, Math.round(initProgress * 100)))}%` }}
          />
        </div>
        <div className="text-[10px] font-mono text-slate-500 tabular-nums">
          {apiReady ? 'Services synchronized · Launching Digital Twin' : `Connecting local API · ${Math.round(initProgress * 100)}%`}
        </div>
      </div>

      <button
        type="button"
        onClick={triggerExit}
        className={`fixed bottom-6 right-6 z-20 px-3 py-1.5 rounded-full text-[10px] font-mono uppercase tracking-wider border transition ${
          dark
            ? 'bg-slate-900/80 border-slate-700 text-slate-300 hover:border-cyan-400 hover:text-cyan-300'
            : 'bg-white/90 border-slate-300 text-slate-700 hover:border-sky-500 hover:text-sky-700'
        }`}
      >
        Skip Intro
      </button>
    </div>
  );
};
