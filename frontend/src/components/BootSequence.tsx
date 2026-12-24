import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { motionBus } from '../motion/MotionEngine';

interface Props {
  dark: boolean;
  reducedMotion: boolean;
  initProgress: number;
  apiReady: boolean;
  onComplete: () => void;
}

export const BootSequence: React.FC<Props> = ({
  dark,
  reducedMotion,
  initProgress,
  apiReady,
  onComplete,
}) => {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const ringOuterRef = useRef<SVGCircleElement | null>(null);
  const ringInnerRef = useRef<SVGCircleElement | null>(null);
  const coreRef = useRef<SVGCircleElement | null>(null);
  const pulseRef = useRef<SVGCircleElement | null>(null);
  const wordRef = useRef<HTMLDivElement | null>(null);
  const subRef = useRef<HTMLDivElement | null>(null);
  const sweepRef = useRef<HTMLDivElement | null>(null);

  const isRefresh = (() => {
    try {
      return sessionStorage.getItem('solarsymphony-booted') === '1';
    } catch {
      return false;
    }
  })();

  const [visible, setVisible] = useState(true);
  const exitingRef = useRef(false);

  useEffect(() => {
    if (reducedMotion) {
      try {
        sessionStorage.setItem('solarsymphony-booted', '1');
      } catch {
      }
      setVisible(false);
      onComplete();
      return;
    }

    const ctx = gsap.context(() => {
      if (isRefresh) {
        gsap.fromTo(
          overlayRef.current,
          { opacity: 1 },
          {
            opacity: 0,
            duration: 0.36,
            delay: 0.14,
            ease: 'power2.out',
            onComplete: () => {
              setVisible(false);
              motionBus.emitPulse('boot');
              onComplete();
            },
          }
        );
        return;
      }

      const tl = gsap.timeline();
      tl.fromTo(
        coreRef.current,
        { scale: 0, transformOrigin: '60px 60px', opacity: 0 },
        { scale: 1, opacity: 1, duration: 0.38, ease: 'back.out(1.7)' }
      )
        .fromTo(
          ringOuterRef.current,
          { drawSVG: '0%' },
          { drawSVG: '100%', duration: 0.56, ease: 'power3.out' },
          '-=0.2'
        )
        .fromTo(
          ringInnerRef.current,
          { drawSVG: '0%' },
          { drawSVG: '100%', duration: 0.44, ease: 'power2.out' },
          '-=0.38'
        )
        .fromTo(
          pulseRef.current,
          { attr: { r: 10 }, opacity: 0.9 },
          { attr: { r: 54 }, opacity: 0, duration: 0.65, ease: 'power2.out' },
          '-=0.28'
        )
        .fromTo(
          wordRef.current,
          { y: 12, opacity: 0, letterSpacing: '0.28em' },
          { y: 0, opacity: 1, letterSpacing: '0.04em', duration: 0.46, ease: 'power3.out' },
          '-=0.46'
        )
        .to(
          subRef.current,
          {
            duration: 0.5,
            scrambleText: {
              text: 'UNCERTAINTY-AWARE MICROGRID INTELLIGENCE',
              chars: '01ΔΨΩΣ·',
              speed: 0.6,
            },
          },
          '-=0.32'
        );
    }, overlayRef);

    return () => ctx.revert();
  }, [isRefresh, reducedMotion, onComplete]);

  useEffect(() => {
    if (isRefresh || reducedMotion || exitingRef.current || !visible) return;
    const minWait = apiReady ? 1050 : 1650;
    const timer = window.setTimeout(() => {
      if (exitingRef.current || !overlayRef.current) return;
      exitingRef.current = true;
      try {
        sessionStorage.setItem('solarsymphony-booted', '1');
      } catch {
      }
      const tl = gsap.timeline({
        onComplete: () => {
          setVisible(false);
          motionBus.emitPulse('boot');
          onComplete();
        },
      });
      tl.fromTo(
        sweepRef.current,
        { xPercent: -110, opacity: 0.95 },
        { xPercent: 110, duration: 0.45, ease: 'power3.inOut' }
      ).to(
        overlayRef.current,
        { opacity: 0, scale: 1.02, duration: 0.38, ease: 'power3.out' },
        '-=0.24'
      );
    }, minWait);

    return () => window.clearTimeout(timer);
  }, [apiReady, isRefresh, reducedMotion, visible, onComplete]);

  if (!visible) return null;

  if (isRefresh) {
    return (
      <div
        ref={overlayRef}
        className={`fixed inset-0 z-[9995] pointer-events-none flex items-start justify-center ${
          dark ? 'bg-[#040810]/70' : 'bg-[#e7eef6]/75'
        } backdrop-blur-sm`}
        aria-hidden="true"
      >
        <div className="w-full h-[2.5px] bg-gradient-to-r from-amber-500 via-cyan-400 to-emerald-400" />
      </div>
    );
  }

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
        className="absolute inset-0 opacity-40"
        style={{
          backgroundImage: dark
            ? 'radial-gradient(circle at 50% 48%, rgba(34,211,238,0.16), transparent 55%)'
            : 'radial-gradient(circle at 50% 48%, rgba(245,158,11,0.18), transparent 55%)',
        }}
      />

      <div
        ref={sweepRef}
        className="fixed inset-y-0 w-1/3 pointer-events-none opacity-0"
        style={{
          background:
            'linear-gradient(90deg, transparent, rgba(34,211,238,0.28), rgba(245,158,11,0.22), transparent)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center gap-4 px-6 text-center">
        <svg width="120" height="120" viewBox="0 0 120 120" className="overflow-visible">
          <defs>
            <linearGradient id="bootRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fbbf24" />
              <stop offset="100%" stopColor="#22d3ee" />
            </linearGradient>
          </defs>
          <circle ref={pulseRef} cx="60" cy="60" r="10" fill="none" stroke="#22d3ee" strokeWidth="1.5" opacity="0" />
          <circle
            ref={ringOuterRef}
            cx="60"
            cy="60"
            r="46"
            fill="none"
            stroke="url(#bootRingGrad)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle
            ref={ringInnerRef}
            cx="60"
            cy="60"
            r="30"
            fill="none"
            stroke="#f59e0b"
            strokeWidth="1.5"
            strokeDasharray="6 5"
          />
          <circle ref={coreRef} cx="60" cy="60" r="11" fill="#f59e0b" />
          <circle cx="60" cy="60" r="5" fill="#fef08a" />
        </svg>

        <div ref={wordRef} className="font-display text-3xl sm:text-4xl font-bold tracking-wide">
          SolarSymphony
        </div>
        <div
          ref={subRef}
          className={`text-[10px] sm:text-[11px] font-mono tracking-[0.22em] ${
            dark ? 'text-cyan-300/90' : 'text-sky-800/90'
          }`}
        >
          INITIALIZING TELEMETRY BUS
        </div>

        <div className="w-56 h-[2.5px] rounded-full bg-slate-500/25 overflow-hidden mt-2">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-500 via-cyan-400 to-emerald-400 transition-[width] duration-300 ease-out"
            style={{ width: `${Math.max(12, Math.min(100, Math.round(initProgress * 100)))}%` }}
          />
        </div>
        <div className="text-[10px] font-mono text-slate-500 tabular-nums">
          {apiReady ? 'Services synchronized' : `Connecting local API · ${Math.round(initProgress * 100)}%`}
        </div>
      </div>
    </div>
  );
};
