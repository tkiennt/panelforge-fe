import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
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
import { toneTokens } from '@/shared/ui/dashboard/statusTokens';
import { workStageLabel } from '@/shared/lib/workDisplay';
import { LettererChangeRequestList } from '@/roles/letterer/components/LettererChangeRequestList';
import { useLettererChangeRequests } from '@/roles/letterer/hooks/useLettererChangeRequests';
import {
  classifyLetterTask,
  LETTER_STATE_ORDER as STATE_ORDER,
  LETTER_STATE_TONE as STATE_TONE,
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
    const stageOrder = new Map((taskGrid?.stages ?? []).map((s, idx) => [s.id, s.stageOrder ?? idx]));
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
        pageNumber: page.pageNumber,
        state,
        isMine: Boolean(mine),
        waitingStageName,
      };
    });
  }, [taskGrid?.pages, taskGrid?.stages, taskGrid?.tasks, myTasks, letterTasks, letterStageIds, lang]);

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

  const hasRequestsPanel = crQuery.isLoading || crQuery.isError || changeRequests.items.length > 0;

  return (
    <div
      className={cn(
        'grid items-start gap-4',
        hasRequestsPanel && 'min-[1200px]:grid-cols-[minmax(0,1fr)_300px]',
      )}
    >
      <section className='min-w-0 space-y-4'>
        <div className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange-200 bg-studio-accent-soft/60 p-4'>
          <div>
            <h3 className='text-sm font-bold text-studio-ink'>
              {t('production.lettererLetter.pageList', 'Trang đặt chữ')}
            </h3>
            <p className='mt-0.5 text-xs text-studio-ink-muted'>
              {t('production.lettererLetter.stripHint', 'Bấm một trang để mở bàn chữ tại trang đó')}
            </p>
          </div>
          {firstPage != null && (
            <Button
              variant='primary'
              trailingIcon={<ArrowRight aria-hidden='true' />}
              onClick={() => navigate(deskUrl(firstPage))}
            >
              {t('production.lettererLetter.openDesk', { page: firstPage })}
            </Button>
          )}
        </div>

        {myTasks.length === 0 ? (
          <p className='text-sm text-studio-ink-muted'>
            {t(
              'production.lettererLetter.noPagesAssigned',
              'Bạn chưa được giao trang nào ở chương này.',
            )}
          </p>
        ) : (
          <ul className='flex flex-wrap gap-2'>
            {STATE_ORDER.map((state) => {
              const count = pagesByState.get(state)?.length ?? 0;
              if (count === 0) return null;
              const tone = toneTokens[STATE_TONE[state]];
              return (
                <li
                  key={state}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium',
                    tone.chip,
                  )}
                >
                  <span className={cn('size-2 rounded-full', tone.dot)} aria-hidden='true' />
                  <span>{stateLabel[state]}</span>
                  <strong className='tabular-nums'>{count}</strong>
                </li>
              );
            })}
          </ul>
        )}

        <div className='grid grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))] gap-2'>
          {pageStates.map((page) => {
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
            const tone =
              page.isMine && page.state ? toneTokens[STATE_TONE[page.state]] : toneTokens.todo;
            const title = t('production.lettererLetter.pageTitle', {
              page: page.pageNumber,
              state: label,
            });
            return (
              <button
                key={page.pageNumber}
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
                  'flex min-h-16 flex-col items-start justify-center gap-1 rounded-lg border px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500',
                  canOpen
                    ? 'cursor-pointer bg-studio-paper-pure hover:border-orange-400'
                    : 'bg-studio-paper-warm',
                  recommended || wasOpened
                    ? 'border-orange-400 bg-studio-accent-soft/40'
                    : 'border-studio-line-soft',
                  wasOpened && 'ring-1 ring-orange-400/60',
                )}
              >
                <span className='text-sm font-bold text-studio-ink'>
                  {t('production.lettererLetter.page', { page: page.pageNumber })}
                </span>
                <span className={cn('flex items-center gap-1.5 text-xs font-medium', tone.text)}>
                  <span
                    className={cn('size-2 shrink-0 rounded-full', tone.dot)}
                    aria-hidden='true'
                  />
                  {label}
                </span>
              </button>
            );
          })}
        </div>

        {!hasRequestsPanel && (
          <p className='flex items-center gap-2 border-t border-studio-line-soft pt-3 text-xs text-studio-ink-muted'>
            <CheckCircle2 className='size-4 text-emerald-600' aria-hidden='true' />
            {pagesByState.get('fix')?.length
              ? t('production.lettererLetter.noReworkNotes', 'Chưa có ghi chú sửa từ Editor.')
              : t('production.lettererCr.empty', 'Không có yêu cầu sửa.')}
          </p>
        )}
      </section>

      {hasRequestsPanel && (
        <section className='space-y-3 rounded-xl border border-studio-line-soft/80 bg-studio-paper-pure p-4'>
          <h3 className='text-sm font-bold text-studio-ink'>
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
              items={changeRequests.items}
              onOpenPage={(page) => navigate(deskUrl(page))}
              onObject={changeRequests.objectChangeRequest}
            />
          )}
        </section>
      )}
    </div>
  );
};
