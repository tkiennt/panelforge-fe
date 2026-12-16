import { useState, useEffect, useCallback, useRef } from 'react';
import { chapterService, type ScriptWorkingCopyDraftDto } from '@/services/chapter.service';
import { type ScriptTreePage } from '../../components/script/flow/scriptFlowAdapter';
import type { ChapterScriptInfo } from './useChapterScriptInfo';

export function useScriptDraft(chapter: ChapterScriptInfo) {
  const { t, currentChapter, isChapterLocked, canEditScript } = chapter;

  const [submittingToEditor, setSubmittingToEditor] = useState(false);

  // D9c (SCR-42): tự động lưu bản nháp (debounce) & khôi phục bản nháp khi mở lại trình soạn thảo
  const [pendingDraft, setPendingDraft] = useState<ScriptWorkingCopyDraftDto | null>(null);
  const pendingDraftRef = useRef<ScriptWorkingCopyDraftDto | null>(null);
  const [discardingDraft, setDiscardingDraft] = useState(false);
  const [autosaveStatus, setAutosaveStatus] = useState<{
    kind: 'idle' | 'saving' | 'saved' | 'pending' | 'conflict' | 'error';
    updatedAt?: string | null;
    message?: string;
  }>({ kind: 'idle' });
  const [unsavedDraftSubmitError, setUnsavedDraftSubmitError] = useState<string | null>(null);
  const [scriptLockedReason, setScriptLockedReason] = useState<string | null>(null);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleAutosaveRef = useRef<(() => void) | null>(null);
  const autosaveGenRef = useRef(0);
  const autosavePausedByConflictRef = useRef(false);
  const manualSaveInFlightRef = useRef(false);
  const submittingToEditorRef = useRef(false);
  const lastAutosavedPagesJsonRef = useRef<string | null>(null);
  const editorLoadDraftRef = useRef<((pages: ScriptTreePage[]) => void) | null>(null);

  const registerEditorLoadDraft = useCallback(
    (loadDraft: ((pages: ScriptTreePage[]) => void) | null) => {
      editorLoadDraftRef.current = loadDraft;
    },
    [],
  );

  const clearAutosaveTimer = useCallback(() => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearAutosaveTimer();
    autosaveGenRef.current += 1;
    autosavePausedByConflictRef.current = false;
    lastAutosavedPagesJsonRef.current = null;
    setAutosaveStatus({ kind: 'idle' });
    setPendingDraft(null);
    pendingDraftRef.current = null;
    setUnsavedDraftSubmitError(null);
    setScriptLockedReason(null);
    return () => {
      clearAutosaveTimer();
      autosaveGenRef.current += 1;
    };
  }, [currentChapter?.id, clearAutosaveTimer]);

  useEffect(() => {
    const chapId = currentChapter?.id;
    if (!chapId || !canEditScript || isChapterLocked) {
      setPendingDraft(null);
      pendingDraftRef.current = null;
      return;
    }
    if (typeof chapterService.getScriptWorkingCopyDraft !== 'function') return;
    let cancelled = false;
    Promise.resolve(chapterService.getScriptWorkingCopyDraft(chapId))
      .then((draft) => {
        if (cancelled) return;
        if (draft && Array.isArray(draft.pages)) {
          setPendingDraft(draft);
          pendingDraftRef.current = draft;
        } else {
          setPendingDraft(null);
          pendingDraftRef.current = null;
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPendingDraft(null);
          pendingDraftRef.current = null;
        }
      });
    return () => {
      cancelled = true;
    };
  }, [currentChapter?.id, canEditScript, isChapterLocked]);

  // Banner & Modal xung đột phiên bản (BR-11 / 409 CONFLICT)
  const [concurrencyError, setConcurrencyError] = useState<string | null>(null);
  const [deleteBlockedError, setDeleteBlockedError] = useState<string | null>(null);
  const [protectedPageNumbers, setProtectedPageNumbers] = useState<number[]>([]);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [conflictErrorMsg, setConflictErrorMsg] = useState<string | undefined>(undefined);
  const [conflictEntityId, setConflictEntityId] = useState<string | undefined>(undefined);

  // Lắng nghe sự kiện xung đột từ hàng đợi offline (BR-11 / NFR-09)
  useEffect(() => {
    const handleOfflineConflict = (e: any) => {
      const detail = e.detail;
      if (detail) {
        setConflictEntityId(detail.item?.clientRefId);
        setConflictErrorMsg(detail.message || t('writer.scriptEditor.offlineConflictFallback'));
        setConflictModalOpen(true);
      }
    };
    window.addEventListener('panelforge:offline_conflict', handleOfflineConflict);
    return () => {
      window.removeEventListener('panelforge:offline_conflict', handleOfflineConflict);
    };
  }, [t]);

  return {
    submittingToEditor,
    setSubmittingToEditor,
    pendingDraft,
    setPendingDraft,
    pendingDraftRef,
    discardingDraft,
    setDiscardingDraft,
    autosaveStatus,
    setAutosaveStatus,
    unsavedDraftSubmitError,
    setUnsavedDraftSubmitError,
    scriptLockedReason,
    setScriptLockedReason,
    autosaveTimerRef,
    scheduleAutosaveRef,
    autosaveGenRef,
    autosavePausedByConflictRef,
    manualSaveInFlightRef,
    submittingToEditorRef,
    lastAutosavedPagesJsonRef,
    editorLoadDraftRef,
    registerEditorLoadDraft,
    clearAutosaveTimer,
    concurrencyError,
    setConcurrencyError,
    deleteBlockedError,
    setDeleteBlockedError,
    protectedPageNumbers,
    setProtectedPageNumbers,
    conflictModalOpen,
    setConflictModalOpen,
    conflictErrorMsg,
    conflictEntityId,
  };
}

export type ScriptDraft = ReturnType<typeof useScriptDraft>;
