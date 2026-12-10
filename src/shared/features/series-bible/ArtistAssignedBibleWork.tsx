import { useTranslation } from '@/lib/i18n';
import type { BibleDesignQueueItemDto } from '@/services/bible.service';
import { Button, Card, CardBody, CardHeader } from '@/shared/ui';
import { formatDueDate } from './BibleDesignAssignment';
import { BibleProductionStatus } from './BibleProductionStatus';

const OPEN_STATUSES = new Set(['Draft', 'ReworkRequired', 'ConceptSubmitted']);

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
  return (
    <Card data-testid='artist-assigned-bible-work'>
      <CardHeader title={t(`${label}.assignedToYou`, { count: items.length })} />
      <CardBody className='p-0'>
        {items.length === 0 ? (
          <p className='px-4 py-3 text-sm text-studio-ink-muted'>{t(`${label}.noAssignments`)}</p>
        ) : (
          <ul className='divide-y divide-studio-line-soft'>
            {items.map((item) => (
              <li
                key={item.revisionId}
                className='flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5'
                data-testid={`artist-assigned-${item.revisionId}`}
              >
                <span className='min-w-0 flex-1 text-sm'>
                  <span className='font-semibold text-studio-ink'>{item.name}</span>
                  <span className='text-studio-ink-muted'>
                    {' · '}
                    {item.variantLabel || item.stageName || t(`${label}.defaultEra`)}
                  </span>
                </span>
                <span className='text-xs text-studio-ink-muted'>
                  {item.assignmentDueDate
                    ? t(`${label}.dueOn`, { date: formatDueDate(item.assignmentDueDate) })
                    : t(`${label}.noDue`)}
                </span>
                <BibleProductionStatus item={item} />
                <Button size='sm' variant='secondary' onClick={() => onOpen(item)}>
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
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
