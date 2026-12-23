import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarClock, Languages } from 'lucide-react';
import type { EditionTaskDto } from '@/services/chapter-edition.service';
import { buildLettererDeskUrl } from '@/app/routePaths';
import { formatPageRange } from '@/shared/ui/dashboard/format';
import { formatWorkDeadline, workDeadlineBucket } from '@/shared/lib/workDisplay';
import { useTranslation } from '@/lib/i18n';
import { Badge } from '@/shared/ui';

const STATUS_TONE: Record<string, string> = {
  Draft: 'bg-studio-info/10 border-studio-info/30 text-studio-info',
  InReview: 'bg-studio-warning-soft border-studio-warning-line text-studio-warning',
};

interface TranslationEditionCardProps {
  workspaceId: string;
  task: EditionTaskDto;
  showSeriesHeader: boolean;
}

/** Plan 16 LTD-12: việc Dịch của Letterer trên "Việc của tôi", mở thẳng bàn ở chế độ dịch. */
export const TranslationEditionCard: React.FC<TranslationEditionCardProps> = ({
  workspaceId,
  task,
  showSeriesHeader,
}) => {
  const { t, lang } = useTranslation('collaboration');
  const pages = task.myPageNumbers.length > 0 ? task.myPageNumbers : [];
  const href = buildLettererDeskUrl(workspaceId, task.seriesId, {
    chapterId: task.chapterId,
    page: pages[0] ?? 1,
    lang: task.languageCode,
  });
  const due = task.dueDate ? new Date(task.dueDate) : null;
  const overdue = task.status === 'Draft' && workDeadlineBucket(task.dueDate) === 'overdue';

  return (
    <article
      data-testid={`edition-task-card-${task.editionId}`}
      className='rounded-2xl border border-studio-line bg-studio-paper-pure p-3 space-y-2 shadow-xs'
    >
      <div className='flex flex-wrap items-start justify-between gap-2.5'>
        <div className='space-y-1 min-w-0'>
          {showSeriesHeader && (
            <div className='inline-flex flex-wrap items-center gap-1.5 text-xs font-semibold text-studio-accent-text bg-studio-accent-soft px-2.5 py-0.5 rounded-md border border-studio-accent/30'>
              <span>{task.seriesTitle}</span>
              <span>·</span>
              <span>
                {t('taskGrid.chapterLabel', { number: task.chapterNumber })}
                {task.chapterTitle ? `: ${task.chapterTitle}` : ''}
              </span>
            </div>
          )}
          <div className='flex flex-wrap items-center gap-2'>
            <span className='inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-studio-ink text-studio-paper-pure text-xs font-bold'>
              <Languages className='w-3.5 h-3.5' aria-hidden='true' />
              {t('myWork.translation.stage', { lang: task.languageCode.toUpperCase() })}
            </span>
            <Badge
              size='sm'
              tone={
                task.status === 'Draft'
                  ? 'neutral'
                  : task.status === 'EditorApproved'
                    ? 'info'
                    : 'success'
              }
            >
              {t(`myWork.translation.status.${task.status}`)}
            </Badge>
            {overdue && (
              <Badge tone='danger' size='sm'>
                {t('taskGrid.overdue')}
              </Badge>
            )}
          </div>
          <p className='text-sm text-studio-ink'>
            {pages.length > 0
              ? formatPageRange(pages, lang)
              : t('myWork.translation.pageCount', { count: task.pageCount })}
          </p>
          {due && (
            <p className='inline-flex items-center gap-1 text-xs text-studio-ink-muted'>
              <CalendarClock className='w-3.5 h-3.5' aria-hidden='true' />
              {t('myWork.translation.due', { date: formatWorkDeadline(due) })}
            </p>
          )}
          {task.isSourceOutdated && (
            <p className='flex items-center gap-1 text-xs text-studio-warning'>
              <AlertTriangle className='w-3.5 h-3.5' aria-hidden='true' />
              {t('myWork.translation.sourceOutdated')}
            </p>
          )}
          {task.lastReviewComment && task.status === 'Draft' && (
            <p className='text-xs text-studio-danger'>{task.lastReviewComment}</p>
          )}
        </div>
        <Link
          to={href}
          data-testid={`edition-task-open-${task.editionId}`}
          className='btn-cta-primary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold'
        >
          <Languages className='w-4 h-4' aria-hidden='true' />
          {t('myWork.translation.open')}
        </Link>
      </div>
    </article>
  );
};
