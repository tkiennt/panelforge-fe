import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  ChevronRight,
  History,
  Pencil,
  Plus,
} from 'lucide-react';
import { buildScriptEditorUrl } from '@/app/routePaths';
import { CreateChapterModal } from '@/shared/features/script-list/CreateChapterModal';
import { useCreateChapterInArcs } from '@/shared/features/script-list/useCreateChapterInArcs';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  storyService,
  type DueThread,
  type StoryArcDto,
  type StoryWarning,
} from '@/services/story.service';
import {
  Alert,
  Button,
  EmptyState,
  IconButton,
  LockedButton,
  SectionHeader,
  Pressable,
} from '@/shared/ui';
import { ArcThreads } from './ArcThreads';
import { ChapterChips } from './ChapterChips';
import { DueThreadsDialog } from './DueThreadsDialog';
import { LinkBoard } from './LinkBoard';
import { StoryActivity, type StoryActivityTarget } from './StoryActivity';
import { StoryDialog, type StoryEdit } from './StoryDialog';
import { ThreadDialog, type ThreadEdit } from './ThreadDialog';
import { StoryFacts } from './StoryFacts';
import { StoryTimeline } from './StoryTimeline';
import { ThreadDrawer } from './ThreadDrawer';
import { ThreadList } from './ThreadList';

const warningCodes = ['L1', 'L9', 'L10'];

const statusLabel = {
  Planned: 'features.story.planned',
  Active: 'common.status.active',
  Closed: 'features.story.closed',
};

const arcStatusStyle = {
  Planned: { text: 'text-studio-ink-subtle', dot: 'bg-studio-line-control' },
  Active: { text: 'text-studio-accent-text', dot: 'bg-studio-accent' },
  Closed: { text: 'text-studio-mint', dot: 'bg-studio-mint' },
} as const;

type ArcFilter = 'all' | 'openThreads' | 'unlockedScripts';

export default function StoryOutlineView({ role }: { role?: string | null }) {
  const { workspaceId = '', seriesId = '' } = useParams();
  return (
    <Outline key={seriesId + role} seriesId={seriesId} workspaceId={workspaceId} role={role} />
  );
}

