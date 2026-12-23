import React from 'react';
import { Skeleton } from '@/shared/ui/Skeleton';

/** Loading placeholder for dashboard widgets; size and shape come from `className`. */
export const SkeletonBone: React.FC<{ className?: string }> = ({ className }) => (
  <Skeleton className={className} />
);
