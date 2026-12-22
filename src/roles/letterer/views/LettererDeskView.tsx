import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useChapterLiveUpdates } from '@/shared/features/production-workspace/useChapterLiveUpdates';
import { ListOrdered, Minus, Plus, RefreshCw, ShieldAlert, Wand2 } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { normalizeWorkspaceRole } from '@/types';
import { buildChapterProductionUrl, buildSeriesPath } from '@/app/routePaths';
import { useToast } from '@/shared/context/ToastContext';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { EmptyState } from '@/shared/ui/EmptyState';
import { getLanguageName } from '@/shared/ui/dashboard/statusTokens';
import type { SegTabItem } from '@/shared/ui/dashboard/SegTabs';
import { ChapterHistoryDrawer } from '@/shared/features/production/ChapterHistoryDrawer';
import { useLetteringDesk } from '@/shared/features/lettering/useLetteringDesk';
import { isOnScriptPage, pageLetteringProgress } from '@/shared/features/lettering/letteringScript';
import { readStageTaskError } from '@/shared/features/production/stageTaskSubmit';
import { useLettererDeskData } from '@/roles/letterer/hooks/useLettererDeskData';
import { useLettererChangeRequests } from '@/roles/letterer/hooks/useLettererChangeRequests';
import { useLetterCellActions } from '@/roles/letterer/hooks/useLetterCellActions';
import {
  classifyLetterTask,
  letterReworkMarks,
  LETTER_STATE_TONE,
  type LetterPageState,
} from '@/roles/letterer/lib/letterPageState';
import {
  LettererDeskShell,
  type LettererDeskPageItem,
} from '@/roles/letterer/components/LettererDeskShell';
import {
  LettererDeskCanvas,
  LETTERER_CANVAS_BASE_WIDTH,
  LETTERER_CANVAS_SURFACE_ID,
} from '@/roles/letterer/components/LettererDeskCanvas';
import {
  LettererLetterPanels,
  type LetterPanelTab,
} from '@/roles/letterer/components/LettererLetterPanels';
import { LettererCellStatus } from '@/roles/letterer/components/LettererCellStatus';
import type { LettererCrItem } from '@/roles/letterer/components/LettererChangeRequestList';
import LettererTranslationMode from './LettererTranslationMode';
import { SFX_EDGE_GAP_PX, sfxElementEdgeGap } from '@/shared/lib/lettering/sfxEdge';
import { useOpenedLettererEditions } from '@/roles/letterer/hooks/useLettererDeskFrame';

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const LETTER_MODE = 'letter';

const errorText = (err: unknown) => (err instanceof Error ? err.message : undefined);

export interface LettererDeskViewProps {
  workspaceRole?: string | null;
}

/** Bàn Letterer dùng chung điểm vào cho đặt chữ và các ấn bản dịch. */
export default function LettererDeskView(props: LettererDeskViewProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const chapterId = searchParams.get('chapter') ?? searchParams.get('chapterId');
  const editionLanguage = searchParams.get('lang');
  const openedEditions = useOpenedLettererEditions(editionLanguage ? chapterId : null);
  const [zoom, setZoom] = useState(1);
  const selectMode = (mode: string, chapter: string, page?: number | null) => {
    const next = new URLSearchParams({ chapter });
    if (page != null) next.set('page', String(page));
    if (mode !== LETTER_MODE) next.set('lang', mode);
    setSearchParams(next);
  };
  const modeProps = { zoom, setZoom, selectMode };

  return chapterId &&
    editionLanguage &&
    openedEditions.data?.some(
      (edition) => edition.languageCode.toLowerCase() === editionLanguage.toLowerCase(),
    ) ? (
    <LettererTranslationMode
      key={`${chapterId}:${editionLanguage}`}
      chapterId={chapterId}
      lang={editionLanguage}
      {...modeProps}
    />
  ) : (
    <LettererLetterMode {...props} {...modeProps} />
  );
}

export interface LettererModeProps {
  zoom: number;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  selectMode: (mode: string, chapter: string, page?: number | null) => void;
}

