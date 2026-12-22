import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Handshake } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  seriesCollaborationService,
  type SeriesCollaborationDto,
  type SeriesCollaborationSampleDto,
} from '@/services/seriesCollaboration.service';
import type { ReadingDirection } from '@/services/aiAgents.service';
import { buildSeriesOverviewUrl } from '@/app/routePaths';
import { Alert, Button, Field, Modal, Panel, Select, Spinner, Textarea } from '@/shared/ui';
import { SubmittedScriptPane } from '@/shared/features/script-review/SubmittedScriptPane';
import { useToast } from '@/shared/context/ToastContext';

const noop = () => undefined;
const EMPTY_MARKS = new Map();

/** COL-02: Producer đọc chương mẫu khi đề nghị còn `Pending`, chỉ đọc, không góp ý. */
const SampleReaderDialog: React.FC<{
  collaborationId: string;
  sample: SeriesCollaborationSampleDto | null;
  onClose: () => void;
}> = ({ collaborationId, sample, onClose }) => {
  const { t } = useTranslation();
  const { data, isLoading, error } = useQuery({
    queryKey: ['series-collaborations', collaborationId, 'samples', sample?.chapterId],
    queryFn: () => seriesCollaborationService.getSample(collaborationId, sample!.chapterId),
    enabled: Boolean(sample),
  });
  return (
    <Modal
      isOpen={Boolean(sample)}
      onClose={onClose}
      closeLabel={t('common.actions.close')}
      size='xl'
      title={
        sample
          ? `${t('workspace.collab.chapterLabel', { n: sample.chapterNumber })}${sample.chapterTitle ? ` · ${sample.chapterTitle}` : ''}`
          : ''
      }
      description={t('workspace.collab.inbox.readOnly')}
      data-testid='collaboration-sample-reader'
    >
      {isLoading ? (
        <Spinner />
      ) : error ? (
        <Alert tone='danger'>{(error as Error).message}</Alert>
      ) : data ? (
        <SubmittedScriptPane
          rows={data.rows}
          renderText={(row) => row.text}
          marks={EMPTY_MARKS}
          canComment={false}
          activeLineId={null}
          onSelectLine={noop}
          composer={null}
          onStartComment={noop}
          onSaveComment={noop}
          onCancelComment={noop}
          variant='embedded'
        />
      ) : null}
    </Modal>
  );
};

/**
 * COL-05 phía Studio: hộp đề nghị hợp tác đang chờ, đặt trên Tổng quan studio của Producer.
 * Không có đề nghị chờ thì không chiếm chỗ.
 */
