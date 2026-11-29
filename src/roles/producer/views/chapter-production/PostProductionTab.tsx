import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { CheckSquare, ArrowRight } from 'lucide-react';
import { Panel } from '@/shared/ui/dashboard/Panel';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

export interface PostProductionTabProps {
  chapterInfo: ProducerChapterInfo;
  onNavigateTab: (tab: string) => void;
}

export const PostProductionTab: React.FC<PostProductionTabProps> = ({
  chapterInfo,
  onNavigateTab,
}) => {
  const { t } = useTranslation('production');
  const { chapter, phase, progress, locked } = chapterInfo;

  if (phase === 'preProduction') {
    return (
      <div className='p-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-center'>
        <CheckSquare className='w-10 h-10 mx-auto mb-3 text-stone-300 dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-stone-800 dark:text-stone-200 mb-1'>
          {t(
            'production.postTab.notReachedTitle',
            { number: chapter.chapterNumber },
            'Chương {number} chưa tới hậu kỳ.',
          )}
        </h3>
        <p className='text-xs text-stone-500 dark:text-stone-400 mb-4 max-w-md mx-auto'>
          {t(
            'production.postTab.preDesc',
            'Chương đang ở giai đoạn tiền sản xuất. Cần sản xuất xong trước khi chuyển sang hậu kỳ.',
          )}
        </p>
        <button
          type='button'
          onClick={() => onNavigateTab('pre')}
          className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-medium cursor-pointer transition-colors'
        >
          <span>{t('production.postTab.viewPreBtn', 'Xem tiền sản xuất')}</span>
          <ArrowRight className='w-3.5 h-3.5' />
        </button>
      </div>
    );
  }

  if (phase === 'production') {
    return (
      <div className='p-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-center'>
        <CheckSquare className='w-10 h-10 mx-auto mb-3 text-stone-300 dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-stone-800 dark:text-stone-200 mb-1'>
          {t(
            'production.postTab.notReachedTitle',
            { number: chapter.chapterNumber },
            'Chương {number} chưa tới hậu kỳ.',
          )}
        </h3>
        <p className='text-xs text-stone-500 dark:text-stone-400 mb-4 max-w-md mx-auto'>
          {t(
            'production.postTab.inProductionDesc',
            { percent: progress?.percentComplete ?? 0 },
            'Các công đoạn sản xuất đang được tiến hành ({percent}% hoàn thành). Khi xong tất cả các trang sẽ chuyển sang hậu kỳ.',
          )}
        </p>
        <button
          type='button'
          onClick={() => onNavigateTab('pipeline')}
          className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-medium cursor-pointer transition-colors'
        >
          <span>{t('production.postTab.viewPipelineBtn', 'Xem pipeline')}</span>
          <ArrowRight className='w-3.5 h-3.5' />
        </button>
      </div>
    );
  }

  return (
    <div className='space-y-4'>
      <Panel
        title={t(
          'production.postTab.panelTitle',
          { number: chapter.chapterNumber },
          'Hậu kỳ chương {number}',
        )}
        actions={
          locked ? (
            <span className='inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200'>
              <span className='size-1.5 rounded-full bg-emerald-500' />
              {t('production.postTab.lockedStatus', 'Đã chốt')}
            </span>
          ) : (
            <span className='inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200'>
              <span className='size-1.5 rounded-full bg-amber-500' />
              {t('production.postTab.readyStatus', 'Sẵn sàng chốt')}
            </span>
          )
        }
      >
        <div className='py-6 text-center text-xs text-stone-500 dark:text-stone-400'>
          <p className='font-medium text-stone-700 dark:text-stone-300 mb-1'>
            {phase === 'published'
              ? t(
                  'production.postTab.publishedText',
                  'Chương đã bàn giao cho Publisher và phát hành.',
                )
              : locked
                ? t(
                    'production.postTab.lockedText',
                    'Chương đã được chốt, sẵn sàng bàn giao Publisher hoặc tạo bản đa ngôn ngữ.',
                  )
                : t('production.postTab.reviewCheckText', 'Kiểm tra trước khi chốt chương.')}
          </p>
        </div>
      </Panel>
    </div>
  );
};
