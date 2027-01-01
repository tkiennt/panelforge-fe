import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { buildSeriesEntryUrl } from '@/app/routePaths';
import { useAccountSeries, useAccountWorkspaces } from '@/hooks/queries/useWorkspaces';
import { useMyCollaborations } from '@/shared/features/series-collaboration/useMyCollaborations';
import { isPersonalWorkspace } from '@/types/workspace';
import { WriterStatusText } from '../components/WriterStatusText';
import { Pressable, DataTable } from '@/shared/ui';

type OwnershipFilter = 'all' | 'CoProduced' | 'StudioOwned';

/** REQ-STU: Sảnh Studio của Writer — chỉ hiển thị các Series mà Writer tham gia trong Studio. */
export const WriterStudioView: React.FC = () => {
  const { t } = useTranslation();
  const { studioId = '' } = useParams<{ studioId: string }>();
  const [filter, setFilter] = useState<OwnershipFilter>('all');

  const workspacesQuery = useAccountWorkspaces();
  const seriesQuery = useAccountSeries();
  const collabQuery = useMyCollaborations();

  const studio = useMemo(
    () =>
      (workspacesQuery.data ?? []).find((ws) => ws.id === studioId && !isPersonalWorkspace(ws)),
    [workspacesQuery.data, studioId],
  );

  const coProducedIds = useMemo(
    () =>
      new Set(
        (collabQuery.data ?? [])
          .filter((c) => c.status === 'Active' && c.studioSeriesId)
          .map((c) => c.studioSeriesId as string),
      ),
    [collabQuery.data],
  );

  const writerSeries = useMemo(
    () =>
      (seriesQuery.data ?? []).filter(
        (s) => s.workspaceId === studioId && s.myRole?.toUpperCase() === 'WRITER',
      ),
    [seriesQuery.data, studioId],
  );

  const filtered = useMemo(
    () =>
      writerSeries.filter((s) => {
        const isCoProduced = coProducedIds.has(s.seriesId);
        if (filter === 'CoProduced') return isCoProduced;
        if (filter === 'StudioOwned') return !isCoProduced;
        return true;
      }),
    [writerSeries, coProducedIds, filter],
  );

  const isLoading = workspacesQuery.isLoading || seriesQuery.isLoading;

  if (isLoading) {
    return (
      <div role='status' aria-live='polite' className='mx-auto max-w-5xl space-y-4 px-6 py-8'>
        <div className='h-10 w-64 animate-pulse rounded border border-studio-line bg-studio-canvas' />
        <div className='h-48 animate-pulse rounded border border-studio-line bg-studio-canvas' />
      </div>
    );
  }

  if (!studio) {
    return (
      <div className='mx-auto max-w-5xl space-y-4 px-6 py-8'>
        <p className='text-sm text-studio-ink-muted'>{t('workspace.writerStudio.notFound')}</p>
        <Link
          to='/writer'
          className='inline-flex items-center gap-1.5 text-xs font-medium text-studio-accent-text hover:underline'
        >
          <ArrowLeft className='h-3.5 w-3.5' aria-hidden='true' />
          <span>{t('workspace.writerStudio.backToWrite')}</span>
        </Link>
      </div>
    );
  }

  return (
    <div className='mx-auto max-w-5xl px-6 py-8'>
      <div className='flex flex-col justify-between gap-3 border-b border-studio-line pb-6 sm:flex-row sm:items-end'>
        <div>
          <Link
            to='/writer'
            className='mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-studio-ink-subtle hover:text-studio-ink'
          >
            <ArrowLeft className='h-3.5 w-3.5' aria-hidden='true' />
            <span>{t('workspace.writerStudio.backToWrite')}</span>
          </Link>
          <div className='flex flex-wrap items-center gap-3'>
            <h1 className='font-serif text-2xl font-bold text-studio-ink'>{studio.name}</h1>
            <span className='font-mono text-xs text-studio-ink-subtle'>/studio/{studio.id}</span>
          </div>
          <p className='mt-1 text-xs text-studio-ink-muted'>
            {t('workspace.writerStudio.roleSummary', { owner: studio.ownerName })}
          </p>
        </div>
      </div>

      <div
        role='tablist'
        className='mt-6 flex items-center gap-6 border-b border-studio-line'
      >
        {(
          [
            ['all', 'workspace.writerStudio.filterAll'],
            ['CoProduced', 'workspace.writerStudio.filterCoProduced'],
            ['StudioOwned', 'workspace.writerStudio.filterStudioOwned'],
          ] as const
        ).map(([id, key]) => (
          <Pressable
            key={id}
            type='button'
            role='tab'
            aria-selected={filter === id}
            onClick={() => setFilter(id)}
            className={cn(
              'border-b-2 pb-3 text-sm font-medium transition-colors',
              filter === id
                ? 'border-studio-accent text-studio-ink'
                : 'border-transparent text-studio-ink-subtle hover:text-studio-ink',
            )}
          >
            {t(key)}
          </Pressable>
        ))}
      </div>

      <div className='mt-6 overflow-x-auto rounded border border-studio-line bg-studio-canvas'>
        <DataTable>
          <thead>
            <tr className='border-b border-studio-line bg-studio-zone text-xs font-medium text-studio-ink-subtle'>
              <th className='px-4 py-3'>{t('workspace.writerStudio.colSeries')}</th>
              <th className='px-4 py-3'>{t('workspace.writerStudio.colOwnership')}</th>
              <th className='px-4 py-3'>{t('workspace.writerStudio.colChapters')}</th>
              <th className='px-4 py-3 text-right'>{t('workspace.writerStudio.colActions')}</th>
            </tr>
          </thead>
          <tbody className='divide-y divide-studio-line-soft text-sm'>
            {filtered.map((s) => {
              const isCoProduced = coProducedIds.has(s.seriesId);
              return (
                <tr key={s.seriesId} className='hover:bg-studio-hover'>
                  <td className='px-4 py-3.5'>
                    <Link
                      to={buildSeriesEntryUrl(studioId, s.seriesId)}
                      className='font-medium text-studio-ink hover:text-studio-accent-text'
                    >
                      {s.title}
                    </Link>
                  </td>
                  <td className='px-4 py-3.5'>
                    <WriterStatusText
                      tone={isCoProduced ? 'coProduced' : 'studioOwned'}
                      label={t(
                        isCoProduced
                          ? 'workspace.writerStudio.ownershipCoProduced'
                          : 'workspace.writerStudio.ownershipStudioOwned',
                      )}
                    />
                  </td>
                  <td className='px-4 py-3.5 font-mono text-xs text-studio-ink-muted'>
                    {s.chaptersInProduction}
                  </td>
                  <td className='px-4 py-3.5 text-right'>
                    <Link
                      to={buildSeriesEntryUrl(studioId, s.seriesId)}
                      className='inline-flex items-center gap-1 text-xs font-medium text-studio-accent-text hover:underline'
                    >
                      <span>{t('workspace.writerStudio.openSeries')}</span>
                      <ArrowRight className='h-3.5 w-3.5' aria-hidden='true' />
                    </Link>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={4} className='px-4 py-8 text-center text-xs text-studio-ink-subtle'>
                  {t('workspace.writerStudio.empty')}
                </td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </div>
    </div>
  );
};

export default WriterStudioView;
