import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Schema } from '@tiptap/pm/model';
import { EditorState } from '@tiptap/pm/state';
import { ScriptLineKind, type ChapterScriptLineDto } from '@/services/scriptLine.service';
import type { ChapterScriptBody } from '@/services/chapter.service';
import type { BibleEntryDto } from '@/services/bible.service';
import type { PageDto } from '@/services/page.service';
import type { PanelDto } from '@/types/pipeline';
import { ScreenplayFlowEditor } from './ScreenplayFlowEditor';
import {
  createScriptFindPlugin,
  filteredOutLines,
  findInScript,
  replaceMatches,
  scriptSpeakers,
} from './scriptFind';
import { readScriptStats } from './scriptStats';
import { scriptToCsv, scriptToText } from './scriptExport';

const schema = new Schema({
  nodes: {
    doc: { content: 'scriptLine+' },
    scriptLine: { content: 'text*', attrs: { el: { default: 'action' } } },
    text: {},
  },
  marks: { bibleRef: {} },
});
const line = (el: string, text = '', linked = false) =>
  schema.node(
    'scriptLine',
    { el },
    text ? [schema.text(text, linked ? [schema.mark('bibleRef')] : [])] : [],
  );
const doc = schema.node('doc', null, [
  line('page'),
  line('panel', 'Mái nhà'),
  line('action', 'Kai chạy'),
  line('action', 'Kai', true),
  line('character', 'KAI:'),
  line('parens', 'nghĩ'),
  line('dialogue', 'Tôi là Kai.'),
  line('character', 'MAI:'),
  line('dialogue', 'Im đi!'),
  line('sfx', 'ẦM'),
]);
const shown = (filter: Parameters<typeof filteredOutLines>[1]) => {
  const hidden = new Set(filteredOutLines(doc, filter));
  const texts: string[] = [];
  doc.forEach((node, pos) => {
    if (!hidden.has(pos)) texts.push(node.textContent);
  });
  return texts;
};

describe('SCR-31 tìm, thay, lọc', () => {
  it('lọc theo loại dòng và theo nhân vật, luôn giữ Trang và Khung', () => {
    expect(scriptSpeakers(doc)).toEqual(['KAI', 'MAI']);
    expect(shown('sfx')).toEqual(['', 'Mái nhà', 'ẦM']);
    expect(shown('narration')).toEqual(['', 'Mái nhà', 'Kai chạy', 'Kai']);
    expect(shown('speaker:MAI')).toEqual(['', 'Mái nhà', 'MAI:', 'Im đi!']);
    expect(shown('all')).toHaveLength(10);
  });

  it('thay mọi chỗ trừ chữ đã gắn Bible, và đếm số chỗ bỏ qua', () => {
    const { tr } = EditorState.create({ doc, plugins: [createScriptFindPlugin()] });
    const matches = findInScript(doc, 'kai');
    expect(matches).toHaveLength(4);
    expect(replaceMatches(tr, matches, 'Hikaru')).toEqual({ replaced: 3, skipped: 1 });
    const texts: string[] = [];
    tr.doc.forEach((node) => texts.push(node.textContent));
    expect(texts.slice(2, 7)).toEqual(['Hikaru chạy', 'Kai', 'Hikaru:', 'nghĩ', 'Tôi là Hikaru.']);
  });

  it('coi ký tự đặc biệt là chữ thường', () => {
    expect(findInScript(doc, '.')).toHaveLength(1);
    expect(findInScript(doc, '(')).toHaveLength(0);
  });
});

const body: ChapterScriptBody = {
  pages: [
    {
      number: 1,
      panels: [
        {
          number: 1,
          direction: 'Toàn cảnh',
          lines: [
            { id: 'a', kind: ScriptLineKind.Narration, text: 'Đêm xuống' },
            { id: 'b', kind: ScriptLineKind.Dialogue, speakerLabel: 'KAI', text: '- Ai "đó"?' },
            { id: 'c', kind: ScriptLineKind.Thought, speakerLabel: 'KAI (OFF)', text: 'Lạ quá' },
            { id: 'd', kind: ScriptLineKind.Sfx, text: 'ẦM' },
          ],
        },
        { number: 2, lines: [] },
      ],
    },
  ],
};

describe('SCR-32 thống kê', () => {
  it('chỉ đếm Thoại và Suy nghĩ cho nhân vật, gộp sắc thái vào cùng tên', () => {
    expect(readScriptStats(body)).toEqual({
      pages: [{ number: 1, panels: 2, words: 4, speakers: ['KAI'] }],
      lines: { dialogue: 1, thought: 1, narration: 1, sfx: 1 },
      speakers: [{ name: 'KAI', lines: 2, words: 4 }],
    });
  });
});

