import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { LayoutGrid, ArrowRight } from 'lucide-react';
import { TaskGridBoard } from '@/shared/features/pipeline-board/TaskGridBoard';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

export interface GridTabProps {
  chapterInfo: ProducerChapterInfo;
  workspaceId: string;
  seriesId: string;
  currentUserId?: string;
  currentUserRole?: string | null;
  onNavigateTab: (tab: string) => void;
  onShowToast?: (title: string, desc: string) => void;
}

export const GridTab: React.FC<GridTabProps> = ({
  chapterInfo,
  workspaceId,
  seriesId,
  currentUserId,
  currentUserRole,
  onNavigateTab,
  onShowToast,
}) => {
  const { t } = useTranslation('production');
  const { chapter, phase, locked } = chapterInfo;

  if (phase === 'preProduction') {
    return (
      <div className='p-8 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-center'>
        <LayoutGrid className='w-10 h-10 mx-auto mb-3 text-stone-300 dark:text-stone-600' />
        <h3 className='text-sm font-semibold text-stone-800 dark:text-stone-200 mb-1'>
          {t(
            'production.gridTab.notStartedTitle',
            { number: chapter.chapterNumber },
            'Chương {number} chưa bắt đầu sản xuất.',
          )}
        </h3>
        <p className='text-xs text-stone-500 dark:text-stone-400 mb-4 max-w-md mx-auto'>
          {t(
            'production.gridTab.notStartedDesc',
            'Lưới công đoạn chỉ mở sau khi chương được bắt đầu sản xuất.',
          )}
        </p>
        <button
          type='button'
          onClick={() => onNavigateTab('pre')}
          className='inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-50 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-medium cursor-pointer transition-colors'
        >
          <span>{t('production.gridTab.viewPreBtn', 'Xem tiền sản xuất')}</span>
          <ArrowRight className='w-3.5 h-3.5' />
        </button>
      </div>
    );
  }

  return (
    <div className='space-y-4'>
      <TaskGridBoard
        chapterId={chapter.id}
        seriesId={seriesId}
        workspaceId={workspaceId}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole || 'PRODUCER'}
        isProducer={true}
        isEditor={false}
        isChapterLocked={locked}
        onShowToast={onShowToast}
      />
    </div>
  );
};
