import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useTranslation } from '@/lib/i18n';
import { useToast } from '@/shared/context/ToastContext';
import {
  chapterEditionService,
  EditionApiError,
  type TranslationDisposition,
  type PageTranslationStatusDto,
  type TranslationElementDto,
  type TranslationWorkspaceDto,
  type UpsertTranslationElementRequest,
} from '@/services/chapter-edition.service';
import type { TextStyleDto } from '@/services/element.service';
import {
  tailFromStyle,
  withAppearance,
  type TailPoint,
} from '@/shared/lib/lettering/balloonRender';
import {
  buildCells,
  cellKeyOf,
  cellStyle,
  findCellElement,
  sfxShapeOf,
  textStyleOf,
  toEditionStyle,
  type SfxShape,
  type TranslationCell,
} from '@/roles/letterer/lib/translationCells';
import type { TranslationWorkspacePageDto } from '@/services/chapter-edition.service';
import {
  loadSuggestions,
  readSuggestions,
  saveSuggestions,
  type CachedSuggestion,
} from '@/roles/letterer/lib/suggestionCache';

const TEXT_SAVE_DELAY_MS = 900;
const PAGE_STATUS_REFRESH_MS = 1200;
const WORKSPACE_REFRESH_MS = 600;
const UNDO_LIMIT = 20;
const UNDO_MERGE_MS = 1500;
const NEW_BALLOON = { elementType: 'SPEECH_BALLOON', width: 320, height: 160 };

export type Box = Pick<TranslationElementDto, 'x' | 'y' | 'width' | 'height'>;

/** Thay đổi một ô: chữ, khung bóng, góc xoay, đuôi bóng, cỡ chữ. */
export interface CellPatch {
  text?: string;
  box?: Box;
  rotation?: number;
  /** Đầu đuôi bóng (toạ độ nội bộ của bóng); null = về đuôi mặc định. */
  tail?: TailPoint | null;
  fontSize?: number;
  /** Font của bóng dịch (ô SFX chọn font SFX theo hệ chữ ngôn ngữ đích). */
  fontFamily?: string;
  /** Chú thích SFX giữ gốc; '' = xoá. */
  gloss?: string;
  /** Vị trí chú thích (px trang); null = về chỗ mặc định dưới SFX. */
  glossPos?: { x: number; y: number } | null;
  /** Dáng chữ SFX chép từ bản gốc (plan 14 §3.3 mục 3), gộp vào kiểu hiện có. */
  shape?: SfxShape;
  /** Thứ tự lớp của bóng dịch (nút Lên trên/Xuống dưới). */
  zIndex?: number;
  disposition?: TranslationDisposition;
  dispositionReason?: string;
}

interface UndoEntry {
  key: string;
  kind: 'box' | 'rotation' | 'tail' | 'fontSize' | 'sfx' | 'zIndex' | 'gloss' | 'shape' | 'text';
  before: CellPatch;
  after: CellPatch;
  at: number;
}

