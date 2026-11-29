import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { chapterService } from '@/services/chapter.service';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { getStoredCurrentUserId, readCachedWorkspace } from '@/types/workspace';
import type {
  EditorDashboard,
  EditorDashboardChapterCount,
  EditorDashboardCountsByKind,
  EditorDashboardSeriesCount,
  EditorQueueItem,
  EditorQueueKind,
} from '@/types/editorDashboard';
import { formatPageRange } from '@/shared/ui/dashboard/format';
import { getPendingEditorDashboardFields } from '@/services/pending/editorDashboard.adapter';

export const EDITOR_DASHBOARD_QUERY_KEY = 'editor-dashboard';

export function getEditorDashboardQueryKey(workspaceId: string) {
  return [EDITOR_DASHBOARD_QUERY_KEY, workspaceId] as const;
}

export const EditorReviewGates = {
  Gate1Slugs: ['layout', 'pencil', 'storyboard', 'sketch', 'draft', 'phác thảo', 'bố cục'] as const,
  isGate1: (slugOrName?: string | null): boolean => {
    if (!slugOrName) return false;
    const lower = slugOrName.toLowerCase();
    return EditorReviewGates.Gate1Slugs.some((s) => lower.includes(s));
  },
};

export interface FetchEditorDashboardOptions {
  currentUserId?: string | null;
}

/**
 * Thu thập và tổng hợp dữ liệu hàng đợi duyệt Editor từ các service hiện có
 * (khi endpoint C1 GET /api/workspaces/{id}/editor-dashboard chưa được backend triển khai).
 */
