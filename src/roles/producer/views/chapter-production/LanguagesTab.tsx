import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '@/lib/i18n';
import { Languages, ArrowRight, Settings, RotateCcw, Loader2 } from 'lucide-react';
import { ChapterLanguageEditions } from '@/shared/features/language-edition/ChapterLanguageEditions';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

export interface LanguagesTabProps {
  chapterInfo: ProducerChapterInfo;
  workspaceId: string;
  seriesId: string;
  originalLanguage?: string;
  releaseLanguages?: string[];
  isSeriesLoading?: boolean;
  isSeriesError?: boolean;
  onRetrySeries?: () => void;
  selectedLang?: string | null;
  onSelectLang: (lang: string | null) => void;
  onNavigateTab: (tab: string) => void;
  onShowToast?: (title: string, desc: string) => void;
}

export const LanguagesTab: React.FC<LanguagesTabProps> = ({
  chapterInfo,
  workspaceId,
  seriesId,
  originalLanguage = 'vi',
  releaseLanguages = [],
  isSeriesLoading = false,
  isSeriesError = false,
  onRetrySeries,
  selectedLang = null,
  onSelectLang,
  onNavigateTab,
  onShowToast,
}) => {
  const { t } = useTranslation('production');
  const navigate = useNavigate();
  const { chapter, phase, locked } = chapterInfo;

  // 1. Thứ tự hiển thị: đang tải → lỗi kèm nút thử lại → trống → dữ liệu
  if (isSeriesLoading) {
    return (
      <div className='p-12 text-center text-xs text-stone-500'>
        <Loader2 className='w-8 h-8 mx-auto mb-2 animate-spin text-orange-500' />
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
            className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-xs font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-700 cursor-pointer'
          >
            <RotateCcw className='w-3.5 h-3.5' />
            <span>{t('production.langTab.retryBtn', 'Thử lại')}</span>
          </button>
        )}
      </div>
    );
  }

  // 2. Tính số ngôn ngữ bằng danh sách khác ngôn ngữ gốc, bỏ trùng và không phân biệt hoa/thường (Rule 39)
  // Trong lúc chi tiết series đang tải hoặc bị lỗi, không được kết luận series chỉ có một ngôn ngữ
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
    const settingsUrl = `/workspaces/${workspaceId}/series/${seriesId}/settings`;

    return (
      <div className='p-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-center'>
        <Languages className='w-10 h-10 mx-auto mb-3 text-stone-300 dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-stone-800 dark:text-stone-200 mb-1'>
          {t('production.langTab.singleLangTitle', 'Series chỉ phát hành một ngôn ngữ.')}
        </h3>
        <p className='text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto mb-4'>
          {t(
            'production.langTab.singleLangDesc',
            'Cần thêm ngôn ngữ phát hành trong phần Cài đặt Series để bật tính năng dịch đa ngôn ngữ.',
          )}
        </p>
        {/* Nút tới route cài đặt series (§3.11.8 + Rule 38) */}
        <button
          type='button'
          onClick={() => navigate(settingsUrl)}
          className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-medium cursor-pointer transition-colors'
        >
          <Settings className='w-3.5 h-3.5 text-stone-500' />
          <span>{t('production.langTab.addReleaseLangBtn', 'Thêm ngôn ngữ phát hành')}</span>
        </button>
      </div>
    );
  }

  // 3. Trạng thái trống P17/P18: Tiền SX mở `pre`, Sản xuất mở `pipeline` (§3.11.8 + Rule 38)
  if (phase === 'preProduction' || phase === 'production') {
    const isPre = phase === 'preProduction';

    return (
      <div className='p-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-center'>
        <Languages className='w-10 h-10 mx-auto mb-3 text-stone-300 dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-stone-800 dark:text-stone-200 mb-1'>
          {t(
            'production.langTab.notReadyTitle',
            { number: chapter.chapterNumber },
            'Chương {number} chưa sẵn sàng cho đa ngôn ngữ.',
          )}
        </h3>
        <p className='text-xs text-stone-500 dark:text-stone-400 mb-4 max-w-md mx-auto'>
          {t(
            'production.langTab.notReadyDesc',
            'Bản dịch được tạo sau khi chương đã chốt: tranh và bố cục giữ nguyên, chỉ sửa chữ trong bóng thoại.',
          )}
        </p>
        <button
          type='button'
          onClick={() => onNavigateTab(isPre ? 'pre' : 'pipeline')}
          className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-medium cursor-pointer transition-colors'
        >
          <span>{t('production.langTab.viewProgressBtn', 'Xem tiến độ')}</span>
          <ArrowRight className='w-3.5 h-3.5' />
        </button>
      </div>
    );
  }

  // 4. Hậu kỳ nhưng chưa chốt: nút "Đi tới Hậu kỳ" (§3.11.8 + Rule 38)
  if (phase === 'postProduction' && !locked) {
    return (
      <div className='p-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-center'>
        <Languages className='w-10 h-10 mx-auto mb-3 text-stone-300 dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-stone-800 dark:text-stone-200 mb-1'>
          {t('production.langTab.needLockTitle', 'Chương cần được chốt trước khi tạo bản dịch.')}
        </h3>
        <p className='text-xs text-stone-500 dark:text-stone-400 mb-4 max-w-md mx-auto'>
          {t(
            'production.langTab.needLockDesc',
            'Bản dịch được tạo sau khi chương đã chốt: tranh và bố cục giữ nguyên, chỉ sửa chữ trong bóng thoại.',
          )}
        </p>
        <button
          type='button'
          onClick={() => onNavigateTab('postproduction')}
          className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-medium cursor-pointer transition-colors'
        >
          <span>{t('production.langTab.goToPostBtn', 'Đi tới Hậu kỳ')}</span>
          <ArrowRight className='w-3.5 h-3.5' />
        </button>
      </div>
    );
  }

  // 5. Đã chốt hoặc Đã phát hành: render ChapterLanguageEditions có sẵn
  // Producer nghiệm thu bản dịch (approveEdition), Publisher phát hành (publishEdition) - không thêm nút phát hành của Publisher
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
        onShowToast={onShowToast}
      />
    </div>
  );
};
