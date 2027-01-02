// src/roles/writer/components/script/flow/nodes/ScriptLineBlockNode.ts
/**
 * Editor kịch bản Graphic Novel kiểu WriterSolo: mỗi dòng là một node `scriptLine` mang loại phần tử `el`.
 * Nhãn PAGE/PANEL/CAPTION/SFX không nằm trong dữ liệu mà vẽ bằng decoration, nên chữ người viết luôn sạch.
 */
import { Extension, InputRule, Mark, Node, mergeAttributes } from '@tiptap/core';
import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { EditorState, Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { BibleCategory, BibleEntryDto } from '@/services/bible.service';
import type { ChapterCastDto } from '@/services/chapterCast.service';
import type { NarrationMode } from '@/services/scriptLine.service';
import { getCharacterStatusTone } from '@/shared/lib/bibleColoring';
import { translate } from '@/lib/i18n';
import {
  GN_ELEMENTS,
  GnElement,
  GnMove,
  completeCharacterName,
  onEnter,
  onShiftTab,
  onTab,
} from '../grammar/scriptGrammar';
import { MAX_PANELS_PER_PAGE, countWords } from '../scriptStats';

export const GN_LINE = 'scriptLine';

export interface BibleSpeakerRef {
  name: string;
}

export interface GnLabels {
  page: (pageNumber: number, panelCount: number, dialogueWords: number) => string;
  panel: (panelNumber: number) => string;
  caption: string;
  sfx: string;
  acceptHint: string;
  /** BIB-16: chữ và lời giải thích của nhãn khi tên chưa có trong Series Bible; null thì không hiện. */
  newDraft?: (name: string, isTyping: boolean) => { label: string; hint: string } | null;
}

/** Mark tham chiếu Series Bible trên dòng action / caption / sfx (BIB-16, 1A, 2A, 5A). */
export const BibleRefMark = Mark.create({
  name: 'bibleRef',
  inclusive: false,

  addAttributes() {
    return {
      entryId: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-entry-id'),
        renderHTML: (attrs) => (attrs.entryId ? { 'data-entry-id': attrs.entryId } : {}),
      },
      surfaceText: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-surface-text'),
        renderHTML: (attrs) =>
          attrs.surfaceText ? { 'data-surface-text': attrs.surfaceText } : {},
      },
      newDraft: {
        default: null,
        parseHTML: (el) => {
          const raw = el.getAttribute('data-new-draft');
          try {
            return raw ? JSON.parse(raw) : null;
          } catch {
            return null;
          }
        },
        renderHTML: (attrs) =>
          attrs.newDraft ? { 'data-new-draft': JSON.stringify(attrs.newDraft) } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-bible-ref]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes({ 'data-bible-ref': '' }, HTMLAttributes, {
        class:
          'gn-bible-ref underline decoration-studio-accent-text decoration-2 font-medium bg-studio-accent-soft/60 text-studio-ink rounded-xs px-0.5 cursor-pointer hover:bg-studio-accent-soft/80 transition-colors',
      }),
      0,
    ];
  },
});

/** Tài liệu chỉ gồm các dòng scriptLine. */
export const ScriptDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: `${GN_LINE}+`,
});

export const ScriptLineBlockNode = Node.create({
  name: GN_LINE,
  group: 'block',
  content: 'text*',
  marks: '_',
  defining: true,

  addAttributes() {
    return {
      el: {
        default: 'action' as GnElement,
        parseHTML: (e) => (e.getAttribute('data-el') as GnElement) || 'action',
        renderHTML: (a) => ({ 'data-el': a.el }),
      },
      /** Id ScriptLine trên máy chủ (dòng nội dung) hoặc Id Panel (dòng panel); null với dòng mới. */
      refId: {
        default: null,
        parseHTML: (e) => e.getAttribute('data-ref-id'),
        renderHTML: (a) => (a.refId ? { 'data-ref-id': a.refId } : {}),
      },
      /** Giai đoạn theo Panel: [{ bibleEntryId, revisionId, variantLabel, entryName, versionNumber }] (BIB-11, BIB-16, Q23, Q24) */
      castRevisions: {
        default: null,
        parseHTML: (e) => {
          const raw = e.getAttribute('data-cast-revisions');
          try {
            return raw ? JSON.parse(raw) : null;
          } catch {
            return null;
          }
        },
        renderHTML: (a) =>
          a.castRevisions ? { 'data-cast-revisions': JSON.stringify(a.castRevisions) } : {},
      },
      /** Gợi ý SFX của Writer trên dòng sfx: { entryId, fontFamily, sizeLevel } (TASK-14.11) */
      sfx: {
        default: null,
        parseHTML: (e) => {
          const raw = e.getAttribute('data-sfx');
          try {
            return raw ? JSON.parse(raw) : null;
          } catch {
            return null;
          }
        },
        renderHTML: (a) => (a.sfx ? { 'data-sfx': JSON.stringify(a.sfx) } : {}),
      },
      /** Ngoại lệ trần thuật theo từng dòng (BR-15, TASK-436); null = theo mặc định Present. */
      narrationMode: {
        default: null as NarrationMode | null,
        parseHTML: (e) => (e.getAttribute('data-narration-mode') as NarrationMode | null) || null,
        renderHTML: (a) =>
          a.narrationMode && a.narrationMode !== 'Present'
            ? { 'data-narration-mode': a.narrationMode }
            : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-el]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { class: `gn-line gn-${node.attrs.el}` }), 0];
  },
});

