import { PageLayoutThumb } from '@/shared/components/PageLayoutThumb';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useChapterLiveUpdates } from '@/shared/features/production-workspace/useChapterLiveUpdates';
import {
  Check,
  Columns2,
  Eye,
  Keyboard,
  Languages,
  Plus,
  Redo2,
  RefreshCw,
  Send,
  Shrink,
  Undo2,
} from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { buildSeriesPath } from '@/app/routePaths';
import { useToast } from '@/shared/context/ToastContext';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { DeskMenu, DeskMenuItem, DeskMenuLabel } from '@/shared/ui/DeskMenu';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { EmptyState } from '@/shared/ui/EmptyState';
import type { TabItem } from '@/shared/ui/Tabs';
import {
  getLanguageName,
  toneTokens,
  type DashboardTone,
} from '@/shared/ui/dashboard/statusTokens';
import { ChapterHistoryDrawer } from '@/shared/features/production/ChapterHistoryDrawer';
import { shouldIgnoreCanvasKey } from '@/shared/features/lettering/keyboard';
import { buildCharacterLookup } from '@/shared/features/lettering/deskScript';
import { bibleService } from '@/services/bible.service';
import {
  chapterEditionService,
  type PageTranslationStatus,
} from '@/services/chapter-edition.service';
import { clampFontSize } from '@/shared/lib/lettering/textStyle';
import { useLettererDeskFrame } from '@/roles/letterer/hooks/useLettererDeskFrame';
import { useTranslationDesk } from '@/roles/letterer/hooks/useTranslationDesk';
import {
  balloonRequestsByCell,
  buildCells,
  buildChapterMemory,
  cellStyle,
  fitCellFontSize,
  measureCell,
  layerZIndex,
  measureCellCached,
  pageTerminology,
  planOverflowFix,
  sfxShapeOf,
  submitBlockOf,
  toEditionStyle,
  type CellFit,
  type SubmitBlock,
  type TranslationCell,
} from '@/roles/letterer/lib/translationCells';

const SUBMIT_BLOCK_KEY: Record<Exclude<SubmitBlock, 'untranslated'>, string> = {
  saving: 'production.lettererLoc.blockSaving',
  saveError: 'production.lettererLoc.blockSaveError',
  conflict: 'production.lettererLoc.blockConflict',
};
import {
  LettererDeskShell,
  type LettererDeskPageItem,
} from '@/roles/letterer/components/LettererDeskShell';
import { DeskZoom } from '@/roles/letterer/components/DeskZoom';
import {
  TranslationDeskCanvas,
  type SfxViewMode,
} from '@/roles/letterer/components/TranslationDeskCanvas';
import {
  TranslationCellList,
  TranslationLoadAlert,
  type ChapterSearchHit,
  type TranslationCellHandlers,
} from '@/roles/letterer/components/TranslationCellList';
import type { LettererModeProps } from './LettererDeskView';

const LETTER_MODE = 'letter';

const PAGE_STATE_TONE: Record<PageTranslationStatus, DashboardTone> = {
  Approved: 'ok',
  Submitted: 'warn',
  ReworkRequired: 'bad',
  InProgress: 'doing',
  NotStarted: 'todo',
};

const errorText = (err: unknown) => (err instanceof Error ? err.message : undefined);

const isUnfinished = (cell: TranslationCell, text: string, fit: CellFit | undefined) =>
  !text.trim() || Boolean(fit?.overflow);

/** Hàm gọi tới bản mới nhất của `impl` nhưng giữ nguyên tham chiếu, để ô memo không render lại vì callback đổi. */
function useStableHandlers<T extends Record<string, (...args: never[]) => unknown>>(impl: T): T {
  const ref = useRef(impl);
  ref.current = impl;
  return useMemo(
    () =>
      Object.fromEntries(
        Object.keys(ref.current).map((k) => [
          k,
          (...args: never[]) => ref.current[k as keyof T](...args),
        ]),
      ) as T,
    [],
  );
}

