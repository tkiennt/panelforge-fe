import { formatWorkDeadline } from '@/shared/lib/workDisplay';
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, FileText, History } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { chapterService, type ChapterDto } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import { pipelineService, type PipelineStageDto } from '@/services/pipeline.service';
import { assignmentService } from '@/services/assignment.service';
import { authService } from '@/services/auth.service';
import {
  buildArtistDeskUrl,
  buildRoleChapterReaderUrl,
  buildScriptEditorUrl,
  buildSeriesPath,
} from '@/app/routePaths';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { StageTaskDto, TaskGridDto } from '@/types';
import { PageHeader } from '@/shared/ui/Surface';
import { SegTabPanel, SegTabs, type SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { PhasePill } from '@/shared/ui/dashboard/PhasePill';
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import {
  ChapterStageStepper,
  buildChapterStageSteps,
  stageLabel,
  type StepperStage,
} from '@/shared/features/production/ChapterStageStepper';
import { ChapterCardList } from '@/shared/features/production/ChapterCardList';
import { ChapterHistoryDrawer } from '@/shared/features/production/ChapterHistoryDrawer';
import { PipelineTab } from '@/shared/features/production/PipelineTab';
import {
  isChapterLocked,
  resolveChapterPhase,
} from '@/shared/features/production/chapterPhaseUtils';
import { resolveApprovalGateStages } from '@/shared/features/production/pipelineStages';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';
import { getArtistStageKind } from '@/roles/artist/utils/artistStage';
import { LettererChangeRequestList } from '@/roles/letterer/components/LettererChangeRequestList';
import { useLettererChangeRequests } from '@/roles/letterer/hooks/useLettererChangeRequests';
import {
  classifyLetterTask,
  LETTER_STATE_ORDER as STATE_ORDER,
  LETTER_STATE_TONE as STATE_TONE,
  resolveLetterStageIds,
  type LetterPageState,
} from '@/roles/letterer/lib/letterPageState';
import { LettererScriptTab } from '@/roles/letterer/views/production/LettererScriptTab';

export type ProductionRole = 'ARTIST' | 'WRITER';

type RoleTab = 'work' | 'script' | 'pipe';

const errorText = (err: unknown) => (err instanceof Error ? err.message : undefined);

const OPEN_STATUSES = new Set(['Assigned', 'InProgress', 'ReworkRequired']);

/** Công đoạn của vai: Artist = Pencil/Ink/Color (không có Letter), Writer = công đoạn kịch bản. */
const isRoleStage = (
  role: ProductionRole,
  stage: Pick<PipelineStageDto, 'name' | 'slug'> & { allowedRole?: string | null },
) => {
  if (role === 'WRITER') return String(stage.allowedRole ?? '').toLowerCase() === 'writer';
  const kind = getArtistStageKind(stage);
  return kind === 'pencil' || kind === 'ink' || kind === 'color';
};

const isRoleLot = (role: ProductionRole, lot: { assignedRole: string; stageName: string }) => {
  const assigned = String(lot.assignedRole || '').toUpperCase();
  if (role === 'WRITER') return assigned === 'WRITER';
  if (assigned === 'LETTERER') return false;
  const kind = getArtistStageKind({ name: lot.stageName, slug: '' });
  return assigned === 'ARTIST' || kind === 'pencil' || kind === 'ink' || kind === 'color';
};

/**
 * Màn "Sản xuất chương" của Artist và Writer, cùng bố cục với màn của Letterer (L04):
 * thẻ chương → stepper công đoạn → việc của bạn theo trang + yêu cầu sửa. Bàn làm việc giữ nguyên.
 */
export const RoleChapterProductionView: React.FC<{ role: ProductionRole }> = ({ role }) => {
  const { t, lang } = useTranslation();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const isArtist = role === 'ARTIST';
  const rk = isArtist ? 'artist' : 'writer';

  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => authService.getMe(),
    staleTime: 5 * 60 * 1000,
  });
  const seriesQuery = useQuery({
    queryKey: ['series', seriesId],
    queryFn: () => seriesService.getSeriesById(seriesId),
    enabled: Boolean(seriesId),
  });
  const chaptersQuery = useQuery({
    queryKey: ['chapters', seriesId],
    queryFn: () => chapterService.getChaptersBySeries(seriesId, 1, 100),
    enabled: Boolean(seriesId),
  });
  const progressQuery = useQuery({
    queryKey: ['series-progress', seriesId],
    queryFn: () => seriesService.getSeriesProgress(seriesId),
    enabled: Boolean(seriesId),
  });
  const pipelineQuery = useQuery({
    queryKey: ['series-pipeline', seriesId],
    queryFn: () => pipelineService.getSeriesPipeline(seriesId),
    enabled: Boolean(seriesId),
  });
  const lotsQuery = useQuery({
    queryKey: [`${rk}-series-lots`, workspaceId, seriesId],
    queryFn: () =>
      assignmentService.getMyTaskLots(workspaceId, { seriesId, includeCompleted: true }),
    enabled: Boolean(workspaceId && seriesId),
    staleTime: 30 * 1000,
  });

  const chapters: ChapterDto[] = useMemo(() => {
    const data = chaptersQuery.data;
    if (!data) return [];
    if (Array.isArray(data)) return data;
    return (data as { items?: ChapterDto[] }).items ?? [];
  }, [chaptersQuery.data]);

  const { activeChapters, publishedChapters } = useMemo(() => {
    const sorted = [...chapters].sort((a, b) => a.chapterNumber - b.chapterNumber);
    return {
      activeChapters: sorted.filter((c) => resolveChapterPhase(c.status) !== 'published'),
      publishedChapters: sorted.filter((c) => resolveChapterPhase(c.status) === 'published'),
    };
  }, [chapters]);
  const visibleChapters = useMemo(
    () => [...activeChapters, ...publishedChapters],
    [activeChapters, publishedChapters],
  );

  const countsByChapter = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const lot of lotsQuery.data ?? []) {
      if (lot.seriesId !== seriesId || !isRoleLot(role, lot)) continue;
      const open = lot.tasks.filter((task) => OPEN_STATUSES.has(task.status)).length;
      if (open > 0) counts[lot.chapterId] = (counts[lot.chapterId] ?? 0) + open;
    }
    return counts;
  }, [lotsQuery.data, seriesId, role]);

  const defaultChapter = useMemo(() => {
    const withWork = activeChapters.find((c) => (countsByChapter[c.id] ?? 0) > 0);
    if (withWork) return withWork;
    const wantedPhase: ChapterProductionPhase = isArtist ? 'production' : 'preProduction';
    return (
      activeChapters.find((c) => resolveChapterPhase(c.status) === wantedPhase) ??
      visibleChapters[0] ??
      null
    );
  }, [activeChapters, visibleChapters, countsByChapter, isArtist]);

  const chapterParam = searchParams.get('chapter') ?? searchParams.get('chapterId');
  const selectedChapter = useMemo(
    () => visibleChapters.find((c) => c.id === chapterParam) ?? defaultChapter,
    [visibleChapters, chapterParam, defaultChapter],
  );
  const phase = selectedChapter ? resolveChapterPhase(selectedChapter.status) : 'preProduction';

  const tabItems: SegTabItem[] = useMemo(
    () => [
      {
        id: 'work',
        label: isArtist
          ? t('production.roleProduction.tabs.draw', 'Vẽ')
          : t('production.roleProduction.tabs.write', 'Viết kịch bản'),
      },
      ...(isArtist
        ? [{ id: 'script', label: t('production.lettererProduction.tabs.script', 'Kịch bản') }]
        : []),
      { id: 'pipe', label: t('production.lettererProduction.tabs.pipe', 'Tiến độ chương') },
    ],
    [isArtist, t],
  );
  const tabParam = searchParams.get('tab');
  const activeTab: RoleTab = tabItems.some((item) => item.id === tabParam)
    ? (tabParam as RoleTab)
    : 'work';

  useEffect(() => {
    if (!selectedChapter || searchParams.get('chapter') === selectedChapter.id) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('chapter', selectedChapter.id);
        return next;
      },
      { replace: true },
    );
  }, [selectedChapter, searchParams, setSearchParams]);

  const taskGridQuery = useQuery({
    queryKey: ['task-grid', selectedChapter?.id],
    queryFn: () => assignmentService.getTaskGrid(selectedChapter?.id ?? ''),
    enabled: Boolean(selectedChapter?.id) && phase !== 'preProduction',
  });
  const taskGrid: TaskGridDto | null = taskGridQuery.data ?? null;
  const pipelineStages = useMemo(() => pipelineQuery.data?.stages ?? [], [pipelineQuery.data]);

  const gateStageId = useMemo(() => {
    if (pipelineStages.length === 0) return null;
    return resolveApprovalGateStages(pipelineStages, [taskGrid])[0]?.id ?? null;
  }, [pipelineStages, taskGrid]);

  const letterStageIds = useMemo(
    () => resolveLetterStageIds(pipelineStages, taskGrid?.stages),
    [pipelineStages, taskGrid?.stages],
  );

  const roleStageIds = useMemo(() => {
    const byId = new Map(pipelineStages.map((s) => [s.id, s]));
    const source = taskGrid?.stages ?? pipelineStages;
    return source
      .filter((s) => {
        const base = byId.get(s.id);
        return isRoleStage(role, {
          name: s.name,
          slug: base?.slug ?? '',
          allowedRole: s.allowedRole ?? base?.allowedRole ?? null,
        });
      })
      .map((s) => s.id);
  }, [pipelineStages, taskGrid?.stages, role]);

  const stepperStages: StepperStage[] = useMemo(() => {
    const gridStages = taskGrid?.stages;
    const source =
      gridStages && gridStages.length > 0
        ? gridStages.filter((s) => s.isEnabled !== false)
        : pipelineStages.filter(
            (s) =>
              s.isEnabled !== false &&
              !s.isTerminal &&
              String(s.allowedRole ?? '').toLowerCase() !== 'writer',
          );
    return [...source]
      .sort((a, b) => a.stageOrder - b.stageOrder)
      .map((s) => ({ id: s.id, name: s.name, isParallel: letterStageIds.includes(s.id) }));
  }, [taskGrid?.stages, pipelineStages, letterStageIds]);

  const progressByChapter = useMemo(
    () => new Map((progressQuery.data?.chapters ?? []).map((c) => [c.chapterId, c])),
    [progressQuery.data],
  );

  const stageOrderById = useMemo(
    () => new Map((taskGrid?.stages ?? []).map((s) => [s.id, s.stageOrder])),
    [taskGrid?.stages],
  );
  const myTasks: StageTaskDto[] = useMemo(() => {
    const me = meQuery.data?.id;
    if (!me) return [];
    return (taskGrid?.tasks ?? []).filter(
      (task) => roleStageIds.includes(task.pipelineStageId) && task.assigneeUserId === me,
    );
  }, [taskGrid?.tasks, roleStageIds, meQuery.data?.id]);

  /** Mỗi trang lấy ô của bạn ở công đoạn sớm nhất chưa duyệt (Pencil trước Ink trước Color). */
  const pageStates = useMemo(() => {
    const pages = [...(taskGrid?.pages ?? [])].sort((a, b) => a.pageNumber - b.pageNumber);
    return pages.map((page) => {
      const mine = myTasks
        .filter((task) => task.pageId === page.id && task.status !== 'Cancelled')
        .sort(
          (a, b) =>
            (stageOrderById.get(a.pipelineStageId) ?? 0) -
            (stageOrderById.get(b.pipelineStageId) ?? 0),
        );
      const current = mine.find((task) => task.status !== 'Approved') ?? mine[mine.length - 1];
      return {
        pageNumber: page.pageNumber,
        state: current ? classifyLetterTask(current) : null,
        isMine: Boolean(current),
      };
    });
  }, [taskGrid?.pages, myTasks, stageOrderById]);

  const pagesByState = useMemo(() => {
    const map = new Map<LetterPageState, number[]>(STATE_ORDER.map((s) => [s, []]));
    for (const p of pageStates) {
      if (p.isMine && p.state) map.get(p.state)?.push(p.pageNumber);
    }
    return map;
  }, [pageStates]);

  const changeRequests = useLettererChangeRequests({
    chapterId: selectedChapter?.id ?? '',
    currentUserId: meQuery.data?.id,
    taskGrid,
    letterStageIds: roleStageIds,
    myTasks,
    enabled: Boolean(selectedChapter) && (isArtist ? phase === 'production' : true),
    layer: isArtist ? 'Artwork' : null,
    cacheScope: rk,
  });

  const setParams = (patch: Record<string, string>) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) next.set(k, v);
      return next;
    });

  const myWorkUrl = buildSeriesPath(workspaceId, seriesId, 'my-work');
  const seriesTitle = seriesQuery.data?.title ?? '';

  const deskUrl = (page?: number | null) =>
    isArtist
      ? buildArtistDeskUrl(workspaceId, seriesId, {
          chapterId: selectedChapter?.id,
          page: page ?? undefined,
        })
      : buildScriptEditorUrl(workspaceId, seriesId, { chapterId: selectedChapter?.id });

  const header = (
    <PageHeader
      title={t('production.title', 'Sản xuất chương')}
      description={
        seriesTitle
          ? isArtist
            ? t(
                'production.roleProduction.artistSubtitle',
                { series: seriesTitle },
                `${seriesTitle} · phác thảo, đi nét và tô màu theo từng trang`,
              )
            : t(
                'production.roleProduction.writerSubtitle',
                { series: seriesTitle },
                `${seriesTitle} · viết và hoàn thiện kịch bản từng chương`,
              )
          : undefined
      }
    />
  );

  if (seriesQuery.isLoading || chaptersQuery.isLoading) {
    return (
      <div
        className='space-y-4 px-7 pb-10 pt-5 max-md:p-4'
        data-testid={`${rk}-production-loading`}
      >
        {header}
        <div className='grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4'>
          <Skeleton className='h-28 rounded-xl' />
          <Skeleton className='h-28 rounded-xl' />
          <Skeleton className='h-28 rounded-xl' />
        </div>
        <Skeleton className='h-64 w-full rounded-2xl' />
      </div>
    );
  }

  const frameError = seriesQuery.isError
    ? seriesQuery
    : chaptersQuery.isError
      ? chaptersQuery
      : null;
  if (frameError) {
    return (
      <div className='space-y-4 px-7 pb-10 pt-5 max-md:p-4'>
        {header}
        <Alert
          tone='danger'
          title={t('production.errorLoadingTitle', 'Không thể tải thông tin sản xuất')}
          action={
            <Button size='sm' variant='secondary' onClick={() => void frameError.refetch()}>
              {t('production.retry', 'Thử lại')}
            </Button>
          }
        >
          {errorText(frameError.error)}
        </Alert>
      </div>
    );
  }

  if (visibleChapters.length === 0) {
    return (
      <div className='space-y-4 px-7 pb-10 pt-5 max-md:p-4'>
        {header}
        <EmptyState
          title={t('production.roleProduction.noChapters', 'Series chưa có chương nào.')}
          action={
            <Button size='sm' variant='primary' onClick={() => navigate(myWorkUrl)}>
              {t('production.lettererProduction.backToMyWork', 'Về Việc của tôi')}
            </Button>
          }
        />
      </div>
    );
  }

  const stateLabel: Record<LetterPageState, string> = {
    fix: t('production.lettererLetter.state.fix', 'Cần sửa'),
    doing: t('production.lettererLetter.state.doing', 'Đang làm'),
    ready: t('production.lettererLetter.state.ready', 'Làm được'),
    review: t('production.lettererLetter.state.review', 'Chờ duyệt'),
    done: t('production.lettererLetter.state.done', 'Đã duyệt'),
    locked: t('production.lettererLetter.state.locked', 'Đang khoá'),
  };

  const firstPage =
    pagesByState.get('fix')?.[0] ??
    pagesByState.get('doing')?.[0] ??
    pagesByState.get('ready')?.[0];
  const fixPages = pagesByState.get('fix') ?? [];
  const pendingCount = selectedChapter ? (countsByChapter[selectedChapter.id] ?? 0) : 0;

  const renderArtistWork = (chapter: ChapterDto) => {
    if (phase === 'preProduction') {
      return (
        <EmptyState
          title={t(
            'production.pipelineTab.notStarted',
            { n: chapter.chapterNumber },
            `Chương ${chapter.chapterNumber} chưa bắt đầu sản xuất.`,
          )}
        />
      );
    }
    if (taskGridQuery.isLoading || meQuery.isLoading) {
      return <Skeleton className='h-56 w-full rounded-xl' />;
    }
    if (taskGridQuery.isError || meQuery.isError) {
      return (
        <Alert
          tone='danger'
          title={t('production.pipelineTab.gridError', 'Không tải được lưới công đoạn')}
          action={
            <Button
              size='sm'
              variant='secondary'
              onClick={() =>
                void (taskGridQuery.isError ? taskGridQuery.refetch() : meQuery.refetch())
              }
            >
              {t('production.retry', 'Thử lại')}
            </Button>
          }
        />
      );
    }
    return (
      <>
        {myTasks.length === 0 ? (
          <p className='text-xs text-studio-ink-subtle'>
            {t(
              'production.lettererLetter.noPagesAssigned',
              'Bạn chưa được giao trang nào ở chương này.',
            )}
          </p>
        ) : (
          <ul className='flex flex-wrap gap-x-4 gap-y-2 border-y border-studio-line-soft py-2.5'>
            {STATE_ORDER.map((state) => {
              const count = pagesByState.get(state)?.length ?? 0;
              return (
                <li key={state} className='flex items-center gap-1.5 text-xs text-studio-ink-muted'>
                  <span
                    className={cn(
                      'size-2 shrink-0 rounded-full',
                      toneTokens[count ? STATE_TONE[state] : 'todo'].dot,
                    )}
                    aria-hidden='true'
                  />
                  {stateLabel[state]}
                  <strong className='tabular-nums text-studio-ink'>{count}</strong>
                </li>
              );
            })}
          </ul>
        )}
        <div className='space-y-2'>
          <p className='text-xs text-studio-ink-subtle'>
            {t('production.roleProduction.stripHint', 'Bấm một trang để mở bàn vẽ tại trang đó')}
          </p>
          <div className='grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-2'>
            {pageStates.map((p) => {
              const label = !p.state
                ? t('production.roleProduction.noTask', 'Không có việc của bạn')
                : stateLabel[p.state];
              const canOpen = p.isMine && p.state !== null && p.state !== 'locked';
              const title = t(
                'production.lettererLetter.pageTitle',
                { page: p.pageNumber, state: label },
                `Trang ${p.pageNumber} · ${label}`,
              );
              return (
                <button
                  key={p.pageNumber}
                  type='button'
                  disabled={!canOpen}
                  title={title}
                  aria-label={title}
                  onClick={() => navigate(deskUrl(p.pageNumber))}
                  className={cn(
                    'flex min-w-0 flex-col items-start gap-2 rounded-lg border p-2.5 text-left text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500',
                    p.pageNumber === firstPage
                      ? 'border-studio-accent-border bg-studio-accent-soft'
                      : 'border-studio-line-soft bg-studio-paper-pure',
                    canOpen
                      ? 'cursor-pointer hover:border-orange-400 hover:bg-studio-accent-soft'
                      : 'border-dashed bg-studio-paper-warm',
                  )}
                >
                  <span className='flex w-full items-center gap-1.5 font-semibold text-studio-ink'>
                    <FileText
                      className='size-3.5 shrink-0 text-studio-ink-subtle'
                      aria-hidden='true'
                    />
                    {t('production.lettererDesk.pageHeading', { page: p.pageNumber })}
                    {canOpen && (
                      <ArrowRight
                        className='ml-auto size-3.5 shrink-0 text-studio-ink-subtle'
                        aria-hidden='true'
                      />
                    )}
                  </span>
                  <span className='text-studio-ink-muted'>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </>
    );
  };

  const renderWriterWork = (chapter: ChapterDto) => {
    const frozen = Boolean(chapter.isScriptFrozen) || chapter.scriptStatus === 'Frozen';
    const cells = [
      {
        key: 'script',
        tone: frozen ? 'ok' : 'doing',
        label: t('production.roleProduction.writer.scriptState', 'Kịch bản'),
        value: frozen
          ? t('production.roleProduction.writer.frozen', 'Đã khoá')
          : t('production.roleProduction.writer.draft', 'Đang viết'),
      },
      {
        key: 'scenes',
        tone: 'brand',
        label: t('production.roleProduction.writer.scenes', 'Phân cảnh'),
        value: String(chapter.scenesCount ?? 0),
      },
      {
        key: 'pages',
        tone: 'muted',
        label: t('production.roleProduction.writer.pages', 'Trang'),
        value: String(chapter.pagesCount ?? 0),
      },
      {
        key: 'fix',
        tone: 'bad',
        label: t('production.lettererLetter.state.fix', 'Cần sửa'),
        value: String(changeRequests.items.filter((i) => i.state === 'open').length),
      },
    ] as const;
    return (
      <>
        <ul className='flex flex-wrap gap-x-4 gap-y-2 border-y border-studio-line-soft py-2.5'>
          {cells.map((cell) => (
            <li key={cell.key} className='flex items-center gap-1.5 text-xs text-studio-ink-muted'>
              <span
                className={cn('size-2 shrink-0 rounded-full', toneTokens[cell.tone].dot)}
                aria-hidden='true'
              />
              {cell.label}
              <strong className='tabular-nums text-studio-ink'>{cell.value}</strong>
            </li>
          ))}
        </ul>
        <div className='flex flex-wrap gap-2'>
          <Button
            size='sm'
            variant='secondary'
            onClick={() =>
              navigate(buildRoleChapterReaderUrl('writer', workspaceId, seriesId, chapter.id))
            }
          >
            {t('production.roleProduction.writer.read', 'Đọc chương')}
          </Button>
          <Button
            size='sm'
            variant='secondary'
            onClick={() => navigate(`${myWorkUrl}?view=feedback`)}
          >
            {t('navigation.menu.writerRevisionRequests')}
          </Button>
        </div>
      </>
    );
  };

  const renderWork = (chapter: ChapterDto) => {
    const canOpenDesk = isArtist ? phase === 'production' && firstPage != null : true;
    return (
      <div className='grid grid-cols-1 items-start gap-4 min-[1101px]:grid-cols-[minmax(0,1fr)_18rem]'>
        <section className='space-y-4 rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-4'>
          <div className='flex flex-wrap items-start justify-between gap-3'>
            <div>
              <h3 className='text-sm font-bold text-studio-ink'>
                {isArtist
                  ? t(
                      'production.roleProduction.artistTitle',
                      { n: chapter.chapterNumber },
                      `Vẽ Ch.${chapter.chapterNumber}`,
                    )
                  : t(
                      'production.roleProduction.writerTitle',
                      { n: chapter.chapterNumber },
                      `Kịch bản Ch.${chapter.chapterNumber}`,
                    )}
              </h3>
              <p className='mt-0.5 text-xs text-studio-ink-subtle'>
                {isArtist
                  ? t(
                      'production.roleProduction.artistHint',
                      'Pencil → Ink → Color; chèn chữ do Letterer làm ở bàn chữ riêng',
                    )
                  : t(
                      'production.roleProduction.writerHint',
                      'khoá kịch bản để chương được chuyển sang sản xuất',
                    )}
              </p>
            </div>
            {canOpenDesk && (
              <Button
                size='sm'
                variant='primary'
                trailingIcon={<ArrowRight className='size-4' aria-hidden='true' />}
                onClick={() => navigate(deskUrl(firstPage ?? null))}
              >
                {isArtist
                  ? t(
                      'production.roleProduction.openArtistDesk',
                      { page: firstPage ?? 1 },
                      `Mở bàn vẽ · Trang ${firstPage ?? 1}`,
                    )
                  : t('production.roleProduction.openScriptEditor', 'Mở soạn kịch bản')}
              </Button>
            )}
          </div>
          {isArtist ? renderArtistWork(chapter) : renderWriterWork(chapter)}
        </section>

        <section className='space-y-3 rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-4'>
          <h3 className='text-sm font-bold text-studio-ink'>
            {t('production.lettererLetter.crTitle', 'Yêu cầu sửa cho bạn')}
          </h3>
          {changeRequests.query.isLoading ? (
            <Skeleton className='h-16 w-full rounded-lg' />
          ) : changeRequests.query.isError ? (
            <Alert
              tone='danger'
              title={t('production.lettererLetter.crError', 'Không tải được yêu cầu sửa')}
              action={
                <Button
                  size='sm'
                  variant='secondary'
                  onClick={() => void changeRequests.query.refetch()}
                >
                  {t('production.retry', 'Thử lại')}
                </Button>
              }
            >
              {errorText(changeRequests.query.error)}
            </Alert>
          ) : (
            <LettererChangeRequestList
              items={changeRequests.items}
              onOpenPage={(page) => navigate(deskUrl(page))}
              onObject={changeRequests.objectChangeRequest}
              emptyText={
                fixPages.length > 0
                  ? t(
                      'production.lettererLetter.fixWithoutNotes',
                      'Có trang cần sửa. Chưa có ghi chú sửa được gửi kèm.',
                    )
                  : undefined
              }
            />
          )}
        </section>
      </div>
    );
  };

  return (
    <div className='space-y-5 px-7 pb-10 pt-5 max-md:p-4' data-testid={`${rk}-chapter-production`}>
      {header}

      <ChapterCardList
        activeChapters={activeChapters}
        publishedChapters={publishedChapters}
        selectedChapter={selectedChapter}
        seriesProgressChapters={progressQuery.data?.chapters}
        countsByChapter={countsByChapter}
        onSelectChapter={(ch) => setParams({ chapter: ch.id })}
        onSelectPublishedChapter={(id) => setParams({ chapter: id })}
        formatPendingLabel={(count) =>
          t('production.lettererProduction.myWorkCount', { count }, `Việc của bạn: ${count}`)
        }
        renderCardDetail={(ch) => {
          const chPhase = resolveChapterPhase(ch.status);
          if (progressQuery.isLoading) return <Skeleton className='h-3 w-24 rounded' />;
          if (progressQuery.isError && chPhase === 'production') return null;
          const fromGrid =
            ch.id === selectedChapter?.id && chPhase === 'production' && taskGrid
              ? buildChapterStageSteps(
                  {
                    phase: chPhase,
                    isScriptFrozen: true,
                    stages: stepperStages,
                    gateStageId,
                    tasks: taskGrid.tasks ?? [],
                  },
                  t,
                  lang,
                ).find((step) => step.state === 'current')?.label
              : undefined;
          return (
            <div className='truncate text-xs text-studio-ink-subtle'>
              {t('production.lettererProduction.currentStage', 'Đang:')}{' '}
              <strong className='font-semibold text-studio-ink'>
                {fromGrid ??
                  stageLabel(chPhase, progressByChapter.get(ch.id)?.stages, t, false, lang)}
              </strong>
            </div>
          );
        }}
      />

      {selectedChapter && (
        <section className='min-w-0 space-y-4 rounded-2xl border border-studio-line-soft/80 bg-studio-paper-pure p-4 shadow-xs sm:p-5'>
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div className='flex min-w-0 flex-wrap items-center gap-2.5'>
              <h2 className='text-lg font-bold text-studio-ink'>
                Ch.{selectedChapter.chapterNumber} ·{' '}
                {selectedChapter.title ||
                  t(
                    'production.chapterCards.defaultChapterTitle',
                    { number: selectedChapter.chapterNumber },
                    `Chương ${selectedChapter.chapterNumber}`,
                  )}
              </h2>
              <PhasePill chapterStatus={selectedChapter.status} />
              <span className='text-xs text-studio-ink-subtle'>
                {t(
                  'production.totalPages',
                  { count: selectedChapter.pagesCount ?? 0 },
                  `${selectedChapter.pagesCount ?? 0} trang`,
                )}
                {selectedChapter.targetReleaseDate &&
                  ` · ${t(
                    'production.dueDate',
                    { date: formatWorkDeadline(selectedChapter.targetReleaseDate, lang) },
                    `Hạn ${formatWorkDeadline(selectedChapter.targetReleaseDate, lang)}`,
                  )}`}
              </span>
            </div>
            {visibleChapters.length === 1 && pendingCount > 0 && (
              <span className='rounded-full bg-studio-accent-soft px-2.5 py-1 text-xs font-semibold text-orange-800'>
                {t('production.lettererProduction.myWorkCount', { count: pendingCount })}
              </span>
            )}
          </div>
          <div className='flex flex-wrap items-center justify-between gap-2 border-b border-studio-line-soft pb-3'>
            <SegTabs
              sliding
              items={tabItems}
              value={activeTab}
              onChange={(id) => setParams({ tab: id })}
              aria-label={t('production.segTabsAria', 'Phân đoạn sản xuất chương')}
            />
            <Button
              variant='secondary'
              size='sm'
              leadingIcon={<History className='size-4' aria-hidden='true' />}
              onClick={() => setIsHistoryOpen(true)}
            >
              {t('production.historyButton', 'Lịch sử')}
            </Button>
          </div>

          {activeTab !== 'pipe' && (
            <details className='group rounded-lg border border-studio-line-soft bg-studio-paper-warm/70'>
              <summary className='flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-studio-ink-muted focus-visible:outline-2 focus-visible:outline-orange-500 [&::-webkit-details-marker]:hidden'>
                <ChevronDown
                  className='size-4 transition-transform group-open:rotate-180'
                  aria-hidden='true'
                />
                {t('production.stageStepper.aria', 'Công đoạn của chương')}
              </summary>
              <div className='px-3 pb-2'>
                {pipelineQuery.isLoading ||
                (phase !== 'preProduction' && taskGridQuery.isLoading) ? (
                  <Skeleton className='h-14 w-full rounded-lg' />
                ) : (
                  <ChapterStageStepper
                    className='flex-wrap'
                    phase={phase}
                    isScriptFrozen={
                      Boolean(selectedChapter.isScriptFrozen) ||
                      selectedChapter.scriptStatus === 'Frozen'
                    }
                    stages={stepperStages}
                    gateStageId={gateStageId}
                    tasks={taskGrid?.tasks ?? []}
                  />
                )}
              </div>
            </details>
          )}

          <SegTabPanel
            value={activeTab}
            order={tabItems.map((item) => item.id)}
            className='space-y-3 pt-1'
          >
            {activeTab === 'work' && renderWork(selectedChapter)}
            {activeTab === 'script' && (
              <LettererScriptTab
                chapter={selectedChapter}
                phase={phase}
                workspaceId={workspaceId}
                seriesId={seriesId}
                taskGrid={taskGrid}
                letterStageIds={letterStageIds}
              />
            )}
            {activeTab === 'pipe' && (
              <PipelineTab
                chapterInfo={{
                  chapter: selectedChapter,
                  phase,
                  locked: isChapterLocked(selectedChapter.status),
                }}
                onNavigateTab={(tab) => {
                  if (tab === 'pre') setParams({ tab: 'script' });
                }}
                readOnly
                stageNavigation={false}
                taskGridQueryKey={['task-grid', selectedChapter.id]}
                parallelStageIds={letterStageIds}
                gateStageId={gateStageId}
                pipelineStages={{
                  stages: pipelineStages,
                  isLoading: pipelineQuery.isLoading,
                  isError: pipelineQuery.isError,
                  onRetry: () => void pipelineQuery.refetch(),
                }}
              />
            )}
          </SegTabPanel>
        </section>
      )}

      {selectedChapter && (
        <ChapterHistoryDrawer
          isOpen={isHistoryOpen}
          onClose={() => setIsHistoryOpen(false)}
          seriesId={seriesId}
          chapterId={selectedChapter.id}
          chapterNumber={selectedChapter.chapterNumber}
          chapterTitle={selectedChapter.title}
        />
      )}
    </div>
  );
};

export default RoleChapterProductionView;
