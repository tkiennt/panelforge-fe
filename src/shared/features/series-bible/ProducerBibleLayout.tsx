import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus,
  User,
  MapPin,
  Wrench,
  FileText,
  Palette,
  Sparkles,
  Check,
  AlertTriangle,
  Image as ImageIcon,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { PageHeader } from '@/shared/ui/Surface';
import { Badge, EmptyState } from '@/shared/ui';
import type { BibleEntity } from '@/types';
import type { BibleEntryDto, BibleEntryRevisionDto } from '@/services/bible.service';
import { AuthenticatedImage } from '@/shared/components/AuthenticatedImage';

export interface ProducerBibleLayoutProps {
  seriesTitle?: string;
  entities: BibleEntity[];
  rawEntries: Record<string, BibleEntryDto>;
  onAddEntity: () => void;
  onAddEra: (entity: BibleEntity) => void;
  onOpenDetail?: (entity: BibleEntity) => void;
}

export type ProducerBibleCategoryKey = 'char' | 'loc' | 'prop' | 'term' | 'style' | 'plot';

export interface CategoryTabConfig {
  key: ProducerBibleCategoryKey;
  label: string;
  icon: React.FC<{ className?: string }>;
}

const CATEGORY_CONFIGS: CategoryTabConfig[] = [
  { key: 'char', label: 'Nhân vật', icon: User },
  { key: 'loc', label: 'Bối cảnh', icon: MapPin },
  { key: 'prop', label: 'Đạo cụ', icon: Wrench },
  { key: 'term', label: 'Thuật ngữ', icon: FileText },
  { key: 'style', label: 'Quy tắc phong cách', icon: Palette },
  { key: 'plot', label: 'Sự kiện cốt truyện', icon: Sparkles },
];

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
  onAddEntity,
  onAddEra,
}) => {
  const { t } = useTranslation('production');
  const [searchParams, setSearchParams] = useSearchParams();

  const urlCat = (searchParams.get('cat') as ProducerBibleCategoryKey) || 'char';
  const urlEntryId = searchParams.get('entry');
  const urlEraIndex = searchParams.get('era');

  const [activeCat, setActiveCat] = useState<ProducerBibleCategoryKey>(
    CATEGORY_CONFIGS.some((c) => c.key === urlCat) ? urlCat : 'char',
  );
  const [selectedId, setSelectedId] = useState<string | null>(urlEntryId || null);
  const [selectedEraIdx, setSelectedEraIdx] = useState<number | null>(
    urlEraIndex !== null ? parseInt(urlEraIndex, 10) : null,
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
        raw?.effectiveRevision?.reviewStatus === 'ReworkRequired' ||
        ((ent.revisions || []) as any[]).some(
          (r) => r.reviewStatus === 'ConceptSubmitted' || r.reviewStatus === 'ReworkRequired',
        );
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

  // For character, extract eras from revisions
  const characterEras = useMemo(() => {
    if (!selectedItem || activeCat !== 'char') return [];
    const revs =
      (selectedRaw as any)?.revisions && (selectedRaw as any).revisions.length > 0
        ? (selectedRaw as any).revisions
        : ((selectedItem.revisions || []) as any[]);
    if (revs.length === 0) {
      return [
        {
          index: 0,
          name: 'Chuẩn',
          range: 'Toàn series',
          revision: null as BibleEntryRevisionDto | null,
          status: 'CanonLocked' as const,
        },
      ];
    }

    return revs.map((r: any, idx: number) => {
      const details = parseDetails(r.snapshotJson || r.details);
      const stage = r.stageName || details.stageName || `v${r.versionNumber || idx + 1}`;
      const range =
        details.chapterRange || (r.associatedChapterId ? `Ch.${r.associatedChapterId}` : 'Ch.1 →');
      const st = r.reviewStatus || (r.isLocked ? 'CanonLocked' : 'ConceptSubmitted');

      return {
        index: idx,
        name: stage,
        range,
        revision: r as BibleEntryRevisionDto,
        status: st,
      };
    });
  }, [selectedItem, activeCat, selectedRaw]);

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

  return (
    <div
      className='flex flex-col gap-3.5 px-7 pt-5 pb-10 min-w-0 max-md:p-4'
      data-testid='producer-bible-view'
    >
      <PageHeader
        title={t('producer.bible.title', 'Series Bible')}
        description={seriesTitle}
        accentRule
      />

      {/* SegTabs 6 loại kèm số và chip chờ */}
      <div
        className='flex items-center gap-1.5 p-1 bg-stone-100 dark:bg-stone-800 rounded-xl border border-stone-200/80 dark:border-stone-700 overflow-x-auto select-none'
        role='tablist'
        aria-label='Loại mục Series Bible'
      >
        {CATEGORY_CONFIGS.map((c) => {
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
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 ${isSelected ? 'text-orange-600' : 'text-stone-400'}`}
              />
              <span>{c.label}</span>
              <span className='font-mono text-stone-400'>{count}</span>
              {pending > 0 && (
                <span className='px-1.5 py-0.2 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'>
                  {pending}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Lưới side2: 260px danh sách | chi tiết */}
      <div className='grid grid-cols-1 md:grid-cols-[260px_1fr] gap-4 items-start'>
        {/* CỘT DANH SÁCH (260px) */}
        <div className='bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 p-2 shadow-xs space-y-1.5'>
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
                    raw?.effectiveRevision?.reviewStatus === 'ReworkRequired' ||
                    ((char.revisions || []) as any[]).some(
                      (r: any) =>
                        r.reviewStatus === 'ConceptSubmitted' ||
                        r.reviewStatus === 'ReworkRequired',
                    );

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
                          ? 'bg-orange-50/70 dark:bg-orange-950/20 border border-orange-500/40 text-stone-900 dark:text-stone-100'
                          : 'hover:bg-stone-50 dark:hover:bg-stone-800/60 text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      <div className='font-bold truncate text-stone-900 dark:text-stone-100'>
                        {char.name}
                      </div>
                      <div className='flex items-center justify-between text-stone-400 mt-0.5 text-[11px]'>
                        <span className='truncate'>{char.roleOrType || 'Nhân vật'}</span>
                        <span className='font-mono'>{erasCount} era</span>
                      </div>
                      {hasPendingEra && (
                        <div className='mt-1.5'>
                          <span className='inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'>
                            <AlertTriangle className='w-2.5 h-2.5' />
                            <span>Có era chờ duyệt</span>
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className='pt-2 border-t border-stone-100 dark:border-stone-800'>
                <button
                  type='button'
                  onClick={onAddEntity}
                  className='w-full py-1.5 px-3 rounded-lg border border-dashed border-stone-300 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-300 flex items-center justify-center gap-1.5 cursor-pointer transition-colors'
                >
                  <Plus className='w-3.5 h-3.5' />
                  <span>+ Nhân vật</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className='text-xs text-stone-400 font-semibold px-2 py-1'>
                {CATEGORY_CONFIGS.find((c) => c.key === activeCat)?.label}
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
                          ? 'bg-orange-50/70 dark:bg-orange-950/20 border border-orange-500/40 text-stone-900 dark:text-stone-100'
                          : 'hover:bg-stone-50 dark:hover:bg-stone-800/60 text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      <div className='font-bold truncate text-stone-900 dark:text-stone-100'>
                        {item.name}
                      </div>
                      <div className='flex items-center justify-between text-stone-400 mt-0.5 text-[11px] font-mono'>
                        <span>{item.code || raw?.code || '—'}</span>
                        {isCanon ? (
                          <span className='text-stone-400' title='Canon'>
                            ✓
                          </span>
                        ) : isPending ? (
                          <span className='px-1 py-0.2 rounded-full font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'>
                            !
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className='pt-2 border-t border-stone-100 dark:border-stone-800'>
                <button
                  type='button'
                  onClick={onAddEntity}
                  className='w-full py-1.5 px-3 rounded-lg border border-dashed border-stone-300 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-300 flex items-center justify-center gap-1.5 cursor-pointer transition-colors'
                >
                  <Plus className='w-3.5 h-3.5' />
                  <span>+ Mục mới</span>
                </button>
              </div>
            </>
          )}
        </div>

        {/* CỘT CHI TIẾT */}
        <div className='bg-white dark:bg-stone-900 rounded-xl border border-stone-200 dark:border-stone-800 p-5 shadow-xs'>
          {activeCat === 'char' ? (
            !selectedItem ? (
              <EmptyState
                icon={<User className='w-8 h-8 text-stone-300' />}
                title='Series chưa có nhân vật nào.'
                action={
                  <button
                    type='button'
                    onClick={onAddEntity}
                    className='px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer'
                  >
                    + Nhân vật
                  </button>
                }
              />
            ) : (
              <div className='space-y-4'>
                {/* Header nhân vật */}
                <div className='flex items-start justify-between gap-3 border-b border-stone-100 dark:border-stone-800 pb-3'>
                  <div>
                    <h2 className='text-lg font-bold text-stone-900 dark:text-stone-100'>
                      {selectedItem.name}
                    </h2>
                    <p className='text-xs text-stone-500 mt-0.5'>
                      {selectedItem.roleOrType || 'Nhân vật'} · {characterEras.length} giai đoạn
                      (era)
                    </p>
                  </div>
                  <button
                    type='button'
                    onClick={() => onAddEra(selectedItem)}
                    className='inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-300 cursor-pointer shadow-2xs'
                  >
                    <Plus className='w-3.5 h-3.5' />
                    <span>+ Era</span>
                  </button>
                </div>

                {/* Khối chọn era (era-tabs chia đều) */}
                <div className='grid grid-flow-col auto-cols-fr gap-2 border border-stone-200 dark:border-stone-700 rounded-xl p-1 bg-stone-50/60 dark:bg-stone-800/40'>
                  {characterEras.map((era) => {
                    const isEraSel = currentEra?.index === era.index;
                    return (
                      <button
                        key={era.index}
                        type='button'
                        onClick={() => handleSelectEra(era.index)}
                        className={`py-2 px-3 rounded-lg text-center cursor-pointer transition-all ${
                          isEraSel
                            ? 'bg-white dark:bg-stone-900 text-orange-600 font-bold border border-orange-500/40 shadow-xs'
                            : 'text-stone-600 dark:text-stone-400 hover:text-stone-900'
                        }`}
                      >
                        <div className='text-xs font-semibold truncate'>{era.name}</div>
                        <div className='text-[10px] text-stone-400 font-mono truncate mt-0.5'>
                          {era.range}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Lưới 200px 1fr: ảnh concept 3/4 · bảng */}
                <div className='grid grid-cols-1 md:grid-cols-[200px_1fr] gap-4 items-start pt-1'>
                  {/* Ảnh concept 3/4 */}
                  <div className='aspect-[3/4] rounded-lg overflow-hidden border border-stone-200 dark:border-stone-700 bg-stone-100 dark:bg-stone-800 flex items-center justify-center relative'>
                    {(currentEra?.revision as any)?.conceptImageUrl ? (
                      <AuthenticatedImage
                        src={(currentEra?.revision as any)?.conceptImageUrl}
                        alt={selectedItem.name}
                        className='w-full h-full object-cover'
                      />
                    ) : (
                      <div className='flex flex-col items-center justify-center p-4 text-center text-stone-400 gap-1.5'>
                        <ImageIcon className='w-8 h-8 opacity-40' />
                        <span className='text-[11px] font-medium'>Concept {selectedItem.name}</span>
                        <span className='text-[10px] opacity-60'>
                          {currentEra?.name} · v{(currentEra?.revision as any)?.versionNumber || 1}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Bảng thông tin */}
                  <div className='overflow-x-auto'>
                    <table className='w-full text-xs text-left border-collapse'>
                      <tbody className='divide-y divide-stone-100 dark:divide-stone-800'>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-stone-400 w-[120px]'>
                            Áp dụng
                          </td>
                          <td className='py-2.5'>
                            <Badge tone='brand'>{currentEra?.range || 'Toàn series'}</Badge>
                          </td>
                        </tr>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-stone-400'>Ngoại hình</td>
                          <td className='py-2.5 text-stone-800 dark:text-stone-200'>
                            {selectedDetails.appearance ||
                              selectedItem.description ||
                              'Chưa có đặc tả ngoại hình.'}
                          </td>
                        </tr>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-stone-400'>Tính cách</td>
                          <td className='py-2.5 text-stone-800 dark:text-stone-200'>
                            {selectedDetails.personality ||
                              selectedRaw?.artistNotes ||
                              'Chưa có đặc tả tính cách.'}
                          </td>
                        </tr>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-stone-400'>Trạng thái</td>
                          <td className='py-2.5'>
                            <div className='flex items-center gap-2'>
                              <Badge
                                tone={currentEra?.status === 'CanonLocked' ? 'success' : 'warning'}
                              >
                                {currentEra?.status === 'CanonLocked'
                                  ? 'Canon đã khóa'
                                  : 'Chờ Editor xác nhận'}
                              </Badge>
                              <span className='text-stone-400 font-mono text-[11px]'>
                                v{(currentEra?.revision as any)?.versionNumber || 1}
                              </span>
                            </div>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {characterEras.length > 1 && (
                  <p className='text-xs text-stone-400 pt-2 border-t border-stone-100 dark:border-stone-800'>
                    Artist vẽ chương nào sẽ thấy era tương ứng với chương đó.
                  </p>
                )}
              </div>
            )
          ) : !selectedItem ? (
            <EmptyState
              icon={<FileText className='w-8 h-8 text-stone-300' />}
              title={`Chưa có mục ${CATEGORY_CONFIGS.find((c) => c.key === activeCat)?.label.toLowerCase()}.`}
              action={
                <button
                  type='button'
                  onClick={onAddEntity}
                  className='px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer'
                >
                  + Mục mới
                </button>
              }
            />
          ) : (
            <div className='space-y-4'>
              {/* Header mục */}
              <div className='flex items-start justify-between gap-3 border-b border-stone-100 dark:border-stone-800 pb-3'>
                <div>
                  <h2 className='text-lg font-bold text-stone-900 dark:text-stone-100'>
                    {selectedItem.name}
                  </h2>
                  <p className='text-xs text-stone-500 mt-0.5 font-mono'>
                    {selectedItem.code || selectedRaw?.code || '—'} ·{' '}
                    {selectedItem.description?.slice(0, 50) || 'Chi tiết mục'}
                  </p>
                </div>
                <div>
                  {selectedRaw?.effectiveRevision?.reviewStatus === 'CanonLocked' ||
                  selectedRaw?.effectiveRevision?.isLocked ? (
                    <Badge tone='success'>Canon đã khoá</Badge>
                  ) : selectedRaw?.effectiveRevision?.reviewStatus === 'ReworkRequired' ? (
                    <Badge tone='danger'>Đã trả Writer làm lại</Badge>
                  ) : (
                    <Badge tone='warning'>Chờ Editor xác nhận</Badge>
                  )}
                </div>
              </div>

              {/* Bối cảnh / Đạo cụ: 180px ảnh tham chiếu + bảng; loại khác chỉ bảng */}
              {activeCat === 'loc' || activeCat === 'prop' ? (
                <div className='grid grid-cols-1 md:grid-cols-[180px_1fr] gap-4 items-start'>
                  <div
                    className={`rounded-lg overflow-hidden border border-stone-200 dark:border-stone-700 bg-stone-100 dark:bg-stone-800 flex items-center justify-center relative ${
                      activeCat === 'loc' ? 'aspect-[4/3]' : 'aspect-square'
                    }`}
                  >
                    {(selectedItem as any).referenceImageUrl || selectedRaw?.referenceImageUrl ? (
                      <AuthenticatedImage
                        src={
                          (selectedItem as any).referenceImageUrl ||
                          selectedRaw?.referenceImageUrl ||
                          ''
                        }
                        alt={selectedItem.name}
                        className='w-full h-full object-cover'
                      />
                    ) : (
                      <div className='flex flex-col items-center justify-center p-3 text-center text-stone-400 gap-1'>
                        <ImageIcon className='w-6 h-6 opacity-40' />
                        <span className='text-[10px] font-medium'>Ảnh tham chiếu</span>
                        <span className='text-[10px] opacity-60 truncate max-w-[140px]'>
                          {selectedItem.name}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className='overflow-x-auto'>
                    <table className='w-full text-xs text-left border-collapse'>
                      <tbody className='divide-y divide-stone-100 dark:divide-stone-800'>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-stone-400 w-[130px]'>
                            Mô tả
                          </td>
                          <td className='py-2.5 text-stone-800 dark:text-stone-200'>
                            {selectedItem.description || '—'}
                          </td>
                        </tr>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-stone-400'>Dùng ở</td>
                          <td className='py-2.5 text-stone-800 dark:text-stone-200'>
                            {selectedDetails.chapters
                              ? selectedDetails.chapters.map((n: number) => `Ch.${n}`).join(', ')
                              : 'Toàn series'}
                          </td>
                        </tr>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-stone-400'>Ưu tiên</td>
                          <td className='py-2.5 text-stone-800 dark:text-stone-200'>
                            {String(selectedRaw?.priority || 'Chuẩn')}
                          </td>
                        </tr>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-stone-400'>
                            Kiểm tra nhất quán
                          </td>
                          <td className='py-2.5 text-stone-800 dark:text-stone-200'>
                            {selectedRaw?.strictCheck
                              ? 'Bật — AI cảnh báo khi tranh / chữ lệch mục này'
                              : 'Tắt'}
                          </td>
                        </tr>
                        <tr>
                          <td className='py-2.5 pr-3 font-medium text-stone-400'>Phiên bản</td>
                          <td className='py-2.5 text-stone-800 dark:text-stone-200 font-mono'>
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
                    <tbody className='divide-y divide-stone-100 dark:divide-stone-800'>
                      <tr>
                        <td className='py-2.5 pr-3 font-medium text-stone-400 w-[130px]'>Mô tả</td>
                        <td className='py-2.5 text-stone-800 dark:text-stone-200'>
                          {selectedItem.description || '—'}
                        </td>
                      </tr>
                      <tr>
                        <td className='py-2.5 pr-3 font-medium text-stone-400'>Dùng ở</td>
                        <td className='py-2.5 text-stone-800 dark:text-stone-200'>
                          {selectedDetails.chapters
                            ? selectedDetails.chapters.map((n: number) => `Ch.${n}`).join(', ')
                            : 'Toàn series'}
                        </td>
                      </tr>
                      <tr>
                        <td className='py-2.5 pr-3 font-medium text-stone-400'>Ưu tiên</td>
                        <td className='py-2.5 text-stone-800 dark:text-stone-200'>
                          {String(selectedRaw?.priority || 'Chuẩn')}
                        </td>
                      </tr>
                      <tr>
                        <td className='py-2.5 pr-3 font-medium text-stone-400'>
                          Kiểm tra nhất quán
                        </td>
                        <td className='py-2.5 text-stone-800 dark:text-stone-200'>
                          {selectedRaw?.strictCheck
                            ? 'Bật — AI cảnh báo khi tranh / chữ lệch mục này'
                            : 'Tắt'}
                        </td>
                      </tr>
                      <tr>
                        <td className='py-2.5 pr-3 font-medium text-stone-400'>Phiên bản</td>
                        <td className='py-2.5 text-stone-800 dark:text-stone-200 font-mono'>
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
                    <div className='font-bold text-rose-800 dark:text-rose-200'>Lý do trả về</div>
                    <div className='text-rose-700 dark:text-rose-300'>
                      {selectedRaw.effectiveRevision.reworkFeedback}
                    </div>
                  </div>
                )}

              {/* Pending notice for Producer (read-only, no canon/rework buttons) */}
              {(Boolean(selectedRaw?.pendingReviewRevision) ||
                selectedRaw?.effectiveRevision?.reviewStatus === 'ConceptSubmitted') && (
                <p className='text-xs text-stone-400 pt-2 border-t border-stone-100 dark:border-stone-800'>
                  Mục này đang chờ Editor xác nhận trước khi có thể sử dụng chính thức trong sản
                  xuất.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
