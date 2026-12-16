import { useState, useEffect, useCallback, useMemo } from 'react';
import { ConsistencyFindingDto } from '@/types/pipeline';
import { OPEN_FINDING_STATUSES } from '@/shared/features/script-review/reviewModel';
import { assignmentService } from '@/services/assignment.service';
import type { ChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptComments } from './useScriptComments';

export function useScriptConsistency(chapter: ChapterScriptInfo, comments: ScriptComments) {
  const { t, currentChapter, setActiveRightDrawer, setChapterCast, loadChapterCast } = chapter;
  const { setActiveCommentLineId } = comments;

  // TASK-418: Lỗi nhất quán ngay trong màn soạn kịch bản
  const [consistencyFindings, setConsistencyFindings] = useState<ConsistencyFindingDto[]>([]);
  const [loadingFindings, setLoadingFindings] = useState(false);
  const [runningConsistencyCheck, setRunningConsistencyCheck] = useState(false);
  const [consistencyError, setConsistencyError] = useState<string | null>(null);
  const [highlightedFindingLineId, setHighlightedFindingLineId] = useState<string | null>(null);
  const [findingJumpSeq, setFindingJumpSeq] = useState(0);

  const openConsistencyFindings = useMemo(() => {
    const openSet = new Set(OPEN_FINDING_STATUSES);
    const rank = (s: string) => (s === 'Blocking' ? 3 : s === 'Warning' ? 2 : 1);
    return consistencyFindings
      .filter((f) => openSet.has(String(f.status)))
      .sort((a, b) => rank(String(b.severity)) - rank(String(a.severity)));
  }, [consistencyFindings]);

  const mutedConsistencyFindings = useMemo(() => {
    const mutedSet = new Set(['Stale', 'Ignored', 'Rejected']);
    return consistencyFindings.filter((f) => mutedSet.has(String(f.status)));
  }, [consistencyFindings]);

  const blockingFindingsCount = useMemo(
    () => openConsistencyFindings.filter((f) => String(f.severity) === 'Blocking').length,
    [openConsistencyFindings],
  );

  const loadConsistencyFindings = useCallback(
    async (chapId?: string) => {
      const id = chapId || currentChapter?.id;
      if (!id || typeof assignmentService.getConsistencyFindings !== 'function') {
        setConsistencyFindings([]);
        return;
      }
      setLoadingFindings(true);
      try {
        const list = await assignmentService.getConsistencyFindings(id);
        setConsistencyFindings(Array.isArray(list) ? list : []);
        setConsistencyError(null);
      } catch (err: any) {
        setConsistencyError(err?.message || t('scriptStudio.consistency.loadError'));
      } finally {
        setLoadingFindings(false);
      }
    },
    [currentChapter?.id, t],
  );

  const handleRunConsistencyCheck = useCallback(async () => {
    const id = currentChapter?.id;
    if (!id || runningConsistencyCheck) return;
    setRunningConsistencyCheck(true);
    setConsistencyError(null);
    try {
      await assignmentService.runConsistencyCheck(id);
      await loadConsistencyFindings(id);
    } catch (err: any) {
      setConsistencyError(err?.message || t('scriptStudio.consistency.recheckError'));
    } finally {
      setRunningConsistencyCheck(false);
    }
  }, [currentChapter?.id, runningConsistencyCheck, loadConsistencyFindings, t]);

  const handleJumpToFinding = useCallback(
    (finding: ConsistencyFindingDto) => {
      if (!finding.scriptLineId) return;
      setActiveCommentLineId(null);
      setHighlightedFindingLineId(finding.scriptLineId);
      setFindingJumpSeq((n) => n + 1);
      setActiveRightDrawer(null);
    },
    [setActiveRightDrawer],
  );

  useEffect(() => {
    if (currentChapter?.id) {
      void loadChapterCast(currentChapter.id);
      void loadConsistencyFindings(currentChapter.id);
      setHighlightedFindingLineId(null);
      setConsistencyError(null);
    } else {
      setChapterCast(null);
      setConsistencyFindings([]);
      setHighlightedFindingLineId(null);
      setConsistencyError(null);
    }
  }, [currentChapter?.id, loadChapterCast, loadConsistencyFindings]);

  return {
    consistencyFindings,
    loadingFindings,
    runningConsistencyCheck,
    consistencyError,
    highlightedFindingLineId,
    findingJumpSeq,
    openConsistencyFindings,
    mutedConsistencyFindings,
    blockingFindingsCount,
    loadConsistencyFindings,
    handleRunConsistencyCheck,
    handleJumpToFinding,
  };
}

export type ScriptConsistency = ReturnType<typeof useScriptConsistency>;
