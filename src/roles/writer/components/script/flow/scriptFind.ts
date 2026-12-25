import type { Node as PMNode } from '@tiptap/pm/model';
import { type EditorState, Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { GnElement } from './grammar/scriptGrammar';

/** SCR-31: 'all', một loại dòng, hoặc `speaker:TÊN` (chỉ thoại của nhân vật đó). */
export type ScriptLineFilter = 'all' | 'dialogue' | 'narration' | 'sfx' | `speaker:${string}`;

export interface ScriptMatch {
  from: number;
  to: number;
  /** Chữ đã gắn mục Series Bible: tìm thấy nhưng không thay. */
  linked: boolean;
}

const speakerOf = (node: PMNode) =>
  node.textContent
    .replace(/:+$/, '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim()
    .toUpperCase();

/** Tên các nhân vật có thoại, theo thứ tự xuất hiện. */
export function scriptSpeakers(doc: PMNode): string[] {
  const names = new Set<string>();
  doc.forEach((node) => {
    const name = node.attrs.el === 'character' && speakerOf(node);
    if (name) names.add(name);
  });
  return [...names];
}

/** Vị trí các dòng không khớp bộ lọc. Dòng Trang và Khung luôn hiện để còn biết đang ở đâu. */
export function filteredOutLines(doc: PMNode, filter: ScriptLineFilter): number[] {
  if (filter === 'all') return [];
  const wanted = filter.startsWith('speaker:') ? filter.slice('speaker:'.length) : null;
  const hidden: number[] = [];
  let speaker = '';
  doc.forEach((node, offset) => {
    const el = node.attrs.el as GnElement;
    if (el === 'character') speaker = speakerOf(node);
    if (el === 'page' || el === 'panel') return;
    const spoken = el === 'character' || el === 'parens' || el === 'dialogue';
    const shown = spoken
      ? wanted === null
        ? filter === 'dialogue'
        : speaker === wanted
      : filter === (el === 'sfx' ? 'sfx' : 'narration');
    if (!shown) hidden.push(offset);
  });
  return hidden;
}

export function findInScript(doc: PMNode, query: string): ScriptMatch[] {
  if (!query) return [];
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
  const matches: ScriptMatch[] = [];
  doc.forEach((node, offset) => {
    if (node.attrs.el === 'page') return;
    for (const m of node.textContent.matchAll(pattern)) {
      const from = offset + 1 + m.index;
      const to = from + m[0].length;
      const mark = doc.type.schema.marks.bibleRef;
      matches.push({ from, to, linked: Boolean(mark && doc.rangeHasMark(from, to, mark)) });
    }
  });
  return matches;
}

/** Thay từ cuối lên đầu để vị trí các chỗ phía trước không lệch. */
export function replaceMatches(
  tr: Transaction,
  matches: ScriptMatch[],
  replacement: string,
): { replaced: number; skipped: number } {
  const free = matches.filter((m) => !m.linked);
  for (const { from, to } of [...free].reverse()) tr.insertText(replacement, from, to);
  return { replaced: free.length, skipped: matches.length - free.length };
}

export interface ScriptFindState {
  query: string;
  filter: ScriptLineFilter;
  /** Đã gõ hoặc dời con trỏ sau khi lọc: dòng có con trỏ phải hiện để không sửa nhầm chỗ khuất. */
  moved: boolean;
}

const EMPTY: ScriptFindState = { query: '', filter: 'all', moved: false };
export const scriptFindKey = new PluginKey<ScriptFindState>('scriptFind');

export const scriptFindState = (state: EditorState) => scriptFindKey.getState(state) ?? EMPTY;

export const setScriptFind = (tr: Transaction, next: { query: string; filter: ScriptLineFilter }) =>
  tr.setMeta(scriptFindKey, next);

export const createScriptFindPlugin = () =>
  new Plugin<ScriptFindState>({
    key: scriptFindKey,
    state: {
      init: () => EMPTY,
      apply(tr, value) {
        const next = tr.getMeta(scriptFindKey) as
          Pick<ScriptFindState, 'query' | 'filter'> | undefined;
        if (next) return { ...next, moved: next.filter === value.filter && value.moved };
        return !value.moved && (tr.docChanged || tr.selectionSet)
          ? { ...value, moved: true }
          : value;
      },
    },
    props: {
      decorations(state) {
        const { query, filter, moved } = scriptFindState(state);
        if (!query && filter === 'all') return null;
        const { from, to, $from } = state.selection;
        const cursorLine = moved && $from.depth > 0 ? $from.before(1) : -1;
        const decos = findInScript(state.doc, query).map((m) =>
          Decoration.inline(m.from, m.to, {
            class: m.from === from && m.to === to ? 'gn-find gn-find-current' : 'gn-find',
          }),
        );
        for (const pos of filteredOutLines(state.doc, filter)) {
          if (pos === cursorLine) continue;
          const size = state.doc.nodeAt(pos)?.nodeSize ?? 0;
          decos.push(Decoration.node(pos, pos + size, { class: 'gn-filtered' }));
        }
        return DecorationSet.create(state.doc, decos);
      },
    },
  });
