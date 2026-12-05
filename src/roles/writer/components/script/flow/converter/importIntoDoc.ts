import type { JSONContent } from '@tiptap/core';

export type ScriptImportMode = 'append' | 'insert' | 'replace';

const elOf = (node: JSONContent | undefined) => node?.attrs?.el as string | undefined;

const hasText = (node: JSONContent): boolean =>
  !!node.text?.trim() || (node.content ?? []).some(hasText);

/**
 * Chương mới luôn có sẵn một Trang + một Panel rỗng. Tài liệu chỉ gồm khối đó
 * (không chữ, không thêm trang/panel) thì coi như chưa có nội dung.
 */
function isBlankChapterDoc(doc: JSONContent): boolean {
  const nodes = doc.content ?? [];
  if (nodes.length === 0) return true;
  if (nodes.some((n) => hasText(n))) return false;
  const pages = nodes.filter((n) => elOf(n) === 'page').length;
  const panels = nodes.filter((n) => elOf(n) === 'panel').length;
  return pages + panels === nodes.length && pages <= 1 && panels <= 1;
}

/** Gắn Id trang/panel sẵn có lên node đầu của kịch bản nhập để không tạo trang/panel thừa. */
function adopt(placeholder: JSONContent | undefined, el: 'page' | 'panel', imported?: JSONContent) {
  const base = imported ?? { type: 'scriptLine', attrs: { el, refId: null } };
  if (!placeholder) return base;
  return {
    ...base,
    attrs: { ...placeholder.attrs, ...base.attrs, refId: placeholder.attrs?.refId ?? null },
  };
}

/**
 * Tài liệu mới sau khi nhập kịch bản, hoặc `null` khi editor nên chèn như thường
 * (chương đã có nội dung, mode append/insert).
 */
export function applyImportToDoc(
  current: JSONContent,
  imported: JSONContent[],
  mode: ScriptImportMode,
): JSONContent | null {
  if (mode === 'replace') return { type: 'doc', content: imported };
  if (!isBlankChapterDoc(current)) return null;

  const existing = current.content ?? [];
  const page = existing.find((n) => elOf(n) === 'page');
  const panel = existing.find((n) => elOf(n) === 'panel');

  const rest = [...imported];
  const head: JSONContent[] = [
    adopt(page, 'page', elOf(rest[0]) === 'page' ? rest.shift() : undefined),
  ];
  head.push(adopt(panel, 'panel', elOf(rest[0]) === 'panel' ? rest.shift() : undefined));
  return { type: 'doc', content: [...head, ...rest] };
}
