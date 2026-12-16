import React, { useState, useEffect, useMemo } from 'react';
import { assignmentService } from '@/services/assignment.service';
import {
  buildChapterProductionUrl,
  buildRoleChapterReaderUrl,
  buildSeriesPath,
} from '@/app/routePaths';
import { formatWorkDeadline, workDeadlineBucket } from '@/shared/lib/workDisplay';
import { useFocusHeaderContext } from '@/app/focusHeaderContext';
import type { ChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptVersions } from './useScriptVersions';
import type { ScriptDraft } from './useScriptDraft';
import type { ScriptWorkingCopy } from './useScriptWorkingCopy';

export function useScriptHeader(
  chapter: ChapterScriptInfo,
  versions: ScriptVersions,
  draft: ScriptDraft,
  workingCopy: ScriptWorkingCopy,
) {
  const {
    t,
    lang,
    workspaceId,
    seriesId,
    returnTab,
    isReviewRole,
    chapters,
    currentChapter,
    scriptStatus,
    isScriptFrozen,
    isScriptInReview,
    isChapterContentLocked,
    seriesDetail,
    handleSelectChapter,
    isWriterRole,
  } = chapter;
  const { hasUnpushedChanges } = versions;
  const { submittingToEditor } = draft;
  const { handleSubmitScript, isRecalling, handleRecallScript } = workingCopy;

  // Đưa Bộ truyện / Chương, các công đoạn kịch bản và nút Gửi duyệt lên header chung (giống Bàn vẽ).
  // Handler đi qua ref vì chúng được tạo lại mỗi lần render; đưa trực tiếp vào deps sẽ gây vòng lặp setHeaderConfig.
  const focusHeader = useFocusHeaderContext();

  // D12 / F#20: Writer gửi duyệt (Draft) / gửi lại khi đã sửa sau lần gửi (InReview).
  // Producer Start Production nằm ở ScriptReviewView và SeriesChaptersModal; màn Writer header giữ trạng thái read-only.
  const scriptAction: 'submit' | 'resubmit' | null =
    !currentChapter || isChapterContentLocked
      ? null
      : isWriterRole && scriptStatus === 'Draft'
        ? 'submit'
        : isWriterRole && isScriptInReview
          ? 'resubmit'
          : null;
  // Cho phép nộp kịch bản trước khi hoàn thành series bible (submitGate không chặn nộp kịch bản)
  const isSubmitBlocked = false;

  // Gửi lại chỉ khi đã lưu thay đổi sau lần gửi duyệt gần nhất
  const canSubmitScript =
    scriptAction !== null && (scriptAction !== 'resubmit' || hasUnpushedChanges);
  const scriptStageIndex = isScriptFrozen ? 2 : isScriptInReview ? 1 : 0;

  const submitScriptRef = React.useRef<() => void>(() => {});
  const selectChapterRef = React.useRef(handleSelectChapter);
  useEffect(() => {
    submitScriptRef.current = () => {
      if (scriptAction === 'submit' || scriptAction === 'resubmit') void handleSubmitScript();
    };
    selectChapterRef.current = handleSelectChapter;
  });

  const headerChapters = useMemo(
    () =>
      chapters.map((c) => ({
        id: c.id,
        chapterNumber: c.chapterNumber,
        title: c.title,
      })),
    [chapters],
  );

  const [writerScriptDueDates, setWriterScriptDueDates] = useState<Record<string, string | null>>(
    {},
  );
  useEffect(() => {
    let alive = true;
    if (!workspaceId || !isWriterRole || typeof assignmentService?.getMyWork !== 'function') return;
    assignmentService
      .getMyWork()
      .then((studios) => {
        if (!alive || !Array.isArray(studios)) return;
        const map: Record<string, string | null> = {};
        for (const s of studios) {
          for (const ch of s.scriptChapters ?? []) {
            map[ch.chapterId] = ch.dueDate ?? null;
          }
        }
        setWriterScriptDueDates(map);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [workspaceId, isWriterRole]);

  const scriptDueDate = formatWorkDeadline(
    writerScriptDueDates[currentChapter?.id ?? ''] ?? null,
    lang,
  );
  const releaseDueDate = formatWorkDeadline(currentChapter?.targetReleaseDate, lang);
  // Sau khi gửi duyệt hoặc khoá thì hạn viết không còn là việc của Writer.
  const isChapterMetaOverdue =
    !isScriptFrozen &&
    !isScriptInReview &&
    workDeadlineBucket(writerScriptDueDates[currentChapter?.id ?? ''] ?? null) === 'overdue';
  const chapterMeta = [
    t(`writer.scriptEditor.status.${scriptStatus}`),
    scriptDueDate ? t('dueDate', { date: scriptDueDate }) : t('writer.scriptEditor.noDueDate'),
    releaseDueDate ? t('writer.scriptEditor.releaseDateMeta', { date: releaseDueDate }) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  useEffect(() => {
    if (!focusHeader?.isInsideFocusLayout || !currentChapter) return;
    const chapterPath =
      workspaceId && seriesId && (isWriterRole || isReviewRole)
        ? buildChapterProductionUrl(workspaceId, seriesId, {
            chapterId: currentChapter.id,
            tab: isReviewRole ? 'script' : returnTab,
          })
        : undefined;
    focusHeader.setHeaderConfig({
      seriesTitle: seriesDetail?.title,
      seriesPath:
        chapterPath ??
        (workspaceId && seriesId ? buildSeriesPath(workspaceId, seriesId, 'script') : undefined),
      chapterPath,
      chapters: headerChapters,
      currentChapterId: currentChapter.id,
      chapterMeta,
      isChapterMetaOverdue,
      showScriptSuffix: false,
      onSelectChapter: (id: string) => selectChapterRef.current(id),
      stages: [],
      isStageFlowCompleted: isScriptFrozen,
      isSubmittingStage: submittingToEditor,
      onSubmitStage: scriptAction !== null ? () => submitScriptRef.current() : undefined,
      isSubmitDisabled: !canSubmitScript,
      submitDisabledReason:
        scriptAction === 'resubmit' && !hasUnpushedChanges
          ? t('scriptStudio.submit.noChangesReason')
          : undefined,
      submitButtonLabel:
        scriptAction === 'resubmit'
          ? t('scriptStudio.submit.resubmit', 'Gửi lại kịch bản')
          : t('scriptStudio.submit.writer', 'Gửi duyệt kịch bản'),
      showWithdrawButton: isWriterRole && isScriptInReview && !isScriptFrozen,
      onWithdrawStage:
        isWriterRole && isScriptInReview && !isScriptFrozen
          ? () => void handleRecallScript()
          : undefined,
      withdrawButtonLabel: t('scriptStudio.recall.button', 'Rút về bản thảo'),
      isWithdrawingStage: isRecalling,
      readerUrl:
        workspaceId && seriesId && currentChapter.id
          ? buildRoleChapterReaderUrl('writer', workspaceId, seriesId, currentChapter.id)
          : undefined,
    });
  }, [
    focusHeader,
    currentChapter,
    returnTab,
    seriesDetail?.title,
    workspaceId,
    seriesId,
    headerChapters,
    chapterMeta,
    isChapterMetaOverdue,
    isScriptFrozen,
    submittingToEditor,
    canSubmitScript,
    scriptAction,
    isWriterRole,
    isScriptInReview,
    isRecalling,
    handleRecallScript,
    t,
  ]);

  useEffect(() => {
    return () => {
      focusHeader?.setHeaderConfig(null);
    };
  }, [focusHeader]);
}
