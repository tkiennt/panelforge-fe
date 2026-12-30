import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { BookOpen, ImagePlus, Plus, X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Alert, Badge, Button, EmptyState, IconButton, Pressable, Skeleton } from '@/shared/ui';
import type { BibleEntity } from '@/types';
import {
  bibleService,
  type BibleDesignQueueItemDto,
  type BibleEntryDto,
  type BibleEntryRevisionDto,
} from '@/services/bible.service';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';
import type { BibleCategoryKey } from '@/shared/features/production/bibleCategory';
import { getBibleRevisionPreview } from './bibleRevisionPreview';
import { getRevisionVariantLabel } from './revisionVariants';
import { BibleOverviewEntryCard } from './BibleOverviewEntryCard';
import { BibleOverviewQuickFilters, indexBibleDesignQueue } from './BibleOverviewQuickFilters';
import {
  BibleOverviewStatusBadge,
  getBibleEntryOverviewStatuses,
  getBibleOverviewStatus,
} from './BibleOverviewStatuses';
import {
  BIBLE_CATEGORIES,
  BibleOverviewToolbar,
  BibleWaitingNotice,
  readBibleCategory,
  readBibleStatus,
  type BibleCategoryFilter,
} from './BibleOverviewToolbar';

export interface ProducerBibleChapterRef {
  id: string;
  chapterNumber: number;
  title?: string;
}

export interface ProducerBibleLayoutProps {
  entities: BibleEntity[];
  rawEntries: Record<string, BibleEntryDto>;
  chapters?: ProducerBibleChapterRef[];
  designQueue?: readonly BibleDesignQueueItemDto[];
  loading?: boolean;
  /** Chỉ truyền khi người xem được soạn Bible (Writer của Series); bỏ trống thì ẩn nút. */
  onAddEntity?: () => void;
  onAddEra?: (entity: BibleEntity) => void;
  onOpenDetail?: (entity: BibleEntity, revisionId?: string) => void;
}

function getCategoryFromEntity(e: BibleEntity, raw?: BibleEntryDto): BibleCategoryKey {
  const cat = String(raw?.category || e.category || '').toLowerCase();
  if (cat.includes('char')) return 'char';
  if (cat.includes('loc')) return 'loc';
  if (cat.includes('prop')) return 'prop';
  if (cat.includes('term')) return 'term';
  if (cat.includes('style') || cat.includes('rule')) return 'style';
  if (cat.includes('plot') || cat.includes('fact')) return 'plot';
  return 'char';
}

function parseDetails(rawJson?: string | null): Record<string, any> {
  if (!rawJson) return {};
  try {
    return JSON.parse(rawJson);
  } catch {
    return {};
  }
}

/** Số khung hiện sẵn ở mục "Xuất hiện trong kịch bản". */
const USAGE_PREVIEW = 8;

