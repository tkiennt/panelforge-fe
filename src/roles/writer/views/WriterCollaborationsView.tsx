import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Plus } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { buildSeriesOverviewUrl } from '@/app/routePaths';
import { useAccountWorkspaces } from '@/hooks/queries/useWorkspaces';
import { SERIES_QUERY_KEYS } from '@/hooks/queries/useSeries';
import { seriesService } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import {
  seriesCollaborationService,
  type SeriesCollaborationStatus,
} from '@/services/seriesCollaboration.service';
import {
  MY_COLLABORATIONS_KEY,
  useMyCollaborations,
} from '@/shared/features/series-collaboration/useMyCollaborations';
import { ProposeCollaborationDialog } from '@/shared/features/series-collaboration/ProposeCollaborationDialog';
import { useToast } from '@/shared/context/ToastContext';
import { Alert, Modal, Button, Pressable } from '@/shared/ui';
import { isPersonalWorkspace } from '@/types/workspace';
import { WriterStatusText, type StatusToneKey } from '../components/WriterStatusText';

type CollabTab = 'incoming' | 'sent';

const COLLAB_STATUS_TONE: Record<SeriesCollaborationStatus, StatusToneKey> = {
  Pending: 'warning',
  Active: 'success',
  Declined: 'danger',
  Withdrawn: 'neutral',
};

const PENDING_INVITATIONS_KEY = ['workspaces', 'pending-invitations'] as const;

