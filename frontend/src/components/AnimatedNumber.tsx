import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';

interface Props {
  value: string;
  reducedMotion?: boolean;
}

export const AnimatedNumber: React.FC<Props> = ({ value, reducedMotion = false }) => {
  const match = value.match(/^([+-]?)(\d+(?:\.\d+)?)(.*)$/);
  const [display, setDisplay] = useState(value);
  const numRef = useRef<{ v: number }>({ v: match ? Number(match[1] + match[2]) : 0 });

  useEffect(() => {
    const m = value.match(/^([+-]?)(\d+(?:\.\d+)?)(.*)$/);
    if (!m || reducedMotion) {
      setDisplay(value);
      return;
    }
    const prefix = value.startsWith('+') ? '+' : '';
    const target = Number(m[1] + m[2]);
    const decimals = m[2].includes('.') ? m[2].split('.')[1].length : 0;
    const suffix = m[3] || '';

    const tween = gsap.to(numRef.current, {
      v: target,
      duration: 0.42,
      ease: 'power2.out',
      onUpdate: () => {
        const cur = numRef.current.v;
        const sign = cur >= 0 ? prefix : '';
        setDisplay(`${sign}${cur.toFixed(decimals)}${suffix}`);
      },
      onComplete: () => setDisplay(value),
    });
    return () => {
      tween.kill();
    };
  }, [value, reducedMotion]);

  return <>{display}</>;
};
