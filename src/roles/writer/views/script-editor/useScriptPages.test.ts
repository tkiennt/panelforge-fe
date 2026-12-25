import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import axiosClient from '@/api/axiosClient';
import { useScriptPages, type ScriptContent } from './useScriptPages';

// Mocked at the HTTP client on purpose: a service that swallows its error must fail these tests.
vi.mock('@/api/axiosClient', () => ({ default: { get: vi.fn() } }));

const C1 = '11111111-1111-4111-8111-111111111111';
const C2 = '22222222-2222-4222-8222-222222222222';
const data: Record<string, unknown[]> = {
  '/pages': [{ id: 'p1', pageNumber: 1 }],
  '/panels': [{ id: 'k1', panelNumber: 1 }],
  '/script-lines': [{ id: 'l1', lineOrder: 1 }],
};
const endpointOf = (url: string) => Object.keys(data).find((end) => url.endsWith(end))!;

const open = async (chapterId: string) => {
  const hook = renderHook(() => useScriptPages());
  act(() => hook.result.current.openContent(chapterId));
  return hook;
};

describe('useScriptPages', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(axiosClient.get).mockImplementation(async (url) => ({ data: data[endpointOf(url)] }));
  });

  it.each(Object.keys(data))('GET %s lỗi thì chương chưa được coi là tải đủ', async (broken) => {
    vi.mocked(axiosClient.get).mockImplementation(async (url) => {
      if (endpointOf(url) === broken) throw new Error('500');
      return { data: data[endpointOf(url)] };
    });
    const { result } = await open(C1);

    await act(async () => {
      expect(await result.current.fetchContent(C1)).toBeNull();
    });
    expect(result.current.getContentState(C1)).toBe('failed');
  });

  it('đóng rồi mở lại cùng chương thì phải tải lại mới được coi là đủ', async () => {
    const { result } = await open(C1);
    await act(async () => {
      const loaded = await result.current.fetchContent(C1);
      result.current.applyContent(C1, loaded!);
    });
    expect(result.current.getContentState(C1)).toBe('ready');
    expect(result.current.chapterPanels).toHaveLength(1);

    act(() => result.current.openContent(null));
    act(() => result.current.openContent(C1));

    expect(result.current.getContentState(C1)).toBe('loading');
    expect(result.current.chapterScriptLines).toEqual([]);
  });

  it('chương cũ trả về muộn thì bị bỏ, không lẫn vào chương mới', async () => {
    const { result } = await open(C1);
    let old!: Promise<ScriptContent | null>;
    act(() => {
      old = result.current.fetchContent(C1);
      result.current.openContent(C2);
    });

    expect(await old).toBeNull();
    expect(result.current.getContentState(C2)).toBe('loading');
  });

  it('áp nội dung chương cũ sau khi đã mở chương mới thì không đổi gì', async () => {
    const { result } = await open(C1);
    let old: ScriptContent | null = null;
    await act(async () => {
      old = await result.current.fetchContent(C1);
    });
    await act(async () => {
      result.current.openContent(C2);
      result.current.applyContent(C2, { pages: [], panels: [], lines: [] });
      result.current.applyContent(C1, old!);
    });

    expect(result.current.getContentState(C2)).toBe('ready');
    expect(result.current.chapterScriptLines).toEqual([]);
  });
});
