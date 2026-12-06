import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useLetteringBalloons } from './useLetteringBalloons';
import { elementService, type ElementSnapshotDto } from '@/services/element.service';
import { fontService, sfxSizeToPx, type FontCatalogDto } from '@/services/font.service';
import type { PageDto } from '@/services/page.service';

// TASK-14.8 AC #2, #3, #5: SFX từ dòng kịch bản nhận font/bậc cỡ gợi ý; áp kiểu hàng loạt dừng ở 409.
vi.mock('@/services/element.service', async (orig) => {
  const actual = await orig<typeof import('@/services/element.service')>();
  return {
    ...actual,
    elementService: {
      getPageSnapshot: vi.fn(),
      addElement: vi.fn(),
      updateElementText: vi.fn(),
      moveElement: vi.fn(),
      updateElementStyle: vi.fn(),
    },
  };
});

vi.mock('@/services/font.service', async (orig) => {
  const actual = await orig<typeof import('@/services/font.service')>();
  return { ...actual, fontService: { getCatalog: vi.fn() } };
});

const catalog: FontCatalogDto = {
  fonts: [],
  sfxSizeFractions: { S: 0.025, M: 0.04, L: 0.06, XL: 0.085 },
  minFontSize: 14,
  maxFontSize: 160,
};

const page = { id: 'p1', chapterId: 'c', pageNumber: 1, widthPx: 1200, heightPx: 1800 } as PageDto;
const toast = { success: vi.fn(), info: vi.fn() };

const sfx = (id: string, version: number, fontFamily = 'Bangers'): ElementSnapshotDto => ({
  elementId: id,
  elementType: 'SOUND_EFFECT',
  x: 100,
  y: 100,
  width: 200,
  height: 120,
  zIndex: 1,
  content: 'RẦM',
  version,
  isRemoved: false,
  style: { fontFamily, fontSize: 56, align: 'center', color: '#171717' } as never,
});

describe('sfxSizeToPx – quy bậc cỡ ra px như SfxSizeLevels.ToPixels', () => {
  it('nhân chiều cao trang với hệ số bậc', () => {
    expect(sfxSizeToPx(catalog, 'S', 1800)).toBe(45);
    expect(sfxSizeToPx(catalog, 'L', 1800)).toBe(108);
    expect(sfxSizeToPx(catalog, 'XL', 1800)).toBe(153);
  });

  it('kẹp trong 14..160', () => {
    expect(sfxSizeToPx(catalog, 'S', 300)).toBe(14);
    expect(sfxSizeToPx(catalog, 'XL', 4000)).toBe(160);
  });
});

describe('useLetteringBalloons – SFX từ dòng kịch bản', () => {
  beforeEach(() => {
    vi.mocked(elementService.getPageSnapshot)
      .mockReset()
      .mockResolvedValue({ elements: [] } as never);
    vi.mocked(elementService.addElement)
      .mockReset()
      .mockResolvedValue({ elementId: 'el-new' } as never);
    vi.mocked(elementService.updateElementStyle)
      .mockReset()
      .mockResolvedValue({ elementVersion: 2 } as never);
    vi.mocked(fontService.getCatalog).mockReset().mockResolvedValue(catalog);
  });

  it('dùng font và bậc cỡ Writer gợi ý, quy bậc theo chiều cao trang', async () => {
    const { result } = renderHook(() => useLetteringBalloons(page, [], 1, toast));
    await waitFor(() => expect(elementService.getPageSnapshot).toHaveBeenCalled());

    await act(async () => {
      await result.current.addElement('SOUND_EFFECT', {
        id: 'l-sfx',
        pageNumber: 1,
        panelNumber: 1,
        dialogueText: 'RẦM',
        sfx: { fontFamily: 'Dela Gothic One', sizeLevel: 'L' },
      } as never);
    });

    const [, elementId, req] = vi.mocked(elementService.updateElementStyle).mock.calls[0];
    expect(elementId).toBe('el-new');
    expect(req.expectedElementVersion).toBe(1);
    expect(req.style).toMatchObject({ fontFamily: 'Dela Gothic One', fontSize: 108 });
  });

  it('dòng không có gợi ý thì không gọi đổi kiểu', async () => {
    const { result } = renderHook(() => useLetteringBalloons(page, [], 1, toast));
    await waitFor(() => expect(elementService.getPageSnapshot).toHaveBeenCalled());

    await act(async () => {
      await result.current.addElement('SOUND_EFFECT', {
        id: 'l-plain',
        pageNumber: 1,
        panelNumber: 1,
        dialogueText: 'BỤP',
      } as never);
    });

    expect(elementService.updateElementStyle).not.toHaveBeenCalled();
    expect(fontService.getCatalog).not.toHaveBeenCalled();
  });
});

describe('useLetteringBalloons – áp kiểu cho mọi SFX của trang', () => {
  beforeEach(() => {
    vi.mocked(elementService.getPageSnapshot)
      .mockReset()
      .mockResolvedValue({
        elements: [sfx('src', 4, 'Dela Gothic One'), sfx('a', 2), sfx('b', 7), sfx('c', 1)],
      } as never);
    vi.mocked(elementService.updateElementStyle).mockReset();
  });

  it('mỗi bóng gửi version riêng; gặp 409 thì dừng và báo số đã áp', async () => {
    vi.mocked(elementService.updateElementStyle)
      .mockResolvedValueOnce({ elementVersion: 3 } as never)
      .mockRejectedValueOnce({ response: { status: 409 } });
    const { result } = renderHook(() => useLetteringBalloons(page, [], 1, toast));
    await waitFor(() => expect(result.current.pageElements).toHaveLength(4));

    let outcome: Awaited<ReturnType<typeof result.current.applySfxStyleToPage>> | undefined;
    await act(async () => {
      outcome = await result.current.applySfxStyleToPage('src', 'font');
    });

    expect(outcome).toEqual({ applied: 1, total: 3, stopped: 'conflict' });
    const calls = vi.mocked(elementService.updateElementStyle).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls.map(([, id, req]) => [id, req.expectedElementVersion])).toEqual([
      ['a', 2],
      ['b', 7],
    ]);
    expect(calls[0][2].style).toMatchObject({ fontFamily: 'Dela Gothic One' });
  });

  it('chạy hết khi không có xung đột', async () => {
    vi.mocked(elementService.updateElementStyle).mockResolvedValue({ elementVersion: 9 } as never);
    const { result } = renderHook(() => useLetteringBalloons(page, [], 1, toast));
    await waitFor(() => expect(result.current.pageElements).toHaveLength(4));

    let outcome: Awaited<ReturnType<typeof result.current.applySfxStyleToPage>> | undefined;
    await act(async () => {
      outcome = await result.current.applySfxStyleToPage('src', 'style');
    });

    expect(outcome).toEqual({ applied: 3, total: 3, stopped: null });
  });
});
