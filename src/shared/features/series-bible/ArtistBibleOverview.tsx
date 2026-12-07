import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ImageIcon,
  MapPin,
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
import { Button } from '@/shared/ui';
import { BibleAssignDesignModal, formatDueDate } from './BibleDesignAssignment';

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

const cardClass =
  'flex min-w-0 flex-col rounded-xl border border-studio-line/80 bg-studio-paper-pure shadow-sm';

const headClass =
  'relative flex items-center gap-1.5 rounded-t-xl border-b border-studio-line-soft px-4 py-3 text-base font-bold text-studio-ink before:absolute before:inset-y-2.5 before:left-0 before:w-1 before:rounded-r before:bg-orange-500';

/** Nhãn trạng thái nền đặc, đặt trên ảnh tối cho rõ. */
const STATUS_SOLID: Record<BibleReviewStatus, string> = {
  CanonLocked: 'bg-emerald-600 text-white',
  ConceptSubmitted: 'bg-amber-400 text-stone-950',
  ReworkRequired: 'bg-rose-600 text-white',
  Draft: 'bg-studio-hover text-studio-ink',
};

const categoryIcon = (category: BibleEntity['category']) => {
  if (category === 'characters') return User;
  if (category === 'locations') return MapPin;
  if (category === 'terminology') return Wrench;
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

    return Array.from(groups.entries()).map(([entryId, items]) => ({
      entryId,
      items: [...items].sort((a, b) => {
        const aUrgent = a.isPriorityRework || a.reviewStatus === 'ReworkRequired' ? 1 : 0;
        const bUrgent = b.isPriorityRework || b.reviewStatus === 'ReworkRequired' ? 1 : 0;
        return bUrgent - aUrgent;
      }),
    }));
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
        ? 'border-rose-300 bg-rose-100 text-rose-900'
        : 'border-studio-accent-border bg-orange-100 text-orange-900',
    },
    {
      key: 'review',
      text: copy('reviewCompact', { count: summary.review }),
      count: summary.review,
      tone: 'border-amber-300 bg-amber-100 text-amber-900',
    },
    {
      key: 'canon',
      text: copy('canonCompact', { count: stats.locked }),
      count: stats.locked,
      tone: 'border-emerald-300 bg-emerald-100 text-emerald-900',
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
          <Palette className='size-4 text-orange-600' aria-hidden='true' />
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
              <div className='flex items-center gap-3 rounded-lg border border-dashed border-studio-line bg-studio-paper-warm px-4 py-3'>
                <CheckCircle2 className='size-5 shrink-0 text-emerald-600' aria-hidden='true' />
                <div>
                  <h3 className='text-sm font-bold text-studio-ink'>{copy('queueEmptyTitle')}</h3>
                  <p className='text-sm text-studio-ink-muted'>{copy('queueEmptyBody')}</p>
                </div>
              </div>
            ) : (
              groupedQueue.map(({ entryId, items }) => {
                const primaryItem = items[0];
                const entity = entities.find((candidate) => candidate.id === entryId);
                const needsRework = items.some(
                  (item) => item.isPriorityRework || item.reviewStatus === 'ReworkRequired',
                );
                return (
                  <article
                    key={entryId}
                    className={`flex items-center gap-3 rounded-lg border p-2 ${needsRework ? 'border-rose-300 bg-rose-50' : 'border-studio-line bg-studio-paper-warm'}`}
                  >
                    <div className='flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-stone-700 bg-stone-800'>
                      {entity?.imageUrl ? (
                        <AuthenticatedImage
                          src={entity.imageUrl}
                          alt={primaryItem.name}
                          className='h-full w-full object-contain'
                        />
                      ) : (
                        <ImageIcon className='size-6 text-studio-ink-faint' aria-hidden='true' />
                      )}
                    </div>
                    <div className='min-w-0 flex-1'>
                      <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
                        <h3 className='text-base font-bold text-studio-ink'>{primaryItem.name}</h3>
                        {needsRework && (
                          <span
                            className='inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-xs font-semibold text-white'
                            data-testid={`queue-priority-rework-${primaryItem.revisionId || entryId}`}
                          >
                            <AlertTriangle className='size-3.5' aria-hidden='true' />
                            {t('bible.view.queuePriorityRework')}
                          </span>
                        )}
                        {items.map((item) => (
                          <span
                            key={item.revisionId}
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${
                              item.isPriorityRework || item.reviewStatus === 'ReworkRequired'
                                ? 'border-rose-300 bg-studio-paper-pure text-rose-800'
                                : 'border-studio-line bg-studio-paper-pure text-studio-ink'
                            }`}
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
                          </span>
                        ))}
                        {primaryItem.waitingChapterNumbers?.length ? (
                          <span className='rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900'>
                            {t('bible.view.queueWaitingChapters', {
                              chapters: primaryItem.waitingChapterNumbers.join(', '),
                            })}
                          </span>
                        ) : null}
                      </div>
                      {primaryItem.reworkFeedback && (
                        <p className='mt-1 line-clamp-1 text-sm text-rose-800'>
                          {copy('feedbackPrefix')} “{primaryItem.reworkFeedback}”
                        </p>
                      )}
                    </div>
                    {entity && (
                      <button
                        type='button'
                        onClick={() => onOpenEntity(entity, primaryItem.revisionId)}
                        className='inline-flex shrink-0 items-center gap-1.5 rounded-full bg-orange-600 px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-orange-700'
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
                className={`flex h-16 flex-col justify-center rounded-lg border px-3 ${tile.tone}`}
              >
                <span className='text-2xl font-bold leading-none tabular-nums'>{tile.count}</span>
                <span className='mt-1 truncate text-xs font-semibold'>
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
          <div className='m-3 rounded-lg border border-dashed border-studio-line bg-studio-paper-warm px-6 py-10 text-center text-sm text-studio-ink-muted'>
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
                  className='group flex flex-col overflow-hidden rounded-xl border border-studio-line bg-studio-paper-pure text-left shadow-sm transition hover:-translate-y-0.5 hover:border-orange-400 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500'
                >
                  <span className='relative flex h-44 items-center justify-center border-b border-stone-700 bg-stone-800 p-2'>
                    {entity.imageUrl ? (
                      <AuthenticatedImage
                        src={entity.imageUrl}
                        alt={entity.name}
                        className='h-full w-full rounded object-contain'
                      />
                    ) : (
                      <CategoryIcon className='size-10 text-studio-ink-subtle' aria-hidden='true' />
                    )}
                    <span
                      className={`absolute right-2 top-2 rounded-full px-2 py-0.5 text-xs font-bold shadow-sm ${STATUS_SOLID[status ?? 'Draft']}`}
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
                        className='size-4 shrink-0 text-studio-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-orange-600'
                        aria-hidden='true'
                      />
                    </span>
                    {revision?.stageName || variants > 1 || entity.latestDraftVersionNumber ? (
                      <span className='flex flex-wrap gap-1'>
                        {revision?.stageName ? (
                          <span
                            className='inline-flex max-w-full rounded-full border border-studio-line bg-studio-paper-warm px-2 py-0.5 text-xs font-semibold text-studio-ink'
                            data-testid={`bible-card-variant-${entity.id}`}
                          >
                            <span className='truncate'>{revision.stageName}</span>
                          </span>
                        ) : null}
                        {variants > 1 ? (
                          <span className='rounded-full border border-studio-line bg-studio-paper-warm px-2 py-0.5 text-xs font-semibold text-studio-ink'>
                            {copy('variantCount', { count: variants })}
                          </span>
                        ) : null}
                        {entity.latestDraftVersionNumber ? (
                          <span
                            className='rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900'
                            data-testid={`pending-draft-badge-${entity.id}`}
                          >
                            {t('bible.view.pendingDraftBadge', {
                              n: entity.latestDraftVersionNumber,
                            })}
                          </span>
                        ) : null}
                      </span>
                    ) : null}
                  </span>
                </button>
              );
            })}
            {referenceEntities.length < LIBRARY_MIN && (
              <div
                className='flex min-h-56 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-studio-line bg-studio-paper-warm p-4 text-center text-sm text-studio-ink-muted'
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
