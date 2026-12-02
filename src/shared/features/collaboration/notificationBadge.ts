import React from 'react';
import {
  Clock,
  FileEdit,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Bell,
  MessageSquare,
  type LucideIcon,
} from 'lucide-react';
import type { NotificationDto } from '@/types';
import { assignmentService } from '@/services/assignment.service';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import {
  buildArtistTaskGridUrl,
  buildChapterProductionUrl,
  buildEditorReviewQueueUrl,
  buildSeriesPath,
  buildSeriesWorkBoardUrl,
  buildWorkspacePath,
} from '@/app/routePaths';
import { resolveCurrentWorkspaceRole } from '@/app/workspaceRoleGuard';

export interface NotificationBadgeConfig {
  icon: LucideIcon;
  bg: string;
  text: string;
  border: string;
  containerClass: string;
}

export const getNotificationBadge = (type: string): NotificationBadgeConfig => {
  switch (type) {
    // 1. "Chá» duyá»‡t" (Pending Review / Submitted): DÃ¹ng icon Ä‘á»“ng há»“ (Clock) tÃ´ng cam (amber/orange) Ä‘á»“ng bá»™ vá»›i text "Chá» duyá»‡t"
    case 'AssignmentSubmitted':
    case 'ChapterReadyForPublication':
      return {
        icon: Clock,
        bg: 'bg-orange-50',
        text: 'text-orange-600',
        border: 'border-orange-200',
        containerClass: 'bg-orange-50 text-orange-600 border-orange-200',
      };

    // 2. "ÄÃ£ sá»­a xong" (Resolved / Revised): DÃ¹ng icon cÃ´ng cá»¥ chá»‰nh sá»­a (FileEdit) tÃ´ng mÃ u xanh dÆ°Æ¡ng (blue)
    case 'ChangeRequestResolved':
      return {
        icon: FileEdit,
        bg: 'bg-blue-50',
        text: 'text-blue-600',
        border: 'border-blue-200',
        containerClass: 'bg-blue-50 text-blue-600 border-blue-200',
      };

    // 3. "ChÆ°Æ¡ng Ä‘Ã£ xuáº¥t báº£n" / "ÄÃ£ duyá»‡t" (Published / Approved): Giá»¯ icon checkmark (CheckCircle2) vá»›i ná»n viá»n xanh lÃ¡ (emerald/green)
    case 'ChapterPublished':
    case 'AssignmentApproved':
    case 'AssignmentReady':
    case 'PageCommentResolved':
    case 'AiRunCompleted':
      return {
        icon: CheckCircle2,
        bg: 'bg-emerald-50',
        text: 'text-emerald-600',
        border: 'border-emerald-200',
        containerClass: 'bg-emerald-50 text-emerald-600 border-emerald-200',
      };

    // 4. CÃ¡c thÃ´ng bÃ¡o lá»—i / tá»« chá»‘i / cáº£nh bÃ¡o quÃ¡ háº¡n: DÃ¹ng icon cáº£nh bÃ¡o (AlertCircle / XCircle) tÃ´ng Ä‘á»/há»“ng
    case 'AssignmentChangesRequested':
    case 'ChangeRequestReopened':
    case 'ChapterReopened':
    case 'AssignmentOverdue':
    case 'ChangeRequestOverdue':
    case 'PageCommentReopened':
    case 'AiRunFailed':
      return {
        icon: AlertCircle,
        bg: 'bg-rose-50',
        text: 'text-rose-600',
        border: 'border-rose-200',
        containerClass: 'bg-rose-50 text-rose-600 border-rose-200',
      };

    // Sáº¯p Ä‘áº¿n háº¡n: TÃ´ng vÃ ng há»• phÃ¡ch (amber)
    case 'AssignmentDueSoon':
    case 'ChangeRequestDueSoon':
    case 'AiRunWaitingForHuman':
      return {
        icon: Clock,
        bg: 'bg-amber-50',
        text: 'text-amber-600',
        border: 'border-amber-200',
        containerClass: 'bg-amber-50 text-amber-600 border-amber-200',
      };

    // 5. ThÃ´ng bÃ¡o há»‡ thá»‘ng / tin nháº¯n / viá»‡c má»›i
    case 'AssignmentAssigned':
      return {
        icon: Bell,
        bg: 'bg-indigo-50',
        text: 'text-indigo-600',
        border: 'border-indigo-200',
        containerClass: 'bg-indigo-50 text-indigo-600 border-indigo-200',
      };

    // GÃ³p Ã½ (ká»‹ch báº£n, trang, concept) vÃ  tráº£ lá»i: dÃ¹ng icon tin nháº¯n tÃ´ng xanh da trá»i
    case 'ScriptCommentAdded':
    case 'PageCommentAdded':
    case 'ConceptCommentAdded':
    case 'ConceptCommentReplied':
    case 'AssignmentUpdated':
      return {
        icon: MessageSquare,
        bg: 'bg-sky-50',
        text: 'text-sky-600',
        border: 'border-sky-200',
        containerClass: 'bg-sky-50 text-sky-600 border-sky-200',
      };

    case 'AssignmentUnassigned':
      return {
        icon: XCircle,
        bg: 'bg-stone-100',
        text: 'text-stone-600',
        border: 'border-stone-200',
        containerClass: 'bg-stone-100 text-stone-600 border-stone-200',
      };

    default:
      return {
        icon: Bell,
        bg: 'bg-stone-100',
        text: 'text-stone-600',
        border: 'border-stone-200',
        containerClass: 'bg-stone-100 text-stone-600 border-stone-200',
      };
  }
};

