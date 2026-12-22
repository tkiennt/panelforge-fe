import { FileText, MapPin, Milestone, Package, Palette, User, type LucideIcon } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { BibleDesignQueueItemDto, BibleEntryDto } from '@/services/bible.service';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import type { BibleCategoryKey } from '@/shared/features/production/bibleCategory';
import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import { Badge, Pressable } from '@/shared/ui';
import { BibleOverviewStatusBadge, type OverviewStatus } from './BibleOverviewStatuses';

export const BIBLE_CATEGORY_ICONS: Record<BibleCategoryKey, LucideIcon> = {
  char: User,
  loc: MapPin,
  prop: Package,
  term: FileText,
  style: Palette,
  plot: Milestone,
};

interface BibleOverviewEntryCardProps {
  name: string;
  category: BibleCategoryKey;
  subtitle?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  statuses?: readonly OverviewStatus[];
  revision?: BibleEntryDto['effectiveRevision'];
  /** Các bản chưa khoá của mục, để biết chương nào đang cần. */
  queueItems?: readonly BibleDesignQueueItemDto[];
  selected?: boolean;
  onSelect: () => void;
}

export function BibleOverviewEntryCard({
  name,
  category,
  subtitle,
  description,
  imageUrl,
  statuses,
  revision,
  queueItems,
  selected,
  onSelect,
}: BibleOverviewEntryCardProps) {
  const { t, lang } = useTranslation();
  const Icon = BIBLE_CATEGORY_ICONS[category];
  const chapters = [
    ...new Set(queueItems?.flatMap((item) => item.waitingChapterNumbers ?? [])),
  ].sort((a, b) => a - b);
  const version = revision ? `v${revision.versionNumber}` : null;
  const locked =
    revision?.isLocked && revision.lockedAt
      ? t('bible.view.card.lockedOn', { date: formatWorkDeadline(revision.lockedAt, lang) })
      : null;
  return (
    <Pressable
      onClick={onSelect}
      aria-current={selected || undefined}
      className={cn(
        'flex h-full w-full flex-col gap-2.5 rounded-xl border bg-studio-raised p-4 text-left shadow-xs transition-studio',
        selected
          ? 'border-studio-accent ring-1 ring-studio-accent'
          : 'border-studio-line-card hover:border-studio-accent-border',
      )}
    >
      <span className='flex w-full items-start gap-3'>
        <span
          className='grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-studio-zone text-studio-ink'
          aria-hidden='true'
        >
          {imageUrl ? (
            <AuthenticatedImage src={imageUrl} alt='' className='size-full object-cover' />
          ) : (
            <Icon className='size-4.5' />
          )}
        </span>
        <span className='min-w-0 flex-1'>
          <span className='block text-base font-semibold break-words text-studio-ink'>{name}</span>
          <Badge size='sm' tone='neutral' className='mt-1 max-w-full'>
            <span className='truncate'>
              {subtitle || t(`production.scriptBible.category.${category}`)}
            </span>
          </Badge>
        </span>
        <span className='flex shrink-0 flex-col items-end gap-1'>
          {statuses?.map((status) => (
            <BibleOverviewStatusBadge key={status} status={status} />
          ))}
        </span>
      </span>
      {description && (
        <span className='line-clamp-2 text-sm text-studio-ink-muted'>{description}</span>
      )}
      {(chapters.length > 0 || version) && (
        <span className='mt-auto flex w-full items-center justify-between gap-2 border-t border-studio-line pt-2.5 font-mono text-xs text-studio-ink-muted'>
          <span className='truncate'>
            {chapters.length > 0
              ? t('bible.view.card.neededIn', { chapters: chapters.join(', ') })
              : version}
          </span>
          <span className='shrink-0'>{locked ?? (chapters.length > 0 ? version : null)}</span>
        </span>
      )}
    </Pressable>
  );
}
