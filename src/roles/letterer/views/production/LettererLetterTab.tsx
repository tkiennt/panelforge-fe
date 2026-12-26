import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ChapterDto } from '@/services/chapter.service';
import type { TaskGridDto } from '@/types';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';
import { buildLettererDeskUrl } from '@/app/routePaths';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { StatusText, type StatusTextTone } from '@/shared/ui/dashboard/StatusText';
import { Panel } from '@/shared/ui/dashboard/Panel';
import { PageLayoutThumb } from '@/shared/components/PageLayoutThumb';
import { isBalloonType, pageLetteringProgress } from '@/shared/features/lettering/letteringScript';
import { buildChapterScriptLines } from '@/shared/features/lettering/deskScript';
import {
  memberScriptKey,
  readMemberScriptLines,
} from '@/shared/features/script-review/readMemberScript';
import { useQuery, useQueries, useQueryClient } from '@tanstack/react-query';
import { lettererDeskKeys } from '@/roles/letterer/hooks/useLettererDeskData';
import type { PageDto } from '@/services/page.service';
import { elementService } from '@/services/element.service';
import type { PanelDto } from '@/types';
import { workStageLabel } from '@/shared/lib/workDisplay';
import { LettererChangeRequestList } from '@/roles/letterer/components/LettererChangeRequestList';
import { useLettererChangeRequests } from '@/roles/letterer/hooks/useLettererChangeRequests';
import {
  classifyLetterTask,
  LETTER_STATE_ORDER as STATE_ORDER,
  type LetterPageState,
} from '@/roles/letterer/lib/letterPageState';

const errorText = (err: unknown) => (err instanceof Error ? err.message : undefined);

export interface LettererLetterTabProps {
  chapter: ChapterDto;
  phase: ChapterProductionPhase;
  workspaceId: string;
  seriesId: string;
  currentUserId?: string | null;
  isMeLoading: boolean;
  isMeError: boolean;
  onRetryMe: () => void;
  taskGrid: TaskGridDto | null;
  isTaskGridLoading: boolean;
  taskGridError: unknown;
  onRetryTaskGrid: () => void;
  letterStageIds: string[];
  lastOpenedPage?: number;
  onOpenLocTab: () => void;
  backUrl: string;
}

