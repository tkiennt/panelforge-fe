import { useEffect, useCallback } from 'react';
import {
  scriptLineService,
  type ChapterScriptLineDto,
  SCRIPT_WORKING_COPY_CHANGED_EVENT,
  type ScriptWorkingCopyChangedDetail,
} from '@/services/scriptLine.service';
import {
  chapterService,
  type SaveChapterScriptResult,
  type ScriptWorkingCopyDto,
} from '@/services/chapter.service';
import { createsScriptVersionOnAccept, type AiSuggestionKind } from '@/services/aiAgents.service';
import { pageService, PageDto } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { PanelDto } from '@/types/pipeline';
import { assignmentService } from '@/services/assignment.service';
import type { ChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptPages } from './useScriptPages';
import type { ScriptVersions } from './useScriptVersions';
import type { ScriptDraft } from './useScriptDraft';
import type { ScriptConsistency } from './useScriptConsistency';

function mergeWorkingCopyIntoState(
  chapterId: string,
  workingCopy: ScriptWorkingCopyDto,
  basePages: PageDto[],
  basePanels: PanelDto[],
  baseScriptLines: ChapterScriptLineDto[],
): {
  pages: PageDto[];
  panels: PanelDto[];
  scriptLines: ChapterScriptLineDto[];
} {
  const rows = workingCopy.rows ?? [];
  const pageNumbers = new Set<number>(basePages.map((p) => p.pageNumber));
  for (const r of rows) {
    if (r.type === 'page' && r.page > 0) pageNumbers.add(r.page);
    if (r.page > 0) pageNumbers.add(r.page);
  }

  const pageByNum = new Map<number, PageDto>();
  for (const p of basePages) pageByNum.set(p.pageNumber, p);
  for (const num of Array.from(pageNumbers).sort((a, b) => a - b)) {
    if (!pageByNum.has(num)) {
      pageByNum.set(num, {
        id: `wc-page-${chapterId}-${num}`,
        chapterId,
        pageNumber: num,
        layoutFormat: 'Default',
        widthPx: 1200,
        heightPx: 1800,
        dpi: 300,
        elementsCount: 0,
      });
    }
  }
  const pages = Array.from(pageByNum.values()).sort((a, b) => a.pageNumber - b.pageNumber);

  const panelRowsByKey = new Map<string, (typeof rows)[number]>();
  const neededPanels = new Set<string>();
  for (const r of rows) {
    if (r.type === 'panel' && r.page > 0 && r.panel > 0) {
      const k = `${r.page}.${r.panel}`;
      panelRowsByKey.set(k, r);
      neededPanels.add(k);
    } else if (r.page > 0 && r.panel > 0) {
      neededPanels.add(`${r.page}.${r.panel}`);
    }
  }

  const pageNumById = new Map<string, number>(pages.map((p) => [p.id, p.pageNumber]));
  const panelByKey = new Map<string, PanelDto>();
  for (const pan of basePanels) {
    const pNo = (pan as any).pageNumber ?? pageNumById.get(pan.pageId);
    if (!pNo) continue;
    const k = `${pNo}.${pan.panelNumber}`;
    const pRow = panelRowsByKey.get(k);
    const nextPan: PanelDto = pRow
      ? ({
          ...pan,
          direction: pRow.text || null,
          ...(pRow.castRevisions?.length
            ? {
                castRevisions: pRow.castRevisions.map((c) => ({
                  bibleEntryId: c.entryId,
                  entryId: c.entryId,
                  revisionId: c.revisionId,
                })),
              }
            : {}),
        } as PanelDto)
      : pan;
    (nextPan as any).pageNumber = pNo;
    panelByKey.set(k, nextPan);
  }

  for (const k of neededPanels) {
    if (panelByKey.has(k)) continue;
    const [pStr, panStr] = k.split('.');
    const pNo = Number(pStr);
    const panNo = Number(panStr);
    const pageObj = pageByNum.get(pNo);
    if (!pageObj) continue;
    const pRow = panelRowsByKey.get(k);
    const synth: any = {
      id: `wc-panel-${chapterId}-${pNo}-${panNo}`,
      pageId: pageObj.id,
      pageNumber: pNo,
      panelNumber: panNo,
      direction: pRow?.text || null,
      boundingBox: '{}',
      readingOrder: panNo,
      createdAt: '',
    };
    if (pRow?.castRevisions?.length) {
      synth.castRevisions = pRow.castRevisions.map((c) => ({
        bibleEntryId: c.entryId,
        entryId: c.entryId,
        revisionId: c.revisionId,
      }));
    }
    panelByKey.set(k, synth as PanelDto);
  }

  const panels = Array.from(panelByKey.values());

  const existingById = new Map<string, ChapterScriptLineDto>(baseScriptLines.map((l) => [l.id, l]));
  const scriptLines: ChapterScriptLineDto[] = [];

  for (const r of rows) {
    if (!r.key.startsWith('line:')) continue;
    const lineId = r.key.slice(5);
    const prev = existingById.get(lineId);
    const isDialogueOrThought = r.type === 'Dialogue' || r.type === 'Thought';
    const matchedPanel =
      r.page > 0 && r.panel > 0 ? panelByKey.get(`${r.page}.${r.panel}`) : undefined;
    const lineDto: any = {
      id: lineId,
      lineOrder: scriptLines.length + 1,
      kind: r.type,
      speakerLabel: r.label ?? null,
      text: r.text,
      dialogueText: isDialogueOrThought ? r.text : null,
      stageDirection: !isDialogueOrThought ? r.text : null,
      panelId: r.page > 0 && r.panel > 0 ? (matchedPanel?.id ?? prev?.panelId ?? null) : null,
      narrationMode: r.narrationMode ?? prev?.narrationMode ?? 'Present',
      sfx: prev?.sfx ?? null,
    };
    if (r.refs?.length) {
      lineDto.refs = r.refs.map((ref) => ({
        bibleEntryId: ref.entryId,
        surfaceText: ref.surfaceText,
      }));
    } else if (prev && (prev as any).refs) {
      lineDto.refs = (prev as any).refs;
    }
    scriptLines.push(lineDto);
  }

  return { pages, panels, scriptLines };
}

