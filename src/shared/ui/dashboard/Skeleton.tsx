import React from 'react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/shared/ui/Skeleton';
import '@/styles/modules/lucian/lucian-439.css';

/** Lucian #439: shimmering placeholder on the shared Skeleton; size and shape come from `className`. */
export const SkeletonBone: React.FC<{ className?: string }> = ({ className }) => (
  <Skeleton className={cn('u439-bone', className)} />
);