/**
 * Đường dẫn chuẩn (routePaths) khi người dùng bấm một thông báo, theo vai hiện tại:
 * - Có trang chờ duyệt (`AssignmentSubmitted`): Editor mở tab Duyệt trang, Producer mở tab Đọc chương
 *   đúng trang; thiếu trang thì Editor mở Cần duyệt, Producer mở Bảng việc của series.
 * - Lưới V3 (`assignmentId == null`): Producer/Editor mở tab Lưới công đoạn, vai khác mở lưới việc.
 * - Chương sẵn sàng/phát hành: Producer mở Hậu kỳ, vai khác mở Đọc chương.
 * - Assignment V2: `my-work?chapterId=&assignmentId=`.
 * - Tự tra `seriesId` / `workspaceId` qua `chapterService` / `seriesService` khi đang đứng ngoài series.
 */
export async function resolveNotificationTargetPath(
  n: NotificationDto,
  ctx?: { workspaceId?: string; seriesId?: string },
): Promise<string | null> {
  let resolvedWsId = ctx?.workspaceId || undefined;
  let resolvedSeriesId = ctx?.seriesId || undefined;

  if (!resolvedWsId) {
    try {
      const savedWs = localStorage.getItem('activeWorkspace');
      const parsed = savedWs ? JSON.parse(savedWs) : null;
      if (parsed?.id && typeof parsed.id === 'string') {
        resolvedWsId = parsed.id;
      }
    } catch {
      // ignore malformed storage
    }
  }

  // ThÃ´ng bÃ¡o chá» duyá»‡t nhÆ°ng thiáº¿u chapterId: má»Ÿ BÃ n duyá»‡t náº¿u Ä‘Ã£ cÃ³ ngá»¯ cáº£nh Series
  const role = resolveCurrentWorkspaceRole();
  const isEditor = role === 'EDITOR';
  const isProducer = role === 'PRODUCER';
  const reviewQueueUrl = (wsId: string, seriesId: string, chapterId?: string) =>
    isEditor
      ? buildEditorReviewQueueUrl(wsId, seriesId)
      : buildSeriesWorkBoardUrl(wsId, seriesId, { chapterId });
  const taskGridUrl = (wsId: string, seriesId: string, chapterId: string) =>
    isEditor || isProducer
      ? buildChapterProductionUrl(wsId, seriesId, { chapterId, tab: 'grid' })
      : buildArtistTaskGridUrl(wsId, seriesId, chapterId);

  if (!n.chapterId) {
    if (n.type === 'AssignmentSubmitted' && resolvedWsId && resolvedSeriesId) {
      return reviewQueueUrl(resolvedWsId, resolvedSeriesId);
    }
    return null;
  }

  // LuÃ´n tra chÆ°Æ¡ng: thÃ´ng bÃ¡o cÃ³ thá»ƒ thuá»™c Series khÃ¡c Series Ä‘ang má»Ÿ (ctx.seriesId), dÃ¹ng ctx sáº½ má»Ÿ nháº§m Series.
  const chap = await chapterService.getChapterById(n.chapterId).catch(() => null);
  if (chap?.seriesId) {
    resolvedSeriesId = chap.seriesId;
  }

  if (resolvedSeriesId && (!resolvedWsId || (chap?.seriesId && chap.seriesId !== ctx?.seriesId))) {
    const ser = await seriesService.getSeriesById(resolvedSeriesId).catch(() => null);
    if (ser?.workspaceId) {
      resolvedWsId = ser.workspaceId;
    }
  }

  if (!resolvedWsId || !resolvedSeriesId) {
    return resolvedWsId ? buildWorkspacePath(resolvedWsId) : null;
  }

  if (
    n.type === 'ChapterReadyForPublication' ||
    n.type === 'ChapterReopened' ||
    n.type === 'ChapterPublished'
  ) {
    return buildChapterProductionUrl(resolvedWsId, resolvedSeriesId, {
      chapterId: n.chapterId,
      tab: isProducer ? 'postproduction' : 'read',
    });
  }

  if (n.type === 'AssignmentApproved') {
    if (!n.assignmentId) return taskGridUrl(resolvedWsId, resolvedSeriesId, n.chapterId);
    return buildSeriesPath(
      resolvedWsId,
      resolvedSeriesId,
      `artist?chapterId=${encodeURIComponent(n.chapterId)}`,
    );
  }

  // TASK-390 (D): ThÃ´ng bÃ¡o 'cÃ³ trang chá» duyá»‡t' â†’ má»Ÿ tháº³ng mÃ n cuá»™n dá»c Ä‘Ãºng chÆ°Æ¡ng + cÃ´ng Ä‘oáº¡n + trang; khÃ´ng cÃ³ thÃ¬ má»Ÿ BÃ n duyá»‡t.
  if (n.type === 'AssignmentSubmitted') {
    let targetPageId = n.pageId ?? null;
    let targetStageId = n.stageId ?? null;

    if ((!targetPageId || !targetStageId) && typeof assignmentService?.getTaskGrid === 'function') {
      const grid = await assignmentService.getTaskGrid(n.chapterId).catch(() => null);
      if (grid) {
        const enabledGates = [...(grid.stages ?? [])]
          .filter((s) => s.isEnabled !== false && s.isApprovalGate)
          .sort((a, b) => a.stageOrder - b.stageOrder);
        const gateOrder = new Map<string, number>(
          enabledGates.map((s) => [s.id, Number(s.stageOrder)]),
        );
        const pageNumberById = new Map<string, number>(
          (grid.pages ?? []).map((p) => [p.id, Number(p.pageNumber)]),
        );
        const pendingTasks = (grid.tasks ?? []).filter((tk) => {
          if (!tk.pageId) return false;
          const st = String(tk.status);
          if (st !== 'Submitted' && st !== 'UnderReview') return false;
          if (gateOrder.size > 0 && !gateOrder.has(tk.pipelineStageId)) return false;
          return true;
        });

        const matchedTask =
          (n.assignmentId ? pendingTasks.find((tk) => tk.id === n.assignmentId) : undefined) ??
          (targetPageId
            ? pendingTasks
                .filter((tk) => tk.pageId === targetPageId)
                .sort(
                  (a, b) =>
                    (gateOrder.get(a.pipelineStageId) ?? 99) -
                    (gateOrder.get(b.pipelineStageId) ?? 99),
                )[0]
            : undefined) ??
          pendingTasks.sort((a, b) => {
            const stageDiff =
              (gateOrder.get(a.pipelineStageId) ?? 99) - (gateOrder.get(b.pipelineStageId) ?? 99);
            if (stageDiff !== 0) return stageDiff;
            return (
              (pageNumberById.get(a.pageId ?? '') ?? 9999) -
              (pageNumberById.get(b.pageId ?? '') ?? 9999)
            );
          })[0];

        if (matchedTask) {
          targetPageId = targetPageId ?? matchedTask.pageId ?? null;
          targetStageId = targetStageId ?? matchedTask.pipelineStageId;
        }
      }
    }

    if (targetPageId && (isEditor || isProducer)) {
      return buildChapterProductionUrl(resolvedWsId, resolvedSeriesId, {
        chapterId: n.chapterId,
        tab: isEditor ? 'review' : 'read',
        pageId: targetPageId,
        stage: targetStageId,
      });
    }
    return reviewQueueUrl(resolvedWsId, resolvedSeriesId, n.chapterId);
  }

  if (!n.assignmentId) return taskGridUrl(resolvedWsId, resolvedSeriesId, n.chapterId);

  const query = new URLSearchParams({
    chapterId: n.chapterId,
    assignmentId: n.assignmentId,
  });
  return buildSeriesPath(resolvedWsId, resolvedSeriesId, `my-work?${query.toString()}`);
}
