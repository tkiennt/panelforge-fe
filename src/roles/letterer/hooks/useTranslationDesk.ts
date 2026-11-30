import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useTranslation } from '@/lib/i18n';
import { useToast } from '@/shared/context/ToastContext';
import {
  chapterEditionService,
  EditionApiError,
  type PageTranslationStatusDto,
  type TranslationElementDto,
  type TranslationSourceElementDto,
  type TranslationWorkspaceDto,
  type TranslationWorkspacePageDto,
  type UpsertTranslationElementRequest,
} from '@/services/chapter-edition.service';
import type { TextStyleDto } from '@/services/element.service';
import { translateText } from '@/services/translation.service';
import {
  buildCells,
  cellKeyOf,
  cellStyle,
  textStyleOf,
  toEditionStyle,
  type TranslationCell,
} from '@/roles/letterer/lib/translationCells';

const TEXT_SAVE_DELAY_MS = 900;
const UNDO_LIMIT = 20;
const UNDO_MERGE_MS = 1500;
const NEW_BALLOON = { elementType: 'SPEECH_BALLOON', width: 320, height: 160 };

export type Box = Pick<TranslationElementDto, 'x' | 'y' | 'width' | 'height'>;

/** Thay đổi một ô: chữ, khung bóng, cỡ chữ, lý do chấp nhận tràn chữ. */
export interface CellPatch {
  text?: string;
  box?: Box;
  fontSize?: number;
  overflowAckReason?: string;
}

interface UndoEntry {
  key: string;
  kind: 'box' | 'fontSize' | 'text';
  before: CellPatch;
  after: CellPatch;
  at: number;
}

export type SaveState =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'saved' }
  | { kind: 'error'; message: string; retry: () => void };

export const translationDeskKeys = {
  workspace: (chapterId: string, lang: string) =>
    ['translation-workspace', chapterId, lang] as const,
  pages: (chapterId: string, lang: string) => ['edition-pages', chapterId, lang] as const,
};

const httpStatus = (err: unknown) =>
  err instanceof EditionApiError
    ? err.status
    : isAxiosError(err)
      ? err.response?.status
      : undefined;

const errorMessage = (err: unknown) => {
  if (isAxiosError(err)) {
    const data = err.response?.data as { error?: string; message?: string } | undefined;
    return data?.error ?? data?.message ?? err.message;
  }
  return err instanceof Error ? err.message : String(err);
};

const findByKey = (page: TranslationWorkspacePageDto | undefined, key: string) =>
  page?.elements.find((e) => cellKeyOf(e) === key) ?? null;

export interface UseTranslationDeskOptions {
  chapterId: string | null;
  lang: string;
  pageNumber: number | null;
  enabled: boolean;
  /** Chỉ người được giao ấn bản mới ghi/nộp; BE vẫn là nơi quyết định (403). */
  canWrite: boolean;
}