// ───────────────────────── trợ giúp thao tác ─────────────────────────

interface CurrentLine {
  node: PMNode;
  pos: number;
  el: GnElement;
  isEmpty: boolean;
  atEnd: boolean;
}

function currentLine(state: EditorState): CurrentLine | null {
  const { $from } = state.selection;
  const node = $from.parent;
  if (node.type.name !== GN_LINE) return null;
  return {
    node,
    pos: $from.before(),
    el: node.attrs.el as GnElement,
    isEmpty: node.content.size === 0,
    atEnd: $from.parentOffset === node.content.size,
  };
}

function lineNode(state: EditorState, el: GnElement) {
  return state.schema.nodes[GN_LINE].create({ el, refId: null });
}

/** Chèn một dòng mới loại `el` ngay sau dòng hiện tại và đặt con trỏ vào đó. */
export function insertLineAfter(editor: Editor, el: GnElement): boolean {
  const { state, view } = editor;
  const line = currentLine(state);
  if (!line) return false;
  const after = line.pos + line.node.nodeSize;
  const tr = state.tr.insert(after, lineNode(state, el));
  tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView();
  view.dispatch(tr);
  return true;
}

/**
 * Đổi loại dòng hiện tại. Trang không mang chữ (không có chỗ lưu), nên đổi một dòng có chữ thành Trang
 * sẽ chèn Trang mới bên dưới thay vì xoá chữ.
 */
export function setLineElement(editor: Editor, el: GnElement): boolean {
  const { state, view } = editor;
  const line = currentLine(state);
  if (!line) return false;
  if (line.el === el) return true;
  if (el === 'page' && !line.isEmpty) return insertLineAfter(editor, 'page');
  // Dòng page/panel giữ Id riêng; đổi sang loại khác (hoặc ngược lại) thì bỏ refId để không lẫn Page/Panel/ScriptLine Id.
  const keepRef =
    line.el === 'page' || el === 'page'
      ? line.el === el
      : (line.el === 'panel') === (el === 'panel');
  const keepNarration = el !== 'page' && el !== 'panel' && el !== 'character' && el !== 'parens';
  view.dispatch(
    state.tr.setNodeMarkup(line.pos, undefined, {
      ...line.node.attrs,
      el,
      refId: keepRef ? line.node.attrs.refId : null,
      narrationMode: keepNarration ? line.node.attrs.narrationMode : null,
    }),
  );
  return true;
}

function resolveNarrationTarget(state: EditorState): { pos: number; node: PMNode } | null {
  const line = currentLine(state);
  if (!line || line.el === 'page' || line.el === 'panel') return null;
  if (line.el !== 'character' && line.el !== 'parens') {
    return { pos: line.pos, node: line.node };
  }
  const doc = state.doc;
  const curIdx = state.selection.$from.index(0);
  let pos = line.pos + line.node.nodeSize;
  for (let i = curIdx + 1; i < doc.childCount; i += 1) {
    const child = doc.child(i);
    const el = child.attrs.el as GnElement;
    if (el === 'dialogue') return { pos, node: child };
    if (el !== 'parens') break;
    pos += child.nodeSize;
  }
  return null;
}

/** Chế độ kể chuyện của dòng tại con trỏ (dòng Nhân vật / Ghi chú trong ngoặc ánh xạ tới dòng Thoại đi kèm). */
export function activeNarrationMode(editor: Editor | null): {
  mode: NarrationMode;
  canEdit: boolean;
} {
  if (!editor) return { mode: 'Present', canEdit: false };
  const target = resolveNarrationTarget(editor.state);
  if (!target) return { mode: 'Present', canEdit: false };
  const mode = (target.node.attrs.narrationMode as NarrationMode | null) ?? 'Present';
  return { mode, canEdit: true };
}

