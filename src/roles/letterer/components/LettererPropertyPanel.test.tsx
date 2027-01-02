import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { LettererPropertyPanel } from './LettererPropertyPanel';
import type { ElementSnapshotDto } from '@/services/element.service';
import { SFX_COLORS, SFX_OUTLINE } from '@/shared/utils/textStyle';

vi.mock('@/shared/features/lettering/LetteringAiShorten', () => ({
  LetteringAiShorten: ({ defaultMaxChars }: { defaultMaxChars?: (len: number) => number }) => (
    <div data-testid='lettering-ai-shorten-mock'>AI Shorten Ready</div>
  ),
}));

// Ô nhập SFX gọi kho SFX qua React Query, ngoài phạm vi các test bảng Thuộc tính này
vi.mock('@/shared/features/lettering/SfxInput', () => ({
  SfxInput: () => <div data-testid='sfx-input-mock' />,
}));

const makeBalloon = (over: Partial<ElementSnapshotDto> = {}): ElementSnapshotDto =>
  ({
    elementId: 'el-1',
    elementType: 'SPEECH_BALLOON',
    x: 100,
    y: 100,
    width: 200,
    height: 120,
    zIndex: 1,
    readingOrder: 1,
    content: 'Xin chào thế giới manga!',
    currentLineText: 'Xin chào thế giới manga!',
    scriptLineId: 'line-1',
    version: 1,
    isRemoved: false,
    rotation: 0,
    style: JSON.stringify({ fontSize: 16, balloonShape: 'oval' }),
    ...over,
  }) as ElementSnapshotDto;

const makeSfx = (over: Partial<ElementSnapshotDto> = {}): ElementSnapshotDto =>
  ({
    elementId: 'sfx-1',
    elementType: 'SOUND_EFFECT',
    x: 150,
    y: 150,
    width: 120,
    height: 60,
    zIndex: 2,
    readingOrder: 2,
    content: 'BÙM!',
    currentLineText: 'BÙM!',
    scriptLineId: 'line-2',
    version: 1,
    isRemoved: false,
    rotation: 15,
    style: JSON.stringify({ fontSize: 24, color: SFX_COLORS.ink }),
    ...over,
  }) as ElementSnapshotDto;

