import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { cursorBus, type CursorContextMode } from '../services/cursorBus';
import { motionBus } from '../motion/MotionEngine';

interface Props {
  dark: boolean;
  reducedMotion: boolean;
  enableTrail?: boolean;
}

type ExtendedMode = CursorContextMode | 'chart';

const INSPECT_META: Record<string, { label: string; colorLight: string; colorDark: string }> = {
  'inspect-pv': { label: 'SOLAR', colorLight: '#b45309', colorDark: '#fbbf24' },
  'inspect-battery': { label: 'BESS', colorLight: '#047857', colorDark: '#34d399' },
  'inspect-load': { label: 'BLDG', colorLight: '#0369a1', colorDark: '#38bdf8' },
  'inspect-grid': { label: 'GRID', colorLight: '#0e7490', colorDark: '#22d3ee' },
  'inspect-bus': { label: 'BUS', colorLight: '#4338ca', colorDark: '#818cf8' },
  drag: { label: 'ORBIT', colorLight: '#0284c7', colorDark: '#22d3ee' },
  orbit: { label: 'ORBIT', colorLight: '#0284c7', colorDark: '#22d3ee' },
  loading: { label: 'SYNC', colorLight: '#b45309', colorDark: '#fbbf24' },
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

  const nibRef = useRef<SVGSVGElement | null>(null);
  const beamRef = useRef<HTMLDivElement | null>(null);
  const disabledRef = useRef<SVGSVGElement | null>(null);
  const orbitRef = useRef<SVGSVGElement | null>(null);
  const chartRef = useRef<SVGSVGElement | null>(null);
  const pvIconRef = useRef<SVGSVGElement | null>(null);
  const battIconRef = useRef<SVGSVGElement | null>(null);
  const bldgIconRef = useRef<SVGSVGElement | null>(null);
  const gridIconRef = useRef<SVGSVGElement | null>(null);
  const coreGemRef = useRef<SVGPolygonElement | null>(null);
  const arcPrimaryRef = useRef<SVGPathElement | null>(null);
  const arcSecondaryRef = useRef<SVGPathElement | null>(null);

  const [enabled, setEnabled] = useState(false);
  const modeRef = useRef<ExtendedMode>('default');
  const darkRef = useRef(dark);
  const spinOuterRef = useRef<gsap.core.Tween | null>(null);
  const spinInnerRef = useRef<gsap.core.Tween | null>(null);
  const lastTargetRef = useRef<HTMLElement | null>(null);

  darkRef.current = dark;

  useEffect(() => {
    const ok = window.matchMedia('(pointer: fine) and (hover: hover)').matches;
    if (!ok || reducedMotion) {
      setEnabled(false);
      document.body.classList.remove('has-solar-cursor');
      return;
    }
    setEnabled(true);
    return () => {
      document.body.classList.remove('has-solar-cursor');
    };
  }, [reducedMotion]);

  const applyVisualMode = (m: ExtendedMode) => {
    modeRef.current = m;
    const isDark = darkRef.current;
    const solar = isDark ? '#fbbf24' : '#b45309';
    const cyan = isDark ? '#22d3ee' : '#0284c7';
    const muted = isDark ? '#64748b' : '#475569';
    const meta = INSPECT_META[m];
    const primary = meta ? (isDark ? meta.colorDark : meta.colorLight) : m === 'disabled' ? muted : solar;
    const secondary = meta ? (isDark ? meta.colorDark : meta.colorLight) : m === 'disabled' ? muted : cyan;

    if (arcPrimaryRef.current) arcPrimaryRef.current.setAttribute('stroke', primary);
    if (arcSecondaryRef.current) arcSecondaryRef.current.setAttribute('stroke', secondary);
    if (coreGemRef.current) coreGemRef.current.setAttribute('fill', m === 'disabled' ? muted : primary);

    const showOnly = (el: HTMLElement | SVGElement | null, on: boolean) => {
      if (el) el.style.display = on ? 'block' : 'none';
    };

    const isInspect = m.startsWith('inspect-');
    showOnly(nibRef.current, !isInspect && m !== 'input' && m !== 'disabled' && m !== 'drag' && m !== 'orbit' && m !== 'chart');
    showOnly(beamRef.current, m === 'input');
    showOnly(disabledRef.current, m === 'disabled');
    showOnly(orbitRef.current, m === 'drag' || m === 'orbit');
    showOnly(chartRef.current, m === 'chart');
    showOnly(pvIconRef.current, m === 'inspect-pv');
    showOnly(battIconRef.current, m === 'inspect-battery');
    showOnly(bldgIconRef.current, m === 'inspect-load' || m === 'inspect-bus');
    showOnly(gridIconRef.current, m === 'inspect-grid');

    if (auraRef.current) {
      const sz = isInspect ? 52 : m === 'drag' || m === 'orbit' ? 50 : m === 'chart' ? 38 : m === 'button' || m === 'pointer' ? 46 : m === 'input' ? 22 : m === 'disabled' ? 34 : 38;
      auraRef.current.style.width = `${sz}px`;
      auraRef.current.style.height = `${sz}px`;
      auraRef.current.style.opacity = m === 'input' ? '0.25' : m === 'chart' ? '0.45' : m === 'disabled' ? '0.48' : '0.9';
    }

    if (badgeRef.current) {
      if (meta) {
        badgeRef.current.textContent = meta.label;
        badgeRef.current.style.display = 'inline-block';
        badgeRef.current.style.borderColor = primary;
        badgeRef.current.style.color = primary;
        badgeRef.current.style.backgroundColor = isDark ? 'rgba(5, 10, 18, 0.92)' : 'rgba(255, 255, 255, 0.96)';
      } else {
        badgeRef.current.style.display = 'none';
      }
    }

    if (headRef.current) {
      if (m === 'input') {
        headRef.current.style.marginLeft = '-1px';
        headRef.current.style.marginTop = '-9px';
      } else if (m === 'disabled' || m === 'drag' || m === 'orbit' || m === 'chart' || isInspect) {
        headRef.current.style.marginLeft = '-12px';
        headRef.current.style.marginTop = '-12px';
      } else {
        headRef.current.style.marginLeft = '-2px';
        headRef.current.style.marginTop = '-2px';
      }
    }

    const outerSpd = m === 'loading' ? 3.5 : isInspect ? 2.1 : m === 'button' ? 2.4 : m === 'orbit' || m === 'drag' ? 2.8 : m === 'disabled' ? 0 : 0.8;
    const innerSpd = m === 'loading' ? 3.8 : isInspect ? 2.4 : m === 'disabled' ? 0 : 0.65;
    spinOuterRef.current?.timeScale(outerSpd);
    spinInnerRef.current?.timeScale(innerSpd);
  };

  useEffect(() => {
    if (!enabled) return;
    applyVisualMode(modeRef.current);
  }, [dark, enabled]);

  useEffect(() => {
    if (!enabled || !headRef.current || !auraRef.current || !pulseRef.current || !rootRef.current) return;

    document.body.classList.add('has-solar-cursor');

    const xHead = gsap.quickTo(headRef.current, 'x', { duration: 0.025, ease: 'power3.out' });
    const yHead = gsap.quickTo(headRef.current, 'y', { duration: 0.025, ease: 'power3.out' });
    const xAura = gsap.quickTo(auraRef.current, 'x', { duration: 0.2, ease: 'power3.out' });
    const yAura = gsap.quickTo(auraRef.current, 'y', { duration: 0.2, ease: 'power3.out' });
    const xPulse = gsap.quickTo(pulseRef.current, 'x', { duration: 0.015 });
    const yPulse = gsap.quickTo(pulseRef.current, 'y', { duration: 0.015 });
    const trailX = trailRefs.current.map((el, i) =>
      el && enableTrail ? gsap.quickTo(el, 'x', { duration: 0.13 + i * 0.05, ease: 'power2.out' }) : null
    );
    const trailY = trailRefs.current.map((el, i) =>
      el && enableTrail ? gsap.quickTo(el, 'y', { duration: 0.13 + i * 0.05, ease: 'power2.out' }) : null
    );

    spinOuterRef.current = outerArcRef.current
      ? gsap.to(outerArcRef.current, { rotation: 360, duration: 16, repeat: -1, ease: 'none', transformOrigin: '28px 28px' })
      : null;
    spinInnerRef.current = innerArcRef.current
      ? gsap.to(innerArcRef.current, { rotation: -360, duration: 22, repeat: -1, ease: 'none', transformOrigin: '28px 28px' })
      : null;

    const resolveDomMode = (target: HTMLElement | null): ExtendedMode => {
      const busMode = cursorBus.get();
      if (busMode) return busMode;
      if (!target) return 'default';
      if (target.closest('[aria-disabled="true"]') || (target as HTMLButtonElement).disabled || target.closest('button:disabled, input:disabled, select:disabled')) return 'disabled';
      if (target.closest('input[type="text"], input[type="number"], input[type="search"], input[type="email"], input[type="password"], input[type="time"], textarea, [contenteditable="true"]')) return 'input';
      if (target.closest('canvas')) return 'orbit';
      if (target.closest('.recharts-wrapper')) return 'chart';
      if (target.closest('input[type="range"]')) return 'drag';
      if (target.closest('button, a, select, [role="button"], label')) return 'button';
      return 'default';
    };

    const unsubBus = cursorBus.subscribe((ov) => applyVisualMode(ov ?? resolveDomMode(lastTargetRef.current)));
    const unsubPulse = motionBus.subscribePulse(() => {
      if (!pulseRef.current) return;
      gsap.fromTo(pulseRef.current, { scale: 0.25, opacity: 0.72, rotation: 0 }, { scale: 2.1, opacity: 0, rotation: 40, duration: 0.46, ease: 'power2.out' });
    });

    const onMove = (e: MouseEvent) => {
      if (rootRef.current) rootRef.current.style.opacity = '1';
      xHead(e.clientX); yHead(e.clientY);
      xAura(e.clientX); yAura(e.clientY);
      xPulse(e.clientX); yPulse(e.clientY);
      for (let i = 0; i < trailX.length; i++) {
        trailX[i]?.(e.clientX);
        trailY[i]?.(e.clientY);
      }
      const target = e.target as HTMLElement | null;
      lastTargetRef.current = target;
      const next = resolveDomMode(target);
      if (next !== modeRef.current) applyVisualMode(next);
    };

    const onLeave = () => { if (rootRef.current) rootRef.current.style.opacity = '0'; };
    const onEnter = () => { if (rootRef.current) rootRef.current.style.opacity = '1'; };
    const onDown = (e: MouseEvent) => {
      if (modeRef.current === 'disabled') return;
      const onCanvas = !!(e.target as HTMLElement | null)?.closest('canvas');
      if (pulseRef.current) {
        gsap.fromTo(pulseRef.current, { scale: 0.26, opacity: onCanvas ? 0.92 : 0.78, rotation: 0 }, { scale: onCanvas ? 2.25 : 1.85, opacity: 0, rotation: 34, duration: 0.4, ease: 'power2.out' });
      }
      if (headRef.current) gsap.to(headRef.current, { scale: 0.85, duration: 0.08, yoyo: true, repeat: 1 });
      if (auraRef.current && modeRef.current !== 'input') gsap.to(auraRef.current, { scale: 0.88, duration: 0.09, yoyo: true, repeat: 1 });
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
  const accent = isDark ? '#fbbf24' : '#b45309';
  const cyan = isDark ? '#22d3ee' : '#0284c7';

  return (
    <div ref={rootRef} className="fixed inset-0 pointer-events-none z-[9999]" style={{ opacity: 0, transition: 'opacity 0.16s ease' }} aria-hidden="true">
      {enableTrail && Array.from({ length: 4 }).map((_, i) => (
        <div
          key={`tr-${i}`}
          ref={(el) => { trailRefs.current[i] = el; }}
          className="fixed top-0 left-0 -translate-x-1/2 -translate-y-1/2 rounded-full will-change-transform"
          style={{
            width: Math.max(2, 4.5 - i * 0.7),
            height: Math.max(2, 4.5 - i * 0.7),
            backgroundColor: i % 2 === 0 ? cyan : accent,
            opacity: Math.max(0.08, 0.34 - i * 0.07),
          }}
        />
      ))}

      <div ref={pulseRef} className="fixed top-0 left-0 -translate-x-1/2 -translate-y-1/2 opacity-0 will-change-transform" style={{ width: 40, height: 40 }}>
        <svg viewBox="0 0 48 48" className="w-full h-full">
          <circle cx="24" cy="24" r="14" fill="none" stroke={accent} strokeWidth="1.6" strokeDasharray="5 4" />
          {[0, 90, 180, 270].map((a) => (
            <line key={a} x1="24" y1="3" x2="24" y2="8" stroke={cyan} strokeWidth="2" strokeLinecap="round" transform={`rotate(${a} 24 24)`} />
          ))}
        </svg>
      </div>

      <div
        ref={auraRef}
        className="fixed top-0 left-0 -translate-x-1/2 -translate-y-1/2 will-change-transform flex items-center justify-center"
        style={{ width: 38, height: 38, transition: 'width 0.2s cubic-bezier(0.22,1,0.36,1), height 0.2s cubic-bezier(0.22,1,0.36,1), opacity 0.16s ease' }}
      >
        <svg viewBox="0 0 56 56" className="w-full h-full" style={{ filter: isDark ? 'drop-shadow(0 0 4px rgba(34,211,238,0.36))' : 'drop-shadow(0 0 2px rgba(255,255,255,0.92))' }}>
          <g ref={outerArcRef}>
            <path ref={arcPrimaryRef} d="M 28 6 A 22 22 0 0 1 50 28" fill="none" stroke={accent} strokeWidth="1.4" strokeLinecap="round" opacity="0.9" />
            <path d="M 28 50 A 22 22 0 0 1 6 28" fill="none" stroke={accent} strokeWidth="1.1" strokeLinecap="round" strokeDasharray="4 4" opacity="0.6" />
            {[0, 90, 180, 270].map((a) => (
              <line key={a} x1="28" y1="2.5" x2="28" y2="6.2" stroke={accent} strokeWidth="1.4" strokeLinecap="round" transform={`rotate(${a} 28 28)`} />
            ))}
          </g>
          <g ref={innerArcRef}>
            <path ref={arcSecondaryRef} d="M 13.5 28 A 14.5 14.5 0 0 1 28 13.5" fill="none" stroke={cyan} strokeWidth="1.2" strokeLinecap="round" opacity="0.82" />
            <path d="M 42.5 28 A 14.5 14.5 0 0 1 28 42.5" fill="none" stroke={cyan} strokeWidth="1" strokeLinecap="round" strokeDasharray="3 3" opacity="0.55" />
          </g>
        </svg>
        <span ref={badgeRef} className="hidden absolute -bottom-3.5 text-[7.5px] font-mono font-bold tracking-[0.14em] uppercase px-1.5 py-px rounded border shadow-sm whitespace-nowrap" />
      </div>

      <div ref={headRef} className="fixed top-0 left-0 will-change-transform" style={{ marginLeft: -2, marginTop: -2 }}>
        <div ref={beamRef} style={{ display: 'none', width: 2.5, height: 18, borderRadius: 2, background: `linear-gradient(180deg, ${accent}, ${cyan})` }} />

        <svg ref={disabledRef} width="24" height="24" viewBox="0 0 24 24" style={{ display: 'none' }}>
          <circle cx="12" cy="12" r="8" fill={isDark ? 'rgba(15,23,42,0.88)' : 'rgba(255,255,255,0.94)'} stroke="#64748b" strokeWidth="1.7" />
          <line x1="7" y1="7" x2="17" y2="17" stroke={isDark ? '#fb7185' : '#e11d48'} strokeWidth="1.7" strokeLinecap="round" />
        </svg>

        <svg ref={orbitRef} width="24" height="24" viewBox="0 0 24 24" style={{ display: 'none' }}>
          <ellipse cx="12" cy="12" rx="9" ry="4" fill="none" stroke={cyan} strokeWidth="1.6" transform="rotate(-18 12 12)" />
          <circle cx="12" cy="12" r="2.2" fill={accent} />
          <path d="M18.2 7.4 L21 9.5 L17.8 10.9" fill="none" stroke={accent} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>

        <svg ref={chartRef} width="24" height="24" viewBox="0 0 24 24" style={{ display: 'none' }}>
          <line x1="12" y1="3" x2="12" y2="9" stroke={cyan} strokeWidth="1.5" strokeLinecap="round" />
          <line x1="12" y1="15" x2="12" y2="21" stroke={cyan} strokeWidth="1.5" strokeLinecap="round" />
          <line x1="3" y1="12" x2="9" y2="12" stroke={cyan} strokeWidth="1.5" strokeLinecap="round" />
          <line x1="15" y1="12" x2="21" y2="12" stroke={cyan} strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="12" cy="12" r="2" fill={accent} />
        </svg>

        <svg ref={pvIconRef} width="24" height="24" viewBox="0 0 24 24" style={{ display: 'none' }}>
          <rect x="4" y="6" width="16" height="12" rx="2" fill={isDark ? 'rgba(6,12,24,0.85)' : 'rgba(255,255,255,0.92)'} stroke={accent} strokeWidth="1.5" />
          <line x1="12" y1="6" x2="12" y2="18" stroke={accent} strokeWidth="1.2" />
          <line x1="4" y1="12" x2="20" y2="12" stroke={accent} strokeWidth="1.2" />
        </svg>

        <svg ref={battIconRef} width="24" height="24" viewBox="0 0 24 24" style={{ display: 'none' }}>
          <rect x="5" y="7" width="13" height="10" rx="1.8" fill={isDark ? 'rgba(6,12,24,0.85)' : 'rgba(255,255,255,0.92)'} stroke={isDark ? '#34d399' : '#047857'} strokeWidth="1.5" />
          <rect x="18.5" y="10" width="2" height="4" rx="0.5" fill={isDark ? '#34d399' : '#047857'} />
          <rect x="7.3" y="9.3" width="2.2" height="5.4" fill={isDark ? '#34d399' : '#047857'} />
          <rect x="10.4" y="9.3" width="2.2" height="5.4" fill={isDark ? '#34d399' : '#047857'} />
          <rect x="13.5" y="9.3" width="2.2" height="5.4" fill={isDark ? '#34d399' : '#047857'} opacity="0.5" />
        </svg>

        <svg ref={bldgIconRef} width="24" height="24" viewBox="0 0 24 24" style={{ display: 'none' }}>
          <path d="M4 9 V4 H9 M15 4 H20 V9 M20 15 V20 H15 M9 20 H4 V15" fill="none" stroke={cyan} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="12" cy="12" r="2.2" fill={accent} />
        </svg>

        <svg ref={gridIconRef} width="24" height="24" viewBox="0 0 24 24" style={{ display: 'none' }}>
          <path d="M5 12 H19 M14 7 L19 12 L14 17 M10 7 L5 12 L10 17" fill="none" stroke={cyan} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>

        <svg ref={nibRef} width="24" height="24" viewBox="0 0 24 24" style={{ filter: isDark ? 'drop-shadow(0 0 5px rgba(251,191,36,0.45))' : 'drop-shadow(0 1px 2px rgba(15,23,42,0.45))' }}>
          <path
            d="M2.5 2 L17.8 10.6 L10.6 12.1 L7.8 19.4 Z"
            fill={isDark ? '#070f1c' : '#0f172a'}
            stroke={isDark ? '#38bdf8' : '#ffffff'}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path d="M7.6 13.6 Q9.8 12.4 10.7 15.2 Q8.3 15.5 7.6 13.6 Z" fill={isDark ? '#34d399' : '#10b981'} opacity="0.9" />
          <polygon ref={coreGemRef} points="8.6,7.4 11.2,9.2 9.4,11.2 7.2,9.5" fill={accent} />
          <circle cx="2.7" cy="2.1" r="1.7" fill={isDark ? '#fef08a' : '#fbbf24'} stroke="#ffffff" strokeWidth="0.65" />
        </svg>
      </div>
    </div>
  );
};
