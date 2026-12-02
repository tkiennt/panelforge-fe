import { useCallback, useMemo } from 'react';
import { useQueries, useQuery, type QueryClient, type UseQueryResult } from '@tanstack/react-query';
import { assignmentService } from '@/services/assignment.service';
import { bibleService } from '@/services/bible.service';
import { chapterService } from '@/services/chapter.service';
import { chapterEditionService, type ChapterEditionDto } from '@/services/chapter-edition.service';
import { seriesService, type SeriesDto } from '@/services/series.service';
import { workspaceService } from '@/services/workspace.service';
import { pipelineService, type SeriesPipelineDto } from '@/services/pipeline.service';
import { resolveApprovalGateStages } from '@/roles/editor/views/scroll-review/scrollReviewUtils';
import { getStoredCurrentUserId, readCachedWorkspace } from '@/types/workspace';
import type { WorkspaceRole } from '@/types';
import type {
  ChangeRequestDto,
  ChangeRequestStatus,
  ChapterReviewStatsDto,
  SeriesReviewStatsDto,
} from '@/types/pipeline';
import type {
  EditorDashboard,
  EditorDashboardChapterCount,
  EditorDashboardCountsByKind,
  EditorDashboardErrors,
  EditorDashboardSeriesCount,
  EditorProcessedByDay,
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
  const heldByOthers: EditorQueueItem[] = [];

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
    heldByUserId: string | null;
    heldByName?: string | null;
    earliestSubmittedAt: string | null;
    firstTaskId: string;
    taskIds: string[];
  }

  const gridGroups = new Map<string, GridTaskAccumulator>();

  try {
    const taskGridQueue = await assignmentService.getTaskGridReviewQueue(workspaceId);
    for (const item of taskGridQueue) {
      if (!editorSeriesIds.has(item.seriesId)) {
        continue;
      }
      if (currentUserId && item.assigneeUserId === currentUserId) {
        continue;
      }

      const heldByUserId =
        item.reviewerUserId && currentUserId && item.reviewerUserId !== currentUserId
          ? item.reviewerUserId
          : null;
      const pipeline = pipelineMap.get(item.seriesId);
      const kind = determineGridItemKind(pipeline, item.pipelineStageId);
      const seriesTitle = item.seriesTitle || seriesMap.get(item.seriesId)?.title || null;
      const groupKey = `${item.seriesId}::${item.chapterId}::${kind}::${heldByUserId ?? ''}`;

      const existing = gridGroups.get(groupKey);
      const submittedAt = item.submittedAt || null;
      const fromUserName =
        (item.assigneeUserId
          ? memberMap.get(item.assigneeUserId)?.fullName || memberMap.get(item.assigneeUserId)?.name
          : null) ?? null;

      if (existing) {
        existing.taskIds.push(item.taskId);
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
          heldByUserId,
          heldByName:
            item.reviewerName ??
            (heldByUserId
              ? memberMap.get(heldByUserId)?.fullName || memberMap.get(heldByUserId)?.name
              : null) ??
            null,
          earliestSubmittedAt: submittedAt,
          firstTaskId: item.taskId,
          taskIds: [item.taskId],
        });
      }
    }
  } catch (err) {
    errors.taskGrid = err;
  }

  for (const acc of gridGroups.values()) {
    acc.pages.sort((a, b) => a - b);
    (acc.heldByUserId ? heldByOthers : queueItems).push({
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
      heldByUserId: acc.heldByUserId,
      heldByName: acc.heldByName,
      waitingSince: acc.earliestSubmittedAt,
      taskIds: acc.taskIds,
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
    openChangeRequests: null,
    resubmittedCount: null,
    disputedCount: null,
    avgReviewHours: null,
    avgReviewHoursPrevWeek: null,
    processedByDay: null,
  };

  try {
    pendingData = await getPendingEditorDashboardFields(workspaceId);
  } catch (err) {
    errors.pending = err;
  }

  queueItems.sort(compareWaitingSince);
  waitingOnOthers.sort(compareWaitingSince);
  heldByOthers.sort(compareWaitingSince);

  const memberNames: Record<string, string> = {};
  for (const [id, m] of memberMap) {
    const name = m.fullName || m.name;
    if (name) memberNames[id] = name;
  }

  return {
    queue: queueItems,
    waitingOnOthers,
    heldByOthers,
    ...summarizeQueue(queueItems),
    openChangeRequests: pendingData.openChangeRequests,
    resubmittedCount: pendingData.resubmittedCount,
    disputedCount: pendingData.disputedCount,
    avgReviewHours: pendingData.avgReviewHours,
    avgReviewHoursPrevWeek: pendingData.avgReviewHoursPrevWeek,
    processedByDay: pendingData.processedByDay,
    errors,
    editorSeries: editorSeries.map((s) => ({ id: s.id, title: s.title })),
    memberNames,
  };
}

export function summarizeQueue(queueItems: EditorQueueItem[]) {
  const countsByKind: EditorDashboardCountsByKind = {
    bible: queueItems.filter((i) => i.kind === 'Bible').length,
    script: queueItems.filter((i) => i.kind === 'Script').length,
    layout: queueItems.filter((i) => i.kind === 'Layout').length,
    page: queueItems.filter((i) => i.kind === 'Page').length,
    resubmitted: queueItems.filter((i) => i.kind === 'Resubmitted' || i.isResubmission).length,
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
    countsByKind,
    queueCountsBySeries,
    queueCountsByChapter,
    countsBySeries,
    countsByChapter,
  };
}

export function getSeriesReviewStatsQueryKey(seriesId: string) {
  return ['series', seriesId, 'reviewStats'] as const;
}

export interface ReviewStatsSummary {
  openChangeRequests: number;
  resubmittedCount: number;
  avgReviewHours: number | null;
  processedByDay: EditorProcessedByDay[];
}

/**
 * Gộp review-stats của nhiều series. Thời gian duyệt TB là trung bình có trọng số theo số quyết định
 * (approved + rejected) trong `decisions` của từng series.
 */
export function summarizeReviewStats(stats: SeriesReviewStatsDto[]): ReviewStatsSummary {
  let openChangeRequests = 0;
  let resubmittedCount = 0;
  let weightedHours = 0;
  let weight = 0;
  const byDate = new Map<string, EditorProcessedByDay>();

  for (const s of stats) {
    for (const ch of s.chapters ?? []) {
      openChangeRequests += ch.openChangeRequests;
      resubmittedCount += ch.resolvedChangeRequests;
    }
    let decided = 0;
    for (const d of s.decisions ?? []) {
      decided += d.approved + d.rejected;
      const date = d.date.slice(0, 10);
      const day = byDate.get(date) ?? { date, approved: 0, changesRequested: 0 };
      day.approved += d.approved;
      day.changesRequested += d.rejected;
      byDate.set(date, day);
    }
    if (s.avgReviewHours != null && decided > 0) {
      weightedHours += s.avgReviewHours * decided;
      weight += decided;
    }
  }

  return {
    openChangeRequests,
    resubmittedCount,
    avgReviewHours: weight > 0 ? weightedHours / weight : null,
    processedByDay: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-7),
  };
}

