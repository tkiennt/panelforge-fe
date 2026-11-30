import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from '@/lib/i18n';
import type { PageDto } from '@/services/page.service';
import { assignmentService } from '@/services/assignment.service';
import type { PanelDto } from '@/types/pipeline';
import type { useToast } from '@/shared/context/ToastContext';
import { parseBoundingBox } from '@/shared/utils/panelBoundingBox';
import { classifyScriptLine } from '@/shared/utils/textStyle';
import {
  findKeepOutCollision,
  rectsOverlap,
  suggestBalloonPosition,
  type Rect,
} from '@/shared/lib/lettering/keepOutZones';
import { useLetteringBalloons, type BalloonType } from './useLetteringBalloons';
import { useKeepOutZones } from './useKeepOutZones';
import { suggestBalloonType } from './letteringScript';
import type { ScriptLineItem } from './types';

const SHOW_ORDER_STORAGE_KEY = 'pf.artist.lettering.showOrder';

export interface UseLetteringDeskOptions {
  selectedPage: PageDto | null;
  pages: PageDto[];
  pagePanels: PanelDto[];
  /** Dòng kịch bản đã gắn trang/khung/người nói; `undefined` khi chưa nạp. */
  scriptLines: ScriptLineItem[] | undefined;
  /** Kịch bản thật đã nạp (không phải dữ liệu mẫu) — điều kiện để kiểm tra đủ chữ. */
  hasLoadedScript: boolean;
  zoomScale: number;
  toast: ReturnType<typeof useToast>;
  readOnly: boolean;
  activeLang?: string;
  originalLang?: string;
  isRTL: boolean;
  /** Nạp bóng của mọi trang để biết dòng nào đã gắn trên toàn chương. */
  prefetchChapter: boolean;
  /** `data-testid` của mặt trang để quy đổi điểm thả về toạ độ trang. */
  surfaceTestId: string;
  reloadPages: () => Promise<void>;
  onBalloonCheckAcknowledged: (pageId: string) => void;
  /** Mũi tên dời bóng đang chọn (2px, Shift 10px). Mặc định bật. */
  keyboardNudge?: boolean;
}

/**
 * Logic đặt chữ dùng chung cho bàn vẽ Artist (sidetab Letter) và bàn chữ Letterer (BR-31):
 * bóng thoại, vùng cấm, thứ tự đọc, gợi ý vị trí, kéo thả dòng kịch bản, kiểm tra đủ chữ.
 */
