import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LetteringScriptPanel } from './LetteringScriptPanel';
import type { ScriptLineItem } from './types';
import type { ElementSnapshotDto } from '@/services/element.service';

const LINES: ScriptLineItem[] = [
  {
    id: 'l-speech',
    pageNumber: 1,
    panelNumber: 1,
    characterName: 'Luffy',
    dialogueText: 'Thêm tiêu đề!',
  },
  { id: 'l-dir', pageNumber: 1, panelNumber: 1, stageDirection: 'Toàn cảnh làng' },
  { id: 'l-narr', pageNumber: 1, panelNumber: 2, dialogueText: 'Ba năm sau…' },
  { id: 'l-sfx', pageNumber: 2, panelNumber: 1, dialogueText: 'SFX: RẦM' },
];

const balloon = (over: Partial<ElementSnapshotDto> = {}): ElementSnapshotDto =>
  ({
    elementId: 'el-1',
    elementType: 'SPEECH_BALLOON',
    x: 10,
    y: 10,
    width: 200,
    height: 120,
    zIndex: 1,
    readingOrder: 1,
    content: 'Thêm tiêu đề!',
    scriptLineId: 'l-speech',
    isRemoved: false,
    ...over,
  }) as ElementSnapshotDto;

const renderPanel = (props: Partial<React.ComponentProps<typeof LetteringScriptPanel>> = {}) =>
  render(
    <LetteringScriptPanel
      chapterTitle='Chương 1 - Khởi đầu hành trình'
      scriptLines={LINES}
      activePageNumber={1}
      elements={[]}
      selectedElementId={null}
      {...props}
    />,
  );

