import { useState, useCallback } from 'react';
import { scriptLineService, type ChapterScriptLineDto } from '@/services/scriptLine.service';
import { pageService, PageDto } from '@/services/page.service';
import { panelService } from '@/services/panel.service';
import { PanelDto } from '@/types/pipeline';

export function useScriptPages() {
  const [chapterPages, setChapterPages] = useState<PageDto[]>([]);
  const [chapterPanels, setChapterPanels] = useState<PanelDto[]>([]);

  const [chapterScriptLines, setChapterScriptLines] = useState<ChapterScriptLineDto[]>([]);

  // V2.5: Đồng bộ kịch bản từ Screenplay Flow Editor (TipTap) lên Backend khi bấm Lưu (Explicit Commit)
  const fetchPagesAndPanels = useCallback(
    async (chapId: string): Promise<{ pages: PageDto[]; panels: PanelDto[] }> => {
      try {
        const pages = await pageService.getPagesByChapter(chapId);
        if (!pages || pages.length === 0) {
          return { pages: [], panels: [] };
        }
        const panelsByPages = await Promise.all(
          pages.map((page) => panelService.getPanelsByPage(page.id).catch(() => [])),
        );
        const allPanels: PanelDto[] = [];
        panelsByPages.forEach((list, idx) => {
          list.forEach((p) => {
            (p as any).pageNumber = pages[idx].pageNumber;
            allPanels.push(p);
          });
        });
        return { pages, panels: allPanels };
      } catch {
        return { pages: [], panels: [] };
      }
    },
    [],
  );

  const fetchScriptLines = useCallback(async (chapId: string): Promise<ChapterScriptLineDto[]> => {
    try {
      return await scriptLineService.getChapterScriptLines(chapId);
    } catch {
      return [];
    }
  }, []);

  const loadPagesAndPanels = useCallback(
    async (chapId: string): Promise<PanelDto[]> => {
      const res = await fetchPagesAndPanels(chapId);
      setChapterPages(res.pages);
      setChapterPanels(res.panels);
      return res.panels;
    },
    [fetchPagesAndPanels],
  );

  return {
    chapterPages,
    setChapterPages,
    chapterPanels,
    setChapterPanels,
    chapterScriptLines,
    setChapterScriptLines,
    fetchPagesAndPanels,
    fetchScriptLines,
  };
}

export type ScriptPages = ReturnType<typeof useScriptPages>;
