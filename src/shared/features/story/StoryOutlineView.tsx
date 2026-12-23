import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  GanttChartSquare,
  History,
  ListTree,
  Network,
  Plus,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import {
  storyService,
  type DueThread,
  type StoryArcDto,
  type StoryWarning,
} from '@/services/story.service';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  SectionHeader,
  SegTabs,
} from '@/shared/ui';
import { ChapterRows } from './ChapterRows';
import { DueThreadsDialog } from './DueThreadsDialog';
import { LinkBoard } from './LinkBoard';
import { StoryActivity, type StoryActivityTarget } from './StoryActivity';
import { StoryDialog, type StoryEdit } from './StoryDialog';
import { ThreadDialog, type ThreadEdit } from './ThreadDialog';
import { StoryFacts } from './StoryFacts';
import { StoryTimeline } from './StoryTimeline';
import { ThreadList } from './ThreadList';

const warningCodes = ['L1', 'L9', 'L10'];

const statusLabel = {
  Planned: 'features.story.planned',
  Active: 'common.status.active',
  Closed: 'features.story.closed',
};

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
  const [due, setDue] = useState<DueThread[] | null>(null);
  const [warnings, setWarnings] = useState<StoryWarning[]>([]);
  const [closing, setClosing] = useState<StoryArcDto | null>(null);
  const [activity, setActivity] = useState<StoryActivityTarget | null>(null);
  const upperRole = role?.toUpperCase();
  const writer = upperRole === 'WRITER';
  const publisher = upperRole === 'PUBLISHER';
  const canEdit = writer || upperRole === 'EDITOR' || upperRole === 'PRODUCER';
  const canAssign = canEdit;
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
  const header = (
    <PageHeader
      as='h2'
      title={t('navigation.seriesHeader.tabs.story')}
      actions={
        role?.toUpperCase() !== 'PUBLISHER' && (
          <SegTabs
            idPrefix='story-view'
            aria-label={t('features.story.links.view')}
            value={view}
            onChange={setView}
            items={[
              { id: 'outline', label: t('features.story.links.outline'), icon: <ListTree /> },
              {
                id: 'timeline',
                label: t('features.story.timeline.tab'),
                icon: <GanttChartSquare />,
              },
              { id: 'links', label: t('features.story.links.board'), icon: <Network /> },
            ]}
          />
        )
      }
    />
  );
  if (view === 'links')
    return (
      <div className='min-w-0 space-y-4 px-4 py-5 text-studio-ink [overflow-wrap:anywhere] md:px-7'>
        {header}
        <div id='story-view-panel-links' role='tabpanel' aria-labelledby='story-view-segtab-links'>
          <LinkBoard seriesId={seriesId} />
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
  if (!outline.data) return <Alert announce>{t('common.loading')}</Alert>;
  const arcs = [...outline.data.arcs].sort((a, b) => a.order - b.order);
  const chapters = [...outline.data.chapters].sort((a, b) => a.chapterNumber - b.chapterNumber);
  if (view === 'timeline')
    return (
      <div className='min-w-0 space-y-4 px-4 py-5 text-studio-ink [overflow-wrap:anywhere] md:px-7'>
        {header}
        <div
          id='story-view-panel-timeline'
          role='tabpanel'
          aria-labelledby='story-view-segtab-timeline'
        >
          <StoryTimeline arcs={arcs} chapters={chapters} />
        </div>
      </div>
    );
  const chapterById = new Map(chapters.map((chapter) => [chapter.id, chapter]));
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
  return (
    <div className='min-w-0 space-y-4 px-4 py-5 text-studio-ink [overflow-wrap:anywhere] md:px-7'>
      {header}
      {warnings.length > 0 && (
        <Alert tone='info'>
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
      )}
      {message && !edit && !threadEdit && !due && (
        <Alert tone='danger' action={response?.status === 409 && refresh}>
          <p>{message}</p>
          {response?.status === 409 && <p>{t('features.story.conflict')}</p>}
        </Alert>
      )}
      <fieldset
        disabled={mutation.isPending}
        className='min-w-0 space-y-4'
        {...(role?.toUpperCase() !== 'PUBLISHER' && {
          id: 'story-view-panel-outline',
          role: 'tabpanel',
          'aria-labelledby': 'story-view-segtab-outline',
        })}
      >
        {!arcs.length ? (
          <EmptyState icon={<BookOpen />} title={t('features.story.empty')} action={create} />
        ) : (
          create
        )}
        {arcs.map((arc, index) => (
          <section key={arc.id} aria-label={arc.title}>
            <Card padding='md' className='min-w-0 space-y-3'>
              <SectionHeader
                level='h3'
                title={arc.title}
                actions={
                  <div className='flex items-center gap-1'>
                    <Badge tone={arc.status === 'Active' ? 'info' : 'neutral'}>
                      {t(statusLabel[arc.status])}
                    </Badge>
                    <Button
                      size='icon'
                      variant='ghost'
                      aria-label={t('features.story.activity.openFor', { title: arc.title })}
                      onClick={() =>
                        setActivity({
                          targetType: 'Arc',
                          targetId: arc.id,
                          title: arc.title,
                          rowVersion: arc.rowVersion,
                        })
                      }
                    >
                      <History size={16} />
                    </Button>
                  </div>
                }
              />
              {arc.goal && (
                <p className='whitespace-pre-line text-sm text-studio-ink-muted'>{arc.goal}</p>
              )}
              {canEdit && (
                <div className='flex flex-wrap gap-2'>
                  <Button size='sm' onClick={() => open({ kind: 'edit', arc })}>
                    {t('features.story.edit')}
                  </Button>
                  {writer &&
                    (arc.status === 'Closed' ? (
                      <Button size='sm' onClick={() => open({ kind: 'reopen', arc })}>
                        {t('features.story.reopen')}
                      </Button>
                    ) : (
                      <Button size='sm' onClick={() => closeArc(arc)}>
                        {t('features.story.close')}
                      </Button>
                    ))}
                  <Button
                    size='icon'
                    aria-label={t('features.story.up', { title: arc.title })}
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp size={16} />
                  </Button>
                  <Button
                    size='icon'
                    aria-label={t('features.story.down', { title: arc.title })}
                    disabled={index === arcs.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown size={16} />
                  </Button>
                </div>
              )}
              <ChapterRows
                chapters={arc.chapterIds.flatMap((id) => chapterById.get(id) ?? [])}
                {...chapterActions}
              />
            </Card>
          </section>
        ))}
        <Card padding='md' className='space-y-3'>
          <SectionHeader level='h3' title={t('features.story.unassigned')} />
          <ChapterRows
            chapters={chapters.filter((chapter) => !chapter.arcIds.length)}
            {...chapterActions}
          />
        </Card>
        {threads.data && (
          <ThreadList
            threads={threads.data}
            writer={writer}
            canEdit={canEdit}
            onEdit={openThread}
            onActivity={(thread) =>
              setActivity({
                targetType: 'Thread',
                targetId: thread.id,
                title: thread.title,
                rowVersion: thread.rowVersion,
              })
            }
            onUnlink={(thread, entryId) =>
              saveThread(() => storyService.linkEntry(seriesId, thread.id, entryId, false))
            }
          />
        )}
        {threads.isError && (
          <Alert tone='danger'>
            {(isAxiosError(threads.error) && threads.error.response?.data?.error) ||
              t('features.story.threads.loadFailed')}
          </Alert>
        )}
        <StoryFacts
          seriesId={seriesId}
          workspaceId={workspaceId}
          role={role}
          writer={canEdit}
          chapters={chapters}
        />
      </fieldset>
      {edit && (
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
