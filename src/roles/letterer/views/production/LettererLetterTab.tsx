import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { ChapterDto } from '@/services/chapter.service';
import { assignmentService } from '@/services/assignment.service';
import type { ChangeRequestDto, StageTaskDto, TaskGridDto } from '@/types';
import type { ChapterProductionPhase } from '@/shared/lib/productionPhase';
import { buildArtistDeskUrl } from '@/app/routePaths';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Alert } from '@/shared/ui/Alert';
import { Skeleton } from '@/shared/ui/Skeleton';
import { Button } from '@/shared/ui/Button';
import { formatPageRange } from '@/shared/ui/dashboard/format';
import { toneTokens, type DashboardTone } from '@/shared/ui/dashboard/statusTokens';
import { useToast } from '@/shared/context/ToastContext';
import {
  LettererChangeRequestList,
  type LettererCrItem,
  type LettererCrState,
} from '@/roles/letterer/components/LettererChangeRequestList';

type LetterPageState = 'fix' | 'doing' | 'ready' | 'review' | 'done' | 'locked';

const STATE_ORDER: LetterPageState[] = ['fix', 'doing', 'ready', 'review', 'done', 'locked'];

const STATE_TONE: Record<LetterPageState, DashboardTone> = {
  fix: 'bad',
  doing: 'doing',
  ready: 'brand',
  review: 'warn',
  done: 'ok',
  locked: 'muted',
};

const classifyLetterTask = (task: StageTaskDto): LetterPageState | null => {
  switch (task.status) {
    case 'Cancelled':
      return null;
    case 'ReworkRequired':
      return 'fix';
    case 'InProgress':
      return 'doing';
    case 'Submitted':
    case 'UnderReview':
      return 'review';
    case 'Approved':
      return 'done';
    default:
      return task.isStartable ? 'ready' : 'locked';
  }
};

