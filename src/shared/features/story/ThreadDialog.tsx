import { useId, useState, type ComponentProps } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { bibleService } from '@/services/bible.service';
import {
  storyService,
  type BeatKind,
  type PlotBeatDto,
  type PlotThreadDto,
  type StoryChapterDto,
  type ThreadKind,
} from '@/services/story.service';
import { Alert, Button, Field, Input, Modal, Select, Textarea } from '@/shared/ui';

const threadKinds: ThreadKind[] = [
  'Foreshadowing',
  'Mystery',
  'Promise',
  'Subplot',
  'Relationship',
];
// Setup only opens a thread (sent on create), so it is not offered when adding a beat.
const beatKinds: BeatKind[] = ['Hint', 'Escalate', 'RedHerring', 'Payoff'];

export type ThreadEdit =
  | { kind: 'threadCreate' }
  | {
      kind: 'threadEdit' | 'abandon' | 'threadReopen' | 'payoff' | 'entry';
      thread: PlotThreadDto;
    }
  | { kind: 'beat'; thread: PlotThreadDto; beatKind?: BeatKind }
  | { kind: 'retract'; thread: PlotThreadDto; beat: PlotBeatDto };

interface Props {
  seriesId: string;
  edit: ThreadEdit;
  chapters: StoryChapterDto[];
  busy: boolean;
  error?: string;
  onClose: () => void;
  save: (request: () => Promise<unknown>) => void;
}

/** Chapter picker; extra props (id, aria-*) reach the select so `Field` can label it. */
export function ChapterSelect({
  chapters,
  value,
  onChange,
  ...props
}: {
  chapters: StoryChapterDto[];
  value: string;
  onChange: (id: string) => void;
} & Omit<ComponentProps<typeof Select>, 'value' | 'onChange'>) {
  const { t } = useTranslation();
  return (
    <Select required {...props} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value=''>{t('features.story.threads.pickChapter')}</option>
      {chapters.map((chapter) => (
        <option key={chapter.id} value={chapter.id}>
          {t('features.story.chapter', { number: chapter.chapterNumber })}
          {chapter.title ? ` · ${chapter.title}` : ''}
        </option>
      ))}
    </Select>
  );
}

export function ThreadDialog({ seriesId, edit, chapters, busy, error, onClose, save }: Props) {
  const { t } = useTranslation();
  const formId = useId();
  const thread = 'thread' in edit ? edit.thread : undefined;
  const [title, setTitle] = useState(thread?.title ?? '');
  const [kind, setKind] = useState<ThreadKind>(thread?.kind ?? 'Foreshadowing');
  const [beatKind, setBeatKind] = useState<BeatKind>(
    (edit.kind === 'beat' && edit.beatKind) || 'Hint',
  );
  const [chapterId, setChapterId] = useState('');
  const [reason, setReason] = useState('');
  const [payoff, setPayoff] = useState(thread?.plannedPayoffChapter?.toString() ?? '');
  const [entryId, setEntryId] = useState('');
  const bible = useQuery({
    queryKey: ['series-bible', seriesId],
    queryFn: () => bibleService.getSeriesBible(seriesId),
    enabled: edit.kind === 'entry',
  });
  const linked = new Set(thread?.entries.map((entry) => entry.bibleEntryId));
  const entries = (bible.data?.entries ?? []).filter((entry) => !linked.has(entry.id));
  const needsReason = ['abandon', 'threadReopen', 'retract'].includes(edit.kind);
  const isThreadForm = edit.kind === 'threadCreate' || edit.kind === 'threadEdit';
  const invalid =
    (isThreadForm && !title.trim()) ||
    ((edit.kind === 'threadCreate' || edit.kind === 'beat') && !chapterId) ||
    (needsReason && !reason.trim()) ||
    (edit.kind === 'entry' && !entryId);
  function submit() {
    if (invalid || busy) return;
    switch (edit.kind) {
      case 'threadCreate':
        return save(() =>
          storyService.createThread(seriesId, {
            title: title.trim(),
            kind,
            setup: { chapterId },
            plannedPayoffChapter: payoff === '' ? undefined : Number(payoff),
          }),
        );
      case 'threadEdit':
        return save(() =>
          storyService.editThread(seriesId, edit.thread.id, {
            title: title.trim(),
            kind,
            rowVersion: edit.thread.rowVersion,
          }),
        );
      case 'beat':
        return save(() =>
          storyService.addBeat(seriesId, edit.thread.id, {
            beatKind,
            chapterId,
            rowVersion: edit.thread.rowVersion,
          }),
        );
      case 'retract':
        return save(() =>
          storyService.retractBeat(
            seriesId,
            edit.thread.id,
            edit.beat.id,
            reason.trim(),
            edit.thread.rowVersion,
          ),
        );
      case 'abandon':
      case 'threadReopen':
        return save(() =>
          storyService.setThreadStatus(
            seriesId,
            edit.thread.id,
            edit.kind === 'abandon' ? 'abandon' : 'reopen',
            reason.trim(),
            edit.thread.rowVersion,
          ),
        );
      case 'payoff':
        return save(() =>
          storyService.setPlannedPayoff(
            seriesId,
            edit.thread.id,
            payoff === '' ? null : Number(payoff),
            edit.thread.rowVersion,
          ),
        );
      case 'entry':
        return save(() => storyService.linkEntry(seriesId, edit.thread.id, entryId, true));
    }
  }
  const payoffField = (
    <Field label={t('features.story.threads.plannedPayoff')}>
      <Input
        type='number'
        min='0'
        step='any'
        value={payoff}
        onChange={(e) => setPayoff(e.target.value)}
      />
    </Field>
  );
  return (
    <Modal
      isOpen
      onClose={onClose}
      dismissible={!busy}
      closeLabel={t('common.actions.close')}
      title={t(`features.story.threads.${edit.kind}`)}
      description={thread?.title}
      footer={
        <>
          <Button variant='secondary' disabled={busy} onClick={onClose}>
            {t('common.actions.cancel')}
          </Button>
          <Button type='submit' variant='primary' form={formId} disabled={busy || invalid}>
            {t('common.actions.save')}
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
        {isThreadForm && (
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
        )}
        {edit.kind === 'beat' && (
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
        {(edit.kind === 'threadCreate' || edit.kind === 'beat') && (
          <Field
            label={
              edit.kind === 'threadCreate'
                ? t('features.story.threads.setupChapter')
                : t('features.story.threads.beatChapter')
            }
            required
          >
            <ChapterSelect chapters={chapters} value={chapterId} onChange={setChapterId} />
          </Field>
        )}
        {(edit.kind === 'threadCreate' || edit.kind === 'payoff') && payoffField}
        {needsReason && (
          <Field label={t('features.story.threads.reason')} required>
            <Textarea
              required
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        )}
        {edit.kind === 'entry' && (
          <Field label={t('features.story.threads.entry')} required>
            <Select required value={entryId} onChange={(e) => setEntryId(e.target.value)}>
              <option value=''>
                {bible.isPending ? t('common.loading') : t('features.story.threads.pickEntry')}
              </option>
              {entries.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </form>
    </Modal>
  );
}
