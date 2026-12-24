import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';

interface Props {
  dark: boolean;
  reducedMotion: boolean;
}

export const SolarCursor: React.FC<Props> = ({ dark, reducedMotion }) => {
  const headRef = useRef<HTMLDivElement | null>(null);
  const auraRef = useRef<HTMLDivElement | null>(null);
  const raysRef = useRef<SVGGElement | null>(null);
  const pulseRef = useRef<HTMLDivElement | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [mode, setMode] = useState<'default' | 'pointer' | 'input' | 'canvas'>('default');
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    if (!finePointer || reducedMotion) {
      setEnabled(false);
      document.body.classList.remove('has-solar-cursor');
      return;
    }
    setEnabled(true);
    document.body.classList.add('has-solar-cursor');
    return () => {
      document.body.classList.remove('has-solar-cursor');
    };
  }, [reducedMotion]);

  useEffect(() => {
    if (!enabled || !headRef.current || !auraRef.current || !pulseRef.current) return;

    const xHead = gsap.quickTo(headRef.current, 'x', { duration: 0.05, ease: 'power3.out' });
    const yHead = gsap.quickTo(headRef.current, 'y', { duration: 0.05, ease: 'power3.out' });
    const xAura = gsap.quickTo(auraRef.current, 'x', { duration: 0.26, ease: 'power3.out' });
    const yAura = gsap.quickTo(auraRef.current, 'y', { duration: 0.26, ease: 'power3.out' });
    const xPulse = gsap.quickTo(pulseRef.current, 'x', { duration: 0.05 });
    const yPulse = gsap.quickTo(pulseRef.current, 'y', { duration: 0.05 });

    const spinTween = raysRef.current
      ? gsap.to(raysRef.current, {
          rotation: 360,
          duration: 14,
          repeat: -1,
          ease: 'none',
          transformOrigin: '24px 24px',
        })
      : null;

    const onMove = (e: MouseEvent) => {
      setVisible(true);
      xHead(e.clientX);
      yHead(e.clientY);
      xAura(e.clientX);
      yAura(e.clientY);
      xPulse(e.clientX);
      yPulse(e.clientY);

      const target = e.target as HTMLElement | null;
      if (!target) {
        setMode('default');
        return;
      }
      if (target.closest('canvas')) {
        setMode('canvas');
        spinTween?.timeScale(2.6);
      } else if (target.closest('input, textarea, select')) {
        setMode('input');
        spinTween?.timeScale(0.4);
      } else if (target.closest('button, a, [role="button"], label')) {
        setMode('pointer');
        spinTween?.timeScale(3.2);
      } else {
        setMode('default');
        spinTween?.timeScale(1.0);
      }
    };

    const onLeave = () => setVisible(false);
    const onEnter = () => setVisible(true);
    const onDown = () => {
      if (pulseRef.current) {
        gsap.fromTo(
          pulseRef.current,
          { scale: 0.3, opacity: 0.92, rotation: 0 },
          { scale: 2.25, opacity: 0, rotation: 35, duration: 0.48, ease: 'power2.out' }
        );
      }
      if (headRef.current) {
        gsap.to(headRef.current, { scale: 0.84, duration: 0.09, yoyo: true, repeat: 1 });
      }
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    document.addEventListener('mouseenter', onEnter);
    window.addEventListener('mousedown', onDown);
    return () => {
      spinTween?.kill();
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
      document.removeEventListener('mouseenter', onEnter);
      window.removeEventListener('mousedown', onDown);
    };
  }, [enabled]);

  if (!enabled) return null;

  const primaryRay = dark ? '#fbbf24' : '#d97706';
  const secondaryAcc = dark ? '#22d3ee' : '#0284c7';
  const boltFill = dark ? '#fef08a' : '#fbbf24';
  const boltStroke = dark ? '#0f172a' : '#1e293b';
  const auraSize = mode === 'pointer' ? 54 : mode === 'canvas' ? 60 : mode === 'input' ? 28 : 48;

  return (
    <div
      className="fixed inset-0 pointer-events-none z-[9999]"
      style={{ opacity: visible ? 1 : 0, transition: 'opacity 0.16s ease' }}
      aria-hidden="true"
    >
      <div
        ref={pulseRef}
        className="fixed top-0 left-0 -translate-x-1/2 -translate-y-1/2 opacity-0 will-change-transform"
        style={{ width: 42, height: 42 }}
      >
        <svg viewBox="0 0 48 48" className="w-full h-full">
          <circle
            cx="24"
            cy="24"
            r="14"
            fill="none"
            stroke={primaryRay}
            strokeWidth="2"
            strokeDasharray="6 4"
          />
          {[0, 60, 120, 180, 240, 300].map((ang) => (
            <line
              key={ang}
              x1="24"
              y1="2"
              x2="24"
              y2="8"
              stroke={secondaryAcc}
              strokeWidth="2.2"
              strokeLinecap="round"
              transform={`rotate(${ang} 24 24)`}
            />
          ))}
        </svg>
      </div>

      <div
        ref={auraRef}
        className="fixed top-0 left-0 -translate-x-1/2 -translate-y-1/2 will-change-transform flex items-center justify-center"
        style={{
          width: auraSize,
          height: auraSize,
          transition: 'width 0.22s ease, height 0.22s ease',
        }}
      >
        <svg
          viewBox="0 0 48 48"
          className="w-full h-full"
          style={{
            filter: dark
              ? 'drop-shadow(0 0 7px rgba(34,211,238,0.45))'
              : 'drop-shadow(0 0 3px rgba(255,255,255,0.95))',
          }}
        >
          <g ref={raysRef} opacity={mode === 'input' ? 0.35 : 0.95}>
            <circle
              cx="24"
              cy="24"
              r={mode === 'canvas' ? 19 : 16}
              fill="none"
              stroke={mode === 'pointer' ? primaryRay : secondaryAcc}
              strokeWidth={mode === 'canvas' ? '1.6' : '1.2'}
              strokeDasharray={mode === 'canvas' ? '4 3' : '9 5'}
              opacity={mode === 'pointer' ? 0.92 : 0.72}
            />
            {[0, 45, 90, 135, 180, 225, 270, 315].map((ang, idx) => (
              <path
                key={ang}
                d={idx % 2 === 0 ? 'M24 3 L26 8.5 L22 8.5 Z' : 'M24 5.5 L25.4 9 L22.6 9 Z'}
                fill={idx % 2 === 0 ? primaryRay : secondaryAcc}
                transform={`rotate(${ang} 24 24)`}
              />
            ))}
          </g>
        </svg>
        {mode === 'canvas' && (
          <span
            className="absolute -bottom-3 text-[8px] font-mono font-bold tracking-widest uppercase px-1 rounded shadow"
            style={{
              backgroundColor: dark ? 'rgba(8,14,24,0.88)' : 'rgba(255,255,255,0.94)',
              color: secondaryAcc,
              border: `1px solid ${secondaryAcc}`,
            }}
          >
            3D
          </span>
        )}
      </div>

      <div
        ref={headRef}
        className="fixed top-0 left-0 will-change-transform"
        style={{
          marginLeft: mode === 'input' ? -2 : -3,
          marginTop: mode === 'input' ? -9 : -2,
        }}
      >
        {mode === 'input' ? (
          <div
            style={{
              width: 3,
              height: 18,
              borderRadius: 2,
              background: `linear-gradient(180deg, ${primaryRay}, ${secondaryAcc})`,
              boxShadow: dark ? '0 0 8px rgba(34,211,238,0.7)' : '0 0 4px rgba(255,255,255,0.95)',
            }}
          />
        ) : (
          <svg
            width="28"
            height="28"
            viewBox="0 0 28 28"
            style={{
              filter: dark
                ? 'drop-shadow(0 0 6px rgba(251,191,36,0.65))'
                : 'drop-shadow(0 1px 2px rgba(15,23,42,0.45))',
            }}
          >
            <path
              d="M3 2 L14.8 11.4 L10.2 13.0 L13.8 20.4 L10.8 21.8 L7.2 14.3 L3.6 17.6 Z"
              fill={dark ? '#0f172a' : '#0f172a'}
              stroke={dark ? '#38bdf8' : '#ffffff'}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <path
              d="M17.2 11.2 L12.8 18.2 H16.3 L14.8 24.4 L21.4 16.0 H17.5 Z"
              fill={boltFill}
              stroke={boltStroke}
              strokeWidth="0.95"
              strokeLinejoin="round"
            />
            <circle cx="3.2" cy="2.6" r="2.1" fill={primaryRay} stroke="#ffffff" strokeWidth="0.7" />
          </svg>
        )}
      </div>
    </div>
  );
};
