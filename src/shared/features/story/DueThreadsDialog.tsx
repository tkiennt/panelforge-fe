import { useId, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import type {
  ArcThreadResolution,
  DueThread,
  StoryArcDto,
  StoryChapterDto,
} from '@/services/story.service';
import { Alert, Button, Field, Input, Modal, Select, Textarea } from '@/shared/ui';
import { ChapterSelect } from './ThreadDialog';

type Action = ArcThreadResolution['action'];
interface Choice {
  action: Action;
  value: string;
}

/** L13: the Writer settles every due thread before the arc can close. */
export function DueThreadsDialog({
  arc,
  due,
  chapters,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  arc: StoryArcDto;
  due: DueThread[];
  chapters: StoryChapterDto[];
  busy: boolean;
  error?: string;
  onClose: () => void;
  onSubmit: (resolutions: ArcThreadResolution[]) => void;
}) {
  const { t } = useTranslation();
  const formId = useId();
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const choiceOf = (id: string) => choices[id] ?? { action: 'attachPayoff', value: '' };
  const set = (id: string, choice: Choice) => setChoices({ ...choices, [id]: choice });
  const invalid = due.some((thread) => !choiceOf(thread.threadId).value.trim());
  function resolution(threadId: string): ArcThreadResolution {
    const { action, value } = choiceOf(threadId);
    if (action === 'attachPayoff') return { threadId, action, payoff: { chapterId: value } };
    if (action === 'movePayoff')
      return { threadId, action, newPlannedPayoffChapter: Number(value) };
    return { threadId, action, reason: value.trim() };
  }
  return (
    <Modal
      isOpen
      onClose={onClose}
      dismissible={!busy}
      closeLabel={t('common.actions.close')}
      title={t('features.story.due.title')}
      description={arc.title}
      footer={
        <>
          <Button variant='secondary' disabled={busy} onClick={onClose}>
            {t('common.actions.cancel')}
          </Button>
          <Button type='submit' form={formId} disabled={busy || invalid}>
            {t('features.story.close')}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className='space-y-4'
        onSubmit={(event) => {
          event.preventDefault();
          if (!invalid && !busy) onSubmit(due.map((thread) => resolution(thread.threadId)));
        }}
      >
        {error && <Alert tone='danger'>{error}</Alert>}
        <p className='text-sm text-studio-ink-muted'>{t('features.story.due.hint')}</p>
        {due.map((thread) => {
          const choice = choiceOf(thread.threadId);
          return (
            <fieldset
              key={thread.threadId}
              className='min-w-0 space-y-2 border-t border-studio-line pt-3'
            >
              <legend className='font-semibold'>
                {thread.title} · {t(`features.story.threadKind.${thread.kind}`)}
              </legend>
              <p className='text-sm text-studio-ink-muted'>
                {t('features.story.threads.plannedPayoffAt', {
                  number: thread.plannedPayoffChapter,
                })}
              </p>
              <Field label={t('features.story.due.action')}>
                <Select
                  value={choice.action}
                  onChange={(e) =>
                    set(thread.threadId, { action: e.target.value as Action, value: '' })
                  }
                >
                  {(['attachPayoff', 'movePayoff', 'abandon'] as const).map((action) => (
                    <option key={action} value={action}>
                      {t(`features.story.due.${action}`)}
                    </option>
                  ))}
                </Select>
              </Field>
              {choice.action === 'attachPayoff' && (
                <Field label={t('features.story.due.payoffChapter')} required>
                  <ChapterSelect
                    chapters={chapters}
                    value={choice.value}
                    onChange={(value) => set(thread.threadId, { ...choice, value })}
                  />
                </Field>
              )}
              {choice.action === 'movePayoff' && (
                <Field label={t('features.story.due.newChapter')} required>
                  <Input
                    required
                    type='number'
                    min='0'
                    step='any'
                    value={choice.value}
                    onChange={(e) => set(thread.threadId, { ...choice, value: e.target.value })}
                  />
                </Field>
              )}
              {choice.action === 'abandon' && (
                <Field label={t('features.story.threads.reason')} required>
                  <Textarea
                    required
                    maxLength={500}
                    value={choice.value}
                    onChange={(e) => set(thread.threadId, { ...choice, value: e.target.value })}
                  />
                </Field>
              )}
            </fieldset>
          );
        })}
      </form>
    </Modal>
  );
}
