import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Compass, X } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { Badge } from '@/shared/ui';
import { storyService, type StoryFactDto } from '@/services/story.service';
import type { ChapterCastItemDto } from '@/services/chapterCast.service';
import { SCRIPT_TOOL_TILE, SCRIPT_TOOL_TONE } from '../../components/script/scriptToolTone';

const facts = 'features.story.facts.';
const characterCategories: (string | number)[] = ['Character', 0, 1];

interface Props {
  workspaceId?: string;
  seriesId: string;
  chapterId: string;
  chapterNumber: number;
  seriesStoryArc?: string | null;
  chapterOutline?: string | null;
  cast: ChapterCastItemDto[];
  entryNames: Map<string, string>;
  onClose: () => void;
}

/** Cột bối cảnh khi viết (plan 32 §5): tiền đề, arc, dàn ý, tóm tắt chương trước, tuyến mở, trạng thái nhân vật. Chỉ đọc; sửa tiền đề và dàn ý ở dải phía trên. */
export function ScriptContextPanel({
  workspaceId,
  seriesId,
  chapterId,
  chapterNumber,
  seriesStoryArc,
  chapterOutline,
  cast,
  entryNames,
  onClose,
}: Props) {
  const { t } = useTranslation();
  const outline = useQuery({
    queryKey: ['story-outline', seriesId],
    queryFn: () => storyService.outline(seriesId),
    retry: false,
  });
  const threads = useQuery({
    queryKey: ['story-threads', seriesId],
    queryFn: () => storyService.threads(seriesId),
    retry: false,
  });
  const chapterFacts = useQuery({
    queryKey: ['story-facts', seriesId, chapterNumber],
    queryFn: () => storyService.listFacts(seriesId, { atChapter: chapterNumber }),
    retry: false,
  });

  const chapters = outline.data?.chapters ?? [];
  const numberOf = new Map(chapters.map((c) => [c.id, c.chapterNumber]));
  const arcIds = chapters.find((c) => c.id === chapterId)?.arcIds ?? [];
  const arcs = (outline.data?.arcs ?? []).filter((a) => arcIds.includes(a.id));
  const previous = chapters
    .filter((c) => c.chapterNumber < chapterNumber)
    .sort((a, b) => b.chapterNumber - a.chapterNumber)[0];
  const openThreads = (threads.data ?? []).filter(
    (th) =>
      th.status === 'Open' && (numberOf.get(th.openedInChapterId) ?? Infinity) <= chapterNumber,
  );
  const people = cast.filter((c) => characterCategories.includes(c.category));
  const factsBySubject = new Map<string, StoryFactDto[]>();
  for (const f of chapterFacts.data ?? [])
    factsBySubject.set(f.subjectEntryId, [...(factsBySubject.get(f.subjectEntryId) ?? []), f]);
  const factLabel = (f: StoryFactDto) =>
    f.predicate === 'Status'
      ? t(facts + f.value)
      : [
          t(facts + f.predicate),
          entryNames.get(f.objectEntryId ?? '') ?? t(facts + 'unknown'),
          f.predicate !== 'At' && f.value,
        ]
          .filter(Boolean)
          .join(' · ');

  const muted = 'text-sm italic text-studio-ink-subtle';
  const section = (title: string, body: React.ReactNode, testId: string) => (
    <section
      className='space-y-1.5 border-b border-studio-line-soft px-4 py-3'
      data-testid={testId}
    >
      <h3 className='text-xs font-semibold text-studio-ink-muted'>{title}</h3>
      {body}
    </section>
  );
  const text = (value: string | null | undefined, empty: string) =>
    value?.trim() ? (
      <p className='whitespace-pre-line text-sm text-studio-ink'>{value.trim()}</p>
    ) : (
      <p className={muted}>{empty}</p>
    );

  return (
    <aside
      id='script-right-drawer'
      aria-label={t('writer.scriptEditor.context.title')}
      data-testid='script-context-panel'
      className='z-20 flex h-full w-80 shrink-0 flex-col overflow-y-auto border-l border-studio-line-soft/80 bg-studio-raised'
    >
      <div className='flex shrink-0 items-center justify-between border-b border-studio-line-soft px-4 py-3'>
        <span className='flex items-center gap-2 text-sm font-bold text-studio-ink'>
          <span className={`${SCRIPT_TOOL_TILE} ${SCRIPT_TOOL_TONE.context.tile}`}>
            <Compass aria-hidden='true' />
          </span>
          {t('writer.scriptEditor.context.title')}
        </span>
        <button
          type='button'
          onClick={onClose}
          aria-label={t('writer.scriptEditor.close')}
          className='cursor-pointer rounded-lg p-1.5 text-studio-ink-muted hover:bg-studio-hover'
        >
          <X className='h-4 w-4' />
        </button>
      </div>
      {section(
        t('writer.scriptEditor.story.seriesPremise'),
        text(seriesStoryArc, t('writer.scriptEditor.story.emptyPremise')),
        'context-premise',
      )}
      {section(
        t('writer.scriptEditor.story.arc'),
        arcs.length ? (
          <ul className='space-y-1 text-sm'>
            {arcs.map((a) => (
              <li key={a.id}>
                <span className='font-medium'>{a.title}</span>
                {a.goal && <p className='text-studio-ink-muted'>{a.goal}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className={muted}>{t('writer.scriptEditor.context.noArc')}</p>
        ),
        'context-arc',
      )}
      {section(
        t('writer.scriptEditor.story.chapterOutline'),
        text(chapterOutline, t('writer.scriptEditor.story.emptyOutline')),
        'context-outline',
      )}
      {section(
        t('writer.scriptEditor.context.prevSummary'),
        !previous ? (
          <p className={muted}>{t('writer.scriptEditor.context.firstChapter')}</p>
        ) : (
          <>
            <p className='text-xs text-studio-ink-subtle'>
              {t('features.story.chapter', { number: previous.chapterNumber })}
              {previous.title && ` · ${previous.title}`}
            </p>
            {text(previous.summary?.text, t('writer.scriptEditor.context.noPrevSummary'))}
            {previous.summary?.isStale && (
              <Badge tone='warning' size='sm'>
                {t('features.story.summary.stale')}
              </Badge>
            )}
          </>
        ),
        'context-prev-summary',
      )}
      {section(
        t('writer.scriptEditor.context.openThreads'),
        openThreads.length ? (
          <ul className='space-y-1 text-sm'>
            {openThreads.map((th) => (
              <li key={th.id} className='flex flex-wrap items-baseline gap-x-2'>
                <span className='font-medium'>{th.title}</span>
                {th.plannedPayoffChapter != null && (
                  <span
                    className={
                      th.plannedPayoffChapter <= chapterNumber
                        ? 'text-xs text-amber-800'
                        : 'text-xs text-studio-ink-subtle'
                    }
                  >
                    {t('writer.scriptEditor.context.payoffAt', {
                      number: th.plannedPayoffChapter,
                    })}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className={muted}>{t('writer.scriptEditor.context.noThreads')}</p>
        ),
        'context-threads',
      )}
      {section(
        t('writer.scriptEditor.context.cast'),
        people.length ? (
          <ul className='space-y-2 text-sm'>
            {people.map((p) => {
              const list = factsBySubject.get(p.bibleEntryId) ?? [];
              return (
                <li key={p.bibleEntryId}>
                  <span className='font-medium'>{p.name}</span>
                  {list.length ? (
                    <div className='mt-1 flex flex-wrap gap-1'>
                      {list.map((f) => (
                        <Badge
                          key={f.id}
                          size='sm'
                          tone={f.value === 'Dead' ? 'danger' : 'neutral'}
                        >
                          {factLabel(f)}
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className='text-xs text-studio-ink-subtle'>
                      {t('writer.scriptEditor.context.noFacts')}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={muted}>{t('writer.scriptEditor.context.noCast')}</p>
        ),
        'context-cast',
      )}
      {workspaceId && (
        <Link
          to={`/workspaces/${workspaceId}/series/${seriesId}/story`}
          className='px-4 py-3 text-sm font-medium text-studio-accent-text underline-offset-2 hover:underline'
        >
          {t('writer.scriptEditor.context.openStory')}
        </Link>
      )}
    </aside>
  );
}
