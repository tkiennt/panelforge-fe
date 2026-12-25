import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { chapterCastService } from '@/services/chapterCast.service';
import { PanelDto } from '@/types/pipeline';
import { bibleService, BibleEntryDto } from '@/services/bible.service';
import { buildBibleUrl } from '@/app/routePaths';
import type { NewEraFormValues } from '../../components/script/NewEraForm';
import {
  applyPanelStage,
  labelPanelCast,
  listPanelTargets,
  panelStageKey,
  readPanelCast,
  type PanelStageCast,
} from '../../components/script/chapterCastStage';
import type { ChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptPages } from './useScriptPages';

export function useScriptCast(chapter: ChapterScriptInfo, pages: ScriptPages) {
  const {
    t,
    workspaceId,
    seriesId,
    navigate,
    normRole,
    effectiveRole,
    currentChapter,
    isChapterLocked,
    canEditScript,
    chapterCast,
    loadChapterCast,
    notify,
  } = chapter;
  const { chapterPages, chapterPanels } = pages;

  const [characters, setCharacters] = useState<BibleEntryDto[]>([]);
  const [allBibleEntries, setAllBibleEntries] = useState<BibleEntryDto[]>([]);
  const [bibleLoaded, setBibleLoaded] = useState(false);

  const [isPanelStageModalOpen, setIsPanelStageModalOpen] = useState(false);
  const [cursorPanel, setCursorPanel] = useState<{
    pageNumber: number;
    panelNumber: number;
  } | null>(null);
  const [activePanelJump, setActivePanelJump] = useState<{
    pageNumber?: number | null;
    panelNumber?: number | null;
  } | null>(null);
  const setPanelStageRef = useRef<
    | ((pageNumber: number, panelNumber: number, castRevisions: PanelStageCast[] | null) => void)
    | null
  >(null);
  // Bản theo Panel đã đặt nhưng chưa lưu (key "trang.panel"); bỏ khi nạp lại Panel từ máy chủ.
  const [panelStageOverrides, setPanelStageOverrides] = useState<Record<string, PanelStageCast[]>>(
    {},
  );
  const registerSetPanelStage = useCallback(
    (
      fn:
        | ((
            pageNumber: number,
            panelNumber: number,
            castRevisions: PanelStageCast[] | null,
          ) => void)
        | null,
    ) => {
      setPanelStageRef.current = fn;
    },
    [],
  );

  const refreshBible = useCallback(async () => {
    if (!seriesId) return;
    try {
      const bibleRes = await bibleService.getSeriesBible(seriesId);
      if (bibleRes && bibleRes.entries) {
        setAllBibleEntries(bibleRes.entries);
        setBibleLoaded(true);
        const charList = bibleRes.entries.filter(
          (e) => String(e.category) === 'Character' || e.category === 0,
        );
        setCharacters(charList);
      }
    } catch (err) {
      console.warn('Lỗi tải lại Series Bible:', err);
    }
  }, [seriesId]);

  const formatScriptWarning = useCallback(
    (rawWarning: string): string => {
      const trimmed = rawWarning.trim();
      const prefixMatch = trimmed.match(/^Series Bible chưa hoàn thành:\s*(.+)$/i);
      if (prefixMatch) {
        const names = prefixMatch[1]
          .split(';')
          .map((part) => part.trim().split(':')[0]?.trim())
          .filter(Boolean);
        if (names.length > 0) {
          const shown = names.slice(0, 3).join(', ');
          return names.length > 3
            ? t('scriptStudio.save.biblePendingSummaryMore', {
                names: shown,
                count: names.length - 3,
              })
            : t('scriptStudio.save.biblePendingSummary', { names: shown });
        }
      }
      return trimmed.length > 110 ? `${trimmed.slice(0, 107).trimEnd()}…` : trimmed;
    },
    [t],
  );

  // Q23 điểm 6: xem trước chương sau kế thừa và cảnh báo chương đã đóng băng, trước khi Writer xác nhận đổi bản.
  const handlePreviewChapterRevision = useCallback(
    async (entryId: string, revisionId: string | null) => {
      if (!currentChapter?.id) return null;
      try {
        return await chapterCastService.previewChapterCastRevision(
          currentChapter.id,
          entryId,
          revisionId,
        );
      } catch (err: any) {
        notify(
          t('production.cast.revisionPreviewFailed', 'Không xem trước được thay đổi bản'),
          err?.response?.data?.error ?? err?.response?.data?.message ?? err?.message ?? '',
        );
        return null;
      }
    },
    [currentChapter?.id, notify, t],
  );

  // Q18/Q23: Writer đổi bản tạo hình của chương hoặc về bản kế thừa (revisionId = null).
  const handleChangeChapterRevision = useCallback(
    async (entryId: string, revisionId: string | null) => {
      if (!currentChapter?.id) return null;
      try {
        const res = await chapterCastService.setChapterCastRevision(
          currentChapter.id,
          entryId,
          revisionId,
        );
        notify(
          revisionId
            ? t('production.cast.revisionChanged', 'Đã đổi bản tạo hình cho chương')
            : t('production.cast.revisionReset', 'Đã đưa về bản kế thừa'),
          '',
        );
        await loadChapterCast(currentChapter.id);
        return res;
      } catch (err: any) {
        notify(
          t('production.cast.revisionChangeFailed', 'Đổi bản tạo hình thất bại'),
          err?.response?.data?.message ?? err?.message ?? '',
        );
        return null;
      }
    },
    [currentChapter?.id, loadChapterCast, notify, t],
  );

  const handleCreateChapterEra = useCallback(
    async (entryId: string, values: NewEraFormValues) => {
      const currentSeriesId = seriesId || currentChapter?.seriesId;
      if (!currentSeriesId || !currentChapter?.id) return;
      await bibleService.createVariant(currentSeriesId, entryId, {
        ...values,
        ...(values.artistNotes ? { description: values.artistNotes } : {}),
        chapterId: currentChapter.id,
        bindTo: 'chapter',
      });
      await loadChapterCast(currentChapter.id);
    },
    [seriesId, currentChapter?.seriesId, currentChapter?.id, loadChapterCast],
  );

  const handleCreatePanelEra = useCallback(
    async (entryId: string, values: NewEraFormValues) => {
      const currentSeriesId = seriesId || currentChapter?.seriesId;
      if (!currentSeriesId || !currentChapter?.id) {
        throw new Error(t('production.cast.newEraCreateFailed', 'Không thể tạo thời kỳ mới.'));
      }
      const revision = await bibleService.createVariant(currentSeriesId, entryId, {
        ...values,
        ...(values.artistNotes ? { description: values.artistNotes } : {}),
        chapterId: currentChapter.id,
        bindTo: 'panel',
      });
      await loadChapterCast(currentChapter.id);
      return revision;
    },
    [seriesId, currentChapter?.seriesId, currentChapter?.id, loadChapterCast, t],
  );

  // Q5 / Q23: chỉ Writer, khi kịch bản chưa Frozen và chương chưa khoá, mới đổi bản chương và giai đoạn Panel.
  const canEditCast =
    (normRole === 'WRITER' || effectiveRole === 'WRITER') && canEditScript && !isChapterLocked;

  useEffect(() => {
    setPanelStageOverrides({});
  }, [chapterPanels]);

  // Nhãn thời kỳ theo Panel: ưu tiên bản vừa đặt chưa lưu (panelStageOverrides), sau đó lấy từ panel.castRevisions hoặc chapterCast.entities[].panelRevisions.
  const serverPanelCastFor = useCallback(
    (panel: PanelDto | undefined, pageNumber: number): PanelStageCast[] => {
      if (!panel) return [];
      const fromPanel = readPanelCast(panel);
      if (fromPanel.length > 0) return labelPanelCast(fromPanel, chapterCast);
      const fromCast: PanelStageCast[] = [];
      for (const ent of chapterCast?.entities ?? []) {
        const match = ent.panelRevisions?.find(
          (pr) =>
            pr.panelId === panel.id ||
            (pageNumber > 0 &&
              pr.pageNumber === pageNumber &&
              pr.panelNumber === panel.panelNumber),
        );
        if (match) {
          fromCast.push({
            bibleEntryId: ent.bibleEntryId,
            revisionId: match.revisionId,
            entryName: ent.name,
            variantLabel: match.variantLabel ?? undefined,
            versionNumber: match.versionNumber,
            status: match.status,
          });
        }
      }
      return fromCast;
    },
    [chapterCast],
  );

  const flowPanels = useMemo(
    () =>
      chapterPanels.map((panel) => {
        const pageNumber =
          (panel as { pageNumber?: number }).pageNumber ??
          chapterPages.find((pg) => pg.id === panel.pageId)?.pageNumber ??
          0;
        const key = pageNumber > 0 ? panelStageKey(pageNumber, panel.panelNumber) : '';
        const cast =
          key && panelStageOverrides[key]
            ? panelStageOverrides[key]
            : serverPanelCastFor(panel, pageNumber);
        return cast.length > 0
          ? ({ ...panel, castRevisions: labelPanelCast(cast, chapterCast) } as PanelDto)
          : panel;
      }),
    [chapterPanels, chapterPages, chapterCast, panelStageOverrides, serverPanelCastFor],
  );

  const panelStageTargets = useMemo(
    () => listPanelTargets(chapterPages, chapterPanels),
    [chapterPages, chapterPanels],
  );

  const currentPanelStages = useCallback(
    (key: string): PanelStageCast[] => {
      if (panelStageOverrides[key]) return panelStageOverrides[key];
      const target = panelStageTargets.find((p) => p.key === key);
      if (!target) return [];
      const pageIds = new Set(
        chapterPages.filter((pg) => pg.pageNumber === target.pageNumber).map((pg) => pg.id),
      );
      const panel = chapterPanels.find(
        (p) =>
          p.panelNumber === target.panelNumber &&
          ((p as { pageNumber?: number }).pageNumber === target.pageNumber ||
            pageIds.has(p.pageId)),
      );
      return serverPanelCastFor(panel, target.pageNumber);
    },
    [panelStageOverrides, panelStageTargets, chapterPages, chapterPanels, serverPanelCastFor],
  );

  const handleApplyPanelStage = useCallback(
    (keys: string[], entryId: string, revisionId: string | null, createdStage?: PanelStageCast) => {
      const setStage = setPanelStageRef.current;
      if (!setStage) return;
      const next: Record<string, PanelStageCast[]> = {};
      for (const key of keys) {
        const target = panelStageTargets.find((p) => p.key === key);
        if (!target) continue;
        const updated = labelPanelCast(
          applyPanelStage(
            currentPanelStages(key),
            revisionId
              ? (createdStage ?? { bibleEntryId: entryId, revisionId })
              : { bibleEntryId: entryId, revisionId: null },
          ),
          chapterCast,
        );
        setStage(target.pageNumber, target.panelNumber, updated);
        next[panelStageKey(target.pageNumber, target.panelNumber)] = updated;
      }
      setPanelStageOverrides((prev) => ({ ...prev, ...next }));
    },
    [panelStageTargets, currentPanelStages, chapterCast],
  );

  const handleCreateStubEntity = useCallback(
    async (name: string) => {
      if (!seriesId) return;
      try {
        const created = await bibleService.createBibleEntry(seriesId, {
          name,
          code: name.toUpperCase().replace(/\s+/g, '_').slice(0, 15),
          category: 'Character',
          description: t('writer.scriptEditor.stubAutoDesc'),
          priority: 'Standard',
          variantLabel: t('writer.scriptEditor.defaultVariantLabel'),
        });
        setAllBibleEntries((prev) => [...prev, created]);
        setCharacters((prev) => [...prev, created]);
        notify(
          t('writer.scriptEditor.stubCreatedTitle'),
          t('writer.scriptEditor.stubCreatedDesc', { name }),
        );
      } catch (err: any) {
        console.error('Lỗi tự sinh Stub Entity:', err);
      }
    },
    [seriesId, notify, t],
  );

  const handleOpenInBible = useCallback(
    (codeOrId: string) => {
      if (workspaceId && seriesId) {
        navigate(buildBibleUrl(workspaceId, seriesId, { search: codeOrId }));
      }
    },
    [workspaceId, seriesId, navigate],
  );

  const handleOpenInArtistDesk = useCallback(
    (pageNumber?: number) => {
      if (workspaceId && seriesId && currentChapter?.id) {
        navigate(
          `/workspaces/${workspaceId}/series/${seriesId}/artist/desk?chapterId=${currentChapter.id}${pageNumber ? `&page=${pageNumber}` : ''}`,
        );
      }
    },
    [workspaceId, seriesId, currentChapter, navigate],
  );

  const handleCreateInBible = useCallback(
    (tempCode: string) => {
      if (workspaceId && seriesId) {
        navigate(buildBibleUrl(workspaceId, seriesId, { search: tempCode }));
      }
    },
    [workspaceId, seriesId, navigate],
  );

  return {
    characters,
    setCharacters,
    allBibleEntries,
    setAllBibleEntries,
    bibleLoaded,
    setBibleLoaded,
    isPanelStageModalOpen,
    setIsPanelStageModalOpen,
    cursorPanel,
    setCursorPanel,
    activePanelJump,
    setActivePanelJump,
    panelStageOverrides,
    registerSetPanelStage,
    formatScriptWarning,
    handlePreviewChapterRevision,
    handleChangeChapterRevision,
    handleCreateChapterEra,
    handleCreatePanelEra,
    canEditCast,
    flowPanels,
    panelStageTargets,
    currentPanelStages,
    handleApplyPanelStage,
  };
}

export type ScriptCast = ReturnType<typeof useScriptCast>;