export const ProducerBibleLayout: React.FC<ProducerBibleLayoutProps> = ({
  entities,
  rawEntries,
  chapters = [],
  designQueue,
  loading = false,
  onAddEntity,
  onAddEra,
  onOpenDetail,
}) => {
  const { t } = useTranslation('production');
  const [searchParams, setSearchParams] = useSearchParams();
  const { seriesId } = useParams();

  const urlEntryId = searchParams.get('entry');
  const urlEraIndex = searchParams.get('era');
  const selectedEraIdx = urlEraIndex === null ? null : Number(urlEraIndex);
  const activeCat = readBibleCategory(searchParams.get('cat'));
  const activeStatus = readBibleStatus(searchParams.get('status'));

  const getChapterDisplay = useCallback(
    (chapterId?: string | null) => {
      if (!chapterId) return t('producer.bible.allSeries', 'Toàn Series');
      const found = chapters.find((c) => c.id === chapterId);
      return found ? `Ch.${found.chapterNumber}` : t('producer.bible.chapterSingle', 'Chương');
    },
    [chapters, t],
  );

  const categoryOf = useCallback(
    (entry: BibleEntity) => getCategoryFromEntity(entry, rawEntries[entry.id]),
    [rawEntries],
  );
  const queueByEntry = useMemo(() => indexBibleDesignQueue(designQueue ?? []), [designQueue]);

  const entryStatuses = useMemo(() => {
    return new Map(
      entities.map((entry) => [
        entry.id,
        getBibleEntryOverviewStatuses(rawEntries[entry.id], queueByEntry.get(entry.id)),
      ]),
    );
  }, [entities, rawEntries, queueByEntry]);
  const categoryCounts = useMemo(() => {
    const counts = Object.fromEntries(
      BIBLE_CATEGORIES.map((key) => [key, { total: 0, pending: 0 }]),
    ) as Record<BibleCategoryKey, { total: number; pending: number }>;
    for (const entry of entities) {
      const count = counts[categoryOf(entry)];
      const statuses = entryStatuses.get(entry.id);
      count.total++;
      if (statuses?.includes('ConceptSubmitted') || statuses?.includes('ReworkRequired')) {
        count.pending++;
      }
    }
    return counts;
  }, [entities, entryStatuses, categoryOf]);

  /** Đổi bộ lọc thì đóng mục đang mở nếu nó không còn trong danh sách. */
  const setFilter = (patch: { cat?: BibleCategoryFilter; status?: string | null }) => {
    const next = new URLSearchParams(searchParams);
    if (patch.cat) {
      if (patch.cat === 'all') next.delete('cat');
      else next.set('cat', patch.cat);
    }
    if (patch.status !== undefined) {
      if (patch.status) next.set('status', patch.status);
      else next.delete('status');
    }
    next.delete('entry');
    next.delete('era');
    next.delete('rev');
    setSearchParams(next, { replace: true });
  };

  // Get active items list
  const search = searchParams.get('search') ?? '';
  const setSearch = (value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set('search', value);
    else next.delete('search');
    setSearchParams(next, { replace: true });
  };
  const categoryItems = useMemo(
    () =>
      activeCat === 'all' ? entities : entities.filter((entry) => categoryOf(entry) === activeCat),
    [entities, categoryOf, activeCat],
  );
  const needle = search.trim().toLocaleLowerCase();
  const searchedItems = useMemo(
    () =>
      categoryItems.filter(
        (entity) =>
          `${entity.name} ${entity.code}`.toLocaleLowerCase().includes(needle) &&
          (!activeStatus || entryStatuses.get(entity.id)?.includes(activeStatus)),
      ),
    [categoryItems, needle, activeStatus, entryStatuses],
  );
  const waitingByEntry = useMemo(
    () =>
      indexBibleDesignQueue(
        (designQueue ?? []).filter((item) => item.waitingChapterNumbers?.length),
      ),
    [designQueue],
  );
  const waitingItems = useMemo(
    () => searchedItems.filter((entry) => waitingByEntry.has(entry.id)),
    [searchedItems, waitingByEntry],
  );
  const queueFilter = designQueue && searchParams.get('queue') === 'chapters' ? 'chapters' : 'all';
  const currentItems = queueFilter === 'chapters' ? waitingItems : searchedItems;

  const selectedItem = currentItems.find((entry) => entry.id === urlEntryId);

  const selectedCategory = selectedItem && categoryOf(selectedItem);
  const selectedRaw = selectedItem ? rawEntries[selectedItem.id] : null;
  const ownsSelection = selectedItem?.id === urlEntryId;
  const explicitRevisionId = ownsSelection ? searchParams.get('rev') : null;
  const waitingRevisionId =
    selectedItem && queueFilter === 'chapters' && (!ownsSelection || urlEraIndex === null)
      ? waitingByEntry.get(selectedItem.id)?.[0]?.revisionId
      : undefined;
  const requestedRevisionId = explicitRevisionId ?? waitingRevisionId;
  const knownRevision = [selectedRaw?.effectiveRevision, selectedRaw?.pendingReviewRevision].find(
    (revision) => revision?.id === requestedRevisionId,
  );
  const historyEntryId = selectedItem?.id;
  const [linkedRevision, setLinkedRevision] = useState<{
    entryId: string;
    revisionId: string;
    revision?: BibleEntryRevisionDto;
  }>();
  useEffect(() => {
    if (!requestedRevisionId || knownRevision || !seriesId || !historyEntryId) return;
    let active = true;
    void bibleService
      .getEntryHistory(seriesId, historyEntryId)
      .then((history) => history.find((revision) => revision.id === requestedRevisionId))
      .catch(() => undefined)
      .then((revision) => {
        if (active)
          setLinkedRevision({ entryId: historyEntryId, revisionId: requestedRevisionId, revision });
      });
    return () => {
      active = false;
    };
  }, [requestedRevisionId, knownRevision, seriesId, historyEntryId]);
  const linkedResult =
    linkedRevision?.entryId === historyEntryId && linkedRevision?.revisionId === requestedRevisionId
      ? linkedRevision
      : undefined;
  const revisionFromLink = knownRevision ?? linkedResult?.revision;
  const awaitingLink = Boolean(
    requestedRevisionId && !revisionFromLink && !linkedResult && seriesId,
  );

  // For character, extract eras without any `as any`
  const characterEras: Array<{
    index: number;
    name: string;
    range: string;
    revision: BibleEntryRevisionDto | null;
    imageUrl?: string | null;
  }> = useMemo(() => {
    if (!selectedItem || selectedCategory !== 'char') return [];

    const list: Array<{
      index: number;
      name: string;
      range: string;
      revision: BibleEntryRevisionDto | null;
      imageUrl?: string | null;
    }> = [];

    if (selectedRaw?.effectiveRevision || selectedRaw?.pendingReviewRevision) {
      if (selectedRaw.effectiveRevision) {
        const eff = selectedRaw.effectiveRevision;
        const details = parseDetails(eff.snapshotJson);
        const stage = eff.stageName || details.stageName || `v${eff.versionNumber || 1}`;
        const range = details.chapterRange || getChapterDisplay(eff.associatedChapterId);
        list.push({
          index: 0,
          name: stage,
          range,
          revision: eff,
          imageUrl: eff.conceptImageUrl || eff.referenceImageUrl || null,
        });
      }
      if (
        selectedRaw.pendingReviewRevision &&
        selectedRaw.pendingReviewRevision.id !== selectedRaw.effectiveRevision?.id
      ) {
        const pnd = selectedRaw.pendingReviewRevision;
        const details = parseDetails(pnd.snapshotJson);
        const stage = pnd.stageName || details.stageName || `v${pnd.versionNumber || 2}`;
        const range = details.chapterRange || getChapterDisplay(pnd.associatedChapterId);
        list.push({
          index: list.length,
          name: stage,
          range,
          revision: pnd,
          imageUrl: pnd.conceptImageUrl || pnd.referenceImageUrl || null,
        });
      }
    } else if (selectedItem.revisions && selectedItem.revisions.length > 0) {
      selectedItem.revisions.forEach((r, idx) => {
        const details = parseDetails(r.details);
        const stage = r.stageName || details.stageName || `v${r.version || idx + 1}`;
        const range = details.chapterRange || t('producer.bible.allSeries', 'Toàn Series');
        list.push({
          index: idx,
          name: stage,
          range,
          revision: null,
          imageUrl: null,
        });
      });
    }

    if (revisionFromLink && !list.some((era) => era.revision?.id === revisionFromLink.id)) {
      list.push({
        index: list.length,
        name: getRevisionVariantLabel(revisionFromLink),
        range: getChapterDisplay(revisionFromLink.associatedChapterId),
        revision: revisionFromLink,
      });
    }

    if (list.length === 0) {
      return [
        {
          index: 0,
          name: t('producer.bible.priorityStandard', 'Chuẩn'),
          range: t('producer.bible.allSeries', 'Toàn Series'),
          revision: null,
          imageUrl: selectedRaw?.referenceImageUrl || selectedItem.imageUrl,
        },
      ];
    }

    return list;
  }, [selectedItem, selectedCategory, selectedRaw, revisionFromLink, getChapterDisplay, t]);

  // Active era for character: default = era cuối (last era)
  const currentEra = useMemo(() => {
    if (characterEras.length === 0) return null;
    const linkedEra =
      revisionFromLink && characterEras.find((era) => era.revision?.id === revisionFromLink.id);
    if (linkedEra) return linkedEra;
    if (
      ownsSelection &&
      selectedEraIdx !== null &&
      selectedEraIdx >= 0 &&
      selectedEraIdx < characterEras.length
    ) {
      return characterEras[selectedEraIdx];
    }
    return characterEras[characterEras.length - 1];
  }, [characterEras, selectedEraIdx, revisionFromLink, ownsSelection]);

  // Handle entity selection
  const handleSelectItem = (item: BibleEntity) => {
    const next = new URLSearchParams(searchParams);
    next.set('entry', item.id);
    next.delete('era');
    next.delete('rev');
    setSearchParams(next);
  };

  // Handle era selection
  const handleSelectEra = (idx: number) => {
    const next = new URLSearchParams(searchParams);
    next.set('era', String(idx));
    const revision = characterEras[idx]?.revision;
    if (revision) next.set('rev', revision.id);
    else next.delete('rev');
    setSearchParams(next);
  };

  const selectedDetails = parseDetails(selectedRaw?.detailsJson);
  const selectedRevision =
    revisionFromLink ??
    (selectedCategory === 'char'
      ? currentEra?.revision
      : (selectedRaw?.effectiveRevision ?? selectedRaw?.pendingReviewRevision));
  const preview = selectedRaw ? getBibleRevisionPreview(selectedRaw, selectedRevision) : null;
  const previewImage = preview ? preview.imageUrl : selectedItem?.imageUrl;
  const closeEntry = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('entry');
    next.delete('era');
    next.delete('rev');
    setSearchParams(next);
  };
  const setQueueFilter = (filter: string) => {
    if (filter === queueFilter) return;
    const next = new URLSearchParams(searchParams);
    if (filter === 'chapters') next.set('queue', filter);
    else next.delete('queue');
    if (selectedItem && (filter === 'all' || waitingByEntry.has(selectedItem.id))) {
      next.set('entry', selectedItem.id);
    } else {
      next.delete('entry');
    }
    if (next.get('entry') !== urlEntryId) {
      next.delete('era');
      next.delete('rev');
    }
    setSearchParams(next, { replace: true });
  };

  const isCharacter = selectedCategory === 'char';
  const selectedQueue = selectedItem ? (queueByEntry.get(selectedItem.id) ?? []) : [];
  const panelUsages =
    selectedQueue.find((item) => item.revisionId === selectedRevision?.id)?.panelUsages ??
    selectedQueue.find((item) => item.panelUsages?.length)?.panelUsages ??
    [];
  const usedIn = Array.isArray(selectedDetails.chapters)
    ? selectedDetails.chapters.map((n: number) => `Ch.${n}`).join(', ')
    : t('producer.bible.allSeries');
  const rows: [label: string, value: React.ReactNode][] = !selectedItem
    ? []
    : isCharacter
      ? [
          [t('producer.bible.applyScope'), currentEra?.range || t('producer.bible.allSeries')],
          [
            t('producer.bible.appearance'),
            selectedDetails.appearance ||
              (preview ? preview.description : selectedItem.description) ||
              t('producer.bible.appearanceEmpty'),
          ],
          [
            t('producer.bible.personality'),
            selectedDetails.personality ||
              preview?.artistNotes ||
              t('producer.bible.personalityEmpty'),
          ],
        ]
      : [
          [t('producer.bible.description'), selectedItem.description || '—'],
          [t('producer.bible.usedIn'), usedIn],
          [
            t('producer.bible.priority'),
            String(selectedRaw?.priority || t('producer.bible.priorityStandard')),
          ],
          [
            t('producer.bible.strictCheck'),
            t(
              selectedRaw?.strictCheck
                ? 'producer.bible.strictCheckOn'
                : 'producer.bible.strictCheckOff',
            ),
          ],
        ];
  const visualDna = selectedRevision?.visualDna?.trim() ?? '';
  if (selectedItem && visualDna) {
    rows.push([
      t('bible.detailModal.visualDnaTitle'),
      <div key='visual-dna' data-testid='bible-visual-dna' className='space-y-0.5'>
        <p lang='en' className='break-words'>
          {visualDna}
        </p>
        <p className='text-xs text-studio-ink-muted'>{t('bible.detailModal.visualDnaHint')}</p>
      </div>,
    ]);
  }
  const reworkFeedback =
    selectedRevision?.reviewStatus === 'ReworkRequired' ? selectedRevision.reworkFeedback : null;
  const awaitingEditor =
    Boolean(selectedRaw?.pendingReviewRevision) ||
    selectedRaw?.effectiveRevision?.reviewStatus === 'ConceptSubmitted';

  return (
    <div className='flex min-w-0 flex-col gap-4 pt-2 pb-10' data-testid='producer-bible-view'>
      {/* Thanh trên cùng đã ghi tên Series và "Series Bible". */}
      <h1 className='text-lg font-bold text-studio-ink lg:sr-only'>{t('producer.bible.title')}</h1>

      <div className={cn('grid items-start gap-4', selectedItem && 'lg:grid-cols-[1fr_22rem]')}>
        <div className='flex min-w-0 flex-col gap-4'>
          <BibleOverviewToolbar
            category={activeCat}
            onCategoryChange={(cat) => setFilter({ cat })}
            counts={categoryCounts}
            entryStatuses={entryStatuses}
            status={activeStatus}
            onStatusChange={(status) => setFilter({ status })}
            search={search}
            onSearchChange={setSearch}
          >
            {designQueue && (waitingByEntry.size > 0 || queueFilter !== 'all') && (
              <BibleOverviewQuickFilters
                filters={['all', 'chapters']}
                value={queueFilter}
                count={(filter) =>
                  filter === 'chapters' ? waitingItems.length : searchedItems.length
                }
                onChange={setQueueFilter}
              />
            )}
            {onAddEntity && (
              <Button
                variant='primary'
                className='ml-auto'
                leadingIcon={<Plus />}
                onClick={onAddEntity}
                aria-label={t('producer.bible.addEntityAria')}
              >
                {t('bible.view.addEntry')}
              </Button>
            )}
          </BibleOverviewToolbar>
          {designQueue && (
            <BibleWaitingNotice
              queue={designQueue}
              onShow={queueFilter === 'all' ? () => setQueueFilter('chapters') : undefined}
            />
          )}

          {loading && entities.length === 0 ? (
            <div className='grid gap-3 sm:grid-cols-2'>
              {[0, 1, 2, 3].map((n) => (
                <Skeleton key={n} className='h-36 rounded-none' />
              ))}
            </div>
          ) : currentItems.length ? (
            <ul className={cn('grid gap-3 sm:grid-cols-2', !selectedItem && 'xl:grid-cols-3')}>
              {currentItems.map((item) => (
                <li key={item.id}>
                  <BibleOverviewEntryCard
                    name={item.name}
                    category={categoryOf(item)}
                    subtitle={item.subtitle}
                    description={item.description}
                    imageUrl={item.imageUrl}
                    statuses={entryStatuses.get(item.id)}
                    revision={rawEntries[item.id]?.effectiveRevision}
                    queueItems={queueByEntry.get(item.id)}
                    selected={item.id === selectedItem?.id}
                    onSelect={() => handleSelectItem(item)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title={t(
                categoryItems.length
                  ? 'production.seriesBible.noMatch'
                  : 'production.seriesBible.emptyCategory',
              )}
            />
          )}
        </div>

        {selectedItem && (
          <aside
            aria-label={selectedItem.name}
            data-testid='producer-bible-entry'
            className='flex flex-col gap-4 border-t border-studio-line pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto'
          >
            <header className='border-b border-studio-line pb-3'>
              <div className='flex items-start justify-between gap-2'>
                <BibleOverviewStatusBadge
                  status={getBibleOverviewStatus(selectedRaw ?? undefined, selectedRevision)}
                />
                <IconButton
                  size='sm'
                  variant='ghost'
                  icon={<X />}
                  aria-label={t('bible.view.backToOverview')}
                  onClick={closeEntry}
                />
              </div>
              <h2 className='text-lg font-semibold text-studio-ink'>{selectedItem.name}</h2>
              <p className='text-xs text-studio-ink-muted'>
                {[
                  isCharacter && currentEra?.name,
                  selectedRevision && `v${selectedRevision.versionNumber}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </header>

            {awaitingLink ? (
              <Skeleton className='h-40' />
            ) : requestedRevisionId && !revisionFromLink ? (
              <Alert tone='warning' title={t('bible.view.overviewRevisionUnavailable')} />
            ) : (
              <>
                {(isCharacter || selectedCategory === 'loc' || selectedCategory === 'prop') &&
                  (previewImage ? (
                    <AuthenticatedImage
                      src={previewImage}
                      alt={selectedItem.name}
                      className='max-h-72 w-full border border-studio-line bg-studio-zone object-contain'
                    />
                  ) : (
                    <div className='flex flex-col items-center gap-1 border border-dashed border-studio-line-control bg-studio-zone p-5 text-center text-xs text-studio-ink-muted'>
                      <ImagePlus className='size-5' aria-hidden='true' />
                      <span className='font-semibold text-studio-ink'>
                        {t(
                          isCharacter
                            ? 'producer.bible.noConcept'
                            : 'producer.bible.noReferenceImage',
                        )}
                      </span>
                      {isCharacter && <span>{t('bible.view.noConceptHint')}</span>}
                    </div>
                  ))}

                {isCharacter && (characterEras.length > 1 || onAddEra) && (
                  <section className='space-y-1.5'>
                    <h3 className='text-xs font-medium text-studio-ink-muted'>
                      {t('production.seriesBible.erasAria')}
                    </h3>
                    <div className='flex flex-wrap gap-1.5'>
                      {characterEras.map((era) => {
                        const active = currentEra?.index === era.index;
                        return (
                          <Pressable
                            key={era.index}
                            aria-pressed={active}
                            onClick={() => handleSelectEra(era.index)}
                            className={cn(
                              'border px-2.5 py-1.5 text-left text-xs',
                              active
                                ? 'border-studio-accent-border bg-studio-accent-soft font-semibold text-studio-accent-text'
                                : 'border-studio-line bg-studio-zone text-studio-ink-muted hover:bg-studio-hover',
                            )}
                          >
                            <span className='block'>{era.name}</span>
                            <span className='block font-normal'>{era.range}</span>
                          </Pressable>
                        );
                      })}
                      {onAddEra && (
                        <Button size='sm' onClick={() => onAddEra(selectedItem)}>
                          {t('producer.bible.newEra')}
                        </Button>
                      )}
                    </div>
                    {characterEras.length > 1 && (
                      <p className='text-xs text-studio-ink-muted'>
                        {t('producer.bible.artistEraHint')}
                      </p>
                    )}
                  </section>
                )}

                <dl className='space-y-3 text-sm'>
                  {rows.map(([label, value]) => (
                    <div key={label}>
                      <dt className='text-xs font-medium text-studio-ink-muted'>{label}</dt>
                      <dd className='mt-0.5 whitespace-pre-line text-studio-ink'>{value}</dd>
                    </div>
                  ))}
                </dl>

                {panelUsages.length > 0 && (
                  <section className='space-y-1.5'>
                    <h3 className='text-xs font-medium text-studio-ink-muted'>
                      {t('bible.view.usedInScript')}
                    </h3>
                    <ul className='flex flex-wrap gap-1.5'>
                      {panelUsages.slice(0, USAGE_PREVIEW).map((usage) => (
                        <li key={`${usage.chapterNumber}-${usage.pageNumber}-${usage.panelNumber}`}>
                          <Badge size='sm' tone='neutral' className='font-mono'>
                            {t('bible.view.panelUsage', {
                              chapter: usage.chapterNumber,
                              page: usage.pageNumber,
                              panel: usage.panelNumber,
                            })}
                          </Badge>
                        </li>
                      ))}
                      {panelUsages.length > USAGE_PREVIEW && (
                        <li className='text-xs text-studio-ink-muted'>
                          {`+${panelUsages.length - USAGE_PREVIEW}`}
                        </li>
                      )}
                    </ul>
                  </section>
                )}

                {reworkFeedback && (
                  <Alert tone='danger' title={t('producer.bible.reworkReason')}>
                    {reworkFeedback}
                  </Alert>
                )}
                {awaitingEditor && (
                  <p className='text-xs text-studio-ink-muted'>
                    {t('producer.bible.pendingNotice')}
                  </p>
                )}
              </>
            )}

            {onOpenDetail && (
              <Button
                variant='primary'
                className='mt-auto w-full'
                leadingIcon={<BookOpen />}
                onClick={() => onOpenDetail(selectedItem, selectedRevision?.id)}
              >
                {t('bible.view.openDossier')}
              </Button>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};