describe('SCR-33 xuất kịch bản', () => {
  it('CSV thoát dấu nháy và chặn công thức Excel', () => {
    const rows = scriptToCsv(body).trim().split('\r\n');
    expect(rows[0]).toBe('\uFEFF"page","panel","order","kind","speaker","text","lineId"'.trim());
    expect(rows[2]).toBe(`"1","1","2","Dialogue","KAI","'- Ai ""đó""?","b"`);
  });

  it('tệp chữ theo bố cục Trang, Khung, TÊN và thoại', () => {
    const text = scriptToText('Chương 1', body, {
      page: (n) => `TRANG ${n}`,
      panel: (n) => `KHUNG ${n}`,
      thought: 'nghĩ',
      narration: 'DẪN TRUYỆN:',
      sfx: 'SFX:',
    });
    expect(text.split('\r\n')).toEqual([
      'Chương 1',
      '',
      'TRANG 1',
      '',
      'KHUNG 1: Toàn cảnh',
      'DẪN TRUYỆN: Đêm xuống',
      'KAI\t- Ai "đó"?',
      'KAI (OFF) (nghĩ)\tLạ quá',
      'SFX: ẦM',
      '',
      'KHUNG 2',
      '',
    ]);
  });
});

describe('ScreenplayFlowEditor', () => {
  const panel = (n: number) => ({ id: `panel-${n}`, pageId: 'page-1', panelNumber: n }) as PanelDto;
  const renderEditor = (props: Partial<React.ComponentProps<typeof ScreenplayFlowEditor>> = {}) =>
    render(
      <ScreenplayFlowEditor
        scriptLines={
          [
            { id: 'l1', kind: ScriptLineKind.Dialogue, speakerLabel: 'KAI', text: 'Chào bạn' },
            { id: 'l2', kind: ScriptLineKind.Dialogue, speakerLabel: 'MAI', text: 'Chào' },
          ].map((l, i) => ({
            ...l,
            lineOrder: i + 1,
            pageId: 'page-1',
            pageNumber: 1,
            panelId: 'panel-1',
            panelNumber: 1,
          })) as unknown as ChapterScriptLineDto[]
        }
        pages={[{ id: 'page-1', pageNumber: 1 } as PageDto]}
        panels={[1, 2, 3, 4, 5, 6, 7, 8].map(panel)}
        canEditScript
        isChapterLocked={false}
        onSave={vi.fn()}
        bibleLoaded
        allBibleEntries={[{ id: 'e1', name: 'Kai', category: 'Character' } as BibleEntryDto]}
        {...props}
      />,
    );

  it('BIB-16: chỉ tên chưa có trong Bible mới có nhãn bản nháp', () => {
    const { container, unmount } = renderEditor();
    const chips = container.querySelectorAll('.gn-new-draft');
    expect(chips).toHaveLength(1);
    expect(chips[0].closest('.gn-character')).toHaveTextContent('MAI');
    expect(chips[0]).toHaveTextContent('Sẽ tạo bản nháp');
    unmount();
    expect(
      renderEditor({ bibleLoaded: false }).container.querySelector('.gn-new-draft'),
    ).toBeNull();
  });

  it('SCR-28: tiêu đề trang có số chữ thoại và báo quá 7 khung', () => {
    const { container } = renderEditor();
    const label = container.querySelector('.gn-page')?.getAttribute('data-label');
    expect(label).toContain('3 chữ thoại');
    expect(label).toContain('quá 7 khung');
  });

  it('mở thanh tìm, thay hết, rồi đóng thì bỏ tô', () => {
    const onContentChange = vi.fn();
    const { container } = renderEditor({ onContentChange });
    fireEvent.click(screen.getByTestId('script-find-toggle'));
    fireEvent.change(screen.getByLabelText('Tìm trong kịch bản'), { target: { value: 'chào' } });
    expect(container.querySelectorAll('.gn-find')).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Thay bằng'), { target: { value: 'Xin chào' } });
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Thay hết' })));
    expect(container.querySelector('.gn-dialogue')).toHaveTextContent('Xin chào bạn');
    expect(screen.getByRole('status')).toHaveTextContent('Đã thay 2 chỗ.');
    expect(onContentChange).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng tìm kiếm' }));
    expect(container.querySelector('.gn-find')).toBeNull();
  });
});
