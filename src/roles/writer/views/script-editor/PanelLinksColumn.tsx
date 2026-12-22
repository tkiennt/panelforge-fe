import { useState } from 'react';
import { Lock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import type { BibleCategory } from '@/services/bible.service';
import {
  beatLetter,
  type StoryboardBeat,
  type StoryboardLine,
  type StoryboardPanel,
} from '@/services/story.service';
import { getCategoryLabel } from '@/shared/features/series-bible/bibleCategory';
import {
  Alert,
  Badge,
  Button,
  Field,
  Input,
  MilestoneChip,
  Select,
  type SurfaceTone,
} from '@/shared/ui';
import {
  DRAFT_CATEGORIES,
  isValidBibleSelection,
} from '../../components/script/flow/bibleRefSelection';
import { BeatAttachForm, RetractBeat, type StoryWriteContext } from './PanelBeatControls';

const canonTone: Record<string, SurfaceTone> = {
  CanonLocked: 'success',
  ConceptSubmitted: 'info',
  ReworkRequired: 'danger',
};
const canonLabel: Record<string, string> = {
  CanonLocked: 'bible.view.cardCanonLocked',
  ConceptSubmitted: 'bible.view.cardConceptSubmitted',
  ReworkRequired: 'bible.view.cardReworkRequired',
  Draft: 'bible.view.cardDraft',
};
// Same line kinds the text editor lets carry a Bible ref (BIB-16).
const bibleLineTypes = ['action', 'caption', 'sfx'];

export type CreateEntry = (
  scriptLineId: string,
  surfaceText: string,
  category: BibleCategory,
) => Promise<boolean>;

interface Props {
  panel: StoryboardPanel | undefined;
  line: StoryboardLine | undefined;
  chapterBeats: StoryboardBeat[];
  canEdit: boolean;
  onCreateEntry: CreateEntry;
  /** Writer only: attach and retract thread beats (MIG-12). Other roles see beats read-only. */
  beatContext?: StoryWriteContext;
}

export function BeatRow({ beat, context }: { beat: StoryboardBeat; context?: StoryWriteContext }) {
  const { t } = useTranslation();
  return (
    <div className='rounded-xl border border-studio-line bg-studio-paper-warm p-3'>
      <p className='flex items-center gap-2 text-xs font-medium text-studio-ink-muted'>
        <MilestoneChip
          item={{
            letter: beatLetter[beat.beatKind],
            label: t(`features.story.beat.${beat.beatKind}`),
          }}
        />
        <span aria-hidden='true'>{t(`features.story.beat.${beat.beatKind}`)}</span>
      </p>
      <p className='mt-1.5 text-sm font-semibold text-studio-ink'>{beat.threadTitle}</p>
      {beat.quotedText && (
        <p className='mt-1 border-l-2 border-studio-line-strong pl-2 text-sm italic text-studio-ink-muted'>
          “{beat.quotedText}”
        </p>
      )}
      {context && <RetractBeat context={context} beat={beat} />}
    </div>
  );
}

export function PanelLinksColumn({
  panel,
  line,
  chapterBeats,
  canEdit,
  onCreateEntry,
  beatContext,
}: Props) {
  const { t } = useTranslation();
  const entries = panel?.bibleEntries ?? [];
  const beats = panel?.beats ?? [];
  return (
    <aside
      aria-label={t('writer.panelMode.links')}
      className='min-w-0 space-y-5 bg-studio-raised p-4 [overflow-wrap:anywhere]'
    >
      <h2 className='text-base font-bold text-studio-ink'>{t('writer.panelMode.links')}</h2>
      {!panel ? (
        <p className='text-sm text-studio-ink-subtle'>{t('writer.panelMode.pickPanel')}</p>
      ) : (
        entries.length === 0 &&
        beats.length === 0 && (
          <p className='text-sm text-studio-ink-subtle'>{t('writer.panelMode.noLinks')}</p>
        )
      )}
      {entries.length > 0 && (
        <section className='space-y-2'>
          <h3 className='text-xs font-semibold text-studio-ink-muted'>
            {t('writer.panelMode.entries')}
          </h3>
          <ul className='divide-y divide-studio-line rounded-xl border border-studio-line'>
            {entries.map((entry) => (
              <li key={entry.id} className='flex items-center gap-2 px-3 py-2 text-sm'>
                <span className='min-w-0'>
                  <span className='block font-semibold text-studio-ink'>{entry.name}</span>
                  <span className='text-xs text-studio-ink-subtle'>
                    {getCategoryLabel(entry.category, t)}
                  </span>
                </span>
                <Badge
                  className='ml-auto shrink-0'
                  icon={
                    entry.canonStatus === 'CanonLocked' ? <Lock aria-hidden='true' /> : undefined
                  }
                  tone={canonTone[entry.canonStatus] ?? 'warning'}
                  size='sm'
                >
                  {canonLabel[entry.canonStatus]
                    ? t(canonLabel[entry.canonStatus])
                    : entry.canonStatus}
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      )}
      {beats.length > 0 && (
        <section className='space-y-2'>
          <h3 className='text-xs font-semibold text-studio-ink-muted'>
            {t('writer.panelMode.beats')}
          </h3>
          <ul className='space-y-2'>
            {beats.map((beat) => (
              <li key={beat.beatId}>
                <BeatRow beat={beat} context={beatContext} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {chapterBeats.length > 0 && (
        <section className='space-y-2'>
          <h3 className='text-xs font-semibold text-studio-ink-muted'>
            {t('writer.panelMode.chapterBeats')}
          </h3>
          <ul className='space-y-2'>
            {chapterBeats.map((beat) => (
              <li key={beat.beatId}>
                <BeatRow beat={beat} context={beatContext} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {panel && (canEdit || beatContext) && (
        <section className='space-y-3 border-t border-studio-line-soft pt-4'>
          <h3 className='text-xs font-semibold text-studio-ink-muted'>
            {t('writer.panelMode.selectedLine')}
          </h3>
          {!line ? (
            <p className='text-sm text-studio-ink-subtle'>{t('writer.panelMode.pickLine')}</p>
          ) : !line.scriptLineId ? (
            <Alert tone='warning'>{t('writer.panelMode.saveLineFirst')}</Alert>
          ) : (
            <LineTools
              key={line.scriptLineId}
              line={line}
              scriptLineId={line.scriptLineId}
              canEdit={canEdit}
              onCreateEntry={onCreateEntry}
              beatContext={beatContext}
            />
          )}
        </section>
      )}
    </aside>
  );
}

function LineTools({
  line,
  scriptLineId,
  canEdit,
  onCreateEntry,
  beatContext,
}: {
  line: StoryboardLine;
  scriptLineId: string;
  canEdit: boolean;
  onCreateEntry: CreateEntry;
  beatContext?: StoryWriteContext;
}) {
  const { t } = useTranslation();
  const [excerpt, setExcerpt] = useState(line.text);
  const [category, setCategory] = useState<BibleCategory>('Character');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'created' | 'failed' | null>(null);
  const quote = excerpt.trim();
  const excerptError =
    quote && !line.text.includes(quote) ? t('writer.panelMode.excerptInvalid') : '';
  const canHoldEntry = bibleLineTypes.includes(line.type.toLowerCase());
  const nameError =
    quote && !isValidBibleSelection(quote) ? t('writer.panelMode.entryNameInvalid') : '';

  async function createEntry() {
    setBusy(true);
    setResult(null);
    const linked = await onCreateEntry(scriptLineId, quote, category);
    setBusy(false);
    setResult(linked ? 'created' : 'failed');
  }

  return (
    <div className='space-y-3'>
      <p className='rounded-lg bg-studio-paper-warm px-3 py-2 text-sm text-studio-ink'>
        {line.text}
      </p>
      <Field
        label={t('writer.panelMode.excerpt')}
        hint={t('writer.panelMode.excerptHint')}
        error={excerptError}
      >
        <Input value={excerpt} maxLength={300} onChange={(e) => setExcerpt(e.target.value)} />
      </Field>
      {beatContext && (
        <BeatAttachForm
          context={beatContext}
          scriptLineId={scriptLineId}
          quote={quote}
          quoteError={Boolean(excerptError)}
        />
      )}
      {canEdit && (
        <div className='space-y-2 border-t border-studio-line-soft pt-3'>
          <h4 className='text-xs font-semibold text-studio-ink-muted'>
            {t('writer.panelMode.newEntry')}
          </h4>
          {!canHoldEntry ? (
            <p className='text-xs text-studio-ink-subtle'>{t('writer.panelMode.entryLineType')}</p>
          ) : (
            <>
              <Field label={t('writer.panelMode.entryCategory')} error={nameError}>
                <Select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as BibleCategory)}
                >
                  {DRAFT_CATEGORIES.map((value) => (
                    <option key={value} value={value}>
                      {getCategoryLabel(value, t)}
                    </option>
                  ))}
                </Select>
              </Field>
              {result === 'created' && (
                <Alert tone='success' announce>
                  {t('writer.panelMode.entryCreated')}
                </Alert>
              )}
              {result === 'failed' && (
                <Alert tone='danger'>{t('writer.panelMode.entryFailed')}</Alert>
              )}
              <Button
                size='sm'
                variant='secondary'
                loading={busy}
                disabled={busy || !quote || Boolean(excerptError) || Boolean(nameError)}
                onClick={() => void createEntry()}
              >
                {t('writer.panelMode.createEntry')}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
