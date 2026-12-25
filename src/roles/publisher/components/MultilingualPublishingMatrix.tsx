import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  Clock,
  Languages,
  Send,
  Tag,
} from 'lucide-react';
import type { PublisherManagedChapterDto } from '@/services/publisher.service';
import type {
  ChapterLanguageStatusDto,
  ChapterManageDto,
  ContentLanguage,
} from '@/services/payment.service';
import {
  formatContentLanguageName,
  formatEditionPricingLabel,
  getEditionStatusDisplay,
} from '@/shared/lib/multilingual';
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  Pagination,
  Pressable,
  SearchInput,
  Spinner,
  useClientPagination,
} from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';

const MATRIX_PAGE_SIZE = 20;

export type SeriesPublishingTab = 'matrix' | 'editions' | 'pricing' | 'chapters';

interface MultilingualPublishingMatrixProps {
  seriesId: string;
  chapters: PublisherManagedChapterDto[];
  originalLanguage: ContentLanguage;
  releaseLanguages: ContentLanguage[];
  manageByChapterId: Record<string, ChapterManageDto>;
  loadingEditions: boolean;
  uiLang: string;
  mode: 'matrix' | 'editions' | 'pricing';
  selectedLanguageFilter: string;
  onSelectLanguageFilter: (lang: string) => void;
  onOpenEditionDetail: (chapterId: string, lang: ContentLanguage) => void;
  onOpenSeriesInsights: (lang?: ContentLanguage) => void;
  onOpenPublishModal?: (chapter: PublisherManagedChapterDto) => void;
  onSwitchToMatrix?: (lang: ContentLanguage) => void;
}

