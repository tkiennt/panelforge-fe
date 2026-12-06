import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { Languages, ArrowRight, RotateCcw } from 'lucide-react';
import { Spinner } from '@/shared/ui';
import { ChapterLanguageEditions } from '@/shared/features/language-edition/ChapterLanguageEditions';
import { canOpenEditionFor } from '@/shared/features/language-edition/editionFlow';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

export interface LanguagesTabProps {
  chapterInfo: ProducerChapterInfo;
  workspaceId: string;
  seriesId: string;
  originalLanguage?: string;
  releaseLanguages?: string[];
  /** Series bật ảnh AI: Editor cũng được giao dịch. */
  aiSeries?: boolean;
  isSeriesLoading?: boolean;
  isSeriesError?: boolean;
  onRetrySeries?: () => void;
  selectedLang?: string | null;
  onSelectLang: (lang: string | null) => void;
  onNavigateTab: (tab: string) => void;
  onShowToast?: (title: string, desc: string) => void;
  /** Nằm trong tab Hậu kỳ: không chiếm chỗ khi series một ngôn ngữ, chương lưu trữ hay đang tải. */
  embedded?: boolean;
}

export const LanguagesTab: React.FC<LanguagesTabProps> = ({
  chapterInfo,
  workspaceId,
  seriesId,
  originalLanguage = 'vi',
  releaseLanguages = [],
  aiSeries = false,
  isSeriesLoading = false,
  isSeriesError = false,
  onRetrySeries,
  selectedLang = null,
  onSelectLang,
  onNavigateTab,
  onShowToast,
  embedded = false,
}) => {
  const { t } = useTranslation('production');
  const navigate = useNavigate();
  const { chapter } = chapterInfo;

  if (isSeriesLoading) {
    if (embedded) return null;
    return (
      <div className='p-12 text-center text-xs text-studio-ink-subtle'>
        <Spinner size='xl' tone='brand' className='mx-auto mb-2 flex w-fit' />
        <p>{t('production.langTab.loadingSeries', 'Đang tải thông tin ngôn ngữ…')}</p>
      </div>
    );
  }

  if (isSeriesError) {
    return (
      <div className='p-8 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/20 text-center space-y-3'>
        <p className='text-xs text-rose-800 dark:text-rose-200'>
          {t('production.langTab.errorSeries', 'Không thể tải thông tin ngôn ngữ của series.')}
        </p>
        {onRetrySeries && (
          <button
            type='button'
            onClick={onRetrySeries}
            className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-studio-paper-pure dark:bg-stone-800 border border-studio-line-soft dark:border-stone-700 text-xs font-medium text-studio-ink-muted dark:text-stone-300 hover:bg-studio-paper-warm dark:hover:bg-stone-700 cursor-pointer'
          >
            <RotateCcw className='w-3.5 h-3.5' />
            <span>{t('production.langTab.retryBtn', 'Thử lại')}</span>
          </button>
        )}
      </div>
    );
  }

  const orig = (originalLanguage || 'vi').trim().toLowerCase();
  const uniqueOtherLanguages = Array.from(
    new Set(
      (releaseLanguages || [])
        .map((l) => (l || '').trim().toLowerCase())
        .filter((l) => l && l !== orig),
    ),
  );
  const isSingleLanguageSeries = uniqueOtherLanguages.length === 0;

  if (isSingleLanguageSeries) {
    if (embedded) return null;
    return (
      <div className='p-8 rounded-xl border border-studio-line-soft dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900 text-center'>
        <Languages className='w-10 h-10 mx-auto mb-3 text-studio-ink-faint dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-studio-ink dark:text-stone-200 mb-1'>
          {t('production.langTab.singleLangTitle', 'Series chỉ phát hành một ngôn ngữ.')}
        </h3>
        <p className='text-xs text-studio-ink-subtle dark:text-stone-400 max-w-md mx-auto mb-4'>
          {t(
            'production.langTab.singleLangDesc',
            'Cần thêm ngôn ngữ phát hành trong phần Cài đặt Series để bật tính năng dịch đa ngôn ngữ.',
          )}
        </p>
        <button
          type='button'
          onClick={() => navigate(`/workspaces/${workspaceId}/series/${seriesId}/settings`)}
          className='inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold cursor-pointer transition-colors shadow-2xs'
        >
          <span>{t('production.langTab.addReleaseLangBtn', 'Thêm ngôn ngữ phát hành')}</span>
          <ArrowRight className='w-3.5 h-3.5' />
        </button>
      </div>
    );
  }

  if (!canOpenEditionFor(chapter.status)) {
    if (embedded) return null;
    return (
      <div className='p-8 rounded-xl border border-studio-line-soft dark:border-stone-800 bg-studio-paper-pure dark:bg-stone-900 text-center'>
        <Languages className='w-10 h-10 mx-auto mb-3 text-studio-ink-faint dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-studio-ink dark:text-stone-200 mb-1'>
          {t(
            'production.langTab.notReadyTitle',
            { number: chapter.chapterNumber },
            'Chương {number} đã lưu trữ, không mở được bản dịch.',
          )}
        </h3>
        <p className='text-xs text-studio-ink-subtle dark:text-stone-400 mb-4 max-w-md mx-auto'>
          {t(
            'production.langTab.notReadyDesc',
            'Producer mở ấn bản và giao Letterer lúc nào cũng được, trừ chương đã lưu trữ. Letterer dịch từng trang khi Editor đã duyệt Pencil và Letterer bản gốc đã nộp trang đó.',
          )}
        </p>
        <button
          type='button'
          onClick={() => onNavigateTab('pre')}
          className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-studio-line-soft dark:border-stone-700 hover:bg-studio-paper-warm dark:hover:bg-stone-800 text-studio-ink-muted dark:text-stone-300 text-xs font-medium cursor-pointer transition-colors'
        >
          <span>{t('production.langTab.viewProgressBtn', 'Xem tiến độ')}</span>
          <ArrowRight className='w-3.5 h-3.5' />
        </button>
      </div>
    );
  }

  return (
    <div className='space-y-4'>
      <ChapterLanguageEditions
        workspaceId={workspaceId}
        seriesId={seriesId}
        chapter={chapter}
        originalLanguage={originalLanguage}
        selectedLang={selectedLang}
        onSelectLang={onSelectLang}
        isProducer={true}
        hideHandover={true}
        aiSeries={aiSeries}
        onNavigateTab={onNavigateTab}
        onShowToast={onShowToast}
      />
    </div>
  );
};
