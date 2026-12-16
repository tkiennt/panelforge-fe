import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useTranslation } from '@/lib/i18n';
import { storyService, type BeatKind, type StoryLinkGraph } from '@/services/story.service';
import { Alert, Badge, Button, Card, LinkConnectors, LinkNode, SectionHeader } from '@/shared/ui';

const beatLetter: Record<BeatKind, string> = {
  Setup: 'S',
  Hint: 'H',
  Escalate: 'E',
  Payoff: 'P',
  RedHerring: 'R',
};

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
      <ul className='space-y-1 text-sm text-studio-ink-muted'>
        {items.map((link) => (
          <li key={link.id + link.text}>{link.text}</li>
        ))}
      </ul>
    ) : (
      <p className='text-sm text-studio-ink-subtle'>{t('features.story.links.none')}</p>
    );
  const node = (id: string, content: ReactNode) => (
    <li key={id}>
      <LinkNode
        nodeId={id}
        selected={selected === id}
        related={related.has(id)}
        dimmed={Boolean(selected) && selected !== id && !related.has(id)}
        onSelect={(next) => setSelected(next === selected ? null : next)}
        links={list(links.get(id) ?? [])}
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
    <div className='min-w-0 space-y-4'>
      <p className='text-sm text-studio-ink-muted'>{t('features.story.links.hint')}</p>
      <div ref={boardRef} className='relative grid min-w-0 gap-6 md:grid-cols-3 md:gap-10 md:pl-5'>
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
                <strong className='block'>{entry.name}</strong>
                {meta(
                  categoryKey[entry.category] ? t(categoryKey[entry.category]) : entry.category,
                )}
              </>,
            ),
          ),
        )}
      </div>
      {selected && (
        <Card className='hidden min-w-0 space-y-2 md:block' aria-live='polite'>
          <SectionHeader
            level='h3'
            title={names.get(selected) ?? ''}
            actions={
              <Badge>{t('features.story.links.count', { count: selectedLinks.length })}</Badge>
            }
          />
          {list(selectedLinks)}
        </Card>
      )}
    </div>
  );
}
