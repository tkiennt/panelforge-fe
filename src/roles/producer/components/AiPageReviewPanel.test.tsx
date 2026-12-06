import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AiPageReviewPanel, currentMainImage } from './AiPageReviewPanel';
import { panelService } from '@/services/panel.service';
import { chapterService } from '@/services/chapter.service';
import {
  aiImageDraftsService,
  type AiImageDraftDto,
  type AiPageReviewStateDto,
} from '@/services/aiImageDrafts.service';

const toast = { success: vi.fn(), error: vi.fn() };
vi.mock('@/shared/context/ToastContext', () => ({ useToast: () => toast }));
vi.mock('@/shared/components/AuthenticatedImage', () => ({
  AuthenticatedImage: ({ alt }: { alt: string }) => <img alt={alt} />,
}));
vi.mock('@/services/panel.service', () => ({ panelService: { getPanelsByPage: vi.fn() } }));
vi.mock('@/services/chapter.service', () => ({ chapterService: { approveChapter: vi.fn() } }));
vi.mock('@/services/aiImageDrafts.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/aiImageDrafts.service')>();
  return {
    ...actual,
    aiImageDraftsService: {
      getDraftImagePath: (s: string, d: string) => `/api/series/${s}/ai-image-drafts/${d}/image`,
      listPanelDrafts: vi.fn(),
      getChapterAiReview: vi.fn(),
      reviewAiPage: vi.fn(),
      getAiSubmission: vi.fn(),
      approveAllAiPages: vi.fn(),
    },
  };
});

const page = (state: AiPageReviewStateDto['state']): AiPageReviewStateDto => ({
  chapterId: 'ch-1',
  pageId: 'pg-1',
  pageNumber: 1,
  panelsTotal: 1,
  panelsChosen: 1,
  running: 0,
  state,
});

const renderPanel = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AiPageReviewPanel seriesId='ser-1' chapterId='ch-1' />
    </QueryClientProvider>,
  );

describe('AiPageReviewPanel (Q45)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(panelService.getPanelsByPage).mockResolvedValue([
      { id: 'pn-1', pageId: 'pg-1', panelNumber: 1, readingOrder: 1 },
    ] as never);
    vi.mocked(aiImageDraftsService.listPanelDrafts).mockResolvedValue([
      { id: 'd-1', status: 'Used', decidedAt: '2026-12-06T07:00:00Z' } as AiImageDraftDto,
    ]);
    vi.mocked(aiImageDraftsService.getAiSubmission).mockResolvedValue({
      chapterId: 'ch-1',
      state: 'Submitted',
      submittedAt: '2026-12-06T08:00:00Z',
    });
  });

  it('currentMainImage lấy nháp Used chốt gần nhất', () => {
    const drafts = [
      { id: 'a', status: 'Used', decidedAt: '2026-12-01T00:00:00Z' },
      { id: 'b', status: 'Used', decidedAt: '2026-12-03T00:00:00Z' },
      { id: 'c', status: 'Ready' },
    ] as AiImageDraftDto[];
    expect(currentMainImage(drafts)?.id).toBe('b');
    expect(currentMainImage([])).toBeNull();
  });

  it('duyệt trang chờ duyệt; trả sửa cần lý do', async () => {
    vi.mocked(aiImageDraftsService.getChapterAiReview).mockResolvedValue([page('AwaitingReview')]);
    vi.mocked(aiImageDraftsService.reviewAiPage).mockResolvedValue(page('Approved'));
    renderPanel();

    expect(await screen.findByAltText(/panel 1/)).toBeInTheDocument();
    expect(screen.queryByTestId('ai-review-note')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('ai-review-approve'));
    await waitFor(() =>
      expect(aiImageDraftsService.reviewAiPage).toHaveBeenCalledWith('ch-1', 'pg-1', {
        decision: 'Approved',
        note: null,
      }),
    );

    fireEvent.click(screen.getByTestId('ai-review-return-open'));
    expect(screen.getByTestId('ai-review-return')).toBeDisabled();
    fireEvent.change(screen.getByTestId('ai-review-note'), { target: { value: 'Sai màu tóc' } });
    fireEvent.click(screen.getByTestId('ai-review-return'));
    await waitFor(() =>
      expect(aiImageDraftsService.reviewAiPage).toHaveBeenLastCalledWith('ch-1', 'pg-1', {
        decision: 'ChangesRequested',
        note: 'Sai màu tóc',
      }),
    );
  });

  it('Editor chưa nộp: không duyệt, không trả được', async () => {
    vi.mocked(aiImageDraftsService.getChapterAiReview).mockResolvedValue([page('AwaitingReview')]);
    vi.mocked(aiImageDraftsService.getAiSubmission).mockResolvedValue({
      chapterId: 'ch-1',
      state: 'Editing',
    });
    renderPanel();
    expect(await screen.findByTestId('ai-review-not-submitted')).toBeInTheDocument();
    expect(screen.getByTestId('ai-review-approve')).toBeDisabled();
    expect(screen.queryByTestId('ai-review-approve-all')).not.toBeInTheDocument();
  });

  it('Duyệt cả chương: duyệt nốt các trang rồi duyệt chương', async () => {
    vi.mocked(aiImageDraftsService.getChapterAiReview).mockResolvedValue([page('AwaitingReview')]);
    vi.mocked(aiImageDraftsService.approveAllAiPages).mockResolvedValue([page('Approved')]);
    vi.mocked(chapterService.approveChapter).mockResolvedValue({} as never);
    renderPanel();
    const button = await screen.findByTestId('ai-review-approve-all');
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(chapterService.approveChapter).toHaveBeenCalledWith('ch-1'));
    expect(aiImageDraftsService.approveAllAiPages).toHaveBeenCalledWith('ch-1');
  });

  it('trang còn đang làm: không duyệt được', async () => {
    vi.mocked(aiImageDraftsService.getChapterAiReview).mockResolvedValue([page('InProgress')]);
    renderPanel();
    expect(await screen.findByTestId('ai-review-approve')).toBeDisabled();
  });
});
