import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookMarked, BookOpen, PenLine, Plus, Route as RouteIcon, Send } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { buildScriptEditorUrl, buildSeriesPath } from '@/app/routePaths';
import { useSeriesDetail } from '@/hooks/queries/useSeries';
import {
  chapterService,
  type ChapterDto,
  type CreateChapterRequest,
} from '@/services/chapter.service';
import {
  seriesCollaborationService,
  type StudioChapterDto,
} from '@/services/seriesCollaboration.service';
import { bibleService } from '@/services/bible.service';
import { storyService, type StoryChapterDto } from '@/services/story.service';
import { useToast } from '@/shared/context/ToastContext';
import { CreateChapterModal } from '@/shared/features/script-list/CreateChapterModal';
import { RenumberChapterModal } from '@/shared/features/script-list/RenumberChapterModal';
import { InlineRetry } from '@/shared/features/needs-you/InlineRetry';
import { MyCollaborationsPanel } from '@/shared/features/series-collaboration/MyCollaborationsPanel';
import { MY_COLLABORATIONS_KEY } from '@/shared/features/series-collaboration/ProposeCollaborationDialog';
import { EditSeriesBasicsDialog } from '@/shared/features/series-header/EditSeriesBasicsDialog';
import { Alert, Button, ButtonLink, IconButton, OverviewLayout, Panel } from '@/shared/ui';

const API_PAGE_SIZE = 100;

// ponytail: trùng bảng trong LinkBoard và ChapterStoryboardBoard, gộp khi hai file đó hết sửa dở.
const bibleCategoryKey: Record<string, string> = {
  Character: 'bible.categories.character',
  Location: 'bible.categories.location',
  Prop: 'bible.categories.prop',
  Terminology: 'bible.categories.terminology',
  StyleRule: 'bible.categories.style',
  PlotFact: 'bible.categories.lore',
};

/** Mọi chương của series: API trả tối đa 100 chương mỗi trang. */
const loadAllChapters = async (seriesId: string): Promise<ChapterDto[]> => {
  const first = await chapterService.getChaptersBySeries(seriesId, 1, API_PAGE_SIZE);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, (first.totalPages ?? 1) - 1) }, (_, i) =>
      chapterService.getChaptersBySeries(seriesId, i + 2, API_PAGE_SIZE),
    ),
  );
  return [first, ...rest]
    .flatMap((page) => page.items)
    .sort((a, b) => a.chapterNumber - b.chapterNumber);
};

const hasScript = (chapter: ChapterDto) => chapter.pagesCount > 0;

/**
 * Chỗ viết tiếp: chương đầu tiên chưa có kịch bản, không có thì chương cuối. Chương đã ở Studio viết
 * tiếp bên Studio nên bỏ qua. API chưa có thời điểm lưu kịch bản gần nhất để chọn theo đó.
 */
const nextToWrite = (chapters: readonly ChapterDto[], inStudio: ReadonlySet<string>) => {
  const own = chapters.filter((chapter) => !inStudio.has(chapter.id));
  return own.find((chapter) => !hasScript(chapter)) ?? own.at(-1);
};

const StudioCell: React.FC<{
  label: string;
  studioUrl: string | null;
  state: StudioChapterDto;
  sending: boolean;
  disabled: boolean;
  onSend: () => void;
}> = ({ label, studioUrl, state, sending, disabled, onSend }) => {
  const { t } = useTranslation();
  const studioChapterId = state.state === 'InStudio' ? state.studioChapterId : null;
  const { data: comments = [], isError } = useQuery({
    queryKey: ['script-comments', studioChapterId],
    queryFn: () => chapterService.getScriptComments(studioChapterId!),
    enabled: Boolean(studioChapterId),
    refetchOnMount: 'always',
  });
  const open = comments.filter((x) => x.status === 'Open' || x.status === 'Reopened').length;

  if (state.state === 'Ready')
    return (
      <Button
        variant='secondary'
        size='sm'
        leadingIcon={<Send aria-hidden='true' />}
        disabled={disabled}
        loading={sending}
        onClick={onSend}
        aria-label={`${t('workspace.collab.mine.sendToStudio')}: ${label}`}
        data-testid={`send-to-studio-${state.chapterNumber}`}
      >
        {t('workspace.collab.mine.sendToStudio')}
      </Button>
    );
  if (!studioUrl) return null;
  const text = isError
    ? t('workspace.writerSeries.studioCommentsError')
    : open > 0
      ? t('workspace.writerSeries.studioComments', { count: open })
      : t('workspace.collab.mine.InStudio');
  return (
    <Link
      to={studioUrl}
      aria-label={`${text}: ${label}`}
      className='focus-ring inline-flex min-h-8 items-center rounded-sm text-sm font-semibold text-studio-accent-text hover:underline'
    >
      {text}
    </Link>
  );
};

