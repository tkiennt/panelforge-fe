import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { isAxiosError } from 'axios';
import { FileText } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  beatLetter,
  storyService,
  type ChapterStoryboard,
  type StoryArcDto,
  type StoryboardBeat,
  type StoryboardPanel,
} from '@/services/story.service';
import {
  Alert,
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  LinkConnectors,
  LinkNode,
  Modal,
  SectionHeader,
} from '@/shared/ui';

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

const panelNodeId = (pageNumber: number, panel: StoryboardPanel) =>
  `pn:${pageNumber}:${panel.panelNumber}`;

/** Relations keyed by node id (`arc:`, `ch:`, `pn:`, `th:`, `be:`), both ways. */
function buildLinks(board: ChapterStoryboard, arcs: StoryArcDto[], t: T) {
  const links = new Map<string, Link[]>();
  const add = (a: string, b: Link, aToB: Link) => {
    links.set(a, [...(links.get(a) ?? []), aToB]);
    links.set(b.id, [...(links.get(b.id) ?? []), { ...b, id: a }]);
  };
  const chapterId = `ch:${board.chapter.id}`;
  const chapterName = t('features.story.chapter', { number: board.chapter.chapterNumber });
  for (const arc of arcs)
    add(
      `arc:${arc.id}`,
      { id: chapterId, text: t('features.story.links.inArc', { title: arc.title }) },
      { id: chapterId, text: t('features.story.links.hasChapter', { chapter: chapterName }) },
    );
  const addBeats = (from: string, fromName: string, beats: StoryboardBeat[]) => {
    const byThread = new Map<string, StoryboardBeat[]>();
    for (const beat of beats)
      byThread.set(beat.threadId, [...(byThread.get(beat.threadId) ?? []), beat]);
    for (const [threadId, group] of byThread) {
      const names = group.map((b) => t(`features.story.beat.${b.beatKind}`)).join(', ');
      const label = group.map((b) => beatLetter[b.beatKind]).join('');
      add(
        from,
        {
          id: `th:${threadId}`,
          label,
          text: t('features.story.links.beatInChapter', { beats: names, chapter: fromName }),
        },
        {
          id: `th:${threadId}`,
          label,
          text: t('features.story.links.beatOfThread', {
            beats: names,
            title: group[0].threadTitle,
          }),
        },
      );
    }
  };
  addBeats(chapterId, chapterName, board.chapterBeats);
  for (const page of board.pages)
    for (const panel of page.panels) {
      const id = panelNodeId(page.pageNumber, panel);
      const name = t('features.story.storyboard.panel', {
        page: page.pageNumber,
        panel: panel.panelNumber,
      });
      for (const entry of panel.bibleEntries)
        add(
          id,
          { id: `be:${entry.id}`, text: t('features.story.links.appearsIn', { chapter: name }) },
          { id: `be:${entry.id}`, text: t('features.story.links.entry', { name: entry.name }) },
        );
      addBeats(id, name, panel.beats);
    }
  return links;
}

interface ChapterStoryboardBoardProps {
  seriesId: string;
  chapterId: string;
  isOpen: boolean;
  onClose: () => void;
}

