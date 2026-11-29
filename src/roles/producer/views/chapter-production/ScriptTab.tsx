import React from 'react';
import { useTranslation } from '@/lib/i18n';
import { Lock, FileText } from 'lucide-react';
import { Panel } from '@/shared/ui/dashboard/Panel';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';

export interface ScriptTabProps {
  chapterInfo: ProducerChapterInfo;
  onNavigateTab: (tab: string) => void;
}

export const ScriptTab: React.FC<ScriptTabProps> = ({ chapterInfo }) => {
  const { t } = useTranslation('production');
  const { chapter, phase } = chapterInfo;
  const isLocked = phase !== 'preProduction' || chapter.isScriptFrozen;

  return (
    <div className='space-y-4'>
      <Panel
        title={t(
          'production.scriptTab.panelTitle',
          { number: chapter.chapterNumber },
          'Kịch bản chương {number}',
        )}
        actions={
          isLocked ? (
            <span className='inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300'>
              <Lock className='w-3 h-3' />
              {t('production.scriptTab.lockedBadge', 'Đã khóa')}
            </span>
          ) : (
            <span className='inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200'>
              {t('production.scriptTab.draftBadge', 'Bản thảo')}
            </span>
          )
        }
      >
        <div className='p-6 text-center text-xs text-stone-500 dark:text-stone-400'>
          <FileText className='w-8 h-8 mx-auto mb-2 text-stone-300 dark:text-stone-600' />
          <p className='font-medium text-stone-800 dark:text-stone-200 mb-1'>
            {chapter.title ||
              t(
                'production.scriptTab.untitled',
                { number: chapter.chapterNumber },
                'Chương {number}',
              )}
          </p>
          <p>
            {isLocked
              ? t(
                  'production.scriptTab.lockedDesc',
                  'Kịch bản đã được Editor duyệt và khóa để phục vụ sản xuất.',
                )
              : t(
                  'production.scriptTab.editingDesc',
                  'Writer đang biên soạn và hoàn thiện kịch bản.',
                )}
          </p>
        </div>
      </Panel>
    </div>
  );
};
