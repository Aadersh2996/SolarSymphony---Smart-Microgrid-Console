import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { cursorBus, type CursorContextMode } from '../services/cursorBus';
import { motionBus } from '../motion/MotionEngine';

interface Props {
  dark: boolean;
  reducedMotion: boolean;
  enableTrail?: boolean;
}

const INSPECT_META: Record<string, { label: string; colorLight: string; colorDark: string }> = {
  'inspect-pv': { label: 'SOLAR', colorLight: '#d97706', colorDark: '#fbbf24' },
  'inspect-battery': { label: 'BESS', colorLight: '#059669', colorDark: '#34d399' },
  'inspect-load': { label: 'LOAD', colorLight: '#0284c7', colorDark: '#38bdf8' },
  'inspect-grid': { label: 'GRID', colorLight: '#0e7490', colorDark: '#22d3ee' },
  'inspect-bus': { label: 'BUS', colorLight: '#4f46e5', colorDark: '#818cf8' },
  drag: { label: 'ORBIT', colorLight: '#0284c7', colorDark: '#22d3ee' },
  orbit: { label: 'ORBIT', colorLight: '#0284c7', colorDark: '#22d3ee' },
  loading: { label: 'SYNC', colorLight: '#d97706', colorDark: '#fbbf24' },
};

