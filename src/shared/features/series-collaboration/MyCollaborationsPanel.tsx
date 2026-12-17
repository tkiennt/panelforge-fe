import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Handshake, Send } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { chapterService } from '@/services/chapter.service';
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

/**
 * COL-12: chương viết sau khi Studio chấp nhận đi sang bằng "Gửi sang Studio". API không trả danh
 * sách chương đã gửi, nên coi chương tạo sau lúc chấp nhận là chưa gửi. 409 (đã gửi, hoặc số chương
 * đã có ở Studio) hiện lý do của Backend và giữ chương trong danh sách.
 */
const SendToStudioList: React.FC<{ collaboration: SeriesCollaborationDto }> = ({
  collaboration: c,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const [sent, setSent] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data } = useQuery({
    queryKey: ['series', c.sourceSeriesId, 'chapters'],
    queryFn: () => chapterService.getChaptersBySeries(c.sourceSeriesId, 1, 100),
  });
  const acceptedAt = c.respondedAt ? new Date(c.respondedAt).getTime() : 0;
  const unsent = (data?.items ?? [])
    .filter((ch) => new Date(ch.createdAt).getTime() > acceptedAt && !sent.includes(ch.id))
    .sort((a, b) => a.chapterNumber - b.chapterNumber);
  if (unsent.length === 0 && !error) return null;

  const send = async (chapterId: string, n: number) => {
    setBusy(chapterId);
    setError(null);
    try {
      const res = await seriesCollaborationService.sendToStudio(c.sourceSeriesId, chapterId);
      setSent((prev) => [...prev, chapterId]);
      toast.success(t('workspace.collab.mine.sent', { n, version: res.versionNumber }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className='mt-2 space-y-1.5'>
      {error && <Alert tone='warning'>{error}</Alert>}
      {unsent.map((ch) => (
        <div key={ch.id} className='flex items-center justify-between gap-2 text-xs'>
          <span className='text-studio-ink-muted'>
            {t('workspace.collab.chapterLabel', { n: ch.chapterNumber })}
            {ch.title ? ` · ${ch.title}` : ''}
          </span>
          <Button
            variant='secondary'
            size='sm'
            leadingIcon={<Send aria-hidden='true' />}
            loading={busy === ch.id}
            onClick={() => void send(ch.id, ch.chapterNumber)}
            data-testid={`send-to-studio-${ch.chapterNumber}`}
          >
            {t('workspace.collab.mine.sendToStudio')}
          </Button>
        </div>
      ))}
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
