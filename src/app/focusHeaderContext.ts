import type React from 'react';
import { createContext, useContext } from 'react';

export interface FocusStageItem {
  id: string;
  label: string;
  key?: string;
  /** false khi công đoạn trước công đoạn hiện tại chưa được Editor duyệt; bỏ trống thì suy theo vị trí. */
  completed?: boolean;
}

export interface FocusChapterOption {
  id: string;
  chapterNumber: number;
  title?: string | null;
}

export interface FocusHeaderConfig {
  seriesTitle?: string;
  seriesPath?: string;
  chapters?: FocusChapterOption[];
  currentChapterId?: string | null;
  chapterMeta?: string;
  /** Hạn trong `chapterMeta` đã qua: header tô rose để người làm thấy ngay. */
  isChapterMetaOverdue?: boolean;
  showScriptSuffix?: boolean;
  chapterPath?: string;
  onSelectChapter?: (chapterId: string) => void;
  stages?: FocusStageItem[];
  currentStageIndex?: number;
  viewStageIndex?: number | null;
  onSelectStage?: (index: number) => void;
  isStageFlowCompleted?: boolean;
  isSubmittingStage?: boolean;
  onSubmitStage?: () => void;
  submitButtonLabel?: string;
  isSubmitDisabled?: boolean;
  submitDisabledReason?: string;
  /** Việc phải làm trước khi nộp (vd Lưu bố cục): thay chỗ nút Nộp để chỉ có một nút chính. */
  primaryAction?: { label: string; onClick: () => void; isLoading?: boolean; testId?: string };
  /** Không có gì để nộp (trang chỉ xem): ẩn nút Nộp. */
  hideSubmit?: boolean;
  /** Nút chính đang nằm trên bàn làm việc (vd Tải ảnh trang): nút Nộp hiện dạng phụ. */
  demoteSubmit?: boolean;
  /** Trạng thái lưu của trang đang mở. */
  saveState?: 'saved' | 'unsaved';
  onWithdrawStage?: () => void;
  showWithdrawButton?: boolean;
  isWithdrawDisabled?: boolean;
  withdrawDisabledReason?: string;
  isWithdrawingStage?: boolean;
  withdrawButtonLabel?: string;
  /** BR-27: ô còn chờ duyệt (Submitted) → nút "Nộp bản mới". */
  onResubmitStage?: () => void;
  isResubmittingStage?: boolean;
  /** BR-27: Editor đã mở duyệt (UnderReview) → không nộp bản mới, hiện lý do. */
  resubmitLockedReason?: string;
  /** Đưa Rút bài / Quay lại công đoạn trước vào menu ⋯ để không nằm sát nút Nộp (bàn vẽ Artist). */
  withdrawInMenu?: boolean;
  readerUrl?: string;
}

export interface FocusHeaderContextValue {
  isInsideFocusLayout: boolean;
  setHeaderConfig: React.Dispatch<React.SetStateAction<FocusHeaderConfig | null>>;
}

export const FocusHeaderContext = createContext<FocusHeaderContextValue | null>(null);

export const useFocusHeaderContext = () => useContext(FocusHeaderContext);