/** L12 · Bàn dịch: lớp bản dịch theo trang, tự lưu (trễ khi gõ, ngay khi rời ô), 409 tải lại giữ nháp, undo theo trang. */
export function useTranslationDesk({
  chapterId,
  lang,
  pageNumber,
  enabled,
  canWrite,
}: UseTranslationDeskOptions) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const wsKey = translationDeskKeys.workspace(chapterId ?? '', lang);
  const pagesKey = translationDeskKeys.pages(chapterId ?? '', lang);

  const workspaceQuery = useQuery({
    queryKey: wsKey,
    queryFn: () => chapterEditionService.getTranslationWorkspace(chapterId ?? '', lang),
    enabled: enabled && Boolean(chapterId && lang),
  });
  const pageStatusQuery = useQuery({
    queryKey: pagesKey,
    queryFn: () => chapterEditionService.getEditionPages(chapterId ?? '', lang),
    enabled: enabled && Boolean(chapterId && lang),
    retry: (count, err) =>
      !(err instanceof EditionApiError && (err.status === 404 || err.status === 409)) && count < 2,
  });

  const ws = workspaceQuery.data ?? null;
  const pages = useMemo(
    () => [...(ws?.pages ?? [])].sort((a, b) => a.pageNumber - b.pageNumber),
    [ws],
  );
  const page = pages.find((p) => p.pageNumber === pageNumber) ?? pages[0] ?? null;
  const pageId = page?.pageId ?? null;
  const cells = useMemo(() => (page ? buildCells(page) : []), [page]);
  const statusByPageId = useMemo(
    () => new Map((pageStatusQuery.data ?? []).map((s) => [s.pageId, s])),
    [pageStatusQuery.data],
  );

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const [suggestions, setSuggestions] = useState<Record<string, string>>({});
  const [suggesting, setSuggesting] = useState<Record<string, boolean>>({});
  const [saveState, setSaveState] = useState<SaveState>({ kind: 'idle' });
  const [forbidden, setForbidden] = useState<string | null>(null);
  const [consentedPageIds, setConsentedPageIds] = useState<Set<string>>(() => new Set());
  const [pendingConsent, setPendingConsent] = useState<{ pageId: string; run: () => void } | null>(
    null,
  );
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [redoStack, setRedoStack] = useState<UndoEntry[]>([]);
  const [artUrls, setArtUrls] = useState<Record<string, string | null>>({});
  const artRef = useRef(artUrls);
  artRef.current = artUrls;

  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const inFlight = useRef(0);

  useEffect(
    () => () => Object.values(artRef.current).forEach((u) => u && URL.revokeObjectURL(u)),
    [],
  );
  useEffect(() => {
    if (!chapterId || !pageId || pageId in artUrls) return;
    let cancelled = false;
    void chapterEditionService.getPageArtUrl(chapterId, pageId).then((url) => {
      if (cancelled) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      setArtUrls((prev) => ({ ...prev, [pageId]: url }));
    });
    return () => {
      cancelled = true;
    };
  }, [chapterId, pageId, artUrls]);

  useEffect(() => {
    setUndoStack([]);
    setRedoStack([]);
  }, [pageId]);

  const pageStatus = pageId ? (statusByPageId.get(pageId) ?? null) : null;
  const isSubmitted = pageStatus?.status === 'Submitted';
  const readOnly = !canWrite || !ws?.canEdit || Boolean(forbidden) || isSubmitted;

  const reload = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: wsKey }),
        queryClient.invalidateQueries({ queryKey: pagesKey }),
      ]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queryClient, chapterId, lang],
  );

  const replaceInCache = (targetPageId: string, key: string, saved: TranslationElementDto) =>
    queryClient.setQueryData<TranslationWorkspaceDto>(wsKey, (prev) =>
      prev
        ? {
            ...prev,
            pages: prev.pages.map((p) =>
              p.pageId !== targetPageId
                ? p
                : {
                    ...p,
                    elements: p.elements.some((e) => cellKeyOf(e) === key)
                      ? p.elements.map((e) => (cellKeyOf(e) === key ? saved : e))
                      : [...p.elements, saved],
                  },
            ),
          }
        : prev,
    );

  /** Ghi một lần (BE Upsert, gửi đủ trạng thái); chạy nối tiếp để lần ghi sau đọc version mới nhất từ cache. */
  const enqueue = (
    targetPageId: string,
    key: string | null,
    build: () => { elementId: string | null; req: UpsertTranslationElementRequest } | null,
  ): Promise<TranslationElementDto | null> => {
    const run = async (): Promise<TranslationElementDto | null> => {
      const job = build();
      if (!job) return null;
      inFlight.current += 1;
      setSaveState({ kind: 'saving' });
      try {
        const saved = await chapterEditionService.saveTranslationElement(
          targetPageId,
          lang,
          job.elementId,
          job.req,
        );
        replaceInCache(targetPageId, key ?? cellKeyOf(saved), saved);
        setSaveState({ kind: 'saved' });
        return saved;
      } catch (err) {
        const status = httpStatus(err);
        const message = errorMessage(err);
        if (status === 409) {
          toast.warning(t('production.lettererTranslate.conflictReloaded'), message);
          await reload();
          setSaveState({ kind: 'idle' });
        } else if (status === 403) {
          setForbidden(message);
          setSaveState({ kind: 'idle' });
        } else {
          setSaveState({
            kind: 'error',
            message,
            retry: () => void enqueue(targetPageId, key, build),
          });
        }
        return null;
      } finally {
        inFlight.current -= 1;
        if (inFlight.current === 0) void queryClient.invalidateQueries({ queryKey: wsKey });
      }
    };
    const next = queue.current.then(run, run);
    queue.current = next;
    return next;
  };

  const requestFor = (
    current: TranslationElementDto,
    patch: CellPatch,
  ): UpsertTranslationElementRequest => {
    const style: TextStyleDto | null =
      patch.fontSize != null
        ? { ...cellStyle(current), fontSize: patch.fontSize, preset: null }
        : textStyleOf(current.style);
    const box = patch.box ?? current;
    return {
      elementType: current.elementType,
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      rotation: current.rotation,
      zIndex: current.zIndex,
      text: patch.text ?? current.text ?? null,
      style: toEditionStyle(style),
      overflowAckReason: patch.overflowAckReason ?? null,
      expectedVersion:
        current.version === 0 && current.elementId === current.sourceElementId
          ? null
          : current.version,
    };
  };

  const currentElement = (targetPageId: string, key: string) =>
    findByKey(
      queryClient
        .getQueryData<TranslationWorkspaceDto>(wsKey)
        ?.pages.find((p) => p.pageId === targetPageId),
      key,
    );

  const saveCell = async (targetPageId: string, key: string, patch: CellPatch) => {
    const draft = draftsRef.current[key];
    const withText =
      patch.text === undefined && draft !== undefined ? { ...patch, text: draft } : patch;
    const saved = await enqueue(targetPageId, key, () => {
      const current = currentElement(targetPageId, key);
      return current ? { elementId: current.elementId, req: requestFor(current, withText) } : null;
    });
    if (saved && withText.text !== undefined) {
      setDrafts((d) => {
        if (d[key] !== withText.text) return d;
        const { [key]: _saved, ...rest } = d;
        return rest;
      });
    }
    return saved;
  };

  const cancelTimer = (key: string) => {
    const timer = timers.current.get(key);
    if (timer) clearTimeout(timer);
    timers.current.delete(key);
  };

  const scheduleTextSave = (targetPageId: string, key: string) => {
    cancelTimer(key);
    timers.current.set(
      key,
      setTimeout(() => {
        timers.current.delete(key);
        void flushCell(targetPageId, key);
      }, TEXT_SAVE_DELAY_MS),
    );
  };

  /** Lưu ngay nháp chữ của ô (rời ô, Enter, đổi trang). */
  const flushCell = (targetPageId: string, key: string) => {
    cancelTimer(key);
    const draft = draftsRef.current[key];
    const current = currentElement(targetPageId, key);
    if (draft === undefined || !current || draft === (current.text ?? '')) return Promise.resolve();
    return saveCell(targetPageId, key, { text: draft });
  };

  const flushAll = async () => {
    if (!pageId) return;
    const keys = [...timers.current.keys()];
    await Promise.all(keys.map((key) => flushCell(pageId, key)));
    await queue.current;
  };

  /** QĐ 12: sửa trang đã duyệt đưa trang về chờ duyệt — hỏi một lần cho mỗi trang trong phiên. */
  const guardEdit = (run: () => void) => {
    if (!pageId || readOnly) return;
    if (pageStatus?.status === 'Approved' && !consentedPageIds.has(pageId)) {
      setPendingConsent({ pageId, run });
      return;
    }
    run();
  };
  const confirmConsent = () => {
    if (!pendingConsent) return;
    setConsentedPageIds((prev) => new Set(prev).add(pendingConsent.pageId));
    pendingConsent.run();
    setPendingConsent(null);
  };

  const pushUndo = (entry: UndoEntry) => {
    setRedoStack([]);
    setUndoStack((stack) => {
      const last = stack[stack.length - 1];
      if (
        last &&
        entry.kind === 'fontSize' &&
        last.kind === 'fontSize' &&
        last.key === entry.key &&
        entry.at - last.at < UNDO_MERGE_MS
      ) {
        return [...stack.slice(0, -1), { ...entry, before: last.before }];
      }
      return [...stack, entry].slice(-UNDO_LIMIT);
    });
  };

  const applyPatch = (key: string, patch: CellPatch) => {
    if (!pageId) return;
    if (patch.text !== undefined) {
      setDrafts((d) => ({ ...d, [key]: patch.text ?? '' }));
      draftsRef.current = { ...draftsRef.current, [key]: patch.text ?? '' };
      void flushCell(pageId, key);
      return;
    }
    void saveCell(pageId, key, patch);
  };

  const snapshot = (cell: TranslationCell, kind: UndoEntry['kind']): CellPatch => {
    const el = cell.element;
    if (kind === 'box') return { box: { x: el.x, y: el.y, width: el.width, height: el.height } };
    if (kind === 'fontSize') return { fontSize: cellStyle(el).fontSize };
    return { text: draftsRef.current[cell.key] ?? el.text ?? '' };
  };

  /** Thao tác bóng có undo: dời/đổi cỡ, cỡ chữ, dùng gợi ý. */
  const editCell = (cell: TranslationCell, kind: UndoEntry['kind'], after: CellPatch) =>
    guardEdit(() => {
      pushUndo({ key: cell.key, kind, before: snapshot(cell, kind), after, at: Date.now() });
      applyPatch(cell.key, after);
    });

  const undo = () =>
    guardEdit(() => {
      const entry = undoStack[undoStack.length - 1];
      if (!entry) return;
      setUndoStack((s) => s.slice(0, -1));
      setRedoStack((s) => [...s, entry]);
      applyPatch(entry.key, entry.before);
    });
  const redo = () =>
    guardEdit(() => {
      const entry = redoStack[redoStack.length - 1];
      if (!entry) return;
      setRedoStack((s) => s.slice(0, -1));
      setUndoStack((s) => [...s, entry]);
      applyPatch(entry.key, entry.after);
    });

  const typeText = (cell: TranslationCell, text: string) =>
    guardEdit(() => {
      setDrafts((d) => ({ ...d, [cell.key]: text }));
      draftsRef.current = { ...draftsRef.current, [cell.key]: text };
      if (pageId) scheduleTextSave(pageId, cell.key);
    });

  /** Esc trong ô: bỏ nháp, trả về chữ đã lưu gần nhất. */
  const revertText = (cell: TranslationCell) => {
    cancelTimer(cell.key);
    setDrafts((d) => {
      const { [cell.key]: _dropped, ...rest } = d;
      return rest;
    });
  };

  const acknowledgeOverflow = (cell: TranslationCell, reason: string) =>
    guardEdit(() => {
      if (pageId) void saveCell(pageId, cell.key, { overflowAckReason: reason });
    });

  const requestSuggestion = async (cell: TranslationCell) => {
    const sourceText = cell.element.sourceText?.trim();
    if (!ws || !sourceText) return;
    setSuggesting((s) => ({ ...s, [cell.key]: true }));
    try {
      const res = await translateText(sourceText, ws.originalLanguage, lang);
      if (res.isFallback) toast.warning(t('production.lettererTranslate.mtUnavailable'));
      else setSuggestions((s) => ({ ...s, [cell.key]: res.text }));
    } catch (err) {
      toast.danger(t('production.lettererTranslate.mtUnavailable'), errorMessage(err));
    } finally {
      setSuggesting((s) => ({ ...s, [cell.key]: false }));
    }
  };
  const dropSuggestion = (key: string) =>
    setSuggestions((s) => {
      const { [key]: _dropped, ...rest } = s;
      return rest;
    });
  const acceptSuggestion = (cell: TranslationCell) => {
    const text = suggestions[cell.key];
    if (text === undefined) return;
    editCell(cell, 'text', { text });
    dropSuggestion(cell.key);
  };

  const addBalloon = (source?: TranslationSourceElementDto) =>
    guardEdit(() => {
      if (!page) return;
      const base = source
        ? source
        : {
            elementType: NEW_BALLOON.elementType,
            x: Math.round((page.widthPx - NEW_BALLOON.width) / 2),
            y: Math.round((page.heightPx - NEW_BALLOON.height) / 2),
            width: NEW_BALLOON.width,
            height: NEW_BALLOON.height,
            rotation: 0,
            zIndex: page.elements.length + 1,
            style: null,
          };
      void enqueue(page.pageId, null, () => ({
        elementId: null,
        req: {
          elementType: base.elementType,
          x: base.x,
          y: base.y,
          width: base.width,
          height: base.height,
          rotation: base.rotation,
          zIndex: base.zIndex,
          text: null,
          style: base.style ?? null,
          overflowAckReason: null,
          expectedVersion: null,
        },
      }));
    });

  /** C6: chỉ gỡ được bóng tự thêm ở bản dịch (không có bóng gốc). */
  const removeBalloon = (cell: TranslationCell) =>
    guardEdit(() => {
      if (!page || cell.element.sourceElementId) return;
      const targetPageId = page.pageId;
      const run = async () => {
        inFlight.current += 1;
        setSaveState({ kind: 'saving' });
        try {
          await chapterEditionService.removeTranslationElement(
            targetPageId,
            lang,
            cell.element.elementId,
            cell.element.version,
          );
          setSaveState({ kind: 'saved' });
        } catch (err) {
          if (httpStatus(err) === 409) {
            toast.warning(t('production.lettererTranslate.conflictReloaded'), errorMessage(err));
            setSaveState({ kind: 'idle' });
          } else {
            setSaveState({ kind: 'error', message: errorMessage(err), retry: () => void run() });
          }
        } finally {
          inFlight.current -= 1;
          await reload();
        }
      };
      queue.current = queue.current.then(run, run);
    });

  const pageStatuses: PageTranslationStatusDto[] | null = pageStatusQuery.data ?? null;

  return {
    ws,
    pages,
    page,
    cells,
    drafts,
    readOnly,
    forbidden,
    isSubmitted,
    pageStatus,
    pageStatuses,
    statusByPageId,
    /** 404/409 = BE chưa có trạng thái theo trang / ấn bản chưa mở: không phải lỗi cần thử lại. */
    pageStatusError:
      pageStatusQuery.error && ![404, 409].includes(httpStatus(pageStatusQuery.error) ?? 0)
        ? pageStatusQuery.error
        : null,
    retryPageStatus: () => void pageStatusQuery.refetch(),
    isLoading: workspaceQuery.isLoading,
    error: workspaceQuery.error,
    errorStatus: httpStatus(workspaceQuery.error),
    retry: () => void workspaceQuery.refetch(),
    reload,
    artUrl: pageId ? artUrls[pageId] : undefined,
    saveState,
    typeText,
    revertText,
    flushCell: (key: string) => (pageId ? flushCell(pageId, key) : Promise.resolve()),
    flushAll,
    editCell,
    acknowledgeOverflow,
    undo,
    redo,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    suggestions,
    suggesting,
    requestSuggestion,
    acceptSuggestion,
    dropSuggestion,
    addBalloon,
    removeBalloon,
    pendingConsent: Boolean(pendingConsent),
    confirmConsent,
    cancelConsent: () => setPendingConsent(null),
  };
}

export type TranslationDesk = ReturnType<typeof useTranslationDesk>;