/**
 * Tổng quan của một series trong không gian viết riêng (spec V3 §13): Writer tự làm nên không có việc
 * được giao. Danh sách chương là phần chính; cốt truyện, Bible, hợp tác chỉ tóm tắt rồi dẫn tới chỗ làm.
 */
export const WriterPersonalSeriesView: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ChapterDto | null>(null);
  const [editingSeries, setEditingSeries] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const { data: series } = useSeriesDetail(seriesId);
  const chaptersQuery = useQuery({
    queryKey: ['series-chapters', seriesId, 'all'],
    queryFn: () => loadAllChapters(seriesId),
    enabled: Boolean(seriesId),
    // Trình soạn, Cốt truyện không báo cho cache này: quay lại màn thì luôn tải mới.
    refetchOnMount: 'always',
  });
  const outlineQuery = useQuery({
    queryKey: ['story-outline', seriesId],
    queryFn: () => storyService.outline(seriesId),
    enabled: Boolean(seriesId),
    refetchOnMount: 'always',
  });
  const graphQuery = useQuery({
    queryKey: ['story-link-graph', seriesId],
    queryFn: () => storyService.linkGraph(seriesId),
    enabled: Boolean(seriesId),
    refetchOnMount: 'always',
  });
  const bibleQuery = useQuery({
    queryKey: ['series', seriesId, 'bible'],
    queryFn: () => bibleService.getSeriesBible(seriesId),
    enabled: Boolean(seriesId),
    refetchOnMount: 'always',
  });
  const { data: collaborations = [], isSuccess: collaborationsKnown } = useQuery({
    queryKey: MY_COLLABORATIONS_KEY,
    queryFn: () => seriesCollaborationService.mine(),
    retry: false,
  });
  const active = collaborations.find((c) => c.sourceSeriesId === seriesId && c.status === 'Active');
  const studioKey = ['series', seriesId, 'studio-chapters'];
  const studioQuery = useQuery({
    queryKey: studioKey,
    queryFn: () => seriesCollaborationService.studioChapters(seriesId),
    enabled: Boolean(active),
    retry: false,
    refetchOnMount: 'always',
  });

  const chapters = chaptersQuery.data ?? [];
  const studioStates = new Map(
    (active ? (studioQuery.data ?? []) : []).map((state) => [state.chapterId, state]),
  );
  const inStudio = new Set(
    [...studioStates.values()].filter((s) => s.state === 'InStudio').map((s) => s.chapterId),
  );
  // Chưa biết chương nào đã sang Studio thì chưa gợi ý, để nút không đổi đích sau khi tải xong.
  const studioKnown = collaborationsKnown && (!active || studioQuery.isSuccess);
  const next = studioKnown ? nextToWrite(chapters, inStudio) : undefined;
  const arcs = outlineQuery.data?.arcs ?? [];
  const arcTitles = new Map(arcs.map((arc) => [arc.id, arc.title]));
  const story = new Map((outlineQuery.data?.chapters ?? []).map((ch) => [ch.id, ch]));
  const lastNumber = chapters.at(-1)?.chapterNumber ?? 0;
  const lastWritten = chapters.filter(hasScript).at(-1)?.chapterNumber ?? 0;
  const openThreads = (graphQuery.data?.threads ?? []).filter((x) => x.status === 'Open');
  const lateThreads = openThreads.filter(
    (x) =>
      x.plannedPayoffChapter !== null &&
      x.plannedPayoffChapter < lastWritten &&
      !x.beats.some((beat) => beat.beatKind === 'Payoff'),
  );
  const bibleCounts = new Map<string, number>();
  // Đếm theo nhãn: Đạo cụ và Thuật ngữ đang dùng chung một nhãn.
  for (const { category, isActive } of bibleQuery.data?.entries ?? []) {
    if (isActive === false) continue;
    const label = bibleCategoryKey[category] ? t(bibleCategoryKey[category]) : String(category);
    bibleCounts.set(label, (bibleCounts.get(label) ?? 0) + 1);
  }

  const editorUrl = (chapterId: string) =>
    buildScriptEditorUrl(workspaceId, seriesId, { chapterId });
  /** Chương chỉ gửi sang Studio một lần, nên chương đã ở đó phải mở bản ở Studio. */
  const studioUrl = (state?: StudioChapterDto) =>
    state?.state === 'InStudio' && state.studioChapterId && active?.studioSeriesId
      ? buildScriptEditorUrl(active.studioWorkspaceId, active.studioSeriesId, {
          chapterId: state.studioChapterId,
        })
      : null;
  const chapterLabel = (chapter: ChapterDto) =>
    `${t('workspace.collab.chapterLabel', { n: chapter.chapterNumber })}${
      chapter.title ? ` · ${chapter.title}` : ''
    }`;
  const gaps = (chapter: ChapterDto, info?: StoryChapterDto) =>
    [
      !hasScript(chapter) && 'script',
      !chapter.title && 'title',
      info && !info.summary && 'summary',
      info && arcs.length > 0 && info.arcIds.length === 0 && 'arc',
    ]
      .filter((gap): gap is string => Boolean(gap))
      .map((gap) => t(`workspace.writerSeries.gap.${gap}`));

  const refreshChapters = () => {
    for (const queryKey of [
      ['series-chapters', seriesId],
      ['chapters', seriesId],
      ['series', seriesId, 'chapters'],
      studioKey,
      ['story-outline', seriesId],
      ['story-link-graph', seriesId],
      ['me', 'work'],
    ])
      void queryClient.invalidateQueries({ queryKey });
  };
  const createChapter = async (data: CreateChapterRequest) => {
    const created = await chapterService.createChapter(seriesId, data);
    refreshChapters();
    navigate(editorUrl(created.id));
  };
  const send = async (chapter: ChapterDto) => {
    setSendingId(chapter.id);
    setSendError(null);
    try {
      const res = await seriesCollaborationService.sendToStudio(seriesId, chapter.id);
      toast.success(
        t('workspace.collab.mine.sent', {
          n: chapter.chapterNumber,
          version: res.versionNumber,
        }),
      );
    } catch (err) {
      setSendError((err as Error).message);
    } finally {
      await queryClient.invalidateQueries({ queryKey: studioKey });
      setSendingId(null);
    }
  };

  const createButton = (variant: 'primary' | 'secondary') => (
    <Button
      size='sm'
      variant={variant}
      leadingIcon={<Plus aria-hidden='true' />}
      onClick={() => setCreating(true)}
      data-testid='create-chapter-btn'
    >
      {t('workspace.contributorSeries.chapters.create')}
    </Button>
  );
  const retryLabel = t('workspace.contributorSeries.retry');

  return (
    <OverviewLayout
      data-testid='writer-personal-series'
      // Cùng lề với SeriesHeader; cũng giữ đủ chỗ cho hai cột ở màn 1366 có thanh cuộn.
      className='md:px-7 xl:px-7'
      turn={
        series && (
          <div className='flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-1 text-sm text-studio-ink-muted'>
            {series.synopsis ? (
              <p className='whitespace-pre-line' data-testid='series-synopsis'>
                {series.synopsis}
              </p>
            ) : (
              <>
                <p>{t('workspace.writerSeries.noSynopsis')}</p>
                {series.canEditBasics && (
                  <Button
                    size='sm'
                    variant='ghost'
                    onClick={() => setEditingSeries(true)}
                    data-testid='write-synopsis-btn'
                  >
                    {t('workspace.writerSeries.writeSynopsis')}
                  </Button>
                )}
              </>
            )}
          </div>
        )
      }
      main={
        <Panel
          headingLevel='h2'
          icon={BookOpen}
          title={t('workspace.contributorSeries.chapters.title')}
          count={chapters.length || undefined}
          note={
            chapters.length > 0
              ? t('workspace.writerSeries.scriptPages', {
                  count: chapters.reduce((sum, chapter) => sum + chapter.pagesCount, 0),
                })
              : undefined
          }
          headerClassName='flex-wrap'
          actions={
            chapters.length > 0 && (
              <div className='flex flex-wrap gap-2'>
                {createButton(next || !studioKnown ? 'secondary' : 'primary')}
                {next && (
                  <ButtonLink
                    to={editorUrl(next.id)}
                    size='sm'
                    variant='primary'
                    leadingIcon={<PenLine aria-hidden='true' />}
                    data-testid='continue-writing-btn'
                  >
                    {t(
                      hasScript(next)
                        ? 'workspace.writerSeries.continue'
                        : 'workspace.writerSeries.start',
                      { n: next.chapterNumber },
                    )}
                  </ButtonLink>
                )}
              </div>
            )
          }
          loading={chaptersQuery.isPending}
          data-testid='panel-chapters'
        >
          {sendError && (
            <Alert tone='warning' className='mb-3'>
              {sendError}
            </Alert>
          )}
          {active && studioQuery.isError && (
            <InlineRetry
              block
              message={studioQuery.error.message}
              onRetry={() => void studioQuery.refetch()}
              retryLabel={retryLabel}
            />
          )}
          {chaptersQuery.isError ? (
            <InlineRetry
              block
              message={t('workspace.contributorSeries.chapters.error')}
              onRetry={() => void chaptersQuery.refetch()}
              retryLabel={retryLabel}
            />
          ) : chapters.length === 0 ? (
            <div className='space-y-4 py-4' data-testid='writer-series-start'>
              <div className='space-y-1'>
                <p className='text-base font-semibold text-studio-ink'>
                  {t('workspace.writerSeries.emptyTitle')}
                </p>
                <p className='max-w-prose text-sm text-studio-ink-muted'>
                  {t('workspace.writerSeries.emptyDesc')}
                </p>
              </div>
              {createButton('primary')}
            </div>
          ) : (
            <ul className='divide-y divide-studio-line-soft'>
              {chapters.map((chapter) => {
                const label = chapterLabel(chapter);
                const info = story.get(chapter.id);
                const missing = gaps(chapter, info);
                const state = studioStates.get(chapter.id);
                const openUrl = studioUrl(state) ?? editorUrl(chapter.id);
                return (
                  <li
                    key={chapter.id}
                    className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0'
                    data-testid={`chapter-row-${chapter.id}`}
                  >
                    <div className='min-w-0 flex-1 basis-56 space-y-0.5'>
                      <Link
                        to={openUrl}
                        className='focus-ring rounded-sm font-semibold text-studio-ink hover:underline'
                      >
                        {label}
                      </Link>
                      <p className='text-xs text-studio-ink-subtle'>
                        {[
                          t('workspace.writerSeries.pages', {
                            done: chapter.pagesCount,
                            target: chapter.targetPageCount ?? 20,
                          }),
                          ...(info?.arcIds.map((id) => arcTitles.get(id)) ?? []),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      {missing.length > 0 && (
                        <p className='text-xs text-studio-ink-muted'>
                          {t('workspace.writerSeries.missing', { items: missing.join(', ') })}
                        </p>
                      )}
                    </div>
                    <div className='flex flex-wrap items-center gap-2'>
                      {active && state && (
                        <div data-testid={`studio-chapter-state-${chapter.chapterNumber}`}>
                          <StudioCell
                            label={label}
                            studioUrl={studioUrl(state)}
                            state={state}
                            sending={sendingId === chapter.id}
                            disabled={sendingId !== null}
                            onSend={() => void send(chapter)}
                          />
                        </div>
                      )}
                      <ButtonLink
                        to={openUrl}
                        size='sm'
                        variant='ghost'
                        aria-label={`${t('workspace.writerSeries.open')}: ${label}`}
                        data-testid={`chapter-action-${chapter.id}`}
                      >
                        {t('workspace.writerSeries.open')}
                      </ButtonLink>
                      <IconButton
                        size='sm'
                        icon={<PenLine aria-hidden='true' />}
                        aria-label={`${t('features.scriptList.renumber.editButton')}: ${label}`}
                        title={t('features.scriptList.renumber.editButton')}
                        onClick={() => setEditing(chapter)}
                        data-testid={`chapter-edit-${chapter.id}`}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      }
      aside={
        <>
          <Panel
            headingLevel='h2'
            emphasis='quiet'
            icon={RouteIcon}
            title={t('navigation.seriesHeader.tabs.story')}
            loading={graphQuery.isPending}
            skeletonRows={2}
            data-testid='series-story-summary'
            actions={
              <ButtonLink
                to={buildSeriesPath(workspaceId, seriesId, 'story')}
                size='sm'
                variant='ghost'
                aria-label={t('workspace.writerSeries.openStory')}
              >
                {t('workspace.writerSeries.view')}
              </ButtonLink>
            }
          >
            {graphQuery.isError || outlineQuery.isError ? (
              <InlineRetry
                block
                message={t('workspace.writerSeries.storyError')}
                onRetry={() => {
                  void graphQuery.refetch();
                  void outlineQuery.refetch();
                }}
                retryLabel={retryLabel}
              />
            ) : (
              <div className='space-y-1 text-sm text-studio-ink'>
                <p>
                  {graphQuery.data?.arcs.length || graphQuery.data?.threads.length
                    ? t('workspace.writerSeries.storyCounts', {
                        arcs: graphQuery.data.arcs.length,
                        threads: graphQuery.data.threads.length,
                        open: openThreads.length,
                      })
                    : t('workspace.writerSeries.storyEmpty')}
                </p>
                {lateThreads.length > 0 && (
                  <p className='text-studio-ink-muted'>
                    {t('workspace.writerSeries.lateThreads', {
                      titles: lateThreads.map((x) => x.title).join(', '),
                    })}
                  </p>
                )}
              </div>
            )}
          </Panel>
          <Panel
            headingLevel='h2'
            emphasis='quiet'
            icon={BookMarked}
            title={t('navigation.nav.items.bible')}
            loading={bibleQuery.isPending}
            skeletonRows={2}
            data-testid='series-bible-summary'
            actions={
              <ButtonLink
                to={buildSeriesPath(workspaceId, seriesId, 'bible')}
                size='sm'
                variant='ghost'
                aria-label={t('workspace.writerSeries.openBible')}
              >
                {t('workspace.writerSeries.view')}
              </ButtonLink>
            }
          >
            {bibleQuery.isError ? (
              <InlineRetry
                block
                message={t('workspace.writerSeries.bibleError')}
                onRetry={() => void bibleQuery.refetch()}
                retryLabel={retryLabel}
              />
            ) : bibleCounts.size === 0 ? (
              <p className='text-sm text-studio-ink'>{t('workspace.writerSeries.bibleEmpty')}</p>
            ) : (
              <ul className='space-y-1 text-sm text-studio-ink'>
                {[...bibleCounts].map(([label, count]) => (
                  <li key={label} className='flex justify-between gap-3'>
                    <span>{label}</span>
                    <span className='tabular-nums'>{count}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <MyCollaborationsPanel seriesId={seriesId} canPropose={chapters.some(hasScript)} />
        </>
      }
    >
      <CreateChapterModal
        isOpen={creating}
        onClose={() => setCreating(false)}
        nextChapterNumber={Math.floor(lastNumber) + 1}
        onCreateChapter={createChapter}
        onShowToast={(title, desc) => toast.showToast(title, desc)}
      />
      <RenumberChapterModal
        chapter={editing}
        withTitle
        onClose={() => setEditing(null)}
        onRenumbered={refreshChapters}
        onConflict={refreshChapters}
      />
      {series && editingSeries && (
        <EditSeriesBasicsDialog
          series={series}
          isOpen
          allowCover={false}
          onClose={() => setEditingSeries(false)}
        />
      )}
    </OverviewLayout>
  );
};
