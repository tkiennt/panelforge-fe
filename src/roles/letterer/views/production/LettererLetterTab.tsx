import React, { useMemo } from 'react';
import { ArrowRight, FileText } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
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
import { toneTokens, type DashboardTone } from '@/shared/ui/dashboard/statusTokens';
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
  const { t } = useTranslation();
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

  const fixPages = pagesByState.get('fix') ?? [];
  const firstPage = fixPages[0] ?? pagesByState.get('doing')?.[0] ?? pagesByState.get('ready')?.[0];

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
      <div className='grid grid-cols-1 gap-4 min-[1101px]:grid-cols-[minmax(0,1fr)_18rem]'>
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
    <div className='grid grid-cols-1 items-start gap-4 min-[1101px]:grid-cols-[minmax(0,1fr)_18rem]'>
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
            <Button
              size='sm'
              variant='primary'
              trailingIcon={<ArrowRight className='size-4' aria-hidden='true' />}
              onClick={() => navigate(deskUrl(firstPage))}
            >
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
          <ul className='flex flex-wrap gap-x-4 gap-y-2 border-y border-stone-200 py-2.5'>
            {STATE_ORDER.map((state) => {
              const count = pagesByState.get(state)?.length ?? 0;
              return (
                <li key={state} className='flex items-center gap-1.5 text-xs text-stone-600'>
                  <span
                    className={cn(
                      'size-2 shrink-0 rounded-full',
                      toneTokens[count ? STATE_TONE[state] : 'todo'].dot,
                    )}
                    aria-hidden='true'
                  />
                  {stateLabel[state]}
                  <strong className='tabular-nums text-stone-900'>{count}</strong>
                </li>
              );
            })}
          </ul>
        )}

        <div className='space-y-2'>
          <p className='text-xs text-stone-500'>
            {t('production.lettererLetter.stripHint', 'Bấm một trang để mở bàn chữ tại trang đó')}
          </p>
          <div className='grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-2'>
            {pageStates.map((p) => {
              const label = !p.state
                ? t('production.lettererLetter.noTask', 'Không có ô Chữ')
                : !p.isMine
                  ? t('production.lettererLetter.unassigned', 'Không được giao')
                  : p.state === 'locked'
                    ? lockedTitle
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
                      ? 'border-orange-300 bg-orange-50'
                      : 'border-stone-200 bg-white',
                    canOpen
                      ? 'cursor-pointer hover:border-orange-400 hover:bg-orange-50'
                      : 'border-dashed bg-stone-50',
                  )}
                >
                  <span className='flex w-full items-center gap-1.5 font-semibold text-stone-900'>
                    <FileText className='size-3.5 shrink-0 text-stone-500' aria-hidden='true' />
                    {t('production.lettererDesk.pageHeading', { page: p.pageNumber })}
                    {canOpen && (
                      <ArrowRight
                        className='ml-auto size-3.5 shrink-0 text-stone-500'
                        aria-hidden='true'
                      />
                    )}
                  </span>
                  <span className='text-stone-600'>{label}</span>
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
