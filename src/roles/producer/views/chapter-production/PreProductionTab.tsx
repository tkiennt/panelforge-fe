import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { CheckCircle2, ShieldCheck, FileText, Users } from 'lucide-react';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { formatDate } from '@/shared/ui/dashboard/format';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

export interface PreProductionTabProps {
  chapterInfo: ProducerChapterInfo;
  onNavigateTab: (tab: string) => void;
}

export const PreProductionTab: React.FC<PreProductionTabProps> = ({
  chapterInfo,
  onNavigateTab,
}) => {
  const { t } = useTranslation('production');
  const { chapter, phase } = chapterInfo;
  const isPastPreProduction = phase !== 'preProduction';

  if (isPastPreProduction) {
    const startedText =
      chapter.status === 'HandedOffAndPublished'
        ? t('production.preTab.publishedText', 'Chương đã phát hành')
        : t(
            'production.preTab.startedText',
            { date: formatDate(chapter.createdAt) },
            'Bắt đầu sản xuất {date}',
          );

    return (
      <div className='space-y-4'>
        <Panel
          title={t('production.preTab.panelTitle', 'Tiền sản xuất')}
          actions={
            <span className='inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200'>
              <span className='size-1.5 rounded-full bg-emerald-500' aria-hidden='true' />
              {t('production.preTab.completedChip', 'Đã hoàn tất')}
            </span>
          }
        >
          <div className='divide-y divide-stone-100 dark:divide-stone-800 text-xs'>
            <div className='py-2.5 flex items-center justify-between'>
              <div className='flex items-center gap-2'>
                <CheckCircle2 className='w-4 h-4 text-emerald-600 shrink-0' aria-hidden='true' />
                <span className='font-semibold text-stone-800 dark:text-stone-200'>
                  {t('production.preTab.checkScript', 'Kịch bản')}
                </span>
              </div>
              <span className='text-stone-500 dark:text-stone-400'>
                {t('production.preTab.scriptLocked', 'Đã khóa')}
              </span>
            </div>

            <div className='py-2.5 flex items-center justify-between'>
              <div className='flex items-center gap-2'>
                <CheckCircle2 className='w-4 h-4 text-emerald-600 shrink-0' aria-hidden='true' />
                <span className='font-semibold text-stone-800 dark:text-stone-200'>
                  {t('production.preTab.checkBible', 'Series Bible')}
                </span>
              </div>
              <span className='text-stone-500 dark:text-stone-400'>
                {t('production.preTab.bibleLocked', 'Canon đã khóa')}
              </span>
            </div>

            <div className='py-2.5 flex items-center justify-between'>
              <div className='flex items-center gap-2'>
                <CheckCircle2 className='w-4 h-4 text-emerald-600 shrink-0' aria-hidden='true' />
                <span className='font-semibold text-stone-800 dark:text-stone-200'>
                  {t('production.preTab.checkAssignment', 'Phân công')}
                </span>
              </div>
              <span className='text-stone-500 dark:text-stone-400'>
                {t('production.preTab.assignmentComplete', 'Đủ công đoạn')}
              </span>
            </div>
          </div>

          <div className='mt-3 pt-3 border-t border-stone-100 dark:border-stone-800 text-xs text-stone-500 dark:text-stone-400'>
            {startedText}
          </div>
        </Panel>
      </div>
    );
  }

  // Tiền sản xuất đang diễn ra (sẽ hoàn thiện chi tiết ở prod-03)
  return (
    <div className='grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-4'>
      <Panel
        title={t('production.preTab.conditionsTitle', 'Điều kiện bắt đầu sản xuất')}
        note={t('production.preTab.conditionsNote', 'Các điều kiện cần đạt trước khi vào sản xuất')}
      >
        <div className='space-y-3 text-xs'>
          <div className='p-3 rounded-lg border border-stone-200 dark:border-stone-800 flex items-center justify-between'>
            <div className='flex items-center gap-2.5'>
              <FileText className='w-4 h-4 text-stone-500 shrink-0' />
              <div>
                <p className='font-semibold text-stone-900 dark:text-stone-100'>
                  {t('production.preTab.conditionScript', 'Kịch bản')}
                </p>
                <p className='text-stone-500 dark:text-stone-400'>
                  {t('production.preTab.conditionScriptDesc', 'Writer nộp, Editor duyệt rồi khóa')}
                </p>
              </div>
            </div>
            <button
              type='button'
              onClick={() => onNavigateTab('script')}
              className='px-2.5 py-1 rounded border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer font-medium'
            >
              {t('production.preTab.viewScriptBtn', 'Xem kịch bản')}
            </button>
          </div>

          <div className='p-3 rounded-lg border border-stone-200 dark:border-stone-800 flex items-center justify-between'>
            <div className='flex items-center gap-2.5'>
              <ShieldCheck className='w-4 h-4 text-stone-500 shrink-0' />
              <div>
                <p className='font-semibold text-stone-900 dark:text-stone-100'>
                  {t('production.preTab.conditionBible', 'Series Bible')}
                </p>
                <p className='text-stone-500 dark:text-stone-400'>
                  {t(
                    'production.preTab.conditionBibleDesc',
                    'Nhân vật xuất hiện trong chương phải được xác nhận',
                  )}
                </p>
              </div>
            </div>
            <button
              type='button'
              onClick={() => onNavigateTab('script')}
              className='px-2.5 py-1 rounded border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer font-medium'
            >
              {t('production.preTab.viewBibleBtn', 'Xem Bible')}
            </button>
          </div>

          <div className='p-3 rounded-lg border border-stone-200 dark:border-stone-800 flex items-center justify-between'>
            <div className='flex items-center gap-2.5'>
              <Users className='w-4 h-4 text-stone-500 shrink-0' />
              <div>
                <p className='font-semibold text-stone-900 dark:text-stone-100'>
                  {t('production.preTab.conditionAssignment', 'Phân công nhân sự')}
                </p>
                <p className='text-stone-500 dark:text-stone-400'>
                  {t(
                    'production.preTab.conditionAssignmentDesc',
                    'Phân công nhân sự cho các công đoạn',
                  )}
                </p>
              </div>
            </div>
            <button
              type='button'
              onClick={() => onNavigateTab('grid')}
              className='px-2.5 py-1 rounded border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 cursor-pointer font-medium'
            >
              {t('production.preTab.viewGridBtn', 'Phân công')}
            </button>
          </div>
        </div>
      </Panel>

      <Panel title={t('production.preTab.decisionTitle', 'Quyết định')}>
        <div className='text-xs space-y-3'>
          <p className='text-stone-600 dark:text-stone-400'>
            {t(
              'production.preTab.decisionDesc',
              'Khi tất cả điều kiện bắt buộc đạt, Producer có thể bắt đầu sản xuất chương.',
            )}
          </p>
          <button
            type='button'
            disabled
            className='w-full py-2 px-3 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-400 dark:text-stone-500 font-medium cursor-not-allowed text-center'
          >
            {t('production.preTab.startProductionBtn', 'Bắt đầu sản xuất')}
          </button>
        </div>
      </Panel>
    </div>
  );
};
