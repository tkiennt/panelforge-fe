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
import { buildCells } from '@/roles/letterer/lib/translationCells';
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
      suggestTranslation: vi.fn(),
      requestTranslationBatch: vi.fn(),
    },
  };
});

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
  pageCanEdit = true,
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
      canEdit: pageCanEdit,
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
  assigneeUserId: 'u1',
  assigneeName: 'Linh',
  isLeadAssignee: false,
};

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

function setup(extra: Partial<Parameters<typeof useTranslationDesk>[0]> = {}) {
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
        ...extra,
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
    sessionStorage.clear();
  });

  it('sends the acceptance ticket only with the first save when a resize follows at once (LTD-19)', async () => {
    service.getTranslationWorkspace.mockResolvedValue(workspace([element({})]));
    service.suggestTranslation.mockResolvedValue({
      text: 'Hello',
      provider: 'Gemini',
      sourceText: 'src s1',
      elementId: 's1',
      acceptanceToken: 'ticket',
    });
    service.saveTranslationElement
      .mockResolvedValueOnce(element({ text: 'Hello', version: 4 }))
      .mockResolvedValueOnce(element({ text: 'Hello', version: 5 }));
    const { result } = setup();
    await waitFor(() => expect(result.current.cells).toHaveLength(1));
    await act(() => result.current.requestSuggestion(cellOf(result.current.cells, 's1')));

    act(() => {
      const cell = cellOf(result.current.cells, 's1');
      result.current.acceptSuggestion(cell);
      result.current.editCell(cell, 'fontSize', { fontSize: 18 });
    });

    await waitFor(() => expect(service.saveTranslationElement).toHaveBeenCalledTimes(2));
    const [first, second] = service.saveTranslationElement.mock.calls.map((call) => call[3]);
    expect(first).toMatchObject({ text: 'Hello', acceptanceToken: 'ticket' });
    expect(second.acceptanceToken).toBeUndefined();
    expect(second.style.fontSize).toBe(18);
  });

  it('names the conflicting cell and offers to jump to it (LTD-20)', async () => {
    service.getTranslationWorkspace.mockResolvedValue(workspace([element({})]));
    const onShowCell = vi.fn();
    const { result } = setup({ onShowCell });
    await waitFor(() => expect(result.current.cells).toHaveLength(1));
    service.saveTranslationElement.mockRejectedValueOnce(new EditionApiError('changed', 409));

    act(() => result.current.typeText(cellOf(result.current.cells, 's1'), 'mine'));
    await act(async () => {
      await result.current.flushCell('s1');
    });

    await waitFor(() => expect(mockToast.warning).toHaveBeenCalled());
    const [title, , options] = mockToast.warning.mock.calls.at(-1)!;
    expect(title).toMatch(/K1/);
    options.action.onClick();
    expect(onShowCell).toHaveBeenCalledWith('s1');
  });

  it('hides a suggestion once the cell already holds that text (LTD-21)', async () => {
    service.getTranslationWorkspace.mockResolvedValue(workspace([element({})]));
    service.suggestTranslation.mockResolvedValue({
      text: 'Hello',
      provider: 'Gemini',
      sourceText: 'src s1',
      elementId: 's1',
      acceptanceToken: 'ticket',
    });
    const { result } = setup();
    await waitFor(() => expect(result.current.cells).toHaveLength(1));
    await act(() => result.current.requestSuggestion(cellOf(result.current.cells, 's1')));
    expect(result.current.suggestions.s1).toBe('Hello');

    act(() => result.current.typeText(cellOf(result.current.cells, 's1'), ' Hello '));

    await waitFor(() => expect(result.current.suggestions.s1).toBeUndefined());
  });

  it('keeps an unused suggestion and its ticket across a reload (LTD-18)', async () => {
    service.getTranslationWorkspace.mockResolvedValue(workspace([element({})]));
    service.suggestTranslation.mockResolvedValue({
      text: 'Hello',
      provider: 'Gemini',
      sourceText: 'src s1',
      elementId: 's1',
      acceptanceToken: 'ticket',
    });
    const first = setup();
    await waitFor(() => expect(first.result.current.cells).toHaveLength(1));
    await act(() =>
      first.result.current.requestSuggestion(cellOf(first.result.current.cells, 's1')),
    );
    first.unmount();

    const { result } = setup();
    await waitFor(() => expect(result.current.suggestions.s1).toBe('Hello'));
    service.saveTranslationElement.mockResolvedValueOnce(element({ text: 'Hello', version: 4 }));
    act(() => result.current.acceptSuggestion(cellOf(result.current.cells, 's1')));
    await waitFor(() =>
      expect(service.saveTranslationElement).toHaveBeenCalledWith(
        'p1',
        'en',
        expect.any(String),
        expect.objectContaining({ text: 'Hello', acceptanceToken: 'ticket' }),
      ),
    );
    expect(sessionStorage.getItem('pf.translationSuggestions.ch-1/en/p1')).toBeNull();
  });

  it('shows a contextual suggestion without saving it and lets the Letterer edit before use', async () => {
    service.getTranslationWorkspace.mockResolvedValue(workspace([element({})]));
    service.suggestTranslation.mockResolvedValue({
      text: 'Hello',
      provider: 'Gemini',
      sourceText: 'src s1',
      elementId: 's1',
      acceptanceToken: 'ticket',
    });
    const { result } = setup();
    await waitFor(() => expect(result.current.cells).toHaveLength(1));
    const cell = cellOf(result.current.cells, 's1');

    await act(() => result.current.requestSuggestion(cell));

    expect(service.suggestTranslation).toHaveBeenCalledWith('ch-1', 'en', 'p1', 's1');
    expect(result.current.suggestions[cell.key]).toBe('Hello');
    expect(service.saveTranslationElement).not.toHaveBeenCalled();
    act(() => result.current.acceptSuggestion(cell, true));
    expect(result.current.drafts[cell.key]).toBe('Hello');
    expect(service.saveTranslationElement).not.toHaveBeenCalled();
    service.saveTranslationElement.mockResolvedValueOnce(element({ text: 'Hello!', version: 4 }));
    act(() => result.current.typeText(cell, 'Hello!'));
    await act(async () => {
      await result.current.flushCell(cell.key);
    });
    expect(service.saveTranslationElement).toHaveBeenCalledWith(
      'p1',
      'en',
      cell.element.elementId,
      expect.objectContaining({ text: 'Hello!', acceptanceToken: 'ticket' }),
    );
  });

  it('requests a page batch without writing suggestions and can keep editing when quota runs out', async () => {
    service.getTranslationWorkspace.mockResolvedValue(workspace([element({})], ['s2']));
    service.requestTranslationBatch
      .mockResolvedValueOnce({
        provider: 'Gemini',
        isFallbackUsed: false,
        elements: [
          { elementId: 's1', text: 'Hello', sourceText: 'src s1', acceptanceToken: 'first' },
          { elementId: 's2', text: 'Goodbye', sourceText: 'src s2', acceptanceToken: 'second' },
        ],
      })
      .mockRejectedValueOnce(new EditionApiError('Quota exhausted', 429));
    const { result } = setup();
    await waitFor(() => expect(result.current.cells).toHaveLength(2));
    await act(() => result.current.requestBatchSuggestions(result.current.cells));
    expect(service.requestTranslationBatch).toHaveBeenCalledWith('ch-1', 'en', 'p1', ['s1', 's2']);
    expect(Object.values(result.current.suggestions)).toEqual(['Hello', 'Goodbye']);
    expect(service.saveTranslationElement).not.toHaveBeenCalled();

    await act(() => result.current.requestBatchSuggestions(result.current.cells));
    expect(mockToast.danger).toHaveBeenCalledWith(expect.any(String), 'Quota exhausted');
    service.saveTranslationElement.mockResolvedValueOnce(element({ text: 'Manual', version: 4 }));
    const cell = cellOf(result.current.cells, 's1');
    act(() => result.current.typeText(cell, 'Manual'));
    await act(async () => {
      await result.current.flushCell(cell.key);
    });
    expect(service.saveTranslationElement).toHaveBeenCalledWith(
      'p1',
      'en',
      cell.element.elementId,
      expect.objectContaining({ text: 'Manual', acceptanceToken: undefined }),
    );
  });

  it('applies AI suggestions directly into balloons when applyDirectly is enabled', async () => {
    service.getTranslationWorkspace.mockResolvedValue(workspace([element({})], ['s2']));
    service.requestTranslationBatch.mockResolvedValueOnce({
      provider: 'Gemini',
      isFallbackUsed: false,
      elements: [
        { elementId: 's1', text: 'Hello', sourceText: 'src s1', acceptanceToken: 'first' },
        { elementId: 's2', text: 'Goodbye', sourceText: 'src s2', acceptanceToken: 'second' },
      ],
    });
    service.saveTranslationElement
      .mockResolvedValueOnce(element({ text: 'Hello', version: 4 }))
      .mockResolvedValueOnce(
        element({ elementId: 'tr-2', sourceElementId: 's2', text: 'Goodbye', version: 4 }),
      );
    const { result } = setup();
    await waitFor(() => expect(result.current.cells).toHaveLength(2));

    await act(() =>
      result.current.requestBatchSuggestions(result.current.cells, { applyDirectly: true }),
    );

    expect(result.current.suggestions).toEqual({});
    await waitFor(() => expect(service.saveTranslationElement).toHaveBeenCalledTimes(2));
    expect(cellOf(result.current.cells, 's1').element.text).toBe('Hello');
    expect(cellOf(result.current.cells, 's2').element.text).toBe('Goodbye');
    expect(service.saveTranslationElement).toHaveBeenCalledWith(
      'p1',
      'en',
      expect.any(String),
      expect.objectContaining({ text: 'Hello', acceptanceToken: 'first' }),
    );
  });

  it('saves the explicit disposition and reason through the current versioned edit route', async () => {
    service.getTranslationWorkspace.mockResolvedValue(workspace([element({})]));
    service.saveTranslationElement.mockResolvedValueOnce(
      element({ text: null, disposition: 'NotApplicable', version: 4 }),
    );
    const { result } = setup();
    await waitFor(() => expect(result.current.cells).toHaveLength(1));
    const cell = cellOf(result.current.cells, 's1');
    act(() => result.current.setDisposition(cell, 'NotApplicable', 'Lettered in artwork'));
    await waitFor(() =>
      expect(service.saveTranslationElement).toHaveBeenCalledWith(
        'p1',
        'en',
        cell.element.elementId,
        expect.objectContaining({
          disposition: 'NotApplicable',
          dispositionReason: 'Lettered in artwork',
        }),
      ),
    );
  });

  it('saves an AI SFX option with its acceptance ticket', async () => {
    service.getTranslationWorkspace.mockResolvedValue(workspace([element({})]));
    service.saveTranslationElement.mockResolvedValueOnce(element({ text: 'THUD', version: 4 }));
    const { result } = setup();
    await waitFor(() => expect(result.current.cells).toHaveLength(1));
    const cell = cellOf(result.current.cells, 's1');
    act(() => result.current.acceptSfxOption(cell, 'THUD', 'sfx-ticket'));
    await waitFor(() =>
      expect(service.saveTranslationElement).toHaveBeenCalledWith(
        'p1',
        'en',
        cell.element.elementId,
        expect.objectContaining({ text: 'THUD', acceptanceToken: 'sfx-ticket' }),
      ),
    );
  });

  it('copies the source SFX shape and rotation into the translation style in one save', async () => {
    service.getTranslationWorkspace.mockResolvedValue(
      workspace([element({ style: { fontFamily: 'Anime Ace', fontSize: 30, color: '#111111' } })]),
    );
    service.saveTranslationElement.mockResolvedValueOnce(element({ version: 4 }));
    const { result } = setup();
    await waitFor(() => expect(result.current.cells).toHaveLength(1));
    const cell = cellOf(result.current.cells, 's1');
    act(() =>
      result.current.editCell(cell, 'shape', {
        shape: { warp: 'wave', warpAmount: 0.3, skew: -8, taper: null },
        rotation: 15,
      }),
    );
    await waitFor(() =>
      expect(service.saveTranslationElement).toHaveBeenCalledWith(
        'p1',
        'en',
        cell.element.elementId,
        expect.objectContaining({
          rotation: 15,
          style: expect.objectContaining({
            fontFamily: 'Anime Ace',
            color: '#111111',
            warp: 'wave',
            warpAmount: 0.3,
            skew: -8,
          }),
        }),
      ),
    );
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

  it('is read-only and never saves on a page the user does not own', async () => {
    service.getTranslationWorkspace.mockResolvedValueOnce(workspace([element({})], [], false));
    const { result } = setup();
    await waitFor(() => expect(result.current.cells).toHaveLength(1));
    expect(result.current.readOnly).toBe(true);

    act(() => result.current.typeText(cellOf(result.current.cells, 's1'), 'nope'));
    await act(async () => {
      await result.current.flushCell('s1');
    });
    expect(service.saveTranslationElement).not.toHaveBeenCalled();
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

  it('refreshes the artwork on focus without changing the saved translation box', async () => {
    const saved = element({ x: 417, y: 185, width: 245, height: 110, rotation: 3 });
    service.getTranslationWorkspace.mockResolvedValue(workspace([saved]));
    const { result } = setup();
    await waitFor(() => expect(service.getPageArtUrl).toHaveBeenCalledTimes(1));

    act(() => window.dispatchEvent(new Event('focus')));
    await waitFor(() => expect(service.getPageArtUrl).toHaveBeenCalledTimes(2));

    expect(cellOf(result.current.cells, 's1').element).toMatchObject({
      x: 417,
      y: 185,
      width: 245,
      height: 110,
      rotation: 3,
    });
    expect(service.saveTranslationElement).not.toHaveBeenCalled();
  });

  it('stores pending suggestions for an unopened page without saving and saves with acceptanceToken after switching pages', async () => {
    const page1 = {
      pageId: 'p1',
      canEdit: true,
      pageNumber: 1,
      widthPx: 1200,
      heightPx: 1800,
      sourceElements: [source('s1', 1)],
      elements: [],
      warnings: [],
      untranslatedSourceElementIds: ['s1'],
    };
    const page2 = {
      pageId: 'p2',
      canEdit: true,
      pageNumber: 2,
      widthPx: 1200,
      heightPx: 1800,
      sourceElements: [source('s2', 1)],
      elements: [],
      warnings: [],
      untranslatedSourceElementIds: ['s2'],
    };
    service.getTranslationWorkspace.mockResolvedValue({
      ...workspace([]),
      pages: [page1, page2],
    });
    service.getEditionPages.mockResolvedValue([
      pageStatus,
      { ...pageStatus, pageId: 'p2', pageNumber: 2, translatedBalloons: 0, totalBalloons: 1 },
    ]);
    service.requestTranslationBatch.mockResolvedValueOnce({
      provider: 'Gemini',
      isFallbackUsed: false,
      elements: [
        { elementId: 's2', text: 'Page 2 line', sourceText: 'src s2', acceptanceToken: 'tok-p2' },
      ],
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result, rerender } = renderHook(
      ({ pageNumber }: { pageNumber: number }) =>
        useTranslationDesk({
          chapterId: 'ch-1',
          lang: 'en',
          pageNumber,
          enabled: true,
          canWrite: true,
        }),
      { initialProps: { pageNumber: 1 }, wrapper },
    );

    await waitFor(() => expect(result.current.pages).toHaveLength(2));

    await act(() =>
      result.current.requestBatchSuggestions(buildCells(page2), {
        page: page2,
        applyDirectly: false,
        throwOnError: true,
      }),
    );

    expect(service.saveTranslationElement).not.toHaveBeenCalled();

    rerender({ pageNumber: 2 });
    await waitFor(() => expect(result.current.page?.pageId).toBe('p2'));
    await waitFor(() => expect(result.current.suggestions.s2).toBe('Page 2 line'));
    expect(service.saveTranslationElement).not.toHaveBeenCalled();

    service.saveTranslationElement.mockResolvedValueOnce(
      element({ elementId: 'tr-2', sourceElementId: 's2', text: 'Page 2 line', version: 1 }),
    );
    act(() => result.current.acceptSuggestion(cellOf(result.current.cells, 's2')));

    await waitFor(() =>
      expect(service.saveTranslationElement).toHaveBeenCalledWith(
        'p2',
        'en',
        's2',
        expect.objectContaining({ text: 'Page 2 line', acceptanceToken: 'tok-p2' }),
      ),
    );
  });
});
