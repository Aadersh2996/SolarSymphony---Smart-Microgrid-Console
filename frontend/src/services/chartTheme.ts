import type { CSSProperties } from 'react';

export interface ChartPalette {
  grid: string;
  axis: string;
  label: string;
  pv: string;
  load: string;
  net: string;
  gridPower: string;
  battery: string;
  batteryReq: string;
  danger: string;
  indigo: string;
  cloud: string;
  tooltipStyle: CSSProperties;
  legendStyle: CSSProperties;
  cursorStyle: { stroke: string; strokeWidth: number; strokeDasharray: string };
}

export function getChartPalette(dark: boolean): ChartPalette {
  return {
    grid: dark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.10)',
    axis: dark ? '#64748b' : '#475569',
    label: dark ? '#94a3b8' : '#334155',
    pv: dark ? '#fbbf24' : '#d97706',
    load: dark ? '#38bdf8' : '#0284c7',
    net: dark ? '#a78bfa' : '#7c3aed',
    gridPower: dark ? '#22d3ee' : '#0e7490',
    battery: dark ? '#34d399' : '#059669',
    batteryReq: dark ? '#fbbf24' : '#d97706',
    danger: dark ? '#fb7185' : '#e11d48',
    indigo: dark ? '#818cf8' : '#4f46e5',
    cloud: dark ? '#94a3b8' : '#64748b',
    tooltipStyle: {
      backgroundColor: dark ? 'rgba(7, 13, 24, 0.94)' : 'rgba(255, 255, 255, 0.96)',
      border: dark ? '1px solid rgba(56, 189, 248, 0.28)' : '1px solid rgba(15, 23, 42, 0.14)',
      borderRadius: '0.5rem',
      boxShadow: dark ? '0 12px 32px rgba(0,0,0,0.55)' : '0 10px 26px rgba(15,23,42,0.14)',
      color: dark ? '#f1f5f9' : '#0b1322',
      fontSize: 11,
      fontFamily: '"JetBrains Mono", ui-monospace, monospace',
      backdropFilter: 'blur(12px)',
    },
    legendStyle: {
      fontSize: 10,
      fontFamily: '"JetBrains Mono", ui-monospace, monospace',
      color: dark ? '#cbd5e1' : '#334155',
      paddingTop: 6,
    },
    cursorStyle: {
      stroke: dark ? 'rgba(34, 211, 238, 0.45)' : 'rgba(2, 132, 199, 0.40)',
      strokeWidth: 1,
      strokeDasharray: '3 3',
    },
  };
}
