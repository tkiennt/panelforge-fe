import { useId, useState } from 'react';
import { Check, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/lib/i18n';
import { storyService, type StoryArcDto, type StoryChapterDto } from '@/services/story.service';
import { Alert, Button, Field, Input, Modal, Pressable, Textarea } from '@/shared/ui';

import { SummaryDialog } from './SummaryDialog';

export type StoryEdit =
  | { kind: 'create' }
  | { kind: 'edit' | 'reopen'; arc: StoryArcDto }
  | { kind: 'assign' | 'time' | 'summary'; chapter: StoryChapterDto };

interface Props {
  seriesId: string;
  workspaceId?: string;
  role?: string | null;
  edit: StoryEdit;
  arcs: StoryArcDto[];
  busy: boolean;
  error?: string;
  onClose: () => void;
  onReverted?: () => void | Promise<unknown>;
  save: (request: () => Promise<unknown>) => void;
}

export function StoryDialog({
  seriesId,
  workspaceId,
  role,
  edit,
  arcs,
  busy,
  error,
  onClose,
  onReverted,
  save,
}: Props) {
  const { t } = useTranslation();
  const formId = useId();
  const chapter = 'chapter' in edit ? edit.chapter : undefined;
  const [title, setTitle] = useState(edit.kind === 'edit' ? edit.arc.title : '');
  const [goal, setGoal] = useState(edit.kind === 'edit' ? (edit.arc.goal ?? '') : '');
  const [reason, setReason] = useState('');
  const [arcIds, setArcIds] = useState(chapter?.arcIds ?? []);
  const [order, setOrder] = useState(chapter?.inStoryOrder?.toString() ?? '');
  const [label, setLabel] = useState(chapter?.storyTimeLabel ?? '');
  const isArcForm = edit.kind === 'create' || edit.kind === 'edit';
  const invalid = (isArcForm && !title.trim()) || (edit.kind === 'reopen' && !reason.trim());
  function submit() {
    if (invalid || busy) return;
    switch (edit.kind) {
      case 'create':
        return save(() =>
          storyService.create(seriesId, { title: title.trim(), goal: goal.trim() || undefined }),
        );
      case 'edit':
        return save(() =>
          storyService.edit(seriesId, edit.arc.id, {
            title: title.trim(),
            goal: goal.trim() || null,
            rowVersion: edit.arc.rowVersion,
          }),
        );
      case 'reopen':
        return save(() =>
          storyService.reopen(seriesId, edit.arc.id, reason.trim(), edit.arc.rowVersion),
        );
      case 'assign':
        return save(() =>
          storyService.assign(seriesId, edit.chapter.id, arcIds, edit.chapter.rowVersion),
        );
      case 'time':
        return save(() =>
          storyService.setTime(seriesId, edit.chapter.id, {
            inStoryOrder: order === '' ? null : Number(order),
            storyTimeLabel: label.trim() || null,
            rowVersion: edit.chapter.rowVersion,
          }),
        );
    }
  }
  if (edit.kind === 'summary')
    return (
      <SummaryDialog
        {...{ seriesId, workspaceId, role, busy, error, onClose, onReverted, save }}
        chapter={edit.chapter}
      />
    );
  return (
    <Modal
      isOpen
      onClose={onClose}
      dismissible={!busy}
      closeLabel={t('common.actions.close')}
      title={t(`features.story.${edit.kind}`)}
      description={
        chapter
          ? t('features.story.chapter', { number: chapter.chapterNumber })
          : 'arc' in edit
            ? edit.arc.title
            : undefined
      }
      footer={
        <>
          <Button variant='secondary' disabled={busy} onClick={onClose}>
            {t('common.actions.cancel')}
          </Button>
          <Button type='submit' form={formId} disabled={busy || invalid}>
            {edit.kind === 'reopen' ? t('features.story.reopen') : t('common.actions.save')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className='space-y-4'
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {error && <Alert tone='danger'>{error}</Alert>}
        {isArcForm && (
          <>
            <Field label={t('features.story.title')} required>
              <Input
                required
                maxLength={150}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </Field>
            <Field label={t('features.story.goal')}>
              <Textarea maxLength={500} value={goal} onChange={(e) => setGoal(e.target.value)} />
            </Field>
          </>
        )}
        {edit.kind === 'reopen' && (
          <Field label={t('features.story.reason')} required>
            <Textarea
              required
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        )}
        {edit.kind === 'assign' && (
          <fieldset className='min-w-0'>
            <legend className='mb-1.5 text-xs font-semibold text-studio-ink-muted v3:text-studio-ink'>
              {t('features.story.arcs')}
            </legend>
            {arcs.length === 0 ? (
              <p className='text-sm text-studio-ink-subtle'>{t('features.story.empty')}</p>
            ) : (
              <div className='flex flex-wrap gap-2'>
                {arcs.map((arc) => {
                  const selected = arcIds.includes(arc.id);
                  const closed = arc.status === 'Closed';
                  return (
                    <Pressable
                      key={arc.id}
                      aria-pressed={selected}
                      disabled={closed}
                      title={closed ? t('features.story.closed') : undefined}
                      onClick={() =>
                        setArcIds((ids) =>
                          selected
                            ? ids.filter((id) => id !== arc.id)
                            : arcs
                                .filter((a) => a.id === arc.id || ids.includes(a.id))
                                .map((a) => a.id),
                        )
                      }
                      className={cn(
                        'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold',
                        selected
                          ? 'border-studio-accent bg-studio-accent-soft text-studio-accent-text'
                          : 'border-studio-line bg-studio-raised text-studio-ink-muted hover:bg-studio-hover',
                      )}
                    >
                      {selected && <Check className='size-3.5' aria-hidden='true' />}
                      {arc.title}
                      {closed && <Lock className='size-3.5' aria-hidden='true' />}
                    </Pressable>
                  );
                })}
              </div>
            )}
          </fieldset>
        )}
        {edit.kind === 'time' && (
          <>
            <Field label={t('features.story.order')}>
              <Input
                type='number'
                step='1'
                value={order}
                onChange={(e) => setOrder(e.target.value)}
              />
            </Field>
            <Field label={t('features.story.label')}>
              <Input maxLength={100} value={label} onChange={(e) => setLabel(e.target.value)} />
            </Field>
          </>
        )}
      </form>
    </Modal>
  );
}