/** L05 · Tab "Đặt chữ": đếm trang theo trạng thái ô Chữ, dải trang, yêu cầu sửa. */
export const LettererLetterTab: React.FC<LettererLetterTabProps> = ({
  chapter,
  phase,
  workspaceId,
  seriesId,
  currentUserId,
  isMeLoading,
  isMeError,
  onRetryMe,
  taskGrid,
  isTaskGridLoading,
  taskGridError,
  onRetryTaskGrid,
  letterStageIds,
  lastOpenedPage,
  onOpenLocTab,
  backUrl,
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const client = useQueryClient();
  const isProduction = phase === 'production';

  const letterTasks = useMemo(
    () => (taskGrid?.tasks ?? []).filter((task) => letterStageIds.includes(task.pipelineStageId)),
    [taskGrid?.tasks, letterStageIds],
  );
  const myTasks = useMemo(
    () =>
      letterTasks.filter((task) => task.assigneeUserId && task.assigneeUserId === currentUserId),
    [letterTasks, currentUserId],
  );

  const pageStates = useMemo(() => {
    const pages = [...(taskGrid?.pages ?? [])].sort((a, b) => a.pageNumber - b.pageNumber);
    const stageById = new Map((taskGrid?.stages ?? []).map((s) => [s.id, s]));
    const stageOrder = new Map(
      (taskGrid?.stages ?? []).map((s, idx) => [s.id, s.stageOrder ?? idx]),
    );
    return pages.map((page) => {
      const mine = myTasks.find((task) => task.pageId === page.id);
      const any = mine ?? letterTasks.find((task) => task.pageId === page.id);
      const state = any ? classifyLetterTask(any) : null;
      let waitingStageName: string | null = null;
      if (state === 'locked') {
        const blocking = (taskGrid?.tasks ?? [])
          .filter(
            (task) =>
              task.pageId === page.id &&
              !letterStageIds.includes(task.pipelineStageId) &&
              task.status !== 'Approved' &&
              task.status !== 'Cancelled',
          )
          .sort(
            (a, b) =>
              (stageOrder.get(a.pipelineStageId) ?? 999) -
              (stageOrder.get(b.pipelineStageId) ?? 999),
          )[0];
        if (blocking) {
          const stg = stageById.get(blocking.pipelineStageId);
          waitingStageName = stg?.name ? workStageLabel(stg.name, lang) : null;
        }
      }
      return {
        id: page.id,
        pageNumber: page.pageNumber,
        state,
        isMine: Boolean(mine),
        waitingStageName,
      };
    });
  }, [
    taskGrid?.pages,
    taskGrid?.stages,
    taskGrid?.tasks,
    myTasks,
    letterTasks,
    letterStageIds,
    lang,
  ]);

  const pagesByState = useMemo(() => {
    const map = new Map<LetterPageState, number[]>(STATE_ORDER.map((s) => [s, []]));
    for (const p of pageStates) {
      if (p.isMine && p.state) map.get(p.state)?.push(p.pageNumber);
    }
    return map;
  }, [pageStates]);

  const firstPage =
    pagesByState.get('fix')?.[0] ??
    pagesByState.get('doing')?.[0] ??
    pagesByState.get('ready')?.[0];

  // The task grid has no balloon data. Share the script tab's snapshots for openable pages.
  const { data: scriptLines = [] } = useQuery({
    queryKey: [...lettererDeskKeys.script(chapter.id), ...memberScriptKey(chapter)],
    queryFn: async () => buildChapterScriptLines(await readMemberScriptLines(chapter)),
    enabled:
      isProduction &&
      !isMeError &&
      !isMeLoading &&
      !taskGridError &&
      pageStates.some((page) => page.isMine && !!page.state && page.state !== 'locked'),
  });
  const snapshots = useQueries({
    queries: pageStates.map((page) => ({
      queryKey: ['page-snapshot', page.id],
      queryFn: () => elementService.fetchPageSnapshot(page.id),
      enabled:
        isProduction &&
        !isMeError &&
        !isMeLoading &&
        !taskGridError &&
        page.isMine &&
        !!page.state &&
        page.state !== 'locked',
      retry: false,
    })),
  });
  const deskUrl = (page?: number | null) =>
    buildLettererDeskUrl(workspaceId, seriesId, { chapterId: chapter.id, page });

  const changeRequests = useLettererChangeRequests({
    chapterId: chapter.id,
    currentUserId,
    taskGrid,
    letterStageIds,
    myTasks,
    enabled: isProduction,
  });
  const crQuery = changeRequests.query;

  if (phase === 'preProduction') {
    return (
      <EmptyState
        className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
        title={t(
          'production.pipelineTab.notStarted',
          { n: chapter.chapterNumber },
          `Chương ${chapter.chapterNumber} chưa bắt đầu sản xuất.`,
        )}
        action={
          <Button size='sm' variant='secondary' onClick={() => navigate(backUrl)}>
            {t('production.lettererProduction.back', 'Quay lại')}
          </Button>
        }
      />
    );
  }

  if (!isProduction) {
    return (
      <EmptyState
        className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
        title={t(
          'production.lettererLetter.notLetteringPhase',
          { n: chapter.chapterNumber },
          `Ch.${chapter.chapterNumber} không còn ở giai đoạn đặt chữ.`,
        )}
        action={
          <Button size='sm' variant='secondary' onClick={onOpenLocTab}>
            {t('production.lettererLetter.viewLoc', 'Xem tab Bản dịch')}
          </Button>
        }
      />
    );
  }

  if (isTaskGridLoading || isMeLoading) {
    return (
      <div className='grid grid-cols-1 gap-4 min-[1101px]:grid-cols-[1fr_320px]'>
        <Skeleton className='h-56 w-full rounded-none' />
        <Skeleton className='h-56 w-full rounded-none' />
      </div>
    );
  }

  if (taskGridError || isMeError) {
    return (
      <Alert
        className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
        tone='danger'
        title={
          taskGridError
            ? t('production.pipelineTab.gridError', 'Không tải được lưới công đoạn')
            : t('production.lettererProduction.meError', 'Không tải được thông tin tài khoản')
        }
        action={
          <Button
            size='sm'
            variant='secondary'
            onClick={taskGridError ? onRetryTaskGrid : onRetryMe}
          >
            {t('production.retry', 'Thử lại')}
          </Button>
        }
      >
        {errorText(taskGridError)}
      </Alert>
    );
  }

  if (!taskGrid || taskGrid.pages.length === 0) {
    return (
      <EmptyState
        className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
        title={t(
          'production.pipelineTab.notStarted',
          { n: chapter.chapterNumber },
          `Chương ${chapter.chapterNumber} chưa bắt đầu sản xuất.`,
        )}
        action={
          <Button size='sm' variant='secondary' onClick={() => navigate(backUrl)}>
            {t('production.lettererProduction.back', 'Quay lại')}
          </Button>
        }
      />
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
  const lockedTitle = t('production.lettererLetter.lockedTitle', 'Chờ Editor duyệt bố cục');

  const hasRequestsPanel = crQuery.isLoading || crQuery.isError || changeRequests.items.length > 0;

  const tones: Record<LetterPageState, StatusTextTone> = {
    doing: 'todo',
    ready: 'todo',
    fix: 'rework',
    locked: 'waiting',
    review: 'waiting',
    done: 'done',
  };
  // Prefer the desk layout when cached, otherwise preview the placed balloons.
  const layout = client.getQueryData<{
    pages: PageDto[];
    panelsByPageId: Record<string, PanelDto[]>;
  }>(lettererDeskKeys.pages(chapter.id));
  return (
    <div className='space-y-4 [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'>
      {hasRequestsPanel && (
        <section className='space-y-3'>
          <h3 className='text-sm font-bold text-studio-ink'>
            {t('production.lettererLetter.crTitle', 'Yêu cầu sửa cho bạn')}
          </h3>
          {crQuery.isLoading ? (
            <div className='space-y-2'>
              <Skeleton className='h-16 w-full rounded-none' />
              <Skeleton className='h-16 w-full rounded-none' />
            </div>
          ) : crQuery.isError ? (
            <Alert
              className='rounded-none [&_button]:rounded-none max-sm:[&_button]:min-h-10 max-sm:[&_button]:min-w-10'
              tone='danger'
              title={t('production.lettererLetter.crError', 'Không tải được yêu cầu sửa')}
              action={
                <Button size='sm' variant='secondary' onClick={() => void crQuery.refetch()}>
                  {t('production.retry', 'Thử lại')}
                </Button>
              }
            >
              {errorText(crQuery.error)}
            </Alert>
          ) : (
            <LettererChangeRequestList
              items={changeRequests.items}
              onOpenPage={(page) => navigate(deskUrl(page))}
              onObject={changeRequests.objectChangeRequest}
            />
          )}
        </section>
      )}

      {!hasRequestsPanel && !!pagesByState.get('fix')?.length && (
        <p className='text-sm text-studio-ink-muted'>
          {t('production.lettererLetter.noReworkNotes')}
        </p>
      )}
      <Panel
        emphasis='frame'
        flush
        title={t('production.lettererLetter.pageList')}
        headerClassName='flex-wrap'
        actions={
          firstPage != null && (
            <Button
              variant='primary'
              trailingIcon={<ArrowRight aria-hidden='true' />}
              onClick={() => navigate(deskUrl(firstPage))}
            >
              {t('production.lettererLetter.openDesk', { page: firstPage })}
            </Button>
          )
        }
      >
        {myTasks.length === 0 && (
          <p className='px-5 py-3 text-sm text-studio-ink-muted'>
            {t('production.lettererLetter.noPagesAssigned')}
          </p>
        )}
        <ul className='divide-y divide-studio-line-soft'>
          {pageStates.map((page, index) => {
            const label =
              page.isMine && page.state
                ? page.state === 'locked' && page.waitingStageName
                  ? t('production.lettererLetter.waitingStage', {
                      stage: page.waitingStageName,
                    })
                  : stateLabel[page.state]
                : t('production.lettererLetter.notAssigned', 'Chưa giao cho bạn');
            const canOpen = page.isMine && page.state !== null && page.state !== 'locked';
            const recommended = canOpen && page.pageNumber === firstPage;
            const wasOpened = page.pageNumber === lastOpenedPage;
            const preview = layout?.pages.find((p) => p.id === page.id);
            const balloons =
              (canOpen ? snapshots[index].data?.elements : undefined)?.filter(
                (el) => !el.isRemoved && isBalloonType(el.elementType),
              ) ?? [];
            const { placed } = pageLetteringProgress(page, scriptLines, balloons);
            const panels =
              layout?.panelsByPageId[page.id] ??
              balloons.map(({ elementId, x, y, width, height }) => ({
                id: elementId,
                boundingBox: JSON.stringify({ unit: 'px', x, y, width, height }),
              }));
            const title = t('production.lettererLetter.pageTitle', {
              page: page.pageNumber,
              state: label,
            });
            return (
              <li key={page.id}>
                <button
                  type='button'
                  disabled={!canOpen}
                  title={
                    page.isMine && page.state === 'locked'
                      ? page.waitingStageName
                        ? label
                        : lockedTitle
                      : title
                  }
                  aria-label={title}
                  aria-current={wasOpened ? 'location' : undefined}
                  onClick={() => navigate(deskUrl(page.pageNumber))}
                  className={cn(
                    'focus-ring grid min-h-16 w-full grid-cols-[auto_1fr_auto] items-center gap-x-3 px-3 py-2 text-left sm:grid-cols-[auto_1fr_1fr_1fr] sm:px-5',
                    canOpen && 'cursor-pointer hover:bg-studio-hover',
                    recommended && 'bg-studio-accent-soft',
                    wasOpened && 'inset-ring-1 inset-ring-studio-accent',
                  )}
                >
                  <PageLayoutThumb
                    className={cn('rounded-none', placed > 0 && 'max-sm:row-span-2')}
                    panels={panels}
                    pageWidth={preview?.widthPx}
                    pageHeight={preview?.heightPx}
                  />
                  <span className='text-sm font-bold text-studio-ink'>
                    {t('production.lettererLetter.page', { page: page.pageNumber })}
                  </span>
                  <StatusText tone={page.isMine && page.state ? tones[page.state] : 'waiting'}>
                    {label}
                  </StatusText>
                  {placed ? (
                    <span className='text-xs text-studio-ink-muted max-sm:col-span-2 max-sm:col-start-2 sm:text-right'>
                      {t('production.lettererLetter.placedCount', { n: placed })}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </Panel>
    </div>
  );
};
