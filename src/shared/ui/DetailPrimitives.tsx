import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button } from './Button';

export const BackButton: React.FC<{ label: string; onClick: () => void }> = ({
  label,
  onClick,
}) => (
  <Button
    variant='ghost'
    size='sm'
    radius='xl'
    density='comfortable'
    onClick={onClick}
    leadingIcon={<ArrowLeft className='w-4 h-4' />}
    className='-ml-3'
  >
    {label}
  </Button>
);

/** Key/value row inside a detail card. */
export const InfoRow: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => (
  <div className='grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-1 sm:gap-3 py-2.5'>
    <dt className='text-sm text-studio-ink-subtle'>{label}</dt>
    <dd className='text-sm text-studio-ink-muted min-w-0 break-words'>{children}</dd>
  </div>
);

export const SummaryNumber: React.FC<{ label: string; value: React.ReactNode }> = ({
  label,
  value,
}) => (
  <div className='min-w-0'>
    <div className='text-xs text-studio-ink-subtle'>{label}</div>
    <div className='text-lg font-semibold text-studio-ink tabular-nums'>{value}</div>
  </div>
);
