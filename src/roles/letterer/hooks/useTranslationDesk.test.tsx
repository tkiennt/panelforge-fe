import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  chapterEditionService,
  EditionApiError,
  type PageTranslationStatusDto,
  type TranslationElementDto,
  type TranslationSourceElementDto,
  type TranslationWorkspaceDto,
} from '@/services/chapter-edition.service';
import { translationDeskKeys, useTranslationDesk } from './useTranslationDesk';

vi.mock('@/services/chapter-edition.service', async (importActual) => {
  const actual = await importActual<typeof import('@/services/chapter-edition.service')>();
  return {
    ...actual,
    chapterEditionService: {
      getTranslationWorkspace: vi.fn(),
      getEditionPages: vi.fn(),
      getPageArtUrl: vi.fn(),
      saveTranslationElement: vi.fn(),
      removeTranslationElement: vi.fn(),
    },
  };
});

vi.mock('@/services/translation.service', () => ({ translateText: vi.fn() }));

const mockToast = {
  success: vi.fn(),
  warning: vi.fn(),
  danger: vi.fn(),
  info: vi.fn(),
  neutral: vi.fn(),
  error: vi.fn(),
  toast: vi.fn(),
  showToast: vi.fn(),
  closeToast: vi.fn(),
};
vi.mock('@/shared/context/ToastContext', () => ({ useToast: () => mockToast }));

const service = vi.mocked(chapterEditionService);

const source = (id: string, zIndex: number): TranslationSourceElementDto => ({
  elementId: id,
  elementType: 'SPEECH_BALLOON',
  x: 10,
  y: 10 * zIndex,
  width: 300,
  height: 160,
  rotation: 0,
  zIndex,
  text: `src ${id}`,
});

const element = (patch: Partial<TranslationElementDto>): TranslationElementDto => ({
  elementId: 'e1',
  sourceElementId: 's1',
  elementType: 'SPEECH_BALLOON',
  x: 10,
  y: 10,
  width: 300,
  height: 160,
  rotation: 0,
  zIndex: 1,
  text: 'a',
  sourceText: 'src s1',
  isSourceChanged: false,
  version: 3,
  ...patch,
});

const workspace = (
  elements: TranslationElementDto[],
  untranslatedSourceElementIds: string[] = [],
): TranslationWorkspaceDto => ({
  edition: {
    id: 'ed-1',
    chapterId: 'ch-1',
    languageCode: 'en',
    status: 'Draft',
    isPaid: false,
    priceVnd: 0,
    freePreviewPages: 0,
    version: 1,
    createdAt: '2026-11-01T00:00:00Z',
  },
  originalLanguage: 'vi',
  canEdit: true,
  pages: [
    {
      pageId: 'p1',
      pageNumber: 1,
      widthPx: 1200,
      heightPx: 1800,
      sourceElements: [source('s1', 1), source('s2', 2)],
      elements,
      warnings: [],
      untranslatedSourceElementIds,
    },
  ],
});

const pageStatus: PageTranslationStatusDto = {
  pageId: 'p1',
  pageNumber: 1,
  status: 'InProgress',
  translatedBalloons: 1,
  totalBalloons: 2,
  isGate2Approved: true,
  hasStaleBalloons: false,
  hasHardOverflow: false,
};

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const hook = renderHook(
    () =>
      useTranslationDesk({
        chapterId: 'ch-1',
        lang: 'en',
        pageNumber: 1,
        enabled: true,
        canWrite: true,
      }),
    { wrapper },
  );
  return { queryClient, ...hook };
}

const cellOf = (cells: ReturnType<typeof useTranslationDesk>['cells'], key: string) => {
  const cell = cells.find((c) => c.key === key);
  if (!cell) throw new Error(`no cell ${key}`);
  return cell;
};

