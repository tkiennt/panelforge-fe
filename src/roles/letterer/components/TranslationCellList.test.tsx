import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import {
  TranslationCellList,
  type TranslationCellListProps,
  type TranslationCellHandlers,
} from './TranslationCellList';
import {
  buildCells,
  type TranslationCell,
  type CellFit,
} from '@/roles/letterer/lib/translationCells';
import type {
  TranslationWorkspacePageDto,
  TranslationSourceElementDto,
  TranslationElementDto,
} from '@/services/chapter-edition.service';

const createHandlers = (
  overrides: Partial<TranslationCellHandlers> = {},
): TranslationCellHandlers => ({
  onSelect: vi.fn(),
  onHover: vi.fn(),
  registerInput: vi.fn(),
  onType: vi.fn(),
  onBlurCell: vi.fn(),
  onCellKeyDown: vi.fn(),
  onSuggest: vi.fn(),
  onAcceptSuggestion: vi.fn(),
  onDropSuggestion: vi.fn(),
  onUseMemory: vi.fn(),
  onFontSize: vi.fn(),
  onFit: vi.fn(),
  onApplyFontToSameType: vi.fn(),
  onScaleBox: vi.fn(),
  onRemove: vi.fn(),
  onResolveConflict: vi.fn(),
  ...overrides,
});

const makeSourceElement = (
  over: Partial<TranslationSourceElementDto> = {},
): TranslationSourceElementDto => ({
  elementId: 'src-1',
  elementType: 'SPEECH_BALLOON',
  x: 50,
  y: 50,
  width: 200,
  height: 100,
  zIndex: 1,
  rotation: 0,
  text: 'Lời thoại gốc 1',
  ...over,
});

export const makeElement = (over: Partial<TranslationElementDto> = {}): TranslationElementDto => ({
  elementId: 'tr-1',
  sourceElementId: 'src-1',
  elementType: 'SPEECH_BALLOON',
  x: 50,
  y: 50,
  width: 200,
  height: 100,
  zIndex: 1,
  rotation: 0,
  text: 'Bản dịch 1',
  sourceText: 'Lời thoại gốc 1',
  isSourceChanged: false,
  version: 1,
  ...over,
});

const mockPage: TranslationWorkspacePageDto = {
  pageId: 'p-1',
  canEdit: true,
  pageNumber: 1,
  widthPx: 1200,
  heightPx: 1800,
  sourceElements: [
    makeSourceElement({ elementId: 'src-1', text: 'Lời thoại gốc 1' }),
    makeSourceElement({
      elementId: 'src-2',
      x: 100,
      y: 200,
      width: 250,
      height: 120,
      zIndex: 2,
      text: 'Lời thoại gốc 2',
    }),
  ],
  elements: [
    makeElement({
      elementId: 'tr-1',
      sourceElementId: 'src-1',
      text: 'Bản dịch 1',
      sourceText: 'Lời thoại gốc 1',
    }),
  ],
  warnings: [],
  untranslatedSourceElementIds: ['src-2'],
};