export const MultilingualPublishingMatrix: React.FC<MultilingualPublishingMatrixProps> = ({
  chapters,
  originalLanguage,
  releaseLanguages,
  manageByChapterId,
  loadingEditions,
  uiLang,
  mode,
  selectedLanguageFilter,
  onSelectLanguageFilter,
  onOpenEditionDetail,
  onOpenSeriesInsights,
  onOpenPublishModal,
  onSwitchToMatrix,
}) => {
  const { t, lang } = useTranslation('publisher');
  const { t: tCommon } = useTranslation('common');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const visibleLanguages = useMemo(() => {
    if (selectedLanguageFilter && selectedLanguageFilter !== 'all') {
      return releaseLanguages.filter((l) => l === selectedLanguageFilter);
    }
    return releaseLanguages;
  }, [releaseLanguages, selectedLanguageFilter]);

  const sortedChapters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...chapters]
      .sort((a, b) => a.chapterNumber - b.chapterNumber)
      .filter((chap) => {
        if (q) {
          const matchNum = String(chap.chapterNumber).includes(q);
          const matchTitle = (chap.title || '').toLowerCase().includes(q);
          if (!matchNum && !matchTitle) return false;
        }
        if (statusFilter === 'all') return true;
        const manage = manageByChapterId[chap.chapterId];
        return visibleLanguages.some((langCode) => {
          const ed = manage?.languages?.find((l) => l.language === langCode);
          const st = getEditionStatusDisplay(ed, uiLang);
          return st.key === statusFilter;
        });
      });
  }, [chapters, searchQuery, statusFilter, manageByChapterId, visibleLanguages, uiLang]);

  const chapterPage = useClientPagination(
    sortedChapters,
    MATRIX_PAGE_SIZE,
    `${mode}|${searchQuery}|${statusFilter}|${selectedLanguageFilter}`,
  );

  // Aggregate per-language stats for Language Edition Cards
  const languageCards = useMemo(() => {
    return releaseLanguages.map((langCode) => {
      let published = 0;
      let ready = 0;
      let translating = 0;
      let unconfiguredPrice = 0;
      let missing = 0;

      chapters.forEach((chap) => {
        const manage = manageByChapterId[chap.chapterId];
        const ed = manage?.languages?.find((l) => l.language === langCode);
        const st = getEditionStatusDisplay(ed, uiLang);
        if (st.key === 'published') published += 1;
        else if (st.key === 'approved') ready += 1;
        else if (st.key === 'draft' || st.key === 'in_review') translating += 1;
        else missing += 1;

        if (ed && !ed.isMonetizationConfigured) {
          unconfiguredPrice += 1;
        }
      });

      return {
        langCode,
        isOriginal: langCode === originalLanguage,
        totalChapters: chapters.length,
        published,
        ready,
        translating,
        missing,
        unconfiguredPrice,
      };
    });
  }, [releaseLanguages, originalLanguage, chapters, manageByChapterId, uiLang]);

  if (loadingEditions && Object.keys(manageByChapterId).length === 0) {
    return (
      <div className='py-12 flex flex-col items-center justify-center gap-2 text-studio-ink-subtle'>
        <Spinner size='md' tone='brand' />
        <span className='text-xs'>{t('matrix.loadingEditions')}</span>
      </div>
    );
  }

  // Tab "Ấn bản ngôn ngữ": mỗi ngôn ngữ một dòng, chỉ nêu số khác 0 để dòng đọc được trong một hơi.
  if (mode === 'editions') {
    return (
      <ul className='divide-y divide-studio-line-soft' data-testid='language-edition-list'>
        {languageCards.map((card) => {
          const extras = [
            card.ready > 0 && {
              key: 'ready',
              text: t('matrix.lineReady', { count: card.ready }),
              attention: true,
            },
            card.translating > 0 && {
              key: 'inProgress',
              text: t('matrix.lineInProgress', { count: card.translating }),
              attention: false,
            },
            card.unconfiguredPrice > 0 && {
              key: 'noPrice',
              text: t('matrix.lineNoPrice', { count: card.unconfiguredPrice }),
              attention: true,
            },
          ].filter(Boolean) as { key: string; text: string; attention: boolean }[];
          return (
            <li
              key={card.langCode}
              data-testid={`language-edition-row-${card.langCode}`}
              className='flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4'
            >
              <div className='min-w-0 space-y-0.5'>
                <h3 className='text-sm font-semibold text-studio-ink'>
                  {formatContentLanguageName(card.langCode, uiLang)}
                  {card.isOriginal && (
                    <span className='font-normal text-studio-ink-subtle'>
                      {t('matrix.sourceSuffix')}
                    </span>
                  )}
                </h3>
                <p className='text-xs text-studio-ink-muted tabular-nums'>
                  {t('matrix.publishedProgress', {
                    done: card.published,
                    total: card.totalChapters,
                  })}
                  {extras.map((part) => (
                    <React.Fragment key={part.key}>
                      {' · '}
                      <span
                        className={part.attention ? 'font-medium text-studio-warning' : undefined}
                      >
                        {part.text}
                      </span>
                    </React.Fragment>
                  ))}
                </p>
              </div>
              <div className='flex shrink-0 flex-wrap items-center gap-2'>
                <Button
                  size='sm'
                  variant='ghost'
                  onClick={() => onOpenSeriesInsights(card.langCode)}
                  leadingIcon={<BarChart3 />}
                >
                  {t('matrix.editionAnalytics')}
                </Button>
                <Button
                  size='sm'
                  onClick={() => onSwitchToMatrix?.(card.langCode)}
                  trailingIcon={<ArrowRight />}
                >
                  {t('matrix.manageEdition')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    );
  }

  // ── SHARED FILTER BAR FOR PUBLISHING MATRIX & PRICING MATRIX ──
  const renderCell = (
    chap: PublisherManagedChapterDto,
    langCode: ContentLanguage,
    ed?: ChapterLanguageStatusDto,
    totalPages: number = chap.pageCount,
  ) => {
    const statusInfo = getEditionStatusDisplay(ed, uiLang);
    const priceInfo = formatEditionPricingLabel(ed, uiLang);
    const isOrig = langCode === originalLanguage;

    // Ấn bản chưa chuẩn bị là trạng thái mặc định của đa số ô: chỉ ghi "—" để không lặp chữ khắp bảng.
    if (statusInfo.key === 'missing') {
      return (
        <Pressable
          type='button'
          onClick={() => onOpenEditionDetail(chap.chapterId, langCode)}
          data-testid={`${mode === 'pricing' ? 'pricing' : 'matrix'}-cell-${chap.chapterId}-${langCode}`}
          aria-label={`${t('matrix.openEdition')}: ${formatContentLanguageName(langCode, uiLang)}, ${statusInfo.label}`}
          title={statusInfo.label}
          className='focus-ring flex min-h-9 w-full cursor-pointer items-center rounded-lg px-1 text-left text-studio-ink-subtle hover:bg-studio-hover'
        >
          —
        </Pressable>
      );
    }

    if (mode === 'pricing') {
      return (
        <Pressable
          type='button'
          onClick={() => onOpenEditionDetail(chap.chapterId, langCode)}
          data-testid={`pricing-cell-${chap.chapterId}-${langCode}`}
          className='w-full text-left rounded-xl border border-studio-line-soft/90 hover:border-studio-accent bg-studio-paper-card hover:bg-[#FFF9F3] p-2.5 transition-all cursor-pointer space-y-1'
        >
          <div className='flex items-center justify-between gap-1.5'>
            <span
              className={`text-xs font-bold ${
                priceInfo.tone === 'paid'
                  ? 'text-studio-accent-text'
                  : priceInfo.tone === 'free'
                    ? 'text-studio-success'
                    : 'text-studio-warning'
              }`}
            >
              {priceInfo.label}
            </span>
            <Tag className='w-3 h-3 text-studio-ink-subtle shrink-0' />
          </div>
          <div className='text-xs text-studio-ink-subtle flex items-center justify-between gap-1'>
            <span>
              {ed?.isPaid && ed.isMonetizationConfigured
                ? t('matrix.freePreviewPages', { count: ed.freePreviewPages })
                : statusInfo.label}
            </span>
          </div>
        </Pressable>
      );
    }

    // Publishing Matrix Cell
    return (
      <div data-testid={`matrix-cell-${chap.chapterId}-${langCode}`} className='space-y-2'>
        <div className='flex items-center justify-between gap-1.5 flex-wrap'>
          {/* Chỉ ô chờ Publisher phát hành mới là badge; các trạng thái khác là chấm màu + chữ. */}
          {statusInfo.key === 'approved' ? (
            <Badge
              size='sm'
              dot={statusInfo.dotClass}
              className={`gap-1 font-semibold ${statusInfo.badgeClass}`}
            >
              <span>{statusInfo.label}</span>
            </Badge>
          ) : (
            <span className='inline-flex items-center gap-1.5 text-xs text-studio-ink-muted'>
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusInfo.dotClass}`}
                aria-hidden='true'
              />
              {statusInfo.label}
            </span>
          )}
          <span
            className={`text-xs font-semibold ${
              priceInfo.tone === 'paid'
                ? 'text-studio-accent-text'
                : priceInfo.tone === 'free'
                  ? 'text-studio-success'
                  : 'text-studio-warning'
            }`}
          >
            {priceInfo.label}
          </span>
        </div>

        <div className='flex items-center justify-between gap-2 text-xs text-studio-ink-subtle'>
          <span>
            {ed && totalPages > 0 && !isOrig
              ? t('matrix.translatedPages', { done: ed.translatedPages, total: totalPages })
              : isOrig && chap.publishAt && new Date(chap.publishAt) > new Date()
                ? t('matrix.scheduledDate', {
                    date: new Intl.DateTimeFormat(lang).format(new Date(chap.publishAt)),
                  })
                : null}
          </span>

          <div className='flex items-center gap-1.5'>
            {isOrig && chap.status === 'ChapterApproved' && onOpenPublishModal && (
              <Button
                size='sm'
                variant='primary'
                className='min-h-6 px-2 py-0.5 [&_svg]:size-3'
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenPublishModal(chap);
                }}
                leadingIcon={<Send />}
              >
                {t('matrix.publish')}
              </Button>
            )}
            <Pressable
              type='button'
              onClick={() => onOpenEditionDetail(chap.chapterId, langCode)}
              aria-label={t('matrix.openEdition')}
              title={t('matrix.openEdition')}
              className='focus-ring cursor-pointer rounded-md p-1 text-studio-ink-subtle hover:text-studio-accent-text hover:bg-studio-hover'
            >
              <ChevronRight className='w-4 h-4' aria-hidden='true' />
            </Pressable>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className='space-y-4'>
      {/* Matrix Controls: Search + Language Filter + Status Filter */}
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex flex-wrap items-center gap-2 flex-1'>
          <SearchInput
            type='text'
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('matrix.searchPlaceholder')}
            clearLabel={tCommon('clear')}
            className='min-w-[180px] flex-1 max-w-xs'
          />

          <div className='flex items-center gap-1.5'>
            <Languages className='w-3.5 h-3.5 text-studio-accent-text' />
            <select
              aria-label={t('matrix.filterByLanguage')}
              value={selectedLanguageFilter}
              onChange={(e) => onSelectLanguageFilter(e.target.value)}
              className='px-2.5 py-1.5 rounded-xl border border-studio-line bg-studio-paper-pure text-xs font-medium text-studio-ink cursor-pointer'
            >
              <option value='all'>{t('matrix.allLanguages')}</option>
              {releaseLanguages.map((l) => (
                <option key={l} value={l}>
                  {formatContentLanguageName(l, uiLang)}
                  {l === originalLanguage ? t('matrix.sourceSuffix') : ''}
                </option>
              ))}
            </select>
          </div>

          {mode === 'matrix' && (
            <select
              aria-label={t('matrix.filterByStatus')}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className='px-2.5 py-1.5 rounded-xl border border-studio-line bg-studio-paper-pure text-xs font-medium text-studio-ink cursor-pointer'
            >
              <option value='all'>{t('matrix.allStatuses')}</option>
              <option value='published'>{t('matrix.statusPublished')}</option>
              <option value='approved'>{t('matrix.statusReadyToPublish')}</option>
              <option value='in_review'>{t('matrix.statusInReview')}</option>
              <option value='draft'>{t('matrix.statusTranslating')}</option>
              <option value='missing'>{t('matrix.statusNotPrepared')}</option>
            </select>
          )}
        </div>

        <div className='text-xs text-studio-ink-subtle flex items-center gap-2'>
          <span>
            {t('matrix.countsSummary', {
              chapters: sortedChapters.length,
              editions: visibleLanguages.length,
            })}
          </span>
        </div>
      </div>

      {mode === 'pricing' && (
        <div className='px-3.5 py-2 rounded-xl bg-studio-warning-soft border border-studio-warning-line text-xs text-studio-warning flex items-center justify-between gap-2 flex-wrap'>
          <span>{t('matrix.pricingNotice')}</span>
        </div>
      )}

      {/* Matrix Table */}
      {sortedChapters.length === 0 ? (
        <EmptyState title={t('matrix.emptyFiltered')} />
      ) : (
        <DataTable minWidth={640} density='compact'>
          <thead className='sticky top-0 z-10'>
            <tr>
              <th className='text-left font-bold text-studio-ink-muted sticky left-0 bg-studio-hover z-20 border-r border-studio-line-soft min-w-[200px]'>
                {t('matrix.sourceChapterColumn')}
              </th>
              {visibleLanguages.map((langCode) => (
                <th key={langCode} className='text-left font-bold text-studio-ink min-w-[230px]'>
                  {formatContentLanguageName(langCode, uiLang)}
                  {langCode === originalLanguage && (
                    <span className='font-normal text-studio-ink-subtle'>
                      {t('matrix.sourceSuffix')}
                    </span>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className='divide-y divide-studio-line-soft'>
            {chapterPage.pageItems.map((chap) => {
              const manage = manageByChapterId[chap.chapterId];
              const totalPages = manage?.pages?.length ?? chap.pageCount ?? 0;
              return (
                <tr key={chap.chapterId} className='hover:bg-studio-paper-card/80'>
                  <td className='px-4 py-3 sticky left-0 bg-studio-paper-pure z-10 border-r border-studio-line align-top'>
                    <div className='font-bold text-studio-ink'>
                      {t('matrix.chapterNumber', { number: chap.chapterNumber })}
                    </div>
                    {chap.title && (
                      <div className='text-xs text-studio-ink-subtle truncate max-w-[200px] mt-0.5'>
                        {chap.title}
                      </div>
                    )}
                    <div className='text-xs text-studio-ink-subtle mt-1 flex items-center gap-1.5'>
                      {chap.status === 'HandedOffAndPublished' ? (
                        <CheckCircle2 className='w-3 h-3 text-studio-success' />
                      ) : (
                        <Clock className='w-3 h-3 text-studio-warning' />
                      )}
                      <span>{t('matrix.pageCount', { count: totalPages })}</span>
                    </div>
                  </td>
                  {visibleLanguages.map((langCode) => {
                    const ed = manage?.languages?.find((l) => l.language === langCode);
                    return (
                      <td key={langCode} className='px-3 py-2.5 align-top'>
                        {renderCell(chap, langCode, ed, totalPages)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </DataTable>
      )}
      {chapterPage.totalPages > 1 && (
        <Pagination
          page={chapterPage.page}
          totalPages={chapterPage.totalPages}
          onPageChange={chapterPage.setPage}
          shown={chapterPage.pageItems.length}
          total={chapterPage.total}
          unit={t('matrix.chapterUnit')}
          className='border-t-0 px-0'
        />
      )}
    </div>
  );
};
