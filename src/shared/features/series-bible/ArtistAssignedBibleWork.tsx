import { useTranslation } from '@/lib/i18n';
import type { BibleDesignQueueItemDto } from '@/services/bible.service';
import { Button, Panel } from '@/shared/ui';
import { cn } from '@/lib/utils';
import { formatDueDate } from './BibleDesignAssignment';
import { bibleProductionStatus } from './BibleProductionStatus';

const OPEN_STATUSES = new Set(['Draft', 'ReworkRequired', 'ConceptSubmitted']);

const STATUS_DOT: Record<ReturnType<typeof bibleProductionStatus>, string> = {
  rework: 'bg-studio-danger',
  ready: 'bg-studio-accent',
  inProgress: 'bg-studio-accent',
  submitted: 'bg-studio-line-strong',
  unassigned: 'bg-studio-line-strong',
  completed: 'bg-studio-ink',
};

/** Thời kỳ Editor giao cho Artist này mà chưa khoá Canon; bị trả vẽ lại xếp trước, rồi theo hạn. */
export function artistAssignedBibleWork(
  queue: BibleDesignQueueItemDto[],
  artistUserId: string | null | undefined,
): BibleDesignQueueItemDto[] {
  if (!artistUserId) return [];
  const rank = (item: BibleDesignQueueItemDto) =>
    item.reviewStatus === 'ReworkRequired' ? 0 : item.reviewStatus === 'Draft' ? 1 : 2;
  return queue
    .filter(
      (item) =>
        !item.isStub &&
        item.assignedArtistUserId === artistUserId &&
        OPEN_STATUSES.has(item.reviewStatus),
    )
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (a.assignmentDueDate ?? '9999').localeCompare(b.assignmentDueDate ?? '9999'),
    );
}

interface Props {
  items: BibleDesignQueueItemDto[];
  onOpen: (item: BibleDesignQueueItemDto) => void;
}

export function ArtistAssignedBibleWork({ items, onOpen }: Props) {
  const { t } = useTranslation();
  const label = 'bible.productionBoard';

  if (items.length === 0) return null;

  return (
    <Panel
      emphasis='frame'
      flush
      title={t(`${label}.assignedToYou`, { count: items.length })}
      data-testid='artist-assigned-bible-work'
    >
      <ul className='divide-y divide-studio-line-soft'>
        {items.map((item) => {
          const status = bibleProductionStatus(item);
          return (
            <li
              key={item.revisionId}
              className='flex flex-wrap items-center gap-x-4 gap-y-1.5 px-5 py-3 hover:bg-studio-hover'
              data-testid={`artist-assigned-${item.revisionId}`}
            >
              <span className='min-w-0 flex-1 text-sm'>
                <span className='font-semibold text-studio-ink'>{item.name}</span>
                <span className='text-studio-ink-muted'>
                  {' · '}
                  {item.variantLabel || item.stageName || t(`${label}.defaultEra`)}
                </span>
              </span>
              {item.assignmentDueDate && (
                <span className='text-xs tabular-nums text-studio-ink-muted'>
                  {t(`${label}.dueOn`, { date: formatDueDate(item.assignmentDueDate) })}
                </span>
              )}
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 text-xs',
                  status === 'rework'
                    ? 'font-semibold text-studio-danger'
                    : 'text-studio-ink-muted',
                )}
              >
                <span className={cn('size-2 shrink-0', STATUS_DOT[status])} aria-hidden='true' />
                {t(`${label}.status.${status}`)}
              </span>
              <Button
                size='sm'
                variant='secondary'
                className='min-h-10 rounded-none'
                onClick={() => onOpen(item)}
              >
                {t(
                  `${label}.${
                    item.reviewStatus === 'ConceptSubmitted'
                      ? 'viewSubmission'
                      : item.productionStarted
                        ? 'continue'
                        : 'start'
                  }`,
                )}
              </Button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