export const SolarCursor: React.FC<Props> = ({ dark, reducedMotion, enableTrail = true }) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const headRef = useRef<HTMLDivElement | null>(null);
  const auraRef = useRef<HTMLDivElement | null>(null);
  const trailRefs = useRef<(HTMLDivElement | null)[]>([]);
  const outerArcRef = useRef<SVGGElement | null>(null);
  const innerArcRef = useRef<SVGGElement | null>(null);
  const pulseRef = useRef<HTMLDivElement | null>(null);
  const badgeRef = useRef<HTMLSpanElement | null>(null);
  const beamRef = useRef<HTMLDivElement | null>(null);
  const nibRef = useRef<SVGSVGElement | null>(null);
  const disabledMarkRef = useRef<SVGSVGElement | null>(null);
  const orbitMarkRef = useRef<SVGSVGElement | null>(null);
  const arcPrimaryRef = useRef<SVGPathElement | null>(null);
  const arcSecondaryRef = useRef<SVGPathElement | null>(null);
  const coreGemRef = useRef<SVGPolygonElement | null>(null);

  const [enabled, setEnabled] = useState(false);
  const modeRef = useRef<CursorContextMode>('default');
  const darkRef = useRef(dark);
  const spinOuterRef = useRef<gsap.core.Tween | null>(null);
  const spinInnerRef = useRef<gsap.core.Tween | null>(null);
  const lastDomTargetRef = useRef<HTMLElement | null>(null);

  darkRef.current = dark;

  useEffect(() => {
    const canHover = window.matchMedia('(pointer: fine) and (hover: hover)').matches;
    if (!canHover || reducedMotion) {
      setEnabled(false);
      document.body.classList.remove('has-solar-cursor');
      return;
    }
    setEnabled(true);
    return () => {
      document.body.classList.remove('has-solar-cursor');
    };
  }, [reducedMotion]);

  const applyVisualMode = (m: CursorContextMode) => {
    modeRef.current = m;
    const isDark = darkRef.current;
    const solarCol = isDark ? '#fbbf24' : '#d97706';
    const gridCol = isDark ? '#22d3ee' : '#0284c7';
    const mutedCol = isDark ? '#64748b' : '#475569';

    const meta = INSPECT_META[m];
    const primary = meta ? (isDark ? meta.colorDark : meta.colorLight) : m === 'disabled' ? mutedCol : solarCol;
    const secondary = meta ? (isDark ? meta.colorDark : meta.colorLight) : m === 'disabled' ? mutedCol : gridCol;

    if (arcPrimaryRef.current) arcPrimaryRef.current.setAttribute('stroke', primary);
    if (arcSecondaryRef.current) arcSecondaryRef.current.setAttribute('stroke', secondary);
    if (coreGemRef.current) {
      coreGemRef.current.setAttribute('fill', m === 'disabled' ? mutedCol : primary);
    }

    if (beamRef.current) beamRef.current.style.display = m === 'input' ? 'block' : 'none';
    if (nibRef.current) nibRef.current.style.display = m === 'input' || m === 'disabled' || m === 'drag' || m === 'orbit' ? 'none' : 'block';
    if (disabledMarkRef.current) disabledMarkRef.current.style.display = m === 'disabled' ? 'block' : 'none';
    if (orbitMarkRef.current) orbitMarkRef.current.style.display = m === 'drag' || m === 'orbit' ? 'block' : 'none';

    if (auraRef.current) {
      const size =
        m.startsWith('inspect-') ? 58 : m === 'drag' || m === 'orbit' ? 56 : m === 'button' || m === 'pointer' ? 50 : m === 'input' ? 26 : m === 'disabled' ? 38 : 44;
      auraRef.current.style.width = `${size}px`;
      auraRef.current.style.height = `${size}px`;
      auraRef.current.style.opacity = m === 'input' ? '0.32' : m === 'disabled' ? '0.52' : '0.96';
    }

    if (badgeRef.current) {
      if (meta) {
        badgeRef.current.textContent = meta.label;
        badgeRef.current.style.display = 'inline-block';
        badgeRef.current.style.borderColor = primary;
        badgeRef.current.style.color = primary;
        badgeRef.current.style.backgroundColor = isDark ? 'rgba(6, 12, 22, 0.90)' : 'rgba(255, 255, 255, 0.95)';
      } else {
        badgeRef.current.style.display = 'none';
      }
    }

    if (headRef.current) {
      if (m === 'input') {
        headRef.current.style.marginLeft = '-1px';
        headRef.current.style.marginTop = '-9px';
      } else if (m === 'disabled' || m === 'drag' || m === 'orbit') {
        headRef.current.style.marginLeft = '-12px';
        headRef.current.style.marginTop = '-12px';
      } else {
        headRef.current.style.marginLeft = '-3px';
        headRef.current.style.marginTop = '-2px';
      }
    }

    const outerSpeed = m === 'loading' ? 3.8 : m.startsWith('inspect-') ? 2.4 : m === 'button' || m === 'pointer' ? 2.6 : m === 'drag' || m === 'orbit' ? 3.0 : m === 'disabled' ? 0 : 1.0;
    const innerSpeed = m === 'loading' ? 4.2 : m.startsWith('inspect-') ? 2.8 : m === 'button' || m === 'pointer' ? 2.0 : m === 'disabled' ? 0 : 0.85;
    spinOuterRef.current?.timeScale(outerSpeed);
    spinInnerRef.current?.timeScale(innerSpeed);
  };

  useEffect(() => {
    if (!enabled) return;
    applyVisualMode(modeRef.current);
  }, [dark, enabled]);

  useEffect(() => {
    if (!enabled || !headRef.current || !auraRef.current || !pulseRef.current || !rootRef.current) return;

    document.body.classList.add('has-solar-cursor');

    const xHead = gsap.quickTo(headRef.current, 'x', { duration: 0.04, ease: 'power3.out' });
    const yHead = gsap.quickTo(headRef.current, 'y', { duration: 0.04, ease: 'power3.out' });
    const xAura = gsap.quickTo(auraRef.current, 'x', { duration: 0.22, ease: 'power3.out' });
    const yAura = gsap.quickTo(auraRef.current, 'y', { duration: 0.22, ease: 'power3.out' });
    const xPulse = gsap.quickTo(pulseRef.current, 'x', { duration: 0.02 });
    const yPulse = gsap.quickTo(pulseRef.current, 'y', { duration: 0.02 });
    const trailX = trailRefs.current.map((el, i) =>
      el && enableTrail ? gsap.quickTo(el, 'x', { duration: 0.14 + i * 0.055, ease: 'power2.out' }) : null
    );
    const trailY = trailRefs.current.map((el, i) =>
      el && enableTrail ? gsap.quickTo(el, 'y', { duration: 0.14 + i * 0.055, ease: 'power2.out' }) : null
    );

    spinOuterRef.current = outerArcRef.current
      ? gsap.to(outerArcRef.current, {
          rotation: 360,
          duration: 13,
          repeat: -1,
          ease: 'none',
          transformOrigin: '28px 28px',
        })
      : null;

    spinInnerRef.current = innerArcRef.current
      ? gsap.to(innerArcRef.current, {
          rotation: -360,
          duration: 18,
          repeat: -1,
          ease: 'none',
          transformOrigin: '28px 28px',
        })
      : null;

    const resolveDomMode = (target: HTMLElement | null): CursorContextMode => {
      const busMode = cursorBus.get();
      if (busMode) return busMode;
      if (!target) return 'default';
      if (
        target.closest('[aria-disabled="true"]') ||
        (target as HTMLButtonElement).disabled ||
        target.closest('button:disabled, input:disabled, select:disabled')
      ) {
        return 'disabled';
      }
      if (
        target.closest('input[type="text"], input[type="number"], input[type="search"], input[type="email"], input[type="password"], input[type="time"], textarea, [contenteditable="true"]')
      ) {
        return 'input';
      }
      if (target.closest('canvas')) {
        return 'orbit';
      }
      if (target.closest('input[type="range"]')) {
        return 'drag';
      }
      if (target.closest('.recharts-wrapper')) {
        return 'pointer';
      }
      if (target.closest('button, a, select, [role="button"], label')) {
        return 'button';
      }
      return 'default';
    };

    const unsubBus = cursorBus.subscribe((override) => {
      applyVisualMode(override ?? resolveDomMode(lastDomTargetRef.current));
    });

    const unsubPulse = motionBus.subscribePulse(() => {
      if (!pulseRef.current) return;
      gsap.fromTo(
        pulseRef.current,
        { scale: 0.25, opacity: 0.72, rotation: 0 },
        { scale: 2.15, opacity: 0, rotation: 48, duration: 0.5, ease: 'power2.out' }
      );
    });

    const onMove = (e: MouseEvent) => {
      if (rootRef.current) rootRef.current.style.opacity = '1';
      xHead(e.clientX);
      yHead(e.clientY);
      xAura(e.clientX);
      yAura(e.clientY);
      xPulse(e.clientX);
      yPulse(e.clientY);
      for (let i = 0; i < trailX.length; i++) {
        trailX[i]?.(e.clientX);
        trailY[i]?.(e.clientY);
      }

      const target = e.target as HTMLElement | null;
      lastDomTargetRef.current = target;
      const nextMode = resolveDomMode(target);
      if (nextMode !== modeRef.current) applyVisualMode(nextMode);
    };

    const onLeave = () => {
      if (rootRef.current) rootRef.current.style.opacity = '0';
    };
    const onEnter = () => {
      if (rootRef.current) rootRef.current.style.opacity = '1';
    };

    const onDown = (e: MouseEvent) => {
      if (modeRef.current === 'disabled') return;
      const onCanvas = !!(e.target as HTMLElement | null)?.closest('canvas');
      if (pulseRef.current) {
        gsap.fromTo(
          pulseRef.current,
          { scale: 0.28, opacity: onCanvas ? 0.96 : 0.86, rotation: 0 },
          { scale: onCanvas ? 2.4 : 1.95, opacity: 0, rotation: 38, duration: 0.44, ease: 'power2.out' }
        );
      }
      if (headRef.current) {
        gsap.to(headRef.current, { scale: 0.84, duration: 0.08, yoyo: true, repeat: 1, ease: 'power2.out' });
      }
      if (auraRef.current && modeRef.current !== 'input') {
        gsap.to(auraRef.current, { scale: 0.86, duration: 0.1, yoyo: true, repeat: 1, ease: 'power2.out' });
      }
    };

    applyVisualMode('default');
    window.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    document.addEventListener('mouseenter', onEnter);
    window.addEventListener('mousedown', onDown);

    return () => {
      unsubBus();
      unsubPulse();
      spinOuterRef.current?.kill();
      spinInnerRef.current?.kill();
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
      document.removeEventListener('mouseenter', onEnter);
      window.removeEventListener('mousedown', onDown);
      document.body.classList.remove('has-solar-cursor');
    };
  }, [enabled, enableTrail]);

  if (!enabled) return null;

  const isDark = dark;

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 pointer-events-none z-[9999]"
      style={{ opacity: 0, transition: 'opacity 0.18s ease' }}
      aria-hidden="true"
    >
      {enableTrail &&
        Array.from({ length: 5 }).map((_, i) => (
          <div
            key={`tr-${i}`}
            ref={(el) => {
              trailRefs.current[i] = el;
            }}
            className="fixed top-0 left-0 -translate-x-1/2 -translate-y-1/2 rounded-full will-change-transform"
            style={{
              width: Math.max(2, 5 - i * 0.7),
              height: Math.max(2, 5 - i * 0.7),
              backgroundColor: i % 2 === 0 ? (isDark ? '#22d3ee' : '#0284c7') : isDark ? '#fbbf24' : '#d97706',
              opacity: Math.max(0.1, 0.42 - i * 0.075),
            }}
          />
        ))}
      <div
        ref={pulseRef}
        className="fixed top-0 left-0 -translate-x-1/2 -translate-y-1/2 opacity-0 will-change-transform"
        style={{ width: 44, height: 44 }}
      >
        <svg viewBox="0 0 48 48" className="w-full h-full">
          <circle
            cx="24"
            cy="24"
            r="14"
            fill="none"
            stroke={isDark ? '#fbbf24' : '#d97706'}
            strokeWidth="1.8"
            strokeDasharray="6 4"
          />
          {[0, 90, 180, 270].map((ang) => (
            <line
              key={ang}
              x1="24"
              y1="2"
              x2="24"
              y2="8"
              stroke={isDark ? '#22d3ee' : '#0284c7'}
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
          width: 44,
          height: 44,
          transition: 'width 0.22s cubic-bezier(0.22,1,0.36,1), height 0.22s cubic-bezier(0.22,1,0.36,1), opacity 0.18s ease',
        }}
      >
        <svg
          viewBox="0 0 56 56"
          className="w-full h-full"
          style={{
            filter: isDark
              ? 'drop-shadow(0 0 6px rgba(34,211,238,0.42))'
              : 'drop-shadow(0 0 2.5px rgba(255,255,255,0.92))',
          }}
        >
          <g ref={outerArcRef}>
            <path
              ref={arcPrimaryRef}
              d="M 28 5 A 23 23 0 0 1 51 28"
              fill="none"
              stroke={isDark ? '#fbbf24' : '#d97706'}
              strokeWidth="1.5"
              strokeLinecap="round"
              opacity="0.92"
            />
            <path
              d="M 28 51 A 23 23 0 0 1 5 28"
              fill="none"
              stroke={isDark ? '#fbbf24' : '#d97706'}
              strokeWidth="1.15"
              strokeLinecap="round"
              strokeDasharray="4 4"
              opacity="0.65"
            />
            {[0, 90, 180, 270].map((ang) => (
              <line
                key={ang}
                x1="28"
                y1="2"
                x2="28"
                y2="6.2"
                stroke={isDark ? '#fbbf24' : '#d97706'}
                strokeWidth="1.5"
                strokeLinecap="round"
                transform={`rotate(${ang} 28 28)`}
              />
            ))}
          </g>
          <g ref={innerArcRef}>
            <path
              ref={arcSecondaryRef}
              d="M 13 28 A 15 15 0 0 1 28 13"
              fill="none"
              stroke={isDark ? '#22d3ee' : '#0284c7'}
              strokeWidth="1.35"
              strokeLinecap="round"
              opacity="0.88"
            />
            <path
              d="M 43 28 A 15 15 0 0 1 28 43"
              fill="none"
              stroke={isDark ? '#22d3ee' : '#0284c7'}
              strokeWidth="1.15"
              strokeLinecap="round"
              strokeDasharray="3 3"
              opacity="0.62"
            />
          </g>
        </svg>
        <span
          ref={badgeRef}
          className="hidden absolute -bottom-3.5 text-[8px] font-mono font-bold tracking-widest uppercase px-1.5 py-px rounded border shadow-sm whitespace-nowrap"
        />
      </div>

      <div
        ref={headRef}
        className="fixed top-0 left-0 will-change-transform"
        style={{ marginLeft: -3, marginTop: -2 }}
      >
        <div
          ref={beamRef}
          style={{
            display: 'none',
            width: 2.5,
            height: 18,
            borderRadius: 2,
            background: isDark
              ? 'linear-gradient(180deg, #fbbf24 0%, #22d3ee 100%)'
              : 'linear-gradient(180deg, #d97706 0%, #0284c7 100%)',
            boxShadow: isDark ? '0 0 8px rgba(34,211,238,0.65)' : '0 0 4px rgba(255,255,255,0.9)',
          }}
        />

        <svg
          ref={disabledMarkRef}
          width="24"
          height="24"
          viewBox="0 0 24 24"
          style={{ display: 'none' }}
        >
          <circle cx="12" cy="12" r="8" fill={isDark ? 'rgba(15,23,42,0.85)' : 'rgba(255,255,255,0.9)'} stroke={isDark ? '#94a3b8' : '#475569'} strokeWidth="1.8" />
          <line x1="6.5" y1="6.5" x2="17.5" y2="17.5" stroke={isDark ? '#fb7185' : '#e11d48'} strokeWidth="1.8" strokeLinecap="round" />
        </svg>

        <svg
          ref={orbitMarkRef}
          width="24"
          height="24"
          viewBox="0 0 24 24"
          style={{ display: 'none' }}
        >
          <ellipse cx="12" cy="12" rx="9" ry="4" fill="none" stroke={isDark ? '#22d3ee' : '#0284c7'} strokeWidth="1.6" transform="rotate(-18 12 12)" />
          <circle cx="12" cy="12" r="2.2" fill={isDark ? '#fbbf24' : '#d97706'} />
          <path d="M18.5 7.5 L21 9.5 L18 11" fill="none" stroke={isDark ? '#fbbf24' : '#d97706'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>

        <svg
          ref={nibRef}
          width="26"
          height="26"
          viewBox="0 0 26 26"
          style={{
            filter: isDark
              ? 'drop-shadow(0 0 6px rgba(251,191,36,0.52))'
              : 'drop-shadow(0 1px 2.5px rgba(15,23,42,0.42))',
          }}
        >
          <path
            d="M3 2 L19.5 11.4 L11.4 13.0 L8.8 21.0 Z"
            fill={isDark ? '#08101c' : '#0b1322'}
            stroke={isDark ? '#38bdf8' : '#ffffff'}
            strokeWidth="1.25"
            strokeLinejoin="round"
          />
          <polygon
            ref={coreGemRef}
            points="9.4,8.3 12.2,10.2 10.2,12.5 7.9,10.6"
            fill={isDark ? '#fbbf24' : '#f59e0b'}
          />
          <circle cx="3.1" cy="2.1" r="1.9" fill={isDark ? '#fef08a' : '#fbbf24'} stroke="#ffffff" strokeWidth="0.7" />
        </svg>
      </div>
    </div>
  );
};
