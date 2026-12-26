import React, { useState, useEffect, useCallback } from 'react';
import { isStaleDataError } from '@/lib/api-error';
import { ScriptLineKind } from '@/services/scriptLine.service';
import { chapterService, ChapterDto } from '@/services/chapter.service';
import { bibleService } from '@/services/bible.service';
import { mapCategoryToTab } from '@/shared/features/series-bible/bibleCategory';
import {
  type ScriptDocSnapshot,
  type ChapterScriptBody,
  type ScriptTreePage,
  isValidGuid,
} from '../../components/script/flow/scriptFlowAdapter';
import { classifyScriptSaveError, isChapterScriptLocked } from '../../utils/scriptSaveErrors';
import type { ChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptPages } from './useScriptPages';
import type { ScriptVersions } from './useScriptVersions';
import type { ScriptCast } from './useScriptCast';
import type { ScriptDraft } from './useScriptDraft';
import type { ScriptConsistency } from './useScriptConsistency';
import { SubmitDraftEntries, SubmitGateBlockers } from './SubmitDraftEntries';

/** D9c: chờ 4 giây (trong khoảng 3–5s) sau lần sửa cuối mới tự lưu bản nháp. */
const SCRIPT_AUTOSAVE_DEBOUNCE_MS = 4000;

