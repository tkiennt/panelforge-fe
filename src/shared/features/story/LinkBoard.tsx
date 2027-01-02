import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { ChevronRight, Lock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  beatLetter,
  storyService,
  type BeatKind,
  type StoryLinkGraph,
} from '@/services/story.service';
import {
  Alert,
  Button,
  ButtonLink,
  LinkConnectors,
  LinkNode,
  Pressable,
  SelectMenu,
} from '@/shared/ui';

const categoryKey: Record<string, string> = {
  Character: 'bible.categories.character',
  Location: 'bible.categories.location',
  Prop: 'bible.categories.prop',
  Terminology: 'bible.categories.terminology',
  StyleRule: 'bible.categories.style',
  PlotFact: 'bible.categories.lore',
};

// Mỗi tuyến một màu cố định để đọc được tuyến nào đi qua chương, nhân vật nào. Cam (chart-1) để dành cho nút đang chọn.
const threadHues = [
  { bar: 'border-l-studio-chart-2', dot: 'bg-studio-chart-2', stroke: 'stroke-studio-chart-2' },
  { bar: 'border-l-studio-chart-3', dot: 'bg-studio-chart-3', stroke: 'stroke-studio-chart-3' },
  { bar: 'border-l-studio-chart-4', dot: 'bg-studio-chart-4', stroke: 'stroke-studio-chart-4' },
  { bar: 'border-l-studio-chart-6', dot: 'bg-studio-chart-6', stroke: 'stroke-studio-chart-6' },
  { bar: 'border-l-studio-chart-7', dot: 'bg-studio-chart-7', stroke: 'stroke-studio-chart-7' },
  { bar: 'border-l-studio-chart-5', dot: 'bg-studio-chart-5', stroke: 'stroke-studio-chart-5' },
  { bar: 'border-l-studio-chart-8', dot: 'bg-studio-chart-8', stroke: 'stroke-studio-chart-8' },
  { bar: 'border-l-studio-chart-9', dot: 'bg-studio-chart-9', stroke: 'stroke-studio-chart-9' },
  { bar: 'border-l-studio-chart-11', dot: 'bg-studio-chart-11', stroke: 'stroke-studio-chart-11' },
  { bar: 'border-l-studio-chart-10', dot: 'bg-studio-chart-10', stroke: 'stroke-studio-chart-10' },
  { bar: 'border-l-studio-chart-12', dot: 'bg-studio-chart-12', stroke: 'stroke-studio-chart-12' },
] as const;

