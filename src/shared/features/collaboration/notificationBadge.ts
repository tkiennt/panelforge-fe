import React from 'react';
import {
  Clock,
  FileEdit,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  XCircle,
  Bell,
  MessageSquare,
  type LucideIcon,
} from 'lucide-react';
import type { NotificationDto } from '@/types';
import { normalizeWorkspaceRole } from '@/types/auth';
import { assignmentService } from '@/services/assignment.service';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import {
  buildArtistTaskGridUrl,
  buildBibleUrl,
  buildChapterReleaseUrl,
  buildChapterReviewUrl,
  buildPageReviewUrl,
  buildReviewInboxUrl,
  buildScriptReviewUrl,
  buildSeriesPath,
  buildWorkspacePath,
} from '@/app/routePaths';

const BIBLE_NOTIFICATION_TYPES = new Set<string>([
  'ConceptCommentAdded',
  'ConceptCommentReplied',
  'BibleConceptSubmitted',
  'BibleConceptReworkRequested',
  'BibleCanonLocked',
  'ReworkLoopWarning',
]);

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
    case 'BibleConceptSubmitted':
      return {
        icon: Clock,
        bg: 'bg-studio-accent-soft',
        text: 'text-orange-600',
        border: 'border-orange-200',
        containerClass: 'bg-studio-accent-soft text-orange-600 border-orange-200',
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
    case 'BibleCanonLocked':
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
    case 'BibleConceptReworkRequested':
      return {
        icon: AlertCircle,
        bg: 'bg-rose-50',
        text: 'text-rose-600',
        border: 'border-rose-200',
        containerClass: 'bg-rose-50 text-rose-600 border-rose-200',
      };

    case 'ReworkLoopWarning':
    case 'ChangeRequestObjected':
      return {
        icon: AlertCircle,
        bg: 'bg-amber-50',
        text: 'text-amber-600',
        border: 'border-amber-200',
        containerClass: 'bg-amber-50 text-amber-600 border-amber-200',
      };

    case 'BibleChangeAffectsChapters':
    case 'AiImageQuotaWarning':
      return {
        icon: AlertTriangle,
        bg: 'bg-amber-50',
        text: 'text-amber-700',
        border: 'border-amber-200',
        containerClass: 'bg-amber-50 text-amber-700 border-amber-200',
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
        bg: 'bg-studio-hover',
        text: 'text-studio-ink-muted',
        border: 'border-studio-line-soft',
        containerClass: 'bg-studio-hover text-studio-ink-muted border-studio-line-soft',
      };

    default:
      return {
        icon: Bell,
        bg: 'bg-studio-hover',
        text: 'text-studio-ink-muted',
        border: 'border-studio-line-soft',
        containerClass: 'bg-studio-hover text-studio-ink-muted border-studio-line-soft',
      };
  }
};

/**
 * Đường dẫn khi người dùng bấm một thông báo. Không đoán vai ở đây (vai trong localStorage có thể là
 * của series khác): link trỏ vào đường dẫn điều phối của routePaths, route chuyển 1 bước theo vai đã
 * xác nhận của series đích.
 * - Có trang chờ duyệt (`AssignmentSubmitted`): `buildPageReviewUrl`; thiếu trang thì `buildReviewInboxUrl`.
 * - Lưới V3 (`assignmentId == null`): lưới việc của chương (Producer/Editor được chuyển sang tab Lưới).
 * - Chương sẵn sàng/phát hành: `buildChapterReleaseUrl`.
 * - Assignment V2: `my-work?chapterId=&assignmentId=`.
 * - Tự tra `seriesId` / `workspaceId` qua `chapterService` / `seriesService` khi đang đứng ngoài series.
 * - Bible (`bibleEntryId` hoặc loại Bible không có chương): Series Bible mở đúng mục.
 * - `BibleChangeAffectsChapters` có chương: tab Nhất quán (Writer → tab Kiểm tra của duyệt kịch bản).
 */
