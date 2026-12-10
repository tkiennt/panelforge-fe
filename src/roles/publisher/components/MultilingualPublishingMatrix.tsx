import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronRight,
  Clock,
  Globe,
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
import { Badge, Button, DataTable, EmptyState, SearchInput, Spinner } from '@/shared/ui';
import { useTranslation } from '@/lib/i18n';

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

  // ── MODE: LANGUAGE EDITION CARDS ──
  if (mode === 'editions') {
    return (
      <div className='space-y-4'>
        <div className='flex flex-wrap items-center justify-between gap-2 text-xs text-studio-ink-subtle'>
          <span>
            {t('matrix.editionsSummary', {
              chapters: chapters.length,
              editions: releaseLanguages.length,
            })}
          </span>
          <span className='text-xs text-studio-ink-muted'>
            {tCommon('multilingual.currencyVnd', 'Tiền tệ: VND')}
          </span>
        </div>

        <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
          {languageCards.map((card) => (
            <div
              key={card.langCode}
              data-testid={`language-edition-card-${card.langCode}`}
              className='rounded-2xl border border-studio-line bg-studio-paper-pure p-5 shadow-2xs flex flex-col justify-between gap-4'
            >
              <div className='space-y-3'>
                <div className='flex items-start justify-between gap-2'>
                  <div>
                    <div className='flex items-center gap-2 flex-wrap'>
                      <Globe className='w-4 h-4 text-studio-accent-text' />
                      <h3 className='text-sm font-bold text-studio-ink'>
                        {formatContentLanguageName(card.langCode, uiLang)}
                      </h3>
                      {card.isOriginal && (
                        <Badge tone='brand' size='sm'>
                          {tCommon('multilingual.sourceLanguage', 'Ngôn ngữ gốc')}
                        </Badge>
                      )}
                    </div>
                    <p className='text-xs text-studio-ink-subtle mt-1'>
                      {t('matrix.languageCodeCurrency', { code: card.langCode })}
                    </p>
                  </div>
                  <span className='text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200'>
                    {t('matrix.publishedProgress', {
                      done: card.published,
                      total: card.totalChapters,
                    })}
                  </span>
                </div>

                <div className='grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs'>
                  <div className='rounded-xl bg-emerald-50/60 border border-emerald-100 px-3 py-2'>
                    <div className='text-xs text-emerald-700'>{t('matrix.statPublished')}</div>
                    <div className='font-bold text-emerald-900 mt-0.5'>{card.published}</div>
                  </div>
                  <div className='rounded-xl bg-sky-50/60 border border-sky-100 px-3 py-2'>
                    <div className='text-xs text-sky-700'>{t('matrix.statReady')}</div>
                    <div className='font-bold text-sky-900 mt-0.5'>{card.ready}</div>
                  </div>
                  <div className='rounded-xl bg-amber-50/60 border border-amber-100 px-3 py-2'>
                    <div className='text-xs text-amber-800'>{t('matrix.statInProgress')}</div>
                    <div className='font-bold text-amber-900 mt-0.5'>{card.translating}</div>
                  </div>
                  <div className='rounded-xl bg-studio-paper-warm border border-studio-line-soft/80 px-3 py-2'>
                    <div className='text-xs text-studio-ink-muted'>{t('matrix.statNoPrice')}</div>
                    <div className='font-bold text-studio-ink mt-0.5'>{card.unconfiguredPrice}</div>
                  </div>
                </div>
              </div>

              <div className='pt-3 border-t border-studio-line-soft flex flex-wrap items-center justify-between gap-2'>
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
                  variant='primary'
                  onClick={() => onSwitchToMatrix?.(card.langCode)}
                  trailingIcon={<ArrowRight />}
                >
                  {t('matrix.manageEdition')}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>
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

    if (mode === 'pricing') {
      return (
        <button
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
                    ? 'text-emerald-700'
                    : 'text-amber-700'
              }`}
            >
              {priceInfo.label}
            </span>
            <Tag className='w-3 h-3 text-studio-ink-faint shrink-0' />
          </div>
          <div className='text-xs text-studio-ink-subtle flex items-center justify-between gap-1'>
            <span>
              {ed?.isPaid && ed.isMonetizationConfigured
                ? t('matrix.freePreviewPages', { count: ed.freePreviewPages })
                : statusInfo.label}
            </span>
          </div>
        </button>
      );
    }

    // Publishing Matrix Cell
    return (
      <div
        data-testid={`matrix-cell-${chap.chapterId}-${langCode}`}
        className='rounded-xl border border-studio-line-soft/90 hover:border-studio-accent bg-studio-paper-card hover:bg-[#FFF9F3] p-2.5 transition-all space-y-2'
      >
        <div className='flex items-center justify-between gap-1.5 flex-wrap'>
          <Badge
            size='sm'
            dot={statusInfo.dotClass}
            className={`gap-1 font-semibold ${statusInfo.badgeClass}`}
          >
            <span>{statusInfo.label}</span>
          </Badge>
          <span
            className={`text-xs font-semibold ${
              priceInfo.tone === 'paid'
                ? 'text-studio-accent-text'
                : priceInfo.tone === 'free'
                  ? 'text-emerald-700'
                  : 'text-amber-700'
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
                : t('matrix.pageCount', { count: totalPages })}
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
            <button
              type='button'
              onClick={() => onOpenEditionDetail(chap.chapterId, langCode)}
              aria-label={t('matrix.openEdition')}
              title={t('matrix.openEdition')}
              className='focus-ring cursor-pointer rounded-md p-1 text-studio-ink-subtle hover:text-studio-accent-text hover:bg-studio-hover'
            >
              <ChevronRight className='w-4 h-4' aria-hidden='true' />
            </button>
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
        <div className='px-3.5 py-2 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-900 flex items-center justify-between gap-2 flex-wrap'>
          <span>{t('matrix.pricingNotice')}</span>
        </div>
      )}

      {/* Matrix Table */}
      {sortedChapters.length === 0 ? (
        <EmptyState title={t('matrix.emptyFiltered')} />
      ) : (
        <DataTable
          minWidth={640}
          density='compact'
          wrapperClassName='rounded-2xl border border-studio-line bg-studio-paper-pure shadow-2xs'
        >
          <thead className='sticky top-0 z-10'>
            <tr>
              <th className='text-left font-bold text-studio-ink-muted sticky left-0 bg-studio-paper-warm z-20 border-r border-studio-line-soft min-w-[200px]'>
                {t('matrix.sourceChapterColumn')}
              </th>
              {visibleLanguages.map((langCode) => (
                <th key={langCode} className='text-left font-bold text-studio-ink min-w-[230px]'>
                  <div className='flex items-center gap-1.5'>
                    <span>{formatContentLanguageName(langCode, uiLang)}</span>
                    {langCode === originalLanguage && (
                      <Badge tone='brand' size='sm'>
                        {tCommon('multilingual.sourceShort', 'Gốc')}
                      </Badge>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className='divide-y divide-[#F0ECE3]'>
            {sortedChapters.map((chap) => {
              const manage = manageByChapterId[chap.chapterId];
              const totalPages = manage?.pages?.length ?? chap.pageCount ?? 0;
              return (
                <tr key={chap.chapterId} className='hover:bg-studio-paper-card/80'>
                  <td className='px-4 py-3 sticky left-0 bg-studio-paper-pure z-10 border-r border-[#E7E2D7] align-top'>
                    <div className='font-bold text-studio-ink'>
                      {t('matrix.chapterNumber', { number: chap.chapterNumber })}
                    </div>
                    {chap.title && (
                      <div className='text-xs text-studio-ink-subtle truncate max-w-[200px] mt-0.5'>
                        {chap.title}
                      </div>
                    )}
                    <div className='text-xs text-studio-ink-faint mt-1 flex items-center gap-1.5'>
                      {chap.status === 'HandedOffAndPublished' ? (
                        <CheckCircle2 className='w-3 h-3 text-emerald-600' />
                      ) : (
                        <Clock className='w-3 h-3 text-amber-600' />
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
    </div>
  );
};