/** Bảng Liên kết, tầng Storyboard chương: arcs | page × panel grid | Bible entries and threads. */
export function ChapterStoryboardBoard({
  seriesId,
  chapterId,
  isOpen,
  onClose,
}: ChapterStoryboardBoardProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const [selected, setSelected] = useState<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const board = useQuery({
    queryKey: ['chapter-storyboard', chapterId],
    queryFn: () => storyService.storyboard(chapterId),
    enabled: isOpen && Boolean(chapterId),
  });
  const outline = useQuery({
    queryKey: ['story-outline', seriesId],
    queryFn: () => storyService.outline(seriesId),
    enabled: isOpen && Boolean(seriesId),
  });
  const arcs = useMemo(
    () =>
      (outline.data?.arcs ?? [])
        .filter((arc) => arc.chapterIds.includes(chapterId))
        .sort((a, b) => a.order - b.order),
    [outline.data, chapterId],
  );
  const links = useMemo(
    () => (board.data ? buildLinks(board.data, arcs, t) : new Map<string, Link[]>()),
    [board.data, arcs, t],
  );
  const edges = useMemo(
    () =>
      selected
        ? (links.get(selected) ?? []).map((link) => ({
            from: selected,
            to: link.id,
            label: link.label,
          }))
        : [],
    [selected, links],
  );

  const title = board.data
    ? `${t('features.story.storyboard.title')} · ${t('features.story.chapter', { number: board.data.chapter.chapterNumber })}`
    : t('features.story.storyboard.title');
  const version = board.data?.chapter.versionShown;
  const description = board.data
    ? version
      ? t('features.story.storyboard.version', { number: version.number })
      : t('features.story.storyboard.live')
    : undefined;

  const body = (): ReactNode => {
    if (board.isError) {
      if (isAxiosError(board.error) && board.error.response?.status === 409)
        return (
          <EmptyState
            icon={<FileText aria-hidden='true' />}
            title={t('features.story.storyboard.notSubmitted')}
            description={t('features.story.storyboard.notSubmittedHint')}
          />
        );
      return (
        <Alert
          tone='danger'
          action={
            <Button size='sm' onClick={() => void board.refetch()}>
              {t('common.actions.refresh')}
            </Button>
          }
        >
          {(isAxiosError(board.error) && board.error.response?.data?.error) ||
            t('features.story.storyboard.loadFailed')}
        </Alert>
      );
    }
    if (!board.data) return <Alert announce>{t('common.loading')}</Alert>;

    const { chapter, pages, unplacedLines, threads } = board.data;
    const selectedLinks = (selected && links.get(selected)) || [];
    const related = new Set(selectedLinks.map((link) => link.id));
    const entries = [
      ...new Map(
        pages.flatMap((p) => p.panels.flatMap((panel) => panel.bibleEntries.map((e) => [e.id, e]))),
      ).values(),
    ];
    const panels = new Map(
      pages.flatMap((page) =>
        page.panels.map(
          (panel) =>
            [
              panelNodeId(page.pageNumber, panel),
              {
                panel,
                name: t('features.story.storyboard.panel', {
                  page: page.pageNumber,
                  panel: panel.panelNumber,
                }),
              },
            ] as const,
        ),
      ),
    );
    const names = new Map<string, string>([
      ...arcs.map((a) => [`arc:${a.id}`, a.title] as const),
      [`ch:${chapter.id}`, t('features.story.chapter', { number: chapter.chapterNumber })],
      ...[...panels].map(([id, p]) => [id, p.name] as const),
      ...threads.map((th) => [`th:${th.id}`, th.title] as const),
      ...entries.map((e) => [`be:${e.id}`, e.name] as const),
    ]);

    const openInScript = (id: string) => {
      const panelId = panels.get(id)?.panel.panelId;
      if (!panelId) return null;
      const search = new URLSearchParams(location.search);
      search.set('mode', 'panels');
      search.set('panelId', panelId);
      return (
        <ButtonLink
          size='sm'
          to={{ pathname: location.pathname, search: search.toString() }}
          onClick={onClose}
          leadingIcon={<FileText aria-hidden='true' />}
        >
          {t('features.story.storyboard.openInScript')}
        </ButtonLink>
      );
    };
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
      <li key={id} className='min-w-0'>
        <LinkNode
          nodeId={id}
          selected={selected === id}
          related={related.has(id)}
          dimmed={Boolean(selected) && selected !== id && !related.has(id)}
          onSelect={(next) => setSelected(next === selected ? null : next)}
          links={
            <div className='space-y-2'>
              {list(links.get(id) ?? [])}
              {openInScript(id)}
            </div>
          }
        >
          {content}
        </LinkNode>
      </li>
    );
    const column = (heading: string, children: ReactNode) => (
      <section aria-label={heading} className='min-w-0 space-y-2'>
        <h3 className='text-xs font-semibold uppercase text-studio-ink-muted'>{heading}</h3>
        {children}
      </section>
    );
    const meta = (text: string) => (
      <span className='block truncate text-xs text-studio-ink-muted'>{text}</span>
    );

    return (
      <div className='min-w-0 space-y-4'>
        <p className='text-sm text-studio-ink-muted'>{t('features.story.storyboard.hint')}</p>
        <div
          ref={boardRef}
          className='relative grid min-w-0 gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)] md:gap-10 md:pl-5'
        >
          <LinkConnectors containerRef={boardRef} edges={edges} />
          {column(
            t('features.story.links.arcsAndChapters'),
            <ul className='space-y-2'>
              {arcs.map((arc) =>
                node(
                  `arc:${arc.id}`,
                  <>
                    <strong className='block'>{arc.title}</strong>
                    {meta(t('features.story.links.arc'))}
                  </>,
                ),
              )}
              {node(
                `ch:${chapter.id}`,
                <>
                  <strong className='block'>
                    {t('features.story.chapter', { number: chapter.chapterNumber })}
                  </strong>
                  {chapter.title && meta(chapter.title)}
                </>,
              )}
            </ul>,
          )}
          {column(
            t('features.story.storyboard.panels'),
            <div className='space-y-4'>
              {pages.length === 0 && (
                <p className='text-sm text-studio-ink-subtle'>
                  {t('features.story.storyboard.noPanels')}
                </p>
              )}
              {pages.map((page) => (
                <div key={page.pageNumber} className='min-w-0 space-y-2'>
                  <h4 className='text-xs font-semibold text-studio-ink-muted'>
                    {t('features.story.storyboard.page', { number: page.pageNumber })}
                  </h4>
                  <ul className='grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-3'>
                    {page.panels.map((panel) =>
                      node(
                        panelNodeId(page.pageNumber, panel),
                        <>
                          <strong className='block'>
                            {t('features.story.storyboard.panelShort', {
                              number: panel.panelNumber,
                            })}
                          </strong>
                          {panel.lines[0] && meta(panel.lines[0].text)}
                        </>,
                      ),
                    )}
                  </ul>
                </div>
              ))}
              {unplacedLines.length > 0 && (
                <p className='text-xs text-studio-ink-muted'>
                  {t('features.story.storyboard.unplaced', { count: unplacedLines.length })}
                </p>
              )}
            </div>,
          )}
          {column(
            t('features.story.storyboard.entriesAndThreads'),
            <ul className='space-y-2'>
              {entries.map((entry) =>
                node(
                  `be:${entry.id}`,
                  <>
                    <strong className='block'>{entry.name}</strong>
                    {meta(
                      categoryKey[entry.category] ? t(categoryKey[entry.category]) : entry.category,
                    )}
                  </>,
                ),
              )}
              {threads.map((thread) =>
                node(
                  `th:${thread.id}`,
                  <>
                    <strong className='block'>{thread.title}</strong>
                    {meta(
                      `${t(`features.story.threadKind.${thread.kind}`)} · ${t(`features.story.threadStatus.${thread.status}`)}`,
                    )}
                  </>,
                ),
              )}
            </ul>,
          )}
        </div>
        {selected && (
          <Card padding='md' className='hidden min-w-0 space-y-2 md:block' aria-live='polite'>
            <SectionHeader
              level='h3'
              title={names.get(selected) ?? ''}
              actions={
                <Badge>{t('features.story.links.count', { count: selectedLinks.length })}</Badge>
              }
            />
            {list(selectedLinks)}
            {openInScript(selected)}
          </Card>
        )}
      </div>
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size='full'
      className='h-[calc(100dvh-32px)]'
      title={title}
      description={description}
      closeLabel={t('common.actions.close')}
    >
      {body()}
    </Modal>
  );
}