export async function fetchEditorDashboard(
  workspaceId: string,
  options?: FetchEditorDashboardOptions,
): Promise<EditorDashboard> {
  const currentUserId = options?.currentUserId ?? getStoredCurrentUserId();

  // 1. Nạp danh sách series trong workspace
  const seriesList = await seriesService.getSeriesList(workspaceId).catch(() => [] as SeriesDto[]);

  // Lọc series mà user có vai trò Editor (hoặc Producer/Admin)
  const cachedWs = readCachedWorkspace();
  const wsRole = (cachedWs?.currentUserRole || '').toUpperCase();
  const isGlobalEditor = wsRole === 'EDITOR' || wsRole === 'PRODUCER';

  const editorSeries = seriesList.filter((s) => {
    if (isGlobalEditor) return true;
    const sRole = ((s as { currentUserRole?: string }).currentUserRole || '').toUpperCase();
    if (sRole === 'EDITOR' || sRole === 'PRODUCER') return true;
    // Mặc định bao gồm series nếu chưa có phân quyền chặt ở FE
    return true;
  });

  const seriesMap = new Map<string, SeriesDto>(seriesList.map((s) => [s.id, s]));

  const queueItems: EditorQueueItem[] = [];
  const waitingOnOthers: EditorQueueItem[] = [];

  // 2. Nạp hàng đợi TaskGrid V3 (cấp Workspace)
  const taskGridQueue = await (typeof assignmentService.getTaskGridReviewQueue === 'function'
    ? assignmentService.getTaskGridReviewQueue(workspaceId).catch(() => [])
    : Promise.resolve([]));

  // Gom theo nhóm (seriesId + chapterId + kind) để gom dải trang pageNumbers
  interface GridTaskAccumulator {
    seriesId: string;
    seriesTitle: string;
    chapterId: string;
    chapterNumber: number;
    kind: 'Layout' | 'Page';
    stageName: string;
    stageSlug?: string;
    pages: number[];
    fromUserId?: string | null;
    fromUserName?: string | null;
    earliestSubmittedAt: string;
    firstTaskId: string;
  }

  const gridGroups = new Map<string, GridTaskAccumulator>();

  for (const item of taskGridQueue) {
    // Loại ô đang do Editor khác giữ
    if (item.reviewerUserId && currentUserId && item.reviewerUserId !== currentUserId) {
      continue;
    }

    // Loại bài tự nộp
    if (currentUserId && item.assigneeUserId === currentUserId) {
      continue;
    }

    const kind: 'Layout' | 'Page' = EditorReviewGates.isGate1(item.stageName) ? 'Layout' : 'Page';
    const seriesTitle = item.seriesTitle || seriesMap.get(item.seriesId)?.title || 'Bộ truyện';
    const groupKey = `${item.seriesId}::${item.chapterId}::${kind}`;

    const existing = gridGroups.get(groupKey);
    const submittedAt = item.submittedAt || new Date().toISOString();

    if (existing) {
      if (item.pageNumber && !existing.pages.includes(item.pageNumber)) {
        existing.pages.push(item.pageNumber);
      }
      if (new Date(submittedAt).getTime() < new Date(existing.earliestSubmittedAt).getTime()) {
        existing.earliestSubmittedAt = submittedAt;
      }
    } else {
      gridGroups.set(groupKey, {
        seriesId: item.seriesId,
        seriesTitle,
        chapterId: item.chapterId,
        chapterNumber: item.chapterNumber,
        kind,
        stageName: item.stageName,
        pages: item.pageNumber ? [item.pageNumber] : [],
        fromUserId: item.assigneeUserId ?? null,
        fromUserName: item.reviewerName ?? null,
        earliestSubmittedAt: submittedAt,
        firstTaskId: item.taskId,
      });
    }
  }

  for (const acc of gridGroups.values()) {
    acc.pages.sort((a, b) => a - b);
    const pageRangeStr = formatPageRange(acc.pages);
    const title = pageRangeStr
      ? `Ch.${acc.chapterNumber} · ${pageRangeStr}`
      : `Ch.${acc.chapterNumber} · ${acc.stageName}`;
    const subtitle =
      acc.pages.length > 0
        ? `${acc.pages.length} trang ${acc.kind === 'Layout' ? 'phác thảo' : 'chờ duyệt'}`
        : acc.stageName;

    queueItems.push({
      id: `grid-${acc.firstTaskId}`,
      kind: acc.kind,
      phase: 'Production',
      seriesId: acc.seriesId,
      seriesTitle: acc.seriesTitle,
      chapterId: acc.chapterId,
      chapterNumber: acc.chapterNumber,
      title,
      subtitle,
      pageNumbers: acc.pages.length > 0 ? acc.pages : undefined,
      fromUserId: acc.fromUserId,
      fromUserName: acc.fromUserName,
      waitingSince: acc.earliestSubmittedAt,
      target: {
        screen: 'E11',
        chapterId: acc.chapterId,
        page: acc.pages[0] ?? undefined,
        taskId: acc.firstTaskId,
      },
    });
  }

  // 3. Quét từng series: Bible, Script, V2 Review Queue
  for (const s of editorSeries) {
    // 3a. Bible Design Queue (Tiền sản xuất)
    try {
      if (typeof bibleService.getBibleDesignQueue === 'function') {
        const bibleQueue = await bibleService.getBibleDesignQueue(s.id).catch(() => []);
        for (const b of bibleQueue) {
          const isPending = b.reviewStatus === 'ConceptSubmitted' || b.reviewStatus === 2;
          if (!isPending) continue;

          queueItems.push({
            id: `bible-${b.revisionId || b.entryId}`,
            kind: 'Bible',
            phase: 'PreProduction',
            seriesId: s.id,
            seriesTitle: s.title,
            title: b.code ? `${b.name} (${b.code})` : b.name,
            subtitle: b.category ? `Thiết lập ${b.category}` : 'Thiết lập Bible',
            fromUserId: b.artistUserId ?? null,
            waitingSince: b.updatedAt || b.createdAt || new Date().toISOString(),
            target: {
              screen: 'E05',
              entryId: b.entryId,
              revisionId: b.revisionId,
            },
          });
        }
      }
    } catch {
      // bỏ qua lỗi bible từng series
    }

    // 3b. Chapters: Script Status InReview (Tiền sản xuất)
    try {
      const chapterRes = await chapterService.getChaptersBySeries(s.id, 1, 100).catch(() => null);
      const chapters = chapterRes?.items ?? [];

      for (const ch of chapters) {
        if (ch.scriptStatus === 'InReview') {
          // Kiểm tra xem có góp ý mở của chính mình không
          let hasOpenCommentsByMe = false;
          try {
            const comments = await chapterService.getScriptComments(ch.id).catch(() => []);
            hasOpenCommentsByMe = comments.some(
              (cm) =>
                cm.authorUserId === currentUserId &&
                !cm.isResolved &&
                !cm.resolvedAt &&
                !cm.withdrawnAt,
            );
          } catch {
            hasOpenCommentsByMe = false;
          }

          const scriptItem: EditorQueueItem = {
            id: `script-${ch.id}`,
            kind: 'Script',
            phase: 'PreProduction',
            seriesId: s.id,
            seriesTitle: s.title,
            chapterId: ch.id,
            chapterNumber: ch.chapterNumber,
            title: `Ch.${ch.chapterNumber} · Kịch bản`,
            subtitle: ch.title || 'Chờ duyệt kịch bản',
            waitingSince:
              ch.scriptSubmittedAt || ch.updatedAt || ch.createdAt || new Date().toISOString(),
            target: {
              screen: 'E08',
              chapterId: ch.id,
            },
          };

          if (hasOpenCommentsByMe) {
            waitingOnOthers.push(scriptItem);
          } else {
            queueItems.push(scriptItem);
          }
        }
      }
    } catch {
      // bỏ qua lỗi chapter từng series
    }

    // 3c. V2 Editor Review Queue (nếu có bài chưa gộp ở V3)
    try {
      if (typeof assignmentService.getEditorReviewQueue === 'function') {
        const v2Queue = await assignmentService.getEditorReviewQueue(s.id).catch(() => []);
        for (const item of v2Queue) {
          // Loại bài tự nộp
          if (item.isSelfSubmission || (currentUserId && item.assigneeUserId === currentUserId)) {
            continue;
          }

          // Tránh trùng với bài đã có từ Grid V3
          const isDup = queueItems.some(
            (q) =>
              q.chapterId === item.chapterId &&
              q.kind === (item.gate === 'gate1' ? 'Layout' : 'Page'),
          );
          if (isDup) continue;

          const kind: EditorQueueKind =
            item.gate === 'gate1' ||
            EditorReviewGates.isGate1(item.stageSlug) ||
            EditorReviewGates.isGate1(item.stageName)
              ? 'Layout'
              : 'Page';

          queueItems.push({
            id: `v2-${item.assignmentId}`,
            kind,
            phase: 'Production',
            seriesId: s.id,
            seriesTitle: item.seriesTitle || s.title,
            chapterId: item.chapterId,
            chapterNumber: item.chapterNumber,
            title: `Ch.${item.chapterNumber} · ${item.stageName}`,
            subtitle: item.scopeLabel || item.stageName,
            fromUserId: item.assigneeUserId ?? null,
            fromUserName: item.assigneeName ?? null,
            waitingSince: item.submittedAt || item.createdAt || new Date().toISOString(),
            target: {
              screen: 'E11',
              chapterId: item.chapterId,
            },
          });
        }
      }
    } catch {
      // bỏ qua lỗi v2 queue
    }
  }

  // 4. Lấy dữ liệu từ adapter pending C1 (Dispute, ChangeRequests, KPI)
  const pendingData = await getPendingEditorDashboardFields(workspaceId).catch(() => ({
    openChangeRequests: 0,
    resubmittedCount: 0,
    disputedCount: null,
    avgReviewHours: null,
    avgReviewHoursPrevWeek: null,
    processedByDay: [],
    disputeQueueItems: [],
    resubmittedQueueItems: [],
  }));

  if (pendingData.disputeQueueItems?.length) {
    queueItems.push(...pendingData.disputeQueueItems);
  }
  if (pendingData.resubmittedQueueItems?.length) {
    queueItems.push(...pendingData.resubmittedQueueItems);
  }

  // 5. Sắp xếp: waitingSince tăng dần (chờ lâu nhất trước)
  queueItems.sort(
    (a, b) => new Date(a.waitingSince).getTime() - new Date(b.waitingSince).getTime(),
  );
  waitingOnOthers.sort(
    (a, b) => new Date(a.waitingSince).getTime() - new Date(b.waitingSince).getTime(),
  );

  // 6. Tính toán thống kê countsByKind, countsBySeries, countsByChapter
  const countsByKind: EditorDashboardCountsByKind = {
    bible: queueItems.filter((i) => i.kind === 'Bible').length,
    script: queueItems.filter((i) => i.kind === 'Script').length,
    layout: queueItems.filter((i) => i.kind === 'Layout').length,
    page: queueItems.filter((i) => i.kind === 'Page').length,
    resubmitted:
      queueItems.filter((i) => i.kind === 'Resubmitted').length + pendingData.resubmittedCount,
    dispute:
      queueItems.filter((i) => i.kind === 'Dispute').length + (pendingData.disputedCount ?? 0),
    translation: queueItems.filter((i) => i.kind === 'Translation').length,
  };

  const countsBySeries: Record<string, number> = {};
  const countsByChapter: Record<string, number> = {};

  for (const item of queueItems) {
    countsBySeries[item.seriesId] = (countsBySeries[item.seriesId] || 0) + 1;
    if (item.chapterId) {
      countsByChapter[item.chapterId] = (countsByChapter[item.chapterId] || 0) + 1;
    }
  }

  const queueCountsBySeries: EditorDashboardSeriesCount[] = Object.entries(countsBySeries).map(
    ([seriesId, count]) => ({ seriesId, count }),
  );

  const queueCountsByChapter: EditorDashboardChapterCount[] = Object.entries(countsByChapter).map(
    ([chapterId, count]) => ({ chapterId, count }),
  );

  return {
    queue: queueItems,
    waitingOnOthers,
    countsByKind,
    queueCountsBySeries,
    queueCountsByChapter,
    countsBySeries,
    countsByChapter,
    openChangeRequests: pendingData.openChangeRequests,
    resubmittedCount: pendingData.resubmittedCount,
    disputedCount: pendingData.disputedCount,
    avgReviewHours: pendingData.avgReviewHours,
    avgReviewHoursPrevWeek: pendingData.avgReviewHoursPrevWeek,
    processedByDay: pendingData.processedByDay,
  };
}

