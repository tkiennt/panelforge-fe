import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { History } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { bibleService, type BibleEntryDto } from '@/services/bible.service';
import {
  storyService,
  type StoryFactDto,
  type StoryFactPredicate,
  type StoryFactStatus,
} from '@/services/story.service';
import {
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  Field,
  Input,
  Modal,
  SectionHeader,
  Select,
} from '@/shared/ui';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { useConfirm } from '@/shared/context/ConfirmContext';
import { StoryActivity } from './StoryActivity';

const prefix = 'features.story.facts.';
const categories: Record<StoryFactPredicate, (string | number)[]> = {
  At: ['Location', 2],
  Status: [],
  Knows: ['Secret', 'PlotFact', 6],
  Has: ['Prop', 3],
  RelatesTo: ['Character', 0, 1],
};
const statuses: StoryFactStatus[] = ['Alive', 'Dead', 'Injured', 'Missing', 'Available'];
type Entry = Pick<BibleEntryDto, 'category' | 'id' | 'name'>;
const character = (entry: Entry) => categories.RelatesTo.includes(entry.category);

function FactCell({
  facts,
  names,
  open,
}: {
  facts: StoryFactDto[];
  names: Map<string, string>;
  open: (fact: StoryFactDto) => void;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  return (
    <td className='min-w-36 border border-studio-line p-2 align-top'>
      <div className='flex flex-wrap gap-1'>
        {(expanded ? facts : facts.slice(0, 2)).map((fact) => {
          const status = fact.predicate === 'Status';
          const tone = !status
            ? 'muted'
            : fact.value === 'Dead'
              ? 'bad'
              : ['Injured', 'Missing'].includes(fact.value ?? '')
                ? 'warn'
                : 'ok';
          const name = names.get(fact.objectEntryId ?? '') ?? t(prefix + 'unknown');
          return (
            <Button
              key={fact.id}
              size='sm'
              variant='ghost'
              className={'text-xs ' + toneTokens[tone].chip}
              onClick={() => open(fact)}
            >
              {status
                ? t(prefix + fact.value)
                : [t(prefix + fact.predicate), name, fact.predicate !== 'At' && fact.value]
                    .filter(Boolean)
                    .join(' · ')}
              {fact.source === 'Migrated' && <Badge>{t(prefix + 'migrated')}</Badge>}
            </Button>
          );
        })}
        {!expanded && facts.length > 2 && (
          <Button variant='ghost' size='sm' onClick={() => setExpanded(true)}>
            +{facts.length - 2}
          </Button>
        )}
      </div>
    </td>
  );
}

export function StoryFacts({
  seriesId,
  workspaceId,
  role,
  writer,
  chapters,
}: {
  seriesId: string;
  workspaceId?: string;
  role?: string | null;
  writer: boolean;
  chapters: { chapterNumber: number }[];
}) {
  const { t } = useTranslation();
  const facts = useQuery({
    queryKey: ['story-facts', seriesId],
    queryFn: () => storyService.listFacts(seriesId),
  });
  const bible = useQuery({
    queryKey: ['series-bible', seriesId],
    queryFn: () => bibleService.getSeriesBible(seriesId),
  });
  const [selection, select] = useState<StoryFactDto | 'new' | null>(null);
  const mutation = useMutation({
    mutationFn: (request: () => Promise<unknown>) => request(),
    retry: false,
    onSuccess: async () => {
      select(null);
      await facts.refetch();
    },
    onError: async (error) => {
      if (isAxiosError(error) && error.response?.status === 409) {
        select(null);
        await facts.refetch();
      }
    },
  });
  const error =
    mutation.isError &&
    ((isAxiosError(mutation.error) && mutation.error.response?.data?.error) ||
      t('features.story.failed'));
  const entries = bible.data?.entries ?? [];
  const names = new Map(entries.map((e) => [e.id, e.name]));
  const byCharacter = new Map<string, StoryFactDto[]>();
  for (const fact of facts.data ?? []) {
    const row = byCharacter.get(fact.subjectEntryId);
    if (row) row.push(fact);
    else byCharacter.set(fact.subjectEntryId, [fact]);
  }
  function open(next: StoryFactDto | 'new') {
    mutation.reset();
    select(next);
  }
  return (
    <Card padding='md' className='min-w-0 space-y-3'>
      <SectionHeader
        level='h3'
        title={t(prefix + 'title')}
        actions={
          writer && (
            <Button
              disabled={!entries.some(character) || mutation.isPending}
              onClick={() => open('new')}
            >
              {t(prefix + 'add')}
            </Button>
          )
        }
      />
      {error && !selection && <Alert tone='danger'>{error}</Alert>}
      {facts.isError || bible.isError ? (
        <Alert tone='danger'>{t('features.story.loadFailed')}</Alert>
      ) : facts.isPending || bible.isPending ? (
        <Alert announce>{t('common.loading')}</Alert>
      ) : (
        <DataTable density='compact'>
          <thead>
            <tr>
              <th className='sticky left-0 z-10 bg-studio-surface-1 p-2'>
                {t(prefix + 'subject')}
              </th>
              {chapters.map((c) => (
                <th scope='col' key={c.chapterNumber} className='p-2'>
                  {t('features.story.chapter', { number: c.chapterNumber })}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {entries.filter(character).map((entry) => (
              <tr key={entry.id}>
                <th scope='row' className='sticky left-0 z-10 min-w-32 bg-studio-surface-1 p-2'>
                  {entry.name}
                </th>
                {chapters.map(({ chapterNumber: n }) => (
                  <FactCell
                    key={n}
                    open={open}
                    names={names}
                    facts={(byCharacter.get(entry.id) ?? []).filter(
                      (f) => f.fromChapter <= n && (f.toChapter === null || n < f.toChapter),
                    )}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </DataTable>
      )}
      {selection && (
        <FactDialog
          fact={selection === 'new' ? null : selection}
          seriesId={seriesId}
          workspaceId={workspaceId}
          role={role}
          entries={entries}
          writer={writer}
          close={() => select(null)}
          onReverted={() => facts.refetch()}
          busy={mutation.isPending}
          error={error}
          save={mutation.mutate}
        />
      )}
    </Card>
  );
}

function FactDialog({
  fact,
  seriesId,
  workspaceId,
  role,
  entries,
  writer,
  close,
  onReverted,
  busy,
  error,
  save,
}: {
  fact: StoryFactDto | null;
  seriesId: string;
  workspaceId?: string;
  role?: string | null;
  entries: Entry[];
  writer: boolean;
  close: () => void;
  onReverted?: () => void | Promise<unknown>;
  busy: boolean;
  error?: string;
  save: (request: () => Promise<unknown>) => void;
}) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const [activityOpen, setActivityOpen] = useState(false);
  const [subject, setSubject] = useState(fact?.subjectEntryId ?? '');
  const [predicate, setPredicate] = useState<StoryFactPredicate>(fact?.predicate ?? 'Status');
  const [object, setObject] = useState(fact?.objectEntryId ?? '');
  const [value, setValue] = useState(fact?.value ?? (predicate === 'Status' ? 'Alive' : ''));
  const [from, setFrom] = useState(String(fact?.fromChapter ?? ''));
  const [to, setTo] = useState(String(fact?.toChapter ?? ''));
  const options = (list: Entry[]) =>
    list.map((e) => (
      <option key={e.id} value={e.id}>
        {e.name}
      </option>
    ));
  const body = {
    subjectEntryId: subject,
    predicate,
    objectEntryId: object || null,
    value: value.trim() || null,
    fromChapter: Number(from),
    toChapter: to === '' ? null : Number(to),
  };
  return (
    <>
      <Modal
        isOpen
        dismissible={!busy}
        onClose={close}
        title={t(prefix + (fact ? 'detail' : 'add'))}
        closeLabel={t('common.actions.close')}
        headerActions={
          fact ? (
            <Button
              size='icon'
              variant='ghost'
              aria-label={t('features.story.activity.openFor', {
                title: t(prefix + 'detail'),
              })}
              onClick={() => setActivityOpen(true)}
            >
              <History size={16} />
            </Button>
          ) : undefined
        }
      >
        {error && <Alert tone='danger'>{error}</Alert>}
        {fact?.source === 'Migrated' && <Badge>{t(prefix + 'migrated')}</Badge>}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (writer && !busy)
              save(() =>
                fact
                  ? storyService.updateFact(seriesId, fact.id, {
                      ...body,
                      rowVersion: fact.rowVersion,
                    })
                  : storyService.createFact(seriesId, body),
              );
          }}
        >
          <fieldset disabled={!writer || busy} className='space-y-3'>
            <Field label={t(prefix + 'subject')}>
              <Select required value={subject} onChange={(e) => setSubject(e.target.value)}>
                <option value=''>—</option>
                {options(entries.filter(character))}
              </Select>
            </Field>
            <Field label={t(prefix + 'predicate')}>
              <Select
                value={predicate}
                onChange={(e) => {
                  const next = e.target.value as StoryFactPredicate;
                  setPredicate(next);
                  setObject('');
                  setValue(next === 'Status' ? 'Alive' : '');
                }}
              >
                {Object.keys(categories).map((p) => (
                  <option key={p} value={p}>
                    {t(prefix + p)}
                  </option>
                ))}
              </Select>
            </Field>
            {predicate !== 'Status' && (
              <Field label={t(prefix + 'object')}>
                <Select required value={object} onChange={(e) => setObject(e.target.value)}>
                  <option value=''>—</option>
                  {options(entries.filter((e) => categories[predicate].includes(e.category)))}
                </Select>
              </Field>
            )}
            <Field label={t(prefix + 'value')}>
              {predicate === 'Status' ? (
                <Select value={value} onChange={(e) => setValue(e.target.value)}>
                  {statuses.map((s) => (
                    <option key={s} value={s}>
                      {t(prefix + s)}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input maxLength={200} value={value} onChange={(e) => setValue(e.target.value)} />
              )}
            </Field>
            <Field label={t(prefix + 'from')}>
              <Input
                required
                type='number'
                step='0.1'
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </Field>
            <Field label={t(prefix + 'to')}>
              <Input
                type='number'
                min={from === '' ? undefined : (Number(from) + 0.1).toFixed(1)}
                step='0.1'
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </Field>
            {writer && (
              <div className='flex flex-wrap gap-2'>
                <Button variant='primary' type='submit'>{t('common.actions.save')}</Button>
                {fact && (
                  <>
                    <Button
                      type='button'
                      disabled={
                        !to || Number(to) <= fact.fromChapter || !Number.isInteger(Number(to) * 10)
                      }
                      onClick={() =>
                        save(() =>
                          storyService.endFact(seriesId, fact.id, Number(to), fact.rowVersion),
                        )
                      }
                    >
                      {t(prefix + 'end')}
                    </Button>
                    <Button
                      type='button'
                      variant='danger'
                      onClick={async () => {
                        if (
                          await confirm({
                            title: t(prefix + 'confirmTitle'),
                            description: t(prefix + 'confirm'),
                            confirmLabel: t('common.actions.delete'),
                            variant: 'danger',
                          })
                        )
                          save(() => storyService.deleteFact(seriesId, fact.id, fact.rowVersion));
                      }}
                    >
                      {t('common.actions.delete')}
                    </Button>
                  </>
                )}
              </div>
            )}
          </fieldset>
        </form>
      </Modal>
      {fact && activityOpen && (
        <StoryActivity
          seriesId={seriesId}
          workspaceId={workspaceId}
          role={role}
          target={{
            targetType: 'Fact',
            targetId: fact.id,
            title: t(prefix + 'detail'),
            rowVersion: fact.rowVersion,
          }}
          onClose={() => setActivityOpen(false)}
          onReverted={onReverted}
        />
      )}
    </>
  );
}
