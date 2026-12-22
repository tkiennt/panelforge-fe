import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { ChevronRight, Lock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  beatLetter,
  storyService,
  type BeatKind,
  type StoryLinkGraph,
} from '@/services/story.service';
import { Alert, Button, Card, CountChip, LinkConnectors, LinkNode } from '@/shared/ui';

const categoryKey: Record<string, string> = {
  Character: 'bible.categories.character',
  Location: 'bible.categories.location',
  Prop: 'bible.categories.prop',
  Terminology: 'bible.categories.terminology',
  StyleRule: 'bible.categories.style',
  PlotFact: 'bible.categories.lore',
};

type T = ReturnType<typeof useTranslation>['t'];
interface Link {
  id: string;
  text: string;
  label?: string;
  dashed?: boolean;
}

/** Every relation of the graph, keyed by node id (`arc:`, `ch:`, `th:`, `be:`), both ways. */
function buildLinks(graph: StoryLinkGraph, t: T) {
  const links = new Map<string, Link[]>();
  const add = (a: string, b: Link, aToB: Link) => {
    links.set(a, [...(links.get(a) ?? []), aToB]);
    links.set(b.id, [...(links.get(b.id) ?? []), { ...b, id: a }]);
  };
  const chapter = new Map(graph.chapters.map((c) => [c.id, c]));
  const chapterName = (id: string) =>
    t('features.story.chapter', { number: chapter.get(id)?.chapterNumber ?? '?' });
  for (const arc of graph.arcs)
    for (const id of arc.chapterIds)
      if (chapter.has(id))
        add(
          `arc:${arc.id}`,
          { id: `ch:${id}`, text: t('features.story.links.inArc', { title: arc.title }) },
          {
            id: `ch:${id}`,
            text: t('features.story.links.hasChapter', { chapter: chapterName(id) }),
          },
        );
  for (const thread of graph.threads) {
    const byChapter = new Map<string, BeatKind[]>();
    for (const beat of thread.beats)
      byChapter.set(beat.chapterId, [...(byChapter.get(beat.chapterId) ?? []), beat.beatKind]);
    for (const [id, kinds] of byChapter) {
      if (!chapter.has(id)) continue;
      const beats = kinds.map((kind) => t(`features.story.beat.${kind}`)).join(', ');
      const label = kinds.map((kind) => beatLetter[kind]).join('');
      add(
        `th:${thread.id}`,
        {
          id: `ch:${id}`,
          label,
          text: t('features.story.links.beatOfThread', { beats, title: thread.title }),
        },
        {
          id: `ch:${id}`,
          label,
          text: t('features.story.links.beatInChapter', { beats, chapter: chapterName(id) }),
        },
      );
    }
  }
  // Chương trả dự kiến chưa có dấu mốc nào của tuyến thì nối bằng nét đứt.
  for (const thread of graph.threads) {
    const planned = graph.chapters.find((c) => c.chapterNumber === thread.plannedPayoffChapter);
    if (thread.status !== 'Open' || !planned) continue;
    if (thread.beats.some((beat) => beat.chapterId === planned.id)) continue;
    add(
      `th:${thread.id}`,
      {
        id: `ch:${planned.id}`,
        dashed: true,
        text: t('features.story.links.plannedOf', { title: thread.title }),
      },
      {
        id: `ch:${planned.id}`,
        dashed: true,
        text: t('features.story.links.plannedIn', { chapter: chapterName(planned.id) }),
      },
    );
  }
  const entry = new Map(graph.bibleEntries.map((e) => [e.id, e]));
  for (const thread of graph.threads)
    for (const id of thread.bibleEntryIds)
      if (entry.has(id))
        add(
          `th:${thread.id}`,
          { id: `be:${id}`, text: t('features.story.links.thread', { title: thread.title }) },
          { id: `be:${id}`, text: t('features.story.links.entry', { name: entry.get(id)!.name }) },
        );
  for (const e of graph.bibleEntries)
    for (const id of e.chapterIds)
      if (chapter.has(id))
        add(
          `be:${e.id}`,
          { id: `ch:${id}`, text: t('features.story.links.entry', { name: e.name }) },
          {
            id: `ch:${id}`,
            text: t('features.story.links.appearsIn', { chapter: chapterName(id) }),
          },
        );
  return links;
}

