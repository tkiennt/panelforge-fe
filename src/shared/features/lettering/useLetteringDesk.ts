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
  rotatedBounds,
  suggestBalloonPosition,
  type RotatedRect,
  type Rect,
} from '@/shared/lib/lettering/keepOutZones';
import { useLetteringBalloons, type BalloonType } from './useLetteringBalloons';
import { isPlaceholderPage } from './pageArtworks';
import { useKeepOutZones } from './useKeepOutZones';
import { sfxElementEdgeGap } from '@/shared/lib/lettering/sfxEdge';
import { suggestBalloonType } from './letteringScript';
import type { ScriptLineItem } from './types';

const SHOW_ORDER_STORAGE_KEY = 'pf.artist.lettering.showOrder';
/** Khoảng cách bóng tới mép khung khi đặt lại vị trí trái/phải (px trang). */
const PANEL_INSET = 24;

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
  /** Plan 43 A7: lệnh ghi bóng trả 403. */
  onForbidden?: () => void;
}

/**
 * Logic đặt chữ của bàn Letterer (kể cả Artist được giao công đoạn Letter, BR-31):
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
    onForbidden,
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
    { keyboardNudge, strictScriptPage: true, onForbidden },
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
    return findKeepOutCollision(selectedBalloon, keepOut.zones);
  }, [selectedBalloon, keepOut.zones]);
  /** SFX đang chọn nằm trong khung mà cách mép 0 < d < 6px (plan 14 §3.4, cùng luật cảnh báo SFX_NEAR_PANEL_EDGE của BE). */
  const selectedSfxEdgeGap = useMemo(
    () =>
      selectedBalloon
        ? sfxElementEdgeGap(
            selectedBalloon,
            pagePanels,
            selectedPage?.widthPx || 1200,
            selectedPage?.heightPx || 1800,
          )
        : null,
    [selectedBalloon, pagePanels, selectedPage?.widthPx, selectedPage?.heightPx],
  );
  const pageSize = useCallback(
    () => ({ w: selectedPage?.widthPx || 1200, h: selectedPage?.heightPx || 1800 }),
    [selectedPage?.widthPx, selectedPage?.heightPx],
  );
  /** Khung đầu tiên chạm bóng; không chạm khung nào thì cả trang. */
  const panelRectFor = useCallback(
    (balloonRect: Rect): Rect => {
      const { w, h } = pageSize();
      for (const panel of pagePanels) {
        const pBox = parseBoundingBox(panel.boundingBox, w, h);
        const pr: Rect = {
          x: pBox.pixelX,
          y: pBox.pixelY,
          width: pBox.pixelW,
          height: pBox.pixelH,
        };
        if (rectsOverlap(balloonRect, pr)) return pr;
      }
      return { x: 0, y: 0, width: w, height: h };
    },
    [pagePanels, pageSize],
  );
  /** Tìm chỗ theo khung bao của chữ đã xoay, rồi đổi lại toạ độ gốc của phần tử. */
  const suggestFor = useCallback(
    (el: RotatedRect) => {
      const bounds = rotatedBounds(el, el.rotation ?? 0);
      const spot = suggestBalloonPosition(bounds, panelRectFor(bounds), keepOut.zones, isRTL);
      return {
        x: spot.x + (bounds.width - el.width) / 2,
        y: spot.y + (bounds.height - el.height) / 2,
      };
    },
    [panelRectFor, keepOut.zones, isRTL],
  );
  const suggestSelectedBalloonPosition = useCallback(() => {
    if (!selectedBalloon || !selectedPage) return;
    const suggested = suggestFor(selectedBalloon);
    void balloons.moveElementTo(selectedBalloon.elementId, suggested.x, suggested.y);
  }, [selectedBalloon, selectedPage, suggestFor, balloons]);

  /** Bóng của trang đang va vùng cấm. */
  const collidingElementIds = useMemo(() => {
    if (keepOut.zones.length === 0) return new Set<string>();
    return new Set(
      balloons.pageElements
        .filter((el) => findKeepOutCollision(el, keepOut.zones))
        .map((el) => el.elementId),
    );
  }, [balloons.pageElements, keepOut.zones]);

  /** Gợi ý vị trí thoáng cho mọi bóng va vùng cấm của trang (cùng thuật toán với bóng đang chọn). */
  const suggestPagePositions = useCallback(async () => {
    const targets = balloons.pageElements.filter((el) => collidingElementIds.has(el.elementId));
    if (targets.length === 0) return;
    let moved = 0;
    for (const el of targets) {
      const suggested = suggestFor(el);
      if (await balloons.moveElementTo(el.elementId, suggested.x, suggested.y, { silent: true })) {
        moved += 1;
      }
    }
    if (moved > 0) {
      toast.success(
        t('production.lettererDesk.suggestedPage', { count: moved }, `Đã dời ${moved} bóng`),
      );
    }
  }, [balloons, collidingElementIds, suggestFor, toast, t]);

  /** "Vị trí trong khung": đặt bóng đang chọn vào một trong sáu chỗ của khung chứa nó. */
  const placeSelectedBalloonInPanel = useCallback(
    (side: 'left' | 'center' | 'right', edge: 'top' | 'bottom' = 'top') => {
      if (!selectedBalloon) return;
      const panel = panelRectFor({
        x: selectedBalloon.x,
        y: selectedBalloon.y,
        width: selectedBalloon.width,
        height: selectedBalloon.height,
      });
      const x =
        side === 'left'
          ? panel.x + PANEL_INSET
          : side === 'center'
            ? panel.x + (panel.width - selectedBalloon.width) / 2
            : panel.x + panel.width - selectedBalloon.width - PANEL_INSET;
      const y =
        edge === 'top'
          ? panel.y + PANEL_INSET
          : panel.y + panel.height - selectedBalloon.height - PANEL_INSET;
      void balloons.moveElementTo(selectedBalloon.elementId, x, y, { silent: true });
    },
    [selectedBalloon, panelRectFor, balloons],
  );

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

  // Kiểm tra đủ chữ trước khi nộp Letter: mọi dòng thoại (không phải chỉ dẫn) đã có bóng, không bóng trống.
  // `pageIds` giới hạn phạm vi khi nộp từng trang (bàn chữ); bỏ trống thì kiểm cả chương (bàn vẽ Artist).
  // Bóng của mọi trang vẫn được nạp để một dòng đặt ở trang khác không bị tính là chưa đặt.
  const checkLettering = async (pageIds?: readonly string[]): Promise<string | null> => {
    const byPage = await balloons.prefetchPages(pages.map((p) => p.id));
    // Trang chưa tải được bóng thì không kết luận đủ chữ: chặn nộp (TASK-98.12, N6)
    const unloaded = pages.filter((p) => !isPlaceholderPage(p.id) && !(p.id in byPage)).length;
    if (unloaded > 0) return t('artist.deskView.balloonsNotLoaded', { count: unloaded });
    const all = Object.values(byPage).flat();
    const linked = new Set(all.map((el) => el.scriptLineId).filter(Boolean));
    const scope = pageIds ? new Set(pageIds) : null;
    const scopedPageNumbers = scope
      ? new Set(pages.filter((p) => scope.has(p.id)).map((p) => p.pageNumber))
      : null;
    const inScope = (l: ScriptLineItem) =>
      !scope ||
      (l.pageId
        ? scope.has(l.pageId)
        : l.pageNumber != null && !!scopedPageNumbers?.has(l.pageNumber));
    // Chỉ đối chiếu với kịch bản thật đã nạp (không dùng dữ liệu mẫu)
    const unplaced = (hasLoadedScript ? (scriptLines ?? []) : []).filter(
      (l) => inScope(l) && classifyScriptLine(l).isLetterable && !linked.has(l.id),
    );
    const scopedBalloons = scope
      ? Object.entries(byPage)
          .filter(([pageId]) => scope.has(pageId))
          .flatMap(([, els]) => els)
      : all;
    const empty = scopedBalloons.filter((el) => !(el.content || el.renderedText || '').trim());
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
    selectedSfxEdgeGap,
    suggestSelectedBalloonPosition,
    collidingElementIds,
    suggestPagePositions,
    placeSelectedBalloonInPanel,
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
