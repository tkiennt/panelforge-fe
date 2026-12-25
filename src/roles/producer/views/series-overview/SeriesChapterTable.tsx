import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Archive, ChevronRight, Lock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Badge } from '@/shared/ui/Badge';
import { IconButton } from '@/shared/ui/Button';
import { Tooltip } from '@/shared/ui/Tooltip';
import { DataTable } from '@/shared/ui/DataTable';
import { formatDate } from '@/shared/ui/dashboard/format';
import type { SurfaceTone } from '@/shared/ui/Surface';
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

const PHASE_TONE: Record<ProducerChapterInfo['phase'], SurfaceTone> = {
  preProduction: 'neutral',
  production: 'info',
  postProduction: 'warning',
  published: 'success',
};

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

/** Bảng mọi chương của Series (mock 01): mỗi hàng mở chương ở tab đúng giai đoạn. */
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
    <DataTable minWidth={680} wrapperClassName='rounded-[inherit]'>
      <thead>
        <tr>
          {(['number', 'title', 'arc', 'script', 'pages', 'status'] as const).map((col) => (
            <th key={col} scope='col'>
              {k(`col.${col}`)}
            </th>
          ))}
          <th>
            <span className='sr-only'>{k('col.archive')}</span>
          </th>
          <th>
            <span className='sr-only'>{k('col.open')}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((c) => {
          const { chapter } = c;
          const tab = OVERVIEW_TAB_OF_PHASE[c.phase];
          const frozen = chapter.isScriptFrozen || chapter.scriptStatus === 'Frozen';
          const overdue = c.phase !== 'published' && isDueDatePassed(c.targetReleaseDate, now);
          return (
            <tr
              key={chapter.id}
              data-testid={`overview-row-${chapter.id}`}
              className='relative [&>td]:!align-middle'
            >
              <td className='whitespace-nowrap tabular-nums'>{chapter.chapterNumber}</td>
              <td className='min-w-40'>
                {/* Lớp phủ after: cả hàng là vùng bấm, trình đọc màn hình chỉ thấy một link. */}
                <Link
                  to={buildChapterProductionUrl(workspaceId, seriesId, {
                    chapterId: chapter.id,
                    tab: tab && CHAPTER_TAB_OF_OVERVIEW_TAB[tab],
                  })}
                  data-testid={`overview-open-${chapter.id}`}
                  className='focus-ring rounded font-semibold text-studio-ink after:absolute after:inset-0'
                >
                  {chapter.title || k('untitled')}
                </Link>
                {c.targetReleaseDate && c.phase !== 'published' && (
                  <div
                    className={cn(
                      'text-xs text-studio-ink-subtle',
                      overdue && 'font-medium text-studio-danger',
                    )}
                    title={overdue ? t('producerOverview.table.overdueDue') : undefined}
                  >
                    {t('producerOverview.phaseTabs.due', { date: formatDate(c.targetReleaseDate) })}
                  </div>
                )}
              </td>
              <td className='min-w-24 text-studio-ink-muted'>
                {arcTitles.get(chapter.id)?.join(', ') ?? '—'}
              </td>
              <td className='whitespace-nowrap'>
                {frozen ? (
                  <span className='inline-flex items-center gap-1.5'>
                    <Lock className='size-3.5' aria-hidden='true' />
                    {k('script.frozen')}
                  </span>
                ) : (
                  k(chapter.scriptStatus === 'InReview' ? 'script.inReview' : 'script.draft')
                )}
              </td>
              <td className='whitespace-nowrap font-mono text-xs tabular-nums'>
                {chapter.targetPageCount
                  ? `${c.pageCount}/${chapter.targetPageCount}`
                  : c.pageCount}
              </td>
              <td>
                <Badge tone={PHASE_TONE[c.phase]}>{k(`phase.${c.phase}`)}</Badge>
                <div className='relative z-10 mt-1 w-fit text-xs text-studio-ink-subtle'>
                  {renderDetail(c)}
                </div>
              </td>
              <td className='w-8'>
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
              </td>
              <td className='w-8 text-studio-ink-subtle'>
                <ChevronRight className='size-4' aria-hidden='true' />
              </td>
            </tr>
          );
        })}
      </tbody>
    </DataTable>
  );
};
