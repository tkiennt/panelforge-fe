import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight, Handshake } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  seriesCollaborationService,
  type SeriesCollaborationDto,
  type SeriesCollaborationSampleDto,
} from '@/services/seriesCollaboration.service';
import type { ReadingDirection } from '@/services/aiAgents.service';
import { buildSeriesOverviewUrl } from '@/app/routePaths';
import {
  Alert,
  AvatarInitials,
  Button,
  Field,
  Modal,
  Panel,
  Pressable,
  Select,
  Spinner,
  Textarea,
} from '@/shared/ui';
import { SubmittedScriptPane } from '@/shared/features/script-review/SubmittedScriptPane';
import { useToast } from '@/shared/context/ToastContext';

const noop = () => undefined;
/** Khớp `SeriesCollaboration.ReasonMaxLength` ở backend. */
const REASON_MAX = 1000;
const EMPTY_MARKS = new Map();

/** COL-02: Producer đọc chương mẫu khi đề nghị còn `Pending`, chỉ đọc, không góp ý. */
const SampleReaderDialog: React.FC<{
  collaboration: SeriesCollaborationDto;
  onClose: () => void;
  onAccept: () => void;
  onDecline: () => void;
}> = ({ collaboration, onClose, onAccept, onDecline }) => {
  const { t } = useTranslation();
  const { samples } = collaboration;
  const [index, setIndex] = useState(0);
  const sample = samples[index];
  const { data, isLoading, error } = useQuery({
    queryKey: ['series-collaborations', collaboration.id, 'samples', sample?.chapterId],
    queryFn: () => seriesCollaborationService.getSample(collaboration.id, sample.chapterId),
    enabled: Boolean(sample),
  });
  const label = (s: SeriesCollaborationSampleDto) =>
    `${t('workspace.collab.chapterLabel', { n: s.chapterNumber })}${s.chapterTitle ? ` · ${s.chapterTitle}` : ''}`;
  return (
    <Modal
      isOpen
      onClose={onClose}
      closeLabel={t('common.actions.close')}
      size='xl'
      className='h-[calc(100dvh-64px)]'
      title={t('workspace.collab.inbox.readerTitle', { title: collaboration.seriesTitle })}
      description={t('workspace.collab.inbox.readerDesc', { name: collaboration.proposedByName })}
      data-testid='collaboration-sample-reader'
      footer={
        <div className='flex justify-end gap-2'>
          <Button variant='secondary' onClick={onDecline}>
            {t('workspace.collab.inbox.decline')}
          </Button>
          <Button variant='primary' onClick={onAccept}>
            {t('workspace.collab.inbox.accept')}
          </Button>
        </div>
      }
    >
      <div className='grid h-full min-h-0 grid-cols-[240px_minmax(0,1fr)] gap-6'>
        <nav
          aria-label={t('workspace.collab.propose.samples')}
          className='min-h-0 space-y-1 overflow-y-auto border-r border-studio-line p-1 pr-4'
        >
          {samples.map((s, i) => (
            <Pressable
              key={s.chapterId}
              aria-current={i === index ? 'true' : undefined}
              onClick={() => setIndex(i)}
              data-testid={`collaboration-sample-${s.chapterNumber}`}
              className={cn(
                'w-full rounded-lg px-3 py-2 text-left text-sm font-medium',
                i === index
                  ? 'bg-studio-accent-soft text-studio-accent-text'
                  : 'text-studio-ink-muted hover:bg-studio-hover',
              )}
            >
              {label(s)}
            </Pressable>
          ))}
        </nav>
        <div className='flex min-h-0 flex-col'>
          <div className='min-h-0 flex-1 overflow-y-auto'>
            {isLoading ? (
              <Spinner />
            ) : error ? (
              <Alert tone='danger'>{(error as Error).message}</Alert>
            ) : data ? (
              <SubmittedScriptPane
                key={data.chapterId}
                rows={data.rows}
                renderText={(row) => row.text}
                marks={EMPTY_MARKS}
                canComment={false}
                activeLineId={null}
                onSelectLine={noop}
                composer={null}
                onStartComment={noop}
                variant='embedded'
              />
            ) : null}
          </div>
          {samples.length > 1 && (
            <div className='flex justify-between border-t border-studio-line pt-3'>
              <Button
                size='sm'
                disabled={index === 0}
                leadingIcon={<ChevronLeft aria-hidden='true' />}
                onClick={() => setIndex(index - 1)}
              >
                {t('workspace.collab.inbox.prevChapter')}
              </Button>
              <Button
                size='sm'
                disabled={index === samples.length - 1}
                onClick={() => setIndex(index + 1)}
              >
                {t('workspace.collab.inbox.nextChapter')}
                <ChevronRight aria-hidden='true' />
              </Button>
            </div>
          )}
        </div>
      </div>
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
  const [reading, setReading] = useState<SeriesCollaborationDto | null>(null);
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
          <li
            key={c.id}
            className='flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0'
            data-testid={`collaboration-${c.id}`}
          >
            {/* basis-64: ở cột hẹp các nút xuống hàng dưới thay vì ép cột chữ còn mỗi ký tự một dòng. */}
            <div className='flex min-w-0 flex-1 basis-64 items-start gap-3'>
              <AvatarInitials id={c.proposedByUserId} name={c.proposedByName} size={36} />
              <div className='min-w-0'>
                <p className='break-words text-sm text-studio-ink'>
                  <strong className='font-semibold'>{c.seriesTitle}</strong> · {c.proposedByName}
                </p>
                <p className='text-xs text-studio-ink-muted'>
                  {t('workspace.collab.inbox.sampleMeta', {
                    count: c.samples.length,
                    date: dateFormat.format(new Date(c.createdAt)),
                  })}
                </p>
                {c.message && (
                  <p className='mt-1 whitespace-pre-line text-xs text-studio-ink'>{c.message}</p>
                )}
              </div>
            </div>
            <div className='flex shrink-0 flex-wrap gap-2'>
              <Button
                variant='ghost'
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
              {c.samples.length > 0 && (
                <Button
                  size='sm'
                  onClick={() => setReading(c)}
                  data-testid='collaboration-read-samples'
                >
                  {t('workspace.collab.inbox.readSamples')}
                </Button>
              )}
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
          </li>
        ))}
      </ul>

      {accepting && (
        <Modal
          isOpen
          onClose={closeAccept}
          closeLabel={t('common.actions.close')}
          size='sm'
          title={t('workspace.collab.inbox.acceptTitle', { name: accepting.proposedByName })}
          data-testid='collaboration-accept-dialog'
          footer={
            <div className='flex justify-end gap-2'>
              <Button variant='secondary' disabled={Boolean(busyId)} onClick={closeAccept}>
                {t('workspace.collab.inbox.back')}
              </Button>
              <Button
                variant='primary'
                loading={Boolean(busyId)}
                disabled={!direction}
                onClick={() => void accept(accepting)}
                data-testid='collaboration-accept-confirm'
              >
                {t('workspace.collab.inbox.acceptConfirm')}
              </Button>
            </div>
          }
        >
          <div className='space-y-4 text-sm text-studio-ink'>
            <ul className='space-y-2.5'>
              {[
                t('workspace.collab.inbox.willCreate', { title: accepting.seriesTitle }),
                t('workspace.collab.inbox.willImportChapters', {
                  count: accepting.importChapterCount ?? 0,
                  samples: accepting.samples.length,
                }),
                t('workspace.collab.inbox.willImportBible', {
                  count: accepting.importBibleEntryCount ?? 0,
                }),
                t('workspace.collab.inbox.willJoin', { name: accepting.proposedByName }),
              ].map((line) => (
                <li key={line} className='flex gap-2'>
                  <Check
                    className='mt-0.5 size-4 shrink-0 text-studio-success'
                    aria-hidden='true'
                  />
                  {line}
                </li>
              ))}
            </ul>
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
            <Alert tone='warning'>{t('workspace.collab.inbox.irreversible')}</Alert>
            {error && <Alert tone='danger'>{error}</Alert>}
          </div>
        </Modal>
      )}

      {reading && (
        <SampleReaderDialog
          collaboration={reading}
          onClose={() => setReading(null)}
          onAccept={() => {
            setError(null);
            setDirection('');
            setAccepting(reading);
            setReading(null);
          }}
          onDecline={() => {
            setError(null);
            setDeclining(reading);
            setReading(null);
          }}
        />
      )}

      <Modal
        isOpen={Boolean(declining)}
        onClose={() => setDeclining(null)}
        closeLabel={t('common.actions.close')}
        size='sm'
        title={t('workspace.collab.inbox.declineTitle')}
        description={declining?.seriesTitle}
        data-testid='collaboration-decline-dialog'
        footer={
          <div className='flex justify-end gap-2'>
            <Button variant='secondary' onClick={() => setDeclining(null)}>
              {t('workspace.collab.inbox.back')}
            </Button>
            <Button
              variant='danger'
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
          <Field
            label={t('workspace.collab.inbox.reason')}
            required
            counter={{ value: reason.length, max: REASON_MAX }}
          >
            <Textarea
              rows={3}
              maxLength={REASON_MAX}
              placeholder={t('workspace.collab.inbox.reasonPlaceholder')}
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