export interface ReviewStatsChapterRow {
  seriesId: string;
  seriesTitle: string;
  chapter: ChapterReviewStatsDto;
}

export function buildTranslationItems(
  rows: ReviewStatsChapterRow[],
  editionsByRow: Array<ChapterEditionDto[] | undefined>,
  currentUserId: string | null,
): EditorQueueItem[] {
  const queue: EditorQueueItem[] = [];

  rows.forEach((row, idx) => {
    for (const edition of editionsByRow[idx] ?? []) {
      if (edition.status !== 'InReview') continue;
      const translatorId = edition.assigneeUserId ?? edition.translatorUserId ?? null;
      if (currentUserId && translatorId === currentUserId) continue;
      queue.push({
        id: `translation-${edition.id}`,
        kind: 'Translation',
        phase: 'Translation',
        seriesId: row.seriesId,
        seriesTitle: row.seriesTitle,
        chapterId: row.chapter.chapterId,
        chapterNumber: row.chapter.chapterNumber,
        chapterTitle: row.chapter.title ?? null,
        language: edition.languageCode,
        fromUserId: translatorId,
        fromUserName: edition.assigneeName ?? edition.translatorName ?? null,
        waitingSince: edition.updatedAt ?? edition.createdAt ?? null,
        target: {
          screen: 'E12',
          chapterId: row.chapter.chapterId,
          lang: edition.languageCode,
        },
      });
    }
  });

  return queue;
}

const CHANGE_REQUEST_STATUSES = ['Open', 'Resolved', 'Verified', 'Rejected'] as const;

function changeRequestStatusName(status: ChangeRequestStatus): string {
  return typeof status === 'number' ? (CHANGE_REQUEST_STATUSES[status] ?? String(status)) : status;
}

