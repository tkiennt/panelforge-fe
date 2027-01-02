import { StageTaskStatus, WorkspaceRole } from '@/types';
import { translate } from '@/lib/i18n';

/** Trạng thái hiển thị của thẻ: trạng thái ô lưới, thêm "Blocked" khi ô đã giao nhưng chưa đủ điều kiện bắt đầu. */
export type BoardStatus = StageTaskStatus | 'Blocked';

export interface BoardLotCellItem {
  id: string;
  pageId: string | null;
  pageNumber: number | null;
  targetLabel: string;
  status: StageTaskStatus;
  assigneeUserId?: string | null;
  isStartable: boolean;
  isInputOutdated: boolean;
  outdatedReason?: string | null;
  lastDecisionComment?: string | null;
  reopenReason?: string | null;
  prerequisitesApproved: boolean;
}

export interface BoardCard {
  id: string;
  seriesId: string;
  chapterId: string;
  targetLabel: string;
  /** Số trang đầu của lô; null với việc cả chương. */
  pageNumber?: number | null;
  pipelineStageId: string;
  stageName: string;
  stageOrder: number;
  stageColor?: string | null;
  isStageEnabled?: boolean;
  assigneeUserId: string;
  assigneeName: string;
  assigneeEmail?: string;
  assigneeAvatarInitials: string;
  assignedRole: WorkspaceRole;
  brief: string;
  referenceNotes?: string | null;
  dueDate?: string | null;
  status: BoardStatus;
  startedAt?: string | null;
  lastFeedbackComment?: string | null;
  impactReviewReason?: string | null;
  /** True khi thẻ được đọc từ Lưới giao việc V3 (StageTask × StageTaskLot). */
  isGridTask?: boolean;
  /** True khi thẻ đại diện cho 1 lô (StageTaskLot) gom nhiều ô cấp Trang. */
  isGridLot?: boolean;
  lotId?: string | null;
  lotApprovedCount?: number;
  lotTaskCount?: number;
  firstPageId?: string | null;
  lotTasks?: BoardLotCellItem[];
  isStartable?: boolean;
}

export interface BoardColumnDefinition {
  status: BoardStatus;
  label: string;
  description: string;
  badgeClass: string;
  headerBgClass: string;
  accentBorderClass: string;
}

export const BOARD_COLUMNS: BoardColumnDefinition[] = [
  {
    status: 'Assigned',
    get label() {
      return translate('pipeline.boardColumns.Assigned.label');
    },
    get description() {
      return translate('pipeline.boardColumns.Assigned.description');
    },
    badgeClass: 'bg-studio-hover text-studio-ink-muted border-studio-line',
    headerBgClass: 'bg-studio-paper-warm/80',
    accentBorderClass: 'border-t-studio-line-strong',
  },
  {
    status: 'InProgress',
    get label() {
      return translate('pipeline.boardColumns.InProgress.label');
    },
    get description() {
      return translate('pipeline.boardColumns.InProgress.description');
    },
    badgeClass: 'bg-studio-warning-soft text-studio-warning border-studio-warning-line',
    headerBgClass: 'bg-studio-warning-soft/50',
    accentBorderClass: 'border-t-studio-warning',
  },
  {
    status: 'Submitted',
    get label() {
      return translate('pipeline.boardColumns.Submitted.label');
    },
    get description() {
      return translate('pipeline.boardColumns.Submitted.description');
    },
    badgeClass: 'bg-studio-info-soft text-studio-info border-studio-info-line',
    headerBgClass: 'bg-studio-info-soft/50',
    accentBorderClass: 'border-t-studio-info',
  },
  {
    status: 'UnderReview',
    get label() {
      return translate('pipeline.boardColumns.UnderReview.label');
    },
    get description() {
      return translate('pipeline.boardColumns.UnderReview.description');
    },
    badgeClass: 'bg-studio-ai-soft text-studio-ai border-studio-ai-line',
    headerBgClass: 'bg-studio-ai-soft/50',
    accentBorderClass: 'border-t-studio-ai',
  },
  {
    status: 'ReworkRequired',
    get label() {
      return translate('pipeline.boardColumns.ReworkRequired.label');
    },
    get description() {
      return translate('pipeline.boardColumns.ReworkRequired.description');
    },
    badgeClass: 'bg-studio-danger-soft text-studio-danger border-studio-danger/30',
    headerBgClass: 'bg-studio-danger-soft/50',
    accentBorderClass: 'border-t-studio-danger',
  },
  {
    status: 'Approved',
    get label() {
      return translate('pipeline.boardColumns.Approved.label');
    },
    get description() {
      return translate('pipeline.boardColumns.Approved.description');
    },
    badgeClass: 'bg-studio-mint-soft text-studio-success border-studio-success/30',
    headerBgClass: 'bg-studio-mint-soft/50',
    accentBorderClass: 'border-t-studio-success',
  },
  {
    status: 'Blocked',
    get label() {
      return translate('pipeline.boardColumns.Blocked.label');
    },
    get description() {
      return translate('pipeline.boardColumns.Blocked.description');
    },
    badgeClass: 'bg-studio-track text-studio-ink border-studio-line',
    headerBgClass: 'bg-studio-hover/70',
    accentBorderClass: 'border-t-studio-line-strong',
  },
];
