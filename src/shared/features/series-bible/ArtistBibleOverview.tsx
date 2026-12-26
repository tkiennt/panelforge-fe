import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ImageIcon,
  MapPin,
  Milestone,
  Palette,
  PenTool,
  Plus,
  ShieldCheck,
  User,
  UserPlus,
  Wrench,
} from 'lucide-react';
import type { BibleEntity } from '@/types';
import type {
  BibleDesignQueueItemDto,
  BibleEntryDto,
  BibleReviewStatus,
} from '@/services/bible.service';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import { useTranslation } from '@/lib/i18n';
import { Badge, Button } from '@/shared/ui';
import { BibleAssignDesignModal, formatDueDate } from './BibleDesignAssignment';
import {
  compareDesignQueueItems,
  formatChapterNumber,
  lowestBlockedChapter,
} from './designQueueOrder';

interface ArtistBibleOverviewProps {
  role?: 'artist' | 'writer' | 'editor';
  entities: BibleEntity[];
  filteredEntities: BibleEntity[];
  rawEntries: Record<string, BibleEntryDto>;
  designQueue: BibleDesignQueueItemDto[];
  stats: {
    pending: number;
    rework: number;
    locked: number;
    drafts: number;
    total: number;
  };
  onOpenEntity: (entity: BibleEntity, revisionId?: string) => void;
  /** TASK-44.7: Editor giao người vẽ ngay từ hàng đợi (cần seriesId). */
  seriesId?: string | null;
  onDesignAssigned?: () => void;
}

const cardClass = 'flex min-w-0 flex-col border border-studio-line bg-studio-paper-pure';

const headClass =
  'flex items-center gap-1.5 border-b border-studio-line-soft px-4 py-3 text-base font-bold text-studio-ink';

/** Nhãn trạng thái vuông theo hệ màu mực/cam/đỏ. */
const STATUS_SOLID: Record<BibleReviewStatus, string> = {
  CanonLocked: 'bg-studio-ink text-studio-paper-pure',
  ConceptSubmitted: 'bg-studio-hover text-studio-ink border border-studio-line',
  ReworkRequired: 'bg-studio-danger text-studio-paper-pure',
  Draft: 'bg-studio-hover text-studio-ink-muted border border-studio-line',
};

const categoryIcon = (category: BibleEntity['category']) => {
  if (category === 'characters') return User;
  if (category === 'locations') return MapPin;
  if (category === 'terminology') return Wrench;
  if (category === 'plot') return Milestone;
  return ShieldCheck;
};

