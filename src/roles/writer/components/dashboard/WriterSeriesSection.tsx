import React, { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { buildSeriesOverviewUrl } from '@/app/routePaths';
import { SERIES_QUERY_KEYS } from '@/hooks/queries/useSeries';
import { seriesService, type MySeriesDto } from '@/services/series.service';
import {
  seriesCollaborationService,
  type SeriesCollaborationStatus,
} from '@/services/seriesCollaboration.service';
import { MY_COLLABORATIONS_KEY } from '@/shared/features/series-collaboration/ProposeCollaborationDialog';
import { useToast } from '@/shared/context/ToastContext';
import { CreatePersonalSeriesModal } from '@/shared/views/studio-overview/CreatePersonalSeriesModal';
import { Badge, Button, ButtonLink, SearchInput, type SurfaceTone } from '@/shared/ui';
import { BlockError } from '@/shared/features/my-todos/BlockError';
import { buildOwnSeries, buildStudioSeries } from './writerSeries';

const INITIAL_ROWS = 4;

const STATUS_TONE: Record<SeriesCollaborationStatus, SurfaceTone> = {
  Pending: 'warning',
  Active: 'success',
  Declined: 'danger',
  Withdrawn: 'neutral',
};

interface Row {
  id: string;
  title: string;
  href: string;
  meta: string;
  badge?: { tone: SurfaceTone; label: string };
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
      className='min-w-0'
      data-testid={testId}
    >
      <div className='flex min-h-11 flex-wrap items-center justify-between gap-2'>
        <h2 id={headingId} className='text-lg font-bold text-studio-ink'>
          {title}
          {!loading && !error && (
            <span className='ml-2 text-sm font-medium text-studio-ink-muted'>{rows.length}</span>
          )}
        </h2>
        {action}
      </div>
      {rows.length > INITIAL_ROWS && (
        <SearchInput
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onClear={() => setSearch('')}
          clearLabel={t('workspace.writerDashboard.clearSearch')}
          placeholder={t('workspace.writerDashboard.search')}
          aria-label={t('workspace.writerDashboard.searchIn', { group: title })}
        />
      )}
      {loading ? (
        <p role='status' className='py-3 text-sm text-studio-ink-muted'>
          {t('workspace.writerDashboard.loading')}
        </p>
      ) : error ? (
        <BlockError testId={`${testId}-error`} message={error} onRetry={onRetry} />
      ) : rows.length === 0 ? (
        <div className='py-3 text-sm text-studio-ink-muted'>{empty}</div>
      ) : (
        <>
          {shown.length === 0 && (
            <p role='status' className='py-3 text-sm text-studio-ink-muted'>
              {t('workspace.writerDashboard.noMatch')}
            </p>
          )}
          <ul>
            {shown.map((row) => (
              <li
                key={row.id}
                className='flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-studio-line py-3'
                data-testid={`writer-series-${row.id}`}
              >
                <div className='min-w-0 flex-1 basis-48'>
                  <Link
                    to={row.href}
                    className='focus-ring block truncate text-base font-bold text-studio-ink hover:text-studio-accent-text'
                    title={row.title}
                  >
                    {row.title}
                  </Link>
                  <p className='text-sm text-studio-ink-muted'>{row.meta}</p>
                </div>
                {(row.badge || row.pair) && (
                  <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
                    {row.badge && (
                      <Badge tone={row.badge.tone} size='sm'>
                        {row.badge.label}
                      </Badge>
                    )}
                    {row.pair && (
                      <Link
                        to={row.pair.href}
                        className='focus-ring inline-flex min-h-6 items-center text-sm font-semibold text-studio-accent-text hover:underline'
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
            <Button
              variant='ghost'
              size='sm'
              className='mt-2'
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded
                ? t('workspace.writerDashboard.collapse')
                : t('workspace.writerDashboard.showAll', { count: rows.length })}
            </Button>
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
}> = ({ personalWorkspaceId, mySeries, mySeriesLoading, mySeriesError, onRetryMySeries }) => {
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
      badge: c
        ? { tone: STATUS_TONE[c.status], label: t(`workspace.collab.status.${c.status}`) }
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
    badge: !collabQuery.data
      ? undefined
      : origin
        ? { tone: 'success', label: t('workspace.writerDashboard.fromMine') }
        : { tone: 'neutral', label: t('workspace.writerDashboard.assigned') },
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
      <div className='grid grid-cols-1 gap-x-10 gap-y-6 @3xl:grid-cols-2'>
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
                variant='secondary'
                size='sm'
                leadingIcon={<Plus aria-hidden='true' />}
                onClick={() => setCreating(true)}
              >
                {t('workspace.personal.newSeries')}
              </Button>
            ) : (
              <ButtonLink to='/workspaces' variant='secondary' size='sm'>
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