/**
 * Invalidate cache của editor dashboard trên TanStack Query.
 */
export function invalidateEditorQueue(
  queryClient: QueryClient,
  workspaceId?: string,
): Promise<void> {
  if (workspaceId) {
    return queryClient.invalidateQueries({
      queryKey: [EDITOR_DASHBOARD_QUERY_KEY, workspaceId],
    });
  }
  return queryClient.invalidateQueries({
    queryKey: [EDITOR_DASHBOARD_QUERY_KEY],
  });
}

export interface UseEditorQueueResult {
  queue: EditorQueueItem[];
  waitingOnOthers: EditorQueueItem[];
  countsByKind: EditorDashboardCountsByKind;
  countsBySeries: Record<string, number>;
  countsByChapter: Record<string, number>;
  queueCountsBySeries: EditorDashboardSeriesCount[];
  queueCountsByChapter: EditorDashboardChapterCount[];
  openChangeRequests: number;
  resubmittedCount: number;
  disputedCount: number | null;
  avgReviewHours: number | null;
  avgReviewHoursPrevWeek: number | null;
  processedByDay: EditorDashboard['processedByDay'];
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => Promise<unknown>;
}

/**
 * Hook mô hình "mục chờ bạn" của Editor dùng chung cho E01, E02, E04, E07 và Sidebar.
 * Tuân thủ EDITOR_SCREENS_DETAIL.md §1.3 và §1.1.
 */