interface ChangeRequestItems {
  queue: EditorQueueItem[];
  waitingOnOthers: EditorQueueItem[];
  /** Ô lưới V3 có yêu cầu sửa của bạn đã được nộp lại. */
  resubmittedTaskIds: Set<string>;
}

/**
 * Chỉ xét yêu cầu sửa do chính Editor tạo.
 * - `Resolved`: ô lưới V3 (`stageTaskId`) đã quay lại hàng chờ qua task-grid nên chỉ gắn cờ nộp lại;
 *   assignment V2 tạo mục "Nộp lại".
 * - `Open` bị phản đối sau lần sửa gần nhất (`objectedAt` > `resolvedAt`) → "Tranh luận".
 * - `Open` còn lại → "Đang chờ người khác".
 */
export function buildChangeRequestItems(
  rows: ReviewStatsChapterRow[],
  changeRequestsByRow: Array<ChangeRequestDto[] | undefined>,
  currentUserId: string,
  memberNames: Record<string, string>,
): ChangeRequestItems {
  const queue: EditorQueueItem[] = [];
  const waitingOnOthers: EditorQueueItem[] = [];
  const resubmittedTaskIds = new Set<string>();

  rows.forEach((row, idx) => {
    const resubmitted = new Map<string, EditorQueueItem>();
    const waiting = new Map<string, EditorQueueItem>();

    for (const cr of changeRequestsByRow[idx] ?? []) {
      if (cr.createdByUserId !== currentUserId) continue;
      const status = changeRequestStatusName(cr.status);

      if (status === 'Resolved' && cr.stageTaskId) {
        resubmittedTaskIds.add(cr.stageTaskId);
        continue;
      }

      const groupKey = cr.stageTaskId ?? cr.assignmentId;
      const base = {
        phase: 'Production' as const,
        seriesId: row.seriesId,
        seriesTitle: row.seriesTitle,
        chapterId: row.chapter.chapterId,
        chapterNumber: row.chapter.chapterNumber,
        chapterTitle: row.chapter.title ?? null,
        pipelineStageId: cr.pipelineStageId ?? null,
        fromUserId: cr.responsibleUserId,
        fromUserName: memberNames[cr.responsibleUserId] ?? null,
        target: cr.stageTaskId
          ? {
              screen: 'E11' as const,
              chapterId: row.chapter.chapterId,
              source: 'grid' as const,
              stageId: cr.pipelineStageId ?? null,
            }
          : {
              screen: 'E11' as const,
              chapterId: row.chapter.chapterId,
              source: 'assignment' as const,
              assignmentId: cr.assignmentId,
            },
      };
      const objectedAt = cr.objectedAt ? Date.parse(cr.objectedAt) : null;
      const isDisputed =
        objectedAt != null && (!cr.resolvedAt || objectedAt > Date.parse(cr.resolvedAt));

      if (status === 'Resolved') {
        const since = cr.resolvedAt ?? cr.updatedAt ?? cr.createdAt ?? null;
        const existing = resubmitted.get(groupKey);
        if (!existing) {
          resubmitted.set(groupKey, {
            ...base,
            id: `resubmitted-${cr.id}`,
            kind: 'Resubmitted',
            feedbackText: cr.description,
            waitingSince: since,
          });
        } else if (since && (!existing.waitingSince || since < existing.waitingSince)) {
          existing.waitingSince = since;
        }
      } else if (status === 'Open' && isDisputed) {
        queue.push({
          ...base,
          id: `dispute-${cr.id}`,
          kind: 'Dispute',
          disputeReason: cr.objectionReason ?? null,
          waitingSince: cr.objectedAt ?? null,
        });
      } else if (status === 'Open' && !waiting.has(groupKey)) {
        waiting.set(groupKey, {
          ...base,
          id: `cr-open-${cr.id}`,
          kind: 'Page',
          waitingReason: 'changeRequestOpen',
          feedbackText: cr.description,
          waitingSince: cr.createdAt,
        });
      }
    }

    queue.push(...resubmitted.values());
    waitingOnOthers.push(...waiting.values());
  });

  return { queue, waitingOnOthers, resubmittedTaskIds };
}

interface CombinedQueries<T> {
  data: Array<T | undefined>;
  isPending: boolean;
  error: unknown;
  refetchErrored: () => Promise<unknown>;
}

function combineQueries<T>(results: Array<UseQueryResult<T>>): CombinedQueries<T> {
  return {
    data: results.map((r) => r.data),
    isPending: results.some((r) => r.isPending),
    error: results.find((r) => r.isError)?.error ?? null,
    refetchErrored: () => Promise.all(results.filter((r) => r.isError).map((r) => r.refetch())),
  };
}

