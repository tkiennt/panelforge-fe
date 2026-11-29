import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { GitBranch, ArrowRight } from 'lucide-react';
import { Panel } from '@/shared/ui/dashboard/Panel';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

export interface PipelineTabProps {
  chapterInfo: ProducerChapterInfo;
  onNavigateTab: (tab: string) => void;
}

export const PipelineTab: React.FC<PipelineTabProps> = ({ chapterInfo, onNavigateTab }) => {
  const { t } = useTranslation('production');
  const { chapter, phase, progress } = chapterInfo;

  if (phase === 'preProduction') {
    return (
      <div className='p-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-center'>
        <GitBranch className='w-10 h-10 mx-auto mb-3 text-stone-300 dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-stone-800 dark:text-stone-200 mb-1'>
          {t(
            'production.pipelineTab.notStartedTitle',
            { number: chapter.chapterNumber },
            'Chương {number} chưa bắt đầu sản xuất.',
          )}
        </h3>
        <p className='text-xs text-stone-500 dark:text-stone-400 mb-4 max-w-md mx-auto'>
          {t(
            'production.pipelineTab.notStartedDesc',
            'Chương cần hoàn thành các điều kiện ở Tiền sản xuất trước khi chuyển vào dây chuyền sản xuất.',
          )}
        </p>
        <button
          type='button'
          onClick={() => onNavigateTab('pre')}
          className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-medium cursor-pointer transition-colors'
        >
          <span>{t('production.pipelineTab.viewPreBtn', 'Xem tiền sản xuất')}</span>
          <ArrowRight className='w-3.5 h-3.5' />
        </button>
      </div>
    );
  }

  return (
    <div className='space-y-4'>
      <Panel
        title={t('production.pipelineTab.panelTitle', 'Tiến độ dây chuyền')}
        note={t(
          'production.pipelineTab.panelNote',
          { percent: progress?.percentComplete ?? 100 },
          'Tiến độ hoàn thành: {percent}%',
        )}
      >
        <div className='py-6 text-center text-xs text-stone-500 dark:text-stone-400'>
          <p className='font-medium text-stone-700 dark:text-stone-300 mb-1'>
            {phase === 'published'
              ? t('production.pipelineTab.publishedState', 'Đã bàn giao và phát hành')
              : phase === 'postProduction'
                ? t('production.pipelineTab.postState', 'Tất cả các công đoạn đã hoàn thành')
                : t('production.pipelineTab.inProgressState', 'Các công đoạn đang được thực hiện')}
          </p>
          <button
            type='button'
            onClick={() => onNavigateTab('grid')}
            className='mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-medium cursor-pointer transition-colors'
          >
            {t('production.pipelineTab.viewGridBtn', 'Xem lưới công đoạn')}
          </button>
        </div>
      </Panel>
    </div>
  );
};