export function LinkBoard({ seriesId }: { seriesId: string }) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const graph = useQuery({
    queryKey: ['story-link-graph', seriesId],
    queryFn: () => storyService.linkGraph(seriesId),
    enabled: Boolean(seriesId),
  });
  const links = useMemo(
    () => (graph.data ? buildLinks(graph.data, t) : new Map<string, Link[]>()),
    [graph.data, t],
  );
  const selectedLinks: Link[] = (selected && links.get(selected)) || [];
  const edges = useMemo(
    () =>
      selected
        ? (links.get(selected) ?? []).map((link: Link) => ({
            from: selected,
            to: link.id,
            label: link.label,
            dashed: link.dashed,
          }))
        : [],
    [selected, links],
  );
  if (graph.isError)
    return (
      <Alert
        tone='danger'
        action={
          <Button size='sm' onClick={() => void graph.refetch()}>
            {t('common.actions.refresh')}
          </Button>
        }
      >
        {(isAxiosError(graph.error) && graph.error.response?.data?.error) ||
          t('features.story.links.loadFailed')}
      </Alert>
    );
  if (!graph.data) return <Alert announce>{t('common.loading')}</Alert>;
  const { arcs, chapters, threads, bibleEntries } = graph.data;
  const related = new Set(selectedLinks.map((link) => link.id));
  const names = new Map<string, string>([
    ...arcs.map((a) => [`arc:${a.id}`, a.title] as const),
    ...chapters.map(
      (c) => [`ch:${c.id}`, t('features.story.chapter', { number: c.chapterNumber })] as const,
    ),
    ...threads.map((th) => [`th:${th.id}`, th.title] as const),
    ...bibleEntries.map((e) => [`be:${e.id}`, e.name] as const),
  ]);
  const list = (items: Link[]) =>
    items.length ? (
      <ul className='space-y-1.5'>
        {items.map((link) => (
          <li key={link.id + link.text}>
            <button
              type='button'
              onClick={() => setSelected(link.id)}
              className='focus-ring flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg bg-studio-zone px-3 py-2 text-left text-sm text-studio-ink hover:bg-studio-hover'
            >
              {link.text}
              <ChevronRight className='size-4 shrink-0 text-studio-ink-muted' aria-hidden='true' />
            </button>
          </li>
        ))}
      </ul>
    ) : (
      <p className='text-sm text-studio-ink-muted'>{t('features.story.links.none')}</p>
    );
  /** Mũi tên lên, xuống đi trong cột; trái, phải sang cột bên ở cùng hàng. */
  const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[
      event.key
    ];
    if (!step || !boardRef.current) return;
    const columns = [...boardRef.current.querySelectorAll('section')].map((section) => [
      ...section.querySelectorAll<HTMLElement>('[data-link-node]'),
    ]);
    const col = columns.findIndex((nodes) => nodes.includes(event.target as HTMLElement));
    if (col < 0) return;
    const row = columns[col].indexOf(event.target as HTMLElement);
    const nodes = columns[col + step[0]];
    if (!nodes?.length) return;
    event.preventDefault();
    nodes[Math.max(0, Math.min(nodes.length - 1, row + step[1]))].focus();
  };
  const node = (id: string, content: ReactNode) => (
    <li key={id}>
      <LinkNode
        nodeId={id}
        selected={selected === id}
        related={related.has(id)}
        dimmed={Boolean(selected) && selected !== id && !related.has(id)}
        onSelect={(next) => setSelected(next === selected ? null : next)}
      >
        {content}
      </LinkNode>
    </li>
  );
  const column = (title: string, children: ReactNode) => (
    <section aria-label={title} className='min-w-0 space-y-2'>
      <h3 className='text-xs font-semibold uppercase text-studio-ink-muted'>{title}</h3>
      <ul className='space-y-2'>{children}</ul>
    </section>
  );
  const meta = (text: string) => (
    <span className='block text-xs text-studio-ink-muted'>{text}</span>
  );
  return (
    <div className='grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]'>
      <Card className='p-5 min-w-0 space-y-6'>
        <div
          ref={boardRef}
          onKeyDown={moveFocus}
          className='relative grid min-w-0 gap-6 md:grid-cols-3 md:gap-10 md:pl-5'
        >
          <LinkConnectors containerRef={boardRef} edges={edges} />
          {column(t('features.story.links.arcsAndChapters'), [
            ...[...arcs]
              .sort((a, b) => a.order - b.order)
              .map((arc) =>
                node(
                  `arc:${arc.id}`,
                  <>
                    <strong className='block'>{arc.title}</strong>
                    {meta(t('features.story.links.arc'))}
                  </>,
                ),
              ),
            ...[...chapters]
              .sort((a, b) => a.chapterNumber - b.chapterNumber)
              .map((chapter) =>
                node(
                  `ch:${chapter.id}`,
                  <>
                    <strong className='block'>
                      {t('features.story.chapter', { number: chapter.chapterNumber })}
                    </strong>
                    {chapter.title && meta(chapter.title)}
                  </>,
                ),
              ),
          ])}
          {column(
            t('features.story.links.threads'),
            threads.map((thread) =>
              node(
                `th:${thread.id}`,
                <>
                  <strong className='block'>{thread.title}</strong>
                  {meta(
                    `${t(`features.story.threadKind.${thread.kind}`)} · ${t(`features.story.threadStatus.${thread.status}`)}`,
                  )}
                  {thread.beats.length > 0 && (
                    <span className='block font-mono text-xs text-studio-accent-text'>
                      {[...new Set(thread.beats.map((beat) => beatLetter[beat.beatKind]))].join(
                        ' · ',
                      )}
                    </span>
                  )}
                </>,
              ),
            ),
          )}
          {column(
            t('features.story.links.entries'),
            bibleEntries.map((entry) =>
              node(
                `be:${entry.id}`,
                <>
                  <span className='flex items-center justify-between gap-2'>
                    <strong>{entry.name}</strong>
                    {entry.canonStatus === 'CanonLocked' && (
                      <Lock
                        className='size-3.5 shrink-0 text-studio-success'
                        role='img'
                        aria-label={t('production.scriptTab.canonReady')}
                      />
                    )}
                  </span>
                  {meta(
                    categoryKey[entry.category] ? t(categoryKey[entry.category]) : entry.category,
                  )}
                </>,
              ),
            ),
          )}
        </div>
        <div className='flex flex-wrap justify-between gap-2 border-t border-studio-line pt-3 text-xs text-studio-ink-muted'>
          <p>{t('features.story.links.keyboard')}</p>
          <p>{t('features.story.links.lines')}</p>
        </div>
      </Card>
      <Card className='p-5 min-w-0 space-y-3 lg:sticky lg:top-3' aria-live='polite'>
        {selected ? (
          <>
            <h3 className='text-base font-bold text-studio-ink'>{names.get(selected)}</h3>
            <p className='flex items-center gap-2 text-xs font-semibold uppercase text-studio-ink-muted'>
              {t('features.story.links.related')}
              <CountChip>{selectedLinks.length}</CountChip>
            </p>
            {list(selectedLinks)}
          </>
        ) : (
          <p className='text-sm text-studio-ink-muted'>{t('features.story.links.pick')}</p>
        )}
      </Card>
    </div>
  );
}
