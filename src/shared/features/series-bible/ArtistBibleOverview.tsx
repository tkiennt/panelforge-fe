import React, { useMemo } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ImageIcon,
  MapPin,
  Palette,
  PenTool,
  ShieldCheck,
  User,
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
import { StatusBadge } from '@/shared/ui';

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
}

const cardClass = 'flex min-w-0 flex-col rounded-xl border border-stone-300/80 bg-white shadow-sm';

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
}) => {
  const { t } = useTranslation();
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
  const stripTone = hasRework
    ? 'border-rose-300 bg-rose-50'
    : summary.todo > 0
      ? 'border-orange-300 bg-orange-50'
      : 'border-emerald-300 bg-emerald-50';
  const variantCount = (entryId: string) =>
    new Set(
      designQueue
        .filter((item) => item.entryId === entryId)
        .map((item) => item.variantLabel || item.stageName || ''),
    ).size;

  return (
    <div className='space-y-6' data-testid={`${role}-bible-overview`}>
      <section className={cardClass}>
        <div
          className={`flex flex-col gap-2 rounded-t-xl border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${stripTone}`}
          aria-label={copy('summaryAria')}
          data-testid='bible-work-strip'
        >
          <h2 className='flex items-center gap-2 text-base font-bold text-stone-900'>
            <Palette className='size-4 text-orange-600' aria-hidden='true' />
            {copy('queueTitle')}
          </h2>
          <p className='flex flex-wrap items-center gap-x-1.5 text-sm font-semibold text-stone-800'>
            <span className='tabular-nums'>{copy('todoCompact', { count: summary.todo })}</span>
            <span aria-hidden='true' className='text-stone-500'>
              ·
            </span>
            <span className='tabular-nums'>{copy('reviewCompact', { count: summary.review })}</span>
            <span aria-hidden='true' className='text-stone-500'>
              ·
            </span>
            <span className='tabular-nums'>{copy('canonCompact', { count: stats.locked })}</span>
          </p>
        </div>

        <div className='p-3'>
          {groupedQueue.length === 0 ? (
            <div className='flex items-center gap-3 rounded-lg border border-dashed border-stone-300 bg-stone-50 px-4 py-4'>
              <CheckCircle2 className='size-6 shrink-0 text-emerald-600' aria-hidden='true' />
              <div>
                <h3 className='text-sm font-bold text-stone-900'>{copy('queueEmptyTitle')}</h3>
                <p className='text-sm text-stone-600'>{copy('queueEmptyBody')}</p>
              </div>
            </div>
          ) : (
            <div className='grid grid-cols-1 gap-3 xl:grid-cols-2'>
              {groupedQueue.map(({ entryId, items }) => {
                const primaryItem = items[0];
                const entity = entities.find((candidate) => candidate.id === entryId);
                const needsRework = items.some(
                  (item) => item.isPriorityRework || item.reviewStatus === 'ReworkRequired',
                );
                return (
                  <article
                    key={entryId}
                    className={`flex gap-3 rounded-lg border p-2.5 ${needsRework ? 'border-rose-300 bg-rose-50/60' : 'border-stone-300/80 bg-white'}`}
                  >
                    <div className='flex h-32 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-stone-300 bg-stone-100'>
                      {entity?.imageUrl ? (
                        <AuthenticatedImage
                          src={entity.imageUrl}
                          alt={primaryItem.name}
                          className='h-full w-full object-cover'
                        />
                      ) : (
                        <ImageIcon className='size-7 text-stone-400' aria-hidden='true' />
                      )}
                    </div>
                    <div className='flex min-w-0 flex-1 flex-col'>
                      <div className='flex flex-wrap items-center gap-2'>
                        <h3 className='text-base font-bold text-stone-900'>{primaryItem.name}</h3>
                        {needsRework && (
                          <span
                            className='inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-800'
                            data-testid={`queue-priority-rework-${primaryItem.revisionId || entryId}`}
                          >
                            <AlertTriangle className='size-3.5' aria-hidden='true' />
                            {t('bible.view.queuePriorityRework')}
                          </span>
                        )}
                      </div>
                      <div
                        className='mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-stone-700'
                        aria-label={t('bible.detailModal.characterErasTitle')}
                      >
                        {items.map((item) => (
                          <span
                            key={item.revisionId}
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold ${
                              item.isPriorityRework || item.reviewStatus === 'ReworkRequired'
                                ? 'border-rose-300 bg-white text-rose-800'
                                : 'border-stone-300 bg-stone-50 text-stone-800'
                            }`}
                          >
                            {item.variantLabel || item.stageName || copy('defaultVariant')}
                            {item.versionNumber ? ` · v${item.versionNumber}` : ''}
                          </span>
                        ))}
                        {primaryItem.waitingChapterNumbers?.length ? (
                          <span className='rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-semibold text-amber-800'>
                            {t('bible.view.queueWaitingChapters', {
                              chapters: primaryItem.waitingChapterNumbers.join(', '),
                            })}
                          </span>
                        ) : null}
                      </div>
                      {primaryItem.reworkFeedback && (
                        <p className='mt-1.5 line-clamp-2 text-sm leading-relaxed text-rose-800'>
                          {copy('feedbackPrefix')} “{primaryItem.reworkFeedback}”
                        </p>
                      )}
                      {entity && (
                        <button
                          type='button'
                          onClick={() => onOpenEntity(entity, primaryItem.revisionId)}
                          className='mt-auto inline-flex w-fit items-center justify-center gap-1.5 self-end rounded-full bg-orange-600 px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-orange-700'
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
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <section className='space-y-3'>
        <div className='flex items-end justify-between gap-2'>
          <h2 className='text-lg font-bold text-stone-900'>{copy('libraryTitle')}</h2>
          <span className='text-xs font-semibold text-stone-600'>
            {copy('libraryCount', { count: referenceEntities.length })}
          </span>
        </div>

        {referenceEntities.length === 0 ? (
          <div className='rounded-xl border border-dashed border-stone-300 bg-white px-6 py-10 text-center text-sm text-stone-600'>
            {copy('libraryEmpty')}
          </div>
        ) : (
          <div className='grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5'>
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
                  className='group relative flex aspect-[3/4] flex-col overflow-hidden rounded-xl border border-stone-300/80 bg-stone-100 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-orange-400 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500'
                >
                  {entity.imageUrl ? (
                    <AuthenticatedImage
                      src={entity.imageUrl}
                      alt={entity.name}
                      className='absolute inset-0 h-full w-full object-cover'
                    />
                  ) : (
                    <span className='absolute inset-0 flex items-center justify-center'>
                      <CategoryIcon className='size-10 text-stone-400' aria-hidden='true' />
                    </span>
                  )}
                  <span className='absolute right-2 top-2'>
                    <StatusBadge
                      kind='bibleReview'
                      status={status ?? 'Draft'}
                      label={statusLabel(status)}
                    />
                  </span>
                  <span className='relative mt-auto space-y-1 bg-gradient-to-t from-stone-950/90 via-stone-950/70 to-transparent px-3 pb-2.5 pt-8'>
                    <span className='block truncate text-base font-bold text-white'>
                      {entity.name}
                    </span>
                    <span className='flex flex-wrap gap-1'>
                      {revision?.stageName ? (
                        <span
                          className='inline-flex max-w-full rounded-full bg-white/90 px-2 py-0.5 text-xs font-semibold text-stone-900'
                          data-testid={`bible-card-variant-${entity.id}`}
                        >
                          <span className='truncate'>{revision.stageName}</span>
                        </span>
                      ) : null}
                      {variants > 1 ? (
                        <span className='rounded-full bg-white/90 px-2 py-0.5 text-xs font-semibold text-stone-900'>
                          {copy('variantCount', { count: variants })}
                        </span>
                      ) : null}
                      {entity.latestDraftVersionNumber ? (
                        <span
                          className='rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900'
                          data-testid={`pending-draft-badge-${entity.id}`}
                        >
                          {t('bible.view.pendingDraftBadge', {
                            n: entity.latestDraftVersionNumber,
                          })}
                        </span>
                      ) : null}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