export function useEditorQueue(
  workspaceId: string,
  options?: FetchEditorDashboardOptions,
): UseEditorQueueResult {
  const query = useQuery({
    queryKey: [...getEditorDashboardQueryKey(workspaceId), options?.currentUserId ?? ''],
    queryFn: () => fetchEditorDashboard(workspaceId, options),
    enabled: Boolean(workspaceId),
    staleTime: 30 * 1000,
  });

  const data = query.data;

  return {
    queue: data?.queue ?? [],
    waitingOnOthers: data?.waitingOnOthers ?? [],
    countsByKind: data?.countsByKind ?? {
      bible: 0,
      script: 0,
      layout: 0,
      page: 0,
      resubmitted: 0,
      dispute: 0,
      translation: 0,
    },
    countsBySeries: data?.countsBySeries ?? {},
    countsByChapter: data?.countsByChapter ?? {},
    queueCountsBySeries: data?.queueCountsBySeries ?? [],
    queueCountsByChapter: data?.queueCountsByChapter ?? [],
    openChangeRequests: data?.openChangeRequests ?? 0,
    resubmittedCount: data?.resubmittedCount ?? 0,
    disputedCount: data?.disputedCount ?? null,
    avgReviewHours: data?.avgReviewHours ?? null,
    avgReviewHoursPrevWeek: data?.avgReviewHoursPrevWeek ?? null,
    processedByDay: data?.processedByDay ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}
