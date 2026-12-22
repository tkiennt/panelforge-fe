// src/roles/writer/components/script/flow/nodes/ScriptLineBlockNode.test.ts
import { describe, it, expect, afterEach } from 'vitest';
import { Editor } from '@tiptap/core';
import type { JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import {
  ScriptDocument,
  ScriptLineBlockNode,
  ScriptTypingBehavior,
  BibleRefMark,
  applyBibleRefToLine,
  removeBibleRefFromLine,
  characterNames,
  activeNarrationMode,
  setLineNarrationMode,
} from './ScriptLineBlockNode';
import type { GnElement } from '../grammar/scriptGrammar';

const line = (el: GnElement, text = ''): JSONContent => ({
  type: 'scriptLine',
  attrs: { el, refId: null },
  ...(text ? { content: [{ type: 'text', text }] } : {}),
});

const editors: Editor[] = [];
afterEach(() => {
  editors.splice(0).forEach((e) => e.destroy());
});

function createEditor(lines: JSONContent[], options?: { bibleSpeakers?: { name: string }[] }) {
  const editor = new Editor({
    extensions: [
      StarterKit.configure({
        document: false,
        paragraph: false,
        heading: false,
        blockquote: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        listKeymap: false,
        codeBlock: false,
        horizontalRule: false,
        hardBreak: false,
        trailingNode: false,
      }),
      ScriptDocument,
      ScriptLineBlockNode,
      BibleRefMark,
      ScriptTypingBehavior.configure(options ?? {}),
    ],
    content: { type: 'doc', content: lines },
  });
  editors.push(editor);
  return editor;
}

/** Đặt con trỏ ở cuối dòng thứ `index`. */
function caretAtEndOf(editor: Editor, index: number) {
  let pos = 0;
  editor.state.doc.forEach((node, offset, i) => {
    if (i === index) pos = offset + 1 + node.content.size;
  });
  editor.commands.setTextSelection(pos);
}

function selectText(editor: Editor, lineIndex: number, text: string) {
  editor.state.doc.forEach((node, offset, index) => {
    if (index !== lineIndex) return;
    const textOffset = node.textContent.indexOf(text);
    editor.commands.setTextSelection({
      from: offset + 1 + textOffset,
      to: offset + 1 + textOffset + text.length,
    });
  });
}

const els = (editor: Editor) =>
  (editor.getJSON().content ?? []).map((n) => n.attrs?.el as GnElement);
const texts = (editor: Editor) => {
  const out: string[] = [];
  editor.state.doc.forEach((node) => out.push(node.textContent));
  return out;
};
const activeEl = (editor: Editor) => editor.state.selection.$from.parent.attrs.el as GnElement;

/**
 * Gửi phím như trình duyệt (qua handleKeyDown của ProseMirror). Không dùng `commands.keyboardShortcut`
 * vì lệnh đó chỉ gom bước sửa của một transaction và bỏ qua vị trí con trỏ.
 */
function press(editor: Editor, name: string) {
  const parts = name.split('-');
  const key = parts[parts.length - 1];
  const event = new KeyboardEvent('keydown', {
    key,
    ctrlKey: parts.includes('Mod') || parts.includes('Ctrl'),
    shiftKey: parts.includes('Shift'),
    bubbles: true,
    cancelable: true,
  });
  editor.view.someProp('handleKeyDown', (f) => f(editor.view, event));
}

describe('ScriptLineBlockNode — gõ kịch bản kiểu WriterSolo', () => {
  it('Enter đi đúng chuỗi Page → Panel → Action', () => {
    const editor = createEditor([line('page')]);
    caretAtEndOf(editor, 0);
    press(editor, 'Enter');
    expect(activeEl(editor)).toBe('panel');
    editor.commands.insertContent('Toàn cảnh mái nhà');
    press(editor, 'Enter');
    expect(activeEl(editor)).toBe('action');
    expect(els(editor)).toEqual(['page', 'panel', 'action']);
  });

  it('Tab trên Action có chữ chèn Character; Enter sang Dialogue; Enter tiếp về Action', () => {
    const editor = createEditor([line('page'), line('panel'), line('action', 'Kai đứng ở mép')]);
    caretAtEndOf(editor, 2);
    press(editor, 'Tab');
    expect(activeEl(editor)).toBe('character');
    editor.commands.insertContent('Kai');
    press(editor, 'Enter');
    expect(activeEl(editor)).toBe('dialogue');
    editor.commands.insertContent('Thành phố này không ngủ.');
    press(editor, 'Enter');
    expect(activeEl(editor)).toBe('action');
    expect(els(editor)).toEqual(['page', 'panel', 'action', 'character', 'dialogue', 'action']);
  });

  it('Tab trên dòng trống đổi loại tại chỗ; Shift+Tab lùi lại', () => {
    const editor = createEditor([line('page'), line('panel'), line('action')]);
    caretAtEndOf(editor, 2);
    press(editor, 'Tab');
    expect(els(editor)).toEqual(['page', 'panel', 'character']);
    press(editor, 'Shift-Tab');
    expect(els(editor)).toEqual(['page', 'panel', 'action']);
  });

  it('Tab trên Dialogue trống thành Parens, Enter từ Parens sang Dialogue', () => {
    const editor = createEditor([line('character', 'MIA'), line('dialogue')]);
    caretAtEndOf(editor, 1);
    press(editor, 'Tab');
    expect(activeEl(editor)).toBe('parens');
    editor.commands.insertContent('thì thầm');
    press(editor, 'Enter');
    expect(activeEl(editor)).toBe('dialogue');
    expect(els(editor)).toEqual(['character', 'parens', 'dialogue']);
  });

  it('Enter / Tab nhận tên nhân vật đang gợi ý (kèm dấu ":") và chuyển sang Dialogue', () => {
    const editor = createEditor([
      line('character', 'KAI'),
      line('dialogue', 'A'),
      line('character', 'k'),
    ]);
    caretAtEndOf(editor, 2);
    press(editor, 'Enter');
    expect(texts(editor)[2]).toBe('KAI:');
    expect(activeEl(editor)).toBe('dialogue');
  });

  it('Tab nhận tên nhân vật được đề xuất từ Series Bible dù chưa xuất hiện trong kịch bản', () => {
    const editor = createEditor([line('character', 'nar')], {
      bibleSpeakers: [{ name: 'Naruto Uzumaki' }],
    });
    caretAtEndOf(editor, 0);

    press(editor, 'Tab');

    expect(texts(editor)[0]).toBe('NARUTO UZUMAKI:');
    expect(activeEl(editor)).toBe('dialogue');
  });

  it('Ctrl+1..7 đổi loại dòng; đổi dòng có chữ thành Trang thì chèn Trang mới, không mất chữ', () => {
    const editor = createEditor([line('action', 'BÙM')]);
    caretAtEndOf(editor, 0);
    press(editor, 'Mod-7');
    expect(els(editor)).toEqual(['sfx']);
    press(editor, 'Mod-1');
    expect(els(editor)).toEqual(['sfx', 'page']);
    expect(texts(editor)[0]).toBe('BÙM');
  });

  it('Enter giữa dòng tách dòng, nửa sau giữ cùng loại', () => {
    const editor = createEditor([line('action', 'AB')]);
    editor.commands.setTextSelection(2);
    press(editor, 'Enter');
    expect(texts(editor)).toEqual(['A', 'B']);
    expect(els(editor)).toEqual(['action', 'action']);
  });

  it('characterNames trả tên đã dùng, gần nhất trước, không trùng', () => {
    const editor = createEditor([
      line('character', 'Kai'),
      line('character', 'Mia'),
      line('character', 'KAI'),
    ]);
    expect(characterNames(editor.state.doc)).toEqual(['KAI', 'MIA']);
  });

  it('gõ ":" sau tên nhân vật thì hoàn thành tên (kèm ":") và chuyển sang Dialogue', () => {
    const editor = createEditor([line('page'), line('panel'), line('character', 'NARUTO')]);
    caretAtEndOf(editor, 2);
    // Gõ text ":" thông qua someProp handleTextInput
    editor.view.someProp('handleTextInput', (f: any) => f(editor.view, 0, 0, ':'));
    expect(els(editor)).toEqual(['page', 'panel', 'character', 'dialogue']);
    expect(texts(editor)[2]).toBe('NARUTO:');
    expect(activeEl(editor)).toBe('dialogue');
  });

  it('gõ "TÊN:" trên dòng action thì tự động đổi thành character và chuyển sang Dialogue', () => {
    const editor = createEditor([line('page'), line('panel'), line('action', 'SASUKE')]);
    caretAtEndOf(editor, 2);
    editor.view.someProp('handleTextInput', (f: any) => f(editor.view, 0, 0, ':'));
    expect(els(editor)).toEqual(['page', 'panel', 'character', 'dialogue']);
    expect(texts(editor)[2]).toBe('SASUKE:');
    expect(activeEl(editor)).toBe('dialogue');
  });

  it.each([
    ['SFX', 'sfx'],
    ['sfx', 'sfx'],
    ['Caption', 'action'],
  ] as const)(
    'gõ "%s:" trên dòng Lời dẫn thì xoá nhãn, dòng thành %s, không thành nhân vật',
    (typed, el) => {
      const editor = createEditor([line('page'), line('panel'), line('action', typed)]);
      caretAtEndOf(editor, 2);
      editor.view.someProp('handleTextInput', (f: any) => f(editor.view, 0, 0, ':'));
      expect(els(editor)).toEqual(['page', 'panel', el]);
      expect(texts(editor)[2]).toBe('');
      expect(activeEl(editor)).toBe(el);
    },
  );

  it('gắn và gỡ mark bibleRef trên dòng action (BIB-16 & 5A)', () => {
    const editor = createEditor([
      line('page'),
      line('panel'),
      line('action', 'Naruto chạy đến gặp Sasuke tại thung lũng'),
    ]);
    selectText(editor, 2, 'Naruto');

    // Gắn mark cho Naruto
    const applied = applyBibleRefToLine(editor, 'Naruto', { entryId: 'ent-naruto' });
    expect(applied).toBe(true);

    const docJson = editor.getJSON();
    const actionLine = docJson.content?.[2];
    expect(actionLine?.content).toBeDefined();
    const narutoSpan = actionLine?.content?.find(
      (c: any) => c.text === 'Naruto' && c.marks?.some((m: any) => m.type === 'bibleRef'),
    );
    expect(narutoSpan).toBeDefined();

    // Gỡ mark
    const removed = removeBibleRefFromLine(editor, 'Naruto', 'ent-naruto');
    expect(removed).toBe(true);
    const updatedLine = editor.getJSON().content?.[2];
    const stillHasMark = updatedLine?.content?.some((c: any) =>
      c.marks?.some((m: any) => m.type === 'bibleRef'),
    );
    expect(stillHasMark).toBe(false);
  });

  it('đổi loại dòng page có refId sang loại khác sẽ xoá refId để không lẫn PageId vào ScriptLineId', () => {
    const editor = createEditor([
      {
        type: 'scriptLine',
        attrs: { el: 'page', refId: '11111111-1111-4111-8111-111111111111' },
      },
    ]);
    caretAtEndOf(editor, 0);
    press(editor, 'Mod-7'); // đổi sang sfx
    expect(els(editor)).toEqual(['sfx']);
    expect(editor.getJSON().content?.[0].attrs?.refId).toBeNull();
  });

  it('gõ "Panel 2: " hoặc "Khung 1: " ở đầu dòng action thì tự động đổi thành panel', () => {
    const editor = createEditor([line('page'), line('panel'), line('action', '')]);
    caretAtEndOf(editor, 2);
    // Gõ chuỗi "Panel 2: "
    const textToType = 'Panel 2: ';
    for (let i = 0; i < textToType.length; i++) {
      const char = textToType[i];
      const from = editor.state.selection.from;
      const handled = editor.view.someProp('handleTextInput', (f: any) =>
        f(editor.view, from, from, char),
      );
      if (!handled) {
        editor.commands.insertContent(char);
      }
    }
    expect(els(editor)).toEqual(['page', 'panel', 'panel']);
  });

  it('chọn Flashback trên dòng thoại (kể cả khi con trỏ ở dòng Nhân vật) và chặn trên dòng Page/Panel (TASK-436)', () => {
    const editor = createEditor([
      line('page'),
      line('panel', 'Góc rộng'),
      line('character', 'SENSEI:'),
      line('dialogue', 'Ta từng căn dặn con.'),
    ]);

    // Con trỏ ở dòng Page -> không cho chỉnh narrationMode
    caretAtEndOf(editor, 0);
    expect(activeNarrationMode(editor)).toEqual({ mode: 'Present', canEdit: false });
    expect(setLineNarrationMode(editor, 'Flashback')).toBe(false);

    // Con trỏ ở dòng Character -> ánh xạ sang dòng Dialogue đi kèm
    caretAtEndOf(editor, 2);
    expect(activeNarrationMode(editor)).toEqual({ mode: 'Present', canEdit: true });
    expect(setLineNarrationMode(editor, 'Flashback')).toBe(true);
    expect(activeNarrationMode(editor)).toEqual({ mode: 'Flashback', canEdit: true });

    // Thuộc tính nằm trên dòng dialogue, không dính vào dòng character
    const content = editor.getJSON().content ?? [];
    expect(content[2].attrs?.narrationMode).toBeNull();
    expect(content[3].attrs?.narrationMode).toBe('Flashback');

    // Badge decoration hiển thị cạnh dòng Flashback
    const badge = editor.view.dom.querySelector('[data-testid="line-narration-badge"]');
    expect(badge).not.toBeNull();
    expect(badge?.getAttribute('data-narration-mode')).toBe('Flashback');

    // Đổi ngược về Present -> lưu Present rõ ràng và ẩn badge
    caretAtEndOf(editor, 3);
    expect(setLineNarrationMode(editor, 'Present')).toBe(true);
    expect(editor.getJSON().content?.[3].attrs?.narrationMode).toBe('Present');
    expect(editor.view.dom.querySelector('[data-testid="line-narration-badge"]')).toBeNull();
  });

  it('hiển thị ghi chú thời kỳ kế bên tên nhân vật trong Panel, không gắn vào tiêu đề Panel', () => {
    const editor = createEditor([
      line('page'),
      {
        type: 'scriptLine',
        attrs: {
          el: 'panel',
          refId: null,
          castRevisions: [{ entryName: 'Goku', variantLabel: 'Lúc nhỏ', versionNumber: 1 }],
        },
      },
      line('character', 'GOKU:'),
      line('dialogue', 'Tui là Goku trẻ'),
    ]);

    const panelEl = editor.view.dom.querySelector('.gn-panel');
    expect(panelEl?.getAttribute('data-label')).not.toContain('Goku');
    expect(panelEl?.getAttribute('data-label')).not.toContain('Lúc nhỏ');

    const charEl = editor.view.dom.querySelector('.gn-character');
    expect(charEl?.getAttribute('data-era')).toBe('Lúc nhỏ');
    const eraWidget = charEl?.querySelector('.gn-char-era');
    expect(eraWidget?.textContent).toBe(' (Lúc nhỏ)');
  });
});