export function useScriptReload(
  chapter: ChapterScriptInfo,
  pages: ScriptPages,
  versions: ScriptVersions,
  draft: ScriptDraft,
  consistency: ScriptConsistency,
) {
  const {
    t,
    confirm,
    tabFromUrl,
    isReviewRole,
    currentChapter,
    setActiveRightDrawer,
    loadChapterCast,
    notify,
    refreshChapterDetail,
  } = chapter;
  const { setChapterPages, setChapterPanels, setChapterScriptLines } = pages;
  const {
    setDrawerRefreshTick,
    setWorkingCopySyncTick,
    flowDirtyRef,
    reloadInFlightRef,
    setHasUnpushedChanges,
    setLatestVersionNumber,
    setExpectedRevisionId,
    expectedRevisionIdRef,
  } = versions;
  const {
    setAutosaveStatus,
    setUnsavedDraftSubmitError,
    autosaveGenRef,
    autosavePausedByConflictRef,
    lastAutosavedPagesJsonRef,
    clearAutosaveTimer,
    setConcurrencyError,
    setProtectedPageNumbers,
  } = draft;
  const { loadConsistencyFindings } = consistency;

  useEffect(() => {
    if (!tabFromUrl) return;
    if (tabFromUrl === 'comments') {
      setActiveRightDrawer('comments');
    } else if (tabFromUrl === 'changes' && isReviewRole) {
      setActiveRightDrawer('changes');
    } else if (tabFromUrl === 'entities' || tabFromUrl === 'checks') {
      setActiveRightDrawer('bible');
    }
  }, [isReviewRole, setActiveRightDrawer, tabFromUrl]);

  const reloadScriptWorkingCopy = useCallback(
    (chapId: string, options?: { forceEditorSync?: boolean }): Promise<void> => {
      if (!chapId) return Promise.resolve();
      if (reloadInFlightRef.current?.chapterId === chapId) {
        return reloadInFlightRef.current.promise;
      }

      const shouldSync = options?.forceEditorSync ?? !flowDirtyRef.current;
      const run = (async () => {
        const [workingCopy, versions] = await Promise.all([
          typeof chapterService.getScriptWorkingCopy === 'function'
            ? Promise.resolve(chapterService.getScriptWorkingCopy(chapId)).catch(() => null)
            : Promise.resolve(null),
          Promise.resolve(chapterService.getScriptVersions(chapId)).catch(() => null),
          refreshChapterDetail(chapId),
        ]);

        if (shouldSync && versions) {
          const latestId = versions[0]?.id ?? null;
          setExpectedRevisionId(latestId);
          setLatestVersionNumber(versions[0]?.versionNumber ?? null);
          expectedRevisionIdRef.current = latestId;
          const pushedId = currentChapter?.lastSubmittedVersionId;
          if (pushedId) {
            const pushed = versions.find((v) => v.id === pushedId);
            setHasUnpushedChanges(
              !!pushed && !!versions[0] && versions[0].contentHash !== pushed.contentHash,
            );
          } else {
            setHasUnpushedChanges(false);
          }
        }
        setDrawerRefreshTick((n) => n + 1);

        if (!shouldSync) return;

        setConcurrencyError(null);
        clearAutosaveTimer();
        autosaveGenRef.current += 1;
        autosavePausedByConflictRef.current = false;
        lastAutosavedPagesJsonRef.current = null;
        setAutosaveStatus({ kind: 'idle' });
        setUnsavedDraftSubmitError(null);

        let loadedPages: PageDto[] = [];
        let loadedPanels: PanelDto[] = [];
        try {
          const pList = (await pageService.getPagesByChapter(chapId)) || [];
          loadedPages = pList;
          if (pList.length > 0) {
            const panelsByPages = await Promise.all(
              pList.map((page) => panelService.getPanelsByPage(page.id).catch(() => [])),
            );
            panelsByPages.forEach((list, idx) => {
              list.forEach((p) => {
                (p as any).pageNumber = pList[idx].pageNumber;
                loadedPanels.push(p);
              });
            });
          }
        } catch {
          loadedPages = [];
          loadedPanels = [];
        }

        let loadedScriptLines: ChapterScriptLineDto[] = [];
        try {
          loadedScriptLines = await scriptLineService.getChapterScriptLines(chapId);
        } catch {
          loadedScriptLines = [];
        }

        if (workingCopy && Array.isArray(workingCopy.rows)) {
          const applied = mergeWorkingCopyIntoState(
            chapId,
            workingCopy,
            loadedPages,
            loadedPanels,
            loadedScriptLines,
          );
          setChapterPages(applied.pages);
          setChapterPanels(applied.panels);
          setChapterScriptLines(applied.scriptLines);
        } else {
          setChapterPages(loadedPages);
          setChapterPanels(loadedPanels);
          setChapterScriptLines(loadedScriptLines);
        }

        flowDirtyRef.current = false;
        setWorkingCopySyncTick((n) => n + 1);
        void loadChapterCast(chapId);
        void loadConsistencyFindings(chapId);

        if (currentChapter?.status === 'InProduction' && assignmentService?.getTaskGrid) {
          void assignmentService
            .getTaskGrid(chapId)
            .then((grid) => {
              const startedIds = new Set(
                (grid?.tasks ?? [])
                  .filter(
                    (tk) =>
                      tk.pageId &&
                      tk.status !== 'Unassigned' &&
                      tk.status !== 'Assigned' &&
                      tk.status !== 'Cancelled',
                  )
                  .map((tk) => tk.pageId!),
              );
              const nums = loadedPages
                .filter((pg) => startedIds.has(pg.id))
                .map((pg) => pg.pageNumber)
                .sort((a, b) => a - b);
              setProtectedPageNumbers(nums);
            })
            .catch(() => setProtectedPageNumbers([]));
        } else {
          setProtectedPageNumbers([]);
        }
      })().finally(() => {
        if (reloadInFlightRef.current?.chapterId === chapId) {
          reloadInFlightRef.current = null;
        }
      });

      reloadInFlightRef.current = { chapterId: chapId, promise: run };
      return run;
    },
    [
      clearAutosaveTimer,
      currentChapter?.status,
      currentChapter?.lastSubmittedVersionId,
      refreshChapterDetail,
      loadChapterCast,
      loadConsistencyFindings,
    ],
  );

  // Khôi phục / chấp nhận AI vừa tạo ScriptVersion mới. Đang có chữ chưa lưu thì KHÔNG đè (quy tắc 9): giữ nguyên editor
  // và expectedRevisionId cũ, hiện banner 409 để người dùng tự bấm "Tải lại bản mới nhất" (có hỏi xác nhận).
  const reloadAfterExternalChange = useCallback(
    async (chapId: string) => {
      const dirty = flowDirtyRef.current;
      // Báo trước khi tải: dù tải lại lỗi, người dùng vẫn biết bản trên server đã đổi
      if (dirty) {
        setConcurrencyError(t('scriptStudio.save.conflict'));
      }
      await reloadScriptWorkingCopy(chapId, { forceEditorSync: !dirty });
    },
    [reloadScriptWorkingCopy, t],
  );

  useEffect(() => {
    const chapId = currentChapter?.id;
    if (!chapId) return;
    const onWorkingCopyChanged = (e: Event) => {
      const detail = (e as CustomEvent<ScriptWorkingCopyChangedDetail>).detail;
      if (!detail || detail.chapterId !== chapId) return;
      void reloadAfterExternalChange(chapId);
    };
    window.addEventListener(SCRIPT_WORKING_COPY_CHANGED_EVENT, onWorkingCopyChanged);
    return () => {
      window.removeEventListener(SCRIPT_WORKING_COPY_CHANGED_EVENT, onWorkingCopyChanged);
    };
  }, [currentChapter?.id, reloadAfterExternalChange]);

  const handleScriptRestored = useCallback(
    async (res: SaveChapterScriptResult, fromVersionNumber: number) => {
      if (!currentChapter?.id) return;
      await reloadAfterExternalChange(currentChapter.id);
      const warningSuffix =
        res.warnings && res.warnings.length > 0 ? ` (${res.warnings.join(' · ')})` : '';
      notify(
        t('scriptStudio.versions.restoredToastTitle'),
        `${t('scriptStudio.versions.restoredToastBody', {
          from: fromVersionNumber,
          to: res.versionNumber,
        })}${warningSuffix}`,
      );
    },
    [currentChapter?.id, reloadAfterExternalChange, notify, t],
  );

  const handleReloadLatestWorkingCopy = useCallback(async () => {
    if (!currentChapter?.id) return;
    if (flowDirtyRef.current) {
      const accepted = await confirm({
        title: t('scriptStudio.save.reloadConfirmTitle'),
        description: t('scriptStudio.save.reloadConfirmBody'),
        confirmText: t('scriptStudio.save.reloadConfirmBtn'),
        cancelText: t('scriptStudio.save.keepEditingBtn'),
        variant: 'warning',
      });
      if (!accepted) return;
    }
    await reloadScriptWorkingCopy(currentChapter.id, { forceEditorSync: true });
  }, [currentChapter?.id, confirm, reloadScriptWorkingCopy, t]);

  const handleAiReload = async (acceptedKind?: AiSuggestionKind) => {
    if (!currentChapter?.id) return;
    if (createsScriptVersionOnAccept(acceptedKind)) {
      await reloadAfterExternalChange(currentChapter.id);
      return;
    }
    await reloadScriptWorkingCopy(currentChapter.id, { forceEditorSync: !flowDirtyRef.current });
  };

  return {
    reloadScriptWorkingCopy,
    handleScriptRestored,
    handleReloadLatestWorkingCopy,
    handleAiReload,
  };
}

export type ScriptReload = ReturnType<typeof useScriptReload>;
