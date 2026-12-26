import { useState, useEffect, useCallback, useRef } from 'react';
import { chapterService } from '@/services/chapter.service';
import { type ChapterScriptBody } from '../../components/script/flow/scriptFlowAdapter';
import type { ChapterScriptInfo } from './useChapterScriptInfo';

export function useScriptVersions(chapter: ChapterScriptInfo) {
  const { currentChapter } = chapter;

  // Phiên bản mới nhất và bản đang gửi duyệt: khác mã băm = có thay đổi chưa gửi duyệt lại
  const [versionsTick, setVersionsTick] = useState(0);
  const [drawerRefreshTick, setDrawerRefreshTick] = useState(0);
  const [workingCopySyncTick, setWorkingCopySyncTick] = useState(0);
  const flowDirtyRef = useRef(false);
  const [hasFlowDirty, setHasFlowDirty] = useState(false);
  const reloadInFlightRef = useRef<{ chapterId: string; promise: Promise<void> } | null>(null);
  const [hasUnpushedChanges, setHasUnpushedChanges] = useState(false);
  /** Số của phiên bản mới nhất đã lưu, có thể chưa gửi duyệt. */
  const [latestVersionNumber, setLatestVersionNumber] = useState<number | null>(null);
  const [expectedRevisionId, setExpectedRevisionId] = useState<string | null>(null);
  const expectedRevisionIdRef = useRef<string | null>(null);
  useEffect(() => {
    expectedRevisionIdRef.current = expectedRevisionId;
  }, [expectedRevisionId]);
  // Chương mà expectedRevisionId đã biết chắc; khác chương hiện tại thì không gửi lưu (tránh 409 do phiên bản rỗng/sai)
  const revisionKnownForRef = useRef<string | null>(null);
  const [versionsLoadError, setVersionsLoadError] = useState<string | null>(null);

  const editorGetPayloadRef = useRef<(() => ChapterScriptBody) | null>(null);

  useEffect(() => {
    const id = currentChapter?.id;
    if (!id) {
      setExpectedRevisionId(null);
      setLatestVersionNumber(null);
      expectedRevisionIdRef.current = null;
      revisionKnownForRef.current = null;
      setVersionsLoadError(null);
      setHasUnpushedChanges(false);
      return;
    }
    if (revisionKnownForRef.current !== id) {
      revisionKnownForRef.current = null;
      setLatestVersionNumber(null);
    }
    let cancelled = false;
    chapterService
      .getScriptVersions(id)
      .then((list) => {
        if (cancelled) return;
        const latestId = list[0]?.id ?? null;
        // Once known, the id only moves together with the text (save, submit, reload). Taking a newer id
        // here would let the next save overwrite someone else's version without a 409.
        if (revisionKnownForRef.current !== id) {
          setExpectedRevisionId(latestId);
          setLatestVersionNumber(list[0]?.versionNumber ?? null);
          expectedRevisionIdRef.current = latestId;
          revisionKnownForRef.current = id;
        }
        setVersionsLoadError(null);

        const pushedId = currentChapter?.lastSubmittedVersionId;
        if (pushedId) {
          const pushed = list.find((v) => v.id === pushedId);
          setHasUnpushedChanges(
            !!pushed && !!list[0] && list[0].contentHash !== pushed.contentHash,
          );
        } else {
          setHasUnpushedChanges(false);
        }
      })
      .catch((err: any) => {
        if (cancelled) return;
        setHasUnpushedChanges(false);
        if (revisionKnownForRef.current !== id) setVersionsLoadError(err?.message ?? '');
      });
    return () => {
      cancelled = true;
    };
  }, [currentChapter?.id, currentChapter?.lastSubmittedVersionId, versionsTick]);

  // Hàm lưu của bàn viết, để lưu chữ chưa lưu trước khi gửi duyệt
  const editorSaveRef = useRef<(() => Promise<boolean>) | null>(null);
  const registerEditorSave = useCallback((save: (() => Promise<boolean>) | null) => {
    editorSaveRef.current = save;
  }, []);

  return {
    versionsTick,
    setVersionsTick,
    drawerRefreshTick,
    setDrawerRefreshTick,
    workingCopySyncTick,
    setWorkingCopySyncTick,
    flowDirtyRef,
    hasFlowDirty,
    setHasFlowDirty,
    reloadInFlightRef,
    hasUnpushedChanges,
    setHasUnpushedChanges,
    latestVersionNumber,
    setLatestVersionNumber,
    expectedRevisionId,
    setExpectedRevisionId,
    expectedRevisionIdRef,
    revisionKnownForRef,
    versionsLoadError,
    editorGetPayloadRef,
    editorSaveRef,
    registerEditorSave,
  };
}

export type ScriptVersions = ReturnType<typeof useScriptVersions>;