/** Đổi chế độ kể chuyện cho dòng tại con trỏ (BR-15, TASK-436). */
export function setLineNarrationMode(editor: Editor, mode: NarrationMode): boolean {
  const target = resolveNarrationTarget(editor.state);
  if (!target) return false;
  if (target.node.attrs.narrationMode === mode) return true;
  editor.view.dispatch(
    editor.state.tr.setNodeMarkup(target.pos, undefined, {
      ...target.node.attrs,
      narrationMode: mode,
    }),
  );
  return true;
}

// ───────────────────────── menu chọn loại dòng (Enter trên dòng trống) ─────────────────────────

export interface ElementMenuState {
  open: boolean;
  /** Vị trí trong GN_ELEMENTS đang được chọn. */
  index: number;
}

export const elementMenuKey = new PluginKey<ElementMenuState>('scriptElementMenu');

export function getElementMenu(state: EditorState): ElementMenuState {
  return elementMenuKey.getState(state) ?? { open: false, index: 0 };
}

function setElementMenu(editor: Editor, next: ElementMenuState): boolean {
  editor.view.dispatch(editor.state.tr.setMeta(elementMenuKey, next));
  return true;
}

export function closeElementMenu(editor: Editor): boolean {
  return setElementMenu(editor, { open: false, index: 0 });
}

/** Chọn một loại dòng trong menu: đổi dòng trống hiện tại sang loại đó rồi đóng menu. */
export function chooseElement(editor: Editor, el: GnElement): boolean {
  setLineElement(editor, el);
  return closeElementMenu(editor);
}

const ElementMenuPlugin = new Plugin<ElementMenuState>({
  key: elementMenuKey,
  state: {
    init: () => ({ open: false, index: 0 }),
    apply(tr, value) {
      const meta = tr.getMeta(elementMenuKey) as ElementMenuState | undefined;
      if (meta) return meta;
      // Gõ chữ hoặc di chuyển con trỏ thì menu tự đóng.
      if (value.open && (tr.docChanged || tr.selectionSet)) return { open: false, index: 0 };
      return value;
    },
  },
});

function applyMove(editor: Editor, move: GnMove): boolean {
  if (move.op === 'morph') return setLineElement(editor, move.to);
  if (move.op === 'insert') return insertLineAfter(editor, move.to);
  if (move.op === 'menu') {
    const line = currentLine(editor.state);
    const index = Math.max(0, GN_ELEMENTS.indexOf(line?.el ?? 'action'));
    return setElementMenu(editor, { open: true, index });
  }
  return true; // 'none': vẫn nuốt phím để con trỏ không rời editor
}

/** Phím khi menu đang mở; trả null nếu menu đóng (để keymap thường xử lý). */
function handleMenuKey(editor: Editor, key: 'up' | 'down' | 'pick' | 'close'): boolean | null {
  const menu = getElementMenu(editor.state);
  if (!menu.open) return null;
  const n = GN_ELEMENTS.length;
  if (key === 'up') return setElementMenu(editor, { open: true, index: (menu.index - 1 + n) % n });
  if (key === 'down') return setElementMenu(editor, { open: true, index: (menu.index + 1) % n });
  if (key === 'pick') return chooseElement(editor, GN_ELEMENTS[menu.index]);
  return closeElementMenu(editor);
}

/** Tên nhân vật đã gõ trong kịch bản (trừ dòng đang sửa), tên dùng gần nhất đứng trước. */
export function characterNames(doc: PMNode, exceptPos?: number): string[] {
  const seen: string[] = [];
  doc.forEach((node, offset) => {
    if (node.attrs.el !== 'character' || offset === exceptPos) return;
    const name = node.textContent.replace(/:+$/, '').trim().toUpperCase();
    if (!name) return;
    const i = seen.indexOf(name);
    if (i !== -1) seen.splice(i, 1);
    seen.unshift(name);
  });
  return seen;
}

/** Hoàn thành tên nhân vật đang gợi ý (nếu có). Trả true khi đã chèn phần còn lại của tên kèm dấu ":". */
function acceptCharacterCompletion(
  editor: Editor,
  bibleSpeakers: readonly BibleSpeakerRef[] = [],
): boolean {
  const { state, view } = editor;
  const line = currentLine(state);
  if (!line || line.el !== 'character' || !line.atEnd) return false;
  const typed = line.node.textContent.replace(/:+$/, '').trim();
  const full = completeCharacterName(typed, [
    ...characterNames(state.doc, line.pos),
    ...bibleSpeakers.map((speaker) => speaker.name),
  ]);
  if (!full) return false;
  // Thay cả chữ đã gõ bằng tên đầy đủ kèm dấu ":" để sang dòng thoại
  const textWithColon = full.endsWith(':') ? full : `${full}:`;
  const start = line.pos + 1;
  const end = start + line.node.content.size;
  view.dispatch(state.tr.insertText(textWithColon, start, end).scrollIntoView());
  return true;
}

