interface OutlineNode {
  attrs: Record<string, unknown>;
}

/** Một trang trong cây "Cấu trúc trang", đọc từ chữ đang viết (gồm cả phần chưa lưu). */
export interface ScriptOutlinePage {
  number: number;
  panels: number;
  lineIds: string[];
}

export function readScriptOutline(doc: {
  forEach: (fn: (node: OutlineNode) => void) => void;
}): ScriptOutlinePage[] {
  const pages: ScriptOutlinePage[] = [];
  doc.forEach(({ attrs }) => {
    if (attrs.el === 'page') pages.push({ number: pages.length + 1, panels: 0, lineIds: [] });
    const page = pages.at(-1);
    if (!page) return;
    if (attrs.el === 'panel') page.panels += 1;
    if (attrs.refId) page.lineIds.push(attrs.refId as string);
  });
  return pages;
}