function Outline({
  seriesId,
  workspaceId,
  role,
}: {
  seriesId: string;
  workspaceId: string;
  role?: string | null;
}) {
  const { t } = useTranslation();
  const [edit, setEdit] = useState<StoryEdit | null>(null);
  const [view, setView] = useState('outline');
  const [threadEdit, setThreadEdit] = useState<ThreadEdit | null>(null);
  const [openThreadId, setOpenThreadId] = useState<string | null>(null);
  const [due, setDue] = useState<DueThread[] | null>(null);
  const [warnings, setWarnings] = useState<StoryWarning[]>([]);
  const [closing, setClosing] = useState<StoryArcDto | null>(null);
  const [activity, setActivity] = useState<StoryActivityTarget | null>(null);
  const [chapterArc, setChapterArc] = useState<StoryArcDto | null>(null);
  const [arcFilter, setArcFilter] = useState<ArcFilter>('all');
  const [selectedArcId, setSelectedArcId] = useState<string | null>(null);
  const [collapsedArcs, setCollapsedArcs] = useState<Record<string, boolean>>({});
  const toggleArc = (id: string) => setCollapsedArcs((prev) => ({ ...prev, [id]: !prev[id] }));
  const createChapterInArcs = useCreateChapterInArcs();
  const upperRole = role?.toUpperCase();
  const writer = upperRole === 'WRITER';
  const publisher = upperRole === 'PUBLISHER';
  const canEdit = writer || upperRole === 'EDITOR' || upperRole === 'PRODUCER';
  const canAssign = canEdit;
  const canCreateChapter = writer || upperRole === 'PRODUCER';
  const outline = useQuery({
    queryKey: ['story-outline', seriesId],
    queryFn: () => storyService.outline(seriesId),
    enabled: Boolean(seriesId),
  });
  const threads = useQuery({
    queryKey: ['story-threads', seriesId],
    queryFn: () => storyService.threads(seriesId),
    enabled: Boolean(seriesId) && !publisher,
  });
  const reload = () => Promise.all([outline.refetch(), !publisher && threads.refetch()]);
  const closeDialogs = () => {
    setEdit(null);
    setThreadEdit(null);
    setDue(null);
  };
  const mutation = useMutation({
    mutationFn: (request: () => Promise<unknown>) => request(),
    retry: false,
    onSuccess: async (result) => {
      closeDialogs();
      setWarnings((result as { warnings?: StoryWarning[] } | undefined)?.warnings ?? []);
      await reload();
    },
    onError: async (error) => {
      if (!isAxiosError<{ details?: { dueThreads?: DueThread[] } }>(error)) return;
      if (error.response?.status !== 409) return;
      const dueThreads = error.response.data?.details?.dueThreads;
      closeDialogs();
      if (dueThreads?.length && closing) setDue(dueThreads);
      await reload();
    },
  });
  const closeArc = (arc: StoryArcDto) => {
    setClosing(arc);
    setWarnings([]);
    mutation.mutate(() => storyService.close(seriesId, arc.id, arc.rowVersion));
  };
  const saveThread = (request: () => Promise<unknown>) => {
    setClosing(null);
    mutation.mutate(request);
  };
  const openThread = (next: ThreadEdit) => {
    mutation.reset();
    setWarnings([]);
    setThreadEdit(next);
  };
  const response = isAxiosError<{ error: string }>(mutation.error)
    ? mutation.error.response
    : undefined;
  const message = mutation.error ? response?.data?.error || t('features.story.failed') : undefined;
  const open = (next: StoryEdit) => {
    setClosing(null);
    mutation.reset();
    setEdit(next);
  };
  const refresh = (
    <Button size='sm' onClick={() => void outline.refetch()}>
      {t('common.actions.refresh')}
    </Button>
  );
  const subTabs = [
    { id: 'outline', label: t('features.story.links.outline') },
    { id: 'timeline', label: t('features.story.timeline.tab') },
    { id: 'links', label: t('features.story.links.board') },
    { id: 'facts', label: t('features.story.links.facts') },
  ] as const;
  const header = (
    <div className='flex flex-wrap items-center justify-between gap-3 border-b border-studio-line'>
      <h2 className='sr-only'>{t('navigation.seriesHeader.tabs.story')}</h2>
      {!publisher && (
        <div
          role='tablist'
          aria-label={t('features.story.links.view')}
          className='flex items-center gap-6 overflow-x-auto'
        >
          {subTabs.map((item) => {
            const active = view === item.id;
            return (
              <Pressable
                key={item.id}
                id={`story-view-segtab-${item.id}`}
                type='button'
                role='tab'
                aria-selected={active}
                aria-controls={`story-view-panel-${item.id}`}
                onClick={() => setView(item.id)}
                className={cn(
                  'shrink-0 border-b-2 pb-2.5 text-xs font-medium whitespace-nowrap transition-colors',
                  active
                    ? 'border-studio-ink text-studio-ink'
                    : 'border-transparent text-studio-ink-subtle hover:text-studio-ink',
                )}
              >
                {item.label}
              </Pressable>
            );
          })}
        </div>
      )}
      {view === 'outline' && writer && (
        <div className='flex items-center gap-2 pb-2'>
          <Button variant='primary' size='sm' onClick={() => open({ kind: 'create' })}>
            + {t('features.story.create')}
          </Button>
          <Pressable
            type='button'
            onClick={() => openThread({ kind: 'threadCreate' })}
            className='rounded border border-studio-line-control bg-studio-canvas px-2.5 py-1 text-xs font-medium text-studio-ink transition-colors hover:border-studio-line-strong'
          >
            + {t('features.story.threads.threadCreate')}
          </Pressable>
        </div>
      )}
    </div>
  );
  if (view === 'links')
    return (
      <div className='min-w-0 space-y-4 px-4 py-5 text-studio-ink [overflow-wrap:anywhere] md:px-7'>
        {header}
        <div id='story-view-panel-links' role='tabpanel' aria-labelledby='story-view-segtab-links'>
          <LinkBoard
            seriesId={seriesId}
            scriptUrl={
              writer
                ? (id) => buildScriptEditorUrl(workspaceId, seriesId, { chapterId: id })
                : undefined
            }
          />
        </div>
      </div>
    );
  if (outline.isError)
    return (
      <Alert tone='danger' action={refresh}>
        {message}{' '}
        {(isAxiosError(outline.error) && outline.error.response?.data?.error) ||
          t('features.story.loadFailed')}
      </Alert>
    );
  if (!outline.data)
    return (
      <div role='status' aria-live='polite' className='space-y-3 px-4 py-5 md:px-7'>
        <div className='h-8 w-64 animate-pulse rounded-lg border border-studio-line bg-studio-canvas' />
        <div className='h-36 animate-pulse rounded-xl border border-studio-line bg-studio-canvas' />
        <span className='sr-only'>{t('common.loading')}</span>
      </div>
    );
  const arcs = [...outline.data.arcs].sort((a, b) => a.order - b.order);
  const chapters = [...outline.data.chapters].sort((a, b) => a.chapterNumber - b.chapterNumber);
  const storyDialog = edit && (
    <StoryDialog
      seriesId={seriesId}
      workspaceId={workspaceId}
      role={role}
      edit={edit}
      arcs={arcs}
      busy={mutation.isPending}
      save={mutation.mutate}
      error={message}
      onReverted={reload}
      onClose={() => {
        setEdit(null);
        mutation.reset();
      }}
    />
  );
  if (view === 'facts')
    return (
      <div className='min-w-0 space-y-4 px-4 py-5 text-studio-ink [overflow-wrap:anywhere] md:px-7'>
        {header}
        <div id='story-view-panel-facts' role='tabpanel' aria-labelledby='story-view-segtab-facts'>
          <StoryFacts
            seriesId={seriesId}
            workspaceId={workspaceId}
            role={role}
            writer={canEdit}
            chapters={chapters}
          />
        </div>
      </div>
    );
  if (view === 'timeline')
    return (
      <div className='min-w-0 space-y-4 px-4 py-5 text-studio-ink [overflow-wrap:anywhere] md:px-7'>
        {header}
        <div
          id='story-view-panel-timeline'
          role='tabpanel'
          aria-labelledby='story-view-segtab-timeline'
        >
          <StoryTimeline
            arcs={arcs}
            chapters={chapters}
            canEdit={canEdit}
            onEditTime={(chapter) => open({ kind: 'time', chapter })}
            scriptUrl={
              writer
                ? (id) => buildScriptEditorUrl(workspaceId, seriesId, { chapterId: id })
                : undefined
            }
          />
        </div>
        {storyDialog}
      </div>
    );
  const chapterById = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  const openedThread = threads.data?.find((thread) => thread.id === openThreadId);
  const chapterActions = {
    writer: canEdit,
    canAssign: canAssign && arcs.some((arc) => arc.status !== 'Closed'),
    onEdit: open,
  };
  const create = writer && (
    <Button
      variant='primary'
      leadingIcon={<Plus size={16} />}
      onClick={() => open({ kind: 'create' })}
    >
      {t('features.story.create')}
    </Button>
  );
  const warningList = warnings.length > 0 && (
    <Alert tone='warning'>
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
  );
  const problem = message && (
    <Alert tone='danger' action={response?.status === 409 && refresh}>
      <p>{message}</p>
      {response?.status === 409 && <p>{t('features.story.conflict')}</p>}
    </Alert>
  );
  const closeLock = (arc: StoryArcDto) => {
    if (!arc.chapterIds.length) return t('features.story.closeNeedsChapter');
    const open = arc.chapterIds.filter(
      (id) => chapterById.has(id) && chapterById.get(id)!.scriptStatus !== 'Frozen',
    ).length;
    return open ? t('features.story.closeNeedsFrozen', { count: open }) : undefined;
  };
  function move(index: number, offset: number) {
    const ordered = [...arcs];
    [ordered[index], ordered[index + offset]] = [ordered[index + offset], ordered[index]];
    mutation.mutate(() =>
      storyService.reorder(
        seriesId,
        ordered.map(({ id, rowVersion }) => ({ arcId: id, rowVersion })),
      ),
    );
  }
  const arcMatchesFilter = (arc: StoryArcDto) => {
    if (arcFilter === 'openThreads') {
      const arcChapters = new Set(arc.chapterIds);
      const arcNumbers = new Set(
        arc.chapterIds.flatMap((id) => {
          const ch = chapterById.get(id);
          return ch ? [ch.chapterNumber] : [];
        }),
      );
      return (threads.data ?? []).some(
        (thread) =>
          thread.status === 'Open' &&
          (thread.beats.some((b) => !b.isRetracted && arcChapters.has(b.chapterId)) ||
            (thread.plannedPayoffChapter !== null && arcNumbers.has(thread.plannedPayoffChapter))),
      );
    }
    if (arcFilter === 'unlockedScripts') {
      return arc.chapterIds.some((id) => {
        const ch = chapterById.get(id);
        return ch && ch.scriptStatus !== 'Frozen';
      });
    }
    return true;
  };
  const visibleArcs = arcs.filter(arcMatchesFilter);
  const selectedArc = selectedArcId ? arcs.find((arc) => arc.id === selectedArcId) : undefined;
  const openThreadsCount = (threads.data ?? []).filter((th) => th.status === 'Open').length;
  const timelineDiffCount = chapters.filter(
    (ch, idx) => ch.inStoryOrder != null && ch.inStoryOrder !== idx + 1,
  ).length;

  return (
    <div className='min-w-0 space-y-4 px-4 py-5 text-studio-ink [overflow-wrap:anywhere] md:px-7'>
      {header}
      <div className='flex flex-wrap items-center gap-y-2 border-y border-studio-line py-2.5 text-xs'>
        <div className='pr-5'>
          <span className='text-studio-ink-subtle'>{t('features.story.metrics.arcs')}: </span>
          <span className='font-mono font-semibold text-studio-ink'>{arcs.length}</span>
        </div>
        <div className='border-l border-studio-line px-5'>
          <span className='text-studio-ink-subtle'>{t('features.story.metrics.chapters')}: </span>
          <span className='font-mono font-semibold text-studio-ink'>{chapters.length}</span>
        </div>
        {!publisher && (
          <>
            <div className='border-l border-studio-line px-5'>
              <span className='text-studio-ink-subtle'>
                {t('features.story.metrics.openThreads')}:{' '}
              </span>
              <span className='font-mono font-semibold text-studio-accent-text'>
                {openThreadsCount}
              </span>
            </div>
            <div className='border-l border-studio-line pl-5'>
              {timelineDiffCount > 0 ? (
                <Pressable
                  type='button'
                  onClick={() => setView('timeline')}
                  className='hover:underline'
                >
                  <span className='text-studio-ink-subtle'>
                    {t('features.story.metrics.timelineDiff')}:{' '}
                  </span>
                  <span className='font-mono font-semibold text-studio-amber'>
                    {timelineDiffCount}
                  </span>
                </Pressable>
              ) : (
                <>
                  <span className='text-studio-ink-subtle'>
                    {t('features.story.metrics.timelineDiff')}:{' '}
                  </span>
                  <span className='font-mono font-semibold text-studio-ink-subtle'>0</span>
                </>
              )}
            </div>
          </>
        )}
      </div>
      {!openedThread && warningList}
      {!edit && !threadEdit && !due && !openedThread && problem}
      {arcs.length > 0 && (
        <div className='flex flex-wrap items-center justify-between gap-2 text-xs text-studio-ink-muted'>
          <div className='flex flex-wrap items-center gap-4'>
            {(
              [
                ['all', 'features.story.filters.all'],
                ['openThreads', 'features.story.filters.openThreads'],
                ['unlockedScripts', 'features.story.filters.unlockedScripts'],
              ] as const
            ).map(([id, key]) => (
              <Pressable
                key={id}
                type='button'
                onClick={() => setArcFilter(id)}
                className={cn(
                  'font-medium transition-colors',
                  arcFilter === id
                    ? 'text-studio-accent-text underline underline-offset-4'
                    : 'text-studio-ink-subtle hover:text-studio-ink',
                )}
              >
                {t(key)}
              </Pressable>
            ))}
            {selectedArc && (
              <Pressable
                type='button'
                onClick={() => setSelectedArcId(null)}
                className='border-l border-studio-line pl-3 text-studio-ink-subtle hover:text-studio-ink'
              >
                {t('features.story.filters.clearArc')}
              </Pressable>
            )}
          </div>
          <div className='font-mono text-studio-ink-subtle'>
            {t('features.story.filters.beatLegend')}
          </div>
        </div>
      )}
      <fieldset
        disabled={mutation.isPending}
        className={cn(
          'grid min-w-0 items-start gap-6',
          !publisher && 'lg:grid-cols-[minmax(0,1fr)_350px]',
        )}
        {...(role?.toUpperCase() !== 'PUBLISHER' && {
          id: 'story-view-panel-outline',
          role: 'tabpanel',
          'aria-labelledby': 'story-view-segtab-outline',
        })}
      >
        <div className='min-w-0 space-y-4'>
          <SectionHeader
            level='h3'
            title={t('features.story.arcs')}
            actions={arcs.length > 0 && create}
          />
          {!arcs.length && (
            <EmptyState icon={<BookOpen />} title={t('features.story.empty')} action={create} />
          )}
          {visibleArcs.length > 0 && (
            <div className='divide-y divide-studio-line-soft rounded border border-studio-line bg-studio-canvas'>
              {visibleArcs.map((arc, index) => {
                const isSelected = selectedArcId === arc.id;
                const isCollapsed = Boolean(collapsedArcs[arc.id]);
                return (
                  <section
                    key={arc.id}
                    aria-label={arc.title}
                    onClick={() => setSelectedArcId(isSelected ? null : arc.id)}
                    className={cn(
                      'cursor-pointer space-y-3 border-l-2 p-5 transition-colors',
                      isSelected
                        ? 'border-l-studio-accent bg-studio-zone'
                        : 'border-l-transparent hover:bg-studio-hover/60',
                    )}
                  >
                    <div className='flex flex-wrap items-start justify-between gap-x-4 gap-y-2'>
                      <div className='min-w-48 flex-1 space-y-1'>
                        <div className='flex flex-wrap items-center gap-2'>
                          <Pressable
                            type='button'
                            aria-expanded={!isCollapsed}
                            aria-label={t(
                              isCollapsed
                                ? 'features.story.metrics.expandArc'
                                : 'features.story.metrics.collapseArc',
                              { title: arc.title },
                            )}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleArc(arc.id);
                            }}
                            className='inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-studio-ink-subtle transition-colors hover:bg-studio-hover hover:text-studio-ink'
                          >
                            {isCollapsed ? (
                              <ChevronRight className='h-4 w-4' aria-hidden='true' />
                            ) : (
                              <ChevronDown className='h-4 w-4' aria-hidden='true' />
                            )}
                          </Pressable>
                          <span className='font-mono text-xs font-medium text-studio-ink-subtle'>
                            #{String(index + 1).padStart(2, '0')}
                          </span>
                          <h4 className='font-serif text-base font-bold text-studio-ink'>
                            {arc.title}
                          </h4>
                          <span
                            className={cn(
                              'inline-flex items-center gap-1.5 text-xs font-medium',
                              arcStatusStyle[arc.status].text,
                            )}
                          >
                            <span
                              className={cn(
                                'h-1.5 w-1.5 rounded-full',
                                arcStatusStyle[arc.status].dot,
                              )}
                              aria-hidden='true'
                            />
                            {t(statusLabel[arc.status])}
                          </span>
                        </div>
                        {arc.goal && (
                          <p className='whitespace-pre-line text-xs text-studio-ink-muted'>
                            {arc.goal}
                          </p>
                        )}
                      </div>
                      <div
                        className='flex min-w-0 flex-wrap items-start gap-1'
                        onClick={(e) => e.stopPropagation()}
                      >
                        <IconButton
                          size='sm'
                          variant='ghost'
                          icon={<History aria-hidden='true' />}
                          aria-label={t('features.story.activity.openFor', { title: arc.title })}
                          onClick={() =>
                            setActivity({
                              targetType: 'Arc',
                              targetId: arc.id,
                              title: arc.title,
                              rowVersion: arc.rowVersion,
                            })
                          }
                        />
                        {canEdit && (
                          <>
                            <IconButton
                              size='sm'
                              variant='ghost'
                              icon={<Pencil aria-hidden='true' />}
                              aria-label={t('features.story.edit')}
                              title={t('features.story.edit')}
                              onClick={() => open({ kind: 'edit', arc })}
                            />
                            <IconButton
                              size='sm'
                              variant='ghost'
                              icon={<ArrowUp aria-hidden='true' />}
                              aria-label={t('features.story.up', { title: arc.title })}
                              disabled={index === 0}
                              onClick={() => move(index, -1)}
                            />
                            <IconButton
                              size='sm'
                              variant='ghost'
                              icon={<ArrowDown aria-hidden='true' />}
                              aria-label={t('features.story.down', { title: arc.title })}
                              disabled={index === visibleArcs.length - 1}
                              onClick={() => move(index, 1)}
                            />
                          </>
                        )}
                        {writer &&
                          (arc.status === 'Closed' ? (
                            <Button size='sm' onClick={() => open({ kind: 'reopen', arc })}>
                              {t('features.story.reopen')}
                            </Button>
                          ) : (
                            <LockedButton
                              size='sm'
                              lockedReason={closeLock(arc)}
                              onClick={() => closeArc(arc)}
                            >
                              {t('features.story.close')}
                            </LockedButton>
                          ))}
                      </div>
                    </div>
                    {!isCollapsed && (
                      <>
                        <div
                          className='space-y-2 border-t border-studio-line pt-3'
                          onClick={(e) => e.stopPropagation()}
                        >
                          <ChapterChips
                            chapters={arc.chapterIds.flatMap((id) => chapterById.get(id) ?? [])}
                            {...chapterActions}
                          />
                          {canCreateChapter && arc.status !== 'Closed' && (
                            <Button
                              size='sm'
                              variant='secondary'
                              leadingIcon={<Plus className='w-4 h-4' aria-hidden='true' />}
                              onClick={() => setChapterArc(arc)}
                            >
                              {t('features.story.addChapter')}
                            </Button>
                          )}
                        </div>
                        {threads.data && (
                          <div onClick={(e) => e.stopPropagation()}>
                            <ArcThreads
                              arc={arc}
                              chapters={chapterById}
                              threads={threads.data}
                              onOpen={(thread) => {
                                mutation.reset();
                                setWarnings([]);
                                setOpenThreadId(thread.id);
                              }}
                            />
                          </div>
                        )}
                      </>
                    )}
                  </section>
                );
              })}
            </div>
          )}
          <section className='space-y-2' aria-label={t('features.story.unassigned')}>
            <h3 className='text-xs font-semibold uppercase text-studio-ink-subtle'>
              {t('features.story.unassigned')}
            </h3>
            <ChapterChips
              chapters={chapters.filter((chapter) => !chapter.arcIds.length)}
              {...chapterActions}
            />
          </section>
        </div>
        {threads.data && (
          <ThreadList
            threads={threads.data}
            chapters={chapters}
            selectedArc={selectedArc}
            writer={writer}
            onCreate={openThread}
            onOpen={(thread) => {
              mutation.reset();
              setWarnings([]);
              setOpenThreadId(thread.id);
            }}
          />
        )}
        {threads.isError && (
          <Alert tone='danger'>
            {(isAxiosError(threads.error) && threads.error.response?.data?.error) ||
              t('features.story.threads.loadFailed')}
          </Alert>
        )}
      </fieldset>
      {/* Hộp thoại con thay chỗ ngăn chi tiết, đóng xong thì ngăn hiện lại. */}
      {openedThread && !threadEdit && !activity && (
        <ThreadDrawer
          thread={openedThread}
          writer={writer}
          canEdit={canEdit}
          busy={mutation.isPending}
          message={problem || warningList}
          chapterUrl={
            writer
              ? (id) => buildScriptEditorUrl(workspaceId, seriesId, { chapterId: id })
              : undefined
          }
          onEdit={openThread}
          onActivity={() =>
            setActivity({
              targetType: 'Thread',
              targetId: openedThread.id,
              title: openedThread.title,
              rowVersion: openedThread.rowVersion,
            })
          }
          onUnlink={(entryId) =>
            saveThread(() => storyService.linkEntry(seriesId, openedThread.id, entryId, false))
          }
          onClose={() => {
            setOpenThreadId(null);
            mutation.reset();
          }}
        />
      )}
      {storyDialog}
      {chapterArc && (
        <CreateChapterModal
          isOpen
          onClose={() => setChapterArc(null)}
          nextChapterNumber={Math.floor(Math.max(0, ...chapters.map((c) => c.chapterNumber))) + 1}
          arcs={arcs}
          initialArcId={chapterArc.id}
          onCreateChapter={async (data, arcIds) => {
            await createChapterInArcs(seriesId, data, arcIds);
            await reload();
          }}
        />
      )}
      {threadEdit && (
        <ThreadDialog
          seriesId={seriesId}
          edit={threadEdit}
          chapters={chapters}
          busy={mutation.isPending}
          save={saveThread}
          error={message}
          onClose={() => {
            setThreadEdit(null);
            mutation.reset();
          }}
        />
      )}
      {due && closing && (
        <DueThreadsDialog
          arc={closing}
          due={due}
          threads={threads.data ?? []}
          chapters={chapters}
          busy={mutation.isPending}
          error={message}
          onClose={() => {
            setDue(null);
            mutation.reset();
          }}
          onSubmit={(resolutions) => {
            const arc = arcs.find(({ id }) => id === closing.id) ?? closing;
            mutation.mutate(() =>
              storyService.close(seriesId, arc.id, arc.rowVersion, resolutions),
            );
          }}
        />
      )}
      {activity && (
        <StoryActivity
          seriesId={seriesId}
          workspaceId={workspaceId}
          role={role}
          target={activity}
          onClose={() => setActivity(null)}
          onReverted={reload}
        />
      )}
    </div>
  );
}
