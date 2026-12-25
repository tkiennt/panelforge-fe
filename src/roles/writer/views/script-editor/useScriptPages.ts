import { useState, useCallback, useRef } from 'react';
import { scriptLineService, type ChapterScriptLineDto } from '@/services/scriptLine.service';
import { pageService, PageDto } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { PanelDto } from '@/types/pipeline';

export interface ScriptContent {
  pages: PageDto[];
  panels: PanelDto[];
  lines: ChapterScriptLineDto[];
}

/**
 * Only `ready` content may be written back: the server deletes every page, panel and line missing from a save.
 * `failed` = nothing to show; `stale` = a reload failed, the editor still holds the previous text.
 */
export type ScriptContentState = 'loading' | 'ready' | 'failed' | 'stale';

async function requestContent(chapterId: string): Promise<ScriptContent> {
  const [{ pages, panels }, lines] = await Promise.all([
    (async () => {
      const pages = await pageService.fetchPagesByChapter(chapterId);
      const byPage = await Promise.all(pages.map((page) => panelService.getPanelsByPage(page.id)));
      const panels = byPage.flatMap((list, idx) =>
        list.map((panel) => Object.assign(panel, { pageNumber: pages[idx].pageNumber })),
      );
      return { pages, panels };
    })(),
    scriptLineService.getChapterScriptLines(chapterId),
  ]);
  return { pages, panels, lines };
}

export function useScriptPages() {
  const [chapterPages, setChapterPages] = useState<PageDto[]>([]);
  const [chapterPanels, setChapterPanels] = useState<PanelDto[]>([]);
  const [chapterScriptLines, setChapterScriptLines] = useState<ChapterScriptLineDto[]>([]);

  const [content, setContent] = useState<{ chapterId: string | null; state: ScriptContentState }>({
    chapterId: null,
    state: 'loading',
  });
  // Autosave timers and key handlers outlive a render, so they read the ref.
  const contentRef = useRef(content);
  const loadSeqRef = useRef(0);

  const updateContent = useCallback((next: typeof content) => {
    contentRef.current = next;
    setContent(next);
  }, []);

  const applyContent = useCallback(
    (chapterId: string, next: ScriptContent) => {
      // The Writer may have opened another chapter while the caller was still awaiting something else.
      if (contentRef.current.chapterId !== chapterId) return;
      setChapterPages(next.pages);
      setChapterPanels(next.panels);
      setChapterScriptLines(next.lines);
      updateContent({ chapterId, state: 'ready' });
    },
    [updateContent],
  );

  /** Makes this the open chapter and drops the previous chapter's text. */
  const openContent = useCallback(
    (chapterId: string | null) => {
      if (contentRef.current.chapterId === chapterId) return;
      loadSeqRef.current += 1;
      setChapterPages([]);
      setChapterPanels([]);
      setChapterScriptLines([]);
      updateContent({ chapterId, state: 'loading' });
    },
    [updateContent],
  );

  /**
   * Null = nothing to apply: the load failed (the chapter is now `failed` or `stale`), or a newer load took over.
   */
  const fetchContent = useCallback(
    async (chapterId: string): Promise<ScriptContent | null> => {
      if (contentRef.current.chapterId !== chapterId) return null;
      const seq = ++loadSeqRef.current;
      try {
        const loaded = await requestContent(chapterId);
        return seq === loadSeqRef.current ? loaded : null;
      } catch (err) {
        if (seq !== loadSeqRef.current) return null;
        console.error('Lỗi tải kịch bản và cấu trúc khung:', err);
        const { state } = contentRef.current;
        const hasText = state === 'ready' || state === 'stale';
        updateContent({ chapterId, state: hasText ? 'stale' : 'failed' });
        return null;
      }
    },
    [updateContent],
  );

  const getContentState = useCallback(
    (chapterId: string | undefined): ScriptContentState =>
      contentRef.current.chapterId === chapterId ? contentRef.current.state : 'loading',
    [],
  );

  return {
    chapterPages,
    chapterPanels,
    chapterScriptLines,
    content,
    getContentState,
    openContent,
    fetchContent,
    applyContent,
  };
}

export type ScriptPages = ReturnType<typeof useScriptPages>;