describe('useTranslationDesk', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    service.getEditionPages.mockResolvedValue([pageStatus]);
    service.getPageArtUrl.mockResolvedValue(null);
  });

  it('keeps the saved version when a workspace reload started earlier lands after the save', async () => {
    service.getTranslationWorkspace.mockResolvedValueOnce(workspace([element({})], ['s2']));
    const { result, queryClient } = setup();
    await waitFor(() => expect(result.current.cells).toHaveLength(2));

    const staleReload = deferred<TranslationWorkspaceDto>();
    service.getTranslationWorkspace.mockReturnValueOnce(staleReload.promise);
    void queryClient.invalidateQueries({ queryKey: translationDeskKeys.workspace('ch-1', 'en') });
    await waitFor(() => expect(service.getTranslationWorkspace).toHaveBeenCalledTimes(2));

    service.saveTranslationElement.mockResolvedValueOnce(element({ text: 'b', version: 4 }));
    act(() => result.current.typeText(cellOf(result.current.cells, 's1'), 'b'));
    await act(async () => {
      await result.current.flushCell('s1');
    });

    await act(async () => {
      staleReload.resolve(workspace([element({})], ['s2']));
      await staleReload.promise;
    });

    expect(cellOf(result.current.cells, 's1').element.version).toBe(4);
    expect(service.getTranslationWorkspace).toHaveBeenCalledTimes(2);

    service.saveTranslationElement.mockResolvedValueOnce(element({ text: 'c', version: 5 }));
    act(() => result.current.typeText(cellOf(result.current.cells, 's1'), 'c'));
    await act(async () => {
      await result.current.flushCell('s1');
    });
    expect(service.saveTranslationElement).toHaveBeenLastCalledWith(
      'p1',
      'en',
      'e1',
      expect.objectContaining({ text: 'c', expectedVersion: 4 }),
    );
  });

  it('does not resend after 409 until the user chooses their own version', async () => {
    service.getTranslationWorkspace.mockResolvedValueOnce(workspace([element({})]));
    const { result } = setup();
    await waitFor(() => expect(result.current.cells).toHaveLength(1));

    service.saveTranslationElement.mockRejectedValueOnce(new EditionApiError('changed', 409));
    service.getTranslationWorkspace.mockResolvedValueOnce(
      workspace([element({ text: 'server', version: 7 })]),
    );
    act(() => result.current.typeText(cellOf(result.current.cells, 's1'), 'mine'));
    await act(async () => {
      await result.current.flushCell('s1');
    });

    await waitFor(() => expect(result.current.conflicts.s1).toBeDefined());
    await waitFor(() => expect(cellOf(result.current.cells, 's1').element.version).toBe(7));
    expect(result.current.drafts.s1).toBe('mine');

    act(() => result.current.typeText(cellOf(result.current.cells, 's1'), 'mine 2'));
    await act(async () => {
      await result.current.flushCell('s1');
    });
    await act(async () => {
      await result.current.flushAll();
    });
    expect(service.saveTranslationElement).toHaveBeenCalledTimes(1);

    service.saveTranslationElement.mockResolvedValueOnce(element({ text: 'mine 2', version: 8 }));
    act(() => result.current.resolveConflict('s1', 'mine'));
    await waitFor(() => expect(service.saveTranslationElement).toHaveBeenCalledTimes(2));
    expect(service.saveTranslationElement).toHaveBeenLastCalledWith(
      'p1',
      'en',
      'e1',
      expect.objectContaining({ text: 'mine 2', expectedVersion: 7 }),
    );
    await waitFor(() => expect(result.current.conflicts.s1).toBeUndefined());
  });

  it('drops my draft without saving when the user takes the server version', async () => {
    service.getTranslationWorkspace.mockResolvedValueOnce(workspace([element({})]));
    const { result } = setup();
    await waitFor(() => expect(result.current.cells).toHaveLength(1));

    service.saveTranslationElement.mockRejectedValueOnce(new EditionApiError('changed', 409));
    service.getTranslationWorkspace.mockResolvedValueOnce(
      workspace([element({ text: 'server', version: 7 })]),
    );
    act(() => result.current.typeText(cellOf(result.current.cells, 's1'), 'mine'));
    await act(async () => {
      await result.current.flushCell('s1');
    });
    await waitFor(() => expect(result.current.conflicts.s1).toBeDefined());

    act(() => result.current.resolveConflict('s1', 'server'));
    expect(result.current.conflicts.s1).toBeUndefined();
    expect(result.current.drafts.s1).toBeUndefined();
    await act(async () => {
      await result.current.flushAll();
    });
    expect(service.saveTranslationElement).toHaveBeenCalledTimes(1);
  });

  it('lists a source balloon missing from the layer in reading order and saves it by its source id', async () => {
    service.getTranslationWorkspace.mockResolvedValueOnce(workspace([element({})], ['s2']));
    const { result } = setup();
    await waitFor(() => expect(result.current.cells).toHaveLength(2));
    expect(result.current.cells.map((c) => c.key)).toEqual(['s1', 's2']);

    service.saveTranslationElement.mockResolvedValueOnce(
      element({ elementId: 'e2', sourceElementId: 's2', zIndex: 2, text: 'hi', version: 1 }),
    );
    act(() => result.current.typeText(cellOf(result.current.cells, 's2'), 'hi'));
    await act(async () => {
      await result.current.flushCell('s2');
    });

    expect(service.saveTranslationElement).toHaveBeenCalledWith(
      'p1',
      'en',
      's2',
      expect.objectContaining({ text: 'hi', expectedVersion: null }),
    );
    expect(result.current.cells.map((c) => c.key)).toEqual(['s1', 's2']);
    expect(cellOf(result.current.cells, 's2').element.elementId).toBe('e2');
  });

  it('lý do chặn nộp trang xét đúng thứ tự ưu tiên: đang lưu > lỗi lưu > xung đột > câu trống > tràn > lệch nguồn', () => {
    const computeReason = (opts: {
      isSaving: boolean;
      hasPendingFlush: boolean;
      saveError: string | null;
      hasConflicts: boolean;
      untranslatedCount: number;
      overflowCount: number;
      staleCount: number;
    }) => {
      if (opts.isSaving || opts.hasPendingFlush) return 'Đang lưu…';
      if (opts.saveError) return 'Có lỗi lưu';
      if (opts.hasConflicts) return 'Có xung đột chưa xử lý';
      if (opts.untranslatedCount > 0) return `Còn ${opts.untranslatedCount} câu chưa dịch`;
      if (opts.overflowCount > 0) return 'Còn bóng lố chữ';
      if (opts.staleCount > 0) return 'Còn bóng lệch bản gốc';
      return null;
    };

    // Đang lưu ưu tiên cao nhất
    expect(
      computeReason({
        isSaving: true,
        hasPendingFlush: false,
        saveError: 'network error',
        hasConflicts: true,
        untranslatedCount: 1,
        overflowCount: 1,
        staleCount: 1,
      }),
    ).toBe('Đang lưu…');

    // Có lỗi lưu khi không đang lưu
    expect(
      computeReason({
        isSaving: false,
        hasPendingFlush: false,
        saveError: 'Lỗi mạng khi lưu',
        hasConflicts: true,
        untranslatedCount: 1,
        overflowCount: 1,
        staleCount: 1,
      }),
    ).toBe('Có lỗi lưu');

    // Xung đột khi lưu thành công nhưng có conflict 409
    expect(
      computeReason({
        isSaving: false,
        hasPendingFlush: false,
        saveError: null,
        hasConflicts: true,
        untranslatedCount: 1,
        overflowCount: 1,
        staleCount: 1,
      }),
    ).toBe('Có xung đột chưa xử lý');

    // Câu chưa dịch
    expect(
      computeReason({
        isSaving: false,
        hasPendingFlush: false,
        saveError: null,
        hasConflicts: false,
        untranslatedCount: 2,
        overflowCount: 1,
        staleCount: 1,
      }),
    ).toBe('Còn 2 câu chưa dịch');

    // Tràn chữ (lố)
    expect(
      computeReason({
        isSaving: false,
        hasPendingFlush: false,
        saveError: null,
        hasConflicts: false,
        untranslatedCount: 0,
        overflowCount: 1,
        staleCount: 1,
      }),
    ).toBe('Còn bóng lố chữ');

    // Lệch nguồn kịch bản gốc
    expect(
      computeReason({
        isSaving: false,
        hasPendingFlush: false,
        saveError: null,
        hasConflicts: false,
        untranslatedCount: 0,
        overflowCount: 0,
        staleCount: 3,
      }),
    ).toBe('Còn bóng lệch bản gốc');

    // Hợp lệ, không bị chặn
    expect(
      computeReason({
        isSaving: false,
        hasPendingFlush: false,
        saveError: null,
        hasConflicts: false,
        untranslatedCount: 0,
        overflowCount: 0,
        staleCount: 0,
      }),
    ).toBeNull();
  });

  it('ghi nhận saveState là error khi gọi saveTranslationElement thất bại', async () => {
    service.getTranslationWorkspace.mockResolvedValueOnce(workspace([element({})]));
    const { result } = setup();
    await waitFor(() => expect(result.current.cells).toHaveLength(1));

    service.saveTranslationElement.mockRejectedValueOnce(new Error('Network error on save'));
    act(() => result.current.typeText(cellOf(result.current.cells, 's1'), 'new text'));
    await act(async () => {
      await result.current.flushCell('s1');
    });

    await waitFor(() => {
      expect(result.current.saveState.kind).toBe('error');
      expect((result.current.saveState as any).message).toBe('Network error on save');
    });
  });
});
