import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { BookOpen } from 'lucide-react';
import { Panel } from '@/shared/ui/dashboard/Panel';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

export interface ReadTabProps {
  chapterInfo: ProducerChapterInfo;
  currentPage?: number;
  onNavigateTab: (tab: string) => void;
}

export const ReadTab: React.FC<ReadTabProps> = ({ chapterInfo, currentPage = 1 }) => {
  const { t } = useTranslation('production');
  const { chapter, phase } = chapterInfo;

  if (phase === 'preProduction') {
    return (
      <div className='p-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-center'>
        <BookOpen className='w-10 h-10 mx-auto mb-3 text-stone-300 dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-stone-800 dark:text-stone-200 mb-1'>
          {t(
            'production.readTab.noPagesTitle',
            { number: chapter.chapterNumber },
            'Chương {number} chưa có trang vẽ.',
          )}
        </h3>
        <p className='text-xs text-stone-500 dark:text-stone-400 max-w-md mx-auto'>
          {t(
            'production.readTab.noPagesDesc',
            'Chương đang ở giai đoạn tiền sản xuất, chưa có bản vẽ để đọc.',
          )}
        </p>
      </div>
    );
  }

  return (
    <div className='space-y-4'>
      <Panel
        title={t(
          'production.readTab.panelTitle',
          { number: chapter.chapterNumber },
          'Đọc chương {number}',
        )}
        note={t(
          'production.readTab.panelNote',
          {
            page: currentPage,
            total: chapterInfo.pageCount || 1,
          },
          'Trang {page} / {total}',
        )}
      >
        <div className='py-8 text-center text-xs text-stone-500 dark:text-stone-400'>
          <BookOpen className='w-8 h-8 mx-auto mb-2 text-stone-400' />
          <p className='font-medium text-stone-700 dark:text-stone-300'>
            {chapter.title ||
              t(
                'production.readTab.chapterTitle',
                { number: chapter.chapterNumber },
                'Chương {number}',
              )}
          </p>
          <p className='mt-1 text-stone-500 dark:text-stone-400'>
            {t('production.readTab.previewHint', 'Đọc và duyệt các trang vẽ của chương.')}
          </p>
        </div>
      </Panel>
    </div>
  );
};
