import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { ArrowDown, ArrowUp, BookOpen, ListTree, Network, Plus } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { storyService } from '@/services/story.service';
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
import { LinkBoard } from './LinkBoard';
import { StoryDialog, type StoryEdit } from './StoryDialog';

const statusLabel = {
  Planned: 'features.story.planned',
  Active: 'common.status.active',
  Closed: 'features.story.closed',
};

export default function StoryOutlineView({ role }: { role?: string | null }) {
  const { seriesId = '' } = useParams();
  return <Outline key={seriesId + role} seriesId={seriesId} role={role} />;
}

function Outline({ seriesId, role }: { seriesId: string; role?: string | null }) {
  const { t } = useTranslation();
  const [edit, setEdit] = useState<StoryEdit | null>(null);
  const [view, setView] = useState('outline');
  const writer = role?.toUpperCase() === 'WRITER';
  const canAssign = writer || role?.toUpperCase() === 'PRODUCER';
  const outline = useQuery({
    queryKey: ['story-outline', seriesId],
    queryFn: () => storyService.outline(seriesId),
    enabled: Boolean(seriesId),
  });
  const mutation = useMutation({
    mutationFn: (request: () => Promise<unknown>) => request(),
    retry: false,
    onSuccess: async () => {
      setEdit(null);
      await outline.refetch();
    },
    onError: async (error) => {
      if (isAxiosError(error) && error.response?.status === 409) {
        setEdit(null);
        await outline.refetch();
      }
    },
  });
  const response = isAxiosError<{ error: string }>(mutation.error)
    ? mutation.error.response
    : undefined;
  const message = mutation.error ? response?.data?.error || t('features.story.failed') : undefined;
  const open = (next: StoryEdit) => {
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
  const chapterById = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  const chapterActions = {
    writer,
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
      {message && !edit && (
        <Alert tone='danger' action={response?.status === 409 && refresh}>
          <p>{message}</p>
          {response?.status === 409 && <p>{t('features.story.conflict')}</p>}
        </Alert>
      )}
      <fieldset disabled={mutation.isPending} className='min-w-0 space-y-4'>
        {!arcs.length ? (
          <EmptyState icon={<BookOpen />} title={t('features.story.empty')} action={create} />
        ) : (
          create
        )}
        {arcs.map((arc, index) => (
          <section key={arc.id} aria-label={arc.title}>
            <Card className='min-w-0 space-y-3'>
              <SectionHeader
                level='h3'
                title={arc.title}
                actions={
                  <Badge tone={arc.status === 'Active' ? 'info' : 'neutral'}>
                    {t(statusLabel[arc.status])}
                  </Badge>
                }
              />
              {arc.goal && (
                <p className='whitespace-pre-line text-sm text-studio-ink-muted'>{arc.goal}</p>
              )}
              {writer && (
                <div className='flex flex-wrap gap-2'>
                  <Button size='sm' onClick={() => open({ kind: 'edit', arc })}>
                    {t('features.story.edit')}
                  </Button>
                  {arc.status === 'Closed' ? (
                    <Button size='sm' onClick={() => open({ kind: 'reopen', arc })}>
                      {t('features.story.reopen')}
                    </Button>
                  ) : (
                    <Button
                      size='sm'
                      onClick={() =>
                        mutation.mutate(() => storyService.close(seriesId, arc.id, arc.rowVersion))
                      }
                    >
                      {t('features.story.close')}
                    </Button>
                  )}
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
        <Card className='space-y-3'>
          <SectionHeader level='h3' title={t('features.story.unassigned')} />
          <ChapterRows
            chapters={chapters.filter((chapter) => !chapter.arcIds.length)}
            {...chapterActions}
          />
        </Card>
      </fieldset>
      {edit && (
        <StoryDialog
          seriesId={seriesId}
          edit={edit}
          arcs={arcs}
          busy={mutation.isPending}
          save={mutation.mutate}
          error={message}
          onClose={() => {
            setEdit(null);
            mutation.reset();
          }}
        />
      )}
    </div>
  );
}