function LettererLetterMode({
  workspaceRole = 'LETTERER',
  zoom,
  setZoom,
  selectMode,
}: LettererDeskViewProps & LettererModeProps) {
  const { t, lang } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const chapterParam = searchParams.get('chapter') ?? searchParams.get('chapterId');
  const pageParam = Number(searchParams.get('page'));
  const pageNumber = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : null;

  const [backgroundOpacity, setBackgroundOpacity] = useState(1);
  const [showKeepOut, setShowKeepOut] = useState(true);
  const [showPanelFrames, setShowPanelFrames] = useState(true);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isBalloonCheckModalOpen, setIsBalloonCheckModalOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<LetterPanelTab>('script');

  const data = useLettererDeskData(
    workspaceId,
    seriesId,
    chapterParam,
    pageNumber,
    searchParams.get('pageId'),
    { isEditor: normalizeWorkspaceRole(workspaceRole) === 'EDITOR' },
  );
  const chapterId = data.chapter?.id ?? null;
  const page = data.selectedPage;
  const readOnly = !data.canEditSelectedPage;
  const pageWidth = page?.widthPx || 1200;

  const desk = useLetteringDesk(chapterId, {
    selectedPage: page,
    pages: data.pages,
    pagePanels: data.selectedPagePanels,
    scriptLines: data.scriptLines,
    hasLoadedScript: data.hasLoadedScript,
    zoomScale: (LETTERER_CANVAS_BASE_WIDTH * zoom) / pageWidth,
    toast,
    readOnly,
    activeLang: data.originalLang,
    originalLang: data.originalLang,
    isRTL: data.isRTL,
    prefetchChapter: true,
    surfaceTestId: LETTERER_CANVAS_SURFACE_ID,
    reloadPages: data.reloadPages,
    onBalloonCheckAcknowledged: data.markBalloonCheckDone,
  });

  const [pendingLiveRefresh, setPendingLiveRefresh] = useState(false);
  useChapterLiveUpdates(chapterId, () => setPendingLiveRefresh(true));
  const { pendingElementIds, reloadElements } = desk.balloons;
  const { reload: reloadKeepOut } = desk.keepOut;
  useEffect(() => {
    if (!pendingLiveRefresh || pendingElementIds.size) return;
    setPendingLiveRefresh(false);
    void reloadElements();
    void reloadKeepOut();
  }, [pendingLiveRefresh, pendingElementIds, reloadElements, reloadKeepOut]);

  const myCell = data.selectedCell?.isMine ? data.selectedCell.task : null;
  const checkBeforeSubmit = async (pageIds?: readonly string[]) =>
    data.hasLoadedScript
      ? desk.checkLettering(pageIds)
      : t(
          'production.lettererDesk.scriptNotLoaded',
          'Chưa tải được kịch bản nên chưa kiểm tra được đủ chữ',
        );
  // Plan 14 §3.4: SFX nằm trong khung mà cách mép dưới 6px chỉ được nhắc sau khi nộp, không chặn
  const sfxNearEdgeNotice = (pageIds?: readonly string[]) => {
    let count = 0;
    for (const pg of data.pages) {
      if (pageIds && !pageIds.includes(pg.id)) continue;
      const panels = data.panelsByPageId[pg.id] ?? [];
      for (const el of desk.balloons.elementsByPageId[pg.id] ?? []) {
        if (sfxElementEdgeGap(el, panels, pg.widthPx || 1200, pg.heightPx || 1800) != null) count++;
      }
    }
    return count > 0
      ? t('production.lettererProps.sfxNearEdgeAfterSubmit', { count, min: SFX_EDGE_GAP_PX })
      : null;
  };
  const cellActions = useLetterCellActions(
    chapterId,
    myCell,
    checkBeforeSubmit,
    page?.pageNumber ?? null,
    sfxNearEdgeNotice,
  );
  const panelNumberById = useMemo(
    () =>
      new Map(
        Object.values(data.panelsByPageId)
          .flat()
          .map((panel) => [panel.id, panel.panelNumber || panel.readingOrder || 1]),
      ),
    [data.panelsByPageId],
  );
  const changeRequests = useLettererChangeRequests({
    chapterId: chapterId ?? '',
    currentUserId: data.me?.id,
    taskGrid: data.taskGrid,
    letterStageIds: data.letterStageIds,
    myTasks: data.myLetterTasks,
    enabled: Boolean(chapterId),
    panelNumberById,
  });
  const reworkMarks = useMemo(
    () =>
      page
        ? letterReworkMarks(
            changeRequests.query.data ?? [],
            page.id,
            new Set(data.selectedPagePanels.map((p) => p.id)),
            data.me?.id,
          )
        : [],
    [changeRequests.query.data, page, data.selectedPagePanels, data.me?.id],
  );
  const [isResubmitting, setIsResubmitting] = useState(false);
  const [pendingResubmitItem, setPendingResubmitItem] = useState<LettererCrItem | null>(null);

  const from = searchParams.get('from');
  const returnTab = from === 'grid' || from === 'script' ? from : 'letter';
  const productionUrl = (id: string | null, pageNumber?: number) =>
    buildChapterProductionUrl(workspaceId, seriesId, {
      chapterId: id ?? undefined,
      tab: returnTab,
      page: pageNumber,
    });

  const firstChapterId = data.myChapters[0]?.id ?? null;
  const hasNoWorkHere =
    !data.isFrameLoading &&
    !data.frameError &&
    Boolean(chapterParam) &&
    !data.myChapters.some((ch) => ch.id === chapterParam);

  useEffect(() => {
    if (chapterParam || !firstChapterId) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('chapter', firstChapterId);
        return next;
      },
      { replace: true },
    );
  }, [chapterParam, firstChapterId, setSearchParams]);

  useEffect(() => {
    if (!hasNoWorkHere) return;
    toast.warning(
      t('production.lettererDesk.noWorkInChapter', 'Bạn chưa được giao việc ở chương này'),
    );
    navigate(productionUrl(chapterParam), { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasNoWorkHere]);

  const selectPage = (pageId: string) => {
    const target = data.pages.find((p) => p.id === pageId);
    if (!target) return;
    desk.balloons.setSelectedElementId(null);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('pageId');
        next.set('page', String(target.pageNumber));
        return next;
      },
      { replace: true },
    );
  };

  const stateLabel: Record<LetterPageState, string> = {
    fix: t('production.lettererLetter.state.fix', 'Cần sửa'),
    doing: t('production.lettererLetter.state.doing', 'Đang làm'),
    ready: t('production.lettererLetter.state.ready', 'Làm được'),
    review: t('production.lettererLetter.state.review', 'Chờ duyệt'),
    done: t('production.lettererLetter.state.done', 'Đã duyệt'),
    locked: t('production.lettererLetter.state.locked', 'Đang khoá'),
  };

  const pageItems: LettererDeskPageItem[] = data.pages.map((p) => {
    const cell = data.letterTaskByPageId.get(p.id);
    const state = cell ? classifyLetterTask(cell.task) : null;
    const { lines, placed } = pageLetteringProgress(
      p,
      data.scriptLines ?? [],
      desk.balloons.elementsByPageId[p.id] ?? [],
    );
    return {
      id: p.id,
      pageNumber: p.pageNumber,
      detail:
        state === 'locked'
          ? t('production.lettererLetter.lockedTitle', 'Chờ Editor duyệt bố cục')
          : t(
              'production.lettererDesk.balloonCount',
              { placed, total: lines.length },
              `${placed}/${lines.length} bóng`,
            ),
      status: state ? { label: stateLabel[state], tone: LETTER_STATE_TONE[state] } : undefined,
    };
  });

  const modes: SegTabItem[] = useMemo(
    () => [
      { id: LETTER_MODE, label: t('production.lettererDesk.modeLetter', 'Đặt chữ') },
      ...data.chapterEditions.map((ed) => ({
        id: ed.languageCode,
        label: t(
          'production.lettererDesk.modeTranslate',
          { lang: getLanguageName(ed.languageCode, lang) },
          `Dịch · ${getLanguageName(ed.languageCode, lang)}`,
        ),
      })),
    ],
    [data.chapterEditions, lang, t],
  );

  const selectChapter = (id: string) =>
    setSearchParams(
      { chapter: id, ...(returnTab !== 'letter' ? { from: returnTab } : {}) },
      { replace: true },
    );

  const collidingCount = desk.collidingElementIds.size;

  const cellState = myCell ? classifyLetterTask(myCell) : null;

  // Như bàn Artist (UIQ-11e): mở ô Chữ đến lượt mình thì tự chuyển sang đang làm, không cần nút
  // "Bắt đầu". Mỗi ô chỉ tự thử một lần; lỗi thì LettererCellStatus hiện nút Thử lại.
  const autoStartedCellRef = useRef<string | null>(null);
  useEffect(() => {
    if (cellState !== 'ready' || !myCell || cellActions.isBusy) return;
    if (autoStartedCellRef.current === myCell.id) return;
    autoStartedCellRef.current = myCell.id;
    cellActions.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cellState, myCell?.id]);

  const { lines: pageLines, placed: placedOnPage } = page
    ? pageLetteringProgress(page, data.scriptLines ?? [], desk.balloons.pageElements)
    : { lines: [], placed: 0 };
  const linesById = new Map((data.scriptLines ?? []).map((line) => [line.id, line]));
  const misplaced = page
    ? desk.balloons.pageElements.flatMap((element) => {
        const line = element.scriptLineId ? linesById.get(element.scriptLineId) : undefined;
        return line && (line.pageId || line.pageNumber != null) && !isOnScriptPage(line, page)
          ? [{ element, line }]
          : [];
      })
    : [];
  const unplacedOnPage = pageLines.length - placedOnPage;
  const staleOnPage = desk.balloons.pageElements.filter((el) => el.isStale).length;
  const submitBlockedReason = !data.hasLoadedScript
    ? t(
        'production.lettererDesk.scriptNotLoaded',
        'Chưa tải được kịch bản nên chưa kiểm tra được đủ chữ',
      )
    : misplaced.length > 0
      ? t('production.lettererDesk.misplacedTitle', { count: misplaced.length })
      : unplacedOnPage > 0
        ? t(
            'production.lettererDesk.blockedUnplaced',
            { count: unplacedOnPage },
            `Còn ${unplacedOnPage} lời chưa đặt`,
          )
        : staleOnPage > 0
          ? t(
              'production.lettererDesk.blockedStale',
              { count: staleOnPage },
              `Còn ${staleOnPage} bóng lệch kịch bản`,
            )
          : null;

  const resubmitChangeRequest = async (item: LettererCrItem) => {
    const target = data.pages.find((p) => p.pageNumber === item.pageNumber);
    if (target && target.id !== page?.id) {
      setPendingResubmitItem(item);
      selectPage(target.id);
      return;
    }
    if (item.kind === 'v3') {
      cellActions.submit();
      return;
    }
    if (!item.changeRequestId) return;
    setIsResubmitting(true);
    try {
      await changeRequests.resolveChangeRequest(item.changeRequestId);
    } catch (err) {
      const { message } = readStageTaskError(err);
      toast.error(
        t('production.lettererCr.resubmitFailed', 'Không nộp lại được yêu cầu sửa'),
        message,
      );
    } finally {
      setIsResubmitting(false);
    }
  };

  useEffect(() => {
    if (!pendingResubmitItem) return;
    const target = data.pages.find((p) => p.pageNumber === pendingResubmitItem.pageNumber);
    if (!target) {
      setPendingResubmitItem(null);
      return;
    }
    if (page?.id !== target.id) return;
    if (data.isDeskLoading || data.isFrameLoading) return;
    if (pendingResubmitItem.kind === 'v3' && !myCell) return;

    const item = pendingResubmitItem;
    setPendingResubmitItem(null);
    void resubmitChangeRequest(item);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingResubmitItem, page?.id, data.isDeskLoading, data.isFrameLoading, myCell]);

  const headerActions = page ? (
    <LettererCellStatus
      state={cellState}
      pageNumber={page.pageNumber}
      placed={placedOnPage}
      total={pageLines.length}
      submitBlockedReason={submitBlockedReason}
      canWithdraw={myCell?.status === 'Submitted'}
      isBusy={cellActions.isBusy}
      error={cellActions.error}
      onStart={cellActions.start}
      onSubmit={cellActions.submit}
      onWithdraw={cellActions.withdraw}
      onOpenChanges={() => setPanelTab('changes')}
    />
  ) : null;

  const dialogueTools = (
    <div className='flex flex-wrap items-center gap-1.5' data-testid='letterer-dialogue-tools'>
      <Button
        size='sm'
        variant={desk.showBalloonOrder ? 'primary' : 'secondary'}
        aria-pressed={desk.showBalloonOrder}
        leadingIcon={<ListOrdered className='h-3.5 w-3.5' aria-hidden='true' />}
        onClick={desk.toggleBalloonOrder}
      >
        {t('artist.lettering.readingOrder')}
      </Button>
      <Button
        size='sm'
        variant='secondary'
        aria-pressed={showKeepOut}
        leadingIcon={<ShieldAlert className='h-3.5 w-3.5' aria-hidden='true' />}
        onClick={() => setShowKeepOut((v) => !v)}
      >
        {t(
          'production.lettererDesk.keepOut',
          { count: collidingCount },
          `Vùng cấm (${collidingCount})`,
        )}
      </Button>
      {!readOnly && (
        <Button
          size='sm'
          variant={desk.keepOut.isDrawingMode ? 'danger' : 'secondary'}
          aria-pressed={desk.keepOut.isDrawingMode}
          disabled={desk.keepOut.isSaving}
          onClick={desk.keepOut.toggleDrawingMode}
        >
          {t('production.lettererDesk.drawKeepOut', 'Vẽ vùng cấm')}
        </Button>
      )}
      {showKeepOut && !readOnly && collidingCount > 0 && (
        <Button
          size='sm'
          variant='secondary'
          data-testid='letterer-suggest-page-positions'
          leadingIcon={<Wand2 className='h-3.5 w-3.5' aria-hidden='true' />}
          onClick={() => void desk.suggestPagePositions()}
        >
          {t('production.lettererDesk.suggestPosition', 'Gợi ý vị trí thoáng')}
        </Button>
      )}
    </div>
  );

  const zoomIndex = ZOOM_STEPS.indexOf(zoom);
  const toolbar = page ? (
    <>
      <div className='flex items-center gap-1'>
        <Button
          size='sm'
          variant='ghost'
          aria-label={t('production.lettererDesk.zoomOut', 'Thu nhỏ')}
          disabled={zoomIndex <= 0}
          onClick={() => setZoom(ZOOM_STEPS[zoomIndex - 1])}
        >
          <Minus className='h-4 w-4' aria-hidden='true' />
        </Button>
        <span className='w-12 text-center text-xs font-semibold text-studio-ink-muted'>
          {Math.round(zoom * 100)}%
        </span>
        <Button
          size='sm'
          variant='ghost'
          aria-label={t('production.lettererDesk.zoomIn', 'Phóng to')}
          disabled={zoomIndex >= ZOOM_STEPS.length - 1}
          onClick={() => setZoom(ZOOM_STEPS[zoomIndex + 1])}
        >
          <Plus className='h-4 w-4' aria-hidden='true' />
        </Button>
      </div>
      <Button
        size='sm'
        variant='secondary'
        aria-pressed={showPanelFrames}
        className={showPanelFrames ? 'border-studio-accent bg-studio-accent-soft' : undefined}
        disabled={data.selectedPagePanels.length === 0}
        onClick={() => setShowPanelFrames((visible) => !visible)}
      >
        {t('production.lettererDesk.panelFrames')}
      </Button>
      <label className='flex items-center gap-1.5 text-xs font-medium text-studio-ink-muted'>
        {t('production.lettererDesk.background', 'Nền')}
        <input
          type='range'
          min={0}
          max={100}
          step={5}
          value={Math.round(backgroundOpacity * 100)}
          onChange={(e) => setBackgroundOpacity(Number(e.target.value) / 100)}
          className='w-20 accent-studio-accent'
        />
      </label>
      <span
        className='ml-auto text-xs text-studio-ink-subtle'
        title={
          readOnly
            ? undefined
            : t(
                'production.lettererDesk.shortcuts',
                '← ↑ → ↓ dời 2px · Shift dời 10px · Delete gỡ bóng · Esc bỏ chọn',
              )
        }
      >
        {readOnly
          ? t(
              `production.lettererDesk.readOnlyReason.${data.readOnlyReason ?? 'noCell'}`,
              t('production.lettererDesk.viewOnly', 'Chỉ xem'),
            )
          : t('production.lettererDesk.hint', 'Kéo bóng để dời · kéo chấm cam đổi đuôi')}
      </span>
    </>
  ) : null;

  const retryAlert = (title: string, error: unknown, retry: () => void) => (
    <Alert
      tone='danger'
      title={title}
      action={
        <Button size='sm' variant='secondary' onClick={retry}>
          {t('production.retry', 'Thử lại')}
        </Button>
      }
    >
      {errorText(error)}
    </Alert>
  );

  const { sourceErrors } = data;
  const notices = (
    <>
      {sourceErrors.me &&
        retryAlert(
          t('production.lettererDesk.meError', 'Không tải được tài khoản — đang ở chế độ chỉ xem'),
          sourceErrors.me.error,
          sourceErrors.me.retry,
        )}
      {sourceErrors.pipeline &&
        retryAlert(
          t('production.lettererDesk.pipelineError', 'Không tải được pipeline của series'),
          sourceErrors.pipeline.error,
          sourceErrors.pipeline.retry,
        )}
      {desk.balloonCheckCount > 0 && (
        <Alert
          tone='warning'
          data-testid='balloon-check-banner'
          title={t('artist.deskView.balloonCheckBanner', { count: desk.balloonCheckCount })}
          action={
            <Button
              size='sm'
              variant='secondary'
              disabled={desk.isAckingBalloonCheck}
              onClick={() => setIsBalloonCheckModalOpen(true)}
            >
              {t('artist.deskView.balloonCheckAck')}
            </Button>
          }
        />
      )}
      {desk.keepOut.conflictMessage && (
        <Alert
          tone='warning'
          data-testid='keepout-conflict-banner'
          title={desk.keepOut.conflictMessage}
          action={
            <Button
              size='sm'
              variant='secondary'
              leadingIcon={<RefreshCw className='h-3.5 w-3.5' aria-hidden='true' />}
              disabled={desk.keepOut.isLoading}
              onClick={() => void desk.keepOut.reload()}
            >
              {t('production.lettererDesk.reload', 'Tải lại')}
            </Button>
          }
        />
      )}
    </>
  );

  const scriptAlerts = (
    <>
      {sourceErrors.script &&
        retryAlert(
          t('production.lettererDesk.scriptError', 'Không tải được kịch bản của chương'),
          sourceErrors.script.error,
          sourceErrors.script.retry,
        )}
      {(sourceErrors.bible || sourceErrors.cast) && (
        <Alert
          tone='warning'
          title={t(
            'production.lettererDesk.castError',
            'Không tải được Bible / dàn nhân vật — tên người nói đang dùng mặc định',
          )}
          action={
            <Button
              size='sm'
              variant='secondary'
              onClick={() => {
                sourceErrors.bible?.retry();
                sourceErrors.cast?.retry();
              }}
            >
              {t('production.retry', 'Thử lại')}
            </Button>
          }
        />
      )}
    </>
  );

  const canvas = data.frameError ? (
    retryAlert(
      t('production.errorLoadingTitle', 'Không thể tải thông tin sản xuất'),
      data.frameError,
      data.retryFrame,
    )
  ) : data.deskError ? (
    retryAlert(
      t('production.lettererDesk.loadError', 'Không tải được trang của chương'),
      data.deskError,
      data.retryDesk,
    )
  ) : !page ? (
    <EmptyState title={t('production.lettererDesk.noPages', 'Chương chưa có trang.')} />
  ) : (
    <div className='flex w-full flex-col items-center gap-3'>
      <div className='w-full max-w-3xl space-y-2'>{notices}</div>
      <LettererDeskCanvas
        page={page}
        panels={data.selectedPagePanels}
        artworks={data.artworks}
        isArtworksLoading={data.isArtworksLoading}
        zoom={zoom}
        backgroundOpacity={backgroundOpacity}
        readOnly={readOnly}
        showKeepOut={showKeepOut}
        showPanelFrames={showPanelFrames}
        activeLang={data.originalLang}
        desk={desk}
        reworkMarks={reworkMarks}
      />
    </div>
  );

  const isLoading =
    data.isFrameLoading || (!data.frameError && !data.deskError && data.isDeskLoading);

  return (
    <>
      <LettererDeskShell
        onExit={() => navigate(productionUrl(chapterId, page?.pageNumber))}
        seriesTitle={data.seriesTitle}
        dueDate={data.chapterDueDate}
        chapters={data.myChapters}
        chapterId={chapterId}
        onSelectChapter={selectChapter}
        modes={modes}
        mode={LETTER_MODE}
        onSelectMode={(mode) => {
          if (mode !== LETTER_MODE && chapterId) selectMode(mode, chapterId, page?.pageNumber);
        }}
        headerActions={headerActions}
        onOpenHistory={() => setIsHistoryOpen(true)}
        pages={pageItems}
        selectedPageId={page?.id ?? null}
        onSelectPage={selectPage}
        toolbar={toolbar}
        canvas={canvas}
        onCanvasBackgroundClick={() => desk.balloons.setSelectedElementId(null)}
        isLoading={isLoading}
        aside={
          page && !isLoading && !data.deskError ? (
            <>
              {misplaced.length > 0 && (
                <Alert
                  tone='warning'
                  title={t('production.lettererDesk.misplacedTitle', { count: misplaced.length })}
                >
                  <ul className='space-y-2'>
                    {misplaced.map(({ element, line }) => (
                      <li
                        key={element.elementId}
                        className='flex items-center justify-between gap-2'
                      >
                        <span>
                          {t('production.lettererDesk.misplacedLine', {
                            page: line.pageNumber ?? '—',
                          })}{' '}
                          · {element.content}
                        </span>
                        {!readOnly && (
                          <Button
                            variant='secondary'
                            size='sm'
                            disabled={desk.balloons.pendingElementIds.has(element.elementId)}
                            onClick={() => void desk.balloons.deleteElement(element.elementId)}
                          >
                            {t('production.lettererDesk.removeMisplaced')}
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </Alert>
              )}
              <LettererLetterPanels
                page={page}
                chapterTitle={data.chapter?.title ?? undefined}
                seriesId={seriesId}
                scriptLines={data.scriptLines ?? []}
                chapterPanels={data.pages.flatMap((pg) =>
                  (data.panelsByPageId[pg.id] ?? []).map((panel) => ({
                    id: panel.id,
                    pageId: pg.id,
                    pageNumber: pg.pageNumber,
                    panelNumber: panel.panelNumber || panel.readingOrder || 1,
                  })),
                )}
                desk={desk}
                dialogueTools={dialogueTools}
                readOnly={readOnly}
                canUseAiShorten={
                  normalizeWorkspaceRole(workspaceRole) === 'LETTERER' && Boolean(seriesId)
                }
                originalLang={data.originalLang}
                changeRequests={changeRequests.items}
                onOpenPage={(n) => {
                  const target = data.pages.find((p) => p.pageNumber === n);
                  if (target) selectPage(target.id);
                }}
                onObjectChangeRequest={changeRequests.objectChangeRequest}
                onResubmitChangeRequest={resubmitChangeRequest}
                isResubmitting={
                  isResubmitting || cellActions.isBusy || Boolean(pendingResubmitItem)
                }
                tab={panelTab}
                onTabChange={setPanelTab}
                bibleEntries={data.bibleEntries}
                scriptAlerts={
                  sourceErrors.script || sourceErrors.bible || sourceErrors.cast
                    ? scriptAlerts
                    : undefined
                }
                isScriptLoading={data.isScriptLoading}
              />
            </>
          ) : undefined
        }
      />
      <ConfirmDialog
        isOpen={isBalloonCheckModalOpen && desk.balloonCheckCount > 0}
        title={t('artist.deskView.balloonCheckConfirmTitle', 'Xác nhận đã kiểm tra bóng thoại?')}
        description={t('artist.deskView.balloonCheckConfirmDesc', {
          count: desk.balloonCheckCount,
        })}
        confirmLabel={t('artist.deskView.balloonCheckAck')}
        cancelLabel={t('common.cancel', 'Hủy')}
        closeLabel={t('common.close', 'Đóng')}
        confirmDisabled={desk.isAckingBalloonCheck}
        onCancel={() => setIsBalloonCheckModalOpen(false)}
        onConfirm={async () => {
          await desk.acknowledgeBalloonCheck();
          setIsBalloonCheckModalOpen(false);
        }}
      />
      {data.chapter && (
        <ChapterHistoryDrawer
          isOpen={isHistoryOpen}
          onClose={() => setIsHistoryOpen(false)}
          seriesId={seriesId}
          chapterId={data.chapter.id}
          chapterNumber={data.chapter.chapterNumber}
          chapterTitle={data.chapter.title}
        />
      )}
    </>
  );
}

export { LettererDeskView as LettererWorkspace };
