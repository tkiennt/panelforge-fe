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
import { normalizeWorkspaceRole, type WorkspaceRole } from '@/types/auth';
import { assignmentService } from '@/services/assignment.service';
import { chapterService } from '@/services/chapter.service';
import { seriesService } from '@/services/series.service';
import {
  buildArtistTaskGridUrl,
  buildBibleUrl,
  buildChapterProductionUrl,
  buildChapterReleaseUrl,
  buildChapterReviewUrl,
  buildPageReviewUrl,
  buildReviewInboxUrl,
  buildScriptReviewUrl,
  buildSeriesOverviewUrl,
  buildSeriesPath,
  buildStudioOverviewUrl,
} from '@/app/routePaths';
import { workspaceService } from '@/services/workspace.service';
import { isPersonalWorkspace, isWorkspaceProducer } from '@/types/workspace';

const BIBLE_NOTIFICATION_TYPES = new Set<string>([
  'ConceptCommentAdded',
  'ConceptCommentReplied',
  'BibleConceptSubmitted',
  'BibleConceptReworkRequested',
  'BibleCanonLocked',
  'BibleCanonSelfLocked',
  'BibleDesignAssigned',
  'ReworkLoopWarning',
]);

/** Thông báo luồng nộp chương AI cũ (đã gỡ trang ai-images): điều hướng tới lưới/sản xuất hoặc tổng quan bộ truyện. */
const LEGACY_AI_CHAPTER_NOTIFICATION_TYPES = new Set<string>([
  'AiChapterSubmitted',
  'AiPageReturned',
  'AiChapterApproved',
  'AiChapterReopened',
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
    case 'CollaborationProposed':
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
    case 'CollaborationAccepted':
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
    case 'CollaborationDeclined':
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
    case 'PreProductionIdle':
    case 'ReviewQueueStale':
    case 'ReviewLockHeld':
    case 'EditionDue':
    case 'BibleDesignDue':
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
    case 'BibleDesignAssigned':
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

/** Series đích của thông báo, studio và vai của tôi trong series đó, đều lấy từ Backend. */
interface NotificationTarget {
  workspaceId: string;
  seriesId: string;
  role: WorkspaceRole | null;
}

async function resolveTarget(n: NotificationDto): Promise<NotificationTarget | null> {
  let seriesId = n.seriesId || undefined;
  if (!seriesId && n.chapterId) {
    const chap = await chapterService.getChapterById(n.chapterId).catch(() => null);
    seriesId = chap?.seriesId || undefined;
  }
  if (!seriesId) return null;
  const ser = await seriesService.getSeriesById(seriesId).catch(() => null);
  if (!ser?.workspaceId) return null;
  return {
    workspaceId: ser.workspaceId,
    seriesId,
    role: normalizeWorkspaceRole(ser.currentUserRole),
  };
}

const CREATOR_ROLES = new Set<WorkspaceRole>(['WRITER', 'ARTIST', 'LETTERER']);

/**
 * Đường dẫn khi người dùng bấm một thông báo (plan 17 §4.3). Studio luôn là studio của series đích và
 * vai là vai của tôi trong series đó (Backend xác nhận), không lấy từ trang đang đứng hay localStorage:
 * thông báo của studio B bấm khi đang ở studio A phải mở studio B.
 * - Không tìm được series (thông báo cấp studio, hoặc mất quyền xem series): `/my-work`.
 * - Bible (`bibleEntryId` hoặc loại Bible không có chương): Series Bible mở thẳng workbench Chi tiết của mục
 *   (mọi vai; thông báo chưa mang revision nên mở thời kỳ mặc định của workbench).
 * - `BibleChangeAffectsChapters` có chương: tab Nhất quán (Writer → tab Kiểm tra của duyệt kịch bản).
 * - Writer / Artist / Letterer: có chương → khung chương `production?chapter=&tab=mine`; không có → tổng quan series.
 * - Producer / Editor / Publisher: đường dẫn điều phối của routePaths, route chuyển 1 bước theo vai series.
 */
export async function resolveNotificationTargetPath(n: NotificationDto): Promise<string> {
  // COL-05: đề nghị hợp tác gắn Series viết riêng của Writer, Producer không xem được Series đó.
  // Producer mở Tổng quan studio (hộp đề nghị), Writer mở nguyên tác (lý do từ chối). Được chấp nhận
  // thì thông báo mang Series ở Studio, đi theo nhánh chung bên dưới.
  if (n.type === 'CollaborationProposed' || n.type === 'CollaborationDeclined') {
    const list = await workspaceService.getMyWorkspaces();
    const target = list.find((ws) =>
      n.type === 'CollaborationProposed' ? isWorkspaceProducer(ws) : isPersonalWorkspace(ws),
    );
    if (!target) return '/workspaces';
    return n.type === 'CollaborationDeclined' && n.seriesId
      ? buildSeriesOverviewUrl(target.id, n.seriesId)
      : buildStudioOverviewUrl(target.id);
  }
  const target = await resolveTarget(n);
  if (!target) return '/my-work';
  const { workspaceId: resolvedWsId, seriesId: resolvedSeriesId, role } = target;

  // TASK-417 (BE TASK-416): Bible đổi làm chương đang làm có lỗi kịch bản mới hoặc lỗi ảnh cần kiểm lại.
  // Thông báo luôn mang bibleEntryId nên phải xét trước nhánh Bible chung.
  if (n.type === 'BibleChangeAffectsChapters') {
    if (!n.chapterId)
      return buildBibleUrl(resolvedWsId, resolvedSeriesId, { workbench: n.bibleEntryId });
    if (role === 'WRITER') {
      return buildScriptReviewUrl(resolvedWsId, resolvedSeriesId, n.chapterId, 'checks');
    }
    return buildChapterReviewUrl(resolvedWsId, resolvedSeriesId, n.chapterId, 'consistency');
  }

  // ReworkLoopWarning dùng chung cho ô việc (có chapterId, không có bibleEntryId) và concept Bible.
  const isBibleNotification =
    Boolean(n.bibleEntryId) || (BIBLE_NOTIFICATION_TYPES.has(String(n.type)) && !n.chapterId);
  if (isBibleNotification) {
    return buildBibleUrl(resolvedWsId, resolvedSeriesId, { workbench: n.bibleEntryId });
  }

  if (role && CREATOR_ROLES.has(role)) {
    return n.chapterId
      ? buildChapterProductionUrl(resolvedWsId, resolvedSeriesId, {
          chapterId: n.chapterId,
          tab: 'mine',
        })
      : buildSeriesOverviewUrl(resolvedWsId, resolvedSeriesId);
  }

  if (!n.chapterId) {
    if (n.type === 'AssignmentSubmitted')
      return buildReviewInboxUrl(resolvedWsId, resolvedSeriesId);
    return buildSeriesOverviewUrl(resolvedWsId, resolvedSeriesId);
  }

  if (LEGACY_AI_CHAPTER_NOTIFICATION_TYPES.has(String(n.type))) {
    if (role === 'PRODUCER' || role === 'EDITOR') {
      return buildArtistTaskGridUrl(resolvedWsId, resolvedSeriesId, n.chapterId);
    }
    return buildSeriesOverviewUrl(resolvedWsId, resolvedSeriesId);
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
