import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BibleModelSheetStudio } from './BibleModelSheetStudio';
import { bibleService } from '@/services/bible.service';
import { aiImageDraftsService, type AiImageDraftDto } from '@/services/aiImageDrafts.service';

const toast = { success: vi.fn(), error: vi.fn() };
vi.mock('@/shared/context/ToastContext', () => ({ useToast: () => toast }));
vi.mock('@/shared/components/AuthenticatedImage', () => ({
  AuthenticatedImage: ({ alt }: { alt: string }) => <img alt={alt} />,
}));
vi.mock('@/services/bible.service', () => ({
  bibleService: { getSeriesBible: vi.fn(), confirmRevision: vi.fn() },
}));
vi.mock('@/services/aiImageDrafts.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/aiImageDrafts.service')>();
  return {
    ...actual,
    aiImageDraftsService: {
      getDraftImagePath: (s: string, d: string) => `/api/series/${s}/ai-image-drafts/${d}/image`,
      listBibleDrafts: vi.fn(),
      createBibleDraft: vi.fn(),
      useBibleDraft: vi.fn(),
      discardDraft: vi.fn(),
    },
  };
});

const entry = (over: Record<string, unknown>) => ({
  seriesBibleId: 'b-1',
  code: '',
  detailsJson: '{}',
  createdAt: '2026-12-01T00:00:00Z',
  ...over,
});

const readySheet = {
  id: 'sheet-1',
  bibleEntryId: 'e-mai',
  chapterId: null,
  pageId: null,
  panelId: null,
  status: 'Ready',
  createdAt: '2026-12-06T08:00:00Z',
} as AiImageDraftDto;

const renderStudio = (onSelectEntry = vi.fn()) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <BibleModelSheetStudio seriesId='ser-1' entryId={null} onSelectEntry={onSelectEntry} />
    </QueryClientProvider>,
  );
};

describe('BibleModelSheetStudio (AIIMG-02)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      id: 'b-1',
      seriesId: 'ser-1',
      workspaceId: 'ws-1',
      name: 'Bible',
      version: 1,
      entries: [
        entry({
          id: 'e-mai',
          category: 'Character',
          name: 'Mai',
          description: 'Tóc cam, áo mưa vàng',
        }),
        entry({ id: 'e-fact', category: 'PlotFact', name: 'Mốc', description: 'Không vẽ' }),
        entry({ id: 'e-stub', category: 'Prop', name: 'Chìa', description: '', isStub: true }),
      ],
    } as never);
    vi.mocked(aiImageDraftsService.listBibleDrafts).mockResolvedValue([readySheet]);
    vi.mocked(aiImageDraftsService.useBibleDraft).mockResolvedValue();
    vi.mocked(aiImageDraftsService.createBibleDraft).mockResolvedValue({
      ...readySheet,
      id: 'sheet-2',
      status: 'Queued',
    });
  });

  it('lists only defined visual entries and shows the Writer description', async () => {
    renderStudio();
    const select = await screen.findByTestId('bible-sheet-entry-select');
    const options = Array.from((select as HTMLSelectElement).options).map((o) => o.value);
    expect(options).toEqual(['e-mai']);
    expect(screen.getByText('Tóc cam, áo mưa vàng')).toBeInTheDocument();
  });

  it('generates with the extra request and submits a ready sheet as concept', async () => {
    renderStudio();
    fireEvent.change(await screen.findByTestId('bible-sheet-instruction'), {
      target: { value: 'thêm ô dù' },
    });
    fireEvent.click(screen.getByTestId('bible-sheet-generate'));
    await waitFor(() =>
      expect(aiImageDraftsService.createBibleDraft).toHaveBeenCalledWith(
        'ser-1',
        'e-mai',
        'thêm ô dù',
      ),
    );

    fireEvent.click(await screen.findByTestId('bible-sheet-use'));
    await waitFor(() =>
      expect(aiImageDraftsService.useBibleDraft).toHaveBeenCalledWith('ser-1', 'sheet-1'),
    );
    expect(toast.success).toHaveBeenCalled();
  });

  it('blocks submitting when the current revision is canon-locked', async () => {
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      id: 'b-1',
      seriesId: 'ser-1',
      workspaceId: 'ws-1',
      name: 'Bible',
      version: 1,
      entries: [
        entry({
          id: 'e-mai',
          category: 'Character',
          name: 'Mai',
          description: 'Tóc cam',
          effectiveRevision: { isLocked: true },
        }),
      ],
    } as never);
    renderStudio();
    expect(await screen.findByTestId('bible-sheet-locked')).toBeInTheDocument();
    expect(await screen.findByTestId('bible-sheet-use')).toBeDisabled();
  });

  it('Editor self-locks canon from the AI model sheet it submitted (Plan 19 §6)', async () => {
    vi.mocked(bibleService.getSeriesBible).mockResolvedValue({
      id: 'b-1',
      seriesId: 'ser-1',
      workspaceId: 'ws-1',
      name: 'Bible',
      version: 1,
      entries: [
        entry({
          id: 'e-mai',
          category: 'Character',
          name: 'Mai',
          description: 'Tóc cam',
          effectiveRevision: {
            id: 'rev-1',
            reviewStatus: 'ConceptSubmitted',
            isLocked: false,
            currentConceptEventId: 'evt-1',
          },
        }),
      ],
    } as never);
    vi.mocked(aiImageDraftsService.listBibleDrafts).mockResolvedValue([
      { ...readySheet, status: 'Used', usedBibleRevisionId: 'rev-1' },
    ]);
    vi.mocked(bibleService.confirmRevision).mockResolvedValue({} as never);
    renderStudio();
    fireEvent.click(await screen.findByTestId('bible-sheet-lock'));
    await waitFor(() =>
      expect(bibleService.confirmRevision).toHaveBeenCalledWith('ser-1', 'e-mai', 'rev-1', {
        conceptEventId: 'evt-1',
      }),
    );
  });
});