/** Chế độ dịch trong bàn Letterer, dùng lớp bản dịch và nộp theo trang. */
export default function LettererTranslationMode({
  chapterId,
  lang: requestedLanguage,
  zoom,
  setZoom,
  selectMode,
}: LettererModeProps & { chapterId: string; lang: string }) {
  const { t, lang: uiLang } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const shortcutsId = useId();
  const { workspaceId = '', seriesId = '' } = useParams<{
    workspaceId: string;
    seriesId: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const pageParam = Number(searchParams.get('page'));
  const pageNumber = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : null;

  const [sideBySide, setSideBySide] = useState(false);
  const [showSourceText, setShowSourceText] = useState(false);
  const [sfxView, setSfxView] = useState<SfxViewMode>('translated');
  const [applyAiDirectly, setApplyAiDirectly] = useState(true);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const batchCancelRef = useRef(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [searchScope, setSearchScope] = useState<'page' | 'chapter'>('page');
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [fontForAll, setFontForAll] = useState<TranslationCell | null>(null);
  const [focusRequest, setFocusRequest] = useState<{
    pageNumber: number;
    key: string | null;
  } | null>(null);
  const [pageAction, setPageAction] = useState<'submit' | 'recall' | null>(null);
  const inputs = useRef(new Map<string, HTMLTextAreaElement>());

  const frame = useLettererDeskFrame(workspaceId, seriesId, chapterId);
  useChapterLiveUpdates(chapterId);
  const openedEdition = frame.chapterEditions.find(
    (ed) => ed.languageCode.toLowerCase() === requestedLanguage.toLowerCase(),
  );
  const lang = openedEdition?.languageCode ?? requestedLanguage;
  const desk = useTranslationDesk({
    chapterId,
    lang,
    pageNumber,
    enabled: Boolean(openedEdition),
    canWrite: true,
    onShowCell: (key) => showCellRef.current(key),
  });
  const { ws, page, cells, drafts } = desk;
  const readOnly = desk.readOnly;
  const langName = getLanguageName(lang, uiLang);

  // Chế độ chỉ xem (Producer/Editor xem bản dịch): mặc định bật song song gốc ↔ dịch để đối chiếu.
  const autoSideSetRef = useRef(false);
  useEffect(() => {
    if (!autoSideSetRef.current && ws && readOnly) {
      autoSideSetRef.current = true;
      setSideBySide(true);
    }
  }, [ws, readOnly]);

  const bibleQuery = useQuery({
    queryKey: ['series-bible', seriesId],
    queryFn: () => bibleService.getSeriesBible(seriesId),
    enabled: Boolean(seriesId),
  });
  const bibleEntries = useMemo(() => bibleQuery.data?.entries ?? [], [bibleQuery.data]);
  const characterById = useMemo(() => buildCharacterLookup(bibleEntries), [bibleEntries]);

  const fits = useMemo(
    () =>
      new Map(
        cells.map((c) => [
          c.key,
          measureCellCached(drafts[c.key] ?? c.element.text ?? '', c.element),
        ]),
      ),
    [cells, drafts],
  );
  const memory = useMemo(() => buildChapterMemory(ws), [ws]);
  const balloonRequests = useMemo(() => (page ? balloonRequestsByCell(page) : new Map()), [page]);
  const flaggedKeys = useMemo(() => new Set(balloonRequests.keys()), [balloonRequests]);
  const terminology = useMemo(
    () =>
      page
        ? pageTerminology(
            bibleEntries,
            page.sourceElements.map((s) => s.text ?? ''),
          )
        : [],
    [bibleEntries, page],
  );

  const textOf = useCallback(
    (cell: TranslationCell) => drafts[cell.key] ?? cell.element.text ?? '',
    [drafts],
  );

  const goToPage = async (target: number, focusKey: string | null = null, focus = false) => {
    if (!desk.pages.some((p) => p.pageNumber === target)) return;
    await desk.flushAll();
    setSelectedKey(focusKey);
    if (focus) setFocusRequest({ pageNumber: target, key: focusKey });
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('page', String(target));
        return next;
      },
      { replace: true },
    );
  };

  const stepPage = (delta: number) => {
    if (!page) return;
    const idx = desk.pages.findIndex((p) => p.pageId === page.pageId);
    const target = desk.pages[idx + delta];
    if (target) void goToPage(target.pageNumber, null, true);
  };

  useEffect(() => {
    if (!focusRequest || !page || page.pageNumber !== focusRequest.pageNumber) return;
    const key = focusRequest.key ?? cells[0]?.key ?? null;
    setFocusRequest(null);
    if (!key) return;
    focusCell(key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest, page, cells]);

  /** Thẻ bóng chỉ mở ô nhập khi được chọn: ô chưa có thì đợi nó gắn vào DOM rồi mới focus. */
  const pendingFocus = useRef<string | null>(null);
  const focusInput = (input: HTMLTextAreaElement) => {
    input.scrollIntoView({ block: 'nearest' });
    input.focus({ preventScroll: true });
  };
  const focusCell = (key: string) => {
    setSelectedKey(key);
    const input = inputs.current.get(key);
    if (input) {
      pendingFocus.current = null;
      focusInput(input);
    } else {
      pendingFocus.current = key;
    }
  };

  // Ô nhập của bóng vừa bỏ chọn bị gỡ khỏi DOM (không có blur): lưu bản nháp của nó.
  const prevSelectedKey = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevSelectedKey.current;
    prevSelectedKey.current = selectedKey;
    if (prev && prev !== selectedKey) void desk.flushCell(prev);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey]);
  const showCellRef = useRef(focusCell);
  showCellRef.current = focusCell;

  const moveCell = (cell: TranslationCell | null, delta: number, wrapPages: boolean) => {
    const idx = cell ? cells.findIndex((c) => c.key === cell.key) : -1;
    const target = cells[idx + delta];
    if (target) {
      focusCell(target.key);
      return;
    }
    if (wrapPages && delta > 0) stepPage(1);
  };

  const gotoNextUnfinished = (cell: TranslationCell) => {
    const idx = cells.findIndex((c) => c.key === cell.key);
    const here = cells.slice(idx + 1).find((c) => isUnfinished(c, textOf(c), fits.get(c.key)));
    if (here) {
      focusCell(here.key);
      return;
    }
    const pageIdx = desk.pages.findIndex((p) => p.pageId === page?.pageId);
    for (const next of desk.pages.slice(pageIdx + 1)) {
      const hit = buildCells(next).find((c) => {
        const text = c.element.text ?? '';
        return isUnfinished(c, text, measureCell(text, c.element));
      });
      if (hit) {
        void goToPage(next.pageNumber, hit.key, true);
        return;
      }
    }
    toast.info(t('production.lettererTranslate.allDone'));
  };

  const onCellKeyDown = (cell: TranslationCell, e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      const draft = drafts[cell.key];
      const hasDraftDiff = draft !== undefined && draft !== (cell.element.text ?? '');
      desk.revertText(cell);
      if (!hasDraftDiff) {
        e.currentTarget.blur();
        setSelectedKey(null);
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      void desk.flushCell(cell.key);
      if (e.ctrlKey || e.metaKey) gotoNextUnfinished(cell);
      else moveCell(cell, 1, true);
      return;
    }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      moveCell(cell, e.key === 'ArrowUp' ? -1 : 1, false);
      return;
    }
    if (e.altKey && (e.key === 'PageUp' || e.key === 'PageDown')) {
      e.preventDefault();
      stepPage(e.key === 'PageUp' ? -1 : 1);
    }
  };

  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keyHandlerRef.current = (e: KeyboardEvent) => {
    if (shouldIgnoreCanvasKey(e) || document.querySelector('dialog[open]')) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      desk.undo();
    } else if (
      mod &&
      (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))
    ) {
      e.preventDefault();
      desk.redo();
    } else if (e.altKey && (e.key === 'PageUp' || e.key === 'PageDown')) {
      e.preventDefault();
      stepPage(e.key === 'PageUp' ? -1 : 1);
    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const current = cells.find((c) => c.key === selectedKey) ?? null;
      moveCell(current, e.key === 'ArrowUp' ? -1 : 1, false);
    } else if (!mod && !e.altKey && e.key === '\\') {
      e.preventDefault();
      setShowSourceText((v) => !v);
    } else if (!mod && !e.altKey && e.key === '?') {
      e.preventDefault();
      document.getElementById(shortcutsId)?.showPopover();
    } else if (e.key === 'Escape') {
      setSelectedKey(null);
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pageStateLabel: Record<PageTranslationStatus, string> = {
    Approved: t('production.lettererLoc.pageState.approved'),
    Submitted: t('production.lettererLoc.pageState.submitted'),
    ReworkRequired: t('production.lettererLoc.pageState.rework'),
    InProgress: t('production.lettererLoc.pageState.inProgress'),
    NotStarted: t('production.lettererLoc.pageState.notStarted'),
  };

  const pageItems: LettererDeskPageItem[] = desk.pages.map((p) => {
    const status = desk.statusByPageId.get(p.pageId);
    const total = status?.totalBalloons ?? p.elements.length;
    const done = status?.translatedBalloons ?? p.elements.filter((e) => e.text?.trim()).length;
    const overflowing =
      status?.hasHardOverflow &&
      status.status !== 'ReworkRequired' &&
      status.status !== 'Approved' &&
      status.status !== 'Submitted';
    return {
      id: p.pageId,
      pageNumber: p.pageNumber,
      thumb: (
        <PageLayoutThumb
          className='rounded-none'
          panels={p.sourceElements.map(({ elementId, x, y, width, height }) => ({
            id: elementId,
            boundingBox: JSON.stringify({ unit: 'px', x, y, width, height }),
          }))}
          pageWidth={p.widthPx}
          pageHeight={p.heightPx}
          imageUrl={page?.pageId === p.pageId ? desk.artUrl : null}
        />
      ),
      detail: total ? t('production.lettererTranslate.pageDetail', { done, total }) : undefined,
      badge: p.canEdit ? t('production.lettererTranslate.mineBadge') : undefined,
      status: overflowing
        ? {
            label: t('production.lettererTranslate.pageOverflow'),
            tone: p.canEdit && !desk.forbidden ? 'doing' : 'muted',
          }
        : status
          ? {
              label: pageStateLabel[status.status],
              tone:
                (!p.canEdit || desk.forbidden) &&
                ['InProgress', 'NotStarted'].includes(status.status)
                  ? 'muted'
                  : PAGE_STATE_TONE[status.status],
            }
          : undefined,
    };
  });

  const modes: TabItem[] = useMemo(
    () => [
      { id: LETTER_MODE, label: t('production.lettererDesk.modeLetter') },
      ...frame.chapterEditions.map((ed) => ({
        id: ed.languageCode,
        label: t('production.lettererDesk.modeTranslate', {
          lang: getLanguageName(ed.languageCode, uiLang),
        }),
      })),
    ],
    [frame.chapterEditions, uiLang, t],
  );

  const changeMode = (mode: string) => {
    if (mode === lang) return;
    void desk.flushAll().then(() => selectMode(mode, chapterId, page?.pageNumber ?? pageNumber));
  };
  const selectChapter = (id: string) =>
    void desk.flushAll().then(() => selectMode(LETTER_MODE, id));
  const exit = () =>
    void desk
      .flushAll()
      .then(() =>
        navigate(buildSeriesPath(workspaceId, seriesId, `production?chapter=${chapterId}&tab=loc`)),
      );

  const saveState = desk.saveState;
  const applicableCells = cells.filter(
    (c) => c.element.disposition !== 'NotApplicable' || desk.drafts[c.key]?.trim(),
  );
  const untranslatedCount = applicableCells.filter((c) => !textOf(c).trim()).length;
  const overflowCount = applicableCells.filter((c) => fits.get(c.key)?.overflow).length;
  const canSuggest = !readOnly;
  const suggestionBusy = Object.values(desk.suggesting).some(Boolean);
  const conflictCells = cells.filter((c) => desk.conflicts[c.key]);
  const conflictCount = conflictCells.length;
  const submitBlock = submitBlockOf({
    saveKind: saveState.kind,
    conflicts: conflictCount,
    untranslated: untranslatedCount,
  });
  const submitBlockedReason = desk.pageStatus?.hasMissingDialogueBalloons
    ? t('production.lettererTranslate.missingDialogueBalloons')
    : submitBlock === null
      ? null
      : submitBlock === 'untranslated'
        ? t('production.lettererLoc.blockUntranslated', { n: untranslatedCount })
        : submitBlock === 'conflict'
          ? t('production.lettererTranslate.blockConflictCells', {
              cells: conflictCells
                .map((c) => t('production.lettererTranslate.kCode', { n: c.order }))
                .join(', '),
            })
          : t(SUBMIT_BLOCK_KEY[submitBlock]);
  /** Ô đầu tiên gây khoá nộp, để bấm lý do là nhảy tới. */
  const blockTarget =
    submitBlock === 'conflict'
      ? conflictCells[0]
      : submitBlock === 'untranslated'
        ? applicableCells.find((c) => !textOf(c).trim())
        : undefined;
  const firstOverflowCell =
    overflowCount > 0 ? applicableCells.find((c) => fits.get(c.key)?.overflow) : undefined;

  const runPageAction = async (action: 'submit' | 'recall') => {
    if (!page) return;
    setPageAction(action);
    try {
      if (action === 'submit') {
        await desk.flushAll();
        await chapterEditionService.submitEditionPage(chapterId, lang, page.pageId);
        toast.success(t('production.lettererLoc.submitted', { page: page.pageNumber }));
      } else {
        await chapterEditionService.recallEditionPage(chapterId, lang, page.pageId);
        toast.success(t('production.lettererLoc.recalled', { page: page.pageNumber }));
      }
    } catch (err) {
      toast.danger(t('production.lettererLoc.actionFailed'), errorText(err));
    } finally {
      setPageAction(null);
      await Promise.all([
        desk.reload(),
        queryClient.invalidateQueries({ queryKey: ['letterer-edition-tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['chapter-editions', chapterId] }),
      ]);
    }
  };

  const pageStatus = desk.pageStatus;
  const approvedPages = (desk.pageStatuses ?? []).filter((s) => s.status === 'Approved').length;
  const totalBalloons = (desk.pageStatuses ?? []).reduce(
    (acc, s) => acc + (s.totalBalloons ?? 0),
    0,
  );
  const translatedBalloons = (desk.pageStatuses ?? []).reduce(
    (acc, s) => acc + (s.translatedBalloons ?? 0),
    0,
  );
  const headerActions =
    ws && page ? (
      <div className='flex flex-wrap items-center gap-2 text-xs'>
        {desk.pageStatuses && totalBalloons > 0 && !desk.isLoading && !desk.error && (
          <span
            data-testid='translation-chapter-progress'
            className='text-xs font-medium text-studio-ink-muted'
            title={t('production.lettererTranslate.editionProgressTitle', { lang: langName })}
          >
            {t('production.lettererTranslate.chapterProgress', {
              done: translatedBalloons,
              total: totalBalloons,
              approved: approvedPages,
              pages: desk.pages.length,
            })}
          </span>
        )}
        <span aria-live='polite' className='text-studio-ink-subtle'>
          {saveState.kind === 'saving' && t('production.lettererTranslate.saving')}
          {saveState.kind === 'saved' && t('production.lettererTranslate.saved')}
        </span>
        {saveState.kind === 'error' && (
          <span
            className={cn('flex items-center gap-1', toneTokens.bad.text)}
            title={saveState.message}
          >
            {t('production.lettererTranslate.saveFailed')}
            <Button size='sm' variant='ghost' onClick={saveState.retry}>
              {t('production.retry')}
            </Button>
          </span>
        )}
        {page.canEdit && !desk.forbidden && pageStatus?.status === 'Submitted' && (
          <Button
            size='sm'
            variant='secondary'
            disabled={pageAction !== null}
            onClick={() => void runPageAction('recall')}
          >
            {t('production.lettererDesk.withdraw')}
          </Button>
        )}
        {page.canEdit &&
          !desk.forbidden &&
          pageStatus &&
          pageStatus.status !== 'Submitted' &&
          pageStatus.status !== 'Approved' && (
            <>
              {submitBlockedReason &&
                (blockTarget ? (
                  <button
                    type='button'
                    data-testid='translation-submit-block'
                    title={t('production.lettererTranslate.jumpToBlock')}
                    className={cn(
                      'text-xs underline underline-offset-2',
                      'text-studio-accent-text',
                    )}
                    onClick={() => focusCell(blockTarget.key)}
                  >
                    {submitBlockedReason}
                  </button>
                ) : (
                  <span className='text-studio-accent-text'>{submitBlockedReason}</span>
                ))}
              {!submitBlockedReason && firstOverflowCell && (
                <button
                  type='button'
                  data-testid='translation-overflow-warn'
                  title={t('production.lettererTranslate.jumpToBlock')}
                  className={cn('text-xs underline underline-offset-2', 'text-studio-accent-text')}
                  onClick={() => focusCell(firstOverflowCell.key)}
                >
                  {t('production.lettererLoc.blockOverflow')}
                </button>
              )}
              <Button
                size='sm'
                variant={submitBlockedReason ? 'secondary' : 'primary'}
                data-testid='translation-submit-page'
                disabled={
                  pageAction !== null ||
                  Boolean(submitBlockedReason) ||
                  saveState.kind === 'saving' ||
                  saveState.kind === 'error'
                }
                leadingIcon={<Send className='h-3.5 w-3.5' aria-hidden='true' />}
                onClick={() => void runPageAction('submit')}
              >
                {t('production.lettererLoc.submitPage', { page: page.pageNumber })}
              </Button>
            </>
          )}
      </div>
    ) : null;

  /** LTD-19: sửa lố từng ô theo chữ cho trước; trả về các ô vẫn còn lố. */
  const fixOverflow = (targets: { cell: TranslationCell; text: string }[]) => {
    const remaining: TranslationCell[] = [];
    for (const { cell, text } of targets) {
      if (!text.trim() || !measureCell(text, cell.element).overflow) continue;
      const fix = planOverflowFix(text, cell.element, cell.isSfx);
      if (fix.box) desk.editCell(cell, 'box', { box: fix.box });
      if (fix.fontSize !== cellStyle(cell.element).fontSize)
        desk.editCell(cell, 'fontSize', { fontSize: clampFontSize(fix.fontSize) });
      if (fix.overflow) remaining.push(cell);
    }
    if (remaining.length > 0) {
      toast.warning(
        t('production.lettererTranslate.overflowRemaining', {
          count: remaining.length,
          cells: remaining
            .map((c) => t('production.lettererTranslate.kCode', { n: c.order }))
            .join(', '),
        }),
      );
      focusCell(remaining[0].key);
    }
    return remaining;
  };

  const fixOverflowOnPage = () => {
    const targets = applicableCells
      .filter((c) => fits.get(c.key)?.overflow)
      .map((cell) => ({ cell, text: textOf(cell) }));
    const remaining = fixOverflow(targets);
    if (targets.length > 0 && remaining.length === 0)
      toast.success(t('production.lettererTranslate.overflowFixed', { count: targets.length }));
  };

  const translateCurrentPage = async () => {
    const targets = cells.filter(
      (c) => c.element.disposition !== 'NotApplicable' && !textOf(c).trim(),
    );
    const applied = await desk.requestBatchSuggestions(targets, {
      applyDirectly: applyAiDirectly,
    });
    if (applied.length > 0) fixOverflow(applied);
  };

  const translateRemainingPages = async () => {
    if (!chapterId || !canSuggest || batchProgress) return;
    const candidates = desk.pages
      .map((p) => {
        const st = desk.statusByPageId.get(p.pageId)?.status;
        if (!p.canEdit || st === 'Submitted' || st === 'Approved') return null;
        const pageCells = buildCells(p).filter(
          (c) =>
            c.element.disposition !== 'NotApplicable' &&
            !(p.pageId === page?.pageId ? textOf(c) : c.element.text)?.trim() &&
            c.element.sourceElementId &&
            p.sourceElements.some(
              (s) => s.elementId === c.element.sourceElementId && s.text?.trim(),
            ),
        );
        return pageCells.length > 0 ? { p, pageCells } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (candidates.length === 0) {
      toast.info(t('production.lettererTranslate.allDone'));
      return;
    }

    batchCancelRef.current = false;
    setBatchProgress({ done: 0, total: candidates.length });
    let completed = 0;
    try {
      for (const { p, pageCells } of candidates) {
        if (batchCancelRef.current) break;
        if (p.pageId === page?.pageId) {
          const applied = await desk.requestBatchSuggestions(pageCells, { applyDirectly: true });
          if (applied.length > 0) fixOverflow(applied);
        } else {
          const bySource = new Map(pageCells.map((c) => [c.element.sourceElementId!, c]));
          const batch = await chapterEditionService.requestTranslationBatch(
            chapterId,
            lang,
            p.pageId,
            [...bySource.keys()],
          );
          for (const item of batch.elements) {
            const cell = bySource.get(item.elementId);
            if (!cell || !item.text.trim()) continue;
            const el = cell.element;
            const fix = planOverflowFix(item.text, el, cell.isSfx);
            await chapterEditionService.saveTranslationElement(p.pageId, lang, el.elementId, {
              elementType: el.elementType,
              x: fix.box?.x ?? el.x,
              y: fix.box?.y ?? el.y,
              width: fix.box?.width ?? el.width,
              height: fix.box?.height ?? el.height,
              rotation: el.rotation,
              zIndex: el.zIndex,
              text: item.text,
              style: toEditionStyle({ ...cellStyle(el), fontSize: clampFontSize(fix.fontSize) }),
              overflowAckReason: null,
              expectedVersion:
                el.version === 0 && el.elementId === el.sourceElementId ? null : el.version,
              acceptanceToken: item.acceptanceToken,
            });
          }
        }
        completed += 1;
        setBatchProgress({ done: completed, total: candidates.length });
      }
      if (completed > 0) {
        desk.reload();
        toast.success(
          t('production.lettererTranslate.translateRemainingDone', { count: completed }),
        );
      }
    } catch (err) {
      toast.danger(
        t('production.lettererTranslate.mtUnavailable'),
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBatchProgress(null);
      batchCancelRef.current = false;
    }
  };

  const viewChanged = sideBySide || showSourceText || sfxView !== 'translated';
  // Lý do trang chỉ xem, theo thứ tự BE xét quyền sửa (EditionWorkGuard.ForWriteAsync):
  // ấn bản còn sửa được → đúng người dịch trang → khoá chờ công đoạn trước.
  const viewOnlyReason = (() => {
    if (!ws || !page) return null;
    const status = ws.edition.status;
    if (status === 'Approved' || status === 'Published')
      return t(`production.lettererTranslate.edition${status}Locked`, { lang: langName });
    if (page.canEdit) return null;
    const translatorId = pageStatus?.assigneeUserId ?? ws.edition.assigneeUserId;
    const translatorName = pageStatus?.assigneeName ?? ws.edition.assigneeName;
    if (!translatorId) return t('production.lettererTranslate.noTranslator', { lang: langName });
    if (frame.me && translatorId !== frame.me.id)
      return translatorName
        ? t('production.lettererTranslate.notMyPage', { name: translatorName })
        : t('production.lettererTranslate.notMyPageUnnamed');
    if (page.editLockReason) return t(`production.lettererTranslate.${page.editLockReason}`);
    return t('production.lettererDesk.viewOnly');
  })();

  const toolbar = page ? (
    <>
      {!readOnly && (
        <div className='flex items-center gap-1'>
          <Button
            size='sm'
            variant='ghost'
            aria-label={t('production.lettererTranslate.undo')}
            disabled={!desk.canUndo}
            onClick={desk.undo}
          >
            <Undo2 className='h-4 w-4' aria-hidden='true' />
          </Button>
          <Button
            size='sm'
            variant='ghost'
            aria-label={t('production.lettererTranslate.redo')}
            disabled={!desk.canRedo}
            onClick={desk.redo}
          >
            <Redo2 className='h-4 w-4' aria-hidden='true' />
          </Button>
        </div>
      )}
      <span aria-hidden='true' className='h-5 w-px bg-studio-line-soft' />
      <DeskMenu
        menuClassName='rounded-none border-studio-ink [&_button]:rounded-none max-sm:[&_button]:min-h-10'
        label={t('production.lettererTranslate.viewMenu')}
        leadingIcon={<Eye className='h-3.5 w-3.5' aria-hidden='true' />}
        variant='secondary'
        active={viewChanged}
        testId='translation-view-menu'
      >
        <DeskMenuItem
          role='menuitemcheckbox'
          checked={sideBySide}
          icon={
            sideBySide ? (
              <Check className='h-3.5 w-3.5' aria-hidden='true' />
            ) : (
              <Columns2 className='h-3.5 w-3.5' aria-hidden='true' />
            )
          }
          onSelect={() => setSideBySide((v) => !v)}
        >
          {t('production.lettererTranslate.sideBySide')}
        </DeskMenuItem>
        <DeskMenuItem
          role='menuitemcheckbox'
          checked={showSourceText}
          icon={
            showSourceText ? (
              <Check className='h-3.5 w-3.5' aria-hidden='true' />
            ) : (
              <Eye className='h-3.5 w-3.5' aria-hidden='true' />
            )
          }
          onSelect={() => setShowSourceText((v) => !v)}
        >
          {t('production.lettererTranslate.sourceLayer')}
          <kbd className='ml-1 text-studio-ink-subtle'>{'\\'}</kbd>
        </DeskMenuItem>
        {cells.some((c) => c.isSfx) && (
          <div role='group' aria-label={t('production.lettererTranslate.sfxView.label')}>
            <DeskMenuLabel>{t('production.lettererTranslate.sfxView.label')}</DeskMenuLabel>
            {(['original', 'translated', 'overlay'] as const).map((mode) => (
              <DeskMenuItem
                key={mode}
                role='menuitemradio'
                checked={sfxView === mode}
                icon={
                  sfxView === mode ? <Check className='h-3.5 w-3.5' aria-hidden='true' /> : null
                }
                onSelect={() => setSfxView(mode)}
              >
                {t(`production.lettererTranslate.sfxView.${mode}`)}
              </DeskMenuItem>
            ))}
          </div>
        )}
      </DeskMenu>
      {!readOnly && (
        <>
          {cells.some((cell) => cell.source?.text?.trim()) && (
            <>
              <DeskMenu
                label={t('production.lettererTranslate.translateMenu')}
                variant='secondary'
                leadingIcon={<Languages className='size-3.5' aria-hidden='true' />}
                menuClassName='rounded-none border-studio-ink [&_button]:rounded-none max-sm:[&_button]:min-h-10'
              >
                <label className='flex min-h-10 cursor-pointer items-center gap-1.5 rounded-none px-1.5 py-1 text-xs text-studio-ink-muted hover:bg-studio-hover'>
                  <input
                    type='checkbox'
                    data-testid='translation-ai-apply-directly'
                    checked={applyAiDirectly}
                    onChange={(e) => setApplyAiDirectly(e.target.checked)}
                    className='h-3.5 w-3.5 rounded-none border-studio-line accent-studio-accent'
                  />
                  <span>{t('production.lettererTranslate.applyAiDirectly')}</span>
                </label>

                <DeskMenuItem
                  testId='translation-translate-page'
                  disabled={!canSuggest || suggestionBusy || batchProgress !== null}
                  onSelect={() => void translateCurrentPage()}
                >
                  {t('production.lettererTranslate.translatePage')}
                </DeskMenuItem>
                {!batchProgress && desk.pages.length > 1 && (
                  <DeskMenuItem
                    testId='translation-translate-chapter'
                    disabled={!canSuggest || suggestionBusy}
                    onSelect={() => void translateRemainingPages()}
                  >
                    {t('production.lettererTranslate.translateRemaining')}
                  </DeskMenuItem>
                )}
              </DeskMenu>
              {batchProgress && (
                <Button
                  size='sm'
                  variant='secondary'
                  data-testid='translation-translate-stop'
                  onClick={() => {
                    batchCancelRef.current = true;
                  }}
                >
                  {t('production.lettererTranslate.translatingPages', batchProgress)} ·{' '}
                  {t('production.lettererTranslate.stopTranslate')}
                </Button>
              )}
            </>
          )}
          {overflowCount > 0 && (
            <Button
              size='sm'
              variant='secondary'
              leadingIcon={<Shrink className='h-3.5 w-3.5' aria-hidden='true' />}
              data-testid='translation-fix-overflow'
              onClick={fixOverflowOnPage}
            >
              {t('production.lettererTranslate.fixOverflowPage', { count: overflowCount })}
            </Button>
          )}
          <Button
            size='sm'
            variant='ghost'
            leadingIcon={<Plus className='h-3.5 w-3.5' aria-hidden='true' />}
            onClick={() => desk.addBalloon()}
          >
            {t('production.lettererTranslate.addBalloon')}
          </Button>
        </>
      )}
      {readOnly && (
        <span className='inline-flex items-center gap-1.5 text-xs text-studio-ink-muted'>
          <Eye className='size-3.5 shrink-0' aria-hidden='true' />
          {viewOnlyReason ??
            (desk.isSubmitted && page.canEdit && !desk.forbidden
              ? t('production.lettererTranslate.submittedLocked')
              : t('production.lettererDesk.viewOnly'))}
        </span>
      )}
      <span className='ml-auto' />
      <Button
        size='sm'
        variant='ghost'
        aria-label={t('production.lettererTranslate.shortcutsTitle')}
        popoverTarget={shortcutsId}
      >
        <Keyboard className='h-4 w-4' aria-hidden='true' />
      </Button>
      <div
        id={shortcutsId}
        popover='auto'
        className='m-auto w-72 rounded-none border border-studio-line-soft/80 bg-studio-paper-pure p-3 text-xs text-studio-ink-muted shadow-lg'
      >
        <p className='mb-1.5 font-semibold text-studio-ink'>
          {t('production.lettererTranslate.shortcutsTitle')}
        </p>
        {!readOnly && <p className='mb-1.5'>{t('production.lettererTranslate.hint')}</p>}
        <ul className='space-y-1'>
          {(
            [
              'enter',
              'shiftEnter',
              'ctrlEnter',
              'esc',
              'altArrow',
              'altPage',
              'backslash',
              'undo',
              'help',
            ] as const
          ).map((k) => (
            <li key={k}>{t(`production.lettererTranslate.shortcuts.${k}`)}</li>
          ))}
        </ul>
      </div>
      <DeskZoom zoom={zoom} onZoomChange={setZoom} />
    </>
  ) : null;

  const scaleBox = (cell: TranslationCell, factor: number | null) => {
    const el = cell.element;
    if (factor === null) {
      if (!cell.source) return;
      const { x, y, width, height } = cell.source;
      desk.editCell(cell, 'box', { box: { x, y, width, height } });
      return;
    }
    const width = Math.max(40, Math.round(el.width * factor));
    const height = Math.max(30, Math.round(el.height * factor));
    desk.editCell(cell, 'box', {
      box: {
        x: Math.round(el.x - (width - el.width) / 2),
        y: Math.round(el.y - (height - el.height) / 2),
        width,
        height,
      },
    });
  };

  /** Dùng mọi gợi ý (kể cả gợi ý lố bóng), rồi sửa lố các ô vừa nhận (LTD-19). */
  const acceptAllSuggestions = () => {
    const accepted: { cell: TranslationCell; text: string }[] = [];
    for (const cell of cells) {
      const text = desk.suggestions[cell.key];
      if (text === undefined || !text.trim()) continue;
      desk.acceptSuggestion(cell);
      accepted.push({ cell, text });
    }
    fixOverflow(accepted);
  };

  const chapterHits: ChapterSearchHit[] = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    if (!needle || searchScope !== 'chapter') return [];
    return desk.pages.flatMap((p) =>
      buildCells(p)
        .map((c) => ({ c, text: drafts[c.key] ?? c.element.text ?? '' }))
        .filter(({ c, text }) =>
          [text, c.element.sourceText ?? ''].some((s) => s.toLocaleLowerCase().includes(needle)),
        )
        .map(({ c, text }) => ({
          pageNumber: p.pageNumber,
          key: c.key,
          order: c.order,
          snippet: text || c.element.sourceText || '',
        })),
    );
  }, [search, searchScope, desk.pages, drafts]);

  const reviewNote =
    pageStatus?.status === 'ReworkRequired'
      ? pageStatus.reviewNote
      : ws?.edition.status === 'Draft'
        ? ws.edition.lastReviewComment
        : null;

  const notices = ws ? (
    <>
      {ws.edition.isSourceOutdated && (
        <Alert
          className='rounded-none flex-wrap'
          tone='warning'
          title={t('production.translationEdition.sourceOutdated')}
        />
      )}
      {desk.forbidden && (
        <Alert
          className='rounded-none flex-wrap'
          tone='warning'
          title={t('production.lettererTranslate.forbidden')}
        >
          {desk.forbidden}
        </Alert>
      )}

      {desk.pageStatusError && (
        <Alert
          className='rounded-none flex-wrap'
          tone='warning'
          title={t('production.lettererLoc.pagesError')}
          action={
            <Button
              size='sm'
              variant='secondary'
              leadingIcon={<RefreshCw className='h-3.5 w-3.5' aria-hidden='true' />}
              onClick={desk.retryPageStatus}
            >
              {t('production.retry')}
            </Button>
          }
        >
          {errorText(desk.pageStatusError)}
        </Alert>
      )}
    </>
  ) : null;

  const canvas = frame.frameError ? (
    <TranslationLoadAlert
      title={t('production.errorLoadingTitle')}
      message={errorText(frame.frameError)}
      onRetry={frame.retryFrame}
    />
  ) : desk.error ? (
    <TranslationLoadAlert
      title={t('production.lettererTranslate.loadError')}
      message={errorText(desk.error)}
      onRetry={desk.retry}
    />
  ) : !page ? (
    <EmptyState title={t('production.lettererDesk.noPages')} />
  ) : (
    <div
      className='flex min-h-full w-full flex-col items-center gap-3'
      data-testid='translation-canvas-area'
      onClick={(e) => {
        if (e.target === e.currentTarget) setSelectedKey(null);
      }}
    >
      <div className='w-full max-w-3xl space-y-2'>{notices}</div>
      <TranslationDeskCanvas
        page={page}
        cells={cells}
        drafts={drafts}
        fits={fits}
        flaggedKeys={flaggedKeys}
        artUrl={desk.artUrl}
        zoom={zoom}
        selectedKey={selectedKey}
        hoveredKey={hoveredKey}
        readOnly={readOnly}
        activeLang={lang}
        showSourceText={showSourceText}
        sideBySide={sideBySide}
        sfxView={sfxView}
        originalLabel={t('production.lettererTranslate.originalCaption', {
          lang: getLanguageName(ws?.originalLanguage ?? '', uiLang),
        })}
        translationLabel={t('production.lettererTranslate.translationCaption', { lang: langName })}
        onSelect={(key) => (key ? focusCell(key) : setSelectedKey(null))}
        onCommitBox={(cell, box) => desk.editCell(cell, 'box', { box })}
        onCommitRotation={(cell, rotation) => desk.editCell(cell, 'rotation', { rotation })}
        onCommitTail={(cell, tail) => desk.editCell(cell, 'tail', { tail })}
        onCommitGloss={(cell, pos) => desk.editCell(cell, 'gloss', { glossPos: pos })}
        onFixOverflow={(cell) => fixOverflow([{ cell, text: textOf(cell) }])}
        onDoubleClickBalloon={focusCell}
      />
    </div>
  );

  const cellHandlers = useStableHandlers<TranslationCellHandlers>({
    // Bấm thẻ đang thu gọn: mở thẻ và đặt con trỏ vào ô nhập luôn.
    onSelect: (key) => (key === selectedKey ? undefined : focusCell(key)),
    onHover: setHoveredKey,
    registerInput: (key, el) => {
      if (el) {
        inputs.current.set(key, el);
        if (pendingFocus.current === key) {
          pendingFocus.current = null;
          focusInput(el);
        }
      } else inputs.current.delete(key);
    },
    onType: desk.typeText,
    onBlurCell: (cell) => void desk.flushCell(cell.key),
    onDone: (cell) => {
      void desk.flushCell(cell.key);
      (document.activeElement as HTMLElement | null)?.blur();
      setSelectedKey(null);
    },
    onCellKeyDown,
    onSuggest: (cell) =>
      void desk.requestSuggestion(cell, { applyDirectly: applyAiDirectly }).then((applied) => {
        if (applied) fixOverflow([applied]);
      }),
    onAcceptSuggestion: (cell, focusAfter) => {
      if (focusAfter) {
        desk.acceptSuggestion(cell, true);
        focusCell(cell.key);
      } else {
        desk.acceptSuggestion(cell, false);
      }
    },
    onDropSuggestion: desk.dropSuggestion,
    onDisposition: desk.setDisposition,
    onUseMemory: (cell, text) => desk.editCell(cell, 'text', { text }),
    onFontSize: (cell, size) => desk.editCell(cell, 'fontSize', { fontSize: clampFontSize(size) }),
    onFit: (cell) =>
      desk.editCell(cell, 'fontSize', { fontSize: fitCellFontSize(textOf(cell), cell.element) }),
    onApplyFontToSameType: setFontForAll,
    onScaleBox: scaleBox,
    onRemove: desk.removeBalloon,
    onLayer: (cell, direction) => {
      const zIndex = layerZIndex(cells, cell.key, direction);
      if (zIndex !== null) desk.editCell(cell, 'zIndex', { zIndex });
    },
    onResolveConflict: (cell, choice) => desk.resolveConflict(cell.key, choice),
    onGloss: (cell, gloss) => desk.editCell(cell, 'gloss', { gloss }),
    onSuggestSfx: (cell) =>
      chapterEditionService.suggestSfx(
        chapterId!,
        lang,
        page!.pageId,
        cell.element.sourceElementId!,
      ),
    onUseSfxOption: desk.acceptSfxOption,
    onKeepSfxWithGloss: (cell, gloss) => {
      desk.setDisposition(cell, 'KeepOriginal', t('production.lettererTranslate.sfxAi.keepReason'));
      desk.editCell(cell, 'gloss', { gloss });
    },
    onCopyShape: (cell) => {
      if (cell.source)
        desk.editCell(cell, 'shape', {
          shape: sfxShapeOf(cell.source.style),
          rotation: cell.source.rotation,
        });
    },
    onSfx: (cell, patch) =>
      desk.editCell(cell, 'sfx', {
        ...patch,
        ...(patch.fontSize != null ? { fontSize: clampFontSize(patch.fontSize) } : {}),
      }),
  });

  const isLoading = frame.isFrameLoading || (Boolean(openedEdition) && desk.isLoading);
  const speakerName = (cell: TranslationCell) =>
    cell.speakerId ? (characterById.get(cell.speakerId)?.name ?? null) : null;

  return (
    <>
      <LettererDeskShell
        onExit={exit}
        seriesTitle={frame.seriesTitle}
        dueDate={frame.chapterDueDate}
        chapters={frame.myChapters}
        chapterId={chapterId}
        onSelectChapter={selectChapter}
        modes={modes}
        mode={lang}
        onSelectMode={changeMode}
        headerActions={headerActions}
        onOpenHistory={() => setIsHistoryOpen(true)}
        pages={pageItems}
        selectedPageId={page?.pageId ?? null}
        onSelectPage={(id) => {
          const target = desk.pages.find((p) => p.pageId === id);
          if (target) void goToPage(target.pageNumber);
        }}
        toolbar={frame.frameError || desk.error ? null : toolbar}
        canvas={canvas}
        onCanvasBackgroundClick={() => setSelectedKey(null)}
        isLoading={isLoading}
        aside={
          page && ws && !isLoading && !desk.error ? (
            <TranslationCellList
              page={page}
              cells={cells}
              drafts={drafts}
              fits={fits}
              balloonRequests={balloonRequests}
              conflicts={desk.conflicts}
              selectedKey={selectedKey}
              readOnly={readOnly}
              langName={langName}
              lang={lang}
              originalLang={ws?.originalLanguage ?? 'vi'}
              speakerName={speakerName}
              memoryFor={(cell) => memory.lookup(cell.element.sourceText, page.pageId)}
              terminology={terminology}
              reviewNote={reviewNote}
              canSuggest={canSuggest}
              suggestions={desk.suggestions}
              suggesting={desk.suggesting}
              search={search}
              onSearchChange={setSearch}
              searchScope={searchScope}
              onSearchScopeChange={setSearchScope}
              chapterHits={chapterHits}
              onJump={(n, key) =>
                n === page.pageNumber ? focusCell(key) : void goToPage(n, key, true)
              }
              onAcceptAllSuggestions={acceptAllSuggestions}
              onDropAllSuggestions={() => cells.forEach((c) => desk.dropSuggestion(c.key))}
              handlers={cellHandlers}
            />
          ) : undefined
        }
      />
      <ConfirmDialog
        isOpen={desk.pendingConsent}
        title={t('production.lettererTranslate.approvedEditTitle')}
        description={t('production.lettererTranslate.approvedEditDesc')}
        confirmLabel={t('production.lettererTranslate.approvedEditConfirm')}
        cancelLabel={t('production.translationEdition.cancel')}
        closeLabel={t('production.translationEdition.cancel')}
        onConfirm={desk.confirmConsent}
        onCancel={desk.cancelConsent}
      />
      <ConfirmDialog
        isOpen={fontForAll !== null}
        title={t('production.lettererTranslate.applyFontAllTitle')}
        description={
          fontForAll
            ? t('production.lettererTranslate.applyFontAllDesc', {
                size: fits.get(fontForAll.key)?.fontSize ?? 0,
                count: cells.filter(
                  (c) =>
                    c.key !== fontForAll.key &&
                    c.element.elementType === fontForAll.element.elementType,
                ).length,
              })
            : undefined
        }
        confirmLabel={t('production.lettererTranslate.applyFontAll')}
        cancelLabel={t('production.translationEdition.cancel')}
        closeLabel={t('production.translationEdition.cancel')}
        onConfirm={() => {
          if (fontForAll) {
            const size = fits.get(fontForAll.key)?.fontSize;
            if (size)
              cells
                .filter(
                  (c) =>
                    c.key !== fontForAll.key &&
                    c.element.elementType === fontForAll.element.elementType &&
                    fits.get(c.key)?.fontSize !== size,
                )
                .forEach((c) => desk.editCell(c, 'fontSize', { fontSize: size }));
          }
          setFontForAll(null);
        }}
        onCancel={() => setFontForAll(null)}
      />
      {frame.chapter && (
        <ChapterHistoryDrawer
          isOpen={isHistoryOpen}
          onClose={() => setIsHistoryOpen(false)}
          seriesId={seriesId}
          chapterId={frame.chapter.id}
          chapterNumber={frame.chapter.chapterNumber}
          chapterTitle={frame.chapter.title}
        />
      )}
    </>
  );
}
