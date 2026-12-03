import React, { useState, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  User,
  MapPin,
  Wrench,
  FileText,
  Palette,
  Sparkles,
  AlertTriangle,
  Image as ImageIcon,
  Edit3,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { PageHeader } from '@/shared/ui/Surface';
import { Badge, EmptyState } from '@/shared/ui';
import type { BibleEntity } from '@/types';
import type { BibleEntryDto, BibleEntryRevisionDto } from '@/services/bible.service';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';

export interface ProducerBibleChapterRef {
  id: string;
  chapterNumber: number;
  title?: string;
}

export interface ProducerBibleLayoutProps {
  seriesTitle?: string;
  entities: BibleEntity[];
  rawEntries: Record<string, BibleEntryDto>;
  chapters?: ProducerBibleChapterRef[];
  /** Chỉ truyền khi người xem được soạn Bible (Writer của Series); bỏ trống thì ẩn nút. */
  onAddEntity?: () => void;
  onAddEra?: (entity: BibleEntity) => void;
  onOpenDetail?: (entity: BibleEntity) => void;
}

export type ProducerBibleCategoryKey = 'char' | 'loc' | 'prop' | 'term' | 'style' | 'plot';

export interface CategoryTabConfig {
  key: ProducerBibleCategoryKey;
  label: string;
  icon: React.FC<{ className?: string }>;
}

function getCategoryFromEntity(e: BibleEntity, raw?: BibleEntryDto): ProducerBibleCategoryKey {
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

export const ProducerBibleLayout: React.FC<ProducerBibleLayoutProps> = ({
  seriesTitle,
  entities,
  rawEntries,
  chapters = [],
  onAddEntity,
  onAddEra,
  onOpenDetail,
}) => {
  const { t } = useTranslation('production');
  const [searchParams, setSearchParams] = useSearchParams();

  const categoryConfigs: CategoryTabConfig[] = useMemo(
    () => [
      { key: 'char', label: t('producer.bible.categories.char', 'Nhân vật'), icon: User },
      { key: 'loc', label: t('producer.bible.categories.loc', 'Bối cảnh'), icon: MapPin },
      { key: 'prop', label: t('producer.bible.categories.prop', 'Đạo cụ'), icon: Wrench },
      { key: 'term', label: t('producer.bible.categories.term', 'Thuật ngữ'), icon: FileText },
      {
        key: 'style',
        label: t('producer.bible.categories.style', 'Quy tắc phong cách'),
        icon: Palette,
      },
      {
        key: 'plot',
        label: t('producer.bible.categories.plot', 'Sự kiện cốt truyện'),
        icon: Sparkles,
      },
    ],
    [t],
  );

  const urlCat = (searchParams.get('cat') as ProducerBibleCategoryKey) || 'char';
  const urlEntryId = searchParams.get('entry');
  const urlEraIndex = searchParams.get('era');

  const [activeCat, setActiveCat] = useState<ProducerBibleCategoryKey>(
    categoryConfigs.some((c) => c.key === urlCat) ? urlCat : 'char',
  );
  const [selectedId, setSelectedId] = useState<string | null>(urlEntryId || null);
  const [selectedEraIdx, setSelectedEraIdx] = useState<number | null>(
    urlEraIndex !== null ? parseInt(urlEraIndex, 10) : null,
  );

  const getChapterDisplay = useCallback(
    (chapterId?: string | null) => {
      if (!chapterId) return t('producer.bible.allSeries', 'Toàn series');
      const found = chapters.find((c) => c.id === chapterId);
      return found ? `Ch.${found.chapterNumber}` : t('producer.bible.chapterSingle', 'Chương');
    },
    [chapters, t],
  );

  // Group entities by category
  const categorized = useMemo(() => {
    const map: Record<ProducerBibleCategoryKey, BibleEntity[]> = {
      char: [],
      loc: [],
      prop: [],
      term: [],
      style: [],
      plot: [],
    };
    entities.forEach((ent) => {
      const catKey = getCategoryFromEntity(ent, rawEntries[ent.id]);
      map[catKey].push(ent);
    });
    return map;
  }, [entities, rawEntries]);

  // Check pending status for each category
  const pendingCounts = useMemo(() => {
    const counts: Record<ProducerBibleCategoryKey, number> = {
      char: 0,
      loc: 0,
      prop: 0,
      term: 0,
      style: 0,
      plot: 0,
    };

    // Characters: count characters with any pending era
    categorized.char.forEach((ent) => {
      const raw = rawEntries[ent.id];
      const hasPending =
        Boolean(raw?.pendingReviewRevision) ||
        raw?.effectiveRevision?.reviewStatus === 'ConceptSubmitted' ||
        raw?.effectiveRevision?.reviewStatus === 'ReworkRequired';
      if (hasPending) counts.char += 1;
    });

    // Other categories: count pending items
    (['loc', 'prop', 'term', 'style', 'plot'] as const).forEach((catKey) => {
      categorized[catKey].forEach((ent) => {
        const raw = rawEntries[ent.id];
        const isPending =
          Boolean(raw?.pendingReviewRevision) ||
          raw?.effectiveRevision?.reviewStatus === 'ConceptSubmitted' ||
          raw?.effectiveRevision?.reviewStatus === 'ReworkRequired';
        if (isPending) counts[catKey] += 1;
      });
    });

    return counts;
  }, [categorized, rawEntries]);

  // Sync category change with URL
  const handleSelectCategory = (catKey: ProducerBibleCategoryKey) => {
    setActiveCat(catKey);
    const next = new URLSearchParams(searchParams);
    next.set('cat', catKey);
    next.delete('entry');
    next.delete('era');
    setSearchParams(next);
    setSelectedId(null);
    setSelectedEraIdx(null);
  };

  // Get active items list
  const currentItems = useMemo(() => categorized[activeCat] || [], [categorized, activeCat]);

  // Active selected item
  const selectedItem = useMemo(() => {
    if (currentItems.length === 0) return null;
    if (selectedId) {
      const found = currentItems.find((e) => e.id === selectedId);
      if (found) return found;
    }
    // Default: for characters, choose first; for other categories, choose first pending, else first
    if (activeCat === 'char') {
      return currentItems[0];
    }
    const pendingItem = currentItems.find((e) => {
      const raw = rawEntries[e.id];
      return (
        Boolean(raw?.pendingReviewRevision) ||
        raw?.effectiveRevision?.reviewStatus === 'ConceptSubmitted' ||
        raw?.effectiveRevision?.reviewStatus === 'ReworkRequired'
      );
    });
    return pendingItem || currentItems[0];
  }, [currentItems, selectedId, activeCat, rawEntries]);

  const selectedRaw = selectedItem ? rawEntries[selectedItem.id] : null;

  // For character, extract eras without any `as any`
  const characterEras: Array<{
    index: number;
    name: string;
    range: string;
    revision: BibleEntryRevisionDto | null;
    status?: string;
    imageUrl?: string | null;
  }> = useMemo(() => {
    if (!selectedItem || activeCat !== 'char') return [];

    const list: Array<{
      index: number;
      name: string;
      range: string;
      revision: BibleEntryRevisionDto | null;
      status?: string;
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
          status: eff.reviewStatus,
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
          status: pnd.reviewStatus,
          imageUrl: pnd.conceptImageUrl || pnd.referenceImageUrl || null,
        });
      }
    } else if (selectedItem.revisions && selectedItem.revisions.length > 0) {
      selectedItem.revisions.forEach((r, idx) => {
        const details = parseDetails(r.details);
        const stage = r.stageName || details.stageName || `v${r.version || idx + 1}`;
        const range = details.chapterRange || t('producer.bible.allSeries', 'Toàn series');
        list.push({
          index: idx,
          name: stage,
          range,
          revision: null,
          imageUrl: null,
        });
      });
    }

    if (list.length === 0) {
      return [
        {
          index: 0,
          name: t('producer.bible.priorityStandard', 'Chuẩn'),
          range: t('producer.bible.allSeries', 'Toàn series'),
          revision: null,
          imageUrl: selectedRaw?.referenceImageUrl || selectedItem.imageUrl,
        },
      ];
    }

    return list;
  }, [selectedItem, activeCat, selectedRaw, getChapterDisplay, t]);

  // Active era for character: default = era cuối (last era)
  const currentEra = useMemo(() => {
    if (characterEras.length === 0) return null;
    if (selectedEraIdx !== null && selectedEraIdx >= 0 && selectedEraIdx < characterEras.length) {
      return characterEras[selectedEraIdx];
    }
    return characterEras[characterEras.length - 1];
  }, [characterEras, selectedEraIdx]);

  // Handle entity selection
  const handleSelectItem = (item: BibleEntity) => {
    setSelectedId(item.id);
    setSelectedEraIdx(null);
    const next = new URLSearchParams(searchParams);
    next.set('entry', item.id);
    next.delete('era');
    setSearchParams(next);
  };

  // Handle era selection
  const handleSelectEra = (idx: number) => {
    setSelectedEraIdx(idx);
    const next = new URLSearchParams(searchParams);
    next.set('era', String(idx));
    setSearchParams(next);
  };

  const selectedDetails = parseDetails(selectedRaw?.detailsJson);

  const characterConceptImage =
    currentEra?.imageUrl ||
    currentEra?.revision?.conceptImageUrl ||
    currentEra?.revision?.referenceImageUrl ||
    (characterEras.length <= 1 ? selectedRaw?.referenceImageUrl || selectedItem?.imageUrl : null);

  const nonCharRefImage =
    selectedRaw?.effectiveRevision?.referenceImageUrl ||
    selectedRaw?.pendingReviewRevision?.referenceImageUrl ||
    selectedRaw?.referenceImageUrl ||
    selectedItem?.imageUrl;

  return (
    <div
      className='flex flex-col gap-3.5 px-7 pt-5 pb-10 min-w-0 max-md:p-4 font-sans'
      data-testid='producer-bible-view'
    >
      <PageHeader
        title={t('producer.bible.title', 'Series Bible')}
        description={seriesTitle}
        accentRule
      />

      {/* SegTabs 6 loại kèm số và chip chờ */}
      <div
        className='flex items-center gap-1.5 p-1 bg-studio-hover dark:bg-stone-800 rounded-xl border border-studio-line-soft/80 dark:border-stone-700 overflow-x-auto select-none'
        role='tablist'
        aria-label={t('producer.bible.categoryAria', 'Loại mục Series Bible')}
      >
        {categoryConfigs.map((c) => {
          const isSelected = activeCat === c.key;
          const count = (categorized[c.key] || []).length;
          const pending = pendingCounts[c.key] || 0;
          const Icon = c.icon;

          return (
            <button
              key={c.key}
              type='button'
              role='tab'
              aria-selected={isSelected}
              onClick={() => handleSelectCategory(c.key)}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                isSelected
                  ? 'bg-studio-paper-pure dark:bg-stone-900 text-studio-ink dark:text-stone-100 shadow-xs'
                  : 'text-studio-ink-muted dark:text-stone-400 hover:text-studio-ink dark:hover:text-stone-200'
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 ${isSelected ? 'text-orange-600' : 'text-studio-ink-faint'}`}
              />
              <span>{c.label}</span>
              <span className='font-mono text-studio-ink-faint'>{count}</span>
              {pending > 0 && (
                <span className='px-1.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'>
                  {t('producer.bible.pendingBadge', { count: pending }, '{count} chờ')}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Lưới side2: 260px danh sách | chi tiết */}
      <div className='grid grid-cols-1 md:grid-cols-[260px_1fr] gap-4 items-start'>
        {/* CỘT DANH SÁCH (260px) */}
        <div className='bg-studio-paper-pure dark:bg-stone-900 rounded-xl border border-studio-line-soft dark:border-stone-800 p-2 shadow-xs space-y-1.5'>
          {activeCat === 'char' ? (
            <>
              <div className='space-y-1 max-h-[calc(100vh-250px)] overflow-y-auto pr-1'>
                {currentItems.map((char) => {
                  const raw = rawEntries[char.id];
                  const isSel = selectedItem?.id === char.id;
                  const erasCount = char.revisions?.length || 1;
                  const hasPendingEra =
                    Boolean(raw?.pendingReviewRevision) ||
                    raw?.effectiveRevision?.reviewStatus === 'ConceptSubmitted' ||
                    raw?.effectiveRevision?.reviewStatus === 'ReworkRequired';

                  return (
                    <div
                      key={char.id}
                      role='button'
                      tabIndex={0}
                      onClick={() => handleSelectItem(char)}
                      onKeyDown={(e) => {
                        if ((e.key === 'Enter' || e.key === ' ') && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          handleSelectItem(char);
                        }
                      }}
                      className={`p-2.5 rounded-lg text-xs cursor-pointer transition-colors ${
                        isSel
                          ? 'bg-studio-accent-soft/70 dark:bg-orange-950/20 border border-orange-500/40 text-studio-ink dark:text-stone-100'
                          : 'hover:bg-studio-paper-warm dark:hover:bg-stone-800/60 text-studio-ink-muted dark:text-stone-300'
                      }`}
                    >
                      <div className='font-bold truncate text-studio-ink dark:text-stone-100'>
                        {char.name}
                      </div>
                      <div className='flex items-center justify-between text-studio-ink-faint mt-0.5 text-xs'>
                        <span className='truncate'>
                          {char.roleOrType || t('producer.bible.defaultRole', 'Nhân vật')}
                        </span>
                        <span className='font-mono'>
                          {t('producer.bible.eraCount', { count: erasCount }, '{count} era')}
                        </span>
                      </div>
                      {hasPendingEra && (
                        <div className='mt-1.5'>
                          <span className='inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'>
                            <AlertTriangle className='w-2.5 h-2.5' />
                            <span>{t('producer.bible.hasPendingEra', 'Có era chờ duyệt')}</span>
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {onAddEntity && (
                <div className='pt-2 border-t border-studio-line-soft dark:border-stone-800'>
                  <button
                    type='button'
                    onClick={onAddEntity}
                    aria-label={t('producer.bible.addEntityAria', '+ Thêm mục')}
                    className='w-full py-1.5 px-3 rounded-lg border border-dashed border-studio-line dark:border-stone-700 hover:bg-studio-paper-warm dark:hover:bg-stone-800 text-xs font-semibold text-studio-ink-muted dark:text-stone-300 flex items-center justify-center gap-1.5 cursor-pointer transition-colors'
                  >
                    <Plus className='w-3.5 h-3.5' />
                    <span>{t('producer.bible.newCharacter', '+ Nhân vật')}</span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className='text-xs text-studio-ink-faint font-semibold px-2 py-1'>
                {categoryConfigs.find((c) => c.key === activeCat)?.label}
              </div>
              <div className='space-y-1 max-h-[calc(100vh-250px)] overflow-y-auto pr-1'>
                {currentItems.map((item) => {
                  const raw = rawEntries[item.id];
                  const isSel = selectedItem?.id === item.id;
                  const isCanon =
                    raw?.effectiveRevision?.reviewStatus === 'CanonLocked' ||
                    raw?.effectiveRevision?.isLocked;
                  const isPending =
                    Boolean(raw?.pendingReviewRevision) ||
                    raw?.effectiveRevision?.reviewStatus === 'ConceptSubmitted' ||
                    raw?.effectiveRevision?.reviewStatus === 'ReworkRequired';

                  return (
                    <div
                      key={item.id}
                      role='button'
                      tabIndex={0}
                      onClick={() => handleSelectItem(item)}
                      onKeyDown={(e) => {
                        if ((e.key === 'Enter' || e.key === ' ') && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          handleSelectItem(item);
                        }
                      }}
                      className={`p-2.5 rounded-lg text-xs cursor-pointer transition-colors ${
                        isSel
                          ? 'bg-studio-accent-soft/70 dark:bg-orange-950/20 border border-orange-500/40 text-studio-ink dark:text-stone-100'
                          : 'hover:bg-studio-paper-warm dark:hover:bg-stone-800/60 text-studio-ink-muted dark:text-stone-300'
                      }`}
                    >
                      <div className='font-bold truncate text-studio-ink dark:text-stone-100'>
                        {item.name}
                      </div>
                      <div className='flex items-center justify-between text-studio-ink-faint mt-0.5 text-xs font-mono'>
                        <span>{item.code || raw?.code || '—'}</span>
                        {isCanon ? (
                          <span className='text-studio-ink-faint' title='Canon'>
                            ✓
                          </span>
                        ) : isPending ? (
                          <span className='px-1 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-xs'>
                            !
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>

              {onAddEntity && (
                <div className='pt-2 border-t border-studio-line-soft dark:border-stone-800'>
                  <button
                    type='button'
                    onClick={onAddEntity}
                    aria-label={t('producer.bible.addEntityAria', '+ Thêm mục')}
                    className='w-full py-1.5 px-3 rounded-lg border border-dashed border-studio-line dark:border-stone-700 hover:bg-studio-paper-warm dark:hover:bg-stone-800 text-xs font-semibold text-studio-ink-muted dark:text-stone-300 flex items-center justify-center gap-1.5 cursor-pointer transition-colors'
                  >
                    <Plus className='w-3.5 h-3.5' />
                    <span>{t('producer.bible.newEntry', '+ Mục mới')}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* CỘT CHI TIẾT */}
        <div className='bg-studio-paper-pure dark:bg-stone-900 rounded-xl border border-studio-line-soft dark:border-stone-800 p-5 shadow-xs'>
          {activeCat === 'char' ? (
            !selectedItem ? (
              <EmptyState
                icon={<User className='w-8 h-8 text-studio-ink-faint' />}
                title={t('producer.bible.emptyCharacters', 'Series chưa có nhân vật nào.')}
                action={
                  onAddEntity && (
                    <button
                      type='button'
                      onClick={onAddEntity}
                      className='px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer'
                    >
                      {t('producer.bible.newCharacter', '+ Nhân vật')}
                    </button>
                  )
                }
              />
            ) : (
              <div className='space-y-4'>
                {/* Header nhân vật */}
                <div className='flex items-start justify-between gap-3 border-b border-studio-line-soft dark:border-stone-800 pb-3'>
                  <div>
                    <h2 className='text-lg font-bold text-studio-ink dark:text-stone-100'>
                      {selectedItem.name}
                    </h2>
                    <p className='text-xs text-studio-ink-subtle mt-0.5'>
                      {selectedItem.roleOrType || t('producer.bible.defaultRole', 'Nhân vật')} ·{' '}
                      {t(
                        'producer.bible.erasTotal',
                        { count: characterEras.length },
                        '{count} giai đoạn (era)',
                      )}
                    </p>
                  </div>
                  <div className='flex items-center gap-2'>
                    {onOpenDetail && (
                      <button
                        type='button'
                        onClick={() => onOpenDetail(selectedItem)}
                        className='inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-studio-line-soft dark:border-stone-700 hover:bg-studio-paper-warm dark:hover:bg-stone-800 text-xs font-semibold text-studio-ink-muted dark:text-stone-300 cursor-pointer shadow-2xs'
                      >
                        <Edit3 className='w-3.5 h-3.5' />
                        <span>{t('producer.bible.editOrDetail', 'Chi tiết / Sửa')}</span>
                      </button>
                    )}
                    {onAddEra && (
                      <button
                        type='button'
                        onClick={() => onAddEra(selectedItem)}
                        className='inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-studio-line-soft dark:border-stone-700 hover:bg-studio-paper-warm dark:hover:bg-stone-800 text-xs font-semibold text-studio-ink-muted dark:text-stone-300 cursor-pointer shadow-2xs'
                      >
                        <Plus className='w-3.5 h-3.5' />
                        <span>{t('producer.bible.newEra', '+ Era')}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Khối chọn era (era-tabs chia đều) */}
                <div className='grid grid-flow-col auto-cols-fr gap-2 border border-studio-line-soft dark:border-stone-700 rounded-xl p-1 bg-studio-paper-warm/60 dark:bg-stone-800/40'>
                  {characterEras.map((era) => {
                    const isEraSel = currentEra?.index === era.index;
                    return (
                      <button
                        key={era.index}
                        type='button'
                        onClick={() => handleSelectEra(era.index)}
                        className={`py-2 px-3 rounded-lg text-center cursor-pointer transition-all ${
                          isEraSel
                            ? 'bg-studio-paper-pure dark:bg-stone-900 text-orange-600 font-bold border border-orange-500/40 shadow-xs'
                            : 'text-studio-ink-muted dark:text-stone-400 hover:text-studio-ink'
                        }`}
                      >
                        <div className='text-xs font-semibold truncate'>{era.name}</div>
                        <div className='text-xs text-studio-ink-faint font-mono truncate mt-0.5'>
                          {era.range}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Lưới 200px 1fr: ảnh concept 3/4 · bảng */}
                <div className='grid grid-cols-1 md:grid-cols-[200px_1fr] gap-4 items-start pt-1'>
                  {/* Ảnh concept 3/4 */}
                  <div className='aspect-[3/4] rounded-lg overflow-hidden border border-studio-line-soft dark:border-stone-700 bg-studio-hover dark:bg-stone-800 flex items-center justify-center relative'>
                    {characterConceptImage ? (
                      <AuthenticatedImage
                        src={characterConceptImage}
                        alt={selectedItem.name}
                        className='w-full h-full object-cover'
                      />
                    ) : (
                      <div className='flex flex-col items-center justify-center p-4 text-center text-studio-ink-faint gap-1.5'>
                        <ImageIcon className='w-8 h-8 opacity-40' />
                        <span className='text-xs font-medium'>
                          {t('producer.bible.noConcept', 'Chưa có concept')}
                        </span>
                        <span className='text-xs opacity-60'>
                          {currentEra?.name}
                          {currentEra?.revision?.versionNumber
                            ? ` · v${currentEra.revision.versionNumber}`
                            : ''}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Bảng thông tin */}
                  <div className='overflow-x-auto'>
                    <table className='w-full text-xs text-left border-collapse'>
                      <tbody className='divide-y divide-studio-line-soft dark:divide-stone-800'>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-studio-ink-faint w-[120px]'>
                            {t('producer.bible.applyScope', 'Áp dụng')}
                          </td>
                          <td className='py-2.5'>
                            <Badge tone='brand'>
                              {currentEra?.range || t('producer.bible.allSeries', 'Toàn series')}
                            </Badge>
                          </td>
                        </tr>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-studio-ink-faint'>
                            {t('producer.bible.appearance', 'Ngoại hình')}
                          </td>
                          <td className='py-2.5 text-studio-ink dark:text-stone-200'>
                            {selectedDetails.appearance ||
                              selectedItem.description ||
                              t('producer.bible.appearanceEmpty', 'Chưa có đặc tả ngoại hình.')}
                          </td>
                        </tr>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-studio-ink-faint'>
                            {t('producer.bible.personality', 'Tính cách')}
                          </td>
                          <td className='py-2.5 text-studio-ink dark:text-stone-200'>
                            {selectedDetails.personality ||
                              selectedRaw?.artistNotes ||
                              t('producer.bible.personalityEmpty', 'Chưa có đặc tả tính cách.')}
                          </td>
                        </tr>
                        {currentEra?.status ? (
                          <tr>
                            <td className='py-2.5 pr-3 font-medium text-studio-ink-faint'>
                              {t('producer.bible.status', 'Trạng thái')}
                            </td>
                            <td className='py-2.5'>
                              <div className='flex items-center gap-2'>
                                <Badge
                                  tone={
                                    currentEra.status === 'CanonLocked'
                                      ? 'success'
                                      : currentEra.status === 'ReworkRequired'
                                        ? 'danger'
                                        : 'warning'
                                  }
                                >
                                  {currentEra.status === 'CanonLocked'
                                    ? t('producer.bible.statusCanonLocked', 'Canon đã khóa')
                                    : currentEra.status === 'ReworkRequired'
                                      ? t('producer.bible.statusReworkRequired', 'Yêu cầu vẽ lại')
                                      : t(
                                          'producer.bible.statusPendingEditor',
                                          'Chờ Editor xác nhận',
                                        )}
                                </Badge>
                                {currentEra.revision?.versionNumber && (
                                  <span className='text-studio-ink-faint font-mono text-xs'>
                                    v{currentEra.revision.versionNumber}
                                  </span>
                                )}
                              </div>
                            </td>
                          </tr>
                        ) : null}
                      </tbody>
                    </table>
                  </div>
                </div>

                {characterEras.length > 1 && (
                  <p className='text-xs text-studio-ink-faint pt-2 border-t border-studio-line-soft dark:border-stone-800'>
                    {t(
                      'producer.bible.artistEraHint',
                      'Artist vẽ chương nào sẽ thấy era tương ứng với chương đó.',
                    )}
                  </p>
                )}
              </div>
            )
          ) : !selectedItem ? (
            <EmptyState
              icon={<FileText className='w-8 h-8 text-studio-ink-faint' />}
              title={t(
                'producer.bible.emptyCategory',
                {
                  category:
                    categoryConfigs.find((c) => c.key === activeCat)?.label.toLowerCase() || '',
                },
                'Chưa có mục {category}.',
              )}
              action={
                onAddEntity && (
                  <button
                    type='button'
                    onClick={onAddEntity}
                    className='px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer'
                  >
                    {t('producer.bible.newEntry', '+ Mục mới')}
                  </button>
                )
              }
            />
          ) : (
            <div className='space-y-4'>
              {/* Header mục */}
              <div className='flex items-start justify-between gap-3 border-b border-studio-line-soft dark:border-stone-800 pb-3'>
                <div>
                  <h2 className='text-lg font-bold text-studio-ink dark:text-stone-100'>
                    {selectedItem.name}
                  </h2>
                  <p className='text-xs text-studio-ink-subtle mt-0.5 font-mono'>
                    {selectedItem.code || selectedRaw?.code || '—'} ·{' '}
                    {selectedItem.description?.slice(0, 50) || selectedItem.name}
                  </p>
                </div>
                <div className='flex items-center gap-2'>
                  {onOpenDetail && (
                    <button
                      type='button'
                      onClick={() => onOpenDetail(selectedItem)}
                      className='inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-studio-line-soft dark:border-stone-700 hover:bg-studio-paper-warm dark:hover:bg-stone-800 text-xs font-semibold text-studio-ink-muted dark:text-stone-300 cursor-pointer shadow-2xs'
                    >
                      <Edit3 className='w-3.5 h-3.5' />
                      <span>{t('producer.bible.editOrDetail', 'Chi tiết / Sửa')}</span>
                    </button>
                  )}
                  {selectedRaw?.effectiveRevision?.reviewStatus === 'CanonLocked' ||
                  selectedRaw?.effectiveRevision?.isLocked ? (
                    <Badge tone='success'>
                      {t('producer.bible.statusCanonLocked', 'Canon đã khoá')}
                    </Badge>
                  ) : selectedRaw?.effectiveRevision?.reviewStatus === 'ReworkRequired' ? (
                    <Badge tone='danger'>
                      {t('producer.bible.statusRework', 'Đã trả Writer làm lại')}
                    </Badge>
                  ) : (
                    <Badge tone='warning'>
                      {t('producer.bible.statusPendingEditor', 'Chờ Editor xác nhận')}
                    </Badge>
                  )}
                </div>
              </div>

              {/* Bối cảnh / Đạo cụ: 180px ảnh tham chiếu + bảng; loại khác chỉ bảng */}
              {activeCat === 'loc' || activeCat === 'prop' ? (
                <div className='grid grid-cols-1 md:grid-cols-[180px_1fr] gap-4 items-start'>
                  <div
                    className={`rounded-lg overflow-hidden border border-studio-line-soft dark:border-stone-700 bg-studio-hover dark:bg-stone-800 flex items-center justify-center relative ${
                      activeCat === 'loc' ? 'aspect-[4/3]' : 'aspect-square'
                    }`}
                  >
                    {nonCharRefImage ? (
                      <AuthenticatedImage
                        src={nonCharRefImage}
                        alt={selectedItem.name}
                        className='w-full h-full object-cover'
                      />
                    ) : (
                      <div className='flex flex-col items-center justify-center p-3 text-center text-studio-ink-faint gap-1'>
                        <ImageIcon className='w-6 h-6 opacity-40' />
                        <span className='text-xs font-medium'>
                          {t('producer.bible.referenceImage', 'Ảnh tham chiếu')}
                        </span>
                        <span className='text-xs opacity-60 truncate max-w-[140px]'>
                          {selectedItem.name}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className='overflow-x-auto'>
                    <table className='w-full text-xs text-left border-collapse'>
                      <tbody className='divide-y divide-studio-line-soft dark:divide-stone-800'>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-studio-ink-faint w-[130px]'>
                            {t('producer.bible.description', 'Mô tả')}
                          </td>
                          <td className='py-2.5 text-studio-ink dark:text-stone-200'>
                            {selectedItem.description || '—'}
                          </td>
                        </tr>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-studio-ink-faint'>
                            {t('producer.bible.usedIn', 'Dùng ở')}
                          </td>
                          <td className='py-2.5 text-studio-ink dark:text-stone-200'>
                            {selectedDetails.chapters
                              ? selectedDetails.chapters.map((n: number) => `Ch.${n}`).join(', ')
                              : t('producer.bible.allSeries', 'Toàn series')}
                          </td>
                        </tr>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-studio-ink-faint'>
                            {t('producer.bible.priority', 'Ưu tiên')}
                          </td>
                          <td className='py-2.5 text-studio-ink dark:text-stone-200'>
                            {String(
                              selectedRaw?.priority ||
                                t('producer.bible.priorityStandard', 'Chuẩn'),
                            )}
                          </td>
                        </tr>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-studio-ink-faint'>
                            {t('producer.bible.strictCheck', 'Kiểm tra nhất quán')}
                          </td>
                          <td className='py-2.5 text-studio-ink dark:text-stone-200'>
                            {selectedRaw?.strictCheck
                              ? t(
                                  'producer.bible.strictCheckOn',
                                  'Bật — AI cảnh báo khi tranh / chữ lệch mục này',
                                )
                              : t('producer.bible.strictCheckOff', 'Tắt')}
                          </td>
                        </tr>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-studio-ink-faint'>
                            {t('producer.bible.version', 'Phiên bản')}
                          </td>
                          <td className='py-2.5 text-studio-ink dark:text-stone-200 font-mono'>
                            v{selectedRaw?.effectiveRevision?.versionNumber || 1}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className='overflow-x-auto'>
                  <table className='w-full text-xs text-left border-collapse'>
                    <tbody className='divide-y divide-studio-line-soft dark:divide-stone-800'>
                      <tr>
                        <td className='py-2.5 pr-3 font-medium text-studio-ink-faint w-[130px]'>
                          {t('producer.bible.description', 'Mô tả')}
                        </td>
                        <td className='py-2.5 text-studio-ink dark:text-stone-200'>
                          {selectedItem.description || '—'}
                        </td>
                      </tr>
                      <tr>
                        <td className='py-2.5 pr-3 font-medium text-studio-ink-faint'>
                          {t('producer.bible.usedIn', 'Dùng ở')}
                        </td>
                        <td className='py-2.5 text-studio-ink dark:text-stone-200'>
                          {selectedDetails.chapters
                            ? selectedDetails.chapters.map((n: number) => `Ch.${n}`).join(', ')
                            : t('producer.bible.allSeries', 'Toàn series')}
                        </td>
                      </tr>
                      <tr>
                        <td className='py-2.5 pr-3 font-medium text-studio-ink-faint'>
                          {t('producer.bible.priority', 'Ưu tiên')}
                        </td>
                        <td className='py-2.5 text-studio-ink dark:text-stone-200'>
                          {String(
                            selectedRaw?.priority || t('producer.bible.priorityStandard', 'Chuẩn'),
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td className='py-2.5 pr-3 font-medium text-studio-ink-faint'>
                          {t('producer.bible.strictCheck', 'Kiểm tra nhất quán')}
                        </td>
                        <td className='py-2.5 text-studio-ink dark:text-stone-200'>
                          {selectedRaw?.strictCheck
                            ? t(
                                'producer.bible.strictCheckOn',
                                'Bật — AI cảnh báo khi tranh / chữ lệch mục này',
                              )
                            : t('producer.bible.strictCheckOff', 'Tắt')}
                        </td>
                      </tr>
                      <tr>
                        <td className='py-2.5 pr-3 font-medium text-studio-ink-faint'>
                          {t('producer.bible.version', 'Phiên bản')}
                        </td>
                        <td className='py-2.5 text-studio-ink dark:text-stone-200 font-mono'>
                          v{selectedRaw?.effectiveRevision?.versionNumber || 1}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {/* Rework reason */}
              {selectedRaw?.effectiveRevision?.reviewStatus === 'ReworkRequired' &&
                selectedRaw.effectiveRevision.reworkFeedback && (
                  <div className='p-3 bg-rose-50 dark:bg-rose-950/20 border-l-4 border-rose-500 rounded-r-lg text-xs space-y-1'>
                    <div className='font-bold text-rose-800 dark:text-rose-200'>
                      {t('producer.bible.reworkReason', 'Lý do trả về')}
                    </div>
                    <div className='text-rose-700 dark:text-rose-300'>
                      {selectedRaw.effectiveRevision.reworkFeedback}
                    </div>
                  </div>
                )}

              {/* Pending notice for Producer (read-only, no canon/rework buttons) */}
              {(Boolean(selectedRaw?.pendingReviewRevision) ||
                selectedRaw?.effectiveRevision?.reviewStatus === 'ConceptSubmitted') && (
                <p className='text-xs text-studio-ink-faint pt-2 border-t border-studio-line-soft dark:border-stone-800'>
                  {t(
                    'producer.bible.pendingNotice',
                    'Mục này đang chờ Editor xác nhận trước khi có thể sử dụng chính thức trong sản xuất.',
                  )}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
