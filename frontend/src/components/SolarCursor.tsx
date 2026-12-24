import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';

interface Props {
  dark: boolean;
  reducedMotion: boolean;
}

export const SolarCursor: React.FC<Props> = ({ dark, reducedMotion }) => {
  const dotRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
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
    if (!enabled || !dotRef.current || !ringRef.current || !pulseRef.current) return;

    const xDot = gsap.quickTo(dotRef.current, 'x', { duration: 0.06, ease: 'power3.out' });
    const yDot = gsap.quickTo(dotRef.current, 'y', { duration: 0.06, ease: 'power3.out' });
    const xRing = gsap.quickTo(ringRef.current, 'x', { duration: 0.24, ease: 'power3.out' });
    const yRing = gsap.quickTo(ringRef.current, 'y', { duration: 0.24, ease: 'power3.out' });
    const xPulse = gsap.quickTo(pulseRef.current, 'x', { duration: 0.05 });
    const yPulse = gsap.quickTo(pulseRef.current, 'y', { duration: 0.05 });

    const onMove = (e: MouseEvent) => {
      setVisible(true);
      xDot(e.clientX);
      yDot(e.clientY);
      xRing(e.clientX);
      yRing(e.clientY);
      xPulse(e.clientX);
      yPulse(e.clientY);

      const target = e.target as HTMLElement | null;
      if (!target) {
        setMode('default');
        return;
      }
      if (target.closest('canvas')) {
        setMode('canvas');
      } else if (target.closest('input, textarea, select')) {
        setMode('input');
      } else if (target.closest('button, a, [role="button"], label')) {
        setMode('pointer');
      } else {
        setMode('default');
      }
    };

    const onLeave = () => setVisible(false);
    const onEnter = () => setVisible(true);
    const onDown = () => {
      if (!pulseRef.current) return;
      gsap.fromTo(
        pulseRef.current,
        { scale: 0.35, opacity: 0.78 },
        { scale: 2.35, opacity: 0, duration: 0.42, ease: 'power2.out' }
      );
      if (ringRef.current) {
        gsap.to(ringRef.current, { scale: 0.82, duration: 0.1, yoyo: true, repeat: 1 });
      }
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    document.addEventListener('mouseenter', onEnter);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
      document.removeEventListener('mouseenter', onEnter);
      window.removeEventListener('mousedown', onDown);
    };
  }, [enabled]);

  if (!enabled) return null;

  const ringSize = mode === 'pointer' ? 44 : mode === 'canvas' ? 50 : mode === 'input' ? 22 : 34;
  const ringBorder = dark
    ? mode === 'pointer'
      ? 'rgba(251, 191, 36, 0.92)'
      : mode === 'canvas'
      ? 'rgba(34, 211, 238, 0.85)'
      : 'rgba(34, 211, 238, 0.58)'
    : mode === 'pointer'
    ? 'rgba(180, 83, 9, 0.92)'
    : mode === 'canvas'
    ? 'rgba(2, 132, 199, 0.9)'
    : 'rgba(15, 23, 42, 0.65)';
  const ringBg = dark
    ? mode === 'pointer'
      ? 'rgba(251, 191, 36, 0.10)'
      : mode === 'canvas'
      ? 'rgba(34, 211, 238, 0.08)'
      : 'transparent'
    : mode === 'pointer'
    ? 'rgba(245, 158, 11, 0.12)'
    : mode === 'canvas'
    ? 'rgba(14, 165, 233, 0.08)'
    : 'transparent';

  return (
    <div
      className="fixed inset-0 pointer-events-none z-[9999]"
      style={{ opacity: visible ? 1 : 0, transition: 'opacity 0.18s ease' }}
      aria-hidden="true"
    >
      <div
        ref={pulseRef}
        className="fixed top-0 left-0 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-0"
        style={{
          width: 28,
          height: 28,
          border: `1.5px solid ${dark ? '#22d3ee' : '#d97706'}`,
        }}
      />

      <div
        ref={ringRef}
        className="fixed top-0 left-0 -translate-x-1/2 -translate-y-1/2 rounded-full flex items-center justify-center will-change-transform"
        style={{
          width: ringSize,
          height: ringSize,
          border: `1.5px ${mode === 'canvas' ? 'dashed' : 'solid'} ${ringBorder}`,
          backgroundColor: ringBg,
          boxShadow: dark
            ? '0 0 18px rgba(34, 211, 238, 0.22)'
            : '0 0 12px rgba(255, 255, 255, 0.65)',
          transition: 'width 0.2s ease, height 0.2s ease, border-color 0.2s ease, background-color 0.2s ease',
        }}
      >
        <span
          className="absolute -top-1 w-px h-1.5"
          style={{ backgroundColor: ringBorder, opacity: mode === 'pointer' || mode === 'canvas' ? 0.95 : 0.45 }}
        />
        <span
          className="absolute -bottom-1 w-px h-1.5"
          style={{ backgroundColor: ringBorder, opacity: mode === 'pointer' || mode === 'canvas' ? 0.95 : 0.45 }}
        />
        <span
          className="absolute -left-1 h-px w-1.5"
          style={{ backgroundColor: ringBorder, opacity: mode === 'pointer' || mode === 'canvas' ? 0.95 : 0.45 }}
        />
        <span
          className="absolute -right-1 h-px w-1.5"
          style={{ backgroundColor: ringBorder, opacity: mode === 'pointer' || mode === 'canvas' ? 0.95 : 0.45 }}
        />
        {mode === 'canvas' && (
          <span
            className="absolute -bottom-5 text-[8px] font-mono font-bold tracking-widest uppercase px-1 rounded"
            style={{
              backgroundColor: dark ? 'rgba(8,14,24,0.85)' : 'rgba(255,255,255,0.9)',
              color: dark ? '#22d3ee' : '#0369a1',
            }}
          >
            3D
          </span>
        )}
      </div>

      <div
        ref={dotRef}
        className="fixed top-0 left-0 -translate-x-1/2 -translate-y-1/2 rounded-full will-change-transform"
        style={{
          width: mode === 'input' ? 2 : 6,
          height: mode === 'input' ? 16 : 6,
          borderRadius: mode === 'input' ? 1 : 9999,
          backgroundColor: dark ? '#fbbf24' : '#d97706',
          boxShadow: dark
            ? '0 0 0 1.5px rgba(8, 14, 24, 0.85), 0 0 10px rgba(251, 191, 36, 0.7)'
            : '0 0 0 1.5px rgba(255, 255, 255, 0.95), 0 0 6px rgba(15, 23, 42, 0.3)',
          transition: 'width 0.14s ease, height 0.14s ease',
        }}
      />
    </div>
  );
};
