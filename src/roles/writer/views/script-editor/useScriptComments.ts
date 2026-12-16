import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  chapterService,
  ScriptCommentDto,
  type ScriptCommentResolution,
  ScriptVersionDetailDto,
  ScriptVersionRow,
} from '@/services/chapter.service';
import {
  type ComposerTarget,
  type LineMarks,
} from '@/roles/editor/views/script-review/SubmittedScriptPane';
import { renderRow, type RowLabels } from '@/shared/features/script-versions/versionDiff';
import type { ChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptVersions } from './useScriptVersions';

export function useScriptComments(chapter: ChapterScriptInfo, versions: ScriptVersions) {
  const {
    t,
    tReview,
    isReviewRole,
    currentChapter,
    isScriptInReview,
    setActiveRightDrawer,
    notify,
  } = chapter;
  const { versionsTick } = versions;

  // D12: góp ý theo dòng của Editor / Producer — Writer đọc để tự quyết định có hủy gửi duyệt hay không
  const [scriptComments, setScriptComments] = useState<ScriptCommentDto[]>([]);
  const openScriptComments = scriptComments.filter((c) => !c.resolvedAt && !c.withdrawnAt);
  useEffect(() => {
    const id = currentChapter?.id;
    if (!id) {
      setScriptComments([]);
      return;
    }
    let cancelled = false;
    if (typeof chapterService.getScriptComments === 'function') {
      chapterService
        .getScriptComments(id)
        .then((list) => !cancelled && setScriptComments(list ?? []))
        .catch(() => !cancelled && setScriptComments([]));
    } else {
      setScriptComments([]);
    }
    return () => {
      cancelled = true;
    };
  }, [currentChapter?.id, currentChapter?.scriptStatus]);

  const [activeCommentLineId, setActiveCommentLineId] = useState<string | null>(null);
  const [commentComposer, setCommentComposer] = useState<ComposerTarget | null>(null);
  const [aiReviewOpen, setAiReviewOpen] = useState(false);
  const [pushedVersion, setPushedVersion] = useState<ScriptVersionDetailDto | null>(null);

  useEffect(() => {
    setCommentComposer(null);
  }, [currentChapter?.id]);

  useEffect(() => {
    if (!currentChapter?.id) {
      setPushedVersion(null);
      return;
    }
    let cancelled = false;
    const loadPushed = async () => {
      let ver: ScriptVersionDetailDto | null = null;
      if (currentChapter.lastSubmittedVersionId) {
        ver = await chapterService
          .getScriptVersion(currentChapter.id, currentChapter.lastSubmittedVersionId)
          .catch(() => null);
      }
      if (!ver && isReviewRole && typeof chapterService.getScriptWorkingCopy === 'function') {
        try {
          const workingCopy = await chapterService.getScriptWorkingCopy(currentChapter.id);
          if (workingCopy && workingCopy.rows && workingCopy.rows.length > 0) {
            ver = {
              version: {
                id: 'working-copy',
                versionNumber: 0,
                message: tReview('scriptReview.pushed.workingCopyDraft'),
                authorUserId: '',
                authorName: '',
                createdAt: new Date().toISOString(),
                lineCount: workingCopy.lineCount || workingCopy.rows.length,
                contentHash: workingCopy.contentHash || '',
                submittedAt: null,
              },
              rows: workingCopy.rows,
            };
          }
        } catch {
          // ignore
        }
      }
      if (!cancelled) setPushedVersion(ver);
    };
    void loadPushed();
    return () => {
      cancelled = true;
    };
  }, [
    currentChapter?.id,
    currentChapter?.lastSubmittedVersionId,
    isReviewRole,
    tReview,
    versionsTick,
  ]);

  const hasOpenComments = openScriptComments.length > 0;
  useEffect(() => {
    if (hasOpenComments) {
      setActiveRightDrawer((prev) => prev ?? 'comments');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setActiveRightDrawer là setter useState (ổn định) và khai báo phía dưới; đưa vào deps sẽ lỗi TDZ
  }, [currentChapter?.id, hasOpenComments]);

  // Nút "Xem dòng" an toàn, không làm mất dữ liệu nhập và báo rõ nếu dòng không tồn tại
  const handleScrollToLine = async (scriptLineId?: string | null) => {
    if (!scriptLineId) {
      notify(t('writer.scriptEditor.noticeTitle'), t('writer.scriptEditor.issueNoLineAttached'));
      return;
    }

    const element = document.getElementById(`script-line-${scriptLineId}`);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      notify(t('writer.scriptEditor.lineNotFoundTitle'), t('writer.scriptEditor.lineNotFoundDesc'));
    }
  };

  const handleCloseComment = useCallback(
    async (commentId: string, resolution: ScriptCommentResolution, reply?: string) => {
      if (!currentChapter?.id) return;
      try {
        const updated = await chapterService.closeScriptComment(currentChapter.id, commentId, {
          resolution,
          reply: reply?.trim() || undefined,
        });
        setScriptComments((list) => list.map((x) => (x.id === updated.id ? updated : x)));
      } catch (err: any) {
        notify(
          t('scriptStudio.comments.resolveFailed', 'Không thể đóng góp ý'),
          err?.message ?? '',
        );
      }
    },
    [currentChapter?.id, notify, t],
  );

  const handleWithdrawComment = useCallback(
    async (commentId: string) => {
      if (!currentChapter?.id) return;
      try {
        const updated = await chapterService.withdrawScriptComment(currentChapter.id, commentId);
        setScriptComments((list) => list.map((x) => (x.id === updated.id ? updated : x)));
      } catch (err: any) {
        notify(
          t('scriptStudio.comments.withdrawFailed', 'Không thể rút góp ý'),
          err?.message ?? '',
        );
      }
    },
    [currentChapter?.id, notify, t],
  );

  const handleResolveComment = useCallback(
    async (commentId: string) => {
      await handleCloseComment(commentId, 'Fixed');
    },
    [handleCloseComment],
  );

  // Review mode (Editor / Producer): đọc bản đã nộp, góp ý inline, xem diff và AI Review
  const canReviewComment = isReviewRole && isScriptInReview && !!pushedVersion;
  const reviewLabels: RowLabels = useMemo(
    () => ({
      page: (n) => t('scriptStudio.versions.rowPage', { n }),
      panel: (n) => t('scriptStudio.gn.panel', { n }),
      caption: t('scriptStudio.gn.caption'),
      sfx: t('scriptStudio.gn.sfx'),
      thought: t('scriptStudio.versions.rowThought'),
    }),
    [t],
  );
  const renderSubmittedRow = useCallback(
    (row: ScriptVersionRow) => renderRow(row, reviewLabels),
    [reviewLabels],
  );
  const submittedRows = useMemo(() => pushedVersion?.rows ?? [], [pushedVersion]);
  const reviewMarks = useMemo(() => {
    const map = new Map<string, LineMarks>();
    const at = (lineId: string) => {
      let m = map.get(lineId);
      if (!m) {
        m = { comments: 0, findings: [] };
        map.set(lineId, m);
      }
      return m;
    };
    scriptComments
      .filter((c) => c.scriptLineId && !c.resolvedAt && !c.withdrawnAt)
      .forEach((c) => at(c.scriptLineId as string).comments++);
    return map;
  }, [scriptComments]);

  const handleSaveReviewComment = useCallback(
    async (text: string) => {
      if (!currentChapter?.id || !commentComposer) return;
      try {
        const saved = await chapterService.addScriptComment(currentChapter.id, {
          scriptLineId: commentComposer.scriptLineId,
          quotedText: commentComposer.quotedText,
          body: text,
        });
        setScriptComments((list) => [...list, saved]);
        setCommentComposer(null);
        setActiveRightDrawer('comments');
      } catch (err: any) {
        notify(
          tReview('scriptReview.comments.saveFailed'),
          err?.message ?? tReview('scriptReview.errors.generic'),
        );
      }
    },
    [commentComposer, currentChapter?.id, notify, setActiveRightDrawer, tReview],
  );

  return {
    scriptComments,
    openScriptComments,
    activeCommentLineId,
    setActiveCommentLineId,
    commentComposer,
    setCommentComposer,
    aiReviewOpen,
    setAiReviewOpen,
    pushedVersion,
    handleScrollToLine,
    handleCloseComment,
    handleWithdrawComment,
    handleResolveComment,
    canReviewComment,
    renderSubmittedRow,
    submittedRows,
    reviewMarks,
    handleSaveReviewComment,
  };
}

export type ScriptComments = ReturnType<typeof useScriptComments>;
