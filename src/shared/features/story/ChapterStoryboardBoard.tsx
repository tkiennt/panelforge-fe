import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { isAxiosError } from 'axios';
import { FileText, Lock } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  beatLetter,
  storyService,
  type BeatKind,
  type StoryboardBeat,
  type StoryboardPanel,
} from '@/services/story.service';
import {
  Alert,
  Button,
  ButtonLink,
  EmptyState,
  MilestoneChip,
  MilestoneLegend,
  Modal,
  Select,
} from '@/shared/ui';

interface ChapterStoryboardBoardProps {
  seriesId: string;
  chapterId: string;
  isOpen: boolean;
  onClose: () => void;
}

/** Storyboard chương: mỗi trang một hàng thẻ khung; chọn khung để xem lời và liên kết ở cột phải. */
export function ChapterStoryboardBoard({
  seriesId,
  chapterId,
  isOpen,
  onClose,
}: ChapterStoryboardBoardProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const [selected, setSelected] = useState<string | null>(null);
  const [threadId, setThreadId] = useState('');
  const [entryId, setEntryId] = useState('');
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
  const arcs = (outline.data?.arcs ?? [])
    .filter((arc) => arc.chapterIds.includes(chapterId))
    .sort((a, b) => a.order - b.order);

  const title = board.data
    ? `${t('features.story.storyboard.title')} · ${t('features.story.chapter', { number: board.data.chapter.chapterNumber })}`
    : t('features.story.storyboard.title');
  const version = board.data?.chapter.versionShown;
  const description = board.data
    ? [
        ...arcs.map((arc) => arc.title),
        version
          ? t('features.story.storyboard.version', { number: version.number })
          : t('features.story.storyboard.live'),
      ].join(' · ')
    : undefined;

  const chip = (beat: StoryboardBeat) => (
    <MilestoneChip
      key={beat.beatId}
      item={{ letter: beatLetter[beat.beatKind], label: t(`features.story.beat.${beat.beatKind}`) }}
    />
  );
  const beatLine = (beat: StoryboardBeat) => (
    <li key={beat.beatId} className='flex items-center gap-2 text-sm text-studio-ink'>
      {chip(beat)}
      <span className='min-w-0'>
        {beat.threadTitle}{' '}
        <span className='text-xs text-studio-ink-muted'>
          · {t(`features.story.beat.${beat.beatKind}`)}
        </span>
      </span>
    </li>
  );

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

    const { pages, unplacedLines, threads } = board.data;
    const chapterBeats = board.data.chapterBeats.filter((beat) => !beat.isRetracted);
    const entries = [
      ...new Map(
        pages.flatMap((p) => p.panels.flatMap((panel) => panel.bibleEntries.map((e) => [e.id, e]))),
      ).values(),
    ];
    const all = pages.flatMap((page) =>
      page.panels.map((panel) => ({ page, panel, id: `${page.pageNumber}:${panel.panelNumber}` })),
    );
    const current = all.find((item) => item.id === selected);
    const liveBeats = (panel: StoryboardPanel) => panel.beats.filter((beat) => !beat.isRetracted);
    const matches = (panel: StoryboardPanel) =>
      (!threadId || liveBeats(panel).some((beat) => beat.threadId === threadId)) &&
      (!entryId || panel.bibleEntries.some((entry) => entry.id === entryId));
    const filter = (
      label: string,
      value: string,
      onChange: (value: string) => void,
      options: { id: string; name: string }[],
    ) => (
      <label className='flex items-center gap-2 text-xs font-medium text-studio-ink-muted'>
        {label}
        <Select className='w-52' value={value} onChange={(e) => onChange(e.target.value)}>
          <option value=''>{t('features.story.storyboard.all')}</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </Select>
      </label>
    );
    const openInScript = (panel: StoryboardPanel) => {
      if (!panel.panelId) return null;
      const search = new URLSearchParams(location.search);
      search.set('mode', 'panels');
      search.set('panelId', panel.panelId);
      return (
        <ButtonLink
          variant='primary'
          className='w-full'
          to={{ pathname: location.pathname, search: search.toString() }}
          onClick={onClose}
          leadingIcon={<FileText aria-hidden='true' />}
        >
          {t('features.story.storyboard.openInScript')}
        </ButtonLink>
      );
    };

    return (
      <div className='grid h-full min-h-0 grid-cols-[minmax(0,1fr)_340px] gap-6'>
        <div className='min-h-0 min-w-0 space-y-4 overflow-y-auto p-1'>
          <MilestoneLegend
            aria-label={t('features.story.threads.legend')}
            items={(Object.keys(beatLetter) as BeatKind[]).map((kind) => ({
              letter: beatLetter[kind],
              label: t(`features.story.beat.${kind}`),
            }))}
          />
          <div className='flex flex-wrap gap-4 rounded-xl border border-studio-line bg-studio-zone px-4 py-3'>
            {filter(
              t('features.story.storyboard.filterThread'),
              threadId,
              setThreadId,
              threads.map((thread) => ({ id: thread.id, name: thread.title })),
            )}
            {filter(
              t('features.story.storyboard.filterEntry'),
              entryId,
              setEntryId,
              entries.map((entry) => ({ id: entry.id, name: entry.name })),
            )}
          </div>
          {chapterBeats.length > 0 && (
            <section className='space-y-2'>
              <h3 className='text-xs font-semibold text-studio-ink-muted'>
                {t('features.story.storyboard.chapterBeats')}
              </h3>
              <ul className='flex flex-wrap gap-x-5 gap-y-2'>{chapterBeats.map(beatLine)}</ul>
            </section>
          )}
          {pages.length === 0 && (
            <p className='text-sm text-studio-ink-muted'>
              {t('features.story.storyboard.noPanels')}
            </p>
          )}
          <section aria-label={t('features.story.storyboard.panels')} className='space-y-3'>
            {pages.map((page) => (
              <div key={page.pageNumber} className='grid grid-cols-[96px_minmax(0,1fr)] gap-3'>
                <h3 className='pt-3 font-mono text-xs font-bold text-studio-ink-muted'>
                  <span className='block'>
                    {t('features.story.storyboard.page', { number: page.pageNumber })}
                  </span>
                  <span className='block font-normal'>
                    {t('features.story.storyboard.panelCount', { count: page.panels.length })}
                  </span>
                </h3>
                <ul className='grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3'>
                  {page.panels.map((panel) => {
                    const id = `${page.pageNumber}:${panel.panelNumber}`;
                    const isSelected = selected === id;
                    const kinds = [
                      ...new Map(liveBeats(panel).map((b) => [b.beatKind, b])).values(),
                    ];
                    return (
                      <li key={id}>
                        <button
                          type='button'
                          aria-pressed={isSelected}
                          data-match={matches(panel)}
                          onClick={() => setSelected(isSelected ? null : id)}
                          className={cn(
                            'focus-ring flex h-full w-full cursor-pointer flex-col gap-2 rounded-xl border p-3 text-left transition-colors',
                            matches(panel)
                              ? 'bg-studio-raised text-studio-ink'
                              : 'bg-studio-zone text-studio-ink-muted',
                            isSelected
                              ? 'border-studio-accent ring-1 ring-studio-accent'
                              : 'border-studio-line hover:border-studio-line-control',
                          )}
                        >
                          <span className='flex items-center justify-between gap-2'>
                            <span
                              className={cn(
                                'font-mono text-xs',
                                isSelected
                                  ? 'font-bold text-studio-accent-text'
                                  : 'text-studio-ink-muted',
                              )}
                            >
                              {t('features.story.storyboard.panelShort', {
                                number: panel.panelNumber,
                              })}
                            </span>
                            <span className='flex -space-x-1'>
                              {panel.bibleEntries
                                .filter((entry) => entry.category === 'Character')
                                .slice(0, 3)
                                .map((entry) => (
                                  <span
                                    key={entry.id}
                                    title={entry.name}
                                    className='grid size-5 place-items-center rounded-full border border-studio-raised bg-studio-zone text-xs text-studio-ink'
                                  >
                                    <span aria-hidden='true'>{entry.name.trim().charAt(0)}</span>
                                    <span className='sr-only'>{entry.name}</span>
                                  </span>
                                ))}
                            </span>
                          </span>
                          {panel.lines[0] && (
                            <span className='line-clamp-2 text-sm'>{panel.lines[0].text}</span>
                          )}
                          {kinds.length > 0 && (
                            <span className='flex gap-1'>{kinds.map(chip)}</span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
          {unplacedLines.length > 0 && (
            <p className='text-xs text-studio-ink-muted'>
              {t('features.story.storyboard.unplaced', { count: unplacedLines.length })}
            </p>
          )}
        </div>

        <aside
          aria-live='polite'
          aria-label={t('features.story.storyboard.linksInPanel')}
          className='flex min-h-0 flex-col rounded-xl border border-studio-line bg-studio-raised'
        >
          {current ? (
            <>
              <h3 className='shrink-0 border-b border-studio-line p-4 text-base font-bold text-studio-ink'>
                {t('features.story.storyboard.panel', {
                  page: current.page.pageNumber,
                  panel: current.panel.panelNumber,
                })}
              </h3>
              <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-4'>
                {current.panel.direction && (
                  <p className='text-sm italic text-studio-ink-muted'>{current.panel.direction}</p>
                )}
                {current.panel.lines.length === 0 && (
                  <p className='text-sm text-studio-ink-muted'>
                    {t('features.story.storyboard.noLines')}
                  </p>
                )}
                {current.panel.lines.map((line) => (
                  <p
                    key={line.scriptLineId ?? line.lineOrder}
                    className={cn(
                      'text-sm text-studio-ink',
                      line.type === 'Action' && 'italic text-studio-ink-muted',
                    )}
                  >
                    {line.characterName && (
                      <strong className='uppercase'>{line.characterName}: </strong>
                    )}
                    {line.text}
                  </p>
                ))}
                <section className='space-y-2 border-t border-studio-line pt-4'>
                  <h4 className='text-xs font-semibold uppercase text-studio-ink-muted'>
                    {t('features.story.storyboard.linksInPanel')}
                  </h4>
                  {current.panel.bibleEntries.length > 0 && (
                    <ul className='flex flex-wrap gap-1.5'>
                      {current.panel.bibleEntries.map((entry) => (
                        <li
                          key={entry.id}
                          className='inline-flex items-center gap-1 rounded-full border border-studio-line bg-studio-zone px-2.5 py-1 text-xs font-medium text-studio-ink'
                        >
                          {entry.canonStatus === 'CanonLocked' && (
                            <Lock className='size-3' aria-hidden='true' />
                          )}
                          {entry.name}
                        </li>
                      ))}
                    </ul>
                  )}
                  <ul className='space-y-2'>{liveBeats(current.panel).map(beatLine)}</ul>
                  {!current.panel.bibleEntries.length && !liveBeats(current.panel).length && (
                    <p className='text-sm text-studio-ink-muted'>
                      {t('features.story.links.none')}
                    </p>
                  )}
                </section>
              </div>
              <div className='shrink-0 border-t border-studio-line p-4'>
                {openInScript(current.panel)}
              </div>
            </>
          ) : (
            <p className='p-4 text-sm text-studio-ink-muted'>
              {t('features.story.storyboard.pick')}
            </p>
          )}
        </aside>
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