describe('LetteringScriptPanel – Script truyện & Liên kết thoại (BR-05)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('phạm vi trang mặc định và chuyển đổi Cả chương / Trang này', () => {
    renderPanel();
    // Mặc định phạm vi 'page': trang 1 có 2 dòng thoại (l-speech, l-narr), l-dir bị bỏ qua
    expect(screen.getByTestId('lettering-script-total')).toHaveTextContent('Tổng: 2 dòng');
    expect(screen.queryByTestId('lettering-script-line-l-dir')).not.toBeInTheDocument();
    expect(screen.getByTestId('lettering-script-line-l-speech')).toBeInTheDocument();
    expect(screen.getByTestId('lettering-script-line-l-narr')).toBeInTheDocument();
    expect(screen.queryByTestId('lettering-script-line-l-sfx')).not.toBeInTheDocument();

    // Chuyển sang phạm vi 'chapter': hiện toàn bộ 3 dòng thoại
    fireEvent.click(screen.getByTestId('lettering-scope-chapter'));
    expect(screen.getByTestId('lettering-script-total')).toHaveTextContent('Tổng: 3 dòng');
    expect(screen.getByTestId('lettering-script-line-l-sfx')).toHaveTextContent('3');
    expect(screen.getByTestId('lettering-script-kind-l-sfx')).toHaveTextContent('SFX');
    // LTD-22: dòng SFX chỉ có nhãn SFX, không có người nói
    expect(screen.getByTestId('lettering-script-line-l-sfx')).not.toHaveTextContent(
      /Nhân vật|Dẫn truyện|:/,
    );
    expect(screen.getAllByText(/Khung 1/).length).toBeGreaterThan(0);

    // Chuyển lại về phạm vi 'page'
    fireEvent.click(screen.getByTestId('lettering-scope-page'));
    expect(screen.getByTestId('lettering-script-total')).toHaveTextContent('Tổng: 2 dòng');
    expect(screen.queryByTestId('lettering-script-line-l-sfx')).not.toBeInTheDocument();
  });

  it('chỉ hiển thị dòng có chữ của trang hiện tại và giữ số thứ tự toàn chương', () => {
    renderPanel();
    expect(screen.getByTestId('lettering-script-total')).toHaveTextContent('Tổng: 2 dòng');
    expect(screen.queryByTestId('lettering-script-line-l-dir')).not.toBeInTheDocument();
    expect(screen.queryByTestId('lettering-script-line-l-sfx')).not.toBeInTheDocument();
    expect(screen.getByTestId('lettering-script-line-l-narr')).toHaveTextContent('2');
    // Tối giản: không tiêu đề chương/trang thừa, không avatar nhân vật
    expect(screen.queryByText('Chương 1 - Khởi đầu hành trình')).not.toBeInTheDocument();
    expect(screen.queryByTestId(/lettering-speaker-avatar-/)).not.toBeInTheDocument();
  });

  it('bấm dòng tạo bóng đúng loại, gắn dòng kịch bản', () => {
    const onAdd = vi.fn();
    renderPanel({ onAddElement: onAdd });
    fireEvent.click(screen.getByTestId('lettering-script-line-l-speech'));
    expect(onAdd).toHaveBeenCalledWith(
      'SPEECH_BALLOON',
      expect.objectContaining({ id: 'l-speech' }),
    );
    fireEvent.click(screen.getByTestId('lettering-script-line-l-narr'));
    expect(onAdd).toHaveBeenCalledWith('NARRATION_BOX', expect.objectContaining({ id: 'l-narr' }));

    // Chuyển sang Cả chương để click dòng l-sfx ở trang 2
    fireEvent.click(screen.getByTestId('lettering-scope-chapter'));
    fireEvent.click(screen.getByTestId('lettering-script-line-l-sfx'));
    expect(onAdd).toHaveBeenCalledWith('SOUND_EFFECT', expect.objectContaining({ id: 'l-sfx' }));
  });

  it('thêm bóng trống (SFX) không gắn kịch bản', () => {
    const onAdd = vi.fn();
    renderPanel({ onAddElement: onAdd });
    fireEvent.click(screen.getByTestId('lettering-drag-sfx'));
    expect(onAdd).toHaveBeenCalledWith('SOUND_EFFECT');
  });

  it('lọc Chưa liên kết / Đã liên kết theo toàn chương', () => {
    renderPanel({ linkedScriptLineIds: new Set(['l-speech']) });

    fireEvent.click(screen.getByTestId('lettering-link-filter-unlinked'));
    expect(screen.queryByTestId('lettering-script-line-l-speech')).not.toBeInTheDocument();
    expect(screen.getByTestId('lettering-script-line-l-narr')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('lettering-link-filter-linked'));
    expect(screen.getByTestId('lettering-script-line-l-speech')).toBeInTheDocument();
    expect(screen.getByTestId('lettering-script-linked-l-speech')).toBeInTheDocument();
    expect(screen.queryByTestId('lettering-script-line-l-narr')).not.toBeInTheDocument();
  });

  it('không hiện mục Liên kết thoại trên trang; dòng của bóng đang chọn được đánh dấu', () => {
    renderPanel({
      elements: [balloon(), balloon({ elementId: 'el-2', readingOrder: 2, scriptLineId: null })],
      selectedElementId: 'el-1',
    });
    expect(screen.queryByTestId('lettering-item-el-1')).not.toBeInTheDocument();
    expect(screen.queryByTestId('lettering-item-el-2')).not.toBeInTheDocument();
    expect(screen.getByTestId('lettering-script-line-l-speech')).toHaveAttribute('data-selected');
  });

  it('đếm bóng thiếu bản dịch khi soạn ngôn ngữ dịch', () => {
    renderPanel({
      elements: [balloon(), balloon({ elementId: 'el-2', texts: { en: 'Hi' } })],
      activeLang: 'en',
      originalLang: 'vi',
    });
    expect(screen.getByTestId('lettering-missing-translations')).toHaveTextContent('1');
  });

  it('không hiển thị nút dịch máy khi activeLang trùng hoặc khác originalLang, vẫn giữ thao tác đặt bóng thủ công', () => {
    const onAdd = vi.fn();
    renderPanel({ activeLang: 'en', originalLang: 'vi', onAddElement: onAdd });
    expect(screen.queryByTestId('lettering-batch-translate-page')).not.toBeInTheDocument();
    expect(screen.queryByTestId('lettering-translate-line-l-speech')).not.toBeInTheDocument();
    expect(screen.queryByTestId('lettering-translate-line-l-narr')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('lettering-script-line-l-speech'));
    expect(onAdd).toHaveBeenCalledWith(
      'SPEECH_BALLOON',
      expect.objectContaining({ id: 'l-speech' }),
    );
  });

  it('chế độ readOnly không cho phép kéo/thêm bóng và vô hiệu hóa 4 nút bóng trống', () => {
    const onAdd = vi.fn();
    renderPanel({ readOnly: true, onAddElement: onAdd });

    const line = screen.getByTestId('lettering-script-line-l-speech');
    expect(line).toHaveAttribute('draggable', 'false');
    expect(line).toHaveClass('cursor-default');

    fireEvent.click(line);
    fireEvent.keyDown(line, { key: 'Enter' });
    expect(onAdd).not.toHaveBeenCalled();

    const speechBtn = screen.getByTestId('lettering-drag-speech');
    expect(speechBtn).toBeDisabled();
    expect(speechBtn).toHaveAttribute('draggable', 'false');
    fireEvent.click(speechBtn);
    expect(onAdd).not.toHaveBeenCalled();
  });
});
