import { useQuery, type QueryClient } from '@tanstack/react-query';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { chapterService } from '@/services/chapter.service';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import { pipelineService, type SeriesPipelineDto } from '@/services/pipeline.service';
import { resolveApprovalGateStages } from '@/roles/editor/views/scroll-review/scrollReviewUtils';
import { getStoredCurrentUserId, readCachedWorkspace } from '@/types/workspace';
import type { WorkspaceRole } from '@/types';
import type {
  EditorDashboard,
  EditorDashboardChapterCount,
  EditorDashboardCountsByKind,
  EditorDashboardErrors,
  EditorDashboardSeriesCount,
  EditorQueueItem,
  EditorQueueKind,
} from '@/types/editorDashboard';
import {
  getPendingEditorDashboardFields,
  type PendingEditorDashboardFields,
} from '@/services/pending/editorDashboard.adapter';

export const EDITOR_DASHBOARD_QUERY_KEY = 'editor-dashboard';

export function getEditorDashboardQueryKey(workspaceId: string) {
  return [EDITOR_DASHBOARD_QUERY_KEY, workspaceId] as const;
}

export interface FetchEditorDashboardOptions {
  currentUserId?: string | null;
  workspaceRole?: WorkspaceRole | string | null;
  activeProjectRoles?: string[];
  seriesRoles?: Record<string, string[] | string>;
  members?: Array<{ userId?: string; id?: string; fullName?: string; name?: string }>;
}

function isRoleEditor(role?: string | number | null): boolean {
  if (role == null) return false;
  const s = String(role).toUpperCase();
  return s === 'EDITOR' || s === '4';
}

export function filterEditorSeries(
  seriesList: SeriesDto[],
  currentUserId: string | null,
  wsRole: string,
  options?: FetchEditorDashboardOptions,
): SeriesDto[] {
  const hasSeriesRoleInOptions = Boolean(
    options?.seriesRoles && Object.keys(options.seriesRoles).length > 0,
  );
  const hasActiveProjectRoles = Boolean(
    options?.activeProjectRoles && options.activeProjectRoles.length > 0,
  );
  const hasAnySeriesLevelRole =
    hasSeriesRoleInOptions ||
    hasActiveProjectRoles ||
    seriesList.some(
      (s) =>
        (s as { currentUserRole?: string | number | null }).currentUserRole != null ||
        Boolean((s as { members?: Array<{ userId?: string; role?: string }> }).members?.length),
    );

  if (!hasAnySeriesLevelRole) {
    if (wsRole === 'EDITOR') {
      return seriesList;
    }
    return [];
  }

  return seriesList.filter((s) => {
    if (options?.seriesRoles?.[s.id]) {
      const r = options.seriesRoles[s.id];
      if (Array.isArray(r)) {
        return r.some((role) => isRoleEditor(role));
      }
      return isRoleEditor(r);
    }

    const sRole = (s as { currentUserRole?: string | number | null }).currentUserRole;
    if (sRole != null) {
      return isRoleEditor(sRole);
    }

    const members = (
      s as {
        members?: Array<{ userId?: string; id?: string; role?: string; roles?: string[] }>;
      }
    ).members;
    if (members && currentUserId) {
      const userMember = members.find((m) => m.userId === currentUserId || m.id === currentUserId);
      if (userMember) {
        if (userMember.roles) {
          return userMember.roles.some((r) => isRoleEditor(r));
        }
        return isRoleEditor(userMember.role);
      }
    }

    if (hasActiveProjectRoles && options?.activeProjectRoles) {
      return options.activeProjectRoles.some((r) => isRoleEditor(r));
    }

    return false;
  });
}

export function determineGridItemKind(
  seriesPipeline: SeriesPipelineDto | undefined,
  pipelineStageId?: string | null,
): 'Layout' | 'Page' {
  if (!seriesPipeline || !pipelineStageId) {
    return 'Layout';
  }
  const stages = seriesPipeline.stages ?? [];
  const gateStages = resolveApprovalGateStages(stages);
  if (gateStages.length === 0) {
    return 'Layout';
  }
  const firstGate = gateStages[0];
  const itemStage = stages.find((st) => st.id === pipelineStageId);
  if (!itemStage) {
    return 'Layout';
  }
  return itemStage.stageOrder <= firstGate.stageOrder ? 'Layout' : 'Page';
}

