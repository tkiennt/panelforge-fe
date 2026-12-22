import { useId, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import type {
  ArcThreadResolution,
  DueThread,
  PlotThreadDto,
  StoryArcDto,
  StoryChapterDto,
} from '@/services/story.service';
import { Alert, Button, Field, Input, Modal, Textarea } from '@/shared/ui';
import { ChapterSelect } from './ThreadDialog';
import { sortBeats } from './threadModel';

type Action = ArcThreadResolution['action'];
interface Choice {
  action: Action;
  value: string;
}
const actions: Action[] = ['attachPayoff', 'movePayoff', 'abandon'];

/** L13: the Writer settles every due thread before the arc can close. */
export function DueThreadsDialog({
  arc,
  due,
  threads,
  chapters,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  arc: StoryArcDto;
  due: DueThread[];
  threads: PlotThreadDto[];
  chapters: StoryChapterDto[];
  busy: boolean;
  error?: string;
  onClose: () => void;
  onSubmit: (resolutions: ArcThreadResolution[]) => void;
}) {
  const { t } = useTranslation();
  const formId = useId();
  // Lỗi 409 đầu tiên chỉ là lý do hộp thoại này mở ra; phần mô tả đã nói thay.
  const [submitted, setSubmitted] = useState(false);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const set = (id: string, choice: Choice) => setChoices({ ...choices, [id]: choice });
  const inArc = new Set(
    chapters.filter((c) => arc.chapterIds.includes(c.id)).map((c) => c.chapterNumber),
  );
  const insideArc = (choice: Choice) =>
    choice.action === 'movePayoff' && choice.value !== '' && inArc.has(Number(choice.value));
  const done = due.filter(({ threadId }) => {
    const choice = choices[threadId];
    return choice?.value.trim() && !insideArc(choice);
  }).length;
  const invalid = done < due.length;
  function resolution(threadId: string): ArcThreadResolution {
    const { action, value } = choices[threadId];
    if (action === 'attachPayoff') return { threadId, action, payoff: { chapterId: value } };
    if (action === 'movePayoff')
      return { threadId, action, newPlannedPayoffChapter: Number(value) };
    return { threadId, action, reason: value.trim() };
  }
  const lastBeat = (threadId: string) => {
    const thread = threads.find(({ id }) => id === threadId);
    return (
      thread &&
      sortBeats(thread)
        .filter((beat) => !beat.isRetracted)
        .at(-1)
    );
  };
  return (
    <Modal
      isOpen
      onClose={onClose}
      dismissible={!busy}
      closeLabel={t('common.actions.close')}
      title={t('features.story.due.title', { title: arc.title })}
      description={t('features.story.due.hint', { count: due.length })}
      footer={
        <div className='flex w-full flex-wrap items-center justify-between gap-2'>
          <span className='font-mono text-xs text-studio-ink-muted' aria-live='polite'>
            {t('features.story.due.progress', { done, total: due.length })}
          </span>
          <div className='flex gap-2'>
            <Button variant='secondary' disabled={busy} onClick={onClose}>
              {t('common.actions.cancel')}
            </Button>
            <Button
              type='submit'
              variant='primary'
              form={formId}
              loading={busy}
              disabled={busy || invalid}
            >
              {t('features.story.close')}
            </Button>
          </div>
        </div>
      }
    >
      <form
        id={formId}
        className='space-y-4'
        onSubmit={(event) => {
          event.preventDefault();
          if (invalid || busy) return;
          setSubmitted(true);
          onSubmit(due.map((thread) => resolution(thread.threadId)));
        }}
      >
        {submitted && error && <Alert tone='danger'>{error}</Alert>}
        {due.map((thread, index) => {
          const choice = choices[thread.threadId];
          const beat = lastBeat(thread.threadId);
          const field =
            choice?.action === 'attachPayoff' ? (
              <Field label={t('features.story.due.payoffChapter')} required>
                <ChapterSelect
                  chapters={chapters}
                  value={choice.value}
                  onChange={(value) => set(thread.threadId, { ...choice, value })}
                />
              </Field>
            ) : choice?.action === 'movePayoff' ? (
              <Field
                label={t('features.story.due.newChapter')}
                required
                hint={t('features.story.due.outsideArc')}
                error={insideArc(choice) ? t('features.story.due.insideArc') : undefined}
              >
                <Input
                  required
                  type='number'
                  min='0'
                  step='any'
                  className='max-w-28 font-mono'
                  value={choice.value}
                  onChange={(e) => set(thread.threadId, { ...choice, value: e.target.value })}
                />
              </Field>
            ) : choice ? (
              <Field
                label={t('features.story.due.abandonReason')}
                required
                counter={{ value: choice.value.length, max: 500 }}
              >
                <Textarea
                  required
                  rows={2}
                  maxLength={500}
                  value={choice.value}
                  onChange={(e) => set(thread.threadId, { ...choice, value: e.target.value })}
                />
              </Field>
            ) : null;
          return (
            <fieldset
              key={thread.threadId}
              className='min-w-0 rounded-xl border border-studio-line bg-studio-paper-warm p-4'
            >
              <legend className='sr-only'>{thread.title}</legend>
              <p className='text-sm font-semibold text-studio-ink' aria-hidden='true'>
                {index + 1}. {thread.title}
              </p>
              <p className='mt-0.5 text-xs text-studio-ink-muted'>
                {t(`features.story.threadKind.${thread.kind}`)} ·{' '}
                {t('features.story.threads.plannedPayoffAt', {
                  number: thread.plannedPayoffChapter,
                })}
                {beat &&
                  ` · ${t('features.story.due.lastBeat', {
                    beat: t(`features.story.beat.${beat.beatKind}`),
                    number: beat.chapterNumber,
                  })}`}
              </p>
              <div className='mt-2 space-y-1'>
                {actions.map((action) => (
                  <div key={action}>
                    <label className='flex cursor-pointer items-center gap-2 py-1 text-sm text-studio-ink'>
                      <input
                        type='radio'
                        name={`${formId}-${thread.threadId}`}
                        checked={choice?.action === action}
                        onChange={() => set(thread.threadId, { action, value: '' })}
                        className='focus-ring size-4 accent-studio-accent'
                      />
                      {t(`features.story.due.${action}`)}
                    </label>
                    {choice?.action === action && <div className='pb-2 pl-6'>{field}</div>}
                  </div>
                ))}
              </div>
            </fieldset>
          );
        })}
      </form>
    </Modal>
  );
}
