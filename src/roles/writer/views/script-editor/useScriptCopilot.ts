import { useState, useEffect, useMemo } from 'react';
import {
  aiAgentsService,
  isBibleStaleAiConflict,
  type AiSuggestionDto,
  type NextLineKind,
  type NextLineSuggestion,
} from '@/services/aiAgents.service';
import { type AiScriptDraftContext } from '@/shared/features/ai-agents/AiAssistPanel';
import { toAiReadingDirection } from '@/shared/features/ai-agents/aiViewUtils';
import { BibleEntryDto } from '@/services/bible.service';
import type { ChapterScriptInfo } from './useChapterScriptInfo';
import type { ScriptPages } from './useScriptPages';
import type { ScriptCast } from './useScriptCast';
import type { ScriptDraft } from './useScriptDraft';
import type { ScriptReload } from './useScriptReload';

/**
 * Trả về tên kèm nhãn biến thể hoặc phụ đề để phân biệt các phiên bản nhân vật.
 */
const getBibleEntryNameWithStage = (entry?: BibleEntryDto | null): string => {
  if (!entry) return '';
  const variant = entry.effectiveRevision?.stageName?.trim() || entry.subtitle?.trim();
  return variant ? `${entry.name} (${variant})` : entry.name;
};

export function useScriptCopilot(
  chapter: ChapterScriptInfo,
  pages: ScriptPages,
  cast: ScriptCast,
  draft: ScriptDraft,
  reload: ScriptReload,
) {
  const {
    t,
    seriesId,
    currentChapter,
    setCurrentChapter,
    setActiveRightDrawer,
    seriesDetail,
    notify,
  } = chapter;
  const { chapterPages, chapterScriptLines } = pages;
  const { characters, allBibleEntries } = cast;
  const { setConcurrencyError } = draft;
  const { handleAiReload } = reload;

  // Copilot viết lại 1 dòng thoại (writer.rewrite) hoặc gợi ý dòng tiếp theo (writer.next_line)
  const [rewritingLineId, setRewritingLineId] = useState<string | null>(null);
  const [runningNextLineKind, setRunningNextLineKind] = useState<NextLineKind | null>(null);
  const [decidingLineId, setDecidingLineId] = useState<string | null>(null);
  const [activeCopilotLineId, setActiveCopilotLineId] = useState<string | null>(null);
  const [lineCopilotSuggestions, setLineCopilotSuggestions] = useState<
    Record<string, AiSuggestionDto>
  >({});
  const [lineCopilotErrors, setLineCopilotErrors] = useState<Record<string, string>>({});
  const [lineCopilotRerunable, setLineCopilotRerunable] = useState<Record<string, boolean>>({});
  const [aiScriptPreview, setAiScriptPreview] = useState<AiSuggestionDto | null>(null);

  useEffect(() => {
    setLineCopilotSuggestions({});
    setLineCopilotErrors({});
    setLineCopilotRerunable({});
    setActiveCopilotLineId(null);
    setRunningNextLineKind(null);
  }, [currentChapter?.id]);

  const handleRewriteLineById = async (lineId: string, revisionOfSuggestionId?: string) => {
    const effectiveSeriesId = seriesId || currentChapter?.seriesId;
    if (!effectiveSeriesId || !lineId) return;
    setRewritingLineId(lineId);
    setActiveCopilotLineId(lineId);
    setLineCopilotErrors((prev) => {
      const next = { ...prev };
      delete next[lineId];
      return next;
    });
    setLineCopilotRerunable((prev) => {
      if (!prev[lineId]) return prev;
      const next = { ...prev };
      delete next[lineId];
      return next;
    });
    try {
      const sug = await aiAgentsService.runCopilot(effectiveSeriesId, {
        task: 'writer.rewrite',
        lineId,
        ...(revisionOfSuggestionId ? { revisionOfSuggestionId } : {}),
      });
      setLineCopilotSuggestions((prev) => ({ ...prev, [lineId]: sug }));
    } catch (err: any) {
      const msg = err?.message || t('writer.scriptEditor.aiCopilotFallback');
      setLineCopilotErrors((prev) => ({ ...prev, [lineId]: msg }));
      notify(t('writer.scriptEditor.aiCopilotErrorTitle'), msg);
      if (err?.status === 409) {
        setConcurrencyError(msg);
        await handleAiReload();
      }
    } finally {
      setRewritingLineId((cur) => (cur === lineId ? null : cur));
    }
  };

  const handleRunNextLine = async ({
    kind,
    afterLineId,
    speaker,
    revisionOfSuggestionId,
  }: {
    kind: NextLineKind;
    afterLineId: string | null;
    speaker?: string | null;
    revisionOfSuggestionId?: string;
  }) => {
    const effectiveSeriesId = seriesId || currentChapter?.seriesId;
    const chapterId = currentChapter?.id;
    if (!effectiveSeriesId || !chapterId) return;
    const slotKey = afterLineId || `chapter-end:${chapterId}`;
    setRunningNextLineKind(kind);
    setActiveCopilotLineId(slotKey);
    setLineCopilotErrors((prev) => {
      const next = { ...prev };
      delete next[slotKey];
      return next;
    });
    setLineCopilotRerunable((prev) => {
      if (!prev[slotKey]) return prev;
      const next = { ...prev };
      delete next[slotKey];
      return next;
    });
    try {
      const sug = await aiAgentsService.runNextLine(effectiveSeriesId, {
        chapterId,
        kind,
        afterLineId,
        ...(speaker ? { speaker } : {}),
        ...(revisionOfSuggestionId ? { revisionOfSuggestionId } : {}),
      });
      setLineCopilotSuggestions((prev) => ({ ...prev, [slotKey]: sug }));
    } catch (err: any) {
      const msg = err?.message || t('writer.scriptEditor.aiCopilotFallback');
      setLineCopilotErrors((prev) => ({ ...prev, [slotKey]: msg }));
      notify(t('writer.scriptEditor.aiCopilotErrorTitle'), msg);
      if (err?.status === 409) {
        setConcurrencyError(msg);
        await handleAiReload();
      }
    } finally {
      setRunningNextLineKind(null);
    }
  };

  const handleDecideLineCopilot = async (
    lineId: string,
    suggestion: AiSuggestionDto,
    decision: 'accept' | 'reject' | 'request-changes',
    reason?: string,
  ) => {
    const effectiveSeriesId = seriesId || currentChapter?.seriesId;
    if (!effectiveSeriesId || !currentChapter) return;
    setDecidingLineId(lineId);
    setLineCopilotErrors((prev) => {
      const next = { ...prev };
      delete next[lineId];
      return next;
    });
    setLineCopilotRerunable((prev) => {
      if (!prev[lineId]) return prev;
      const next = { ...prev };
      delete next[lineId];
      return next;
    });
    try {
      const res = await aiAgentsService.review(effectiveSeriesId, suggestion.id, decision, {
        ...(reason ? { reason } : {}),
        chapterVersion: currentChapter.versionVector,
      });
      if (decision === 'accept') {
        setCurrentChapter((prev) => (prev ? { ...prev, versionVector: res.chapterVersion } : prev));
        setLineCopilotSuggestions((prev) => {
          const next = { ...prev };
          delete next[lineId];
          return next;
        });
        await handleAiReload(suggestion.kind);
      } else {
        setLineCopilotSuggestions((prev) => ({
          ...prev,
          [lineId]: {
            ...suggestion,
            status: res.status,
            canDecide: false,
            canAccept: false,
          },
        }));
        // "Yêu cầu sửa": chạy lại AI với lý do của người duyệt (BE ghép lý do vào đầu vào, BR-02)
        if (decision === 'request-changes') {
          if (suggestion.kind === 'LineRewrite') {
            await handleRewriteLineById(lineId, suggestion.id);
          } else if (suggestion.kind === 'ScriptLineInsert') {
            const p = suggestion.payload as unknown as NextLineSuggestion;
            await handleRunNextLine({
              kind: p.kind as NextLineKind,
              afterLineId: p.afterLineId ?? null,
              speaker: p.speaker ?? null,
              revisionOfSuggestionId: suggestion.id,
            });
          }
        }
      }
    } catch (err: any) {
      const msg = err?.message || t('writer.scriptEditor.aiDecisionFallback');
      setLineCopilotErrors((prev) => ({ ...prev, [lineId]: msg }));
      if (decision === 'accept' && isBibleStaleAiConflict(err)) {
        setLineCopilotRerunable((prev) => ({ ...prev, [lineId]: true }));
      }
      notify(t('writer.scriptEditor.aiDecisionErrorTitle'), msg);
      if (err?.status === 409 || err?.code === 'CONFLICT') {
        setConcurrencyError(msg);
        await handleAiReload();
      }
    } finally {
      setDecidingLineId((cur) => (cur === lineId ? null : cur));
    }
  };

  const handleRerunLineCopilot = async (slotKey: string) => {
    const sug = lineCopilotSuggestions[slotKey];
    if (!sug) return;
    setConcurrencyError(null);
    if (sug.kind === 'LineRewrite') {
      await handleRewriteLineById(slotKey);
    } else if (sug.kind === 'ScriptLineInsert') {
      const p = sug.payload as unknown as NextLineSuggestion;
      await handleRunNextLine({
        kind: p.kind as NextLineKind,
        afterLineId: p.afterLineId ?? null,
        speaker: p.speaker ?? null,
      });
    }
  };

  const scriptHasPanels = useMemo(
    () => chapterScriptLines.some((l) => !!l.panelId) || chapterPages.length > 0,
    [chapterScriptLines, chapterPages.length],
  );

  const pendingLineRewrite = activeCopilotLineId
    ? lineCopilotSuggestions[activeCopilotLineId]
    : null;
  const scriptPreviewSuggestion =
    aiScriptPreview ?? (pendingLineRewrite?.status === 'Pending' ? pendingLineRewrite : null);

  const aiReadingDirection = toAiReadingDirection(seriesDetail?.readingDirection);
  const aiNameById = Object.fromEntries(
    allBibleEntries.map((e) => [e.id, getBibleEntryNameWithStage(e)]),
  );
  const scriptAiContext = useMemo<AiScriptDraftContext | undefined>(() => {
    if (!currentChapter) return undefined;
    return {
      hasStoryArc: seriesDetail ? Boolean(seriesDetail.storyArc?.trim()) : undefined,
      hasChapterOutline: currentChapter ? Boolean(currentChapter.outline?.trim()) : undefined,
      chapterOutline: currentChapter?.outline?.trim() || '',
      bibleEntryCount: allBibleEntries.filter((e) => e.isActive !== false).length,
      scriptLineCount: chapterScriptLines.length,
      linkedPanelLineCount: chapterScriptLines.filter((l) => l.panelId != null && l.panelId !== '')
        .length,
      bibleCharacters: characters
        .filter((c) => c.isActive !== false)
        .map((c) => ({ id: c.id, name: getBibleEntryNameWithStage(c) })),
      onOpenBible: () => setActiveRightDrawer('bible'),
      onOpenStoryboard: () => setActiveRightDrawer('ai-storyboard'),
    };
  }, [
    chapterScriptLines,
    seriesDetail,
    currentChapter,
    allBibleEntries,
    characters,
    setActiveRightDrawer,
  ]);

  return {
    rewritingLineId,
    runningNextLineKind,
    decidingLineId,
    activeCopilotLineId,
    lineCopilotSuggestions,
    lineCopilotErrors,
    lineCopilotRerunable,
    setAiScriptPreview,
    handleRewriteLineById,
    handleRunNextLine,
    handleDecideLineCopilot,
    handleRerunLineCopilot,
    scriptHasPanels,
    scriptPreviewSuggestion,
    aiReadingDirection,
    aiNameById,
    scriptAiContext,
  };
}

export type ScriptCopilot = ReturnType<typeof useScriptCopilot>;
