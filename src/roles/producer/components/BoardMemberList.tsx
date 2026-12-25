import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Button } from '@/shared/ui';
import { buildStudioBoardUrl } from '@/app/routePaths';
import type { DashboardMemberRow } from '../lib/studioDashboard';

const PAGE_SIZE = 20;

/** Danh sách thành viên đang nhận việc, sắp theo quá hạn rồi số việc mở. */
export const BoardMemberList: React.FC<{
  workspaceId: string;
  members: DashboardMemberRow[];
  seriesId?: string | null;
}> = ({ workspaceId, members, seriesId }) => {
  const { t, lang } = useTranslation('workspace');
  const seriesKey = seriesId ?? '';
  const [extra, setExtra] = useState<{ key: string; count: number }>({ key: seriesKey, count: 0 });

  const sorted = useMemo(
    () =>
      [...members].sort(
        (a, b) =>
          b.overdue - a.overdue || b.open - a.open || a.fullName.localeCompare(b.fullName, lang),
      ),
    [members, lang],
  );

  if (sorted.length === 0) {
    return <p className='py-3 text-sm text-studio-ink-muted'>{t('chapterBoard.load.empty')}</p>;
  }

  const shown = PAGE_SIZE + (extra.key === seriesKey ? extra.count : 0);
  const visible = sorted.slice(0, shown);
  const remaining = Math.max(0, sorted.length - visible.length);

  return (
    <div data-variant='list' className='space-y-3'>
      <ul
        aria-label={t('chapterBoard.load.title')}
        className='@container min-w-0 divide-y divide-studio-line-soft border-b border-studio-line-soft text-xs text-studio-ink'
      >
        {visible.map((m) => {
          const rolesText = m.roles
            .filter((r) => r !== 'MEMBER')
            .map((r) => t(`producerStudioOverview.dashboard.roles.${r}`, r))
            .join(', ');
          const statParts: { key: string; node: React.ReactNode }[] = [
            { key: 'open', node: t('chapterBoard.load.open', { count: m.open }) },
          ];
          if (m.waitingReview > 0) {
            statParts.push({
              key: 'waiting',
              node: t('chapterBoard.load.waiting', { count: m.waitingReview }),
            });
          }
          if (m.overdue > 0) {
            statParts.push({
              key: 'overdue',
              node: (
                <span className='font-semibold text-studio-danger'>
                  {t('chapterBoard.load.overdue', { count: m.overdue })}
                </span>
              ),
            });
          }
          return (
            <li
              key={m.userId}
              data-testid={`board-member-row-${m.userId}`}
              className='group relative grid min-h-15 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-1.5 py-2.5 transition-colors hover:bg-studio-hover motion-reduce:transition-none @xl:grid-cols-[minmax(0,1fr)_auto_auto]'
            >
              <div className='col-start-1 row-start-1 min-w-0'>
                <Link
                  to={buildStudioBoardUrl(workspaceId, {
                    assigneeId: m.userId,
                    seriesId: seriesId || undefined,
                  })}
                  title={m.fullName}
                  className="focus-ring block max-w-full rounded-none font-serif text-sm font-bold text-studio-ink transition-colors hover:text-studio-accent-text after:absolute after:inset-0 after:content-[''] motion-reduce:transition-none"
                >
                  <span className='block truncate'>{m.fullName}</span>
                </Link>
                {rolesText && (
                  <div className='mt-0.5 truncate text-xs text-studio-ink-muted' title={rolesText}>
                    {rolesText}
                  </div>
                )}
              </div>
              <div className='col-start-1 row-start-2 min-w-0 text-xs tabular-nums text-studio-ink-muted [overflow-wrap:anywhere] @xl:col-start-2 @xl:row-start-1 @xl:text-right'>
                {statParts.map((part, index) => (
                  <React.Fragment key={part.key}>
                    {index > 0 && ' · '}
                    {part.node}
                  </React.Fragment>
                ))}
              </div>
              <ChevronRight
                className='col-start-2 row-start-1 size-4 shrink-0 text-studio-ink-subtle @xl:col-start-3'
                aria-hidden='true'
              />
            </li>
          );
        })}
      </ul>
      {remaining > 0 && (
        <div>
          <Button
            variant='ghost'
            size='sm'
            onClick={() =>
              setExtra((prev) => ({
                key: seriesKey,
                count: (prev.key === seriesKey ? prev.count : 0) + PAGE_SIZE,
              }))
            }
            data-testid='board-members-show-more'
          >
            {t('production.scriptStudio.versions.loadMore', {
              shown: visible.length,
              total: sorted.length,
            })}
          </Button>
        </div>
      )}
    </div>
  );
};