const combineReviewStats = (results: Array<UseQueryResult<SeriesReviewStatsDto>>) =>
  combineQueries(results);
const combineEditions = (results: Array<UseQueryResult<ChapterEditionDto[]>>) =>
  combineQueries(results);
const combineChangeRequests = (results: Array<UseQueryResult<ChangeRequestDto[]>>) =>
  combineQueries(results);

const NO_SERIES: Array<{ id: string; title: string }> = [];
const NO_NAMES: Record<string, string> = {};
const NO_ITEMS: EditorQueueItem[] = [];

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
  /** Ô lưới do Editor khác đang giữ: chỉ hiện ở E02, không tính vào KPI hay badge. */
  heldByOthers?: EditorQueueItem[];
  countsByKind: EditorDashboardCountsByKind;
  countsBySeries: Record<string, number>;
  countsByChapter: Record<string, number>;
  queueCountsBySeries: EditorDashboardSeriesCount[];
  queueCountsByChapter: EditorDashboardChapterCount[];
  /** Tính cho cả các series bạn duyệt (review-stats); null khi nguồn chưa có hoặc lỗi. */
  openChangeRequests: number | null;
  resubmittedCount: number | null;
  /** null khi chưa nạp xong yêu cầu sửa: màn dùng ẩn KPI tranh luận. */
  disputedCount: number | null;
  avgReviewHours: number | null;
  avgReviewHoursPrevWeek: number | null;
  processedByDay: EditorProcessedByDay[] | null;
  /** Lỗi nguồn review-stats (KPI yêu cầu sửa, thời gian duyệt, biểu đồ 7 ngày). */
  reviewStatsError?: unknown;
  isReviewStatsLoading?: boolean;
  refetchReviewStats?: () => Promise<unknown>;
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
  const currentUserId = options?.currentUserId ?? getStoredCurrentUserId();
  const editorSeries = data?.editorSeries ?? NO_SERIES;
  const memberNames = data?.memberNames ?? NO_NAMES;

  const reviewStats = useQueries({
    queries: editorSeries.map((s) => ({
      queryKey: getSeriesReviewStatsQueryKey(s.id),
      queryFn: () => assignmentService.getSeriesReviewStats(s.id),
      enabled: Boolean(s.id),
    })),
    combine: combineReviewStats,
  });

  const chapterRows = useMemo<ReviewStatsChapterRow[]>(
    () =>
      editorSeries.flatMap((s, idx) =>
        (reviewStats.data[idx]?.chapters ?? []).map((chapter) => ({
          seriesId: s.id,
          seriesTitle: s.title,
          chapter,
        })),
      ),
    [editorSeries, reviewStats.data],
  );

  const editionRows = useMemo(
    () => chapterRows.filter((r) => (r.chapter.editionsInReview ?? 0) > 0),
    [chapterRows],
  );
  const changeRequestRows = useMemo(
    () =>
      currentUserId
        ? chapterRows.filter(
            (r) => r.chapter.openChangeRequests + r.chapter.resolvedChangeRequests > 0,
          )
        : [],
    [chapterRows, currentUserId],
  );

  const editions = useQueries({
    queries: editionRows.map((r) => ({
      queryKey: ['chapter-editions', r.chapter.chapterId],
      queryFn: () => chapterEditionService.getChapterEditions(r.chapter.chapterId),
      staleTime: 30 * 1000,
    })),
    combine: combineEditions,
  });

  const changeRequests = useQueries({
    queries: changeRequestRows.map((r) => ({
      queryKey: ['chapters', r.chapter.chapterId, 'changeRequests', 'strict'],
      queryFn: () => assignmentService.fetchChangeRequests(r.chapter.chapterId),
    })),
    combine: combineChangeRequests,
  });

  const merged = useMemo(() => {
    const translation = buildTranslationItems(editionRows, editions.data, currentUserId);
    const crItems = currentUserId
      ? buildChangeRequestItems(changeRequestRows, changeRequests.data, currentUserId, memberNames)
      : { queue: [], waitingOnOthers: [], resubmittedTaskIds: new Set<string>() };
    const assignmentIdOf = (item: EditorQueueItem) =>
      item.target.source === 'assignment' ? (item.target.assignmentId ?? null) : null;
    // Assignment V2 đã nộp lại có thể đã nằm trong hàng chờ: chỉ gắn cờ, không tạo mục trùng.
    const resubmittedByAssignmentId = new Map<string, EditorQueueItem>();
    for (const i of crItems.queue) {
      const assignmentId = i.kind === 'Resubmitted' ? assignmentIdOf(i) : null;
      if (assignmentId) resubmittedByAssignmentId.set(assignmentId, i);
    }
    const baseAssignmentIds = new Set<string>();
    const baseQueue = (data?.queue ?? []).map((item) => {
      const assignmentId = assignmentIdOf(item);
      if (assignmentId) baseAssignmentIds.add(assignmentId);
      const v2Resubmitted = assignmentId ? resubmittedByAssignmentId.get(assignmentId) : undefined;
      if (v2Resubmitted) {
        return {
          ...item,
          isResubmission: true,
          feedbackText: item.feedbackText ?? v2Resubmitted.feedbackText ?? null,
        };
      }
      return item.taskIds?.some((id) => crItems.resubmittedTaskIds.has(id))
        ? { ...item, isResubmission: true }
        : item;
    });
    const crQueue = crItems.queue.filter((i) => {
      if (i.kind !== 'Resubmitted') return true;
      const assignmentId = assignmentIdOf(i);
      return !assignmentId || !baseAssignmentIds.has(assignmentId);
    });
    const queue = [...baseQueue, ...translation, ...crQueue].sort(compareWaitingSince);
    const waitingOnOthers = [...(data?.waitingOnOthers ?? []), ...crItems.waitingOnOthers].sort(
      compareWaitingSince,
    );
    return { queue, waitingOnOthers, ...summarizeQueue(queue) };
  }, [
    data,
    editionRows,
    editions.data,
    changeRequestRows,
    changeRequests.data,
    currentUserId,
    memberNames,
  ]);

  const statsReady =
    Boolean(data) && !data?.errors?.series && !reviewStats.isPending && !reviewStats.error;
  const statsSummary = useMemo(
    () =>
      statsReady
        ? summarizeReviewStats(reviewStats.data.filter((d): d is SeriesReviewStatsDto => !!d))
        : null,
    [statsReady, reviewStats.data],
  );
  const disputesReady =
    statsReady && Boolean(currentUserId) && !changeRequests.isPending && !changeRequests.error;

  const errors = useMemo<EditorDashboardErrors>(() => {
    const all: EditorDashboardErrors = { ...(data?.errors ?? {}) };
    if (changeRequests.error) all.changeRequests = changeRequests.error;
    if (editions.error) all.editions = editions.error;
    return all;
  }, [data?.errors, changeRequests.error, editions.error]);

  const hasErrors = Boolean(query.isError || Object.keys(errors).length > 0);
  const activeError = query.error || (Object.keys(errors).length > 0 ? errors : null);
  const refetchMain = query.refetch;
  const refetchEditions = editions.refetchErrored;
  const refetchChangeRequests = changeRequests.refetchErrored;
  const refetch = useCallback(
    () => Promise.all([refetchMain(), refetchEditions(), refetchChangeRequests()]),
    [refetchMain, refetchEditions, refetchChangeRequests],
  );

  return {
    queue: merged.queue,
    waitingOnOthers: merged.waitingOnOthers,
    heldByOthers: data?.heldByOthers ?? NO_ITEMS,
    countsByKind: merged.countsByKind,
    countsBySeries: merged.countsBySeries,
    countsByChapter: merged.countsByChapter,
    queueCountsBySeries: merged.queueCountsBySeries,
    queueCountsByChapter: merged.queueCountsByChapter,
    openChangeRequests: data?.openChangeRequests ?? statsSummary?.openChangeRequests ?? null,
    resubmittedCount: data?.resubmittedCount ?? statsSummary?.resubmittedCount ?? null,
    disputedCount: data?.disputedCount ?? (disputesReady ? merged.countsByKind.dispute : null),
    avgReviewHours: data?.avgReviewHours ?? statsSummary?.avgReviewHours ?? null,
    avgReviewHoursPrevWeek: data?.avgReviewHoursPrevWeek ?? null,
    processedByDay: data?.processedByDay ?? statsSummary?.processedByDay ?? null,
    reviewStatsError: reviewStats.error,
    isReviewStatsLoading: query.isLoading || reviewStats.isPending,
    refetchReviewStats: reviewStats.refetchErrored,
    errors,
    isLoading: query.isLoading,
    isError: hasErrors,
    error: activeError,
    refetch,
  };
}
