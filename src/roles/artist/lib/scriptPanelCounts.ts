import type {
  ScriptTreePage,
  ScriptVersionDetailDto,
  ScriptVersionRow,
} from '@/services/chapter.service';

export type ScriptVersionTreeInput =
  | ScriptTreePage[]
  | { pages?: ScriptTreePage[] | null }
  | ScriptVersionDetailDto
  | { rows?: ScriptVersionRow[] | null }
  | ScriptVersionRow[]
  | null
  | undefined;

/**
 * Pure function: calculates expected panel count per page from a frozen script version tree or rows.
 * Returns Record<pageNumber, panelCount>.
 */
export function scriptPanelCounts(input: ScriptVersionTreeInput): Record<number, number> {
  const result: Record<number, number> = {};
  if (!input) return result;

  // Case 1: ScriptTreePage[] or { pages: ScriptTreePage[] }
  const pages = Array.isArray(input)
    ? input
    : typeof input === 'object' && 'pages' in input && Array.isArray((input as any).pages)
      ? (input as any).pages
      : null;

  if (pages && pages.length > 0 && ('panels' in pages[0] || 'number' in pages[0])) {
    for (const page of pages) {
      if (typeof page?.number === 'number' && page.number > 0) {
        const count = Array.isArray(page.panels) ? page.panels.length : 0;
        result[page.number] = count;
      }
    }
    return result;
  }

  // Case 2: ScriptVersionDetailDto or { rows: ScriptVersionRow[] } or ScriptVersionRow[]
  const rows: ScriptVersionRow[] | null = Array.isArray(input)
    ? (input as ScriptVersionRow[])
    : typeof input === 'object' && 'rows' in input && Array.isArray((input as any).rows)
      ? (input as any).rows
      : null;

  if (rows && rows.length > 0) {
    const pagePanelsMap = new Map<number, Set<number>>();
    for (const row of rows) {
      if (typeof row?.page === 'number' && row.page > 0) {
        if (!pagePanelsMap.has(row.page)) {
          pagePanelsMap.set(row.page, new Set());
        }
        if (typeof row.panel === 'number' && row.panel > 0) {
          pagePanelsMap.get(row.page)!.add(row.panel);
        }
      }
    }
    for (const [pageNum, panelSet] of pagePanelsMap.entries()) {
      result[pageNum] = panelSet.size;
    }
    return result;
  }

  return result;
}
