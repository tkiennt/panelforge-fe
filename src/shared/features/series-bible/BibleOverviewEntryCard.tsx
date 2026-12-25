import { FileText, MapPin, Milestone, Package, Palette, User, type LucideIcon } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { BibleDesignQueueItemDto, BibleEntryDto } from '@/services/bible.service';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import type { BibleCategoryKey } from '@/shared/features/production/bibleCategory';
import { Pressable } from '@/shared/ui';
import { BibleOverviewStatusMark, type OverviewStatus } from './BibleOverviewStatuses';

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
  const { t } = useTranslation();
  const Icon = BIBLE_CATEGORY_ICONS[category];
  const chapters = [
    ...new Set(queueItems?.flatMap((item) => item.waitingChapterNumbers ?? [])),
  ].sort((a, b) => a - b);
  // Bản đầu tiên thì số phiên bản không nói thêm gì.
  const version = revision && revision.versionNumber > 1 ? `v${revision.versionNumber}` : null;
  const waiting = chapters.length > 0;
  return (
    <Pressable
      onClick={onSelect}
      aria-current={selected || undefined}
      className={cn(
        'group flex h-full min-h-36 w-full border bg-studio-paper-pure text-left transition-studio',
        selected
          ? 'border-studio-accent ring-1 ring-studio-accent'
          : 'border-studio-line-card hover:border-studio-ink',
      )}
    >
      <span
        className='grid w-28 shrink-0 place-items-center self-stretch overflow-hidden border-r border-studio-line-soft bg-studio-hover text-studio-ink-muted'
        aria-hidden='true'
      >
        {imageUrl ? (
          <AuthenticatedImage src={imageUrl} alt='' className='h-36 w-full object-contain p-2' />
        ) : (
          <Icon className='size-7' />
        )}
      </span>
      <span className='flex min-w-0 flex-1 flex-col gap-1 p-3.5'>
        <span className='text-base font-bold break-words text-studio-ink'>{name}</span>
        <span className='text-xs text-studio-ink-muted'>
          {[subtitle || t(`production.scriptBible.category.${category}`), version]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {description && (
          <span className='mt-1 line-clamp-2 text-sm text-studio-ink-muted'>{description}</span>
        )}
        <span className='mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-2'>
          {statuses?.map((status) => (
            <BibleOverviewStatusMark key={status} status={status} />
          ))}
          {waiting && (
            <span className='text-xs font-semibold text-studio-accent-text'>
              {t('bible.view.card.neededIn', { chapters: chapters.join(', ') })}
            </span>
          )}
        </span>
      </span>
    </Pressable>
  );
}
