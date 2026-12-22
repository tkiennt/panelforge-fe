import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { chapterService } from '@/services/chapter.service';
import {
  CollaborationRequestError,
  seriesCollaborationService,
} from '@/services/seriesCollaboration.service';
import { Alert, Button, Field, Input, LockedButton, Modal, Select, Textarea } from '@/shared/ui';
import { useToast } from '@/shared/context/ToastContext';

import { MY_COLLABORATIONS_KEY } from './useMyCollaborations';

interface StudioChoice {
  id: string;
  name: string;
}

const readStudioChoices = (details: unknown): StudioChoice[] =>
  Array.isArray(details)
    ? details.filter(
        (d): d is StudioChoice =>
          typeof d?.id === 'string' && typeof (d as StudioChoice).name === 'string',
      )
    : [];

/** COL-05 bước 3: Writer đề nghị hợp tác Series viết riêng. Bắt buộc tick điều khoản COL-09. */
export const ProposeCollaborationDialog: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  seriesId: string;
  seriesTitle?: string;
}> = ({ isOpen, onClose, seriesId, seriesTitle }) => {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [sampleIds, setSampleIds] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const [terms, setTerms] = useState(false);
  const [studios, setStudios] = useState<StudioChoice[]>([]);
  const [studioId, setStudioId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const { data: chapters } = useQuery({
    queryKey: ['series', seriesId, 'chapters'],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
    enabled: isOpen && Boolean(seriesId),
  });
  const chapterList = [...(chapters?.items ?? [])].sort(
    (a, b) => a.chapterNumber - b.chapterNumber,
  );

  // Điều còn thiếu đầu tiên, theo thứ tự trên form.
  const missing =
    email.trim() === ''
      ? 'needEmail'
      : studios.length > 0 && !studioId
        ? 'needStudio'
        : sampleIds.length === 0
          ? 'needSample'
          : !terms
            ? 'needTerms'
            : null;

  const toggleSample = (id: string) =>
    setSampleIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (missing || sending) return;
    setSending(true);
    setError(null);
    try {
      await seriesCollaborationService.propose(seriesId, {
        producerEmail: email.trim(),
        sampleChapterIds: sampleIds,
        termsAccepted: terms,
        message: message.trim() || undefined,
        studioWorkspaceId: studioId || undefined,
      });
      void queryClient.invalidateQueries({ queryKey: MY_COLLABORATIONS_KEY });
      toast.success(t('workspace.collab.propose.sent'));
      onClose();
    } catch (err) {
      const choices =
        err instanceof CollaborationRequestError && err.status === 400
          ? readStudioChoices(err.details)
          : [];
      if (choices.length > 0) {
        setStudios(choices);
        setError(t('workspace.collab.propose.pickStudio'));
      } else {
        setError((err as Error).message);
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      closeLabel={t('common.actions.close')}
      size='md'
      title={
        seriesTitle
          ? t('workspace.collab.propose.titleFor', { title: seriesTitle })
          : t('workspace.collab.propose.title')
      }
      data-testid='propose-collaboration-dialog'
      footer={
        <div className='flex items-center justify-end gap-3'>
          <Button variant='secondary' onClick={onClose}>
            {t('common.actions.cancel')}
          </Button>
          <LockedButton
            reasonPlacement='before'
            lockedReason={missing && t(`workspace.collab.propose.${missing}`)}
            variant='primary'
            type='submit'
            form='propose-collaboration-form'
            loading={sending}
            data-testid='propose-collaboration-submit'
          >
            {t('workspace.collab.propose.submit')}
          </LockedButton>
        </div>
      }
    >
      <form id='propose-collaboration-form' className='space-y-4' onSubmit={submit}>
        {error && <Alert tone='danger'>{error}</Alert>}
        <Field label={t('workspace.collab.propose.email')} required>
          <Input
            type='email'
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setStudios([]);
              setStudioId('');
            }}
            data-testid='propose-collaboration-email'
          />
        </Field>
        {studios.length > 0 && (
          <Field label={t('workspace.collab.propose.studio')} required>
            <Select
              value={studioId}
              onChange={(e) => setStudioId(e.target.value)}
              data-testid='propose-collaboration-studio'
            >
              <option value=''>{t('workspace.collab.propose.studioPlaceholder')}</option>
              {studios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <fieldset className='space-y-1.5'>
          <legend className='text-xs font-semibold text-studio-ink'>
            {t('workspace.collab.propose.samples')}
          </legend>
          {chapterList.length === 0 ? (
            <p className='text-xs text-studio-ink-subtle'>
              {t('workspace.collab.propose.noChapters')}
            </p>
          ) : (
            <div className='divide-y divide-studio-line overflow-hidden rounded-xl border border-studio-line'>
              {chapterList.map((ch) => {
                const checked = sampleIds.includes(ch.id);
                return (
                  <label
                    key={ch.id}
                    className={cn(
                      'flex cursor-pointer items-center gap-2.5 px-3 py-2.5 text-sm hover:bg-studio-hover',
                      checked ? 'text-studio-ink' : 'text-studio-ink-muted',
                    )}
                  >
                    <Input
                      type='checkbox'
                      className='size-4 min-h-0 w-4 shrink-0 p-0 accent-[var(--studio-action)]'
                      checked={checked}
                      onChange={() => toggleSample(ch.id)}
                      data-testid={`propose-sample-${ch.chapterNumber}`}
                    />
                    {t('workspace.collab.chapterLabel', { n: ch.chapterNumber })}
                    {ch.title ? ` · ${ch.title}` : ''}
                  </label>
                );
              })}
            </div>
          )}
          <p className='text-xs text-studio-ink-muted'>{t('workspace.collab.propose.desc')}</p>
        </fieldset>
        <Field label={t('workspace.collab.propose.message')}>
          <Textarea
            rows={3}
            value={message}
            placeholder={t('workspace.collab.propose.messagePlaceholder')}
            onChange={(e) => setMessage(e.target.value)}
          />
        </Field>
        <label className='flex items-start gap-2 rounded-xl border border-studio-line bg-studio-zone p-3 text-sm text-studio-ink'>
          <Input
            type='checkbox'
            className='mt-0.5 size-4 min-h-0 w-4 shrink-0 p-0 accent-[var(--studio-action)]'
            checked={terms}
            onChange={(e) => setTerms(e.target.checked)}
            required
            data-testid='propose-collaboration-terms'
          />
          <span>{t('workspace.collab.propose.terms')}</span>
        </label>
      </form>
    </Modal>
  );
};
