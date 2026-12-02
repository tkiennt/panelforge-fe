import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from '@/lib/i18n';
import { assignmentService } from '@/services/assignment.service';
import type { ChangeRequestLayer, StageTaskDto, TaskGridDto } from '@/types';
import { useToast } from '@/shared/context/ToastContext';
import type {
  LettererCrItem,
  LettererCrState,
} from '@/roles/letterer/components/LettererChangeRequestList';
import { letterCrState } from '@/roles/letterer/lib/letterPageState';

const CR_ORDER: Record<LettererCrState, number> = {
  open: 0,
  objected: 1,
  resubmitted: 2,
  closed: 3,
};

interface UseLettererChangeRequestsOptions {
  chapterId: string;
  currentUserId?: string | null;
  taskGrid: TaskGridDto | null;
  letterStageIds: string[];
  /** Ô Chữ của người xem trong chương. */
  myTasks: StageTaskDto[];
  enabled: boolean;
  /** Số khung theo id khung, để ghi "K2 · Chữ". */
  panelNumberById?: ReadonlyMap<string, number>;
  /** Lớp yêu cầu sửa của vai; `null` = mọi lớp (Writer). Mặc định Lettering. */
  layer?: ChangeRequestLayer | null;
  /** Khoá cache theo vai, để Artist/Writer không dùng chung dữ liệu với Letterer. */
  cacheScope?: string;
}

/** Yêu cầu sửa phần chữ của người xem: ChangeRequest V2 + nhận xét trả bài của ô lưới V3. */
export function useLettererChangeRequests({
  chapterId,
  currentUserId,
  taskGrid,
  letterStageIds,
  myTasks,
  enabled,
  panelNumberById,
  layer = 'Lettering',
  cacheScope = 'letterer',
}: UseLettererChangeRequestsOptions) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();

  const queryKey = ['chapters', chapterId, 'changeRequests', cacheScope, currentUserId];
  const query = useQuery({
    queryKey,
    queryFn: () =>
      assignmentService.fetchChangeRequests(chapterId, {
        responsibleUserId: currentUserId ?? undefined,
      }),
    enabled: enabled && Boolean(currentUserId),
  });

  const pageNumberById = useMemo(
    () => new Map((taskGrid?.pages ?? []).map((p) => [p.id, p.pageNumber])),
    [taskGrid?.pages],
  );

  const items: LettererCrItem[] = useMemo(() => {
    const myTaskIds = new Set(myTasks.map((task) => task.id));
    const fromCr = (query.data ?? [])
      .filter(
        (cr) =>
          layer === null ||
          cr.layer === layer ||
          Boolean(cr.stageTaskId && myTaskIds.has(cr.stageTaskId)) ||
          Boolean(cr.pipelineStageId && letterStageIds.includes(cr.pipelineStageId)),
      )
      .map<LettererCrItem>((cr) => ({
        key: cr.id,
        changeRequestId: cr.id,
        kind: cr.stageTaskId ? 'v3' : 'v2',
        pageNumber: cr.pageId ? (pageNumberById.get(cr.pageId) ?? null) : null,
        panelNumber: cr.panelId ? (panelNumberById?.get(cr.panelId) ?? null) : null,
        description: cr.description,
        state: letterCrState(cr),
        round: cr.disputeRound ?? null,
        createdAt: cr.createdAt,
        objectionReason: cr.objectionReason ?? null,
        keepReason: cr.keepReason ?? null,
        keptAt: cr.keptAt ?? null,
        isMine: cr.responsibleUserId === currentUserId,
      }));
    const coveredTaskIds = new Set(
      (query.data ?? []).map((cr) => cr.stageTaskId).filter((id): id is string => Boolean(id)),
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
        kind: 'v3',
        pageNumber: task.pageId ? (pageNumberById.get(task.pageId) ?? null) : null,
        description: task.lastDecisionComment ?? '',
        state: 'open',
        round: task.reworkRound ?? task.attemptCount ?? null,
        isMine: true,
      }));
    return [...fromTasks, ...fromCr].sort((a, b) => CR_ORDER[a.state] - CR_ORDER[b.state]);
  }, [query.data, myTasks, letterStageIds, pageNumberById, panelNumberById, currentUserId, layer]);

  const objectChangeRequest = async (changeRequestId: string, reason: string) => {
    await assignmentService.objectChangeRequest(chapterId, changeRequestId, reason);
    toast.success(t('production.lettererCr.objectSent', 'Đã gửi phản đối cho Editor'));
    await queryClient.invalidateQueries({ queryKey });
  };

  const resolveChangeRequest = async (changeRequestId: string) => {
    await assignmentService.resolveChangeRequest(chapterId, changeRequestId);
    toast.success(t('production.lettererCr.resubmitted', 'Đã nộp lại cho Editor'));
    await queryClient.invalidateQueries({ queryKey });
  };

  return { query, items, objectChangeRequest, resolveChangeRequest, refetch: query.refetch };
}
