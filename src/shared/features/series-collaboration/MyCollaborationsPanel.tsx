import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Handshake, Send } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  seriesCollaborationService,
  type SeriesCollaborationDto,
  type SeriesCollaborationStatus,
} from '@/services/seriesCollaboration.service';
import { buildSeriesOverviewUrl } from '@/app/routePaths';
import { Alert, Badge, Button, ButtonLink, Panel, type SurfaceTone } from '@/shared/ui';
import { useToast } from '@/shared/context/ToastContext';
import { MY_COLLABORATIONS_KEY } from './ProposeCollaborationDialog';

const STATUS_TONE: Record<SeriesCollaborationStatus, SurfaceTone> = {
  Pending: 'warning',
  Active: 'success',
  Declined: 'danger',
  Withdrawn: 'neutral',
};

const SendToStudioList: React.FC<{ collaboration: SeriesCollaborationDto }> = ({
  collaboration: c,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const queryKey = ['series', c.sourceSeriesId, 'studio-chapters'];
  const chapters = useQuery({
    queryKey,
    queryFn: () => seriesCollaborationService.studioChapters(c.sourceSeriesId),
    retry: false,
  });

  const send = async (chapterId: string, n: number) => {
    setBusy(chapterId);
    setError(null);
    try {
      const res = await seriesCollaborationService.sendToStudio(c.sourceSeriesId, chapterId);
      toast.success(t('workspace.collab.mine.sent', { n, version: res.versionNumber }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      await queryClient.invalidateQueries({ queryKey });
      setBusy(null);
    }
  };

  return (
    <div className='mt-2 space-y-1.5'>
      {error && <Alert tone='warning'>{error}</Alert>}
      {chapters.isLoading && (
        <p role='status' className='text-xs text-studio-ink-subtle'>
          {t('workspace.collab.mine.loading')}
        </p>
      )}
      {chapters.error && (
        <Alert tone='danger'>
          {chapters.error.message}
          <Button size='sm' variant='ghost' onClick={() => void chapters.refetch()}>
            {t('workspace.shelf.retry')}
          </Button>
        </Alert>
      )}
      {chapters.data?.length && chapters.data.every((ch) => ch.state === 'InStudio') ? (
        <p className='text-xs text-studio-ink-subtle'>{t('workspace.collab.mine.allInStudio')}</p>
      ) : (
        chapters.data?.map((ch) => (
          <div
            data-testid={`studio-chapter-state-${ch.chapterNumber}`}
            key={ch.chapterId}
            className='flex items-center justify-between gap-2 text-xs'
          >
            <span className='text-studio-ink-muted'>
              {t('workspace.collab.chapterLabel', { n: ch.chapterNumber })}
              {ch.title ? ` · ${ch.title}` : ''}
            </span>
            {ch.state === 'Ready' ? (
              <Button
                variant='secondary'
                size='sm'
                leadingIcon={<Send aria-hidden='true' />}
                disabled={busy !== null}
                loading={busy === ch.chapterId}
                onClick={() => void send(ch.chapterId, ch.chapterNumber)}
                data-testid={`send-to-studio-${ch.chapterNumber}`}
              >
                {t('workspace.collab.mine.sendToStudio')}
              </Button>
            ) : (
              <Badge size='sm'>{t(`workspace.collab.mine.${ch.state}`)}</Badge>
            )}
          </div>
        ))
      )}
    </div>
  );
};

/** COL-05: các đề nghị hợp tác của Writer, đặt trên Tổng quan không gian viết riêng. */
export const MyCollaborationsPanel: React.FC = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data = [], isLoading } = useQuery({
    queryKey: MY_COLLABORATIONS_KEY,
    queryFn: () => seriesCollaborationService.mine(),
    retry: false,
  });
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

  if (!isLoading && data.length === 0) return null;

  return (
    <Panel
      title={t('workspace.collab.mine.title')}
      icon={Handshake}
      count={data.length}
      loading={isLoading}
      data-testid='my-collaborations'
    >
      {error && (
        <Alert tone='danger' className='mb-3'>
          {error}
        </Alert>
      )}
      <ul className='divide-y divide-studio-line-soft'>
        {data.map((c) => (
          <li key={c.id} className='py-2.5 first:pt-0' data-testid={`my-collaboration-${c.id}`}>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <div className='min-w-0'>
                <p className='truncate text-sm font-semibold text-studio-ink'>{c.seriesTitle}</p>
                <p className='text-xs text-studio-ink-subtle'>
                  {t('workspace.collab.mine.to', { studio: c.studioName })}
                </p>
              </div>
              <div className='flex items-center gap-2'>
                <Badge tone={STATUS_TONE[c.status]} size='sm'>
                  {t(`workspace.collab.status.${c.status}`)}
                </Badge>
                {c.status === 'Pending' && (
                  <Button
                    variant='ghost'
                    size='sm'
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
                    variant='secondary'
                    data-testid='collaboration-open-studio-series'
                  >
                    {t('workspace.collab.mine.openStudioSeries')}
                  </ButtonLink>
                )}
              </div>
            </div>
            {c.status === 'Declined' && c.declineReason && (
              <p className='mt-1 text-xs text-studio-ink-muted'>
                {t('workspace.collab.mine.declineReason', { reason: c.declineReason })}
              </p>
            )}
            {c.status === 'Active' && <SendToStudioList collaboration={c} />}
          </li>
        ))}
      </ul>
    </Panel>
  );
};