export function useLetteringDesk(chapterId: string | null, options: UseLetteringDeskOptions) {
  const {
    selectedPage,
    pages,
    pagePanels,
    scriptLines,
    hasLoadedScript,
    zoomScale,
    toast,
    readOnly,
    activeLang,
    originalLang,
    isRTL,
    prefetchChapter,
    surfaceTestId,
    reloadPages,
    onBalloonCheckAcknowledged,
    keyboardNudge = true,
  } = options;
  const { t } = useTranslation('pipeline');

  const balloons = useLetteringBalloons(
    selectedPage,
    pagePanels,
    zoomScale,
    toast,
    readOnly,
    activeLang,
    originalLang,
    { keyboardNudge },
  );
  const keepOut = useKeepOutZones(selectedPage, pagePanels, toast, readOnly);
  const [showBalloonOrder, setShowBalloonOrder] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SHOW_ORDER_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const toggleBalloonOrder = useCallback(() => {
    setShowBalloonOrder((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SHOW_ORDER_STORAGE_KEY, String(next));
      } catch {
        // localStorage bị chặn: chỉ mất ghi nhớ lựa chọn, công tắc vẫn chạy
      }
      return next;
    });
  }, []);
  const selectedBalloon =
    balloons.pageElements.find((el) => el.elementId === balloons.selectedElementId) ?? null;

  const selectedKeepOutCollision = useMemo(() => {
    if (!selectedBalloon || keepOut.zones.length === 0) return null;
    return findKeepOutCollision(
      {
        x: selectedBalloon.x,
        y: selectedBalloon.y,
        width: selectedBalloon.width,
        height: selectedBalloon.height,
      },
      keepOut.zones,
    );
  }, [selectedBalloon, keepOut.zones]);
  const suggestSelectedBalloonPosition = useCallback(() => {
    if (!selectedBalloon || !selectedPage) return;
    const pageW = selectedPage.widthPx || 1200;
    const pageH = selectedPage.heightPx || 1800;
    let targetPanelRect: Rect = { x: 0, y: 0, width: pageW, height: pageH };
    const balloonRect: Rect = {
      x: selectedBalloon.x,
      y: selectedBalloon.y,
      width: selectedBalloon.width,
      height: selectedBalloon.height,
    };
    for (const panel of pagePanels) {
      const pBox = parseBoundingBox(panel.boundingBox, pageW, pageH);
      const pr: Rect = { x: pBox.pixelX, y: pBox.pixelY, width: pBox.pixelW, height: pBox.pixelH };
      if (rectsOverlap(balloonRect, pr)) {
        targetPanelRect = pr;
        break;
      }
    }
    const suggested = suggestBalloonPosition(
      { width: selectedBalloon.width, height: selectedBalloon.height },
      targetPanelRect,
      keepOut.zones,
      isRTL,
    );
    void balloons.moveElementTo(selectedBalloon.elementId, suggested.x, suggested.y);
  }, [selectedBalloon, selectedPage, pagePanels, keepOut.zones, isRTL, balloons]);

  const reloadPage = useCallback(async () => {
    await Promise.all([balloons.reloadElements(), keepOut.reload()]);
    if (chapterId) {
      await reloadPages();
    }
  }, [balloons, keepOut, chapterId, reloadPages]);

  // Số dòng của bóng đang chọn, đánh số giống cột "Script truyện" (chỉ dòng có chữ để đặt)
  const selectedLineNumber = useMemo(() => {
    if (!selectedBalloon?.scriptLineId) return undefined;
    const letterable = (scriptLines ?? []).filter((l) => suggestBalloonType(l).letterable);
    const idx = letterable.findIndex((l) => l.id === selectedBalloon.scriptLineId);
    return idx >= 0 ? idx + 1 : undefined;
  }, [selectedBalloon, scriptLines]);
  const selectedScriptLine = useMemo(
    () =>
      selectedBalloon?.scriptLineId
        ? scriptLines?.find((l) => l.id === selectedBalloon.scriptLineId)
        : undefined,
    [selectedBalloon, scriptLines],
  );
  const linkedScriptLineIds = useMemo(
    () => new Set(balloons.linkedByScriptLine.keys()),
    [balloons.linkedByScriptLine],
  );

  // ART-06: khung có tranh vừa đổi dưới bóng thoại; người làm tranh/chữ xác nhận đã kiểm tra để gỡ cờ
  const balloonCheckCount = useMemo(
    () => pagePanels.filter((p) => p.balloonCheckRequired).length,
    [pagePanels],
  );
  const [isAckingBalloonCheck, setIsAckingBalloonCheck] = useState(false);
  const acknowledgeBalloonCheck = useCallback(async () => {
    if (!chapterId || !selectedPage || isAckingBalloonCheck) return;
    const pageId = selectedPage.id;
    setIsAckingBalloonCheck(true);
    try {
      await assignmentService.acknowledgeBalloonCheck(chapterId, pageId);
      onBalloonCheckAcknowledged(pageId);
      toast.success(t('artist.deskView.balloonCheckAckSuccess'));
    } catch (err: any) {
      toast.error(err?.message || t('artist.deskView.balloonCheckAckError'));
    } finally {
      setIsAckingBalloonCheck(false);
    }
  }, [chapterId, selectedPage, isAckingBalloonCheck, onBalloonCheckAcknowledged, toast, t]);

  // Kéo loại bóng / dòng script từ tab Letter thả lên trang → tạo bóng tại điểm thả (BR-05)
  const handleDrop = (e: React.DragEvent) => {
    const raw = e.dataTransfer?.getData?.('application/json');
    if (!raw || !selectedPage) return;
    let payload: { type?: BalloonType; scriptLine?: ScriptLineItem };
    try {
      payload = JSON.parse(raw);
    } catch {
      return;
    }
    if (!payload.type) return;
    e.preventDefault();
    const surface = document.querySelector(`[data-testid="${surfaceTestId}"]`);
    const rect = surface?.getBoundingClientRect();
    const at =
      rect && rect.width > 0
        ? {
            x: ((e.clientX - rect.left) / rect.width) * (selectedPage.widthPx || 1200),
            y: ((e.clientY - rect.top) / rect.height) * (selectedPage.heightPx || 1800),
          }
        : undefined;
    balloons.addElement(payload.type, payload.scriptLine, { at });
  };

  // Kiểm tra đủ chữ trước khi nộp Letter: mọi dòng thoại (không phải chỉ dẫn) đã có bóng, không bóng trống
  const checkLettering = async (): Promise<string | null> => {
    const byPage = await balloons.prefetchPages(pages.map((p) => p.id));
    const all = Object.values(byPage).flat();
    const linked = new Set(all.map((el) => el.scriptLineId).filter(Boolean));
    // Chỉ đối chiếu với kịch bản thật đã nạp (không dùng dữ liệu mẫu)
    const unplaced = (hasLoadedScript ? (scriptLines ?? []) : []).filter(
      (l) => classifyScriptLine(l).isLetterable && !linked.has(l.id),
    );
    const empty = all.filter((el) => !(el.content || el.renderedText || '').trim());
    const issues: string[] = [];
    if (unplaced.length > 0) {
      issues.push(t('artist.deskView.unplacedLinesIssue', { count: unplaced.length }));
    }
    if (empty.length > 0) {
      issues.push(t('artist.deskView.emptyBalloonsIssue', { count: empty.length }));
    }
    return issues.length > 0
      ? t('artist.deskView.letteringCheckHint', { issues: issues.join(', ') })
      : null;
  };

  // Biết dòng nào đã gắn trên toàn chương: nạp bóng của mọi trang khi đang đặt chữ
  useEffect(() => {
    if (prefetchChapter && pages.length > 0) {
      balloons.prefetchPages(pages.map((p) => p.id));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefetchChapter, pages]);

  return {
    balloons,
    keepOut,
    showBalloonOrder,
    toggleBalloonOrder,
    selectedBalloon,
    selectedScriptLine,
    selectedKeepOutCollision,
    suggestSelectedBalloonPosition,
    reloadPage,
    selectedLineNumber,
    linkedScriptLineIds,
    balloonCheckCount,
    isAckingBalloonCheck,
    acknowledgeBalloonCheck,
    handleDrop,
    checkLettering,
  };
}

export type LetteringDesk = ReturnType<typeof useLetteringDesk>;