const crState = (cr: ChangeRequestDto): LettererCrState => {
  const status = String(cr.status);
  if (status === 'Open') return cr.objectedAt ? 'objected' : 'open';
  if (status === 'Resolved') return 'resubmitted';
  return 'closed';
};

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
  onOpenLocTab,
  backUrl,
}) => {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const isProduction = phase === 'production';

  const crQueryKey = ['chapters', chapter.id, 'changeRequests', 'letterer', currentUserId];
  const crQuery = useQuery({
    queryKey: crQueryKey,
    queryFn: () =>
      assignmentService.fetchChangeRequests(chapter.id, {
        responsibleUserId: currentUserId ?? undefined,
      }),
    enabled: isProduction && Boolean(currentUserId),
  });

  const pageNumberById = useMemo(
    () => new Map((taskGrid?.pages ?? []).map((p) => [p.id, p.pageNumber])),
    [taskGrid?.pages],
  );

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
    return pages.map((page) => {
      const mine = myTasks.find((task) => task.pageId === page.id);
      const any = mine ?? letterTasks.find((task) => task.pageId === page.id);
      return {
        pageNumber: page.pageNumber,
        state: any ? classifyLetterTask(any) : null,
        isMine: Boolean(mine),
      };
    });
  }, [taskGrid?.pages, myTasks, letterTasks]);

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

  const deskUrl = (page?: number | null) =>
    buildArtistDeskUrl(workspaceId, seriesId, {
      chapterId: chapter.id,
      page: page ?? undefined,
      tab: 'lettering',
    });

  const crItems: LettererCrItem[] = useMemo(() => {
    const myTaskIds = new Set(myTasks.map((task) => task.id));
    const fromCr = (crQuery.data ?? [])
      .filter(
        (cr) =>
          cr.layer === 'Lettering' ||
          Boolean(cr.stageTaskId && myTaskIds.has(cr.stageTaskId)) ||
          Boolean(cr.pipelineStageId && letterStageIds.includes(cr.pipelineStageId)),
      )
      .map<LettererCrItem>((cr) => ({
        key: cr.id,
        changeRequestId: cr.id,
        pageNumber: cr.pageId ? (pageNumberById.get(cr.pageId) ?? null) : null,
        description: cr.description,
        state: crState(cr),
        round: cr.disputeRound ?? null,
        createdAt: cr.createdAt,
        objectionReason: cr.objectionReason ?? null,
        keepReason: cr.keepReason ?? null,
        isMine: cr.responsibleUserId === currentUserId,
      }));
    const coveredTaskIds = new Set(
      (crQuery.data ?? []).map((cr) => cr.stageTaskId).filter((id): id is string => Boolean(id)),
    );
    const fromTasks = myTasks
      .filter(
        (task) =>
          task.status === 'ReworkRequired' &&
          Boolean(task.lastDecisionComment) &&
          !coveredTaskIds.has(task.id),
      )
      .map<LettererCrItem>((task) => ({
        key: `task-${task.id}`,
        pageNumber: task.pageId ? (pageNumberById.get(task.pageId) ?? null) : null,
        description: task.lastDecisionComment ?? '',
        state: 'open',
        round: task.reworkRound ?? task.attemptCount ?? null,
        isMine: true,
      }));
    const order: Record<LettererCrState, number> = {
      open: 0,
      objected: 1,
      resubmitted: 2,
      closed: 3,
    };
    return [...fromTasks, ...fromCr].sort((a, b) => order[a.state] - order[b.state]);
  }, [crQuery.data, myTasks, letterStageIds, pageNumberById, currentUserId]);

  const handleObject = async (changeRequestId: string, reason: string) => {
    await assignmentService.objectChangeRequest(chapter.id, changeRequestId, reason);
    toast.success(t('production.lettererCr.objectSent', 'Đã gửi phản đối cho Editor'));
    await queryClient.invalidateQueries({ queryKey: crQueryKey });
  };

  if (phase === 'preProduction') {
    return (
      <EmptyState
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
        <Skeleton className='h-56 w-full rounded-xl' />
        <Skeleton className='h-56 w-full rounded-xl' />
      </div>
    );
  }

  if (taskGridError || isMeError) {
    return (
      <Alert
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

  return (
    <div className='grid grid-cols-1 items-start gap-4 min-[1101px]:grid-cols-[1fr_320px]'>
      <section className='space-y-4 rounded-xl border border-stone-200/80 bg-white p-4'>
        <div className='flex flex-wrap items-start justify-between gap-3'>
          <div>
            <h3 className='text-sm font-bold text-stone-900'>
              {t(
                'production.lettererLetter.title',
                { n: chapter.chapterNumber },
                `Đặt chữ Ch.${chapter.chapterNumber}`,
              )}
            </h3>
            <p className='mt-0.5 text-xs text-stone-500'>
              {t(
                'production.lettererLetter.subtitle',
                'bóng thoại đặt trên phác thảo, tự hiện trên bản nét/màu',
              )}
            </p>
          </div>
          {firstPage != null && (
            <Button size='sm' variant='primary' onClick={() => navigate(deskUrl(firstPage))}>
              {t(
                'production.lettererLetter.openDesk',
                { page: firstPage },
                `Mở bàn chữ · Trang ${firstPage}`,
              )}
            </Button>
          )}
        </div>

        {myTasks.length === 0 ? (
          <p className='text-xs text-stone-500'>
            {t(
              'production.lettererLetter.noPagesAssigned',
              'Bạn chưa được giao trang nào ở chương này.',
            )}
          </p>
        ) : (
          <div className='grid grid-cols-[repeat(auto-fit,minmax(110px,1fr))] gap-2'>
            {STATE_ORDER.map((state) => {
              const pages = pagesByState.get(state) ?? [];
              return (
                <div
                  key={state}
                  className='rounded-lg border border-stone-200/80 bg-stone-50/60 p-2.5'
                >
                  <div className='flex items-center gap-1.5 text-xs font-semibold text-stone-600'>
                    <span
                      className={cn('size-2 rounded-full', toneTokens[STATE_TONE[state]].dot)}
                      aria-hidden='true'
                    />
                    {stateLabel[state]}
                  </div>
                  <div className='mt-1 text-xl font-bold text-stone-900'>{pages.length}</div>
                  <div className='truncate text-xs text-stone-500'>
                    {pages.length > 0 ? formatPageRange(pages, lang) : '—'}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className='space-y-2'>
          <p className='text-xs text-stone-500'>
            {t('production.lettererLetter.stripHint', 'Bấm một trang để mở bàn chữ tại trang đó')}
          </p>
          <div className='flex flex-wrap gap-1.5'>
            {pageStates.map((p) => {
              const label = p.state
                ? stateLabel[p.state]
                : t('production.lettererLetter.noTask', 'Không có ô Chữ');
              const canOpen = p.isMine && p.state !== null && p.state !== 'locked';
              const title = t(
                'production.lettererLetter.pageTitle',
                { page: p.pageNumber, state: p.state === 'locked' ? lockedTitle : label },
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
                    'flex w-9 flex-col items-center gap-1 rounded-md border bg-white px-1 py-1 text-xs font-semibold text-stone-800',
                    p.state === 'locked' ? 'border-dashed border-stone-300' : 'border-stone-200/80',
                    canOpen ? 'hover:border-orange-400' : 'cursor-default opacity-70',
                  )}
                >
                  {p.pageNumber}
                  <span
                    className={cn(
                      'h-1 w-full rounded-full',
                      p.state ? toneTokens[STATE_TONE[p.state]].dot : toneTokens.todo.dot,
                    )}
                    aria-hidden='true'
                  />
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className='space-y-3 rounded-xl border border-stone-200/80 bg-white p-4'>
        <h3 className='text-sm font-bold text-stone-900'>
          {t('production.lettererLetter.crTitle', 'Yêu cầu sửa cho bạn')}
        </h3>
        {crQuery.isLoading ? (
          <div className='space-y-2'>
            <Skeleton className='h-16 w-full rounded-lg' />
            <Skeleton className='h-16 w-full rounded-lg' />
          </div>
        ) : crQuery.isError ? (
          <Alert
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
            items={crItems}
            onOpenPage={(page) => navigate(deskUrl(page))}
            onObject={handleObject}
          />
        )}
      </section>
    </div>
  );
};
