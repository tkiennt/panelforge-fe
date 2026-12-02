import React, { useRef } from 'react';
import { useInView } from 'motion/react';
import { cn } from '@/lib/utils';
import '@/styles/modules/lucian/lucian-426.css';

export interface OdometerProps {
  value: number | string;
  className?: string;
}

/**
 * Lucian #426: the digits roll up to `value` once the number scrolls into view.
 * The plain number stays in the DOM (transparent) for width, baseline, copy and screen readers.
 */
export const Odometer: React.FC<OdometerProps> = ({ value, className }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const text = String(value);
  const chars = text.split('');

  let digitIndex = 0;
  return (
    <span ref={ref} className={cn('u426-n', className)}>
      <span className='u426-ghost'>{text}</span>
      <span className='u426-roll' aria-hidden='true'>
        {chars.map((ch, i) => {
          // Keyed from the right so the units column stays put when the number gains a digit.
          const key = chars.length - i;
          if (!/\d/.test(ch)) return <i key={key} className='u426-sep' data-c={ch} />;
          const k = digitIndex++;
          const style = {
            '--d': inView ? Number(ch) + 10 : 0,
            '--k': k,
          } as React.CSSProperties;
          return <span key={key} className='u426-col' style={style} />;
        })}
      </span>
    </span>
  );
};