/** Ô bị 409: nháp của tôi chờ người dùng chọn, không tự gửi lại (rule 9). */
export interface CellConflict {
  pageId: string;
  mine: CellPatch;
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

export interface UseTranslationDeskOptions {
  chapterId: string | null;
  lang: string;
  pageNumber: number | null;
  enabled: boolean;
  /** Chỉ người được giao ấn bản mới ghi/nộp; BE vẫn là nơi quyết định (403). */
  canWrite: boolean;
  /** LTD-20: thông báo xung đột có nút nhảy tới ô. */
  onShowCell?: (key: string) => void;
}

/** L12 · Bàn dịch: lớp bản dịch theo trang, tự lưu (trễ khi gõ, ngay khi rời ô), 409 tải lại giữ nháp, undo theo trang. */
export function useTranslationDesk({
  chapterId,
  lang,
  pageNumber,
  enabled,
  canWrite,
  onShowCell,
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
    refetchOnWindowFocus: true,
    refetchInterval: (query) =>
      query.state.data?.pages.some((page) => page.editLockReason) ? 15_000 : false,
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
  const pageIdRef = useRef(pageId);
  pageIdRef.current = pageId;
  const cells = useMemo(() => (page ? buildCells(page) : []), [page]);
  const statusByPageId = useMemo(
    () => new Map((pageStatusQuery.data ?? []).map((s) => [s.pageId, s])),
    [pageStatusQuery.data],
  );

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const [suggestions, setSuggestions] = useState<Record<string, string>>({});
  const suggestionTokens = useRef<Record<string, string>>({});
  const acceptedTokens = useRef<Record<string, string>>({});
  const suggestionScope = `${chapterId}/${lang}/${pageId}`;
  const suggestionScopeRef = useRef(suggestionScope);
  suggestionScopeRef.current = suggestionScope;
  const [suggesting, setSuggesting] = useState<Record<string, boolean>>({});
  /** Lúc nhận và chữ gốc của từng gợi ý, để giữ gợi ý qua lần tải lại (LTD-18). */
  const suggestionMeta = useRef<Record<string, { at: number; sourceText: string }>>({});
  const loadedSuggestionScope = useRef<string | null>(null);
  const sourceTextOfRef = useRef<(key: string) => string | undefined>(() => undefined);
  sourceTextOfRef.current = (key) => {
    const sourceId = cells.find((c) => c.key === key)?.element.sourceElementId;
    return page?.sourceElements.find((s) => s.elementId === sourceId)?.text?.trim() || undefined;
  };
  useEffect(() => {
    if (loadedSuggestionScope.current !== suggestionScope) return;
    const entries: Record<string, CachedSuggestion> = {};
    for (const [key, text] of Object.entries(suggestions)) {
      const token = suggestionTokens.current[key];
      const meta = suggestionMeta.current[key];
      if (token && meta) entries[key] = { text, token, ...meta };
    }
    saveSuggestions(suggestionScope, entries);
  }, [suggestions, suggestionScope]);
  useEffect(() => {
    loadedSuggestionScope.current = null;
    suggestionTokens.current = {};
    suggestionMeta.current = {};
    setSuggesting({});
    if (!chapterId || !pageId) {
      setSuggestions({});
      return;
    }
    const cached = loadSuggestions(suggestionScope, (key) => sourceTextOfRef.current(key));
    for (const [key, entry] of Object.entries(cached)) {
      suggestionTokens.current[key] = entry.token;
      suggestionMeta.current[key] = { at: entry.at, sourceText: entry.sourceText };
    }
    setSuggestions(
      Object.fromEntries(Object.entries(cached).map(([key, entry]) => [key, entry.text])),
    );
    loadedSuggestionScope.current = suggestionScope;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ nạp lại khi đổi chương/ngôn ngữ/trang
  }, [suggestionScope]);
  // LTD-21: chữ của ô đã đúng bằng gợi ý (dùng ở đường khác, tab khác, hoặc gõ tay trùng) thì gợi ý coi như đã dùng
  useEffect(() => {
    const used = cells.filter((c) => {
      const suggestion = suggestions[c.key];
      const text = drafts[c.key] ?? c.element.text ?? '';
      return (
        suggestion !== undefined && suggestion.trim() !== '' && suggestion.trim() === text.trim()
      );
    });
    if (used.length === 0) return;
    for (const c of used) {
      delete suggestionTokens.current[c.key];
      delete suggestionMeta.current[c.key];
    }
    setSuggestions((s) => {
      const rest = { ...s };
      for (const c of used) delete rest[c.key];
      return rest;
    });
  }, [cells, drafts, suggestions]);
  const [saveState, setSaveState] = useState<SaveState>({ kind: 'idle' });
  const [forbidden, setForbidden] = useState<string | null>(null);
  useEffect(() => setForbidden(null), [pageId]);
  const [consentedPageIds, setConsentedPageIds] = useState<Set<string>>(() => new Set());
  const [pendingConsent, setPendingConsent] = useState<{ pageId: string; run: () => void } | null>(
    null,
  );
  const [conflicts, setConflicts] = useState<Record<string, CellConflict>>({});
  const conflictsRef = useRef(conflicts);
  conflictsRef.current = conflicts;
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [redoStack, setRedoStack] = useState<UndoEntry[]>([]);
  const [art, setArt] = useState<{ key: string; url: string | null }>();

  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const inFlight = useRef(0);
  const pageStatusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const workspaceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Đã ghi từ lần tải workspace gần nhất: cảnh báo tràn chữ của BE chỉ làm mới khi rời trang. */
  const wroteSinceLoad = useRef(false);

  const artKey = chapterId && pageId ? `${chapterId}/${pageId}` : null;
  useEffect(() => {
    if (!enabled || !chapterId || !pageId || !artKey) return;
    let cancelled = false;
    let loadedUrl: string | null = null;
    let request = 0;
    const load = async () => {
      const id = ++request;
      const url = await chapterEditionService.getPageArtUrl(chapterId, pageId).catch(() => null);
      if (cancelled || id !== request) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      if (loadedUrl) URL.revokeObjectURL(loadedUrl);
      loadedUrl = url;
      setArt({ key: artKey, url });
    };
    void load();
    window.addEventListener('focus', load);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', load);
      if (loadedUrl) URL.revokeObjectURL(loadedUrl);
    };
  }, [enabled, chapterId, pageId, artKey]);

  useEffect(() => {
    setUndoStack([]);
    setRedoStack([]);
    if (!wroteSinceLoad.current) return;
    if (workspaceTimer.current) clearTimeout(workspaceTimer.current);
    workspaceTimer.current = setTimeout(() => {
      workspaceTimer.current = null;
      if (inFlight.current > 0) return;
      wroteSinceLoad.current = false;
      void queryClient.invalidateQueries({ queryKey: wsKey });
    }, WORKSPACE_REFRESH_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId]);

  const pageStatus = pageId ? (statusByPageId.get(pageId) ?? null) : null;
  const isSubmitted = pageStatus?.status === 'Submitted';
  const readOnly = !canWrite || !page?.canEdit || Boolean(forbidden) || isSubmitted;

  const reload = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: wsKey }),
        queryClient.invalidateQueries({ queryKey: pagesKey }),
      ]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queryClient, chapterId, lang],
  );

  const refreshPageStatusSoon = () => {
    if (pageStatusTimer.current) clearTimeout(pageStatusTimer.current);
    pageStatusTimer.current = setTimeout(() => {
      pageStatusTimer.current = null;
      void queryClient.invalidateQueries({ queryKey: pagesKey });
    }, PAGE_STATUS_REFRESH_MS);
  };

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

  /**
   * Ghi một lần (BE Upsert, gửi đủ trạng thái); chạy nối tiếp để lần ghi sau đọc version mới nhất từ cache.
   * Không tải lại workspace sau khi ghi: lần tải về muộn sẽ đè version mới bằng version cũ và gây 409 giả.
   * Cùng lý do, huỷ lần tải đang chạy trước khi ghi và trước khi đặt kết quả vào cache.
   */
  const enqueue = (
    targetPageId: string,
    key: string | null,
    build: () => { elementId: string | null; req: UpsertTranslationElementRequest } | null,
    patch?: CellPatch,
  ): Promise<TranslationElementDto | null> => {
    const run = async (): Promise<TranslationElementDto | null> => {
      if (key && conflictsRef.current[key]) {
        if (patch) markConflict(targetPageId, key, patch);
        return null;
      }
      const job = build();
      if (!job) return null;
      inFlight.current += 1;
      setSaveState({ kind: 'saving' });
      try {
        await queryClient.cancelQueries({ queryKey: wsKey });
        const saved = await chapterEditionService.saveTranslationElement(
          targetPageId,
          lang,
          job.elementId,
          job.req,
        );
        await queryClient.cancelQueries({ queryKey: wsKey });
        replaceInCache(targetPageId, key ?? cellKeyOf(saved), saved);
        const tokenKey = `${chapterId}/${lang}/${targetPageId}/${key}`;
        const usedToken = job.req.acceptanceToken;
        if (key && usedToken && acceptedTokens.current[tokenKey] === usedToken)
          delete acceptedTokens.current[tokenKey];
        wroteSinceLoad.current = true;
        refreshPageStatusSoon();
        setSaveState({ kind: 'saved' });
        return saved;
      } catch (err) {
        const status = httpStatus(err);
        const message = errorMessage(err);
        if (status === 409) {
          if (key && job.req.acceptanceToken)
            delete acceptedTokens.current[`${chapterId}/${lang}/${targetPageId}/${key}`];
          const order = key ? cells.find((c) => c.key === key)?.order : undefined;
          toast.warning(
            order
              ? t('production.lettererTranslate.conflictReloadedCell', { n: order })
              : t('production.lettererTranslate.conflictReloaded'),
            message,
            key && order && onShowCell
              ? {
                  action: {
                    label: t('production.lettererTranslate.showCell'),
                    onClick: () => onShowCell(key),
                  },
                }
              : undefined,
          );
          if (key && patch) markConflict(targetPageId, key, patch);
          setUndoStack([]);
          setRedoStack([]);
          await reload();
          wroteSinceLoad.current = false;
          setSaveState({ kind: 'idle' });
        } else if (status === 403) {
          setForbidden(message);
          setSaveState({ kind: 'idle' });
        } else {
          setSaveState({
            kind: 'error',
            message,
            retry: () => void enqueue(targetPageId, key, build, patch),
          });
        }
        return null;
      } finally {
        inFlight.current -= 1;
      }
    };
    const next = queue.current.then(run, run);
    queue.current = next;
    return next;
  };

  const markConflict = (targetPageId: string, key: string, patch: CellPatch) => {
    conflictsRef.current = {
      ...conflictsRef.current,
      [key]: { pageId: targetPageId, mine: { ...conflictsRef.current[key]?.mine, ...patch } },
    };
    setConflicts(conflictsRef.current);
  };

  const clearConflict = (key: string) => {
    const { [key]: _resolved, ...rest } = conflictsRef.current;
    conflictsRef.current = rest;
    setConflicts(rest);
  };

  const requestFor = (
    current: TranslationElementDto,
    patch: CellPatch,
  ): UpsertTranslationElementRequest => {
    const sized: TextStyleDto | null =
      patch.fontSize != null || patch.fontFamily != null
        ? {
            ...cellStyle(current),
            ...(patch.fontSize != null ? { fontSize: patch.fontSize } : {}),
            ...(patch.fontFamily != null ? { fontFamily: patch.fontFamily } : {}),
            preset: null,
          }
        : textStyleOf(current.style);
    const shaped = patch.shape ? { ...(sized ?? cellStyle(current)), ...patch.shape } : sized;
    const style =
      patch.tail !== undefined
        ? withAppearance(shaped, cellStyle(current), { tail: patch.tail })
        : shaped;
    const box = patch.box ?? current;
    return {
      elementType: current.elementType,
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      rotation: patch.rotation ?? current.rotation,
      zIndex: patch.zIndex ?? current.zIndex,
      text: patch.text ?? current.text ?? null,
      style: toEditionStyle(style),
      overflowAckReason: null,
      disposition: patch.disposition,
      dispositionReason: patch.dispositionReason,
      ...(patch.gloss !== undefined || patch.glossPos !== undefined
        ? {
            gloss: patch.gloss ?? current.gloss ?? '',
            glossX:
              patch.glossPos !== undefined ? (patch.glossPos?.x ?? null) : (current.glossX ?? null),
            glossY:
              patch.glossPos !== undefined ? (patch.glossPos?.y ?? null) : (current.glossY ?? null),
          }
        : {}),
      expectedVersion:
        current.version === 0 && current.elementId === current.sourceElementId
          ? null
          : current.version,
    };
  };

  const currentElement = (targetPageId: string, key: string) =>
    findCellElement(
      queryClient
        .getQueryData<TranslationWorkspaceDto>(wsKey)
        ?.pages.find((p) => p.pageId === targetPageId),
      key,
    );

  const saveCell = async (targetPageId: string, key: string, patch: CellPatch) => {
    const tokenKey = `${chapterId}/${lang}/${targetPageId}/${key}`;
    const draft = draftsRef.current[key];
    const withText =
      patch.text === undefined && draft !== undefined ? { ...patch, text: draft } : patch;
    const saved = await enqueue(
      targetPageId,
      key,
      () => {
        const current = currentElement(targetPageId, key);
        // Đọc vé lúc gửi (hàng đợi chạy tuần tự): vé chỉ đi kèm một lần lưu, lần lưu sau
        // (vd "Dùng tất cả" rồi thu cỡ chữ) không gửi lại vé đã dùng với version mới.
        const acceptanceToken = acceptedTokens.current[tokenKey];
        return current
          ? {
              elementId: current.elementId,
              req: { ...requestFor(current, withText), acceptanceToken },
            }
          : null;
      },
      withText,
    );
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
    if (conflictsRef.current[key]) return;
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
    if (conflictsRef.current[key]) return Promise.resolve();
    const draft = draftsRef.current[key];
    const current = currentElement(targetPageId, key);
    const hasToken = acceptedTokens.current[`${chapterId}/${lang}/${targetPageId}/${key}`];
    if (draft === undefined || !current || (draft === (current.text ?? '') && !hasToken))
      return Promise.resolve();
    return saveCell(targetPageId, key, { text: draft });
  };

  const flushAll = async () => {
    if (!pageId) return;
    const keys = [...timers.current.keys()];
    await Promise.all(keys.map((key) => flushCell(pageId, key)));
    await queue.current;
  };

  useEffect(
    () => () => {
      if (pageIdRef.current) {
        for (const key of timers.current.keys()) {
          void flushCell(pageIdRef.current, key);
        }
      }
      timers.current.forEach(clearTimeout);
      timers.current.clear();
      if (pageStatusTimer.current) clearTimeout(pageStatusTimer.current);
      if (workspaceTimer.current) clearTimeout(workspaceTimer.current);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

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
    if (conflictsRef.current[key]) {
      if (patch.text !== undefined) {
        setDrafts((d) => ({ ...d, [key]: patch.text ?? '' }));
        draftsRef.current = { ...draftsRef.current, [key]: patch.text ?? '' };
      }
      markConflict(pageId, key, patch);
      return;
    }
    if (patch.text !== undefined) {
      setDrafts((d) => ({ ...d, [key]: patch.text ?? '' }));
      draftsRef.current = { ...draftsRef.current, [key]: patch.text ?? '' };
      if (patch.fontSize === undefined && patch.fontFamily === undefined) {
        void flushCell(pageId, key);
        return;
      }
      // Chữ kèm kiểu (dùng mục kho SFX): một lần lưu, không để hẹn giờ lưu chữ gửi thêm bản cũ
      cancelTimer(key);
    }
    void saveCell(pageId, key, patch);
  };

  const snapshot = (cell: TranslationCell, kind: UndoEntry['kind']): CellPatch => {
    const el = cell.element;
    if (kind === 'box') return { box: { x: el.x, y: el.y, width: el.width, height: el.height } };
    if (kind === 'rotation') return { rotation: el.rotation };
    if (kind === 'tail') return { tail: tailFromStyle(textStyleOf(el.style)) };
    if (kind === 'fontSize') return { fontSize: cellStyle(el).fontSize };
    if (kind === 'zIndex') return { zIndex: el.zIndex };
    if (kind === 'shape') return { shape: sfxShapeOf(el.style), rotation: el.rotation };
    if (kind === 'gloss')
      return {
        gloss: el.gloss ?? '',
        glossPos: el.glossX != null && el.glossY != null ? { x: el.glossX, y: el.glossY } : null,
      };
    if (kind === 'sfx') {
      const style = cellStyle(el);
      return {
        text: draftsRef.current[cell.key] ?? el.text ?? '',
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
      };
    }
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

  const dropDraft = (key: string) => {
    delete acceptedTokens.current[`${suggestionScope}/${key}`];
    cancelTimer(key);
    const { [key]: _dropped, ...rest } = draftsRef.current;
    draftsRef.current = rest;
    setDrafts(rest);
  };

  /** §2.6: chỉ khi người dùng bấm mới gửi lại bản của mình (với version vừa tải), hoặc bỏ nháp để lấy bản máy chủ. */
  const resolveConflict = (key: string, choice: 'mine' | 'server') => {
    const conflict = conflictsRef.current[key];
    if (!conflict) return;
    clearConflict(key);
    if (choice === 'server') {
      dropDraft(key);
      return;
    }
    const draft = draftsRef.current[key];
    void saveCell(
      conflict.pageId,
      key,
      draft !== undefined ? { ...conflict.mine, text: draft } : conflict.mine,
    );
  };

  /** Esc trong ô: bỏ nháp, trả về chữ đã lưu gần nhất. */
  const revertText = (cell: TranslationCell) => dropDraft(cell.key);

  const applySuggestedText = (cell: TranslationCell, text: string, token: string) =>
    guardEdit(() => {
      if (suggestionScopeRef.current !== suggestionScope) return;
      acceptedTokens.current[`${suggestionScope}/${cell.key}`] = token;
      pushUndo({
        key: cell.key,
        kind: 'text',
        before: snapshot(cell, 'text'),
        after: { text },
        at: Date.now(),
      });
      applyPatch(cell.key, { text });
      dropSuggestion(cell.key);
    });

  const requestSuggestion = async (
    cell: TranslationCell,
    options?: { applyDirectly?: boolean },
  ): Promise<{ cell: TranslationCell; text: string } | null> => {
    const sourceId = cell.element.sourceElementId;
    if (!chapterId || !page || !sourceId || readOnly || suggesting[cell.key]) return null;
    const sourceText = page.sourceElements
      .find((source) => source.elementId === sourceId)
      ?.text?.trim();
    if (!sourceText) return null;
    setSuggesting((s) => ({ ...s, [cell.key]: true }));
    try {
      const result = await chapterEditionService.suggestTranslation(
        chapterId,
        lang,
        page.pageId,
        sourceId,
      );
      if (suggestionScopeRef.current !== suggestionScope) return null;
      if (result.sourceText !== sourceText) {
        void workspaceQuery.refetch();
        toast.warning(t('production.lettererTranslate.sourceChanged'));
        return null;
      }
      if (options?.applyDirectly && result.text.trim()) {
        applySuggestedText(cell, result.text, result.acceptanceToken);
        return { cell, text: result.text };
      }
      suggestionTokens.current[cell.key] = result.acceptanceToken;
      // eslint-disable-next-line react-hooks/purity -- handler async, không chạy lúc render
      suggestionMeta.current[cell.key] = { at: Date.now(), sourceText };
      setSuggestions((s) => ({ ...s, [cell.key]: result.text }));
      return null;
    } catch (err) {
      toast.danger(t('production.lettererTranslate.mtUnavailable'), errorMessage(err));
      return null;
    } finally {
      if (suggestionScopeRef.current === suggestionScope)
        setSuggesting((s) => ({ ...s, [cell.key]: false }));
    }
  };
  /** Chữ gốc của một ô trên trang bất kỳ, để đối chiếu gợi ý đã lưu. */
  const sourceTextLookup = (p: TranslationWorkspacePageDto) => {
    const pageCells = buildCells(p);
    return (key: string) => {
      const sourceId = pageCells.find((c) => c.key === key)?.element.sourceElementId;
      return sourceId
        ? p.sourceElements.find((s) => s.elementId === sourceId)?.text?.trim()
        : undefined;
    };
  };
  /** Khoá các ô của trang đang có gợi ý chờ duyệt (trang chưa mở thì đọc từ cache). */
  const pendingSuggestionKeys = (p: TranslationWorkspacePageDto): Set<string> => {
    const texts: [string, string][] =
      p.pageId === page?.pageId
        ? Object.entries(suggestions)
        : Object.entries(
            readSuggestions(`${chapterId}/${lang}/${p.pageId}`, sourceTextLookup(p)),
          ).map(([key, entry]) => [key, entry.text]);
    return new Set(texts.filter(([, text]) => text.trim()).map(([key]) => key));
  };
  const requestBatchSuggestions = async (
    selected: TranslationCell[],
    options?: {
      applyDirectly?: boolean;
      page?: TranslationWorkspacePageDto;
      throwOnError?: boolean;
    },
  ): Promise<{ cell: TranslationCell; text: string }[]> => {
    const targetPage = options?.page ?? page;
    if (!chapterId || !targetPage) return [];
    const targetScope = `${chapterId}/${lang}/${targetPage.pageId}`;
    const isCurrentPage = targetPage.pageId === page?.pageId;
    const targetSubmitted = statusByPageId.get(targetPage.pageId)?.status === 'Submitted';
    const targetReadOnly =
      !canWrite || !targetPage.canEdit || Boolean(forbidden) || targetSubmitted;
    if (targetReadOnly) return [];
    const cellsById = new Map<string, TranslationCell>();
    for (const cell of selected) {
      const sourceId = cell.element.sourceElementId;
      if (
        sourceId &&
        (!isCurrentPage || !suggesting[cell.key]) &&
        targetPage.sourceElements.some((s) => s.elementId === sourceId && s.text?.trim())
      )
        cellsById.set(sourceId, cell);
    }
    if (cellsById.size === 0) return [];
    const keys = [...cellsById.values()].map((c) => c.key);
    if (isCurrentPage) {
      setSuggesting((s) => ({ ...s, ...Object.fromEntries(keys.map((key) => [key, true])) }));
    }
    try {
      const batch = await chapterEditionService.requestTranslationBatch(
        chapterId,
        lang,
        targetPage.pageId,
        [...cellsById.keys()],
      );
      const next: Record<string, string> = {};
      for (const item of batch.elements) {
        const cell = cellsById.get(item.elementId);
        if (
          !cell ||
          targetPage.sourceElements.find((s) => s.elementId === item.elementId)?.text?.trim() !==
            item.sourceText
        ) {
          void workspaceQuery.refetch();
          toast.warning(t('production.lettererTranslate.sourceChanged'));
          return [];
        }
        next[cell.key] = item.text;
      }
      if (options?.applyDirectly && suggestionScopeRef.current === targetScope) {
        const applied: { cell: TranslationCell; text: string }[] = [];
        for (const item of batch.elements) {
          const cell = cellsById.get(item.elementId)!;
          if (item.text.trim()) {
            applySuggestedText(cell, item.text, item.acceptanceToken);
            applied.push({ cell, text: item.text });
          }
        }
        return applied;
      }
      // eslint-disable-next-line react-hooks/purity -- handler async, không chạy lúc render
      const now = Date.now();
      if (suggestionScopeRef.current === targetScope) {
        for (const item of batch.elements) {
          const key = cellsById.get(item.elementId)!.key;
          suggestionTokens.current[key] = item.acceptanceToken;
          suggestionMeta.current[key] = { at: now, sourceText: item.sourceText };
        }
        setSuggestions((s) => ({ ...s, ...next }));
      } else {
        // Trang khác đang mở hoặc đã chuyển trang giữa chừng: lưu vào cache gợi ý theo trang để khi mở trang đó vẫn duyệt/nhận được.
        const existing = loadSuggestions(targetScope, sourceTextLookup(targetPage), now);
        for (const item of batch.elements) {
          const key = cellsById.get(item.elementId)!.key;
          existing[key] = {
            text: item.text,
            token: item.acceptanceToken,
            at: now,
            sourceText: item.sourceText,
          };
        }
        saveSuggestions(targetScope, existing);
      }
      return [];
    } catch (err) {
      if (options?.throwOnError) throw err;
      toast.danger(t('production.lettererTranslate.mtUnavailable'), errorMessage(err));
      return [];
    } finally {
      if (isCurrentPage && suggestionScopeRef.current === targetScope)
        setSuggesting((s) => ({ ...s, ...Object.fromEntries(keys.map((key) => [key, false])) }));
    }
  };
  const setDisposition = (
    cell: TranslationCell,
    disposition: TranslationDisposition,
    dispositionReason: string,
  ) =>
    guardEdit(() => {
      if (!pageId) return;
      dropDraft(cell.key);
      dropSuggestion(cell.key);
      void saveCell(pageId, cell.key, {
        disposition,
        dispositionReason,
        text: disposition === 'KeepOriginal' ? (cell.element.sourceText ?? '') : '',
      });
    });
  const dropSuggestion = (key: string) => {
    delete suggestionTokens.current[key];
    delete suggestionMeta.current[key];
    setSuggestions((s) => {
      const { [key]: _dropped, ...rest } = s;
      return rest;
    });
  };
  const acceptSuggestion = (cell: TranslationCell, toDraftOnly = false) => {
    const text = suggestions[cell.key];
    const token = suggestionTokens.current[cell.key];
    if (text === undefined || !token) return;
    guardEdit(() => {
      if (suggestionScopeRef.current !== suggestionScope) return;
      acceptedTokens.current[`${suggestionScope}/${cell.key}`] = token;
      if (toDraftOnly) {
        setDrafts((d) => ({ ...d, [cell.key]: text }));
      } else {
        pushUndo({
          key: cell.key,
          kind: 'text',
          before: snapshot(cell, 'text'),
          after: { text },
          at: Date.now(),
        });
        applyPatch(cell.key, { text });
      }
      dropSuggestion(cell.key);
    });
  };

  /** Gợi ý AI cho SFX (TASK-14.9): dùng một chữ tương đương, kèm vé để BE ghi provider vào bản dịch. */
  const acceptSfxOption = (cell: TranslationCell, text: string, token: string) =>
    guardEdit(() => {
      acceptedTokens.current[`${suggestionScope}/${cell.key}`] = token;
      pushUndo({
        key: cell.key,
        kind: 'text',
        before: snapshot(cell, 'text'),
        after: { text },
        at: Date.now(),
      });
      applyPatch(cell.key, { text });
    });

  /** Bóng chỉ có ở bản dịch. Bóng gốc chưa có lớp dịch đã là một ô (lớp ảo), gõ vào là Upsert theo id bóng gốc. */
  const addBalloon = () =>
    guardEdit(() => {
      if (!page) return;
      const zIndex = Math.max(0, ...cells.map((c) => c.element.zIndex)) + 1;
      void enqueue(page.pageId, null, () => ({
        elementId: null,
        req: {
          elementType: NEW_BALLOON.elementType,
          x: Math.round((page.widthPx - NEW_BALLOON.width) / 2),
          y: Math.round((page.heightPx - NEW_BALLOON.height) / 2),
          width: NEW_BALLOON.width,
          height: NEW_BALLOON.height,
          rotation: 0,
          zIndex,
          text: null,
          style: null,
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
          await queryClient.cancelQueries({ queryKey: wsKey });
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
    conflicts,
    resolveConflict,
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
    artUrl: art && art.key === artKey ? art.url : undefined,
    saveState,
    typeText,
    revertText,
    flushCell: (key: string) => (pageId ? flushCell(pageId, key) : Promise.resolve()),
    flushAll,
    editCell,
    acceptSfxOption,
    undo,
    redo,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    suggestions,
    suggesting,
    pendingSuggestionKeys,
    requestSuggestion,
    requestBatchSuggestions,
    setDisposition,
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
