import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Handshake } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  seriesCollaborationService,
  type SeriesCollaborationStatus,
} from '@/services/seriesCollaboration.service';
import { buildSeriesOverviewUrl } from '@/app/routePaths';
import { Alert, Badge, Button, ButtonLink, Panel, type SurfaceTone } from '@/shared/ui';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { MY_COLLABORATIONS_KEY, ProposeCollaborationDialog } from './ProposeCollaborationDialog';

const STATUS_TONE: Record<SeriesCollaborationStatus, SurfaceTone> = {
  Pending: 'warning',
  Active: 'success',
  Declined: 'danger',
  Withdrawn: 'neutral',
};

/** COL-05, COL-06: đề nghị hợp tác của một nguyên tác; đề nghị mới khi chưa có đề nghị chờ hay hợp tác. */
export const MyCollaborationsPanel: React.FC<{
  seriesId: string;
  /** Đề nghị cần ít nhất một chương đã có kịch bản làm chương mẫu. */
  canPropose: boolean;
}> = ({ seriesId, canPropose }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const {
    data: all = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: MY_COLLABORATIONS_KEY,
    queryFn: () => seriesCollaborationService.mine(),
    retry: false,
  });
  const data = all.filter((c) => c.sourceSeriesId === seriesId);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [proposing, setProposing] = useState(false);
  const hasOpen = data.some((c) => c.status === 'Pending' || c.status === 'Active');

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
    <Panel
      headingLevel='h2'
      emphasis='quiet'
      title={t('workspace.collab.mine.title')}
      icon={Handshake}
      loading={isLoading}
      data-testid='my-collaborations'
    >
      {error && (
        <Alert tone='danger' className='mb-3'>
          {error}
        </Alert>
      )}
      {isError && (
        <InlineRetry
          block
          message={t('workspace.writerDashboard.collabError')}
          onRetry={() => void refetch()}
          retryLabel={t('workspace.shelf.retry')}
        />
      )}
      <ul className='divide-y divide-studio-line-soft'>
        {data.map((c) => (
          <li key={c.id} className='py-2.5 first:pt-0' data-testid={`my-collaboration-${c.id}`}>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <p className='min-w-0 truncate text-sm font-semibold text-studio-ink'>
                {t('workspace.collab.mine.to', { studio: c.studioName })}
              </p>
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
          </li>
        ))}
      </ul>
      {!isError && !hasOpen && (
        <div className={data.length > 0 ? 'mt-3 space-y-2' : 'space-y-2'}>
          {(data.length === 0 || !canPropose) && (
            <p className='text-sm text-studio-ink'>
              {t(canPropose ? 'workspace.collab.mine.empty' : 'workspace.collab.mine.needScript')}
            </p>
          )}
          {canPropose && (
            <Button
              variant='secondary'
              size='sm'
              onClick={() => setProposing(true)}
              data-testid='series-propose'
            >
              {t('workspace.collab.propose.button')}
            </Button>
          )}
        </div>
      )}
      <ProposeCollaborationDialog
        isOpen={proposing}
        onClose={() => setProposing(false)}
        seriesId={seriesId}
      />
    </Panel>
  );
};
