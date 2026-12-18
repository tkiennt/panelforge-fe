import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BibleModelSheetStudio, type BibleModelSheetStudioProps } from './BibleModelSheetStudio';
import { aiImageDraftsService, type AiImageDraftDto } from '@/services/aiImageDrafts.service';

const toast = { success: vi.fn(), error: vi.fn() };
vi.mock('@/shared/context/ToastContext', () => ({ useToast: () => toast }));
vi.mock('@/shared/components/AuthenticatedImage', () => ({
  AuthenticatedImage: ({ alt }: { alt: string }) => <img alt={alt} />,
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

const readySheet = {
  id: 'sheet-1',
  bibleEntryId: 'e-mai',
  bibleRevisionIdsJson: '["rev-1"]',
  chapterId: null,
  pageId: null,
  panelId: null,
  status: 'Ready',
  createdAt: '2026-12-06T08:00:00Z',
} as AiImageDraftDto;

const renderStudio = (overrides: Partial<BibleModelSheetStudioProps> = {}) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <BibleModelSheetStudio
        seriesId='ser-1'
        entryId='e-mai'
        entryName='Mai'
        entryCategoryLabel='Nhân vật'
        entryDescription='Tóc cam, áo mưa vàng'
        variantLabel='Mặc định'
        targetRevisionId='rev-1'
        expectedVersionNumber={3}
        {...overrides}
      />
    </QueryClientProvider>,
  );
};

describe('BibleModelSheetStudio (TASK-456.17)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(aiImageDraftsService.listBibleDrafts).mockResolvedValue([readySheet]);
    vi.mocked(aiImageDraftsService.useBibleDraft).mockResolvedValue({
      id: 'rev-1',
      bibleEntryId: 'e-mai',
      versionNumber: 4,
      reviewStatus: 'ConceptSubmitted',
    } as never);
    vi.mocked(aiImageDraftsService.createBibleDraft).mockResolvedValue({
      ...readySheet,
      id: 'sheet-2',
      status: 'Queued',
    });
  });

  it('shows fixed entry info without entry selector or Canon lock button', async () => {
    renderStudio();
    expect(await screen.findByTestId('bible-sheet-entry-name')).toHaveTextContent('Mai');
    expect(screen.getByTestId('bible-sheet-variant')).toHaveTextContent('Mặc định');
    expect(screen.getByText('Tóc cam, áo mưa vàng')).toBeInTheDocument();
    expect(screen.queryByTestId('bible-sheet-entry-select')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bible-sheet-lock')).not.toBeInTheDocument();
  });

  it('hides drafts belonging to other variants and refuses using them on current variant', async () => {
    vi.mocked(aiImageDraftsService.listBibleDrafts).mockResolvedValue([
      { ...readySheet, id: 'sheet-other', bibleRevisionIdsJson: '["rev-other"]' },
      { ...readySheet, id: 'sheet-empty', bibleRevisionIdsJson: '[]' },
      { ...readySheet, id: 'sheet-bad-json', bibleRevisionIdsJson: '{broken' },
      { ...readySheet, id: 'sheet-current', bibleRevisionIdsJson: '["rev-1"]' },
    ]);

    renderStudio();

    expect(await screen.findByTestId('bible-sheet-draft-sheet-current')).toBeInTheDocument();
    expect(screen.queryByTestId('bible-sheet-draft-sheet-other')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bible-sheet-draft-sheet-empty')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bible-sheet-draft-sheet-bad-json')).not.toBeInTheDocument();
  });

  it('generates and uses draft with targetRevisionId and expectedVersionNumber, notifies pending Editor Canon lock and calls onUsed', async () => {
    const onUsed = vi.fn();
    renderStudio({ onUsed });

    fireEvent.change(await screen.findByTestId('bible-sheet-instruction'), {
      target: { value: 'thêm ô dù' },
    });
    fireEvent.click(screen.getByTestId('bible-sheet-generate'));
    await waitFor(() =>
      expect(aiImageDraftsService.createBibleDraft).toHaveBeenCalledWith('ser-1', 'e-mai', {
        instruction: 'thêm ô dù',
        targetRevisionId: 'rev-1',
      }),
    );

    fireEvent.click(await screen.findByTestId('bible-sheet-use'));
    await waitFor(() =>
      expect(aiImageDraftsService.useBibleDraft).toHaveBeenCalledWith('ser-1', 'sheet-1', {
        targetRevisionId: 'rev-1',
        expectedVersionNumber: 3,
      }),
    );
    expect(onUsed).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'rev-1', versionNumber: 4, reviewStatus: 'ConceptSubmitted' }),
    );
    expect(await screen.findByTestId('bible-sheet-pending-canon')).toBeInTheDocument();
    expect(screen.queryByTestId('bible-sheet-lock')).not.toBeInTheDocument();
    expect(toast.success).toHaveBeenCalled();
  });

  it('blocks generate and use when canon-locked or assigned to another artist', async () => {
    renderStudio({ isLocked: true, blockedReason: 'Mục này đã giao cho Hoạ sĩ khác.' });
    expect(await screen.findByTestId('bible-sheet-locked')).toBeInTheDocument();
    expect(screen.getByTestId('bible-sheet-blocked')).toHaveTextContent(
      'Mục này đã giao cho Hoạ sĩ khác.',
    );
    expect(screen.getByTestId('bible-sheet-generate')).toBeDisabled();
    expect(await screen.findByTestId('bible-sheet-use')).toBeDisabled();
  });

  it('displays exact Backend rejection message when generate or use fails', async () => {
    vi.mocked(aiImageDraftsService.createBibleDraft).mockRejectedValueOnce(
      new Error('Mục chưa có định nghĩa tạo hình.'),
    );
    renderStudio();

    fireEvent.click(await screen.findByTestId('bible-sheet-generate'));
    expect(await screen.findByTestId('bible-sheet-error')).toHaveTextContent(
      'Mục chưa có định nghĩa tạo hình.',
    );
  });

  it('matches empty-array drafts when targetRevisionId is null and omits targetRevisionId/expectedVersionNumber on use', async () => {
    vi.mocked(aiImageDraftsService.listBibleDrafts).mockResolvedValue([
      { ...readySheet, id: 'sheet-empty', bibleRevisionIdsJson: '[]' },
      { ...readySheet, id: 'sheet-has-rev', bibleRevisionIdsJson: '["rev-1"]' },
      { ...readySheet, id: 'sheet-bad-json', bibleRevisionIdsJson: '{broken' },
    ]);

    renderStudio({ targetRevisionId: null, expectedVersionNumber: 1, variantLabel: undefined });

    expect(await screen.findByTestId('bible-sheet-draft-sheet-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('bible-sheet-draft-sheet-has-rev')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bible-sheet-draft-sheet-bad-json')).not.toBeInTheDocument();

    fireEvent.click(await screen.findByTestId('bible-sheet-generate'));
    await waitFor(() =>
      expect(aiImageDraftsService.createBibleDraft).toHaveBeenCalledWith('ser-1', 'e-mai', {
        instruction: '',
      }),
    );

    fireEvent.click(await screen.findByTestId('bible-sheet-use'));
    await waitFor(() =>
      expect(aiImageDraftsService.useBibleDraft).toHaveBeenCalledWith('ser-1', 'sheet-empty', {}),
    );
  });

  it('hides pending-canon alert on ReworkRequired even with a Used draft and allows generating/using another draft', async () => {
    const usedDraft: AiImageDraftDto = {
      ...readySheet,
      id: 'sheet-old-used',
      status: 'Used',
      createdAt: '2026-12-06T07:00:00Z',
    };
    const reworkReadyDraft: AiImageDraftDto = {
      ...readySheet,
      id: 'sheet-new-ready',
      status: 'Ready',
      createdAt: '2026-12-06T09:00:00Z',
    };
    vi.mocked(aiImageDraftsService.listBibleDrafts).mockResolvedValue([
      usedDraft,
      reworkReadyDraft,
    ]);

    renderStudio({ reviewStatus: 'ReworkRequired' });

    await screen.findByTestId('bible-sheet-draft-sheet-old-used');
    expect(screen.queryByTestId('bible-sheet-pending-canon')).not.toBeInTheDocument();
    expect(screen.getByTestId('bible-sheet-generate')).toBeEnabled();
    expect(screen.getByTestId('bible-sheet-use')).toBeEnabled();

    fireEvent.click(screen.getByTestId('bible-sheet-use'));
    await waitFor(() =>
      expect(aiImageDraftsService.useBibleDraft).toHaveBeenCalledWith('ser-1', 'sheet-new-ready', {
        targetRevisionId: 'rev-1',
        expectedVersionNumber: 3,
      }),
    );
    expect(await screen.findByTestId('bible-sheet-pending-canon')).toBeInTheDocument();
  });

  it('shows pending-canon alert when activeRevision reviewStatus is ConceptSubmitted', async () => {
    vi.mocked(aiImageDraftsService.listBibleDrafts).mockResolvedValue([
      { ...readySheet, id: 'sheet-submitted', status: 'Used' },
    ]);

    renderStudio({ reviewStatus: 'ConceptSubmitted' });

    expect(await screen.findByTestId('bible-sheet-pending-canon')).toBeInTheDocument();
  });
});