export async function resolveNotificationTargetPath(
  n: NotificationDto,
  ctx?: { workspaceId?: string; seriesId?: string; workspaceRole?: string | null },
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

  // TASK-417 (BE TASK-416): Bible đổi làm chương đang làm có lỗi kịch bản mới hoặc lỗi ảnh cần kiểm lại.
  // Phải xử lý trước nhánh Bible chung vì thông báo luôn mang bibleEntryId nhưng khi có chapterId thì mở tab Nhất quán của chương.
  if (n.type === 'BibleChangeAffectsChapters') {
    let targetSeriesId = n.seriesId || resolvedSeriesId;
    if (!targetSeriesId && n.chapterId) {
      const chap = await chapterService.getChapterById(n.chapterId).catch(() => null);
      if (chap?.seriesId) targetSeriesId = chap.seriesId;
    }
    if (targetSeriesId && (!resolvedWsId || (n.seriesId && n.seriesId !== ctx?.seriesId))) {
      const ser = await seriesService.getSeriesById(targetSeriesId).catch(() => null);
      if (ser?.workspaceId) resolvedWsId = ser.workspaceId;
    }
    if (!resolvedWsId || !targetSeriesId) {
      return resolvedWsId ? buildWorkspacePath(resolvedWsId) : null;
    }
    if (n.chapterId) {
      const rawRole =
        ctx?.workspaceRole ??
        (typeof window !== 'undefined' ? localStorage.getItem('workspaceRole') : null);
      const normRole = normalizeWorkspaceRole(rawRole);
      if (normRole === 'WRITER') {
        return buildScriptReviewUrl(resolvedWsId, targetSeriesId, n.chapterId, 'checks');
      }
      return buildChapterReviewUrl(resolvedWsId, targetSeriesId, n.chapterId, 'consistency');
    }
    return buildBibleUrl(resolvedWsId, targetSeriesId, { entry: n.bibleEntryId });
  }

  // Thông báo Series Bible (TASK-380 / TASK-406): mở đúng Series Bible và chọn đúng mục (entityId).
  // ReworkLoopWarning dùng chung cho ô việc (có chapterId, không có bibleEntryId) và concept Bible (có seriesId/bibleEntryId).
  const isBibleNotification =
    Boolean(n.bibleEntryId) || (BIBLE_NOTIFICATION_TYPES.has(String(n.type)) && !n.chapterId);

  if (isBibleNotification) {
    const targetSeriesId = n.seriesId || resolvedSeriesId;
    if (targetSeriesId) {
      if (!resolvedWsId || (n.seriesId && n.seriesId !== ctx?.seriesId)) {
        const ser = await seriesService.getSeriesById(targetSeriesId).catch(() => null);
        if (ser?.workspaceId) {
          resolvedWsId = ser.workspaceId;
        }
      }
      if (resolvedWsId) {
        return buildBibleUrl(resolvedWsId, targetSeriesId, { entry: n.bibleEntryId });
      }
    }
    return null;
  }

  if (!n.chapterId) {
    if (n.type === 'AiImageQuotaWarning' && resolvedWsId) {
      return `/workspaces/${resolvedWsId}/settings`;
    }
    if (n.type === 'AssignmentSubmitted' && resolvedWsId && resolvedSeriesId) {
      return buildReviewInboxUrl(resolvedWsId, resolvedSeriesId);
    }
    return null;
  }

  // Luôn tra chương: thông báo có thể thuộc Series khác Series đang mở (ctx.seriesId), dùng ctx sẽ mở nhầm Series.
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
    return buildChapterReleaseUrl(resolvedWsId, resolvedSeriesId, n.chapterId);
  }

  if (n.type === 'AssignmentApproved') {
    if (!n.assignmentId) return buildArtistTaskGridUrl(resolvedWsId, resolvedSeriesId, n.chapterId);
    return buildSeriesPath(
      resolvedWsId,
      resolvedSeriesId,
      `artist?chapterId=${encodeURIComponent(n.chapterId)}`,
    );
  }

  // TASK-390 (D): thông báo có trang chờ duyệt → mở đúng chương + công đoạn + trang; không có trang thì mở hộp duyệt.
  if (n.type === 'AssignmentSubmitted') {
    let targetPageId = n.pageId ?? null;
    let targetStageId = n.stageId ?? null;

    if ((!targetPageId || !targetStageId) && typeof assignmentService?.getTaskGrid === 'function') {
      const grid = await assignmentService.getTaskGrid(n.chapterId).catch(() => null);
      if (grid) {
        const enabledStages = [...(grid.stages ?? [])]
          .filter((s) => s.isEnabled !== false)
          .sort((a, b) => a.stageOrder - b.stageOrder);
        const stageOrder = new Map<string, number>(
          enabledStages.map((s) => [s.id, Number(s.stageOrder)]),
        );
        const pageNumberById = new Map<string, number>(
          (grid.pages ?? []).map((p) => [p.id, Number(p.pageNumber)]),
        );
        const pendingTasks = (grid.tasks ?? []).filter((tk) => {
          if (!tk.pageId) return false;
          const st = String(tk.status);
          if (st !== 'Submitted' && st !== 'UnderReview') return false;
          if (stageOrder.size > 0 && !stageOrder.has(tk.pipelineStageId)) return false;
          return true;
        });

        const matchedTask =
          (n.assignmentId ? pendingTasks.find((tk) => tk.id === n.assignmentId) : undefined) ??
          (targetPageId
            ? pendingTasks
                .filter((tk) => tk.pageId === targetPageId)
                .sort(
                  (a, b) =>
                    (stageOrder.get(a.pipelineStageId) ?? 99) -
                    (stageOrder.get(b.pipelineStageId) ?? 99),
                )[0]
            : undefined) ??
          pendingTasks.sort((a, b) => {
            const stageDiff =
              (stageOrder.get(a.pipelineStageId) ?? 99) - (stageOrder.get(b.pipelineStageId) ?? 99);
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

    if (targetPageId) {
      return buildPageReviewUrl(resolvedWsId, resolvedSeriesId, n.chapterId, {
        pageId: targetPageId,
        stage: targetStageId,
      });
    }
    return buildReviewInboxUrl(resolvedWsId, resolvedSeriesId, n.chapterId);
  }

  if (!n.assignmentId) return buildArtistTaskGridUrl(resolvedWsId, resolvedSeriesId, n.chapterId);

  const query = new URLSearchParams({
    chapterId: n.chapterId,
    assignmentId: n.assignmentId,
  });
  return buildSeriesPath(resolvedWsId, resolvedSeriesId, `my-work?${query.toString()}`);
}
