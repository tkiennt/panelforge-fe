import { useState } from 'react';
import { isStaleDataError } from '@/lib/api-error';
import { isAxiosError } from 'axios';
import { useTranslation } from '@/lib/i18n';
import {
  storyService,
  type BeatKind,
  type PlotThreadDto,
  type StoryWarning,
  type StoryboardBeat,
  type ThreadKind,
} from '@/services/story.service';
import { Alert, Button, Field, Input, Select, Textarea } from '@/shared/ui';

const threadKinds: ThreadKind[] = [
  'Foreshadowing',
  'Mystery',
  'Promise',
  'Subplot',
  'Relationship',
];
// Setup only opens a thread (backend rejects it on an existing thread), so S comes with "new thread".
const beatKinds: BeatKind[] = ['Hint', 'Escalate', 'Payoff', 'RedHerring'];
const warningCodes = ['L1', 'L9', 'L10'];

export interface StoryWriteContext {
  seriesId: string;
  chapterId: string;
  threads: PlotThreadDto[];
  /** Refetch storyboard and threads (after a change or a 409). */
  onChanged: () => void;
}

/** Runs one story write; keeps the form state, shows B1–B4 and other errors inline, never retries a 409. */
function useStoryWrite(onChanged: () => void) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; conflict: boolean } | null>(null);
  const [warnings, setWarnings] = useState<StoryWarning[]>([]);
  async function run(request: () => Promise<{ warnings: StoryWarning[] }>) {
    setBusy(true);
    setError(null);
    setWarnings([]);
    try {
      const result = await request();
      setWarnings(result.warnings ?? []);
      onChanged();
      return true;
    } catch (err) {
      const response = isAxiosError<{ error?: string }>(err) ? err.response : undefined;
      const conflict = response?.status === 409;
      setError({
        message: response?.data?.error || t('features.story.failed'),
        conflict: isStaleDataError(err),
      });
      if (conflict) onChanged();
      return false;
    } finally {
      setBusy(false);
    }
  }
  const feedback = (
    <>
      {error && (
        <Alert tone='danger'>
          <p>{error.message}</p>
          {error.conflict && <p>{t('features.story.conflict')}</p>}
        </Alert>
      )}
      {warnings.length > 0 && (
        <Alert tone='info'>
          <ul>
            {warnings.map((warning) => (
              <li key={warning.code + warning.message}>
                {warningCodes.includes(warning.code)
                  ? t(`features.story.warning.${warning.code}`)
                  : warning.message}
              </li>
            ))}
          </ul>
        </Alert>
      )}
    </>
  );
  return { busy, run, feedback };
}

export function BeatAttachForm({
  context,
  scriptLineId,
  quote,
  quoteError,
}: {
  context: StoryWriteContext;
  scriptLineId: string;
  quote: string;
  quoteError: boolean;
}) {
  const { t } = useTranslation();
  const { seriesId, chapterId, threads, onChanged } = context;
  const [threadId, setThreadId] = useState('');
  const [beatKind, setBeatKind] = useState<BeatKind>('Hint');
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<ThreadKind>('Foreshadowing');
  const { busy, run, feedback } = useStoryWrite(onChanged);
  const isNew = threadId === 'new';
  const thread = threads.find((item) => item.id === threadId);
  const invalid = !quote || quoteError || (isNew ? !title.trim() : !thread);

  function submit() {
    if (invalid || busy) return;
    const anchor = { chapterId, scriptLineId, quotedText: quote };
    void run(() =>
      isNew
        ? storyService.createThread(seriesId, { title: title.trim(), kind, setup: anchor })
        : storyService.addBeat(seriesId, thread!.id, {
            ...anchor,
            beatKind,
            rowVersion: thread!.rowVersion,
          }),
    );
  }

  return (
    <form
      className='space-y-2'
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <h4 className='text-xs font-semibold text-studio-ink-muted'>
        {t('writer.panelMode.attachBeat')}
      </h4>
      <Field label={t('writer.panelMode.thread')}>
        <Select value={threadId} onChange={(e) => setThreadId(e.target.value)}>
          <option value=''>{t('writer.panelMode.pickThread')}</option>
          {threads
            .filter((item) => item.status === 'Open')
            .map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          <option value='new'>{t('writer.panelMode.newThread')}</option>
        </Select>
      </Field>
      {isNew ? (
        <>
          <Field label={t('features.story.threads.title')} required>
            <Input
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Field label={t('features.story.threads.kind')}>
            <Select value={kind} onChange={(e) => setKind(e.target.value as ThreadKind)}>
              {threadKinds.map((value) => (
                <option key={value} value={value}>
                  {t(`features.story.threadKind.${value}`)}
                </option>
              ))}
            </Select>
          </Field>
        </>
      ) : (
        <Field label={t('features.story.threads.beatKind')}>
          <Select value={beatKind} onChange={(e) => setBeatKind(e.target.value as BeatKind)}>
            {beatKinds.map((value) => (
              <option key={value} value={value}>
                {t(`features.story.beat.${value}`)}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {feedback}
      <Button type='submit' size='sm' variant='secondary' loading={busy} disabled={busy || invalid}>
        {isNew ? t('writer.panelMode.createThread') : t('writer.panelMode.attach')}
      </Button>
    </form>
  );
}

export function RetractBeat({
  context,
  beat,
}: {
  context: StoryWriteContext;
  beat: StoryboardBeat;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const { busy, run, feedback } = useStoryWrite(context.onChanged);
  const thread = context.threads.find((item) => item.id === beat.threadId);
  if (!open) {
    return (
      <Button size='sm' variant='ghost' onClick={() => setOpen(true)}>
        {t('features.story.threads.retract')}
      </Button>
    );
  }
  return (
    <form
      className='mt-2 space-y-2'
      onSubmit={(event) => {
        event.preventDefault();
        if (!thread || !reason.trim() || busy) return;
        void run(() =>
          storyService.retractBeat(
            context.seriesId,
            thread.id,
            beat.beatId,
            reason.trim(),
            thread.rowVersion,
          ),
        );
      }}
    >
      <Field label={t('features.story.threads.reason')} required>
        <Textarea
          required
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
      {feedback}
      <div className='flex flex-wrap gap-2'>
        <Button
          type='submit'
          size='sm'
          variant='danger'
          loading={busy}
          disabled={busy || !thread || !reason.trim()}
        >
          {t('features.story.threads.retract')}
        </Button>
        <Button size='sm' variant='ghost' disabled={busy} onClick={() => setOpen(false)}>
          {t('common.actions.cancel')}
        </Button>
      </div>
    </form>
  );
}
