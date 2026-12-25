import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Archive, ChevronRight, Lock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { IconButton } from '@/shared/ui/Button';
import { Tooltip } from '@/shared/ui/Tooltip';
import { formatDate } from '@/shared/ui/dashboard/format';
import { phaseTokens } from '@/shared/ui/dashboard/statusTokens';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { buildChapterProductionUrl } from '@/app/routePaths';
import type { ChapterReadinessDto } from '@/services/chapter.service';
import type { StoryArcDto } from '@/services/story.service';
import { cn } from '@/lib/utils';
import type { ProducerChapterInfo } from '../../lib/chapterProduction';
import {
  CHAPTER_TAB_OF_OVERVIEW_TAB,
  OVERVIEW_TAB_OF_PHASE,
  getAcceptanceState,
  getBibleRemaining,
  getProductionPageProgress,
  isChapterScheduledRelease,
  isDueDatePassed,
} from '../../lib/seriesOverview';

export interface SeriesChapterTableProps {
  workspaceId: string;
  seriesId: string;
  chapters: ProducerChapterInfo[];
  arcs: StoryArcDto[];
  readiness: Map<string, ChapterReadinessDto | null>;
  readinessErrors: Map<string, boolean>;
  onRetryReadiness: () => void;
  onArchive: (chapter: ProducerChapterInfo['chapter']) => void;
  now: number;
}

