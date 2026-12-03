import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCw, Send } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { formatDate } from '@/lib/format';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { Alert, Badge, Button, ConfirmDialog, EmptyState, Spinner } from '@/shared/ui';
import { useToast } from '@/shared/context/ToastContext';
import { workspaceService, type StudioPublisherDto } from '@/services/workspace.service';

export interface StudioPublishersPanelProps {
  workspaceId: string;
}

/**
 * IMP-0.4: Producer/Owner chọn tài khoản Publisher được phát hành truyện của Studio.
 * Quyền phủ mọi Series; thu hồi chỉ chặn thao tác mới, ấn bản đã phát hành giữ nguyên.
 */
export const StudioPublishersPanel: React.FC<StudioPublishersPanelProps> = ({ workspaceId }) => {
  const { t } = useTranslation('workspace');
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const queryKey = ['workspace', workspaceId, 'publishers'];
  const [revokeTarget, setRevokeTarget] = useState<StudioPublisherDto | null>(null);

  const {
    data: publishers = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey,
    queryFn: () => workspaceService.getStudioPublishers(workspaceId),
    enabled: !!workspaceId,
  });

  const onDone = (title: string) => {
    showToast(title);
    void queryClient.invalidateQueries({ queryKey });
  };
  const onFail = (err: unknown) =>
    showToast(t('producer.settings.publishers.actionFailed'), (err as Error)?.message, {
      tone: 'danger',
    });

  const grantMutation = useMutation({
    mutationFn: (userId: string) => workspaceService.grantStudioPublisher(workspaceId, userId),
    onSuccess: () => onDone(t('producer.settings.publishers.granted')),
    onError: onFail,
  });

  const revokeMutation = useMutation({
    mutationFn: (userId: string) => workspaceService.revokeStudioPublisher(workspaceId, userId),
    onSuccess: () => {
      setRevokeTarget(null);
      onDone(t('producer.settings.publishers.revoked'));
    },
    onError: onFail,
  });

  return (
    <Panel
      title={t('producer.settings.publishers.title')}
      note={t('producer.settings.publishers.note')}
      icon={Send}
      className='p-4'
    >
      {isLoading ? (
        <div className='flex items-center gap-2 py-4 text-sm text-studio-ink-muted'>
          <Spinner />
          <span>{t('producer.settings.publishers.loading')}</span>
        </div>
      ) : isError ? (
        <div className='space-y-2 py-2'>
          <Alert tone='danger'>{t('producer.settings.publishers.loadError')}</Alert>
          <Button
            variant='secondary'
            size='sm'
            leadingIcon={<RotateCw className='w-3.5 h-3.5' />}
            onClick={() => refetch()}
          >
            {t('common.retry')}
          </Button>
        </div>
      ) : publishers.length === 0 ? (
        <EmptyState
          title={t('producer.settings.publishers.emptyTitle')}
          description={t('producer.settings.publishers.emptyDesc')}
        />
      ) : (
        <ul className='divide-y divide-studio-line-soft' data-testid='studio-publishers-list'>
          {publishers.map((p) => {
            const busy =
              (grantMutation.isPending && grantMutation.variables === p.userId) ||
              (revokeMutation.isPending && revokeMutation.variables === p.userId);
            return (
              <li key={p.userId} className='flex items-center gap-3 py-2.5'>
                <div className='min-w-0 flex-1'>
                  <p className='truncate text-sm font-medium text-studio-ink'>{p.fullName}</p>
                  <p className='truncate text-xs text-studio-ink-muted'>{p.email}</p>
                </div>
                {p.isGranted ? (
                  <>
                    <Badge tone='success' size='sm'>
                      {p.grantedAt
                        ? t('producer.settings.publishers.grantedSince', {
                            date: formatDate(p.grantedAt),
                          })
                        : t('producer.settings.publishers.grantedBadge')}
                    </Badge>
                    <Button
                      variant='danger'
                      size='sm'
                      loading={busy}
                      onClick={() => setRevokeTarget(p)}
                    >
                      {t('producer.settings.publishers.revokeBtn')}
                    </Button>
                  </>
                ) : (
                  <Button
                    variant='secondary'
                    size='sm'
                    loading={busy}
                    onClick={() => grantMutation.mutate(p.userId)}
                  >
                    {t('producer.settings.publishers.grantBtn')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        isOpen={revokeTarget !== null}
        variant='danger'
        title={t('producer.settings.publishers.revokeTitle')}
        description={t('producer.settings.publishers.revokeDesc', {
          name: revokeTarget?.fullName ?? '',
        })}
        confirmLabel={t('producer.settings.publishers.revokeBtn')}
        cancelLabel={t('common.cancel')}
        closeLabel={t('common.close')}
        confirmDisabled={revokeMutation.isPending}
        onConfirm={() => revokeTarget && revokeMutation.mutate(revokeTarget.userId)}
        onCancel={() => setRevokeTarget(null)}
      />
    </Panel>
  );
};