export const ArtistBibleOverview: React.FC<ArtistBibleOverviewProps> = ({
  role = 'artist',
  entities,
  filteredEntities,
  rawEntries,
  designQueue,
  stats,
  onOpenEntity,
  seriesId,
  onDesignAssigned,
}) => {
  const { t } = useTranslation();
  const [assignOpen, setAssignOpen] = useState(false);
  const canAssign = role === 'editor' && Boolean(seriesId);
  const copyKey =
    role === 'writer' ? 'writerOverview' : role === 'editor' ? 'editorOverview' : 'artistOverview';
  const copy = (key: string, values?: Record<string, string | number>) =>
    t(`bible.view.${copyKey}.${key}`, values);
  // UIQ-11m: hồ sơ thiết kế liệt kê mọi thực thể, kể cả mục đang phối hợp với Artist (trước đây bị loại ra).
  const referenceEntities = filteredEntities;
  const groupedQueue = useMemo(() => {
    const groups = new Map<string, BibleDesignQueueItemDto[]>();
    designQueue.forEach((item) => {
      const current = groups.get(item.entryId) ?? [];
      current.push(item);
      groups.set(item.entryId, current);
    });

    return Array.from(groups.entries())
      .map(([entryId, items]) => ({ entryId, items: [...items].sort(compareDesignQueueItems) }))
      .sort((a, b) => compareDesignQueueItems(a.items[0], b.items[0]));
  }, [designQueue]);

  const statusLabel = (status?: BibleReviewStatus | null) => {
    if (status === 'CanonLocked') return t('bible.view.cardCanonLocked');
    if (status === 'ConceptSubmitted') return t('bible.view.cardConceptSubmitted');
    if (status === 'ReworkRequired') return t('bible.view.cardReworkRequired');
    return t('bible.view.cardDraft');
  };

  const summary =
    role === 'artist'
      ? { todo: groupedQueue.length, review: stats.pending }
      : { todo: stats.pending, review: designQueue.length };
  const hasRework = designQueue.some(
    (item) => item.isPriorityRework || item.reviewStatus === 'ReworkRequired',
  );
  const tiles = [
    {
      key: 'todo',
      text: copy('todoCompact', { count: summary.todo }),
      count: summary.todo,
      tone: hasRework
        ? 'border-studio-danger text-studio-danger'
        : 'border-studio-line text-studio-ink',
    },
    {
      key: 'review',
      text: copy('reviewCompact', { count: summary.review }),
      count: summary.review,
      tone: 'border-studio-line text-studio-ink',
    },
    {
      key: 'canon',
      text: copy('canonCompact', { count: stats.locked }),
      count: stats.locked,
      tone: 'border-studio-line text-studio-ink',
    },
  ];
  const variantCount = (entryId: string) =>
    new Set(
      designQueue
        .filter((item) => item.entryId === entryId)
        .map((item) => item.variantLabel || item.stageName || ''),
    ).size;
  const LIBRARY_MIN = 5;

  return (
    <div className='space-y-5' data-testid={`${role}-bible-overview`}>
      <section className={cardClass}>
        <h2 className={headClass}>
          <Palette className='size-4 text-studio-accent-text' aria-hidden='true' />
          {copy('queueTitle')}
          {canAssign && designQueue.length > 0 && (
            <Button
              size='sm'
              variant='secondary'
              className='ml-auto'
              leadingIcon={<UserPlus className='size-4' />}
              onClick={() => setAssignOpen(true)}
              data-testid='bible-assign-design-open'
            >
              {t('bible.assignDesign.openBtn')}
            </Button>
          )}
        </h2>
        <div className='grid gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start'>
          <div className='min-w-0 space-y-2'>
            {groupedQueue.length === 0 ? (
              <div className='flex items-center gap-3 border border-dashed border-studio-line bg-studio-hover px-4 py-3'>
                <CheckCircle2 className='size-5 shrink-0 text-studio-ink' aria-hidden='true' />
                <div>
                  <h3 className='text-sm font-bold text-studio-ink'>{copy('queueEmptyTitle')}</h3>
                  <p className='text-sm text-studio-ink-muted'>{copy('queueEmptyBody')}</p>
                </div>
              </div>
            ) : (
              groupedQueue.map(({ entryId, items }) => {
                const primaryItem = items[0];
                const blockedChapter = lowestBlockedChapter(primaryItem);
                const entity = entities.find((candidate) => candidate.id === entryId);
                const needsRework = items.some(
                  (item) => item.isPriorityRework || item.reviewStatus === 'ReworkRequired',
                );
                return (
                  <article
                    key={entryId}
                    className={`flex items-center gap-3 border p-2 ${needsRework ? 'border-studio-danger bg-studio-paper-pure' : 'border-studio-line bg-studio-paper-pure'}`}
                  >
                    <div className='flex size-16 shrink-0 items-center justify-center overflow-hidden border border-studio-line bg-studio-hover'>
                      {entity?.imageUrl ? (
                        <AuthenticatedImage
                          src={entity.imageUrl}
                          alt={primaryItem.name}
                          className='h-full w-full object-contain'
                        />
                      ) : (
                        <ImageIcon className='size-6 text-studio-ink-subtle' aria-hidden='true' />
                      )}
                    </div>
                    <div className='min-w-0 flex-1'>
                      <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
                        <h3 className='text-base font-bold text-studio-ink'>{primaryItem.name}</h3>
                        {needsRework && (
                          <Badge
                            tone='danger'
                            appearance='solid'
                            size='sm'
                            icon={<AlertTriangle aria-hidden='true' />}
                            data-testid={`queue-priority-rework-${primaryItem.revisionId || entryId}`}
                          >
                            {t('bible.view.queuePriorityRework')}
                          </Badge>
                        )}
                        {items.map((item) => (
                          <Badge
                            key={item.revisionId}
                            size='sm'
                            tone={
                              item.isPriorityRework || item.reviewStatus === 'ReworkRequired'
                                ? 'danger'
                                : 'neutral'
                            }
                          >
                            {item.variantLabel || item.stageName || copy('defaultVariant')}
                            {item.versionNumber ? ` · v${item.versionNumber}` : ''}
                            {item.assignedArtistName && (
                              <span
                                className='ml-1 font-normal text-studio-ink-muted'
                                data-testid={`queue-assignee-${item.revisionId || entryId}`}
                              >
                                ·{' '}
                                {t('bible.assignDesign.assigneeChip', {
                                  name: item.assignedArtistName,
                                })}
                                {item.assignmentDueDate
                                  ? ` · ${t('bible.assignDesign.dueChip', { due: formatDueDate(item.assignmentDueDate) })}`
                                  : ''}
                              </span>
                            )}
                          </Badge>
                        ))}
                        {blockedChapter !== null ? (
                          <Badge
                            tone='warning'
                            size='sm'
                            data-testid={`queue-blocks-chapter-${entryId}`}
                          >
                            {t('bible.view.queueBlocksChapter', {
                              chapter: formatChapterNumber(blockedChapter),
                            })}
                          </Badge>
                        ) : null}
                      </div>
                      {primaryItem.reworkFeedback && (
                        <p className='mt-1 line-clamp-1 text-sm text-studio-danger'>
                          {copy('feedbackPrefix')} “{primaryItem.reworkFeedback}”
                        </p>
                      )}
                    </div>
                    {entity && (
                      <button
                        type='button'
                        onClick={() => onOpenEntity(entity, primaryItem.revisionId)}
                        className='inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 bg-studio-action px-3.5 py-1.5 text-xs font-bold text-studio-accent-ink transition-colors hover:bg-studio-action-hover'
                        data-testid={`open-concept-${entryId}`}
                      >
                        {role === 'artist' ? (
                          <PenTool className='size-3.5' aria-hidden='true' />
                        ) : (
                          <BookOpen className='size-3.5' aria-hidden='true' />
                        )}
                        {role === 'artist' ? copy('designNow') : copy('openBrief')}
                      </button>
                    )}
                  </article>
                );
              })
            )}
          </div>
          <ul
            className='grid grid-cols-3 gap-2 lg:w-[26rem]'
            aria-label={copy('summaryAria')}
            data-testid='bible-work-strip'
          >
            {tiles.map((tile) => (
              <li
                key={tile.key}
                className={`flex h-16 flex-col justify-center border bg-studio-paper-pure px-3 ${tile.tone}`}
              >
                <span className='text-2xl font-bold leading-none tabular-nums'>{tile.count}</span>
                <span className='mt-1 truncate text-xs font-semibold text-studio-ink-muted'>
                  {tile.text.replace(String(tile.count), '').trim()}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className={cardClass}>
        <div className={`${headClass} justify-between`}>
          <h2 className='text-base font-bold text-studio-ink'>{copy('libraryTitle')}</h2>
          <span className='text-xs font-semibold text-studio-ink-muted'>
            {copy('libraryCount', { count: referenceEntities.length })}
          </span>
        </div>

        {referenceEntities.length === 0 ? (
          <div className='m-3 border border-dashed border-studio-line bg-studio-hover px-6 py-10 text-center text-sm text-studio-ink-muted'>
            {copy('libraryEmpty')}
          </div>
        ) : (
          <div className='grid grid-cols-[repeat(auto-fill,minmax(min(100%,12rem),1fr))] gap-3 p-3'>
            {referenceEntities.map((entity) => {
              const CategoryIcon = categoryIcon(entity.category);
              const revision = rawEntries[entity.id]?.effectiveRevision;
              const status = revision?.reviewStatus;
              const variants = variantCount(entity.id);
              return (
                <button
                  type='button'
                  key={entity.id}
                  onClick={() => onOpenEntity(entity)}
                  data-testid={
                    role !== 'artist'
                      ? `bible-card-${entity.id}`
                      : `artist-bible-entry-${entity.id}`
                  }
                  className='group flex cursor-pointer flex-col overflow-hidden border border-studio-line bg-studio-paper-pure text-left transition-colors hover:border-studio-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-accent'
                >
                  <span className='relative flex h-44 items-center justify-center border-b border-studio-line-soft bg-studio-hover p-2'>
                    {entity.imageUrl ? (
                      <AuthenticatedImage
                        src={entity.imageUrl}
                        alt={entity.name}
                        className='h-full w-full object-contain'
                      />
                    ) : (
                      <CategoryIcon className='size-10 text-studio-ink-subtle' aria-hidden='true' />
                    )}
                    <span
                      className={`absolute right-2 top-2 px-2 py-0.5 text-xs font-bold ${STATUS_SOLID[status ?? 'Draft']}`}
                      data-testid={`bible-card-status-${entity.id}`}
                    >
                      {statusLabel(status)}
                    </span>
                  </span>
                  <span className='flex flex-1 flex-col gap-1.5 px-3 py-2.5'>
                    <span className='flex items-center justify-between gap-2'>
                      <span className='truncate text-base font-bold text-studio-ink'>
                        {entity.name}
                      </span>
                      <ArrowRight
                        className='size-4 shrink-0 text-studio-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-studio-accent-text'
                        aria-hidden='true'
                      />
                    </span>
                    {revision?.stageName || variants > 1 || entity.latestDraftVersionNumber ? (
                      <span className='flex flex-wrap items-center gap-1.5 text-xs text-studio-ink-muted'>
                        {revision?.stageName ? (
                          <span
                            className='truncate max-w-full font-medium'
                            data-testid={`bible-card-variant-${entity.id}`}
                          >
                            {revision.stageName}
                          </span>
                        ) : null}
                        {variants > 1 ? (
                          <span className='text-studio-ink-subtle'>
                            {revision?.stageName ? '· ' : ''}
                            {copy('variantCount', { count: variants })}
                          </span>
                        ) : null}
                        {entity.latestDraftVersionNumber ? (
                          <Badge
                            tone='warning'
                            size='sm'
                            data-testid={`pending-draft-badge-${entity.id}`}
                          >
                            {t('bible.view.pendingDraftBadge', {
                              n: entity.latestDraftVersionNumber,
                            })}
                          </Badge>
                        ) : null}
                      </span>
                    ) : null}
                  </span>
                </button>
              );
            })}
            {referenceEntities.length < LIBRARY_MIN && (
              <div
                className='flex min-h-56 flex-col items-center justify-center gap-2 border border-dashed border-studio-line bg-studio-hover p-4 text-center text-sm text-studio-ink-muted'
                data-testid='bible-library-hint'
              >
                <Plus className='size-6 text-studio-ink-subtle' aria-hidden='true' />
                {copy('libraryHint')}
              </div>
            )}
          </div>
        )}
      </section>
      {canAssign && seriesId && (
        <BibleAssignDesignModal
          isOpen={assignOpen}
          seriesId={seriesId}
          items={designQueue}
          onClose={() => setAssignOpen(false)}
          onAssigned={() => {
            setAssignOpen(false);
            onDesignAssigned?.();
          }}
        />
      )}
    </div>
  );
};