/** Danh sách mọi chương của Series: mỗi hàng mở chương ở tab đúng giai đoạn. */
export const SeriesChapterTable: React.FC<SeriesChapterTableProps> = ({
  workspaceId,
  seriesId,
  chapters,
  arcs,
  readiness,
  readinessErrors,
  onRetryReadiness,
  onArchive,
  now,
}) => {
  const { t } = useTranslation('production');
  const k = (key: string, params?: Record<string, string | number>) =>
    t(`producerOverview.chapters.${key}`, params);

  const rows = useMemo(
    () => [...chapters].sort((a, b) => b.chapter.chapterNumber - a.chapter.chapterNumber),
    [chapters],
  );
  const arcTitles = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const arc of arcs)
      for (const id of arc.chapterIds) map.set(id, [...(map.get(id) ?? []), arc.title]);
    return map;
  }, [arcs]);

  const renderDetail = (c: ProducerChapterInfo): React.ReactNode => {
    const { chapter, phase } = c;
    if (phase === 'published')
      return chapter.publishedAt
        ? t('producerOverview.table.publishedOn', { date: formatDate(chapter.publishedAt) })
        : null;
    if (phase === 'postProduction')
      return isChapterScheduledRelease(chapter, now) && chapter.publishedAt
        ? t('producerOverview.table.waitScheduledRelease', {
            date: formatDate(chapter.publishedAt),
          })
        : t(`producerOverview.phaseTabs.acceptanceState.${getAcceptanceState(c)}`);
    if (readinessErrors.get(chapter.id))
      return (
        <InlineRetry
          className='max-w-full'
          message={t('producerOverview.panels.preReadinessError')}
          onRetry={onRetryReadiness}
        />
      );
    const ready = readiness.get(chapter.id);
    if (!ready) return '…';
    if (phase === 'preProduction') {
      const remaining = getBibleRemaining(ready);
      return remaining > 0 ? k('bibleRemaining', { count: remaining }) : null;
    }
    const { allDone, totalPages } = getProductionPageProgress(ready);
    return totalPages > 0
      ? k('pagesFinished', { done: allDone, total: totalPages })
      : t('producerOverview.table.waitNoTasks');
  };

  return (
    <ul
      data-variant='list'
      aria-label={k('title')}
      className='@container min-w-0 divide-y divide-studio-line-soft border-b border-studio-line-soft text-xs text-studio-ink'
    >
      {rows.map((c) => {
        const { chapter } = c;
        const tab = OVERVIEW_TAB_OF_PHASE[c.phase];
        const title = chapter.title || k('untitled');
        const frozen = chapter.isScriptFrozen || chapter.scriptStatus === 'Frozen';
        const overdue = c.phase !== 'published' && isDueDatePassed(c.targetReleaseDate, now);
        const arcText = arcTitles.get(chapter.id)?.join(', ');
        const detail = renderDetail(c);
        const hasReadinessError =
          c.phase !== 'published' &&
          c.phase !== 'postProduction' &&
          Boolean(readinessErrors.get(chapter.id));

        const metaParts: { key: string; node: React.ReactNode }[] = [
          {
            key: 'script',
            node: frozen ? (
              <span className='inline-flex items-center gap-1 align-bottom'>
                <Lock className='size-3 shrink-0' aria-hidden='true' />
                <span>{k('script.frozen')}</span>
              </span>
            ) : (
              k(chapter.scriptStatus === 'InReview' ? 'script.inReview' : 'script.draft')
            ),
          },
        ];
        if (chapter.targetPageCount) {
          metaParts.push({
            key: 'pages',
            node: t('stageStepper.pageProgress', {
              done: c.pageCount,
              total: chapter.targetPageCount,
            }),
          });
        } else if (c.pageCount > 0) {
          metaParts.push({
            key: 'pages',
            node: t('totalPages', { count: c.pageCount }),
          });
        }
        if (arcText) {
          metaParts.push({ key: 'arc', node: arcText });
        }
        if (c.targetReleaseDate && c.phase !== 'published') {
          metaParts.push({
            key: 'due',
            node: (
              <span
                className={cn(overdue && 'font-medium text-studio-danger')}
                title={overdue ? t('producerOverview.table.overdueDue') : undefined}
              >
                {t('producerOverview.phaseTabs.due', { date: formatDate(c.targetReleaseDate) })}
                {overdue && (
                  <span className='sr-only'> ({t('producerOverview.table.overdueDue')})</span>
                )}
              </span>
            ),
          });
        }

        return (
          <li
            key={chapter.id}
            data-testid={`overview-row-${chapter.id}`}
            className='group relative grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-1.5 py-2.5 transition-colors hover:bg-studio-hover motion-reduce:transition-none @xl:min-h-15 @xl:grid-cols-[2.25rem_minmax(0,1.5fr)_minmax(10rem,1fr)_auto]'
          >
            <span className='col-start-1 row-start-1 text-xs font-medium tabular-nums text-studio-ink-muted'>
              {chapter.chapterNumber}
            </span>
            <div className='col-start-2 row-start-1 min-w-0'>
              {/* Lớp phủ after: cả hàng là vùng bấm, trình đọc màn hình chỉ thấy một link. */}
              <Link
                to={buildChapterProductionUrl(workspaceId, seriesId, {
                  chapterId: chapter.id,
                  tab: tab && CHAPTER_TAB_OF_OVERVIEW_TAB[tab],
                })}
                title={title}
                data-testid={`overview-open-${chapter.id}`}
                className="focus-ring block max-w-full rounded-none font-serif text-sm font-bold text-studio-ink transition-colors hover:text-studio-accent-text after:absolute after:inset-0 after:content-[''] motion-reduce:transition-none"
              >
                <span className='block truncate'>{title}</span>
              </Link>
              <div className='mt-0.5 text-xs tabular-nums text-studio-ink-muted [overflow-wrap:anywhere]'>
                {metaParts.map((part, index) => (
                  <React.Fragment key={part.key}>
                    {index > 0 && ' · '}
                    {part.node}
                  </React.Fragment>
                ))}
              </div>
            </div>
            <div className='col-start-2 row-start-2 min-w-0 @xl:col-start-3 @xl:row-start-1'>
              <div className='flex items-center gap-1.5 font-medium text-studio-ink'>
                <span
                  aria-hidden='true'
                  className={cn('size-2 shrink-0 rounded-none', phaseTokens[c.phase].dot)}
                />
                <span>{k(`phase.${c.phase}`)}</span>
              </div>
              {detail != null && (
                <div
                  className={cn(
                    'mt-0.5 text-xs tabular-nums text-studio-ink-subtle',
                    hasReadinessError && 'relative z-10 w-fit max-w-full',
                  )}
                >
                  {detail}
                </div>
              )}
            </div>
            <div className='col-start-3 row-start-1 flex items-center gap-1 @xl:col-start-4'>
              {/* API từ chối chương đã phát hành nên không đưa nút ra. */}
              {chapter.status !== 'HandedOffAndPublished' && (
                <Tooltip content={k('col.archive')}>
                  <IconButton
                    size='sm'
                    className='relative z-10'
                    icon={<Archive aria-hidden='true' />}
                    aria-label={t('producerOverview.archive.action', {
                      number: chapter.chapterNumber,
                    })}
                    data-testid={`overview-archive-${chapter.id}`}
                    onClick={() => onArchive(chapter)}
                  />
                </Tooltip>
              )}
              <ChevronRight className='size-4 shrink-0 text-studio-ink-subtle' aria-hidden='true' />
            </div>
          </li>
        );
      })}
    </ul>
  );
};