/** Kiểm tra chuỗi nhập vào có phải là tên nhân vật hợp lệ trước dấu ":" (1-4 từ, <= 40 ký tự, không chứa dấu câu). */
export function isValidCharacterNameInput(text: string): boolean {
  const trimmed = text.replace(/:+$/, '').trim();
  if (!trimmed || trimmed.length > 40) return false;
  if (/[.!?;"\\]/.test(trimmed)) return false;
  const words = trimmed.split(/\s+/);
  return words.length <= 4;
}

/**
 * Kết thúc dòng Nhân vật khi người dùng gõ ":" hoặc nhấn Enter:
 * Nhận tên đang gợi ý (nếu có), thêm dấu ":" vào cuối tên, rồi chèn dòng Thoại (dialogue).
 */
export function characterToDialogue(
  editor: Editor,
  bibleSpeakers: readonly BibleSpeakerRef[] = [],
): boolean {
  const line = currentLine(editor.state);
  if (!line || line.el !== 'character') return false;

  acceptCharacterCompletion(editor, bibleSpeakers);

  const freshLine = currentLine(editor.state);
  if (!freshLine) return false;

  const currentText = freshLine.node.textContent.trim();
  let tr = editor.state.tr;
  let end = freshLine.pos + 1 + freshLine.node.content.size;
  if (!currentText.endsWith(':')) {
    tr = tr.insertText(':', end);
    end += 1;
  }
  tr = tr.setSelection(TextSelection.create(tr.doc, end));
  editor.view.dispatch(tr);

  return applyMove(editor, onEnter('character'));
}

/**
 * Khi gõ "TÊN:" trên dòng Hành động (action): tự động đổi dòng thành Nhân vật (character)
 * và chuyển tiếp sang dòng Thoại (dialogue).
 */
export function actionToCharacterAndDialogue(editor: Editor, name: string): boolean {
  const line = currentLine(editor.state);
  if (!line || line.el !== 'action') return false;

  const cleanName = name.replace(/:+$/, '').trim().toUpperCase();
  if (!cleanName) return false;

  let tr = editor.state.tr;
  const start = line.pos + 1;
  const end = start + line.node.content.size;

  tr = tr.setNodeMarkup(line.pos, undefined, { ...line.node.attrs, el: 'character' });
  tr = tr.insertText(`${cleanName}:`, start, end);
  const newEnd = start + cleanName.length + 1;
  tr = tr.setSelection(TextSelection.create(tr.doc, newEnd));
  editor.view.dispatch(tr);

  return applyMove(editor, onEnter('character'));
}

/** Từ khoá trước ":" là nhãn loại dòng, không phải tên nhân vật. */
const LABEL_KEYWORDS: Record<string, 'sfx' | 'action'> = { SFX: 'sfx', CAPTION: 'action' };

export function labelKeywordElement(text: string): 'sfx' | 'action' | null {
  return LABEL_KEYWORDS[text.replace(/:+$/, '').trim().toUpperCase()] ?? null;
}

/**
 * Khi gõ "SFX:" / "CAPTION:" trên dòng Hành động: đổi dòng sang loại đó và xoá từ khoá
 * (nhãn đã vẽ bằng decoration), thay vì hiểu nhầm là tên nhân vật rồi sang dòng Thoại.
 */
export function actionToLabeledLine(editor: Editor, el: 'sfx' | 'action'): boolean {
  const line = currentLine(editor.state);
  if (!line || line.el !== 'action') return false;
  const start = line.pos + 1;
  let tr = editor.state.tr.setNodeMarkup(line.pos, undefined, { ...line.node.attrs, el });
  tr = tr.delete(start, start + line.node.content.size);
  tr = tr.setSelection(TextSelection.create(tr.doc, start));
  editor.view.dispatch(tr);
  return true;
}

// ───────────────────────── tự dựng lại khung Trang / Panel ─────────────────────────

/** Thời gian không gõ trước khi dựng lại dòng Trang / Panel bị xoá (như WriterSolo). */
export const STRUCTURE_IDLE_MS = 1500;

/**
 * Transaction dựng lại khung: tài liệu luôn bắt đầu bằng một Trang, và mỗi Trang có ít nhất một Panel
 * (chèn ngay sau dòng Trang). Trả null khi khung đã đủ. Không ghi vào lịch sử Undo.
 */
export function structureFixTransaction(state: EditorState) {
  const lines: { el: GnElement; pos: number; end: number }[] = [];
  state.doc.forEach((node, offset) => {
    lines.push({ el: node.attrs.el as GnElement, pos: offset, end: offset + node.nodeSize });
  });
  if (lines.length === 0) return null;

  const inserts: { pos: number; els: GnElement[] }[] = [];
  const hasPanelBefore = (from: number) => {
    for (let i = from; i < lines.length && lines[i].el !== 'page'; i++) {
      if (lines[i].el === 'panel') return true;
    }
    return false;
  };

  if (lines[0].el !== 'page') {
    inserts.push({ pos: 0, els: hasPanelBefore(0) ? ['page'] : ['page', 'panel'] });
  }
  lines.forEach((line, i) => {
    if (line.el === 'page' && !hasPanelBefore(i + 1))
      inserts.push({ pos: line.end, els: ['panel'] });
  });
  if (inserts.length === 0) return null;

  const tr = state.tr;
  // Chèn từ cuối lên đầu để vị trí các điểm chèn phía trước không bị lệch.
  for (const ins of [...inserts].sort((a, b) => b.pos - a.pos)) {
    tr.insert(
      ins.pos,
      ins.els.map((el) => lineNode(state, el)),
    );
  }
  return tr.setMeta('addToHistory', false).setMeta(structureKey, true);
}

const structureKey = new PluginKey('scriptStructureRestore');

// ───────────────────────── extension chính ─────────────────────────

const labelsKey = new PluginKey('scriptLineLabels');
const ghostKey = new PluginKey('scriptCharacterGhost');

export interface ScriptTypingOptions {
  labels: GnLabels;
  bibleSpeakers?: BibleSpeakerRef[];
  bibleEntries?: BibleEntryDto[];
  chapterCast?: ChapterCastDto | null;
}

/**
 * Gắn mark bibleRef lên đúng vùng chữ đang được chọn trong dòng hiện tại (5A, BIB-16).
 */
export function applyBibleRefToLine(
  editor: Editor,
  surfaceText: string,
  attrs: { entryId?: string | null; newDraft?: { name: string; category?: BibleCategory } | null },
): boolean {
  const { state, view } = editor;
  const line = currentLine(state);
  if (!line) return false;
  if (line.el !== 'action' && line.el !== 'caption' && line.el !== 'sfx') return false;

  const markType = state.schema.marks.bibleRef;
  if (!markType) return false;

  const { from, to, empty } = state.selection;
  if (empty || state.selection.$to.parent !== state.selection.$from.parent) return false;
  const selectedText = state.doc.textBetween(from, to);
  if (selectedText.trim() !== surfaceText.trim()) return false;

  view.dispatch(
    state.tr.addMark(
      from,
      to,
      markType.create({
        entryId: attrs.entryId ?? null,
        surfaceText: selectedText,
        newDraft: attrs.newDraft ?? null,
      }),
    ),
  );
  return true;
}

/**
 * Gỡ mark bibleRef khỏi dòng hiện tại (BIB-16).
 */
export function removeBibleRefFromLine(
  editor: Editor,
  surfaceText?: string,
  entryId?: string | null,
): boolean {
  const { state, view } = editor;
  const line = currentLine(state);
  if (!line) return false;

  const markType = state.schema.marks.bibleRef;
  if (!markType) return false;

  const lineStart = line.pos + 1;
  let tr = state.tr;

  line.node.descendants((child, childPos) => {
    if (child.isText && child.marks.some((m) => m.type.name === 'bibleRef')) {
      const mark = child.marks.find((m) => m.type.name === 'bibleRef');
      if (
        mark &&
        (!entryId || mark.attrs.entryId === entryId) &&
        (!surfaceText || mark.attrs.surfaceText?.toLowerCase() === surfaceText.toLowerCase())
      ) {
        tr = tr.removeMark(lineStart + childPos, lineStart + childPos + child.nodeSize, markType);
      }
    }
  });

  view.dispatch(tr);
  return true;
}

export const ScriptTypingBehavior = Extension.create<ScriptTypingOptions>({
  name: 'scriptTypingBehavior',

  addOptions() {
    return {
      labels: {
        page: (n: number, k: number) => `PAGE ${n} - PANELS: ${k}`,
        panel: (n: number) => `PANEL ${n}`,
        caption: 'CAPTION:',
        sfx: 'SFX:',
        acceptHint: '(Enter)',
      },
      bibleSpeakers: [],
      bibleEntries: [],
      chapterCast: null,
    };
  },

  addInputRules() {
    return [
      // Khi gõ "Panel 2: ", "Panel: ", "Khung 1: ", "Khung " ở đầu dòng:
      // Tự động chuyển node thành el: 'panel', xóa tiền tố đã gõ, giữ con trỏ để gõ tiếp chỉ dẫn khung
      new InputRule({
        find: /^(?:panel|khung)\s*\d*[:.-]?\s$/i,
        handler: ({ state, range }) => {
          const $start = state.doc.resolve(range.from);
          const node = $start.parent;
          if (node.type.name !== GN_LINE) return;
          const linePos = $start.before();
          state.tr.delete(range.from, range.to);
          state.tr.setNodeMarkup(linePos, undefined, {
            ...node.attrs,
            el: 'panel',
            refId: node.attrs.el === 'panel' ? node.attrs.refId : null,
          });
        },
      }),
      // Tương tự khi gõ "Page 1: ", "Trang 2: ", "Trang " ở đầu dòng
      new InputRule({
        find: /^(?:page|trang)\s*\d*[:.-]?\s$/i,
        handler: ({ state, range }) => {
          const $start = state.doc.resolve(range.from);
          const node = $start.parent;
          if (node.type.name !== GN_LINE) return;
          const linePos = $start.before();
          state.tr.delete(range.from, range.to);
          state.tr.setNodeMarkup(linePos, undefined, {
            ...node.attrs,
            el: 'page',
            refId: node.attrs.el === 'page' ? node.attrs.refId : null,
          });
        },
      }),
    ];
  },

  addKeyboardShortcuts() {
    const shortcuts: Record<string, (props: { editor: Editor }) => boolean> = {
      Enter: ({ editor }) => {
        const menuHandled = handleMenuKey(editor, 'pick');
        if (menuHandled !== null) return menuHandled;
        if (!currentLine(editor.state)) return false;
        if (!editor.state.selection.empty) editor.commands.deleteSelection();
        const line = currentLine(editor.state);
        if (!line) return false;
        if (line.el === 'character') {
          if (line.isEmpty) return applyMove(editor, onEnter('character', true));
          return characterToDialogue(editor, this.options.bibleSpeakers);
        }
        // Con trỏ giữa dòng có chữ: tách dòng; nửa sau giữ cùng loại (nửa sau của Panel thành Action).
        if (!line.atEnd && !line.isEmpty) {
          const { state, view } = editor;
          const nextEl: GnElement = line.el === 'panel' ? 'action' : line.el;
          view.dispatch(
            state.tr
              .split(state.selection.from, 1, [
                { type: state.schema.nodes[GN_LINE], attrs: { el: nextEl, refId: null } },
              ])
              .scrollIntoView(),
          );
          return true;
        }
        return applyMove(editor, onEnter(line.el, line.isEmpty));
      },
      ArrowUp: ({ editor }) => handleMenuKey(editor, 'up') ?? false,
      ArrowDown: ({ editor }) => handleMenuKey(editor, 'down') ?? false,
      Escape: ({ editor }) => handleMenuKey(editor, 'close') ?? false,
      Tab: ({ editor }) => {
        const menuHandled = handleMenuKey(editor, 'pick');
        if (menuHandled !== null) return menuHandled;
        const line = currentLine(editor.state);
        if (!line) return true;
        if (line.el === 'character') {
          if (line.isEmpty) return applyMove(editor, onTab('character', true));
          return characterToDialogue(editor, this.options.bibleSpeakers);
        }
        return applyMove(editor, onTab(line.el, line.isEmpty));
      },
      'Shift-Tab': ({ editor }) => {
        const line = currentLine(editor.state);
        if (!line) return true;
        return applyMove(editor, onShiftTab(line.el, line.isEmpty));
      },
    };
    GN_ELEMENTS.forEach((el, i) => {
      shortcuts[`Mod-${i + 1}`] = ({ editor }) => setLineElement(editor, el);
    });
    return shortcuts;
  },

  addProseMirrorPlugins() {
    const labels = this.options.labels;
    const editor = this.editor;
    const options = this.options;
    return [
      ElementMenuPlugin,
      // Gõ ":" sau tên nhân vật: không tự sinh dấu hai chấm trước đó,
      // khi người dùng gõ ":" thủ công thì hoàn thành tên (kèm ":") rồi sang dòng Thoại.
      new Plugin({
        key: new PluginKey('scriptCharacterColon'),
        props: {
          handleTextInput(view, _from, _to, text) {
            if (text !== ':') return false;
            const line = currentLine(view.state);
            if (!line) return false;

            // Đang ở dòng Nhân vật (character)
            if (line.el === 'character') {
              if (line.isEmpty) return false;
              return characterToDialogue(editor, options.bibleSpeakers);
            }

            // Đang ở dòng Hành động (action) mà gõ tên nhân vật rồi gõ ":"
            if (line.el === 'action') {
              const typed = line.node.textContent.trim();
              const labelEl = labelKeywordElement(typed);
              if (labelEl) return actionToLabeledLine(editor, labelEl);
              if (isValidCharacterNameInput(typed)) {
                return actionToCharacterAndDialogue(editor, typed);
              }
            }

            return false;
          },
        },
      }),
      // Xoá dòng Trang / Panel rồi ngừng gõ một lúc thì dòng đó tự hiện lại (như WriterSolo).
      new Plugin({
        key: structureKey,
        view(view) {
          let timer: ReturnType<typeof setTimeout> | null = null;
          const schedule = () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => {
              timer = null;
              if (!view.editable || view.isDestroyed) return;
              const tr = structureFixTransaction(view.state);
              if (tr) view.dispatch(tr);
            }, STRUCTURE_IDLE_MS);
          };
          schedule();
          return {
            update(v, prevState) {
              if (!v.state.doc.eq(prevState.doc)) schedule();
            },
            destroy() {
              if (timer) clearTimeout(timer);
            },
          };
        },
      }),
      // Nhãn tự sinh: PAGE n - PANELS: k, PANEL n (đếm lại mỗi trang), CAPTION:, SFX:
      new Plugin({
        key: labelsKey,
        props: {
          decorations(state) {
            const decos: Decoration[] = [];
            const pages: { pos: number; size: number; n: number; panels: number; words: number }[] =
              [];
            const cursorPos = currentLine(state)?.pos;
            let pageNo = 0;
            let panelNo = 0;
            type PanelCastRev = {
              entryId?: string;
              bibleEntryId?: string;
              revisionId?: string;
              variantLabel?: string;
              entryName?: string;
              versionNumber?: number;
            };
            let currentPanelCast: PanelCastRev[] | null = null;
            state.doc.forEach((node, offset) => {
              const el = node.attrs.el as GnElement;
              const range = (label: string) =>
                Decoration.node(offset, offset + node.nodeSize, { 'data-label': label });
              if (el === 'page') {
                pageNo += 1;
                panelNo = 0;
                currentPanelCast = null;
                pages.push({ pos: offset, size: node.nodeSize, n: pageNo, panels: 0, words: 0 });
              } else if (el === 'panel') {
                panelNo += 1;
                if (pages.length) pages[pages.length - 1].panels += 1;
                currentPanelCast = (node.attrs.castRevisions as PanelCastRev[] | null) ?? null;
                decos.push(range(labels.panel(panelNo)));
              } else if (el === 'caption') {
                decos.push(range(labels.caption));
              } else if (el === 'sfx') {
                decos.push(range(labels.sfx));
              } else if (el === 'dialogue') {
                if (pages.length) pages[pages.length - 1].words += countWords(node.textContent);
              } else if (el === 'action' && node.content.size === 0) {
                decos.push(
                  Decoration.node(offset, offset + node.nodeSize, {
                    class: 'is-empty',
                    'data-placeholder': translate(
                      'writer.flowEditor.actionPlaceholder',
                      "Nhập hành động, hoặc gõ 'Panel:' / Ctrl+2 để tách khung...",
                    ),
                  }),
                );
              } else if (el === 'character') {
                const rawText = node.textContent;
                const name = rawText
                  .replace(/:+$/, '')
                  .replace(/\s*\([^)]*\)\s*$/, '')
                  .trim();
                if (name) {
                  const tone = getCharacterStatusTone(
                    name,
                    options.bibleEntries,
                    options.chapterCast,
                  );
                  const normalizedName = name.toLowerCase();
                  const matchedCast = currentPanelCast?.find((r) => {
                    if (r.entryName && r.entryName.trim().toLowerCase() === normalizedName) {
                      return true;
                    }
                    const id = r.bibleEntryId || r.entryId;
                    if (!id) return false;
                    const fromCast = options.chapterCast?.entities?.find(
                      (e) => e.bibleEntryId === id,
                    );
                    if (fromCast?.name?.trim().toLowerCase() === normalizedName) return true;
                    const fromBible = options.bibleEntries?.find((e) => e.id === id);
                    return fromBible?.name?.trim().toLowerCase() === normalizedName;
                  });
                  const eraText = matchedCast
                    ? matchedCast.variantLabel ||
                      (matchedCast.versionNumber ? `v${matchedCast.versionNumber}` : '')
                    : '';

                  decos.push(
                    Decoration.node(offset, offset + node.nodeSize, {
                      class: `gn-char-tone-${tone}`,
                      'data-bible-tone': tone,
                      ...(eraText ? { 'data-era': eraText } : {}),
                    }),
                  );

                  if (eraText) {
                    const colonIndex = rawText.lastIndexOf(':');
                    const widgetPos =
                      colonIndex >= 0 ? offset + 1 + colonIndex : offset + 1 + node.content.size;
                    const eraEl = document.createElement('span');
                    eraEl.className = 'gn-char-era';
                    eraEl.setAttribute('contenteditable', 'false');
                    eraEl.textContent = ` (${eraText})`;
                    decos.push(Decoration.widget(widgetPos, eraEl, { side: -1 }));
                  }

                  const draft = labels.newDraft?.(name, offset === cursorPos);
                  if (draft) {
                    decos.push(
                      Decoration.widget(
                        offset + 1 + node.content.size,
                        () => {
                          const chip = document.createElement('span');
                          chip.className = 'gn-new-draft';
                          chip.setAttribute('contenteditable', 'false');
                          chip.title = draft.hint;
                          chip.textContent = draft.label;
                          return chip;
                        },
                        { side: 2, key: `new-draft-${draft.label}` },
                      ),
                    );
                  }
                }
              }
              const narrationMode = node.attrs.narrationMode as NarrationMode | null | undefined;
              if (
                narrationMode &&
                narrationMode !== 'Present' &&
                el !== 'page' &&
                el !== 'panel' &&
                el !== 'character' &&
                el !== 'parens'
              ) {
                const badgeLabel = translate(
                  `writer.scriptLineItem.narration.${narrationMode}`,
                  narrationMode,
                );
                decos.push(
                  Decoration.widget(
                    offset + 1 + node.content.size,
                    () => {
                      const badge = document.createElement('span');
                      badge.className = 'gn-narration-badge';
                      badge.setAttribute('contenteditable', 'false');
                      badge.setAttribute('data-testid', 'line-narration-badge');
                      badge.setAttribute('data-narration-mode', narrationMode);
                      badge.setAttribute(
                        'title',
                        translate('writer.scriptLineItem.narrationExceptionTooltip', {
                          mode: badgeLabel,
                        }),
                      );
                      badge.textContent = badgeLabel;
                      return badge;
                    },
                    { side: 1, key: `narration-${offset}-${narrationMode}` },
                  ),
                );
              }
            });
            for (const p of pages) {
              decos.push(
                Decoration.node(p.pos, p.pos + p.size, {
                  'data-label': labels.page(p.n, p.panels, p.words),
                  ...(p.panels > MAX_PANELS_PER_PAGE ? { 'data-too-many-panels': '' } : {}),
                }),
              );
            }
            return DecorationSet.create(state.doc, decos);
          },
          // Dòng Trang chỉ là nhãn: không nhận chữ gõ hay dán.
          handleTextInput(view) {
            return currentLine(view.state)?.el === 'page';
          },
          handlePaste(view) {
            return currentLine(view.state)?.el === 'page';
          },
        },
      }),
      // Gợi ý tên nhân vật: chữ mờ phần còn lại của tên + "(Enter)"; Enter/Tab để nhận.
      // BIB-16 & 3: Tên mới hiện chip "Sẽ tạo bản nháp".
      new Plugin({
        key: ghostKey,
        props: {
          decorations(state) {
            if (!state.selection.empty) return null;
            const line = currentLine(state);
            if (!line || line.el !== 'character' || !line.atEnd || line.isEmpty) return null;
            const typed = line.node.textContent.replace(/:+$/, '').trim();
            if (!typed) return null;

            const bibleSpeakers = options.bibleSpeakers || [];
            const allKnownNames = [
              ...characterNames(state.doc, line.pos),
              ...bibleSpeakers.map((s) => s.name),
            ];

            const full = completeCharacterName(typed, allKnownNames);
            const widgets: Decoration[] = [];
            const endPos = line.pos + 1 + line.node.content.size;

            if (full && full.toUpperCase() !== typed.toUpperCase()) {
              const widget = document.createElement('span');
              widget.className = 'gn-ghost';
              widget.setAttribute('contenteditable', 'false');
              widget.textContent = `${full.slice(typed.trim().length)}: ${labels.acceptHint}`;
              widgets.push(Decoration.widget(endPos, widget, { side: 1 }));
            }

            return widgets.length > 0 ? DecorationSet.create(state.doc, widgets) : null;
          },
        },
      }),
      // Plugin chặn mark bibleRef trên các dòng không phải action / caption / sfx (BIB-16 & 1A)
      new Plugin({
        key: new PluginKey('bibleRefGatekeeper'),
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          let tr: any = null;
          const bibleRefType = newState.schema.marks.bibleRef;
          if (!bibleRefType) return null;

          newState.doc.descendants((node, pos) => {
            if (node.type.name === GN_LINE) {
              const el = node.attrs.el;
              if (el !== 'action' && el !== 'caption' && el !== 'sfx') {
                node.descendants((child, childPos) => {
                  if (child.isText && child.marks.some((m) => m.type.name === 'bibleRef')) {
                    if (!tr) tr = newState.tr;
                    const from = pos + 1 + childPos;
                    const to = from + child.nodeSize;
                    tr.removeMark(from, to, bibleRefType);
                  }
                });
              }
            }
          });
          return tr;
        },
      }),
    ];
  },
});

/** Loại phần tử tại con trỏ (cho thanh loại dòng). */
export function activeElement(editor: Editor | null): GnElement | null {
  if (!editor) return null;
  return currentLine(editor.state)?.el ?? null;
}