export const CollaborationInboxPanel: React.FC<{ workspaceId: string }> = ({ workspaceId }) => {
  const { t, lang } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const queryKey = ['series-collaborations', 'inbox', workspaceId];
  const { data } = useQuery({
    queryKey,
    queryFn: () => seriesCollaborationService.inbox(workspaceId),
    enabled: Boolean(workspaceId),
    retry: false,
  });
  const [reading, setReading] = useState<{
    id: string;
    sample: SeriesCollaborationSampleDto;
  } | null>(null);
  const [accepting, setAccepting] = useState<SeriesCollaborationDto | null>(null);
  // COL-19: hướng đọc chốt lúc nhận để vẽ, nên không chọn sẵn.
  const [direction, setDirection] = useState<ReadingDirection | ''>('');
  const acceptingRequest = React.useRef(false);
  const closeAccept = () => {
    if (!acceptingRequest.current) {
      setAccepting(null);
      setError(null);
    }
  };
  const [declining, setDeclining] = useState<SeriesCollaborationDto | null>(null);
  const [reason, setReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pending = (data ?? []).filter((c) => c.status === 'Pending');
  if (pending.length === 0 && !reading && !declining && !accepting) return null;
  const dateFormat = new Intl.DateTimeFormat(lang, { dateStyle: 'medium' });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey });
    void queryClient.invalidateQueries({ queryKey: ['workspaces', 'mine'] });
  };

  const accept = async (c: SeriesCollaborationDto) => {
    if (acceptingRequest.current || !direction) return;
    acceptingRequest.current = true;
    setBusyId(c.id);
    setError(null);
    try {
      const done = await seriesCollaborationService.accept(c.id, direction);
      setAccepting(null);
      refresh();
      toast.success(t('workspace.collab.inbox.accepted', { title: c.seriesTitle }));
      if (done.studioSeriesId) navigate(buildSeriesOverviewUrl(workspaceId, done.studioSeriesId));
    } catch (err) {
      setError((err as Error).message);
      // Writer có thể vừa rút đề nghị: nạp lại để hộp thư không giữ đề nghị cũ
      refresh();
    } finally {
      acceptingRequest.current = false;
      setBusyId(null);
    }
  };

  const decline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!declining || !reason.trim()) return;
    setBusyId(declining.id);
    setError(null);
    try {
      await seriesCollaborationService.decline(declining.id, reason.trim());
      refresh();
      setDeclining(null);
      setReason('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Panel
      title={t('workspace.collab.inbox.title')}
      icon={Handshake}
      count={pending.length}
      emphasis='attention'
      data-testid='collaboration-inbox'
    >
      <ul className='divide-y divide-studio-line-soft'>
        {pending.map((c) => (
          <li key={c.id} className='py-3 first:pt-0' data-testid={`collaboration-${c.id}`}>
            <div className='flex flex-wrap items-start justify-between gap-3'>
              <div className='min-w-0'>
                <p className='text-sm font-bold text-studio-ink'>{c.seriesTitle}</p>
                <p className='text-xs text-studio-ink-subtle'>
                  {t('workspace.collab.inbox.from', {
                    name: c.proposedByName,
                    date: dateFormat.format(new Date(c.createdAt)),
                  })}
                </p>
                {c.message && (
                  <p className='mt-1 whitespace-pre-line text-xs text-studio-ink-muted'>
                    {c.message}
                  </p>
                )}
                <div className='mt-2 flex flex-wrap gap-1.5'>
                  {c.samples.map((s) => (
                    <Button
                      key={s.chapterId}
                      variant='ghost'
                      size='sm'
                      onClick={() => setReading({ id: c.id, sample: s })}
                      data-testid={`collaboration-sample-${s.chapterNumber}`}
                    >
                      {t('workspace.collab.inbox.readSample', { n: s.chapterNumber })}
                    </Button>
                  ))}
                </div>
              </div>
              <div className='flex shrink-0 gap-2'>
                <Button
                  variant='danger'
                  size='sm'
                  disabled={busyId === c.id}
                  onClick={() => {
                    setError(null);
                    setDeclining(c);
                  }}
                  data-testid='collaboration-decline'
                >
                  {t('workspace.collab.inbox.decline')}
                </Button>
                <Button
                  variant='primary'
                  size='sm'
                  loading={busyId === c.id && !declining}
                  disabled={busyId === c.id}
                  onClick={() => {
                    setError(null);
                    setDirection('');
                    setAccepting(c);
                  }}
                  data-testid='collaboration-accept'
                >
                  {t('workspace.collab.inbox.accept')}
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {accepting && (
        <Modal
          isOpen
          onClose={closeAccept}
          closeLabel={t('common.actions.close')}
          size='sm'
          title={t('workspace.collab.inbox.acceptTitle', { title: accepting.seriesTitle })}
          data-testid='collaboration-accept-dialog'
          footer={
            <div className='flex justify-end gap-2'>
              <Button variant='secondary' disabled={Boolean(busyId)} onClick={closeAccept}>
                {t('common.actions.cancel')}
              </Button>
              <Button
                loading={Boolean(busyId)}
                disabled={!direction}
                onClick={() => void accept(accepting)}
                data-testid='collaboration-accept-confirm'
              >
                {t('workspace.collab.inbox.accept')}
              </Button>
            </div>
          }
        >
          <div className='space-y-3 text-sm text-studio-ink'>
            <p>
              {t('workspace.collab.inbox.importSummary', {
                chapters: accepting.importChapterCount ?? 0,
                entries: accepting.importBibleEntryCount ?? 0,
              })}
            </p>
            <p>{t('workspace.collab.inbox.acceptConsequences')}</p>
            <Field
              label={t('workspace.collab.inbox.readingDirection')}
              hint={t('workspace.collab.inbox.readingDirectionHint')}
              required
            >
              <Select
                value={direction}
                onChange={(e) => setDirection(e.target.value as ReadingDirection | '')}
                disabled={Boolean(busyId)}
                data-testid='collaboration-accept-direction'
              >
                <option value='' disabled>
                  {t('workspace.collab.inbox.readingDirectionPlaceholder')}
                </option>
                <option value='RightToLeft'>
                  {t('production.seriesOverview.direction.RightToLeft')}
                </option>
                <option value='LeftToRight'>
                  {t('production.seriesOverview.direction.LeftToRight')}
                </option>
              </Select>
            </Field>
            {error && <Alert tone='danger'>{error}</Alert>}
          </div>
        </Modal>
      )}

      <SampleReaderDialog
        collaborationId={reading?.id ?? ''}
        sample={reading?.sample ?? null}
        onClose={() => setReading(null)}
      />

      <Modal
        isOpen={Boolean(declining)}
        onClose={() => setDeclining(null)}
        closeLabel={t('common.actions.close')}
        size='sm'
        title={t('workspace.collab.inbox.declineTitle', { title: declining?.seriesTitle ?? '' })}
        data-testid='collaboration-decline-dialog'
        footer={
          <div className='flex justify-end gap-2'>
            <Button variant='secondary' size='sm' onClick={() => setDeclining(null)}>
              {t('common.actions.cancel')}
            </Button>
            <Button
              variant='danger'
              size='sm'
              type='submit'
              form='decline-collaboration-form'
              disabled={!reason.trim()}
              loading={busyId === declining?.id}
              data-testid='collaboration-decline-confirm'
            >
              {t('workspace.collab.inbox.decline')}
            </Button>
          </div>
        }
      >
        <form id='decline-collaboration-form' className='space-y-3' onSubmit={decline}>
          {error && <Alert tone='danger'>{error}</Alert>}
          <Field label={t('workspace.collab.inbox.reason')} required>
            <Textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
              data-testid='collaboration-decline-reason'
            />
          </Field>
        </form>
      </Modal>
    </Panel>
  );
};
