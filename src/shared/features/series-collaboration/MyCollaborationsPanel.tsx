import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import {
  seriesCollaborationService,
  type SeriesCollaborationStatus,
} from '@/services/seriesCollaboration.service';
import { buildSeriesOverviewUrl } from '@/app/routePaths';
import { Alert, Badge, Button, ButtonLink, Card, Skeleton, type SurfaceTone } from '@/shared/ui';
import { MY_COLLABORATIONS_KEY, useMyCollaborations } from './useMyCollaborations';

const STATUS_TONE: Record<SeriesCollaborationStatus, SurfaceTone> = {
  Pending: 'warning',
  Active: 'success',
  Declined: 'danger',
  Withdrawn: 'neutral',
};

/** COL-05: các đề nghị hợp tác của Writer, cột phải của Tổng quan không gian cá nhân. */
export const MyCollaborationsPanel: React.FC = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data = [], isLoading, error: loadError, refetch } = useMyCollaborations();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const withdraw = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await seriesCollaborationService.withdraw(id);
      void queryClient.invalidateQueries({ queryKey: MY_COLLABORATIONS_KEY });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card as='section' className='p-5' data-testid='my-collaborations'>
      <h2 className='text-lg font-semibold text-studio-ink'>{t('workspace.collab.mine.title')}</h2>
      {error && (
        <Alert tone='danger' className='mt-3'>
          {error}
        </Alert>
      )}
      {isLoading ? (
        <Skeleton className='mt-3 h-24 w-full' />
      ) : loadError ? (
        <Alert
          tone='danger'
          className='mt-3'
          action={
            <Button size='sm' onClick={() => void refetch()}>
              {t('workspace.shelf.retry')}
            </Button>
          }
        >
          {loadError.message}
        </Alert>
      ) : data.length === 0 ? (
        <p className='mt-2 text-sm text-studio-ink-muted'>{t('workspace.collab.mine.empty')}</p>
      ) : (
        <ul className='mt-1 divide-y divide-studio-line'>
          {data.map((c) => (
            <li
              key={c.id}
              className='space-y-1 py-3 last:pb-0'
              data-testid={`my-collaboration-${c.id}`}
            >
              <div className='flex items-start justify-between gap-2'>
                <p className='min-w-0 text-sm font-semibold text-studio-ink'>{c.studioName}</p>
                <Badge tone={STATUS_TONE[c.status]} size='sm' className='shrink-0'>
                  {t(`workspace.collab.status.${c.status}`)}
                </Badge>
              </div>
              <p className='text-xs text-studio-ink-muted'>{c.seriesTitle}</p>
              {c.status === 'Declined' && c.declineReason && (
                <p className='text-xs text-studio-ink-muted [overflow-wrap:anywhere]'>
                  {t('workspace.collab.mine.declineReason', { reason: c.declineReason })}
                </p>
              )}
              {c.status === 'Pending' && (
                <Button
                  variant='ghost'
                  size='sm'
                  className='-ml-3'
                  loading={busyId === c.id}
                  onClick={() => void withdraw(c.id)}
                  data-testid='collaboration-withdraw'
                >
                  {t('workspace.collab.mine.withdraw')}
                </Button>
              )}
              {c.status === 'Active' && c.studioSeriesId && (
                <ButtonLink
                  to={buildSeriesOverviewUrl(c.studioWorkspaceId, c.studioSeriesId)}
                  size='sm'
                  variant='ghost'
                  className='-ml-3 text-studio-accent-text'
                  data-testid='collaboration-open-studio-series'
                >
                  {t('workspace.collab.mine.openStudioSeries')}
                </ButtonLink>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};