describe('LettererPropertyPanel (L10)', () => {
  it('SFX: chọn màu gọi onChangeStyle({ color }), bật viền gọi onChangeStyle({ strokeColor, strokeWidth })', () => {
    const onChangeStyle = vi.fn();
    render(
      <LettererPropertyPanel
        element={makeSfx()}
        originalLang='vi'
        readOnly={false}
        canUseAiShorten={true}
        seriesId='ser-1'
        pageId='p-1'
        keepOutCollision={null}
        onCommitText={vi.fn()}
        onSyncScriptText={vi.fn()}
        onChangeStyle={onChangeStyle}
        onRotate={vi.fn()}
        onPlaceInPanel={vi.fn()}
        onDelete={vi.fn()}
        onSuggestPosition={vi.fn()}
        onReloadPage={vi.fn()}
      />,
    );

    // Bật viền nền
    const outlineBtn = screen.getByRole('button', { name: /Viền nền/ });
    fireEvent.click(outlineBtn);
    expect(onChangeStyle).toHaveBeenCalledWith(
      expect.objectContaining({
        strokeColor: SFX_OUTLINE.strokeColor,
        strokeWidth: SFX_OUTLINE.strokeWidth,
      }),
    );

    // Chọn màu SFX (ví dụ màu đỏ)
    const colorGroup = screen.getByRole('group', { name: /Màu SFX/ });
    expect(colorGroup).toBeInTheDocument();
    const colorBtns = screen.getAllByRole('button');
    const redBtn = colorBtns.find(
      (b) => b.textContent?.includes('Đỏ') || b.textContent?.includes('red'),
    );
    if (redBtn) {
      fireEvent.click(redBtn);
      expect(onChangeStyle).toHaveBeenCalledWith(
        expect.objectContaining({
          color: expect.any(String),
        }),
      );
    }
  });

  it('SFX: có bộ chỉnh dáng chữ (TASK-14.2), chọn dáng gọi onChangeStyle({ warp })', () => {
    const onChangeStyle = vi.fn();
    render(
      <LettererPropertyPanel
        element={makeSfx()}
        originalLang='vi'
        readOnly={false}
        canUseAiShorten={true}
        seriesId='ser-1'
        pageId='p-1'
        keepOutCollision={null}
        onCommitText={vi.fn()}
        onSyncScriptText={vi.fn()}
        onChangeStyle={onChangeStyle}
        onRotate={vi.fn()}
        onPlaceInPanel={vi.fn()}
        onDelete={vi.fn()}
        onSuggestPosition={vi.fn()}
        onReloadPage={vi.fn()}
      />,
    );

    expect(screen.getByTestId('lettering-sfx-shape')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('lettering-sfx-warp'), { target: { value: 'arc' } });
    expect(onChangeStyle).toHaveBeenCalledWith(expect.objectContaining({ warp: 'arc' }));

    fireEvent.change(screen.getByTestId('lettering-sfx-color-picker'), {
      target: { value: '#1234ab' },
    });
    expect(onChangeStyle).toHaveBeenCalledWith({ color: '#1234AB' });
  });

  it('SFX: chỉnh góc nghiêng trong khoảng -45 đến 45 với bước 5 và commit gọi onRotate(deg)', () => {
    const onRotate = vi.fn();
    render(
      <LettererPropertyPanel
        element={makeSfx({ rotation: 0 })}
        originalLang='vi'
        readOnly={false}
        canUseAiShorten={true}
        seriesId='ser-1'
        pageId='p-1'
        keepOutCollision={null}
        onCommitText={vi.fn()}
        onSyncScriptText={vi.fn()}
        onChangeStyle={vi.fn()}
        onRotate={onRotate}
        onPlaceInPanel={vi.fn()}
        onDelete={vi.fn()}
        onSuggestPosition={vi.fn()}
        onReloadPage={vi.fn()}
      />,
    );

    const slider = screen.getByTestId('lettering-sfx-rotation');
    expect(slider).toHaveAttribute('min', '-45');
    expect(slider).toHaveAttribute('max', '45');
    expect(slider).toHaveAttribute('step', '5');

    fireEvent.change(slider, { target: { value: '25' } });
    fireEvent.pointerUp(slider);
    expect(onRotate).toHaveBeenCalledWith(25);
  });

  it('AI rút gọn: chỉ hiện khi text > 20 ký tự, không phải SFX và canUseAiShorten=true', () => {
    const { rerender } = render(
      <LettererPropertyPanel
        element={makeBalloon({ content: 'Một câu thoại rất dài vượt quá hai mươi ký tự' })}
        originalLang='vi'
        readOnly={false}
        canUseAiShorten={true}
        seriesId='ser-1'
        pageId='p-1'
        keepOutCollision={null}
        onCommitText={vi.fn()}
        onSyncScriptText={vi.fn()}
        onChangeStyle={vi.fn()}
        onRotate={vi.fn()}
        onPlaceInPanel={vi.fn()}
        onDelete={vi.fn()}
        onSuggestPosition={vi.fn()}
        onReloadPage={vi.fn()}
      />,
    );

    // > 20 ký tự + thoại + canUseAiShorten = true -> hiện
    expect(screen.getByTestId('lettering-ai-shorten-mock')).toBeInTheDocument();

    // Câu ngắn <= 20 ký tự -> ẩn
    rerender(
      <LettererPropertyPanel
        element={makeBalloon({ content: 'Chào bạn nhé!' })}
        originalLang='vi'
        readOnly={false}
        canUseAiShorten={true}
        seriesId='ser-1'
        pageId='p-1'
        keepOutCollision={null}
        onCommitText={vi.fn()}
        onSyncScriptText={vi.fn()}
        onChangeStyle={vi.fn()}
        onRotate={vi.fn()}
        onPlaceInPanel={vi.fn()}
        onDelete={vi.fn()}
        onSuggestPosition={vi.fn()}
        onReloadPage={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('lettering-ai-shorten-mock')).toBeNull();

    // SFX -> ẩn
    rerender(
      <LettererPropertyPanel
        element={makeSfx({ content: 'BÙM BÙM BÙM RẤT DÀI VƯỢT QUÁ HAI MƯƠI KÝ TỰ' })}
        originalLang='vi'
        readOnly={false}
        canUseAiShorten={true}
        seriesId='ser-1'
        pageId='p-1'
        keepOutCollision={null}
        onCommitText={vi.fn()}
        onSyncScriptText={vi.fn()}
        onChangeStyle={vi.fn()}
        onRotate={vi.fn()}
        onPlaceInPanel={vi.fn()}
        onDelete={vi.fn()}
        onSuggestPosition={vi.fn()}
        onReloadPage={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('lettering-ai-shorten-mock')).toBeNull();

    // canUseAiShorten = false -> ẩn
    rerender(
      <LettererPropertyPanel
        element={makeBalloon({ content: 'Một câu thoại rất dài vượt quá hai mươi ký tự' })}
        originalLang='vi'
        readOnly={false}
        canUseAiShorten={false}
        seriesId='ser-1'
        pageId='p-1'
        keepOutCollision={null}
        onCommitText={vi.fn()}
        onSyncScriptText={vi.fn()}
        onChangeStyle={vi.fn()}
        onRotate={vi.fn()}
        onPlaceInPanel={vi.fn()}
        onDelete={vi.fn()}
        onSuggestPosition={vi.fn()}
        onReloadPage={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('lettering-ai-shorten-mock')).toBeNull();
  });

  it('khối "Cập nhật theo kịch bản" hiện khi isStale=true, bấm nút gọi onSyncScriptText', async () => {
    const onSync = vi.fn().mockResolvedValue(undefined);
    render(
      <LettererPropertyPanel
        element={makeBalloon({
          isStale: true,
          currentLineText: 'Thoại mới từ Writer sau khi sửa kịch bản',
          content: 'Thoại cũ trước đó',
        })}
        originalLang='vi'
        readOnly={false}
        canUseAiShorten={true}
        seriesId='ser-1'
        pageId='p-1'
        keepOutCollision={null}
        onCommitText={vi.fn()}
        onSyncScriptText={onSync}
        onChangeStyle={vi.fn()}
        onRotate={vi.fn()}
        onPlaceInPanel={vi.fn()}
        onDelete={vi.fn()}
        onSuggestPosition={vi.fn()}
        onReloadPage={vi.fn()}
      />,
    );

    expect(screen.getByTestId('lettering-stale-diff')).toBeInTheDocument();
    const syncBtn = screen.getByTestId('lettering-sync-script-btn');
    expect(syncBtn).toBeInTheDocument();

    fireEvent.click(syncBtn);
    await waitFor(() => {
      expect(onSync).toHaveBeenCalledTimes(1);
    });
  });
  it('SFX sát mép khung: hiện nhắc vàng; không có khoảng hở thì không hiện', () => {
    const props = {
      element: makeSfx(),
      originalLang: 'vi',
      readOnly: false,
      canUseAiShorten: false,
      seriesId: 'ser-1',
      pageId: 'p-1',
      keepOutCollision: null,
      onCommitText: vi.fn(),
      onSyncScriptText: vi.fn(),
      onChangeStyle: vi.fn(),
      onRotate: vi.fn(),
      onPlaceInPanel: vi.fn(),
      onDelete: vi.fn(),
      onSuggestPosition: vi.fn(),
      onReloadPage: vi.fn(),
    };
    const { rerender } = render(<LettererPropertyPanel {...props} sfxEdgeGap={3} />);
    expect(screen.getByTestId('sfx-edge-callout')).toBeInTheDocument();

    rerender(<LettererPropertyPanel {...props} sfxEdgeGap={null} />);
    expect(screen.queryByTestId('sfx-edge-callout')).not.toBeInTheDocument();
  });

  it('giữ nguyên chữ đang gõ khi element.version tăng và nội dung server đổi; cập nhật nếu chưa gõ gì', () => {
    const baseProps = {
      originalLang: 'vi',
      readOnly: false,
      canUseAiShorten: false,
      seriesId: 'ser-1',
      pageId: 'p-1',
      keepOutCollision: null,
      onCommitText: vi.fn(),
      onSyncScriptText: vi.fn(),
      onChangeStyle: vi.fn(),
      onRotate: vi.fn(),
      onPlaceInPanel: vi.fn(),
      onDelete: vi.fn(),
      onSuggestPosition: vi.fn(),
      onReloadPage: vi.fn(),
    };

    const { rerender } = render(
      <LettererPropertyPanel
        {...baseProps}
        element={makeBalloon({ scriptLineId: null, content: 'Thoại cũ', version: 1 })}
      />,
    );

    const input = screen.getByTestId('lettering-text-input');
    fireEvent.change(input, { target: { value: 'Đang sửa dở' } });

    rerender(
      <LettererPropertyPanel
        {...baseProps}
        element={makeBalloon({ scriptLineId: null, content: 'Thoại mới từ server', version: 2 })}
      />,
    );
    expect(screen.getByTestId('lettering-text-input')).toHaveValue('Đang sửa dở');

    // Khi chưa chỉnh sửa gì (element mới), nội dung server mới được cập nhật bình thường
    rerender(
      <LettererPropertyPanel
        {...baseProps}
        element={makeBalloon({
          elementId: 'el-2',
          scriptLineId: null,
          content: 'Thoại 2 gốc',
          version: 1,
        })}
      />,
    );
    expect(screen.getByTestId('lettering-text-input')).toHaveValue('Thoại 2 gốc');

    rerender(
      <LettererPropertyPanel
        {...baseProps}
        element={makeBalloon({
          elementId: 'el-2',
          scriptLineId: null,
          content: 'Thoại 2 mới',
          version: 2,
        })}
      />,
    );
    expect(screen.getByTestId('lettering-text-input')).toHaveValue('Thoại 2 mới');
  });
});