function compareWaitingSince(a: EditorQueueItem, b: EditorQueueItem): number {
  if (a.waitingSince == null && b.waitingSince == null) return 0;
  if (a.waitingSince == null) return 1;
  if (b.waitingSince == null) return -1;
  return new Date(a.waitingSince).getTime() - new Date(b.waitingSince).getTime();
}

export async function fetchEditorDashboard(
  workspaceId: string,
  options?: FetchEditorDashboardOptions,
): Promise<EditorDashboard> {
  const currentUserId = options?.currentUserId ?? getStoredCurrentUserId();
  const errors: EditorDashboardErrors = {};

  let seriesList: SeriesDto[] = [];
  try {
    seriesList = await seriesService.getSeriesList(workspaceId);
  } catch (err) {
    errors.series = err;
  }

  const cachedWs = readCachedWorkspace();
  const wsRole = (options?.workspaceRole || cachedWs?.currentUserRole || '').toUpperCase();
  const editorSeries = filterEditorSeries(seriesList, currentUserId, wsRole, options);
  const editorSeriesIds = new Set(editorSeries.map((s) => s.id));
  const seriesMap = new Map<string, SeriesDto>(seriesList.map((s) => [s.id, s]));

  const memberMap = new Map<string, { fullName?: string; name?: string }>();
  if (options?.members && options.members.length > 0) {
    for (const m of options.members) {
      const id = m.userId || m.id;
      if (id) memberMap.set(id, m);
    }
  } else {
    try {
      const members = await workspaceService.getMembers(workspaceId);
      for (const m of members) {
        if (m.userId) memberMap.set(m.userId, m);
      }
    } catch (err) {
      errors.members = err;
    }
  }

  const pipelineMap = new Map<string, SeriesPipelineDto>();
  const pipelineResults = await Promise.allSettled(
    editorSeries.map((s) => pipelineService.getSeriesPipeline(s.id)),
  );
  editorSeries.forEach((s, idx) => {
    const res = pipelineResults[idx];
    if (res.status === 'fulfilled') {
      pipelineMap.set(s.id, res.value);
    } else {
      errors.pipeline = res.reason;
    }
  });

  const queueItems: EditorQueueItem[] = [];
  const waitingOnOthers: EditorQueueItem[] = [];

  interface GridTaskAccumulator {
    seriesId: string;
    seriesTitle?: string | null;
    chapterId: string;
    chapterNumber: number;
    kind: 'Layout' | 'Page';
    stageName: string;
    stageSlug?: string;
    pipelineStageId?: string;
    pages: number[];
    fromUserId?: string | null;
    fromUserName?: string | null;
    heldByName?: string | null;
    earliestSubmittedAt: string | null;
    firstTaskId: string;
  }

  const gridGroups = new Map<string, GridTaskAccumulator>();

  try {
    const taskGridQueue = await assignmentService.getTaskGridReviewQueue(workspaceId);
    for (const item of taskGridQueue) {
      if (!editorSeriesIds.has(item.seriesId)) {
        continue;
      }
      if (item.reviewerUserId && currentUserId && item.reviewerUserId !== currentUserId) {
        continue;
      }
      if (currentUserId && item.assigneeUserId === currentUserId) {
        continue;
      }

      const pipeline = pipelineMap.get(item.seriesId);
      const kind = determineGridItemKind(pipeline, item.pipelineStageId);
      const seriesTitle = item.seriesTitle || seriesMap.get(item.seriesId)?.title || null;
      const groupKey = `${item.seriesId}::${item.chapterId}::${kind}`;

      const existing = gridGroups.get(groupKey);
      const submittedAt = item.submittedAt || null;
      const fromUserName =
        (item.assigneeUserId
          ? memberMap.get(item.assigneeUserId)?.fullName || memberMap.get(item.assigneeUserId)?.name
          : null) ?? null;

      if (existing) {
        if (item.pageNumber && !existing.pages.includes(item.pageNumber)) {
          existing.pages.push(item.pageNumber);
        }
        if (
          submittedAt &&
          (!existing.earliestSubmittedAt ||
            new Date(submittedAt).getTime() < new Date(existing.earliestSubmittedAt).getTime())
        ) {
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
          stageSlug: item.pipelineStageId,
          pipelineStageId: item.pipelineStageId,
          pages: item.pageNumber ? [item.pageNumber] : [],
          fromUserId: item.assigneeUserId ?? null,
          fromUserName,
          heldByName: item.reviewerName ?? null,
          earliestSubmittedAt: submittedAt,
          firstTaskId: item.taskId,
        });
      }
    }
  } catch (err) {
    errors.taskGrid = err;
  }

  for (const acc of gridGroups.values()) {
    acc.pages.sort((a, b) => a - b);
    queueItems.push({
      id: `grid-${acc.firstTaskId}`,
      kind: acc.kind,
      phase: 'Production',
      seriesId: acc.seriesId,
      seriesTitle: acc.seriesTitle,
      chapterId: acc.chapterId,
      chapterNumber: acc.chapterNumber,
      pageNumbers: acc.pages.length > 0 ? acc.pages : undefined,
      pageCount: acc.pages.length,
      stageName: acc.stageName,
      stageSlug: acc.stageSlug,
      pipelineStageId: acc.pipelineStageId,
      fromUserId: acc.fromUserId,
      fromUserName: acc.fromUserName,
      heldByName: acc.heldByName,
      waitingSince: acc.earliestSubmittedAt,
      target: {
        screen: 'E11',
        chapterId: acc.chapterId,
        page: acc.pages[0] ?? undefined,
        taskId: acc.firstTaskId,
        source: 'grid',
        stageId: acc.pipelineStageId ?? null,
      },
    });
  }

  await Promise.all(
    editorSeries.map(async (s) => {
      try {
        const bibleQueue = await bibleService.getBibleDesignQueue(s.id);
        for (const b of bibleQueue) {
          const isPending =
            b.reviewStatus === 'ConceptSubmitted' || (b.reviewStatus as unknown) === 2;
          if (!isPending) continue;

          const fromUserName =
            (b.artistUserId
              ? memberMap.get(b.artistUserId)?.fullName || memberMap.get(b.artistUserId)?.name
              : null) ?? null;

          queueItems.push({
            id: `bible-${b.revisionId || b.entryId}`,
            kind: 'Bible',
            phase: 'PreProduction',
            seriesId: s.id,
            seriesTitle: s.title,
            entryName: b.name,
            entryCode: b.code,
            category: b.category != null ? String(b.category) : undefined,
            fromUserId: b.artistUserId ?? null,
            fromUserName,
            waitingSince: b.updatedAt || b.createdAt || null,
            target: {
              screen: 'E05',
              entryId: b.entryId,
              revisionId: b.revisionId,
            },
          });
        }
      } catch (err) {
        errors.bible = err;
      }

      try {
        const chapterRes = await chapterService.getChaptersBySeries(s.id, 1, 100);
        const chapters = chapterRes?.items ?? [];
        const inReviewChapters = chapters.filter((ch) => ch.scriptStatus === 'InReview');

        const commentResults = await Promise.allSettled(
          inReviewChapters.map((ch) => chapterService.getScriptComments(ch.id)),
        );

        inReviewChapters.forEach((ch, idx) => {
          const commentRes = commentResults[idx];
          let hasOpenCommentsByMe = false;
          if (commentRes.status === 'fulfilled') {
            const comments = commentRes.value ?? [];
            hasOpenCommentsByMe = comments.some(
              (cm) =>
                cm.authorUserId === currentUserId &&
                !cm.isResolved &&
                !cm.resolvedAt &&
                !cm.withdrawnAt,
            );
          } else {
            errors.chapters = commentRes.reason;
          }

          const scriptItem: EditorQueueItem = {
            id: `script-${ch.id}`,
            kind: 'Script',
            phase: 'PreProduction',
            seriesId: s.id,
            seriesTitle: s.title,
            chapterId: ch.id,
            chapterNumber: ch.chapterNumber,
            chapterTitle: ch.title ?? null,
            waitingSince: ch.scriptSubmittedAt || ch.updatedAt || ch.createdAt || null,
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
        });
      } catch (err) {
        errors.chapters = err;
      }

      try {
        const v2Queue = await assignmentService.getEditorReviewQueue(s.id);
        for (const item of v2Queue) {
          if (item.isSelfSubmission || (currentUserId && item.assigneeUserId === currentUserId)) {
            continue;
          }

          const isDup = queueItems.some(
            (q) =>
              q.chapterId === item.chapterId &&
              q.kind === (item.gate === 'gate1' ? 'Layout' : 'Page'),
          );
          if (isDup) continue;

          const pipeline = pipelineMap.get(s.id);
          const kind: EditorQueueKind = item.pipelineStageId
            ? determineGridItemKind(pipeline, item.pipelineStageId)
            : item.gate === 'gate1'
              ? 'Layout'
              : 'Page';

          const fromUserName =
            item.assigneeName ??
            (item.assigneeUserId
              ? memberMap.get(item.assigneeUserId)?.fullName ||
                memberMap.get(item.assigneeUserId)?.name
              : null) ??
            null;

          queueItems.push({
            id: `v2-${item.assignmentId}`,
            kind,
            phase: 'Production',
            seriesId: s.id,
            seriesTitle: item.seriesTitle || s.title,
            chapterId: item.chapterId,
            chapterNumber: item.chapterNumber,
            chapterTitle: item.chapterTitle ?? null,
            stageName: item.stageName,
            stageSlug: item.stageSlug,
            pipelineStageId: item.pipelineStageId ?? null,
            fromUserId: item.assigneeUserId ?? null,
            fromUserName,
            waitingSince: item.submittedAt || item.createdAt || null,
            target: {
              screen: 'E11',
              chapterId: item.chapterId,
              source: 'assignment',
              assignmentId: item.assignmentId,
            },
          });
        }
      } catch (err) {
        errors.v2Queue = err;
      }
    }),
  );

  let pendingData: PendingEditorDashboardFields = {
    openChangeRequests: 0,
    resubmittedCount: 0,
    disputedCount: null,
    avgReviewHours: null,
    avgReviewHoursPrevWeek: null,
    processedByDay: [],
    disputeQueueItems: [],
    resubmittedQueueItems: [],
  };

  try {
    pendingData = await getPendingEditorDashboardFields(workspaceId);
  } catch (err) {
    errors.pending = err;
  }

  if (pendingData.disputeQueueItems?.length) {
    queueItems.push(...pendingData.disputeQueueItems);
  }
  if (pendingData.resubmittedQueueItems?.length) {
    queueItems.push(...pendingData.resubmittedQueueItems);
  }

  queueItems.sort(compareWaitingSince);
  waitingOnOthers.sort(compareWaitingSince);

  const countsByKind: EditorDashboardCountsByKind = {
    bible: queueItems.filter((i) => i.kind === 'Bible').length,
    script: queueItems.filter((i) => i.kind === 'Script').length,
    layout: queueItems.filter((i) => i.kind === 'Layout').length,
    page: queueItems.filter((i) => i.kind === 'Page').length,
    resubmitted: queueItems.filter((i) => i.kind === 'Resubmitted').length,
    dispute: queueItems.filter((i) => i.kind === 'Dispute').length,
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
    errors,
  };
}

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
  errors: EditorDashboardErrors;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => Promise<unknown>;
}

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
  const hasErrors = Boolean(query.isError || (data?.errors && Object.keys(data.errors).length > 0));
  const activeError =
    query.error || (data?.errors && Object.keys(data.errors).length > 0 ? data.errors : null);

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
    errors: data?.errors ?? {},
    isLoading: query.isLoading,
    isError: hasErrors,
    error: activeError,
    refetch: query.refetch,
  };
}
