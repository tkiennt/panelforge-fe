import { describe, expect, it } from 'vitest';
import type { JSONContent } from '@tiptap/core';
import { applyImportToDoc } from './importIntoDoc';
import { convertScriptTextToEditorNodes } from './scriptConverterAdapter';

const ln = (el: string, text = '', attrs: Record<string, unknown> = {}): JSONContent => ({
  type: 'scriptLine',
  attrs: { el, refId: null, ...attrs },
  ...(text ? { content: [{ type: 'text', text }] } : {}),
});

const els = (doc: JSONContent) => (doc.content ?? []).map((n) => n.attrs?.el);

const SCRIPT = `TRANG 1
Panel 1: Cận cảnh Minh
MINH: Xin chào
TRANG 2
Panel 1: Toàn cảnh phố`;

describe('applyImportToDoc', () => {
  describe('chương mới chỉ có Trang 1 / Panel 1 rỗng', () => {
    const blank: JSONContent = {
      type: 'doc',
      content: [ln('page', '', { refId: 'page-1' }), ln('panel', '', { refId: 'panel-1' })],
    };

    it.each(['append', 'insert'] as const)(
      '%s: nội dung bắt đầu ở trang 1, không để lại trang trống',
      (mode) => {
        const result = applyImportToDoc(blank, convertScriptTextToEditorNodes(SCRIPT), mode);
        expect(result).not.toBeNull();
        const doc = result!;
        expect(els(doc).filter((e) => e === 'page')).toHaveLength(2);
        expect(els(doc).slice(0, 3)).toEqual(['page', 'panel', 'character']);
        expect(doc.content?.[0].attrs?.refId).toBe('page-1');
        expect(doc.content?.[1].attrs?.refId).toBe('panel-1');
        expect(doc.content?.[1].content?.[0].text).toContain('Cận cảnh');
      },
    );

    it('giữ Id trang/panel có sẵn khi kịch bản dán không mở đầu bằng TRANG', () => {
      const doc = applyImportToDoc(
        blank,
        [ln('character', 'MINH:'), ln('dialogue', 'Xin chào')],
        'append',
      )!;
      expect(els(doc)).toEqual(['page', 'panel', 'character', 'dialogue']);
      expect(doc.content?.[0].attrs?.refId).toBe('page-1');
      expect(doc.content?.[1].attrs?.refId).toBe('panel-1');
    });
  });

  describe('chương đã có nội dung', () => {
    it.each(['append', 'insert'] as const)('%s: không thay tài liệu (giữ cách chèn cũ)', (mode) => {
      const filled: JSONContent = {
        type: 'doc',
        content: [
          ln('page', '', { refId: 'page-1' }),
          ln('panel', '', { refId: 'panel-1' }),
          ln('action', 'Mưa rơi'),
        ],
      };
      expect(applyImportToDoc(filled, convertScriptTextToEditorNodes(SCRIPT), mode)).toBeNull();
    });

    it('panel có mô tả cũng tính là có nội dung', () => {
      const described: JSONContent = {
        type: 'doc',
        content: [ln('page'), ln('panel', '[Cận cảnh]')],
      };
      expect(
        applyImportToDoc(described, convertScriptTextToEditorNodes(SCRIPT), 'append'),
      ).toBeNull();
    });

    it('nhiều trang rỗng không phải khối mặc định', () => {
      const twoPages: JSONContent = {
        type: 'doc',
        content: [ln('page'), ln('panel'), ln('page'), ln('panel')],
      };
      expect(
        applyImportToDoc(twoPages, convertScriptTextToEditorNodes(SCRIPT), 'append'),
      ).toBeNull();
    });
  });

  it('replace luôn thay toàn bộ tài liệu', () => {
    const filled: JSONContent = {
      type: 'doc',
      content: [ln('page'), ln('panel'), ln('action', 'Mưa')],
    };
    const nodes = convertScriptTextToEditorNodes(SCRIPT);
    expect(applyImportToDoc(filled, nodes, 'replace')).toEqual({ type: 'doc', content: nodes });
  });
});