describe('TranslationCellList (L12)', () => {
  it('IMP-8.5: yêu cầu sửa của Editor hiện thành danh sách để nhảy tới bóng và tô đỏ ô', () => {
    const cells = buildCells(mockPage);
    const onJump = vi.fn();
    const request = {
      id: 'req-1',
      pageId: 'p-1',
      elementId: null,
      sourceElementId: 'src-2',
      comment: 'Câu này chưa dịch',
      requestedByUserId: 'editor-1',
      requestedByName: 'Editor',
      requestedAt: '2026-12-03T00:00:00Z',
    };
    render(
      <TranslationCellList
        page={mockPage}
        cells={cells}
        drafts={{}}
        fits={new Map()}
        balloonRequests={new Map([['src-2', [request]]])}
        conflicts={{}}
        selectedKey={null}
        readOnly={false}
        langName='Tiếng Anh'
        speakerName={() => null}
        memoryFor={() => null}
        terminology={[]}
        canSuggest={false}
        suggestions={{}}
        suggesting={{}}
        search=''
        onSearchChange={vi.fn()}
        searchScope='page'
        onSearchScopeChange={vi.fn()}
        chapterHits={[]}
        onJump={onJump}
        onAcceptAllSuggestions={vi.fn()}
        onDropAllSuggestions={vi.fn()}
        handlers={createHandlers()}
      />,
    );

    expect(screen.getByText('Editor yêu cầu sửa 1 bóng')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tới bóng K2' }));
    expect(onJump).toHaveBeenCalledWith(1, 'src-2');
    expect(screen.getByTestId('translation-row-request-src-2')).toHaveTextContent(
      'Câu này chưa dịch',
    );
    expect(screen.queryByTestId('translation-row-request-src-1')).not.toBeInTheDocument();
  });

  it('ô bóng gốc chưa có lớp dịch vẫn nằm trong danh sách theo thứ tự đọc (K1, K2)', () => {
    const cells = buildCells(mockPage);
    expect(cells).toHaveLength(2);
    expect(cells[0].order).toBe(1);
    expect(cells[0].key).toBe('src-1');
    expect(cells[0].isVirtual).toBe(false);

    expect(cells[1].order).toBe(2);
    expect(cells[1].key).toBe('src-2');
    expect(cells[1].isVirtual).toBe(true);

    const handlers = createHandlers();
    render(
      <TranslationCellList
        page={mockPage}
        cells={cells}
        drafts={{ 'src-1': 'Bản dịch 1', 'src-2': '' }}
        fits={new Map()}
        conflicts={{}}
        selectedKey={null}
        readOnly={false}
        langName='Tiếng Anh'
        speakerName={() => null}
        memoryFor={() => null}
        terminology={[]}
        canSuggest={true}
        suggestions={{}}
        suggesting={{}}
        search=''
        onSearchChange={vi.fn()}
        searchScope='page'
        onSearchScopeChange={vi.fn()}
        chapterHits={[]}
        onJump={vi.fn()}
        onAcceptAllSuggestions={vi.fn()}
        onDropAllSuggestions={vi.fn()}
        handlers={handlers}
      />,
    );

    expect(screen.getByText('K1')).toBeInTheDocument();
    expect(screen.getByText('K2')).toBeInTheDocument();
    expect(screen.getByText('Lời thoại gốc 2')).toBeInTheDocument();
  });

  it('đồng hồ hiển thị "Vừa bóng" khi vừa, "Lố chữ" khi fit.overflow = true, và "Chưa dịch" khi trống', () => {
    const cell1: TranslationCell = {
      key: 'c-1',
      order: 1,
      element: makeElement({
        elementId: 'el-1',
        text: 'Vừa vặn',
      }),
      source: null,
      speakerId: null,
      isSfx: false,
      isVirtual: false,
    };

    const cell2: TranslationCell = {
      key: 'c-2',
      order: 2,
      element: makeElement({
        elementId: 'el-2',
        zIndex: 2,
        text: 'Nội dung rất dài làm tràn bóng thoại nhiều dòng',
      }),
      source: null,
      speakerId: null,
      isSfx: false,
      isVirtual: false,
    };

    const cell3: TranslationCell = {
      key: 'c-3',
      order: 3,
      element: makeElement({
        elementId: 'el-3',
        zIndex: 3,
        text: '',
      }),
      source: null,
      speakerId: null,
      isSfx: false,
      isVirtual: false,
    };

    const fits = new Map<string, CellFit>([
      ['c-1', { overflow: false, lines: 2, capacity: 3, chars: 7, fontSize: 14 }],
      ['c-2', { overflow: true, lines: 6, capacity: 3, chars: 45, fontSize: 14 }],
    ]);

    render(
      <TranslationCellList
        page={mockPage}
        cells={[cell1, cell2, cell3]}
        drafts={{
          'c-1': 'Vừa vặn',
          'c-2': 'Nội dung rất dài làm tràn bóng thoại nhiều dòng',
          'c-3': '',
        }}
        fits={fits}
        conflicts={{}}
        selectedKey={null}
        readOnly={false}
        langName='Tiếng Anh'
        speakerName={() => null}
        memoryFor={() => null}
        terminology={[]}
        canSuggest={true}
        suggestions={{}}
        suggesting={{}}
        search=''
        onSearchChange={vi.fn()}
        searchScope='page'
        onSearchScopeChange={vi.fn()}
        chapterHits={[]}
        onJump={vi.fn()}
        onAcceptAllSuggestions={vi.fn()}
        onDropAllSuggestions={vi.fn()}
        handlers={createHandlers()}
      />,
    );

    // c-1: Vừa bóng
    expect(screen.getByText(/Vừa bóng · 2\/3 dòng/i)).toBeInTheDocument();
    // c-2: Lố chữ
    expect(screen.getByText(/Lố chữ · 6\/3 dòng/i)).toBeInTheDocument();
    // c-3: Chưa dịch
    expect(screen.getByText(/^Chưa dịch$/i)).toBeInTheDocument();
  });

  it('bấm phím Enter gọi onCellKeyDown', () => {
    const onCellKeyDown = vi.fn();
    const handlers = createHandlers({ onCellKeyDown });

    const cell: TranslationCell = {
      key: 'c-1',
      order: 1,
      element: makeElement({
        elementId: 'el-1',
        text: 'Text',
      }),
      source: null,
      speakerId: null,
      isSfx: false,
      isVirtual: false,
    };

    render(
      <TranslationCellList
        page={mockPage}
        cells={[cell]}
        drafts={{ 'c-1': 'Text' }}
        fits={new Map()}
        conflicts={{}}
        selectedKey='c-1'
        readOnly={false}
        langName='Tiếng Anh'
        speakerName={() => null}
        memoryFor={() => null}
        terminology={[]}
        canSuggest={true}
        suggestions={{}}
        suggesting={{}}
        search=''
        onSearchChange={vi.fn()}
        searchScope='page'
        onSearchScopeChange={vi.fn()}
        chapterHits={[]}
        onJump={vi.fn()}
        onAcceptAllSuggestions={vi.fn()}
        onDropAllSuggestions={vi.fn()}
        handlers={handlers}
      />,
    );

    const textarea = screen.getByRole('textbox');
    fireEvent.keyDown(textarea, { key: 'Enter', keyCode: 13 });

    expect(onCellKeyDown).toHaveBeenCalled();
  });

  it('ô đang chọn có nút Xong: gọi onDone, không chọn lại ô', () => {
    const onDone = vi.fn();
    const onSelect = vi.fn();
    const handlers = createHandlers({ onDone, onSelect });
    const cell: TranslationCell = {
      key: 'c-1',
      order: 1,
      element: makeElement({ elementId: 'el-1', text: 'Text' }),
      source: null,
      speakerId: null,
      isSfx: false,
      isVirtual: false,
    };
    render(
      <TranslationCellList
        page={mockPage}
        cells={[cell]}
        drafts={{}}
        fits={new Map()}
        conflicts={{}}
        selectedKey='c-1'
        readOnly={false}
        langName='Tiếng Anh'
        speakerName={() => null}
        memoryFor={() => null}
        terminology={[]}
        canSuggest={false}
        suggestions={{}}
        suggesting={{}}
        search=''
        onSearchChange={vi.fn()}
        searchScope='page'
        onSearchScopeChange={vi.fn()}
        chapterHits={[]}
        onJump={vi.fn()}
        onAcceptAllSuggestions={vi.fn()}
        onDropAllSuggestions={vi.fn()}
        handlers={handlers}
      />,
    );

    fireEvent.click(screen.getByTestId('translation-cell-done-c-1'));

    expect(onDone).toHaveBeenCalledWith(cell);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('gợi ý AI hiển thị các nút Dùng / Bỏ qua cho từng ô và Dùng tất cả / Bỏ tất cả trên đầu', () => {
    const onAcceptSuggestion = vi.fn();
    const onDropSuggestion = vi.fn();
    const onAcceptAllSuggestions = vi.fn();
    const onDropAllSuggestions = vi.fn();
    const handlers = createHandlers({ onAcceptSuggestion, onDropSuggestion });

    const cell: TranslationCell = {
      key: 'c-1',
      order: 1,
      element: makeElement({
        elementId: 'el-1',
        text: '',
      }),
      source: null,
      speakerId: null,
      isSfx: false,
      isVirtual: false,
    };

    render(
      <TranslationCellList
        page={mockPage}
        cells={[cell]}
        drafts={{ 'c-1': '' }}
        fits={new Map()}
        conflicts={{}}
        selectedKey='c-1'
        readOnly={false}
        langName='Tiếng Anh'
        speakerName={() => null}
        memoryFor={() => null}
        terminology={[]}
        canSuggest={true}
        suggestions={{ 'c-1': 'Suggested translation' }}
        suggesting={{}}
        search=''
        onSearchChange={vi.fn()}
        searchScope='page'
        onSearchScopeChange={vi.fn()}
        chapterHits={[]}
        onJump={vi.fn()}
        onAcceptAllSuggestions={onAcceptAllSuggestions}
        onDropAllSuggestions={onDropAllSuggestions}
        handlers={handlers}
      />,
    );

    // Gợi ý cấp ô
    expect(screen.getByText('Suggested translation')).toBeInTheDocument();
    const useBtn = screen.getByRole('button', { name: 'Dùng' });
    fireEvent.click(useBtn);
    expect(onAcceptSuggestion).toHaveBeenCalledWith(cell, false);

    const skipBtn = screen.getByRole('button', { name: 'Bỏ qua' });
    fireEvent.click(skipBtn);
    expect(onDropSuggestion).toHaveBeenCalledWith('c-1');

    // Nút dùng tất cả / bỏ tất cả trên thanh công cụ
    const useAllBtn = screen.getByRole('button', { name: /Dùng tất cả/i });
    const dropAllBtn = screen.getByRole('button', { name: /Bỏ tất cả/i });

    fireEvent.click(useAllBtn);
    expect(onAcceptAllSuggestions).toHaveBeenCalled();

    fireEvent.click(dropAllBtn);
    expect(onDropAllSuggestions).toHaveBeenCalled();
  });

  it('ô xung đột hiển thị 2 nút "Dùng bản của tôi" và "Lấy bản máy chủ"', () => {
    const onResolveConflict = vi.fn();
    const handlers = createHandlers({ onResolveConflict });

    const cell: TranslationCell = {
      key: 'c-conflict',
      order: 1,
      element: makeElement({
        elementId: 'el-conflict',
        text: 'Bản của máy chủ',
        version: 5,
      }),
      source: null,
      speakerId: null,
      isSfx: false,
      isVirtual: false,
    };

    const conflicts = {
      'c-conflict': {
        key: 'c-conflict',
        pageId: 'p-1',
        server: cell.element,
        mine: {
          ...cell.element,
          text: 'Bản của tôi',
          version: 4,
        },
      },
    };

    render(
      <TranslationCellList
        page={mockPage}
        cells={[cell]}
        drafts={{ 'c-conflict': 'Bản của tôi' }}
        fits={new Map()}
        conflicts={conflicts}
        selectedKey='c-conflict'
        readOnly={false}
        langName='Tiếng Anh'
        speakerName={() => null}
        memoryFor={() => null}
        terminology={[]}
        canSuggest={true}
        suggestions={{}}
        suggesting={{}}
        search=''
        onSearchChange={vi.fn()}
        searchScope='page'
        onSearchScopeChange={vi.fn()}
        chapterHits={[]}
        onJump={vi.fn()}
        onAcceptAllSuggestions={vi.fn()}
        onDropAllSuggestions={vi.fn()}
        handlers={handlers}
      />,
    );

    const useMineBtn = screen.getByRole('button', { name: /Dùng bản của tôi/i });
    const useServerBtn = screen.getByRole('button', { name: /Lấy bản máy chủ/i });

    expect(useMineBtn).toBeInTheDocument();
    expect(useServerBtn).toBeInTheDocument();

    fireEvent.click(useMineBtn);
    expect(onResolveConflict).toHaveBeenCalledWith(cell, 'mine');

    fireEvent.click(useServerBtn);
    expect(onResolveConflict).toHaveBeenCalledWith(cell, 'server');
  });
  it('ô SFX giữ gốc có ô chú thích, Enter lưu chú thích đã cắt khoảng trắng', () => {
    const onGloss = vi.fn();
    const cell: TranslationCell = {
      key: 'c-sfx',
      order: 1,
      element: makeElement({
        elementType: 'SOUND_EFFECT',
        disposition: 'KeepOriginal',
        text: 'ドン',
        gloss: null,
      }),
      source: null,
      speakerId: null,
      isSfx: true,
      isVirtual: false,
    };
    render(
      <TranslationCellList
        page={mockPage}
        cells={[cell]}
        drafts={{}}
        fits={new Map()}
        conflicts={{}}
        selectedKey='c-sfx'
        readOnly={false}
        langName='Tiếng Anh'
        speakerName={() => null}
        memoryFor={() => null}
        terminology={[]}
        canSuggest={false}
        suggestions={{}}
        suggesting={{}}
        search=''
        onSearchChange={vi.fn()}
        searchScope='page'
        onSearchScopeChange={vi.fn()}
        chapterHits={[]}
        onJump={vi.fn()}
        onAcceptAllSuggestions={vi.fn()}
        onDropAllSuggestions={vi.fn()}
        handlers={createHandlers({ onGloss })}
      />,
    );

    const input = screen.getByTestId('sfx-gloss-input');
    expect(input).toHaveAttribute('maxLength', '40');
    fireEvent.change(input, { target: { value: '  BOOM ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onGloss).toHaveBeenCalledWith(cell, 'BOOM');
  });

  it('ô SFX khác dáng bản gốc có nút Lấy dáng từ bản gốc, cùng dáng thì ẩn', () => {
    const onCopyShape = vi.fn();
    const source = makeSourceElement({
      elementType: 'SOUND_EFFECT',
      rotation: -12,
      style: { fontFamily: 'Bangers', fontSize: 60, warp: 'arc', warpAmount: 0.4, skew: 10 },
    });
    const cell: TranslationCell = {
      key: 'c-sfx',
      order: 1,
      element: makeElement({ elementType: 'SOUND_EFFECT', text: 'BOOM' }),
      source,
      speakerId: null,
      isSfx: true,
      isVirtual: false,
    };
    const props = {
      page: mockPage,
      drafts: {},
      fits: new Map(),
      conflicts: {},
      selectedKey: 'c-sfx',
      readOnly: false,
      langName: 'Tiếng Anh',
      speakerName: () => null,
      memoryFor: () => null,
      terminology: [],
      canSuggest: false,
      suggestions: {},
      suggesting: {},
      search: '',
      onSearchChange: vi.fn(),
      searchScope: 'page' as const,
      onSearchScopeChange: vi.fn(),
      chapterHits: [],
      onJump: vi.fn(),
      onAcceptAllSuggestions: vi.fn(),
      onDropAllSuggestions: vi.fn(),
      handlers: createHandlers({ onCopyShape }),
    };
    const { rerender } = render(<TranslationCellList {...props} cells={[cell]} />);
    fireEvent.click(screen.getByTestId('sfx-copy-shape'));
    expect(onCopyShape).toHaveBeenCalledWith(cell);

    const copied = {
      ...cell,
      element: makeElement({
        elementType: 'SOUND_EFFECT',
        text: 'BOOM',
        rotation: -12,
        style: source.style,
      }),
    };
    rerender(<TranslationCellList {...props} cells={[copied]} />);
    expect(screen.queryByTestId('sfx-copy-shape')).toBeNull();
  });

  it('ô đang chọn: cách xử lý, đổi lớp, áp cỡ cùng loại nằm trong menu ⋯; chọn "Không cần dịch" mới hiện ô lý do', () => {
    const onDisposition = vi.fn();
    const onLayer = vi.fn();
    const onApplyFontToSameType = vi.fn();
    const onSelect = vi.fn();
    const handlers = createHandlers({ onDisposition, onLayer, onApplyFontToSameType, onSelect });
    const cell: TranslationCell = {
      key: 'c-1',
      order: 1,
      element: makeElement({ elementId: 'el-1', text: 'Text', providerUsed: 'OpenAI' }),
      source: null,
      speakerId: null,
      isSfx: false,
      isVirtual: false,
    };
    render(
      <TranslationCellList
        page={mockPage}
        cells={[cell]}
        drafts={{ 'c-1': 'Text' }}
        fits={new Map()}
        conflicts={{}}
        selectedKey='c-1'
        readOnly={false}
        langName='Tiếng Anh'
        speakerName={() => null}
        memoryFor={() => null}
        terminology={[]}
        canSuggest={false}
        suggestions={{}}
        suggesting={{}}
        search=''
        onSearchChange={vi.fn()}
        searchScope='page'
        onSearchScopeChange={vi.fn()}
        chapterHits={[]}
        onJump={vi.fn()}
        onAcceptAllSuggestions={vi.fn()}
        onDropAllSuggestions={vi.fn()}
        handlers={handlers}
      />,
    );

    // Không còn ô chọn "Cách xử lý" và chip nhà cung cấp hiện sẵn trên thẻ
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByText('OpenAI')).toBeNull();
    expect(screen.queryByTestId('translation-disposition-reason')).toBeNull();

    const menu = screen.getByTestId('translation-balloon-more-menu');
    fireEvent.click(within(menu).getByText(/Áp cỡ này cho ô cùng loại/i));
    expect(onApplyFontToSameType).toHaveBeenCalledWith(cell);
    fireEvent.click(within(menu).getByText(/Đưa bóng lên trên/i));
    expect(onLayer).toHaveBeenCalledWith(cell, 'front');
    // Bấm trong menu không nổi lên thẻ ô
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.click(within(menu).getByText(/Không cần dịch/i));
    const reasonRow = screen.getByTestId('translation-disposition-reason');
    const reason = within(reasonRow).getByRole('textbox');
    fireEvent.change(reason, { target: { value: 'Chữ trang trí' } });
    fireEvent.click(within(reasonRow).getByRole('button', { name: /Áp dụng/i }));
    expect(onDisposition).toHaveBeenCalledWith(cell, 'NotApplicable', 'Chữ trang trí');
  });

  it('thẻ bóng chưa chọn thu gọn (không có ô nhập), thanh công cụ bóng chờ chọn bóng', () => {
    const cells: TranslationCell[] = [1, 2].map((n) => ({
      key: `c-${n}`,
      order: n,
      element: makeElement({ elementId: `el-${n}`, text: `Bản dịch ${n}` }),
      source: null,
      speakerId: null,
      isSfx: false,
      isVirtual: false,
    }));
    const props: TranslationCellListProps = {
      page: mockPage,
      cells,
      drafts: {},
      fits: new Map(),
      conflicts: {},
      selectedKey: null,
      readOnly: false,
      langName: 'Tiếng Anh',
      speakerName: () => null,
      memoryFor: () => null,
      terminology: [],
      canSuggest: false,
      suggestions: {},
      suggesting: {},
      search: '',
      onSearchChange: vi.fn(),
      searchScope: 'page',
      onSearchScopeChange: vi.fn(),
      chapterHits: [],
      onJump: vi.fn(),
      onAcceptAllSuggestions: vi.fn(),
      onDropAllSuggestions: vi.fn(),
      handlers: createHandlers(),
    };
    const { rerender } = render(<TranslationCellList {...props} />);
    expect(screen.queryAllByRole('textbox').filter((el) => el.tagName === 'TEXTAREA')).toHaveLength(
      0,
    );
    expect(screen.getByTestId('translation-row-preview-c-1')).toHaveTextContent('Bản dịch 1');
    const tools = screen.getByTestId('translation-balloon-tools');
    expect(within(tools).getByRole('button', { name: /Giảm cỡ chữ/i })).toBeDisabled();

    rerender(<TranslationCellList {...props} selectedKey='c-2' />);
    const areas = screen.getAllByRole('textbox').filter((el) => el.tagName === 'TEXTAREA');
    expect(areas).toHaveLength(1);
    expect(areas[0]).toHaveValue('Bản dịch 2');
    expect(screen.queryByTestId('translation-row-preview-c-2')).toBeNull();
  });
});