const arcStatusKey: Record<string, string> = {
  Planned: 'features.story.planned',
  Active: 'common.status.active',
  Closed: 'features.story.closed',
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

type LinkFilter = 'all' | 'threads' | 'bible';

export function LinkBoard({
  seriesId,
  scriptUrl,
  bibleUrl,
}: {
  seriesId: string;
  scriptUrl?: (chapterId: string) => string;
  bibleUrl?: (entryId: string) => string;
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<string | null>(null);
  const [linkFilter, setLinkFilter] = useState<LinkFilter>('all');
  /** `undefined`: chưa chọn, dùng arc mặc định; `''`: mọi arc. */
  const [arcPick, setArcPick] = useState<string>();
  /** Id nút đang chọn mà người dùng đã bấm hiện cả các mục không liên quan. */
  const [expandedFor, setExpandedFor] = useState<string | null>(null);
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
  const allowLink = (from: string, to: string) => {
    if (linkFilter === 'threads') return !from.startsWith('be:') && !to.startsWith('be:');
    if (linkFilter === 'bible') return !from.startsWith('th:') && !to.startsWith('th:');
    return true;
  };
  const selectedLinks: Link[] = useMemo(
    () =>
      selected ? (links.get(selected) ?? []).filter((link) => allowLink(selected, link.id)) : [],
    [selected, links, linkFilter],
  );
  const threadStroke = useMemo(
    () =>
      new Map(
        (graph.data?.threads ?? []).map((th, i) => [
          th.id,
          threadHues[i % threadHues.length].stroke,
        ]),
      ),
    [graph.data],
  );
  const edges = useMemo(
    () =>
      selected
        ? selectedLinks.map((link: Link) => {
            const thread = [selected, link.id].find((id) => id.startsWith('th:'));
            return {
              from: selected,
              to: link.id,
              label: link.label,
              dashed: link.dashed,
              strokeClass: thread ? threadStroke.get(thread.slice(3)) : undefined,
            };
          })
        : [],
    [selected, selectedLinks, threadStroke],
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
  if (!graph.data)
    return (
      <div role='status' aria-live='polite' className='space-y-3'>
        <div className='h-6 w-72 animate-pulse rounded border border-studio-line bg-studio-canvas' />
        <div className='h-64 animate-pulse rounded border border-studio-line bg-studio-canvas' />
        <span className='sr-only'>{t('common.loading')}</span>
      </div>
    );
  const { arcs, chapters, threads, bibleEntries } = graph.data;
  const sortedArcs = [...arcs].sort((a, b) => a.order - b.order);
  const chapterById = new Map(chapters.map((c) => [c.id, c]));
  const assignedChapterIds = new Set(sortedArcs.flatMap((a) => a.chapterIds));
  const unassignedChapters = [...chapters]
    .filter((c) => !assignedChapterIds.has(c.id))
    .sort((a, b) => a.chapterNumber - b.chapterNumber);
  const related = new Set(selectedLinks.map((link) => link.id));
  // ponytail: quá 20 chương mới mặc định mở arc đang viết; series ngắn xem trọn một lần vẫn gọn.
  const defaultArc =
    chapters.length > 20 ? (sortedArcs.find((a) => a.status === 'Active')?.id ?? '') : '';
  const arcFilter = arcPick ?? defaultArc;
  const inView = arcFilter ? new Set(arcs.find((a) => a.id === arcFilter)?.chapterIds ?? []) : null;
  const viewArcs = arcFilter ? sortedArcs.filter((a) => a.id === arcFilter) : sortedArcs;
  const viewNumbers = inView
    ? new Set([...inView].map((id) => chapterById.get(id)?.chapterNumber))
    : null;
  const viewThreads = threads.filter(
    (th) =>
      !inView ||
      th.beats.some((beat) => inView.has(beat.chapterId)) ||
      viewNumbers!.has(th.plannedPayoffChapter ?? undefined),
  );
  const viewThreadIds = new Set(viewThreads.map((th) => th.id));
  const viewEntries = bibleEntries.filter(
    (e) =>
      !inView ||
      e.chapterIds.some((id) => inView.has(id)) ||
      viewThreads.some((th) => th.bibleEntryIds.includes(e.id)),
  );
  // Khi đã chọn, chỉ giữ mục liên quan để hai mục ở xa nhau (nhân vật 1 và 100) đứng cạnh nhau.
  const collapsed = Boolean(selected) && expandedFor !== selected;
  const shown = (id: string) => !collapsed || id === selected || related.has(id);
  const moreRow = (count: number) =>
    count > 0 && (
      <Pressable
        type='button'
        onClick={() => setExpandedFor(selected)}
        className='w-full rounded border border-dashed border-studio-line px-3 py-2 text-left text-xs font-medium text-studio-ink-muted hover:border-studio-line-strong hover:text-studio-ink'
      >
        {t('features.story.links.moreItems', { count })}
      </Pressable>
    );
  const names = new Map<string, string>([
    ...arcs.map((a) => [`arc:${a.id}`, a.title] as const),
    ...chapters.map(
      (c) => [`ch:${c.id}`, t('features.story.chapter', { number: c.chapterNumber })] as const,
    ),
    ...threads.map((th) => [`th:${th.id}`, th.title] as const),
    ...bibleEntries.map((e) => [`be:${e.id}`, e.name] as const),
  ]);
  const hueOf = new Map(threads.map((th, i) => [th.id, threadHues[i % threadHues.length]]));
  const threadsOfChapter = new Map<string, string[]>();
  const threadsOfEntry = new Map<string, string[]>();
  for (const th of threads) {
    for (const id of new Set(th.beats.map((beat) => beat.chapterId)))
      threadsOfChapter.set(id, [...(threadsOfChapter.get(id) ?? []), th.id]);
    for (const id of th.bibleEntryIds)
      threadsOfEntry.set(id, [...(threadsOfEntry.get(id) ?? []), th.id]);
  }
  const threadDots = (ids: string[] | undefined) =>
    ids?.length ? (
      <span aria-hidden='true' className='flex shrink-0 flex-wrap items-center gap-1'>
        {ids.map((id) => (
          <span
            key={id}
            title={names.get(`th:${id}`)}
            className={cn('size-2.5 rounded-full', hueOf.get(id)?.dot)}
          />
        ))}
      </span>
    ) : null;
  const entryGroups = new Map<string, typeof bibleEntries>();
  for (const entry of viewEntries.filter((e) => shown(`be:${e.id}`)))
    entryGroups.set(entry.category, [...(entryGroups.get(entry.category) ?? []), entry]);
  const chapterName = (id: string) => names.get(`ch:${id}`) ?? '';
  const beatsIn = (th: (typeof threads)[number], chapterId: string) =>
    th.beats
      .filter((beat) => beat.chapterId === chapterId)
      .map((beat) => t(`features.story.beat.${beat.beatKind}`))
      .join(', ');
  const group = (title: string, rows: ReactNode[]) => (
    <section className='space-y-1.5'>
      <h4 className='text-xs font-semibold text-studio-ink'>{title}</h4>
      {rows.length ? (
        <ul className='space-y-0.5'>{rows}</ul>
      ) : (
        <p className='text-xs text-studio-ink-subtle'>{t('features.story.links.none')}</p>
      )}
    </section>
  );
  const pickRow = (id: string, content: ReactNode, note?: string) => (
    <li key={id}>
      <Pressable
        onClick={() => setSelected(id)}
        className='flex w-full items-start gap-2 rounded px-1.5 py-1 text-left text-xs text-studio-ink hover:bg-studio-hover'
      >
        {content}
        {note && <span className='ml-auto shrink-0 text-studio-ink-subtle'>{note}</span>}
      </Pressable>
    </li>
  );
  const threadRow = (id: string, note?: string) =>
    pickRow(
      `th:${id}`,
      <>
        <span
          aria-hidden='true'
          className={cn('mt-1 size-2.5 shrink-0 rounded-full', hueOf.get(id)?.dot)}
        />
        <span className='min-w-0 font-medium'>{names.get(`th:${id}`)}</span>
      </>,
      note,
    );
  const plainRow = (id: string, note?: string) =>
    pickRow(id, <span className='min-w-0 font-medium'>{names.get(id)}</span>, note);
  const chapterRow = (id: string, note?: string) => {
    const title = chapterById.get(id)?.title;
    return pickRow(
      `ch:${id}`,
      <span className='min-w-0'>
        <span className='text-studio-ink-subtle'>{chapterName(id)}</span>
        {title && <span className='ml-1.5 font-medium'>{title}</span>}
      </span>,
      note,
    );
  };
  const byNumber = (ids: Iterable<string>) =>
    [...new Set(ids)]
      .filter((id) => chapterById.has(id))
      .sort((a, b) => chapterById.get(a)!.chapterNumber - chapterById.get(b)!.chapterNumber);
  const entryName = (e: (typeof bibleEntries)[number]) =>
    categoryKey[e.category] ? t(categoryKey[e.category]) : e.category;
  const subtitle = (id: string) => {
    const key = id.slice(3);
    if (id.startsWith('th:')) {
      const th = threads.find((x) => x.id === key);
      if (!th) return '';
      return [
        t(`features.story.threadKind.${th.kind}`),
        t(`features.story.threadStatus.${th.status}`),
        th.plannedPayoffChapter != null &&
          t('features.story.threads.plannedPayoffAt', { number: th.plannedPayoffChapter }),
      ]
        .filter(Boolean)
        .join(' · ');
    }
    if (id.startsWith('arc:')) {
      const arc = arcs.find((x) => `arc:${x.id}` === id);
      const ids = byNumber(arc?.chapterIds ?? []);
      return [
        arc && t(arcStatusKey[arc.status] ?? arc.status),
        ids.length > 0 &&
          t('features.story.links.chapterRange', {
            from: chapterById.get(ids[0])!.chapterNumber,
            to: chapterById.get(ids[ids.length - 1])!.chapterNumber,
          }),
      ]
        .filter(Boolean)
        .join(' · ');
    }
    if (id.startsWith('ch:')) {
      const chapter = chapterById.get(key);
      return chapter?.title ?? '';
    }
    const entry = bibleEntries.find((x) => x.id === key);
    return entry ? entryName(entry) : '';
  };
  const details = (id: string) => {
    const key = id.slice(3);
    if (id.startsWith('th:')) {
      const th = threads.find((x) => x.id === key);
      if (!th) return null;
      return (
        <>
          {group(
            t('features.story.links.beats'),
            byNumber(th.beats.map((beat) => beat.chapterId)).map((chapterId) =>
              chapterRow(chapterId, beatsIn(th, chapterId)),
            ),
          )}
          {group(
            t('features.story.links.entries'),
            th.bibleEntryIds.flatMap((entryId) =>
              names.has(`be:${entryId}`) ? [plainRow(`be:${entryId}`)] : [],
            ),
          )}
        </>
      );
    }
    if (id.startsWith('ch:')) {
      const chapter = chapterById.get(key);
      return (
        <>
          {group(
            t('features.story.links.arc'),
            (chapter?.arcIds ?? []).flatMap((arcId) =>
              names.has(`arc:${arcId}`) ? [plainRow(`arc:${arcId}`)] : [],
            ),
          )}
          {group(
            t('features.story.links.threadsHere'),
            threads
              .filter((th) => th.beats.some((beat) => beat.chapterId === key))
              .map((th) => threadRow(th.id, beatsIn(th, key))),
          )}
          {group(
            t('features.story.links.entries'),
            bibleEntries
              .filter((e) => e.chapterIds.includes(key))
              .map((e) => plainRow(`be:${e.id}`, entryName(e))),
          )}
        </>
      );
    }
    if (id.startsWith('be:')) {
      const entry = bibleEntries.find((x) => x.id === key);
      if (!entry) return null;
      return (
        <>
          {entry.canonStatus === 'CanonLocked' && (
            <p className='flex items-center gap-1.5 text-xs font-medium text-studio-mint'>
              <Lock className='size-3.5' aria-hidden='true' />
              {t('production.scriptTab.canonReady')}
            </p>
          )}
          {group(
            t('features.story.links.threads'),
            threads.filter((th) => th.bibleEntryIds.includes(key)).map((th) => threadRow(th.id)),
          )}
          {group(
            t('features.story.links.appearsInChapters'),
            byNumber(entry.chapterIds).map((chapterId) => chapterRow(chapterId)),
          )}
        </>
      );
    }
    const arc = arcs.find((x) => `arc:${x.id}` === id);
    const arcChapterIds = new Set(arc?.chapterIds ?? []);
    return (
      <>
        {group(
          t('features.story.links.chapters'),
          byNumber(arc?.chapterIds ?? []).map((chapterId) => chapterRow(chapterId)),
        )}
        {group(
          t('features.story.links.threadsHere'),
          threads
            .filter((th) => th.beats.some((beat) => arcChapterIds.has(beat.chapterId)))
            .map((th) => threadRow(th.id, t(`features.story.threadStatus.${th.status}`))),
        )}
      </>
    );
  };
  const list = (items: Link[]) =>
    items.length ? (
      <ul className='space-y-1.5'>
        {items.map((link) => (
          <li key={link.id + link.text}>
            <Pressable
              onClick={() => setSelected(link.id)}
              className='flex w-full items-center justify-between gap-2 rounded border border-studio-line bg-studio-zone px-3 py-2 text-left text-xs text-studio-ink transition-colors hover:border-studio-line-strong'
            >
              <span>{link.text}</span>
              <ChevronRight
                className='size-3.5 shrink-0 text-studio-ink-subtle'
                aria-hidden='true'
              />
            </Pressable>
          </li>
        ))}
      </ul>
    ) : (
      <p className='text-xs text-studio-ink-subtle'>{t('features.story.links.none')}</p>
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
  const node = (id: string, content: ReactNode, className?: string) => (
    <li key={id}>
      <LinkNode
        nodeId={id}
        selected={selected === id}
        related={related.has(id)}
        dimmed={Boolean(selected) && selected !== id && !related.has(id)}
        onSelect={(next) => setSelected(next === selected ? null : next)}
        className={className}
      >
        {content}
      </LinkNode>
    </li>
  );
  const column = (title: string, children: ReactNode) => (
    <section aria-label={title} className='min-w-0 space-y-3'>
      <h3 className='text-sm font-semibold text-studio-ink'>{title}</h3>
      <ul className='space-y-2'>{children}</ul>
    </section>
  );
  const meta = (text: string) => (
    <span className='block text-xs text-studio-ink-subtle'>{text}</span>
  );
  const selectedChapterId = selected?.startsWith('ch:') ? selected.slice(3) : null;

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-center gap-5 border-b border-studio-line pb-2.5 text-xs'>
        {(
          [
            ['all', 'features.story.links.filterAll'],
            ['threads', 'features.story.links.filterThreads'],
            ['bible', 'features.story.links.filterBible'],
          ] as const
        ).map(([id, key]) => (
          <Pressable
            key={id}
            type='button'
            onClick={() => setLinkFilter(id)}
            className={cn(
              'font-medium transition-colors',
              linkFilter === id
                ? 'text-studio-accent-text underline underline-offset-4'
                : 'text-studio-ink-subtle hover:text-studio-ink',
            )}
          >
            {t(key)}
          </Pressable>
        ))}
        {sortedArcs.length > 1 && (
          <SelectMenu
            size='sm'
            className='ml-auto w-56'
            aria-label={t('features.story.links.arc')}
            value={arcFilter}
            onChange={(next) => {
              setArcPick(next);
              setSelected(null);
            }}
            options={[
              { value: '', label: t('features.story.links.allArcs') },
              ...sortedArcs.map((arc) => ({ value: arc.id, label: arc.title })),
            ]}
          />
        )}
        {selected && expandedFor === selected && (
          <Pressable
            type='button'
            onClick={() => setExpandedFor(null)}
            className='font-medium text-studio-accent-text hover:underline'
          >
            {t('features.story.links.onlyRelated')}
          </Pressable>
        )}
      </div>

      <div className='grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]'>
        <div className='min-w-0 space-y-6 rounded border border-studio-line bg-studio-canvas p-4'>
          <div
            ref={boardRef}
            onKeyDown={moveFocus}
            className='relative grid min-w-0 gap-6 md:grid-cols-3 md:gap-10 md:pl-5'
          >
            <LinkConnectors containerRef={boardRef} edges={edges} />
            <section
              aria-label={t('features.story.links.arcsAndChapters')}
              className='min-w-0 space-y-4'
            >
              <h3 className='text-sm font-semibold text-studio-ink'>
                {t('features.story.links.arcsAndChapters')}
              </h3>
              <div className='space-y-5'>
                {viewArcs.map((arc) => {
                  const arcChapters = arc.chapterIds
                    .flatMap((id) => chapterById.get(id) ?? [])
                    .sort((a, b) => a.chapterNumber - b.chapterNumber);
                  return (
                    <div
                      key={arc.id}
                      className='space-y-1.5 border-t border-studio-line pt-4 first:border-t-0 first:pt-0'
                    >
                      <ul>
                        {node(
                          `arc:${arc.id}`,
                          <>
                            <strong className='block text-sm font-bold text-studio-ink'>
                              {arc.title}
                            </strong>
                            {meta(t('features.story.links.arc'))}
                          </>,
                        )}
                      </ul>
                      <ul className='ml-3 space-y-1.5 border-l-2 border-studio-line pl-3'>
                        {arcChapters.map((chapter) =>
                          node(
                            `ch:${chapter.id}`,
                            <span className='flex items-center justify-between gap-2 text-xs'>
                              <span>
                                <strong className='mr-1.5 font-medium text-studio-ink-subtle'>
                                  {t('features.story.chapter', { number: chapter.chapterNumber })}
                                </strong>
                                {chapter.title && (
                                  <span className='font-medium text-studio-ink'>
                                    {chapter.title}
                                  </span>
                                )}
                              </span>
                              {threadDots(threadsOfChapter.get(chapter.id))}
                            </span>,
                          ),
                        )}
                      </ul>
                    </div>
                  );
                })}
                {!arcFilter && unassignedChapters.length > 0 && (
                  <div className='space-y-1.5 border-t border-studio-line pt-4'>
                    <p className='text-xs font-medium text-studio-ink-subtle'>
                      {t('features.story.unassigned')}
                    </p>
                    <ul className='space-y-1.5'>
                      {unassignedChapters.map((chapter) =>
                        node(
                          `ch:${chapter.id}`,
                          <span className='flex items-center justify-between gap-2 text-xs'>
                            <span>
                              <strong className='mr-1.5 font-medium text-studio-ink-subtle'>
                                {t('features.story.chapter', { number: chapter.chapterNumber })}
                              </strong>
                              {chapter.title && (
                                <span className='font-medium text-studio-ink'>{chapter.title}</span>
                              )}
                            </span>
                            {threadDots(threadsOfChapter.get(chapter.id))}
                          </span>,
                        ),
                      )}
                    </ul>
                  </div>
                )}
              </div>
            </section>
            {column(t('features.story.links.threads'), [
              ...viewThreads
                .filter((thread) => shown(`th:${thread.id}`))
                .map((thread) =>
                  node(
                    `th:${thread.id}`,
                    <>
                      <strong className='block text-xs font-medium text-studio-ink'>
                        {thread.title}
                      </strong>
                      {meta(
                        `${t(`features.story.threadKind.${thread.kind}`)} · ${t(`features.story.threadStatus.${thread.status}`)}`,
                      )}
                      {thread.beats.length > 0 && (
                        <span className='block text-xs text-studio-ink-muted'>
                          {[
                            ...new Set(
                              thread.beats.map((beat) => t(`features.story.beat.${beat.beatKind}`)),
                            ),
                          ].join(' · ')}
                        </span>
                      )}
                    </>,
                    cn('border-l-4', hueOf.get(thread.id)?.bar),
                  ),
                ),
              <li key='more'>
                {moreRow(viewThreads.filter((thread) => !shown(`th:${thread.id}`)).length)}
              </li>,
            ])}
            <section aria-label={t('features.story.links.entries')} className='min-w-0 space-y-3'>
              <h3 className='text-sm font-semibold text-studio-ink'>
                {t('features.story.links.entries')}
              </h3>
              {[...entryGroups].map(([category, entries]) => (
                <div key={category} className='space-y-2'>
                  <p className='text-xs font-medium text-studio-ink-subtle'>
                    {categoryKey[category] ? t(categoryKey[category]) : category}
                  </p>
                  <ul className='space-y-2'>
                    {entries.map((entry) =>
                      node(
                        `be:${entry.id}`,
                        <span className='flex items-center justify-between gap-2'>
                          <strong className='text-xs font-medium text-studio-ink'>
                            {entry.name}
                          </strong>
                          <span className='flex items-center gap-1.5'>
                            {threadDots(threadsOfEntry.get(entry.id))}
                            {entry.canonStatus === 'CanonLocked' && (
                              <Lock
                                className='size-3.5 shrink-0 text-studio-mint'
                                role='img'
                                aria-label={t('production.scriptTab.canonReady')}
                              />
                            )}
                          </span>
                        </span>,
                      ),
                    )}
                  </ul>
                </div>
              ))}
              {moreRow(viewEntries.filter((e) => !shown(`be:${e.id}`)).length)}
            </section>
          </div>
          <div className='space-y-2 border-t border-studio-line pt-3 text-xs text-studio-ink-muted'>
            <p className='font-semibold text-studio-ink'>{t('features.story.links.keyTitle')}</p>
            <ul className='flex flex-wrap gap-x-6 gap-y-2'>
              <li className='flex items-center gap-2'>
                <span aria-hidden='true' className='flex gap-1'>
                  <span className='size-2.5 rounded-full bg-studio-chart-2' />
                  <span className='size-2.5 rounded-full bg-studio-chart-3' />
                  <span className='size-2.5 rounded-full bg-studio-chart-4' />
                </span>
                {t('features.story.links.keyThread')}
              </li>
              <li className='flex items-center gap-2'>
                <span
                  aria-hidden='true'
                  className='h-3.5 w-5 rounded-sm border border-studio-accent ring-1 ring-studio-accent'
                />
                {t('features.story.links.keySelected')}
              </li>
              <li className='flex items-center gap-2'>
                <span
                  aria-hidden='true'
                  className='h-3.5 w-5 rounded-sm border border-studio-accent-border bg-studio-accent-soft'
                />
                {t('features.story.links.keyRelated')}
              </li>
              <li className='flex items-center gap-2'>
                <span aria-hidden='true' className='w-5 border-t-2 border-studio-ink-muted' />
                {t('features.story.links.keyLine')}
              </li>
              <li className='flex items-center gap-2'>
                <span
                  aria-hidden='true'
                  className='w-5 border-t-2 border-dashed border-studio-ink-muted'
                />
                {t('features.story.links.keyDashed')}
              </li>
              <li className='flex items-center gap-2'>
                <Lock aria-hidden='true' className='size-3.5 text-studio-mint' />
                {t('production.scriptTab.canonReady')}
              </li>
              <li>{t('features.story.links.keyLetters')}</li>
            </ul>
            <p className='sr-only'>{t('features.story.links.keyboard')}</p>
          </div>
        </div>
        <aside className='min-w-0 space-y-4 rounded border border-studio-line bg-studio-canvas p-4 lg:sticky lg:top-3'>
          {selected ? (
            <>
              <div aria-live='polite' className='space-y-0.5'>
                <h3 className='text-base font-bold text-studio-ink'>{names.get(selected)}</h3>
                {subtitle(selected) && (
                  <p className='text-xs text-studio-ink-subtle'>{subtitle(selected)}</p>
                )}
              </div>
              {selectedChapterId && scriptUrl && (
                <ButtonLink
                  to={scriptUrl(selectedChapterId)}
                  variant='primary'
                  size='sm'
                  className='w-full'
                >
                  {t('features.story.links.openScript')}
                </ButtonLink>
              )}
              {selected.startsWith('be:') && bibleUrl && (
                <ButtonLink
                  to={bibleUrl(selected.slice(3))}
                  variant='primary'
                  size='sm'
                  className='w-full'
                >
                  {t('features.story.links.openEntry')}
                </ButtonLink>
              )}
              {details(selected)}
              {/* Sơ đồ đã tô sáng các mục liên quan; danh sách chỉ còn cho trình đọc màn hình. */}
              <div className='sr-only'>
                <p>{t('features.story.links.related')}</p>
                {list(selectedLinks)}
              </div>
            </>
          ) : (
            <>
              <p className='text-xs text-studio-ink-subtle'>{t('features.story.links.pick')}</p>
              {viewThreads.length > 0 &&
                group(
                  t('features.story.links.legend'),
                  viewThreads.map((th) =>
                    threadRow(th.id, t(`features.story.threadStatus.${th.status}`)),
                  ),
                )}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
