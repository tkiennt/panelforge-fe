import React, { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { buildSeriesOverviewUrl } from '@/app/routePaths';
import { SERIES_QUERY_KEYS } from '@/hooks/queries/useSeries';
import { seriesService, type MySeriesDto } from '@/services/series.service';
import {
  seriesCollaborationService,
  type SeriesCollaborationStatus,
} from '@/services/seriesCollaboration.service';
import { MY_COLLABORATIONS_KEY } from '@/shared/features/series-collaboration/useMyCollaborations';
import { useToast } from '@/shared/context/ToastContext';
import { CreatePersonalSeriesModal } from '@/shared/views/studio-overview/CreatePersonalSeriesModal';
import { Button, ButtonLink, SearchInput } from '@/shared/ui';
import { BlockError } from '@/shared/features/my-todos/BlockError';
import { Pressable } from '@/shared/ui/Pressable';
import { buildOwnSeries, buildStudioSeries } from './writerSeries';

const INITIAL_ROWS = 4;

const STATUS_DOT: Record<SeriesCollaborationStatus, string> = {
  Pending: 'bg-studio-accent',
  Active: 'bg-studio-ink',
  Declined: 'bg-studio-danger',
  Withdrawn: 'bg-studio-line-strong',
};

interface Row {
  id: string;
  title: string;
  href: string;
  meta: string;
  status?: { dot: string; label: string; danger?: boolean };
  pair?: { href: string; label: string };
}

const SeriesGroup: React.FC<{
  title: string;
  rows: Row[];
  loading: boolean;
  error?: string | null;
  onRetry: () => void;
  empty: React.ReactNode;
  action?: React.ReactNode;
  testId: string;
}> = ({ title, rows, loading, error, onRetry, empty, action, testId }) => {
  const { t } = useTranslation();
  const headingId = useId();
  const [expanded, setExpanded] = useState(false);
  const [search, setSearch] = useState('');
  const needle = search.trim().toLocaleLowerCase();
  const matched = needle
    ? rows.filter((row) => `${row.title} ${row.meta}`.toLocaleLowerCase().includes(needle))
    : rows;
  const shown = expanded || needle ? matched : matched.slice(0, INITIAL_ROWS);

  return (
    <section
      aria-labelledby={headingId}
      aria-busy={loading || undefined}
      className='flex min-w-0 flex-col border border-studio-ink bg-studio-paper-pure'
      data-testid={testId}
    >
      <div className='flex min-h-13 items-center justify-between gap-2 border-b border-studio-line-soft px-5'>
        <h2
          id={headingId}
          className='flex min-w-0 items-baseline gap-2.5 text-sm font-bold leading-snug text-studio-ink'
        >
          <span className='truncate'>{title}</span>
          {!loading && !error && (
            <span className='shrink-0 text-control font-semibold tabular-nums text-studio-ink-muted'>
              {rows.length}
            </span>
          )}
        </h2>
        {action && <div className='shrink-0'>{action}</div>}
      </div>
      {rows.length > INITIAL_ROWS && (
        <SearchInput
          className='px-5 pt-3 [&_input]:rounded-none'
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onClear={() => setSearch('')}
          clearLabel={t('workspace.writerDashboard.clearSearch')}
          placeholder={t('workspace.writerDashboard.search')}
          aria-label={t('workspace.writerDashboard.searchIn', { group: title })}
        />
      )}
      {loading ? (
        <p role='status' className='px-5 py-4 text-sm text-studio-ink-muted'>
          {t('workspace.writerDashboard.loading')}
        </p>
      ) : error ? (
        <div className='p-5'>
          <BlockError testId={`${testId}-error`} message={error} onRetry={onRetry} />
        </div>
      ) : rows.length === 0 ? (
        <div className='px-5 py-4 text-sm text-studio-ink-muted'>{empty}</div>
      ) : (
        <>
          {shown.length === 0 && (
            <p role='status' className='px-5 py-4 text-sm text-studio-ink-muted'>
              {t('workspace.writerDashboard.noMatch')}
            </p>
          )}
          <ul className='divide-y divide-studio-line-soft'>
            {shown.map((row) => (
              <li
                key={row.id}
                className='flex min-h-15 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-2.5 transition-colors hover:bg-studio-hover motion-reduce:transition-none'
                data-testid={`writer-series-${row.id}`}
              >
                <div className='min-w-0 flex-1 basis-44'>
                  <Link
                    to={row.href}
                    className='focus-ring block truncate text-sm font-bold text-studio-ink hover:underline'
                    title={row.title}
                  >
                    {row.title}
                  </Link>
                  <p className='mt-0.5 text-xs text-studio-ink-muted'>{row.meta}</p>
                </div>
                {(row.status || row.pair) && (
                  <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
                    {row.status && (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 text-xs',
                          row.status.danger
                            ? 'font-semibold text-studio-danger'
                            : 'text-studio-ink',
                        )}
                      >
                        <span
                          aria-hidden='true'
                          className={cn('size-2 shrink-0', row.status.dot)}
                        />
                        {row.status.label}
                      </span>
                    )}
                    {row.pair && (
                      <Link
                        to={row.pair.href}
                        className='focus-ring inline-flex min-h-6 items-center text-xs font-medium text-studio-ink-muted hover:text-studio-ink hover:underline'
                      >
                        {row.pair.label}
                      </Link>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {!needle && rows.length > INITIAL_ROWS && (
            <Pressable
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
              className='focus-ring mt-auto min-h-11 w-full cursor-pointer border-t border-studio-line-soft px-5 text-left text-xs font-semibold text-studio-ink transition-colors hover:bg-studio-hover'
            >
              {expanded
                ? t('workspace.writerDashboard.collapse')
                : t('workspace.writerDashboard.showAll', { count: rows.length })}
            </Pressable>
          )}
        </>
      )}
    </section>
  );
};

/** Series của Writer trên dashboard: series viết riêng và series viết ở Studio, nối thành cặp khi hợp tác. */
export const WriterSeriesSection: React.FC<{
  /** Không gian viết riêng, mỗi người tối đa một; null khi chưa mở. */
  personalWorkspaceId: string | null;
  mySeries: readonly MySeriesDto[];
  mySeriesLoading: boolean;
  mySeriesError: boolean;
  onRetryMySeries: () => void;
  /** Bật màu cam cho nút Tạo Series khi trang chưa có việc "Làm trước". */
  primaryCreate?: boolean;
}> = ({
  personalWorkspaceId,
  mySeries,
  mySeriesLoading,
  mySeriesError,
  onRetryMySeries,
  primaryCreate = false,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const ownQuery = useQuery({
    queryKey: SERIES_QUERY_KEYS.all(personalWorkspaceId ?? ''),
    queryFn: () => seriesService.fetchSeriesList(personalWorkspaceId!),
    enabled: Boolean(personalWorkspaceId),
  });
  const collabQuery = useQuery({
    queryKey: MY_COLLABORATIONS_KEY,
    queryFn: () => seriesCollaborationService.mine(),
    retry: false,
  });
  const collaborations = collabQuery.data ?? [];

  const ownRows = buildOwnSeries(ownQuery.data ?? [], collaborations).map(
    ({ series, collaboration: c }): Row => ({
      id: series.id,
      title: series.title,
      href: buildSeriesOverviewUrl(series.workspaceId, series.id),
      meta: [t('workspace.personal.chapters', { count: series.chaptersCount ?? 0 }), c?.studioName]
        .filter(Boolean)
        .join(' · '),
      status: c
        ? {
            dot: STATUS_DOT[c.status],
            label: t(`workspace.collab.status.${c.status}`),
            danger: c.status === 'Declined',
          }
        : undefined,
      pair:
        c?.status === 'Active' && c.studioSeriesId
          ? {
              href: buildSeriesOverviewUrl(c.studioWorkspaceId, c.studioSeriesId),
              label: t('workspace.writerDashboard.openStudioCopy'),
            }
          : undefined,
    }),
  );

  const studioRows = buildStudioSeries(
    mySeries,
    collaborations,
    new Set(personalWorkspaceId ? [personalWorkspaceId] : []),
  ).map(({ series, origin }): Row => ({
    id: series.seriesId,
    title: series.title,
    href: buildSeriesOverviewUrl(series.workspaceId, series.seriesId),
    meta: series.workspaceName,
    // Chưa biết đề nghị hợp tác thì chưa kết luận được series do ai giao.
    // Series Studio giao là đa số trong mục này; chỉ đánh dấu series đi từ bản gốc của mình.
    status: origin
      ? { dot: 'bg-studio-ink', label: t('workspace.writerDashboard.fromMine') }
      : undefined,
    pair:
      origin && personalWorkspaceId
        ? {
            href: buildSeriesOverviewUrl(personalWorkspaceId, origin.sourceSeriesId),
            label: t('workspace.writerDashboard.openOriginal'),
          }
        : undefined,
  }));

  return (
    <div className='space-y-3' data-testid='writer-series'>
      {collabQuery.isError && (
        <BlockError
          testId='writer-series-collab-error'
          message={t('workspace.writerDashboard.collabError')}
          onRetry={() => void collabQuery.refetch()}
        />
      )}
      <div className='grid grid-cols-1 gap-6 @3xl:grid-cols-2'>
        <SeriesGroup
          testId='writer-series-own'
          title={t('workspace.personal.seriesTitle')}
          rows={ownRows}
          loading={Boolean(personalWorkspaceId) && ownQuery.isLoading}
          error={
            ownQuery.isError && !ownQuery.data
              ? t('workspace.writerDashboard.seriesLoadError')
              : null
          }
          onRetry={() => void ownQuery.refetch()}
          empty={
            personalWorkspaceId
              ? t('workspace.personal.emptyDesc')
              : t('workspace.writerDashboard.noPersonal')
          }
          action={
            personalWorkspaceId ? (
              <Button
                variant={primaryCreate ? 'primary' : 'secondary'}
                size='sm'
                className='rounded-none'
                leadingIcon={<Plus aria-hidden='true' />}
                onClick={() => setCreating(true)}
              >
                {t('workspace.personal.newSeries')}
              </Button>
            ) : (
              <ButtonLink
                to='/workspaces'
                variant={primaryCreate ? 'primary' : 'secondary'}
                size='sm'
                className='rounded-none'
              >
                {t('workspace.personal.create')}
              </ButtonLink>
            )
          }
        />
        <SeriesGroup
          testId='writer-series-studio'
          title={t('workspace.writerDashboard.atStudio')}
          rows={studioRows}
          loading={mySeriesLoading}
          error={mySeriesError ? t('workspace.writerDashboard.seriesLoadError') : null}
          onRetry={onRetryMySeries}
          empty={t('workspace.writerDashboard.emptyStudio')}
        />
      </div>
      {creating && personalWorkspaceId && (
        <CreatePersonalSeriesModal
          workspaceId={personalWorkspaceId}
          onClose={() => setCreating(false)}
          onCreated={(created) => {
            setCreating(false);
            void queryClient.invalidateQueries({
              queryKey: SERIES_QUERY_KEYS.all(personalWorkspaceId),
            });
            void queryClient.invalidateQueries({ queryKey: ['me', 'series'] });
            toast.success(t('workspace.personal.createSeries.created'), created.title);
          }}
        />
      )}
    </div>
  );
};
