import { ChevronRight, FileText } from 'lucide-react';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { Card } from '@/shared/ui/Surface';
import { BibleOverviewStatusBadge, type OverviewStatus } from './BibleOverviewStatuses';

interface BibleOverviewEntryCardProps {
  name: string;
  subtitle?: string | null;
  imageUrl?: string | null;
  statuses?: readonly OverviewStatus[];
  onSelect: () => void;
}

export function BibleOverviewEntryCard({
  name,
  subtitle,
  imageUrl,
  statuses,
  onSelect,
}: BibleOverviewEntryCardProps) {
  return (
    <Card className='h-full transition-colors hover:border-studio-accent-border focus-within:border-accent'>
      <button
        type='button'
        onClick={onSelect}
        className='flex h-full w-full flex-col gap-3 p-3 text-left hover:bg-studio-paper-warm/60 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-accent'
      >
        <span className='flex w-full items-center gap-3'>
          <span
            className='grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg border border-studio-line-soft bg-studio-paper-warm text-studio-ink-subtle'
            aria-hidden='true'
          >
            {imageUrl ? (
              <AuthenticatedImage src={imageUrl} alt='' className='size-full object-cover' />
            ) : (
              <FileText className='size-5' />
            )}
          </span>
          <span className='min-w-0 flex-1'>
            <span className='block break-words text-sm font-semibold text-studio-ink'>{name}</span>
            {subtitle && (
              <span className='block truncate text-xs text-studio-ink-muted'>{subtitle}</span>
            )}
          </span>
          <ChevronRight className='size-4 shrink-0 text-studio-ink-muted' aria-hidden='true' />
        </span>
        <span className='flex flex-wrap gap-1.5'>
          {statuses?.map((status) => (
            <BibleOverviewStatusBadge key={status} status={status} />
          ))}
        </span>
      </button>
    </Card>
  );
}
