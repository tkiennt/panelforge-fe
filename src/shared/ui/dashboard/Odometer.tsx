import React from 'react';
import { cn } from '@/lib/utils';

export interface OdometerProps {
  value: number | string;
  className?: string;
}

/** A KPI number in fixed-width digits, so values line up and do not jitter when they change. */
export const Odometer: React.FC<OdometerProps> = ({ value, className }) => (
  <span className={cn('font-mono tabular-nums', className)}>{String(value)}</span>
);