/** REQ-COL: Hộp thư Hợp tác & Lời mời Studio 2 chiều cho Writer. */
export const WriterCollaborationsView: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<CollabTab>('incoming');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [proposeTarget, setProposeTarget] = useState<{ id: string; title: string } | null>(null);

  const workspacesQuery = useAccountWorkspaces();
  const personalWs = useMemo(
    () => (workspacesQuery.data ?? []).find((ws) => isPersonalWorkspace(ws)),
    [workspacesQuery.data],
  );

  const invitationsQuery = useQuery({
    queryKey: PENDING_INVITATIONS_KEY,
    queryFn: () => workspaceService.getPendingInvitations(),
  });

  const collaborationsQuery = useMyCollaborations();

  const personalSeriesQuery = useQuery({
    queryKey: personalWs ? SERIES_QUERY_KEYS.all(personalWs.id) : ['series', 'personal-none'],
    queryFn: () => seriesService.fetchSeriesList(personalWs!.id),
    enabled: Boolean(personalWs?.id),
  });

  const invitations = invitationsQuery.data ?? [];
  const proposals = collaborationsQuery.data ?? [];

  const lockedSourceIds = useMemo(
    () =>
      new Set(
        proposals
          .filter((c) => c.status === 'Pending' || c.status === 'Active')
          .map((c) => c.sourceSeriesId),
      ),
    [proposals],
  );

  const eligibleDrafts = useMemo(
    () => (personalSeriesQuery.data ?? []).filter((s) => !lockedSourceIds.has(s.id)),
    [personalSeriesQuery.data, lockedSourceIds],
  );

  const handleAccept = async (workspaceId: string, workspaceName: string) => {
    setBusyId(workspaceId);
    setError(null);
    try {
      await workspaceService.acceptInvitation(workspaceId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['account', 'workspaces'] }),
        queryClient.invalidateQueries({ queryKey: ['me', 'series'] }),
        queryClient.invalidateQueries({ queryKey: PENDING_INVITATIONS_KEY }),
      ]);
      toast.success(t('workspace.writerCollaborations.acceptedToast', { studio: workspaceName }));
      navigate(`/studio/${encodeURIComponent(workspaceId)}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (workspaceId: string) => {
    setBusyId(workspaceId);
    setError(null);
    try {
      await workspaceService.rejectInvitation(workspaceId);
      await queryClient.invalidateQueries({ queryKey: PENDING_INVITATIONS_KEY });
      toast.success(t('workspace.writerCollaborations.rejectedToast'));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleWithdraw = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await seriesCollaborationService.withdraw(id);
      await queryClient.invalidateQueries({ queryKey: MY_COLLABORATIONS_KEY });
      toast.success(t('workspace.writerCollaborations.withdrawnToast'));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const openPropose = () => {
    if (eligibleDrafts.length === 1) {
      setProposeTarget({ id: eligibleDrafts[0].id, title: eligibleDrafts[0].title });
      return;
    }
    setPickerOpen(true);
  };

  return (
    <div className='mx-auto max-w-4xl px-6 py-8'>
      <div className='flex flex-col justify-between gap-4 border-b border-studio-line pb-6 sm:flex-row sm:items-end'>
        <div>
          <h1 className='font-serif text-2xl font-bold text-studio-ink'>
            {t('workspace.writerCollaborations.title')}
          </h1>
          <p className='mt-1 text-sm text-studio-ink-muted'>
            {t('workspace.writerCollaborations.subtitle')}
          </p>
        </div>
        <Button variant='primary' size='sm' className='shrink-0' onClick={openPropose}>
          <Plus aria-hidden='true' />
          <span>{t('workspace.writerCollaborations.proposeNew')}</span>
        </Button>
      </div>

      {error && (
        <Alert tone='danger' className='mt-4'>
          {error}
        </Alert>
      )}

      <div role='tablist' className='mt-6 flex items-center gap-8 border-b border-studio-line'>
        <Pressable
          type='button'
          role='tab'
          aria-selected={tab === 'incoming'}
          onClick={() => setTab('incoming')}
          className={cn(
            'border-b-2 pb-3 text-sm font-medium transition-colors',
            tab === 'incoming'
              ? 'border-studio-accent text-studio-ink'
              : 'border-transparent text-studio-ink-subtle hover:text-studio-ink',
          )}
        >
          {t('workspace.writerCollaborations.tabIncoming')} ·{' '}
          <span className='font-mono text-xs'>{invitations.length}</span>
        </Pressable>
        <Pressable
          type='button'
          role='tab'
          aria-selected={tab === 'sent'}
          onClick={() => setTab('sent')}
          className={cn(
            'border-b-2 pb-3 text-sm font-medium transition-colors',
            tab === 'sent'
              ? 'border-studio-accent text-studio-ink'
              : 'border-transparent text-studio-ink-subtle hover:text-studio-ink',
          )}
        >
          {t('workspace.writerCollaborations.tabSent')} ·{' '}
          <span className='font-mono text-xs'>{proposals.length}</span>
        </Pressable>
      </div>

      {tab === 'incoming' ? (
        <div className='mt-6 divide-y divide-studio-line-soft rounded border border-studio-line bg-studio-canvas'>
          {invitationsQuery.isLoading ? (
            <p role='status' className='p-6 text-center text-xs text-studio-ink-subtle'>
              {t('common.loading')}
            </p>
          ) : invitations.length === 0 ? (
            <p className='p-8 text-center text-xs text-studio-ink-subtle'>
              {t('workspace.writerCollaborations.emptyIncoming')}
            </p>
          ) : (
            invitations.map((inv) => (
              <div
                key={inv.workspaceId}
                className='flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center'
              >
                <div className='space-y-1'>
                  <div className='text-base font-medium text-studio-ink'>{inv.workspaceName}</div>
                  <div className='text-xs text-studio-ink-subtle'>
                    {t('workspace.writerCollaborations.invitedBy', {
                      name: inv.ownerName,
                      role: inv.role,
                    })}
                  </div>
                </div>
                <div className='flex shrink-0 items-center gap-2.5'>
                  <Button
                    variant='primary'
                    size='sm'
                    disabled={busyId === inv.workspaceId}
                    onClick={() => void handleAccept(inv.workspaceId, inv.workspaceName)}
                  >
                    {t('workspace.writerCollaborations.accept')}
                  </Button>
                  <Pressable
                    type='button'
                    disabled={busyId === inv.workspaceId}
                    onClick={() => void handleReject(inv.workspaceId)}
                    className='rounded border border-studio-line-control px-3 py-1.5 text-xs font-medium text-studio-ink-muted transition-colors hover:border-studio-line-strong disabled:opacity-50'
                  >
                    {t('workspace.writerCollaborations.reject')}
                  </Pressable>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className='mt-6 divide-y divide-studio-line-soft rounded border border-studio-line bg-studio-canvas'>
          {collaborationsQuery.isLoading ? (
            <p role='status' className='p-6 text-center text-xs text-studio-ink-subtle'>
              {t('common.loading')}
            </p>
          ) : proposals.length === 0 ? (
            <p className='p-8 text-center text-xs text-studio-ink-subtle'>
              {t('workspace.writerCollaborations.emptySent')}
            </p>
          ) : (
            proposals.map((p) => (
              <div
                key={p.id}
                className='flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center'
              >
                <div className='space-y-1'>
                  <div className='flex flex-wrap items-center gap-2 text-xs'>
                    <WriterStatusText
                      tone={COLLAB_STATUS_TONE[p.status]}
                      label={t(`workspace.collab.status.${p.status}`)}
                    />
                    <span className='text-studio-ink-faint'>·</span>
                    <span className='font-mono text-studio-ink-subtle'>
                      {t('workspace.writerCollaborations.sampleCount', {
                        count: p.samples?.length ?? 0,
                      })}
                    </span>
                  </div>
                  <div className='text-sm font-medium text-studio-ink'>
                    {p.seriesTitle} <span className='mx-1 text-studio-ink-faint'>→</span> {p.studioName}
                  </div>
                  {p.status === 'Declined' && p.declineReason && (
                    <p className='text-xs text-studio-danger'>
                      {t('workspace.collab.mine.declineReason', { reason: p.declineReason })}
                    </p>
                  )}
                </div>
                <div className='flex shrink-0 items-center gap-4'>
                  {p.status === 'Pending' && (
                    <Pressable
                      type='button'
                      disabled={busyId === p.id}
                      onClick={() => void handleWithdraw(p.id)}
                      className='text-xs font-medium text-studio-danger hover:underline disabled:opacity-50'
                    >
                      {t('workspace.writerCollaborations.withdraw')}
                    </Pressable>
                  )}
                  {p.status === 'Active' && p.studioSeriesId && (
                    <Link
                      to={buildSeriesOverviewUrl(p.studioWorkspaceId, p.studioSeriesId)}
                      className='inline-flex items-center gap-1 text-xs font-medium text-studio-accent-text hover:underline'
                    >
                      <span>{t('workspace.writerCollaborations.openInStudio')}</span>
                      <ArrowRight className='h-3.5 w-3.5' aria-hidden='true' />
                    </Link>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {pickerOpen && (
        <Modal
          isOpen
          onClose={() => setPickerOpen(false)}
          closeLabel={t('common.actions.close')}
          size='md'
          title={t('workspace.writerCollaborations.pickSeriesTitle')}
        >
          {eligibleDrafts.length === 0 ? (
            <p className='text-xs text-studio-ink-muted'>
              {t('workspace.writerCollaborations.noEligibleSeries')}
            </p>
          ) : (
            <ul className='divide-y divide-studio-line-soft rounded border border-studio-line'>
              {eligibleDrafts.map((s) => (
                <li key={s.id}>
                  <Pressable
                    type='button'
                    onClick={() => {
                      setPickerOpen(false);
                      setProposeTarget({ id: s.id, title: s.title });
                    }}
                    className='flex w-full items-center justify-between px-4 py-3 text-left text-sm transition-colors hover:bg-studio-hover'
                  >
                    <span className='font-medium text-studio-ink'>{s.title}</span>
                    <ArrowRight className='h-3.5 w-3.5 text-studio-ink-faint' aria-hidden='true' />
                  </Pressable>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}

      {proposeTarget && (
        <ProposeCollaborationDialog
          isOpen
          onClose={() => setProposeTarget(null)}
          seriesId={proposeTarget.id}
          seriesTitle={proposeTarget.title}
        />
      )}
    </div>
  );
};

export default WriterCollaborationsView;