export function useScriptWorkingCopy(
  chapter: ChapterScriptInfo,
  pages: ScriptPages,
  versions: ScriptVersions,
  cast: ScriptCast,
  draft: ScriptDraft,
  consistency: ScriptConsistency,
) {
  const {
    t,
    confirm,
    seriesId,
    currentChapter,
    setCurrentChapter,
    isScriptInReview,
    isChapterLocked,
    canEditScript,
    chapterCast,
    loadChapterCast,
    notify,
    refreshChapterDetail,
  } = chapter;
  const {
    chapterPages,
    setChapterPages,
    chapterPanels,
    setChapterPanels,
    chapterScriptLines,
    setChapterScriptLines,
    fetchPagesAndPanels,
    fetchScriptLines,
  } = pages;
  const {
    setVersionsTick,
    flowDirtyRef,
    setHasFlowDirty,
    setExpectedRevisionId,
    expectedRevisionIdRef,
    revisionKnownForRef,
    editorGetPayloadRef,
    editorSaveRef,
  } = versions;
  const { setCharacters, setAllBibleEntries, setBibleLoaded, formatScriptWarning } = cast;
  const {
    setSubmittingToEditor,
    setPendingDraft,
    pendingDraftRef,
    setDiscardingDraft,
    setAutosaveStatus,
    setUnsavedDraftSubmitError,
    setScriptLockedReason,
    autosaveTimerRef,
    scheduleAutosaveRef,
    autosaveGenRef,
    autosavePausedByConflictRef,
    manualSaveInFlightRef,
    submittingToEditorRef,
    lastAutosavedPagesJsonRef,
    editorLoadDraftRef,
    clearAutosaveTimer,
    setConcurrencyError,
    setDeleteBlockedError,
  } = draft;
  const { loadConsistencyFindings } = consistency;

  const [loadingScript, setLoadingScript] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleLockedSaveConflict = useCallback(
    async (err: any, chapId: string): Promise<boolean> => {
      let locked = err?.code === 'SCRIPT_FROZEN';
      try {
        const detail = await chapterService.getChapterById(chapId);
        if (isChapterScriptLocked(detail)) {
          locked = true;
          setCurrentChapter((prev) => (prev ? { ...prev, ...detail } : detail));
        }
      } catch (refreshErr) {
        console.error('Lỗi tải lại chương sau 409 khi lưu kịch bản:', refreshErr);
      }
      if (!locked) return false;
      const reason = err?.message || t('scriptStudio.save.lockedFallback');
      clearAutosaveTimer();
      autosaveGenRef.current += 1;
      autosavePausedByConflictRef.current = true;
      setAutosaveStatus({ kind: 'idle' });
      setConcurrencyError(null);
      setScriptLockedReason(reason);
      notify(t('scriptStudio.save.lockedTitle'), reason);
      return true;
    },
    [clearAutosaveTimer, notify, t],
  );

  const ensureRevisionKnown = useCallback(
    (chapId: string): boolean => {
      if (revisionKnownForRef.current === chapId) return true;
      notify(t('scriptStudio.gn.saveFailed'), t('scriptStudio.save.versionsUnknown'));
      return false;
    },
    [notify, t],
  );

  const buildFallbackScriptTree = useCallback((): ChapterScriptBody => {
    const linesByPanel = new Map<string, any[]>();
    for (const line of chapterScriptLines) {
      if (line.panelId) {
        const list = linesByPanel.get(line.panelId) ?? [];
        list.push(line);
        linesByPanel.set(line.panelId, list);
      }
    }

    const pages: ScriptTreePage[] = chapterPages
      .slice()
      .sort((a, b) => a.pageNumber - b.pageNumber)
      .map((p) => {
        const panels = chapterPanels
          .filter((panel) => panel.pageId === p.id)
          .sort((a, b) => a.panelNumber - b.panelNumber)
          .map((panel) => {
            const pLines = (linesByPanel.get(panel.id) ?? []).map((l) => ({
              id: isValidGuid(l.id) ? l.id : null,
              kind: l.kind ?? ScriptLineKind.Action,
              speakerLabel: l.speakerLabel ?? null,
              text: l.text ?? l.dialogueText ?? l.stageDirection ?? '',
              refs: (l as any).refs ?? null,
            }));
            const rawCast = (panel as any).castRevisions as
              Array<{ entryId?: string; bibleEntryId?: string; revisionId: string }> | undefined;
            const castRevisions =
              rawCast && rawCast.length > 0
                ? rawCast
                    .map((c) => ({
                      entryId: c.entryId || c.bibleEntryId || '',
                      revisionId: c.revisionId,
                    }))
                    .filter((c) => !!c.entryId && !!c.revisionId)
                : null;
            return {
              id: isValidGuid(panel.id) ? panel.id : null,
              number: panel.panelNumber,
              direction: panel.direction ?? null,
              ...(castRevisions && castRevisions.length > 0 ? { castRevisions } : {}),
              lines: pLines,
            };
          });
        return {
          id: isValidGuid(p.id) ? p.id : null,
          number: p.pageNumber,
          panels,
        };
      });

    return {
      expectedRevisionId: expectedRevisionIdRef.current,
      pages,
    };
  }, [chapterPages, chapterPanels, chapterScriptLines]);

  /**
   * SCR-14: Lưu toàn bộ kịch bản của chương trong một request duy nhất (PUT /api/chapters/{id}/script).
   */
  const handleSaveScript = useCallback(
    async (snapshotOrBody: ScriptDocSnapshot | ChapterScriptBody) => {
      if (!currentChapter) return;
      const chapterId = currentChapter.id;
      if (!ensureRevisionKnown(chapterId)) return false;

      const body: ChapterScriptBody =
        'pages' in snapshotOrBody && !('lines' in snapshotOrBody)
          ? (snapshotOrBody as ChapterScriptBody)
          : ((snapshotOrBody as ScriptDocSnapshot).tree ??
            (editorGetPayloadRef.current
              ? editorGetPayloadRef.current()
              : buildFallbackScriptTree()));
      body.expectedRevisionId = expectedRevisionIdRef.current;

      clearAutosaveTimer();
      autosaveGenRef.current += 1;
      manualSaveInFlightRef.current = true;

      try {
        const res = await chapterService.saveChapterScript(chapterId, body);
        setConcurrencyError(null);
        setDeleteBlockedError(null);
        autosavePausedByConflictRef.current = false;
        lastAutosavedPagesJsonRef.current = null;
        setAutosaveStatus({ kind: 'idle' });
        setPendingDraft(null);
        pendingDraftRef.current = null;
        setUnsavedDraftSubmitError(null);
        setExpectedRevisionId(res.revisionId);
        expectedRevisionIdRef.current = res.revisionId;
        revisionKnownForRef.current = chapterId;

        if (res.warnings && res.warnings.length > 0) {
          res.warnings.forEach((warning) => {
            notify(
              t('scriptStudio.save.lostRefsWarning', 'Cảnh báo kịch bản'),
              formatScriptWarning(warning),
            );
          });
        }

        setVersionsTick((n) => n + 1);

        // Nạp lại dữ liệu sau khi lưu đồng thời bằng Promise.all (tránh desync state giữa panels và scenes)
        try {
          const [freshPagesAndPanels, freshScriptLines] = await Promise.all([
            fetchPagesAndPanels(chapterId),
            fetchScriptLines(chapterId),
            loadChapterCast(chapterId),
          ]);
          setHasFlowDirty(false);
          setChapterPages(freshPagesAndPanels.pages);
          setChapterPanels(freshPagesAndPanels.panels);
          setChapterScriptLines(freshScriptLines);
          if (seriesId) {
            const freshBible = await bibleService.getSeriesBible(seriesId);
            setAllBibleEntries(freshBible.entries);
            setBibleLoaded(true);
            setCharacters(
              freshBible.entries.filter(
                (entry) => mapCategoryToTab(entry.category) === 'characters',
              ),
            );
          }
          void loadConsistencyFindings(chapterId);
        } catch (refreshErr) {
          console.error('Lỗi làm mới kịch bản sau khi lưu:', refreshErr);
        }
        return true;
      } catch (err: any) {
        // 409 do xóa trang/khung đang có bản vẽ hoặc công đoạn sản xuất: hiện banner + toast rõ ràng, giữ nguyên bản nháp.
        if (
          err?.code === 'CANNOT_DELETE_ACTIVE_PRODUCTION_PAGE' ||
          err?.message?.startsWith('Không thể xoá') ||
          err?.message?.startsWith('Không thể xóa')
        ) {
          const blockedPageIds: string[] = Array.isArray(err?.details?.blockedPageIds)
            ? err.details.blockedPageIds
            : [];
          const blockedNums = blockedPageIds
            .map((id) => chapterPages.find((p) => p.id === id)?.pageNumber)
            .filter((n): n is number => typeof n === 'number')
            .sort((a, b) => a - b);
          const detailMsg =
            blockedNums.length > 0
              ? t('writer.scriptEditor.deleteBlockedPages', { pages: blockedNums.join(', ') })
              : err.message;
          setDeleteBlockedError(detailMsg);
          notify(
            t('scriptStudio.save.deleteBlocked', 'Không xóa được trang đang sản xuất'),
            detailMsg,
          );
          return false;
        }
        if (
          err?.status === 409 ||
          err?.code === 'CONFLICT' ||
          err?.message?.includes('409') ||
          err?.message?.includes('phiên bản khác')
        ) {
          if (await handleLockedSaveConflict(err, chapterId)) return false;
          if (!isStaleDataError(err) && err?.message) {
            notify(t('scriptStudio.gn.saveFailed', 'Chưa lưu được kịch bản'), err.message);
            return false;
          }
          const conflictMsg = t('scriptStudio.save.conflict');
          setConcurrencyError(conflictMsg);
          notify(conflictMsg, '');
          return false;
        }
        notify(t('scriptStudio.gn.saveFailed', 'Chưa lưu được kịch bản'), err?.message ?? '');
        throw err;
      } finally {
        manualSaveInFlightRef.current = false;
      }
    },
    [
      chapterPages,
      clearAutosaveTimer,
      ensureRevisionKnown,
      handleLockedSaveConflict,
      fetchPagesAndPanels,
      fetchScriptLines,
      currentChapter,
      buildFallbackScriptTree,
      seriesId,
      loadChapterCast,
      loadConsistencyFindings,
      notify,
      t,
    ],
  );

  const triggerManualSave = useCallback(() => {
    if (!canEditScript || isChapterLocked) return;
    if (editorSaveRef.current) {
      void editorSaveRef.current();
    } else {
      void handleSaveScript(
        editorGetPayloadRef.current ? editorGetPayloadRef.current() : buildFallbackScriptTree(),
      );
    }
  }, [canEditScript, isChapterLocked, handleSaveScript, buildFallbackScriptTree]);

  // D9c: lên lịch tự lưu bản nháp 4s sau lần sửa cuối (không chạy khi không đổi gì hoặc đang tạm dừng vì 409)
  const scheduleAutosave = useCallback(() => {
    const chapId = currentChapter?.id;
    if (
      !chapId ||
      !canEditScript ||
      isChapterLocked ||
      autosavePausedByConflictRef.current ||
      pendingDraftRef.current !== null ||
      manualSaveInFlightRef.current ||
      submittingToEditorRef.current ||
      typeof chapterService.saveScriptWorkingCopy !== 'function'
    ) {
      return;
    }
    clearAutosaveTimer();
    const gen = autosaveGenRef.current;
    autosaveTimerRef.current = setTimeout(async () => {
      autosaveTimerRef.current = null;
      if (
        gen !== autosaveGenRef.current ||
        !flowDirtyRef.current ||
        autosavePausedByConflictRef.current ||
        pendingDraftRef.current !== null ||
        manualSaveInFlightRef.current ||
        submittingToEditorRef.current
      ) {
        return;
      }
      if (revisionKnownForRef.current !== chapId) return;
      const readPagesJson = () =>
        JSON.stringify(
          (editorGetPayloadRef.current ? editorGetPayloadRef.current() : buildFallbackScriptTree())
            .pages ?? [],
        );
      const serialized = readPagesJson();
      if (serialized === lastAutosavedPagesJsonRef.current) return;
      const pages = JSON.parse(serialized);

      setAutosaveStatus((prev) => ({ kind: 'saving', updatedAt: prev.updatedAt }));
      try {
        const res = await chapterService.saveScriptWorkingCopy(chapId, {
          baseVersionId: expectedRevisionIdRef.current,
          pages,
        });
        if (gen !== autosaveGenRef.current) return;
        lastAutosavedPagesJsonRef.current = serialized;
        if (readPagesJson() !== serialized) {
          setAutosaveStatus({ kind: 'pending', updatedAt: res.updatedAt });
          if (!autosaveTimerRef.current) scheduleAutosaveRef.current?.();
          return;
        }
        setAutosaveStatus({ kind: 'saved', updatedAt: res.updatedAt });
      } catch (err: any) {
        if (gen !== autosaveGenRef.current) return;
        const kind = classifyScriptSaveError(err);
        if (kind === 'conflict' || err?.message?.includes('409')) {
          autosavePausedByConflictRef.current = true;
          clearAutosaveTimer();
          if (await handleLockedSaveConflict(err, chapId)) return;
          setAutosaveStatus({ kind: 'conflict' });
          setConcurrencyError(err?.message || t('scriptStudio.autosave.conflictFallback'));
          return;
        }
        if (kind === 'forbidden') {
          autosavePausedByConflictRef.current = true;
          clearAutosaveTimer();
        }
        const message =
          kind === 'forbidden'
            ? t('scriptStudio.autosave.errorForbidden')
            : kind === 'validation'
              ? t('scriptStudio.autosave.errorValidation')
              : t('scriptStudio.autosave.errorServer');
        setAutosaveStatus((prev) => ({ kind: 'error', updatedAt: prev.updatedAt, message }));
        notify(
          t('scriptStudio.autosave.failedTitle'),
          err?.message ? `${message} ${err.message}` : message,
        );
      }
    }, SCRIPT_AUTOSAVE_DEBOUNCE_MS);
  }, [
    currentChapter?.id,
    canEditScript,
    isChapterLocked,
    clearAutosaveTimer,
    buildFallbackScriptTree,
    handleLockedSaveConflict,
    notify,
    t,
  ]);
  scheduleAutosaveRef.current = scheduleAutosave;

  const handleRestorePendingDraft = useCallback(() => {
    const draft = pendingDraftRef.current;
    if (!draft || !editorLoadDraftRef.current) return;
    clearAutosaveTimer();
    autosaveGenRef.current += 1;
    autosavePausedByConflictRef.current = false;
    editorLoadDraftRef.current(draft.pages);
    lastAutosavedPagesJsonRef.current = JSON.stringify(draft.pages ?? []);
    setPendingDraft(null);
    pendingDraftRef.current = null;
    setAutosaveStatus({ kind: 'saved', updatedAt: draft.updatedAt });
    notify(
      t('scriptStudio.autosave.restoredTitle', 'Đã khôi phục bản nháp'),
      t(
        'scriptStudio.autosave.restoredDesc',
        'Bấm Lưu (Ctrl+S) để lưu thành phiên bản chính thức.',
      ),
    );
  }, [clearAutosaveTimer, notify, t]);

  const handleDiscardPendingDraft = useCallback(async () => {
    if (!currentChapter?.id) return;
    setDiscardingDraft(true);
    try {
      await chapterService.discardScriptWorkingCopy(currentChapter.id);
      clearAutosaveTimer();
      autosaveGenRef.current += 1;
      autosavePausedByConflictRef.current = false;
      lastAutosavedPagesJsonRef.current = null;
      setPendingDraft(null);
      pendingDraftRef.current = null;
      setAutosaveStatus({ kind: 'idle' });
      setUnsavedDraftSubmitError(null);
      notify(t('scriptStudio.autosave.discardedTitle', 'Đã bỏ bản nháp tự lưu'), '');
    } catch (err: any) {
      notify(
        t('scriptStudio.autosave.discardFailedTitle', 'Không bỏ được bản nháp'),
        err?.message ?? '',
      );
    } finally {
      setDiscardingDraft(false);
    }
  }, [currentChapter?.id, clearAutosaveTimer, notify, t]);

  useEffect(() => {
    const handleSaveKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        triggerManualSave();
      }
    };
    window.addEventListener('keydown', handleSaveKeyDown);
    return () => window.removeEventListener('keydown', handleSaveKeyDown);
  }, [triggerManualSave]);

  const loadScript = useCallback(async () => {
    if (!currentChapter?.id) {
      setChapterScriptLines([]);
      setChapterPages([]);
      setChapterPanels([]);
      return;
    }
    setLoadingScript(true);
    try {
      const [freshPagesAndPanels, freshScriptLines] = await Promise.all([
        fetchPagesAndPanels(currentChapter.id),
        fetchScriptLines(currentChapter.id),
      ]);
      setChapterPages(freshPagesAndPanels.pages);
      setChapterPanels(freshPagesAndPanels.panels);
      setChapterScriptLines(freshScriptLines);
    } catch (err: any) {
      console.error('Lỗi tải kịch bản và cấu trúc khung:', err);
      notify(
        t('writer.scriptEditor.loadScriptErrorTitle'),
        err?.message || t('writer.scriptEditor.loadScriptErrorFallback'),
      );
    } finally {
      setLoadingScript(false);
    }
  }, [currentChapter?.id, notify, fetchPagesAndPanels, fetchScriptLines, t]);

  useEffect(() => {
    loadScript();
  }, [loadScript]);

  // D12 — áp trạng thái chương máy chủ trả về rồi nạp lại chi tiết
  const applyChapterUpdate = async (updated: ChapterDto | null | undefined) => {
    if (updated) setCurrentChapter((prev) => (prev ? { ...prev, ...updated } : prev));
    if (currentChapter?.id) await refreshChapterDetail(currentChapter.id);
  };

  /**
   * SCR-14: Writer gửi duyệt kịch bản qua POST /api/chapters/{id}/script/submit.
   * Gửi cùng payload cây kịch bản, lưu và chuyển trạng thái InReview trong cùng một transaction.
   */
  const handleSubmitScript = async () => {
    if (!currentChapter?.id) return;

    // Q21-V3: mục nháp chưa định nghĩa (không phải quần chúng) được liệt kê riêng, có nút xử lý ngay.
    const draftEntries = (chapterCast?.entities ?? []).filter((e) => e.isStub && !e.isCrowd);
    const draftIds = new Set(draftEntries.map((e) => e.bibleEntryId));
    const gateBlockers = (
      chapterCast?.gate?.blockers?.length
        ? chapterCast.gate.blockers
        : (chapterCast?.submitGate?.blockers ?? [])
    ).filter((b) => !draftIds.has(b.bibleEntryId));
    const n = currentChapter.chapterNumber;
    const confirmed = await confirm({
      title: isScriptInReview
        ? t('scriptStudio.lifecycle.resubmitConfirmTitle', { n })
        : t('scriptStudio.lifecycle.submitConfirmTitle', { n }),
      description: t('scriptStudio.lifecycle.submitConfirmBody'),
      confirmText: t('scriptStudio.submit.writer'),
      cancelText: t('scriptStudio.lifecycle.cancel'),
      variant: gateBlockers.length > 0 ? 'warning' : 'info',
      children:
        gateBlockers.length + draftEntries.length > 0
          ? React.createElement(
              'div',
              { className: 'space-y-3' },
              gateBlockers.length > 0 &&
                React.createElement(SubmitGateBlockers, { blockers: gateBlockers }),
              draftEntries.length > 0 &&
                React.createElement(SubmitDraftEntries, {
                  entries: draftEntries,
                  seriesId,
                  notify,
                  onChanged: () => void loadChapterCast(currentChapter.id),
                }),
            )
          : undefined,
    });
    if (!confirmed) return;
    if (!ensureRevisionKnown(currentChapter.id)) return;

    const body: ChapterScriptBody = editorGetPayloadRef.current
      ? editorGetPayloadRef.current()
      : buildFallbackScriptTree();
    body.expectedRevisionId = expectedRevisionIdRef.current;

    clearAutosaveTimer();
    autosaveGenRef.current += 1;
    submittingToEditorRef.current = true;
    setUnsavedDraftSubmitError(null);
    setSubmittingToEditor(true);
    try {
      const res = await chapterService.submitChapterScript(currentChapter.id, body);
      autosavePausedByConflictRef.current = false;
      lastAutosavedPagesJsonRef.current = null;
      setAutosaveStatus({ kind: 'idle' });
      setPendingDraft(null);
      pendingDraftRef.current = null;
      setUnsavedDraftSubmitError(null);
      setExpectedRevisionId(res.revisionId);
      expectedRevisionIdRef.current = res.revisionId;

      if (res.warnings && res.warnings.length > 0) {
        res.warnings.forEach((warning) => {
          notify(
            t('scriptStudio.save.lostRefsWarning', 'Cảnh báo kịch bản'),
            formatScriptWarning(warning),
          );
        });
      }

      notify(
        t('scriptStudio.lifecycle.submitted'),
        t('scriptStudio.lifecycle.submittedBody', { n }),
      );
      await applyChapterUpdate(res.chapter);
      setVersionsTick((v) => v + 1);

      try {
        const [freshPagesAndPanels, freshScriptLines] = await Promise.all([
          fetchPagesAndPanels(currentChapter.id),
          fetchScriptLines(currentChapter.id),
        ]);
        setChapterPages(freshPagesAndPanels.pages);
        setChapterPanels(freshPagesAndPanels.panels);
        setChapterScriptLines(freshScriptLines);
        void loadChapterCast(currentChapter.id);
      } catch (refreshErr) {
        console.error('Lỗi làm mới kịch bản sau khi submit:', refreshErr);
      }
    } catch (err: any) {
      if (
        err?.code === 'CANNOT_DELETE_ACTIVE_PRODUCTION_PAGE' ||
        err?.message?.startsWith('Không thể xoá') ||
        err?.message?.startsWith('Không thể xóa')
      ) {
        const msg = err?.message || t('writer.scriptEditor.deleteBlockedGeneric');
        setDeleteBlockedError(msg);
        notify(t('scriptStudio.save.deleteBlocked', 'Không xóa được trang đang sản xuất'), msg);
        return;
      }
      if (err?.code === 'UNSAVED_SCRIPT_DRAFT') {
        const msg = t(
          'scriptStudio.autosave.unsavedDraftSubmitError',
          'Còn bản nháp tự lưu chưa lưu thành phiên bản. Hãy bấm Lưu (Ctrl+S) trước rồi gửi duyệt lại.',
        );
        setUnsavedDraftSubmitError(msg);
        notify(
          t(
            'scriptStudio.autosave.unsavedDraftSubmitTitle',
            'Cần lưu bản nháp trước khi gửi duyệt',
          ),
          msg,
        );
        return;
      }
      if (
        err?.status === 409 ||
        err?.code === 'CONFLICT' ||
        err?.message?.includes('409') ||
        err?.message?.includes('phiên bản khác')
      ) {
        if (await handleLockedSaveConflict(err, currentChapter.id)) return;
        if (!isStaleDataError(err) && err?.message) {
          notify(t('scriptStudio.lifecycle.submitFailed'), err.message);
          return;
        }
        const conflictMsg = t('scriptStudio.save.conflict');
        setConcurrencyError(conflictMsg);
        notify(conflictMsg, '');
        return;
      }
      notify(t('scriptStudio.lifecycle.submitFailed'), err?.message ?? '');
    } finally {
      submittingToEditorRef.current = false;
      setSubmittingToEditor(false);
    }
  };

  const [isRecalling, setIsRecalling] = useState(false);

  const handleRecallScript = useCallback(async () => {
    if (!currentChapter?.id || isRecalling) return;
    // RDS-V42: chương rời Kho kịch bản ngay khi rút, nên hỏi trước; focus đầu vào "Giữ lại".
    const confirmed = await confirm({
      title: t('scriptStudio.lifecycle.recallConfirmTitle', { n: currentChapter.chapterNumber }),
      description: t('scriptStudio.lifecycle.recallConfirmBody'),
      confirmLabel: t('scriptStudio.lifecycle.recallConfirm'),
      cancelLabel: t('scriptStudio.lifecycle.recallKeep'),
    });
    if (!confirmed) return;
    try {
      setIsRecalling(true);
      await chapterService.recallScript(currentChapter.id);
      notify(
        t('scriptStudio.recall.successTitle', 'Đã rút kịch bản về bản thảo'),
        t('scriptStudio.recall.successDesc', 'Kịch bản đã chuyển về trạng thái Bản thảo.'),
      );
      const updated = await chapterService.getChapterById(currentChapter.id);
      if (updated) {
        setCurrentChapter(updated);
      }
    } catch (err: any) {
      notify(t('scriptStudio.recall.errorTitle', 'Không thể rút kịch bản'), err?.message ?? '', {
        tone: 'danger',
      });
    } finally {
      setIsRecalling(false);
    }
  }, [currentChapter?.id, currentChapter?.chapterNumber, isRecalling, notify, t, confirm]);

  return {
    loadingScript,
    handleSaveScript,
    triggerManualSave,
    scheduleAutosave,
    handleRestorePendingDraft,
    handleDiscardPendingDraft,
    loadScript,
    handleSubmitScript,
    isRecalling,
    handleRecallScript,
  };
}

export type ScriptWorkingCopy = ReturnType<typeof useScriptWorkingCopy>;
