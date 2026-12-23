import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Pagination, useClientPagination } from '@/shared/ui';
import { taskStatusTokens } from '@/shared/ui/dashboard/statusTokens';
import type { DashboardMemberRow } from '../lib/studioDashboard';

type MemberFilter = 'all' | 'busy' | 'idle' | 'overdue';

const PAGE_SIZE = 10;

const SEGMENTS = [
  { key: 'done', token: taskStatusTokens.done },
  { key: 'waitingReview', token: taskStatusTokens.review },
  { key: 'inProgress', token: taskStatusTokens.doing },
] as const;

const matches = (m: DashboardMemberRow, filter: MemberFilter) =>
  filter === 'all' ||
  (filter === 'busy' && m.open > 0) ||
  (filter === 'idle' && m.open === 0) ||
  (filter === 'overdue' && m.overdue > 0);

/**
 * Tiến độ thành viên dạng biểu đồ khối lượng việc: mỗi người một thanh xếp chồng
 * (xong / chờ duyệt / đang làm) dài theo tổng việc, so được ai đang ôm nhiều việc mà không cần đọc số.
 */
export const StudioMemberWorkload: React.FC<{ rows: DashboardMemberRow[] }> = ({ rows }) => {
  const { t } = useTranslation('workspace');
  const k = (key: string, params?: Record<string, string | number>) =>
    t(`producerStudioOverview.dashboard.members.${key}`, params);
  const [filter, setFilter] = useState<MemberFilter>('all');

  const maxTotal = Math.max(1, ...rows.map((r) => r.total));
  const counts: Record<MemberFilter, number> = {
    all: rows.length,
    busy: rows.filter((r) => matches(r, 'busy')).length,
    idle: rows.filter((r) => matches(r, 'idle')).length,
    overdue: rows.filter((r) => matches(r, 'overdue')).length,
  };
  const visible = rows.filter((r) => matches(r, filter));
  const page = useClientPagination(visible, PAGE_SIZE, `${filter}|${rows.length}`);
  const segmentLabel = (key: (typeof SEGMENTS)[number]['key']) => k(`legend.${key}`);
  const roleLabel = (role: string) => t(`producerStudioOverview.dashboard.roles.${role}`, role);

  const filters: { id: MemberFilter; tone: string }[] = [
    { id: 'all', tone: 'text-studio-ink' },
    { id: 'busy', tone: taskStatusTokens.doing.text },
    { id: 'idle', tone: 'text-studio-ink-muted' },
    { id: 'overdue', tone: counts.overdue > 0 ? 'text-studio-danger' : 'text-studio-ink-muted' },
  ];

  return (
    <div className='space-y-3' data-testid='dashboard-members'>
      {/* Thẻ tóm tắt cũng là bộ lọc: bấm để chỉ xem nhóm đó. */}
      <div
        className='grid grid-cols-2 gap-2 md:grid-cols-4'
        role='group'
        aria-label={k('filterLabel')}
      >
        {filters.map((f) => (
          <button
            key={f.id}
            type='button'
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            data-testid={`members-filter-${f.id}`}
            className={cn(
              'focus-ring cursor-pointer rounded-lg border px-3 py-2 text-left transition-colors',
              filter === f.id
                ? 'border-studio-accent-border bg-studio-accent-soft ring-1 ring-studio-accent-border'
                : 'border-studio-line-soft bg-studio-hover hover:border-studio-accent-border',
              f.id === 'overdue' &&
                counts.overdue > 0 &&
                filter !== f.id &&
                'border-studio-danger/30 bg-studio-danger-soft',
            )}
          >
            <span className='block text-xs text-studio-ink-subtle'>{k(`summary.${f.id}`)}</span>
            <span className={cn('font-mono text-lg font-bold tabular-nums', f.tone)}>
              {counts[f.id]}
            </span>
          </button>
        ))}
      </div>

      <div className='flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-studio-ink-subtle'>
        {SEGMENTS.map((s) => (
          <span key={s.key} className='inline-flex items-center gap-1.5'>
            <span className={cn('size-2.5 rounded-[3px]', s.token.dot)} aria-hidden='true' />
            {segmentLabel(s.key)}
          </span>
        ))}
        <span className='inline-flex items-center gap-1 text-studio-danger'>
          <AlertTriangle className='size-3' aria-hidden='true' />
          {k('legend.overdue')}
        </span>
        <span className='ml-auto'>{k('legend.scale')}</span>
      </div>

      {visible.length === 0 ? (
        <p className='py-3 text-xs text-studio-ink-subtle'>{k('emptyFilter')}</p>
      ) : (
        <ul className='divide-y divide-studio-line-soft'>
          {page.pageItems.map((m) => {
            const width = m.total > 0 ? Math.max(6, (m.total / maxTotal) * 100) : 0;
            const summary = k('rowSummary', {
              name: m.fullName,
              done: m.done,
              waitingReview: m.waitingReview,
              inProgress: m.inProgress,
              overdue: m.overdue,
            });
            return (
              <li
                key={m.userId}
                data-testid={`member-row-${m.userId}`}
                className={cn(
                  'grid grid-cols-[minmax(0,13rem)_minmax(0,1fr)_5.5rem] items-center gap-3 py-2 pl-2 max-md:grid-cols-[minmax(0,1fr)_5.5rem]',
                  m.overdue > 0
                    ? 'border-l-2 border-l-studio-danger'
                    : 'border-l-2 border-l-transparent',
                )}
              >
                <div className='flex min-w-0 items-center gap-2'>
                  <span className='relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-kraft text-xs font-bold text-kraft-ink'>
                    {m.fullName.charAt(0).toUpperCase()}
                    {m.avatarUrl && (
                      <img
                        src={m.avatarUrl}
                        alt=''
                        width={32}
                        height={32}
                        loading='lazy'
                        className='absolute inset-0 size-full object-cover'
                        onError={(e) => e.currentTarget.remove()}
                      />
                    )}
                  </span>
                  <div className='min-w-0'>
                    <p
                      className='truncate text-sm font-semibold text-studio-ink'
                      title={m.fullName}
                    >
                      {m.fullName}
                    </p>
                    <p className='flex flex-wrap gap-1'>
                      {m.roles.map((r) => (
                        <span
                          key={r}
                          className='rounded bg-studio-hover px-1 text-xs font-medium text-studio-ink-muted'
                        >
                          {roleLabel(r)}
                        </span>
                      ))}
                      {m.isPending && (
                        <span className='rounded bg-studio-warning-soft px-1 text-xs font-medium text-studio-warning'>
                          {k('pending')}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className='max-md:col-span-2 max-md:row-start-2'>
                  {m.total === 0 ? (
                    <div className='flex h-5 items-center rounded border border-dashed border-studio-line-soft px-2 text-xs text-studio-ink-subtle'>
                      {k('idle')}
                    </div>
                  ) : (
                    <div className='flex items-center gap-2'>
                      <div
                        role='img'
                        aria-label={summary}
                        title={summary}
                        className='flex h-5 overflow-hidden rounded bg-studio-track'
                        style={{ width: `${width}%` }}
                      >
                        {SEGMENTS.map((s) =>
                          m[s.key] > 0 ? (
                            <span
                              key={s.key}
                              className={cn(
                                'grid min-w-[1.25rem] place-items-center text-xs font-bold text-white tabular-nums',
                                s.token.dot,
                              )}
                              style={{ flexGrow: m[s.key] }}
                            >
                              {m[s.key]}
                            </span>
                          ) : null,
                        )}
                      </div>
                      {m.overdue > 0 && (
                        <span className='inline-flex shrink-0 items-center gap-0.5 rounded bg-studio-danger-soft px-1.5 py-0.5 text-xs font-bold text-studio-danger'>
                          <AlertTriangle className='size-3' aria-hidden='true' />
                          {k('overdueBadge', { count: m.overdue })}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className='text-right max-md:col-start-2 max-md:row-start-1'>
                  {m.completionPercent === null ? (
                    <span className='text-xs text-studio-ink-subtle'>-</span>
                  ) : (
                    <>
                      <p
                        className={cn(
                          'font-mono text-sm font-bold tabular-nums',
                          m.completionPercent >= 100 ? 'text-studio-success' : 'text-studio-ink',
                        )}
                      >
                        {m.completionPercent}%
                      </p>
                      <p className='text-xs text-studio-ink-subtle tabular-nums'>
                        {k('doneOfTotal', { done: m.done, total: m.total })}
                      </p>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {page.totalPages > 1 && (
        <Pagination
          className='-mx-4 -mb-4 px-4'
          page={page.page}
          totalPages={page.totalPages}
          onPageChange={page.setPage}
          shown={page.pageItems.length}
          total={page.total}
          unit={k('unit')}
        />
      )}
    </div>
  );
};
