import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { Languages, ArrowRight } from 'lucide-react';
import { ChapterLanguageEditions } from '@/shared/features/language-edition/ChapterLanguageEditions';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

export interface LanguagesTabProps {
  chapterInfo: ProducerChapterInfo;
  workspaceId: string;
  seriesId: string;
  originalLanguage?: string;
  releaseLanguages?: string[];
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
  selectedLang = null,
  onSelectLang,
  onNavigateTab,
  onShowToast,
}) => {
  const { t } = useTranslation('production');
  const { chapter, phase, locked } = chapterInfo;

  // Nếu series chỉ có 1 ngôn ngữ phát hành (không có ngôn ngữ dịch nào khác)
  const isSingleLanguageSeries =
    releaseLanguages.length <= 1 &&
    (!releaseLanguages[0] || releaseLanguages[0].toLowerCase() === originalLanguage.toLowerCase());

  if (isSingleLanguageSeries) {
    return (
      <div className='p-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-center'>
        <Languages className='w-10 h-10 mx-auto mb-3 text-stone-300 dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-stone-800 dark:text-stone-200 mb-1'>
          {t('production.langTab.singleLangTitle', 'Series chỉ phát hành một ngôn ngữ.')}
        </h3>
        <p className='text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto'>
          {t(
            'production.langTab.singleLangDesc',
            'Cần thêm ngôn ngữ phát hành trong phần Cài đặt Series để bật tính năng dịch đa ngôn ngữ.',
          )}
        </p>
      </div>
    );
  }

  // Tiền SX hoặc Sản xuất: chưa tới đa ngôn ngữ
  if (phase === 'preProduction' || phase === 'production') {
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
            'Chương cần hoàn thành sản xuất và được chốt ở Hậu kỳ trước khi tạo bản dịch.',
          )}
        </p>
        <button
          type='button'
          onClick={() => onNavigateTab('pipeline')}
          className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-medium cursor-pointer transition-colors'
        >
          <span>{t('production.langTab.viewProgressBtn', 'Xem tiến độ')}</span>
          <ArrowRight className='w-3.5 h-3.5' />
        </button>
      </div>
    );
  }

  // Hậu kỳ nhưng chưa chốt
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
            'Hoàn tất thẩm định và bấm chốt chương ở tab Hậu kỳ để tạo các bản dịch cho chương này.',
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

  // Đã chốt hoặc Đã phát hành: render ChapterLanguageEditions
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
